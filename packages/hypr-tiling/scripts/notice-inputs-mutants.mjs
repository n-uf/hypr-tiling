#!/usr/bin/env node
// Red controls for the command notice told by inputs (N1-N4 in `__tests__/command-notice-inputs.test.tsx`) and for the
// resize half of the pane answers (C2, C3 in `__tests__/pane-answers.test.tsx`): each mutant is one way to get the
// rule wrong, and the property named in its `grep` must fail on it, by name.
//
// The list is read by the repo's runner, which applies each mutant, runs the named test and puts the file back:
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/notice-inputs-mutants.mjs   (from the repo root)
// Run this file directly to do the same: `node packages/hypr-tiling/scripts/notice-inputs-mutants.mjs [runner flags]`.
// Run it alone: it edits source files while the tests run.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const COMMAND_HANDLE = `${PKG}/react/renderer/single/commands/use-command-handle.ts`;
const COMMAND_STATE = `${PKG}/react/renderer/single/commands/use-command-state.ts`;
const NOTICE = `${PKG}/engine/command-notice.ts`;

const INPUTS = "__tests__/command-notice-inputs.test.tsx";
const ANSWERS = "__tests__/pane-answers.test.tsx";

const SIZE_COMPARE = "      seen.viewportWidth !== viewportSize.width ||\n      seen.viewportHeight !== viewportSize.height ||\n";

export const MUTANTS = [
  {
    name: "the notice is asked on every frame of a pane drag",
    package: PKG,
    file: COMMAND_HANDLE,
    find: "      seen == null ||\n      seen.readCommandState !== readCommandState ||\n",
    replace: '      seen == null ||\n      stage.machine.controller.getState().drag.phase === "dragging" ||\n      seen.readCommandState !== readCommandState ||\n',
    tests: [INPUTS],
    grep: "N2",
  },
  {
    name: "the viewport size is dropped from the notice compare (N1)",
    package: PKG,
    file: COMMAND_HANDLE,
    find: SIZE_COMPARE,
    replace: "",
    tests: [INPUTS],
    grep: "N1",
  },
  {
    name: "the viewport size is dropped from the notice compare (C2, C3)",
    package: PKG,
    file: COMMAND_HANDLE,
    find: SIZE_COMPARE,
    replace: "",
    tests: [ANSWERS],
    grep: "C2|C3",
  },
  {
    name: "one commit tells twice",
    package: PKG,
    file: NOTICE,
    find: "        return;\n      }\n      tell();\n    },\n",
    replace: "        return;\n      }\n      tell();\n      token += 1;\n      tell();\n    },\n",
    tests: [INPUTS],
    grep: "N1",
  },
  {
    name: "canRun reads the page's viewport rect, not the committed size",
    package: PKG,
    file: COMMAND_STATE,
    find:
      "        const size: { readonly width: number; readonly height: number } = viewportSizeRef.current;\n        return size.width > 1 && size.height > 1 ? { width: size.width, height: size.height } : null;\n",
    replace:
      "        const rect: DOMRect | null = measurementPort.measureViewportRect();\n        return rect == null ? null : { width: rect.width, height: rect.height };\n",
    tests: [INPUTS],
    grep: "N4",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/notice-inputs-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
