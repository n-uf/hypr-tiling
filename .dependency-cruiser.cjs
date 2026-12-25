/**
 * Layering rules (dependency-cruiser), run by `scripts/dirt.mjs` as part of `pnpm check`. A violation count above
 * `dirt-baseline.json` fails the check; the baseline only ever goes down.
 */
module.exports = {
  forbidden: [
    // Type-only cycles count too (`tsPreCompilationDeps` below).
    { name: "no-circular", severity: "error", from: {}, to: { circular: true } },
    {
      // The engine names no view: no React, and nothing of the renderer above it, `import type` included. That is
      // stricter than rule 1 of packages/hypr-tiling/scripts/check-guardrails.mjs, which reads value imports only.
      name: "engine-no-react",
      severity: "error",
      from: { path: "^packages/hypr-tiling/(engine/|engine[.]ts$)" },
      to: { path: "(^packages/hypr-tiling/react/|(^|/)node_modules/(@types/)?react(-dom)?/|^(@types/)?react(-dom)?(/|$))" },
    },
    {
      // Plain-DOM helpers stay framework-free: no React, and nothing of the renderer above them, `import type` included.
      name: "dom-no-react",
      severity: "error",
      from: { path: "^packages/hypr-tiling/(dom/|dom[.]ts$)" },
      to: { path: "(^packages/hypr-tiling/react/|(^|/)node_modules/(@types/)?react(-dom)?/|^(@types/)?react(-dom)?(/|$))" },
    },
    {
      // The workspace set asks a kind's driver through the registry and knows no kind: of `engine/spaces/` it may import
      // only the contract, so a new kind's module is out of bounds without a change here.
      name: "set-names-no-kind",
      severity: "error",
      from: { path: "^packages/hypr-tiling/engine/set/" },
      to: { path: "^packages/hypr-tiling/engine/spaces/", pathNot: "/spaces/(driver|registry|seat|workspace)[.]ts$" },
    },
    {
      // The same, through any module in between.
      name: "set-names-no-kind",
      severity: "error",
      from: { path: "^packages/hypr-tiling/engine/set/" },
      to: { path: "^packages/hypr-tiling/engine/spaces/", pathNot: "/spaces/(driver|registry|seat|workspace)[.]ts$", reachable: true },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(/dist/|/__tests__/|[.]test[.]tsx?$)" },
    enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["types", "import", "default"] },
  },
};
