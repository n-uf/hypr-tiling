// Architectural guardrails for the public-API boundary. Dependency-free (the
// repo ships no ESLint toolchain; bespoke .mjs checks are the house style — see
// generate-api-docs.mjs). Enforces three invariants that the entry-point model
// depends on and that a plain type/build gate cannot catch:
//
//   1. LAYERING (engine ↛ react): `engine/**` plus the `engine.ts` entry is the
//      framework-free layer. It must never import React / react-dom or reach
//      up into `react/`. The renderer depends on the engine, never the reverse.
//      (The built-artifact side of the same invariant — `dist/engine.*` shares
//      no chunk with the React entries — is `__tests__/engine-entry-react-free`.)
//   2. NO DEEP CONSUMER IMPORTS: apps/packages that consume `@n-uf/hypr-tiling`
//      must go through a published entry — `@n-uf/hypr-tiling`,
//      `.../devtools`, or `.../engine` — never a deep path
//      (`.../engine/state`, `.../react/...`, `.../dist/...`). Deep imports
//      bypass the curated surface and the `use client` banner.
//   3. `use client` PRESERVED: the built ESM facade `dist/index.mjs` must still
//      begin with a `use client` directive. Next.js App Router consumers
//      (e.g. Next.js App Router apps) resolve the `import` condition to this file; losing
//      the banner silently breaks Server-Component boundaries at the consumer.
//
// Exit non-zero (with a per-violation report) on any breach. Run via
// `pnpm --filter @n-uf/hypr-tiling check:guardrails` (CI runs it after build so
// the dist assertion has an artifact to inspect).

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve, relative } from "node:path";
import { Script } from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const packageDir = resolve(here, "..");
const repoRoot = resolve(packageDir, "..", "..");

/** @type {string[]} */
const violations = [];

const SOURCE_EXT = new Set([".ts", ".tsx", ".mts", ".cts"]);

/** Recursively collect source files under `dir` (skips node_modules/dist/temp). */
function collectSources(dir) {
  /** @type {string[]} */
  const out = [];
  if (!existsSync(dir)) {
    return out;
  }
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "temp") {
      continue;
    }
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSources(full));
    } else if (SOURCE_EXT.has(entry.name.slice(entry.name.lastIndexOf(".")))) {
      out.push(full);
    }
  }
  return out;
}

// Match the module specifier of static/dynamic imports and re-exports, plus
// whether the statement is a WHOLE-statement type-only form (`import type … from`
// / `export type … from`). Type-only imports are erased at build and create no
// runtime edge, so the layering rule ignores them.
const IMPORT_SPECIFIER =
  /(?:import|export)\s+(type\s+)?[^"'`]*?from\s*["'`]([^"'`]+)["'`]|import\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g;

/**
 * All import/re-export/dynamic-import specifiers in a source file.
 * @returns {ReadonlyArray<{ spec: string; typeOnly: boolean }>}
 */
function importSpecifiers(fileText) {
  /** @type {{ spec: string; typeOnly: boolean }[]} */
  const specs = [];
  let match;
  IMPORT_SPECIFIER.lastIndex = 0;
  while ((match = IMPORT_SPECIFIER.exec(fileText)) != null) {
    const spec = match[2] ?? match[3];
    if (spec != null) {
      specs.push({ spec, typeOnly: match[1] != null });
    }
  }
  return specs;
}

