// Built-artifact tests — run AFTER `pnpm build` (`pnpm test:dist`). Kept out of
// the default `jest` run (see `testPathIgnorePatterns` in jest.config.cjs) so
// `pnpm test` never asserts against a stale or missing `dist/`.
const base = require("./jest.config.cjs");

/** @type {import('jest').Config} */
module.exports = {
  ...base,
  testMatch: [
    "**/__tests__/engine-entry-react-free.test.ts",
    "**/__tests__/dist-esm-entries.test.ts",
    "**/__tests__/dist-hydration.test.tsx",
  ],
  testPathIgnorePatterns: ["/node_modules/"],
  transform: {
    ...base.transform,
    "/dist/.+\\.mjs$": "<rootDir>/__tests__/fixtures/jest-dist-mjs-transform.cjs",
  },
  moduleFileExtensions: ["ts", "tsx", "js", "jsx", "mjs", "cjs", "json"],
};
