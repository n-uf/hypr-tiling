// Architectural guardrails for the public-API boundary. Dependency-free
// bespoke .mjs check enforcing four invariants that the entry-point model
// depends on and that a plain type/build gate cannot catch:
//
//   1. LAYERING (engine ↛ react, dom ↛ react): `engine/**` + `engine.ts` and
//      `dom/**` + `dom.ts` are framework-free layers. Neither may value-import
//      React / react-dom or reach into `react/`.
//   2. NO DEEP CONSUMER IMPORTS: apps/packages that consume `@n-uf/hypr-tiling`
//      must go through a published entry — `.`, `./devtools`, `./engine`,
//      `./dom`, `./workspaces`, `./themes`, or `./styles.css` — never a deep
//      path (`.../engine/state`, `.../react/...`, `.../dist/...`).
//   3. `use client` PRESERVED ON REACT ENTRIES: `dist/index.mjs`,
//      `dist/devtools.mjs`, and `dist/workspaces.mjs` must begin with a
//      `"use client"` directive so Next.js App Router consumers preserve Client
//      Component boundaries.
//   4. REACT-FREE BUILT ENTRIES & ESM-ONLY DIST: `dist/engine.mjs`,
//      `dist/dom.mjs`, and `dist/themes.mjs` must NOT begin with
//      `"use client"` and must contain zero React / react-dom runtime imports;
//      `dist/` must contain zero `.cjs` files.
//
// Exit non-zero (with a per-violation report) on any breach. Run via
// `pnpm --filter @n-uf/hypr-tiling check:guardrails` (after build).

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve, relative } from "node:path";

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

function firstMeaningfulLine(text) {
  return (
    text
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? ""
  );
}

// ── Rule 1: engine ↛ react and dom ↛ react (framework-free layers) ────────────
const frameworkFreeLayers = [
  { label: "engine", files: [resolve(packageDir, "engine.ts"), ...collectSources(resolve(packageDir, "engine"))] },
  { label: "dom", files: [resolve(packageDir, "dom.ts"), ...collectSources(resolve(packageDir, "dom"))] },
];
for (const layer of frameworkFreeLayers) {
  for (const file of layer.files) {
    const text = readFileSync(file, "utf8");
    for (const { spec, typeOnly } of importSpecifiers(text)) {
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
          `layering: ${layer.label} layer value-imports React/react-dom or reaches into react/ — ${relative(repoRoot, file)} imports "${spec}". The ${layer.label} layer must stay framework-free at runtime.`,
        );
      }
    }
  }
}

// ── Rule 2: consumers must use a published entry, not a deep path ─────────────
const PACKAGE_NAME = "@n-uf/hypr-tiling";
const ALLOWED_SUBPATHS = new Set(["devtools", "engine", "dom", "workspaces", "themes", "styles.css"]);
const consumerRoots = [resolve(repoRoot, "apps", "web", "src")];
for (const root of consumerRoots) {
  for (const file of collectSources(root)) {
    const text = readFileSync(file, "utf8");
    for (const { spec } of importSpecifiers(text)) {
      if (spec !== PACKAGE_NAME && spec.startsWith(`${PACKAGE_NAME}/`)) {
        const subpath = spec.slice(PACKAGE_NAME.length + 1);
        if (!ALLOWED_SUBPATHS.has(subpath)) {
          violations.push(
            `deep-import: ${relative(repoRoot, file)} imports "${spec}". Consumers must use a published entry (${PACKAGE_NAME}, ${[...ALLOWED_SUBPATHS].map((s) => `${PACKAGE_NAME}/${s}`).join(", ")}) — never a deep path.`,
          );
        }
      }
    }
  }
}

// ── Rule 3: React ESM entries must keep the `use client` directive ────────────
const CLIENT_ENTRIES = ["dist/index.mjs", "dist/devtools.mjs", "dist/workspaces.mjs"];
for (const relPath of CLIENT_ENTRIES) {
  const fullPath = resolve(packageDir, relPath);
  if (!existsSync(fullPath)) {
    violations.push(
      `use-client: ${relative(repoRoot, fullPath)} not found — run \`pnpm build\` before the guardrails check.`,
    );
    continue;
  }
  const firstMeaningful = firstMeaningfulLine(readFileSync(fullPath, "utf8"));
  if (!/^["']use client["'];?$/.test(firstMeaningful)) {
    violations.push(
      `use-client: ${relative(repoRoot, fullPath)} does not begin with a "use client" directive (found: ${JSON.stringify(firstMeaningful)}).`,
    );
  }
}

// ── Rule 4: React-free built entries must have NO `use client` and ZERO React ─
const REACT_IMPORT_MARKERS = [
  /from\s*["']react["']/,
  /from\s*["']react-dom(\/[^"']*)?["']/,
  /from\s*["']react\/[^"']*["']/,
  /require\(\s*["']react["']\s*\)/,
  /require\(\s*["']react-dom(\/[^"']*)?["']\s*\)/,
  /require\(\s*["']react\/[^"']*["']\s*\)/,
];
const REACT_FREE_ENTRIES = [
  "dist/engine.mjs",
  "dist/dom.mjs",
  "dist/themes.mjs",
];
for (const relPath of REACT_FREE_ENTRIES) {
  const fullPath = resolve(packageDir, relPath);
  if (!existsSync(fullPath)) {
    violations.push(
      `react-free: ${relative(repoRoot, fullPath)} not found — run \`pnpm build\` before the guardrails check.`,
    );
    continue;
  }
  const text = readFileSync(fullPath, "utf8");
  const firstMeaningful = firstMeaningfulLine(text);
  if (/^["']use client["'];?$/.test(firstMeaningful)) {
    violations.push(
      `react-free: ${relative(repoRoot, fullPath)} must not contain a "use client" directive.`,
    );
  }
  for (const pattern of REACT_IMPORT_MARKERS) {
    if (pattern.test(text)) {
      violations.push(
        `react-free: ${relative(repoRoot, fullPath)} contains a React runtime import (${pattern}).`,
      );
    }
  }
}

// ── Rule 5: ESM-only dist (zero .cjs files) ──────────────────────────────────
const distDir = resolve(packageDir, "dist");
if (existsSync(distDir)) {
  for (const entry of readdirSync(distDir)) {
    if (entry.endsWith(".cjs")) {
      violations.push(
        `esm-only: ${relative(repoRoot, resolve(distDir, entry))} should not be emitted — package is ESM-only.`,
      );
    }
  }
}

// ── Rule 6: dist/styles.css is emitted alongside the JS entries ───────────────
const distCss = resolve(packageDir, "dist", "styles.css");
if (!existsSync(distCss)) {
  violations.push(
    `styles-css: ${relative(repoRoot, distCss)} not found — run \`pnpm build\` before the guardrails check.`,
  );
}

if (violations.length > 0) {
  console.error(`check-guardrails: ${violations.length} violation(s):\n`);
  for (const v of violations) {
    console.error(`  ✗ ${v}`);
  }
  process.exit(1);
}

console.log(
  'check-guardrails: OK — engine/dom↛react layering, 7 published entries, client entries keep "use client", engine/dom/themes stay React-free, dist/styles.css emitted.',
);