// ── Rule 1: engine ↛ react (framework-free engine layer) ──────────────────────
// Covers `engine/**` AND the `engine.ts` entry file itself: the entry is what
// `dist/engine.{mjs,cjs}` is built from, so a `react/` re-export there drags the
// React renderer into the server-safe bundle (the mis-numbered 26.10.0 publish
// shipped exactly that; fixed in 26.9.3).
const engineDir = resolve(packageDir, "engine");
const engineEntry = resolve(packageDir, "engine.ts");
for (const file of [engineEntry, ...collectSources(engineDir)]) {
  const text = readFileSync(file, "utf8");
  for (const { spec, typeOnly } of importSpecifiers(text)) {
    // Type-only imports (e.g. `import type * as React` for `React.ReactNode` in
    // a prop DTO) are erased at build — no runtime framework edge. Only a VALUE
    // import couples the engine to React at runtime.
    if (typeOnly) {
      continue;
    }
    const reachesReact =
      spec === "react" ||
      spec === "react-dom" ||
      spec.startsWith("react/") ||
      spec.startsWith("react-dom/") ||
      /(^|\/)\.\.\/react(\/|$)/.test(spec) ||
      /(^|\/)\.\/react(\/|$)/.test(spec);
    if (reachesReact) {
      violations.push(
        `layering: engine layer value-imports React/react-dom or reaches into react/ — ${relative(repoRoot, file)} imports "${spec}". The engine layer (engine/** and the engine.ts entry) must stay framework-free at runtime (type-only imports are allowed).`,
      );
    }
  }
}

// ── Rule 2: consumers must use a published entry, not a deep path ─────────────
const PACKAGE_NAME = "@n-uf/hypr-tiling";
const ALLOWED_SUBPATHS = new Set(["devtools", "engine"]);
const consumerRoots = [
  resolve(repoRoot, "apps", "web", "src"),
];
for (const root of consumerRoots) {
  for (const file of collectSources(root)) {
    const text = readFileSync(file, "utf8");
    for (const { spec } of importSpecifiers(text)) {
      if (spec !== PACKAGE_NAME && spec.startsWith(`${PACKAGE_NAME}/`)) {
        const subpath = spec.slice(PACKAGE_NAME.length + 1);
        if (!ALLOWED_SUBPATHS.has(subpath)) {
          violations.push(
            `deep-import: ${relative(repoRoot, file)} imports "${spec}". Consumers must use ${PACKAGE_NAME}, ${PACKAGE_NAME}/devtools, or ${PACKAGE_NAME}/engine — never a deep path.`,
          );
        }
      }
    }
  }
}

// ── Rule 3: dist/index.mjs must keep the `use client` directive ───────────────
const distIndex = resolve(packageDir, "dist", "index.mjs");
if (!existsSync(distIndex)) {
  violations.push(
    `use-client: ${relative(repoRoot, distIndex)} not found — run \`pnpm build\` before the guardrails check (CI builds first).`,
  );
} else {
  const firstMeaningful = readFileSync(distIndex, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!/^["']use client["'];?$/.test(firstMeaningful ?? "")) {
    violations.push(
      `use-client: ${relative(repoRoot, distIndex)} does not begin with a "use client" directive (found: ${JSON.stringify(firstMeaningful ?? "")}). Next.js App Router consumers depend on it; keep "use client" at the top of index.ts.`,
    );
  }
}

// ── Rule 4: generated proof facts record this package version ───────────────
const proofFactsPath = resolve(repoRoot, "apps/web/src/proof-facts.generated.ts");
const packageVersion = JSON.parse(readFileSync(resolve(packageDir, "package.json"), "utf8")).version;
if (!existsSync(proofFactsPath)) {
  violations.push(
    `proof-facts: ${relative(repoRoot, proofFactsPath)} is missing — run \`node scripts/proof-facts.mjs\`.`,
  );
} else {
  const recorded = readFileSync(proofFactsPath, "utf8").match(/version:\s*"([^"]+)"/);
  const recordedVersion = recorded?.[1];
  if (recordedVersion !== packageVersion) {
    violations.push(
      `proof-facts: generated version ${JSON.stringify(recordedVersion ?? "")} !== packages/hypr-tiling/package.json version ${JSON.stringify(packageVersion)}.`,
    );
  }
}

