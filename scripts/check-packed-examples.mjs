// Builds the docs examples against @n-uf/hypr-tiling as a host installs it: the
// package as `npm pack` writes it, installed from that tarball into a throwaway
// project (scripts/packed-examples/package.json, pinned versions) with no path
// aliases. The site type-checks the same examples against the source; this
// checks the published shape: the `exports` map, the emitted `.d.ts`, the
// `dist` files and the README's Tailwind `content` glob.
//
//   1. the examples copied are exactly the ones the docs page registers
//      (`EXAMPLE_SOURCES` in apps/web/src/docs-examples/sources.ts);
//   2. `tsc --noEmit` over every example with `skipLibCheck: false`, so a broken
//      `.d.ts` in `dist` fails too;
//   3. esbuild bundles every example for the browser; any warning fails;
//   4. Tailwind run with the README's glob over the installed `dist` writes every
//      rule that Tailwind run over the library's source writes (the globs the
//      site uses), so scanning `dist` is enough for a host. Tailwind v3, the
//      site's version; the README's v4 `@source` line is not run here;
//   5. the server-render example renders under Node with both pane bodies in the HTML.
//
// Run after `pnpm --filter @n-uf/hypr-tiling build`:
//   node scripts/check-packed-examples.mjs [--keep]
// It needs the npm registry (the pinned tools and the package's dependencies).

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const libDir = join(repoRoot, "packages/hypr-tiling");
const examplesDir = join(repoRoot, "apps/web/src/docs-examples");
const consumerManifest = join(repoRoot, "scripts/packed-examples/package.json");
const keep = process.argv.includes("--keep");

/** Floors that keep a broken step from passing on nothing. */
const MIN_EXAMPLES = 15;
const MIN_SOURCE_RULES = 300;
/** Pane bodies of the server-render example; its titles also appear in the pane headers, these only in the bodies. */
const SSR_BODY_MARKERS = ["The first chapter starts here.", "1. Introduction"];

function step(title) {
  console.log(`\n▸ ${title}`);
}

function run(command, args, cwd) {
  return execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
}

function fail(message) {
  throw new Error(message);
}

/** The `content` glob of the README's Tailwind v3 block (the line under `content: [` that names the package). */
function readmeContentGlob() {
  const readme = readFileSync(join(libDir, "README.md"), "utf8");
  const match = readme.match(/"(\.\/node_modules\/@n-uf\/hypr-tiling\/dist\/[^"]+)"/);
  if (match == null) fail("README.md has no Tailwind content glob for the package's dist");
  return match[1];
}

/** The example ids `sources.ts` registers, as file names. */
function registeredExamples() {
  const sources = readFileSync(join(examplesDir, "sources.ts"), "utf8");
  return [...sources.matchAll(/from "\.\/([a-z0-9-]+\.tsx)\?raw"/g)].map((match) => match[1]).sort();
}

/** The library's code files the site's Tailwind scans: the entry files at the root, and react/ and engine/. */
function librarySourceFiles() {
  const out = readdirSync(libDir)
    .filter((name) => name.endsWith(".ts"))
    .map((name) => join(libDir, name));
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.tsx?$/.test(entry.name)) out.push(path);
    }
  };
  walk(join(libDir, "react"));
  walk(join(libDir, "engine"));
  return out;
}

/** The selectors of every rule in a CSS file Tailwind wrote, without the preflight-free `@tailwind utilities` header. */
function ruleSelectors(css) {
  const selectors = new Set();
  for (const match of css.matchAll(/([^{}@;]+)\{[^{}]*\}/g)) {
    const selector = match[1].trim();
    if (selector.length > 0 && !selector.startsWith("*") && !selector.startsWith("::")) selectors.add(selector);
  }
  return selectors;
}

if (!existsSync(join(libDir, "dist/index.mjs"))) {
  console.error("packages/hypr-tiling/dist is missing: run `pnpm --filter @n-uf/hypr-tiling build` first.");
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), "hpt-packed-examples-"));
console.log(`work dir: ${work}`);
let failed = false;

