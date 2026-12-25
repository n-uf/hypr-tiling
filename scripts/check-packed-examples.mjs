// Builds the docs examples against @n-uf/hypr-tiling as a host installs it: the
// package as `npm pack` writes it, installed from that tarball into a throwaway
// project (scripts/packed-examples/package.json, pinned versions) with no path
// aliases. The site type-checks the same examples against the source; this
// checks the published shape: the `exports` map, the emitted `.d.ts`, the
// `dist` files, the peers and the CSS the package brings with it.
//
//   1. the examples copied are exactly the ones the docs page registers
//      (`EXAMPLE_SOURCES` in apps/web/src/docs-examples/sources.ts);
//   2. the packed manifest has no `dependencies`, its peers are installed once
//      each in ranges it accepts, and no Tailwind package came along;
//   3. `tsc --noEmit` over every example with `skipLibCheck: false`, so a broken
//      `.d.ts` in `dist` fails too;
//   4. esbuild bundles every example for the browser; any warning fails;
//   5. the server-render example renders under Node with both pane bodies in the HTML;
//   6. that HTML carries the library's CSS, and every class of the built-in
//      themes, and every `hpt-` class in the HTML but the names kept for a
//      host's CSS, has a rule there: the look needs no Tailwind and no style
//      sheet of the host's.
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
const MIN_THEME_CLASSES = 30;
/** The peers a host must have; React is optional, as `./engine` needs none. */
const REQUIRED_PEERS = ["@n-uf/motion", "@n-uf/placement"];
const OPTIONAL_PEERS = ["react", "react-dom"];
/** What the package's look must not need: none of these is installed. */
const STYLING_PACKAGES = ["clsx", "tailwind-merge", "tailwindcss"];
/** Names for a host's CSS to select a tab strip by, listed in the README; the strip's own look is inline. */
const HOOK_CLASSES = new Set(["hpt-pane-tab-strip", "hpt-group-tab-strip", "hpt-tab-strip-rail"]);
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

/** The example ids `sources.ts` registers, as file names. */
function registeredExamples() {
  const sources = readFileSync(join(examplesDir, "sources.ts"), "utf8");
  return [...sources.matchAll(/from "\.\/([a-z0-9-]+\.tsx)\?raw"/g)].map((match) => match[1]).sort();
}

/** The class names the selectors of a style sheet name. */
function styledClasses(css) {
  const classes = new Set();
  for (const [, selector] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{};]+)\{/g)) {
    for (const [, name] of selector.matchAll(/\.([A-Za-z_][\w-]*)/g)) classes.add(name);
  }
  return classes;
}

/**
 * Fails unless the installed package has no dependencies, every peer sits once at the top of node_modules in a range it
 * accepts (`npm ls` exits 1 on a missing or invalid peer), and none of the styling packages is there.
 */
function checkPeers(work) {
  const installed = join(work, "node_modules/@n-uf/hypr-tiling");
  const manifest = JSON.parse(readFileSync(join(installed, "package.json"), "utf8"));
  if (manifest.type !== "module") fail(`the packed manifest is not ESM-only ("type": ${JSON.stringify(manifest.type)})`);
  if ("main" in manifest) fail(`the packed manifest still defines "main": ${JSON.stringify(manifest.main)}`);
  for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
    if (typeof target === "object" && target !== null && "require" in target) {
      fail(`the packed exports["${subpath}"] still defines a "require" branch`);
    }
  }
  const cjsFiles = readdirSync(join(installed, "dist")).filter((name) => name.endsWith(".cjs"));
  if (cjsFiles.length > 0) fail(`the packed dist/ still ships CJS files: ${cjsFiles.join(", ")}`);
  const dependencies = Object.keys(manifest.dependencies ?? {});
  if (dependencies.length > 0) fail(`the packed manifest has dependencies: ${dependencies.join(", ")}`);
  const peers = Object.keys(manifest.peerDependencies ?? {}).sort();
  const expected = [...REQUIRED_PEERS, ...OPTIONAL_PEERS].sort();
  if (JSON.stringify(peers) !== JSON.stringify(expected)) fail(`the packed peers are ${peers.join(", ")}, not ${expected.join(", ")}`);
  for (const peer of peers) {
    const optional = manifest.peerDependenciesMeta?.[peer]?.optional === true;
    if (optional !== OPTIONAL_PEERS.includes(peer)) fail(`${peer} is ${optional ? "an optional" : "a required"} peer`);
  }
  if (existsSync(join(installed, "node_modules"))) fail("the package has a node_modules of its own: a peer is installed twice");
  run("npm", ["ls", "--all", ...peers], work);
  const present = STYLING_PACKAGES.filter((name) => existsSync(join(work, "node_modules", name)));
  if (present.length > 0) fail(`installed with the package: ${present.join(", ")}`);
  const versions = peers.map((peer) => `${peer} ${JSON.parse(readFileSync(join(work, "node_modules", peer, "package.json"), "utf8")).version}`);
  console.log(`no dependencies; peers ${versions.join(", ")}; none of ${STYLING_PACKAGES.join(", ")}`);
}