// ── Rule 5: prerendered home shows the intro headline once per layout ───────
// The home ships a desktop and a mobile copy (apps/web/src/home-first-paint.ts);
// each must carry the keyword headline (the h1) and the subtitle under it
// exactly once, and the page exactly one <h1>, holding only the keyword headline.
const prerenderedHome = resolve(repoRoot, "apps/web/dist/index.html");
const introH1 = "React tiling window manager";
const introLead = "Rearrange the interface";
if (!existsSync(prerenderedHome)) {
  violations.push(
    `prerender: ${relative(repoRoot, prerenderedHome)} not found — run \`pnpm --filter hypr-tiling-web build\` before the guardrails check.`,
  );
} else {
  const homeHtml = readFileSync(prerenderedHome, "utf8");
  const where = relative(repoRoot, prerenderedHome);
  const copies = homeHtml.split(/(?=<main data-home-first-paint=")/).slice(1);
  const layouts = copies.map((copy) => copy.match(/^<main data-home-first-paint="([a-z]+)"/)?.[1]);
  if (layouts.join(",") !== "desktop,mobile") {
    violations.push(`prerender: ${where} has home copies [${layouts.join(", ")}]; expected [desktop, mobile].`);
  }
  for (const [index, copy] of copies.entries()) {
    for (const phrase of [introH1, introLead]) {
      const count = (copy.match(new RegExp(phrase, "g")) ?? []).length;
      if (count !== 1) {
        violations.push(
          `prerender: the ${layouts[index]} home copy in ${where} contains ${JSON.stringify(phrase)} ${count} times; expected 1.`,
        );
      }
    }
  }
  const h1Count = (homeHtml.match(/<h1\b/g) ?? []).length;
  if (h1Count !== 1) {
    violations.push(`prerender: ${where} has ${h1Count} <h1> elements; expected 1.`);
  } else {
    const h1Text = homeHtml.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1]?.replace(/<[^>]+>/g, "").trim();
    if (h1Text !== introH1) {
      violations.push(`prerender: the <h1> of ${where} reads ${JSON.stringify(h1Text ?? "")}; expected ${JSON.stringify(introH1)}.`);
    }
  }
  // The head CSS shows the copy that fits before any script runs.
  const head = homeHtml.slice(0, homeHtml.indexOf("</head>"));
  if (!/<style>@media[^<]*data-home-first-paint/.test(head)) {
    violations.push(`prerender: ${where} has no first-paint <style> in its <head>.`);
  }
  // The inline keep script: once, right after the mobile copy, valid JS that
  // needs nothing from the bundle (its source is a function's toString()).
  const keepScripts = [...homeHtml.matchAll(/<\/main>(<script>\(function\(s\)\{[\s\S]*?<\/script>)/g)];
  const mobileAt = homeHtml.indexOf('<main data-home-first-paint="mobile"');
  if (keepScripts.length !== 1 || mobileAt < 0 || (keepScripts[0].index ?? -1) < mobileAt) {
    violations.push(`prerender: ${where} needs exactly one inline keep script right after the mobile home copy.`);
  } else {
    const source = keepScripts[0][1].slice("<script>".length, -"</script>".length);
    try {
      new Script(source);
    } catch (error) {
      violations.push(`prerender: the inline keep script in ${where} does not parse: ${error.message}`);
    }
    if (/\b(?:require|import)\s*\(|\bimport\s|\b__[A-Za-z]+\(/.test(source)) {
      violations.push(`prerender: the inline keep script in ${where} references module code (import/require/bundler helper).`);
    }
  }
}

if (violations.length > 0) {
  console.error(`check-guardrails: ${violations.length} violation(s):\n`);
  for (const v of violations) {
    console.error(`  ✗ ${v}`);
  }
  process.exit(1);
}

console.log(
  "check-guardrails: OK — engine↛react layering, no deep consumer imports, dist/index.mjs keeps \"use client\", proof-facts version matches the package, prerender has a desktop and a mobile home copy with the keyword headline and the subtitle once each, one <h1> that holds the keyword headline, the first-paint style and a self-contained inline keep script.",
);