try {
  step("the examples the docs page registers");
  const examples = readdirSync(examplesDir).filter((name) => name.endsWith(".tsx")).sort();
  const registered = registeredExamples();
  if (JSON.stringify(examples) !== JSON.stringify(registered)) {
    fail(`docs-examples/*.tsx and sources.ts differ:\n  files:      ${examples.join(", ")}\n  registered: ${registered.join(", ")}`);
  }
  if (examples.length < MIN_EXAMPLES) fail(`only ${examples.length} examples`);
  console.log(`${examples.length} examples, all registered`);

  step("npm pack");
  const packed = JSON.parse(run("npm", ["pack", "--json", "--pack-destination", work], libDir));
  const tarball = packed[0].filename;
  console.log(`${tarball}: ${packed[0].entryCount} files, ${packed[0].size} bytes`);

  step("install the tarball into a throwaway project");
  const manifest = JSON.parse(readFileSync(consumerManifest, "utf8"));
  manifest.dependencies["@n-uf/hypr-tiling"] = `file:./${tarball}`;
  writeFileSync(join(work, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  // The public registry for the package's scope, whatever the machine's own npmrc says.
  writeFileSync(join(work, ".npmrc"), "@n-uf:registry=https://registry.npmjs.org/\n");
  run("npm", ["install", "--no-audit", "--no-fund", "--loglevel=error"], work);
  const srcDir = join(work, "src");
  mkdirSync(srcDir);
  for (const name of examples) copyFileSync(join(examplesDir, name), join(srcDir, name));

  step("type-check the examples against the package's exports and .d.ts (skipLibCheck: false)");
  writeFileSync(
    join(work, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "bundler",
        lib: ["ES2022", "DOM", "DOM.Iterable"],
        jsx: "react-jsx",
        strict: true,
        noEmit: true,
        skipLibCheck: false,
        types: [],
      },
      include: ["src"],
    }),
  );
  run(join(work, "node_modules/.bin/tsc"), ["-p", "tsconfig.json"], work);
  console.log("tsc: no errors");

  const esbuild = await import(pathToFileURL(join(work, "node_modules/esbuild/lib/main.js")).href);
  const warningsOf = (result) => result.warnings.map((warning) => `${warning.location?.file ?? "?"}: ${warning.text}`);

  step("bundle every example for the browser");
  const browser = await esbuild.build({
    absWorkingDir: work,
    entryPoints: examples.map((name) => `src/${name}`),
    bundle: true,
    format: "esm",
    platform: "browser",
    jsx: "automatic",
    outdir: "out/browser",
    logLevel: "silent",
    metafile: true,
  });
  if (browser.warnings.length > 0) fail(`esbuild warnings:\n  ${warningsOf(browser).join("\n  ")}`);
  console.log(`esbuild: ${Object.keys(browser.metafile.outputs).length} files, no warnings`);

  step("Tailwind: the README's glob over dist against the library's source");
  const tailwind = join(work, "node_modules/.bin/tailwindcss");
  writeFileSync(join(work, "input.css"), "@tailwind utilities;\n");
  const glob = readmeContentGlob();
  writeFileSync(join(work, "tailwind.dist.cjs"), `module.exports = { content: [${JSON.stringify(glob)}] };\n`);
  // The source the site's Tailwind scans (the package's entry files, react/ and engine/), with its types and comments
  // left out (esbuild's transform, JSX kept as written): words in prose ("inline") and string literal types
  // (`"shrink" | "scroll"`) are not classes the code emits, and `dist` has neither to match them.
  const sourceCopy = join(work, "source-code");
  for (const file of librarySourceFiles()) {
    const target = join(sourceCopy, file.slice(libDir.length + 1));
    mkdirSync(dirname(target), { recursive: true });
    const code = await esbuild.transform(readFileSync(file, "utf8"), {
      loader: file.endsWith(".tsx") ? "tsx" : "ts",
      jsx: "preserve",
      legalComments: "none",
      sourcefile: file,
    });
    writeFileSync(target, code.code);
  }
  writeFileSync(join(work, "tailwind.source.cjs"), 'module.exports = { content: ["./source-code/**/*.{ts,tsx}"] };\n');
  run(tailwind, ["-c", "tailwind.dist.cjs", "-i", "input.css", "-o", "dist.css"], work);
  run(tailwind, ["-c", "tailwind.source.cjs", "-i", "input.css", "-o", "source.css"], work);
  const distRules = ruleSelectors(readFileSync(join(work, "dist.css"), "utf8"));
  const sourceRules = ruleSelectors(readFileSync(join(work, "source.css"), "utf8"));
  if (sourceRules.size < MIN_SOURCE_RULES) fail(`the source scan wrote only ${sourceRules.size} rules`);
  const missing = [...sourceRules].filter((selector) => !distRules.has(selector));
  console.log(`glob ${glob}: ${distRules.size} rules; source: ${sourceRules.size} rules; missing from dist: ${missing.length}`);
  if (missing.length > 0) fail(`scanning dist misses rules the source has:\n  ${missing.slice(0, 40).join("\n  ")}`);

  step("render the server-render example under Node");
  writeFileSync(
    join(work, "ssr-entry.tsx"),
    [
      'import { createElement } from "react";',
      'import { renderToString } from "react-dom/server";',
      'import { ServerRenderExample } from "./src/server-render";',
      "console.log(renderToString(createElement(ServerRenderExample)));",
      "",
    ].join("\n"),
  );
  const ssr = await esbuild.build({
    absWorkingDir: work,
    entryPoints: ["ssr-entry.tsx"],
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    // react, react-dom and the package load from node_modules, through the package's own exports.
    packages: "external",
    outfile: "out/ssr.mjs",
    logLevel: "silent",
  });
  if (ssr.warnings.length > 0) fail(`esbuild warnings:\n  ${warningsOf(ssr).join("\n  ")}`);
  const html = run(process.execPath, ["out/ssr.mjs"], work);
  for (const marker of SSR_BODY_MARKERS) {
    if (!html.includes(marker)) fail(`the server HTML has no pane body "${marker}"`);
  }
  console.log(`server HTML: ${html.length} chars, both pane bodies present`);

  console.log("\n✓ the docs examples build against the packed package");
} catch (error) {
  failed = true;
  console.error(`\n✗ ${error instanceof Error ? error.message : String(error)}`);
} finally {
  if (keep) console.log(`kept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
