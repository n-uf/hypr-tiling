import { defineConfig, type Options } from "tsup";

const shared: Pick<Options, "format" | "dts" | "outExtension"> = {
  format: ["esm", "cjs"],
  dts: true,
  outExtension: ({ format }) => ({
    js: format === "esm" ? ".mjs" : ".cjs",
  }),
};

/**
 * Independent build configurations so the React-free entries (`./engine`,
 * `./dom`, `./themes`) never share a chunk (or a `"use client"` directive)
 * with the React entries (`.`, `./devtools`, `./workspaces`).
 *
 * With a single combined config, tsup/esbuild code splitting hoists modules
 * reachable from 2+ entries into shared `chunk-*.mjs` files; a React-free
 * entry would then import the same chunk that holds the React renderer
 * (`createContext`, hooks, theme context). Evaluating that chunk in a
 * react-server layer (Next.js route handlers, RSC) fails with
 * `createContext is not a function`.
 *
 * Each React-free entry is therefore built alone with `splitting: false` —
 * standalone `dist/{engine,dom,themes}.{mjs,cjs}` files whose only externals
 * are the peers `@n-uf/motion` / `@n-uf/placement` in ESM; CJS bundles them so
 * `require(...)` works on every Node and under CJS jest without `require(esm)`.
 * `index`, `devtools`, and `workspaces` keep sharing renderer chunks between
 * themselves.
 *
 * All configs run concurrently, so none uses `clean: true` (one config's clean
 * would race another's emitted files); `pnpm build` clears `dist/` before
 * invoking tsup instead.
 */
export default defineConfig([
  {
    ...shared,
    format: ["esm"],
    entry: ["index.ts", "devtools.ts", "workspaces.ts"],
    clean: false,
    external: ["react", "react-dom"],
  },
  {
    // `@n-uf/motion` and `@n-uf/placement` ship ESM only. The CJS build
    // bundles them, so `require("@n-uf/hypr-tiling")` works on every Node and
    // under CJS jest (no require(esm)); the ESM build keeps them external
    // dependencies.
    ...shared,
    format: ["cjs"],
    entry: ["index.ts", "devtools.ts", "workspaces.ts"],
    clean: false,
    external: ["react", "react-dom"],
    noExternal: ["@n-uf/motion", "@n-uf/placement"],
  },
  {
    ...shared,
    format: ["esm"],
    entry: ["engine.ts"],
    clean: false,
    splitting: false,
    external: ["react", "react-dom"],
  },
  {
    ...shared,
    format: ["cjs"],
    entry: ["engine.ts"],
    clean: false,
    splitting: false,
    external: ["react", "react-dom"],
    noExternal: ["@n-uf/motion", "@n-uf/placement"],
  },
  {
    ...shared,
    format: ["esm"],
    entry: ["dom.ts"],
    clean: false,
    splitting: false,
    external: ["react", "react-dom"],
  },
  {
    ...shared,
    format: ["cjs"],
    entry: ["dom.ts"],
    clean: false,
    splitting: false,
    external: ["react", "react-dom"],
    noExternal: ["@n-uf/motion", "@n-uf/placement"],
  },
  {
    ...shared,
    format: ["esm"],
    entry: ["themes.ts"],
    clean: false,
    splitting: false,
    external: ["react", "react-dom"],
  },
  {
    ...shared,
    format: ["cjs"],
    entry: ["themes.ts"],
    clean: false,
    splitting: false,
    external: ["react", "react-dom"],
    noExternal: ["@n-uf/motion", "@n-uf/placement"],
  },
]);