/** Fails unless the server HTML brings the CSS for every class of the built-in themes and every `hpt-` class it draws. */
function checkSelfContainedStyles(html, themeClasses) {
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join("\n");
  const styled = styledClasses(css);
  const markup = html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
  const drawn = [...markup.matchAll(/class="([^"]*)"/g)].flatMap((match) => match[1].split(/\s+/)).filter((name) => name.startsWith("hpt-"));
  if (themeClasses.length < MIN_THEME_CLASSES) fail(`the built-in themes name only ${themeClasses.length} classes`);
  if (drawn.length === 0) fail("the server HTML draws no class of the library");
  const unstyled = [...new Set([...themeClasses, ...drawn])].filter((name) => !styled.has(name) && !HOOK_CLASSES.has(name));
  if (unstyled.length > 0) fail(`classes with no rule in the package's CSS:\n  ${unstyled.join("\n  ")}`);
  console.log(`${css.length} chars of CSS in the HTML; ${themeClasses.length} theme classes and ${new Set(drawn).size} drawn ones, all with a rule`);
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

  step("no dependencies, the peers once each, nothing of Tailwind");
  checkPeers(work);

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

  step("render the server-render example under Node");
  writeFileSync(
    join(work, "ssr-entry.tsx"),
    [
      'import { createElement } from "react";',
      'import { renderToString } from "react-dom/server";',
      'import { TILING_THEME_REGISTRY, resolveDragChrome } from "@n-uf/hypr-tiling/themes";',
      'import { ServerRenderExample } from "./src/server-render";',
      "// The class strings of a theme's tokens at any depth, and what its accent resolvers give; not its id or label.",
      "const strings = (value: any): string[] =>",
      '  typeof value === "function" ? strings(value("cyan")) : typeof value === "string" ? [value] : Object.values(value ?? {}).flatMap(strings);',
      "const tokens = Object.values(TILING_THEME_REGISTRY).flatMap(({ id: _id, label: _label, ...theme }) =>",
      "  strings({ ...theme, dragChrome: resolveDragChrome(TILING_THEME_REGISTRY[_id]) }));",
      "const themeClasses = [...new Set(tokens.flatMap((token) => token.split(/\\s+/)).filter(Boolean))];",
      "console.log(JSON.stringify({ html: renderToString(createElement(ServerRenderExample)), themeClasses }));",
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
  const { html, themeClasses } = JSON.parse(run(process.execPath, ["out/ssr.mjs"], work));
  for (const marker of SSR_BODY_MARKERS) {
    if (!html.includes(marker)) fail(`the server HTML has no pane body "${marker}"`);
  }
  console.log(`server HTML: ${html.length} chars, both pane bodies present`);

  step("the look needs nothing from the host");
  checkSelfContainedStyles(html, themeClasses);

  step("the packed subpath entries (./dom, ./workspaces, ./themes, ./styles.css) are present and importable");
  const installedCss = join(work, "node_modules/@n-uf/hypr-tiling/dist/styles.css");
  if (!existsSync(installedCss) || readFileSync(installedCss, "utf8").trim().length === 0) {
    fail("dist/styles.css is missing or empty in the packed tarball");
  }
  writeFileSync(
    join(work, "subpaths-check.tsx"),
    [
      'import { mountTiling, createDomViewPort, createContentSizes, mountStyle, HYPR_TILING_STYLE_ID } from "@n-uf/hypr-tiling/dom";',
      'import { TilingWorkspaceTabs, useTilingWorkspaceTabs, useTilingWorkspaceSetController, TilingLinearView, TilingWorkspacePageStage, WorkspaceTransitionStage, TilingWorkspaceSwipeScope, useWorkspaceTransition, useTilingWorkspaceSwipe, useWorkspaceSwipe } from "@n-uf/hypr-tiling/workspaces";',
      'import { TILING_THEMES, TILING_THEME_REGISTRY, TILING_ACCENT_HUES, TILING_TILE_ACCENTS, TILING_TILE_ACCENT_SWATCHES, TILING_PANE_TAB_STRIP_THEME_DEFAULTS, DEFAULT_TILING_THEME_ID, DEFAULT_TILE_ACCENT, resolveTilingTheme, resolveDragChrome, resolveWorkspaceTransition, accentHue } from "@n-uf/hypr-tiling/themes";',
      'import { createTilingController, createSpaceRegistry, bspSpaceDriver, stripSpaceDriver, workspaceSetOps, readSpaceSet, writeSpaceSet, repairSpaceSet } from "@n-uf/hypr-tiling/engine";',
      "export const CHECK = {",
      "  mountTiling, createDomViewPort, createContentSizes, mountStyle, HYPR_TILING_STYLE_ID,",
      "  TilingWorkspaceTabs, useTilingWorkspaceTabs, useTilingWorkspaceSetController, TilingLinearView, TilingWorkspacePageStage, WorkspaceTransitionStage, TilingWorkspaceSwipeScope, useWorkspaceTransition, useTilingWorkspaceSwipe, useWorkspaceSwipe,",
      "  TILING_THEMES, TILING_THEME_REGISTRY, TILING_ACCENT_HUES, TILING_TILE_ACCENTS, TILING_TILE_ACCENT_SWATCHES, TILING_PANE_TAB_STRIP_THEME_DEFAULTS, DEFAULT_TILING_THEME_ID, DEFAULT_TILE_ACCENT, resolveTilingTheme, resolveDragChrome, resolveWorkspaceTransition, accentHue,",
      "  createTilingController, createSpaceRegistry, bspSpaceDriver, stripSpaceDriver, workspaceSetOps, readSpaceSet, writeSpaceSet, repairSpaceSet,",
      "};",
      "",
    ].join("\n"),
  );
  writeFileSync(
    join(work, "subpaths-css-entry.tsx"),
    ['import "@n-uf/hypr-tiling/styles.css";', 'export { CHECK } from "./subpaths-check";', ""].join("\n"),
  );
  writeFileSync(
    join(work, "tsconfig.subpaths.json"),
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
      include: ["subpaths-check.tsx"],
    }),
  );
  run(join(work, "node_modules/.bin/tsc"), ["-p", "tsconfig.subpaths.json"], work);
  const subpathsBundle = await esbuild.build({
    absWorkingDir: work,
    entryPoints: ["subpaths-css-entry.tsx"],
    bundle: true,
    format: "esm",
    platform: "browser",
    jsx: "automatic",
    outdir: "out/subpaths",
    logLevel: "silent",
    metafile: true,
  });
  if (subpathsBundle.warnings.length > 0) fail(`esbuild subpaths warnings:\n  ${warningsOf(subpathsBundle).join("\n  ")}`);
  const bundledCss = join(work, "out/subpaths/subpaths-css-entry.css");
  if (!existsSync(bundledCss) || readFileSync(bundledCss, "utf8").trim().length === 0) {
    fail("esbuild tree-shook or dropped @n-uf/hypr-tiling/styles.css");
  }
  const runtimeCheck = JSON.parse(
    run(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        [
          'const dom = await import("@n-uf/hypr-tiling/dom");',
          'const themes = await import("@n-uf/hypr-tiling/themes");',
          'const workspaces = await import("@n-uf/hypr-tiling/workspaces");',
          'const engine = await import("@n-uf/hypr-tiling/engine");',
          'console.log(JSON.stringify({',
          '  dom: typeof dom.mountTiling === "function" && typeof dom.createDomViewPort === "function",',
          '  themes: themes.resolveTilingTheme(undefined).id === "neon-terminal" && typeof themes.accentHue === "function",',
          '  workspaces: typeof workspaces.TilingWorkspaceTabs === "function" && typeof workspaces.useTilingWorkspaceSetController === "function",',
          '  engine: typeof engine.createTilingController === "function" && typeof engine.workspaceSetOps === "function",',
          '}));',
        ].join("\n"),
      ],
      work,
    ),
  );
  for (const [name, ok] of Object.entries(runtimeCheck)) {
    if (!ok) fail(`packed subpath import check failed for ./${name}`);
  }
  console.log("dist/styles.css, ./dom, ./workspaces, ./themes, and ./engine type-checked, bundled, and imported");

  console.log("\n✓ the docs examples build against the packed package");
} catch (error) {
  failed = true;
  console.error(`\n✗ ${error instanceof Error ? error.message : String(error)}`);
} finally {
  if (keep) console.log(`kept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
