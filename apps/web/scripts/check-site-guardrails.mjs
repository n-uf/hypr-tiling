// Guardrails for the built site, which a type check or a build cannot catch:
//
//   1. PROOF FACTS: `src/proof-facts.generated.ts` records the version in the
//      package's package.json.
//   2. PRERENDERED HOME: `dist/index.html` ships a desktop and a mobile copy
//      (src/home-first-paint.ts). Each carries the keyword headline (the h1) and
//      the subtitle under it exactly once, and the page has exactly one <h1>,
//      holding only the keyword headline, plus the first-paint style in its
//      <head> and one self-contained inline keep script.
//
// Exits non-zero (with a line per violation) on any breach. Run it after the
// site's build: `pnpm check:site-guardrails` from the repo root. The library's
// own guardrails, which need no site, are in
// packages/hypr-tiling/scripts/check-guardrails.mjs.

import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(webRoot, "..", "..");

/** @type {string[]} */
const violations = [];

// ── Rule 1: generated proof facts record the package's version ──────────────
const proofFactsPath = resolve(webRoot, "src/proof-facts.generated.ts");
const packageVersion = JSON.parse(readFileSync(resolve(repoRoot, "packages/hypr-tiling/package.json"), "utf8")).version;
if (!existsSync(proofFactsPath)) {
  violations.push(`proof-facts: ${relative(repoRoot, proofFactsPath)} is missing — run \`node scripts/proof-facts.mjs\`.`);
} else {
  const recordedVersion = readFileSync(proofFactsPath, "utf8").match(/version:\s*"([^"]+)"/)?.[1];
  if (recordedVersion !== packageVersion) {
    violations.push(
      `proof-facts: generated version ${JSON.stringify(recordedVersion ?? "")} !== packages/hypr-tiling/package.json version ${JSON.stringify(packageVersion)}.`,
    );
  }
}

// ── Rule 2: the prerendered home shows the intro headline once per layout ───
const prerenderedHome = resolve(webRoot, "dist/index.html");
const introH1 = "React tiling window manager";
const introLead = "Rearrange the interface";
if (!existsSync(prerenderedHome)) {
  violations.push(
    `prerender: ${relative(repoRoot, prerenderedHome)} not found — run \`pnpm --filter hypr-tiling-web build\` before the site guardrails check.`,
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
  console.error(`check-site-guardrails: ${violations.length} violation(s):\n`);
  for (const v of violations) console.error(`  ✗ ${v}`);
  process.exit(1);
}

console.log(
  "check-site-guardrails: OK — proof-facts version matches the package, prerender has a desktop and a mobile home copy with the keyword headline and the subtitle once each, one <h1> that holds the keyword headline, the first-paint style and a self-contained inline keep script.",
);
