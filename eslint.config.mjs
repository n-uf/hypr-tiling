// @ts-check
import { defineConfig, globalIgnores } from "eslint/config";
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

// Files a tsconfig covers get type information; the rest get the syntax-only rules.
const typedGroups = [
  // The package's tsconfig includes its tests.
  { files: ["packages/hypr-tiling/**/*.{ts,tsx}"], project: "packages/hypr-tiling/tsconfig.json" },
  // The site's sources and tests (the site's own typecheck leaves the tests out).
  { files: ["apps/web/src/**/*.{ts,tsx}", "apps/web/vite.config.ts", "apps/web/tailwind.config.ts"], project: "apps/web/tsconfig.test.json" },
];
const typedFiles = typedGroups.flatMap((g) => g.files);

export default defineConfig([
  globalIgnores([
    "**/dist/**",
    "apps/web/dist-server/**",
    "**/node_modules/**",
    "**/coverage/**",
    "**/.claude/**",
    "**/.vercel/**",
    "packages/hypr-tiling/temp/**",
    "apps/web/public/**",
    // Generated files.
    "apps/web/src/content-index.generated.ts",
    "apps/web/src/proof-facts.generated.ts",
    "apps/web/src/api-reference/generated.ts",
    // Local-only config files.
    "apps/web/vite.live.config.ts",
    "apps/web/jest.live.config.cjs",
    "apps/web/tsconfig.live.json",
    "packages/hypr-tiling/jest.live.config.js",
    "packages/hypr-tiling/tsconfig.live.json",
  ]),
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  js.configs.recommended,

  // Every source file kind is linted, so a new .tsx, .mts or .jsx is not skipped.
  { files: ["**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"] },
  // Syntax-only for every TypeScript file; the typed groups add on top.
  { files: ["**/*.{ts,tsx,mts,cts}"], extends: [tseslint.configs.recommended] },
  ...typedGroups.map((g) => ({
    files: g.files,
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { project: g.project, tsconfigRootDir: import.meta.dirname } },
  })),

  {
    files: typedFiles,
    rules: {
      "@typescript-eslint/switch-exhaustiveness-check": ["error", { considerDefaultExhaustiveForUnions: true }],
      "@typescript-eslint/no-deprecated": "error",
      "@typescript-eslint/prefer-promise-reject-errors": "error",
      "@typescript-eslint/no-misused-spread": "error",
      "@typescript-eslint/no-dynamic-delete": "error",

      // Off for now: these five only remove noise and cannot show a bug, and the first two report many false
      // findings until `noUncheckedIndexedAccess` is on in the tsconfigs. They can come back together with that flag.
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
      "@typescript-eslint/no-unnecessary-condition": "off",
      "@typescript-eslint/no-unnecessary-template-expression": "off",
      "@typescript-eslint/no-unnecessary-type-arguments": "off",
      "@typescript-eslint/no-unnecessary-type-conversion": "off",
    },
  },
  { rules: { eqeqeq: ["error", "always", { null: "ignore" }] } },
  // `console` stays out of the library (an `eslint-disable no-console` marks the few that print on purpose).
  {
    files: ["packages/hypr-tiling/{engine,react,dom}/**/*.{ts,tsx}", "packages/hypr-tiling/{index,devtools,engine,dom,workspaces,themes}.ts"],
    rules: { "no-console": "error" },
  },
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  // The package's tests: `(t += 16)` clock advances and jest mocks typed `any` are by design, and React's
  // `act(async () => …)` awaits effects on purpose, with nothing to await inside.
  {
    files: ["packages/hypr-tiling/__tests__/**/*.{ts,tsx}"],
    rules: { "no-useless-assignment": "off", "@typescript-eslint/no-unsafe-return": "off", "@typescript-eslint/require-await": "off" },
  },

  // React: the hooks rules wherever React code lives.
  {
    files: ["packages/hypr-tiling/**/*.{ts,tsx}", "apps/web/src/**/*.{ts,tsx}", "templates/*/src/**/*.{ts,tsx}", "templates/_shared/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat["recommended-latest"]],
    rules: {
      "react-hooks/exhaustive-deps": "error",
      // No render writes or reads a ref, except where a directive gives the reason.
      "react-hooks/refs": "error",
      // Compiler-only: they say the React Compiler can't optimise the code, not that it is wrong.
      "react-hooks/use-memo": "off",
      "react-hooks/preserve-manual-memoization": "off",
    },
  },

  { files: ["apps/web/src/**"], languageOptions: { globals: { ...globals.browser } } },
  {
    files: [
      "**/*.mjs",
      "scripts/**",
      "packages/hypr-tiling/scripts/**",
      "apps/web/scripts/**",
      "apps/web/prerender.mjs",
      "**/*.config.*",
    ],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ["**/*.cjs", "**/jest.config.js", "**/jest.dist.config.js", "**/jest.setup.js"],
    languageOptions: { sourceType: "commonjs", globals: { ...globals.node, ...globals.jest } },
  },
]);
