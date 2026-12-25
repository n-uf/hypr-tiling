#!/usr/bin/env node
// Red controls for `defaultPaneShortLabel` and `statusContainer` (W1-W3 in `__tests__/status-line.test.tsx`): each
// mutant is one way to get a rule wrong, and the property named in its `grep` must fail on it, by name.
//
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/status-line-mutants.mjs   (from the repo root)
// or run this file directly. Run it alone: it edits source files while the tests run.
//
// The W3 mutant keys the words in the host's element by their text. The same key on the line drawn by the pane would
// be no mutant: that card is placed after a measure, so it leaves and comes back for every report whatever its key.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const STATUS_LINE = `${PKG}/react/renderer/single/layers/pane-short-status.tsx`;
const REPORTS = `${PKG}/react/renderer/single/base/use-pane-short-reports.ts`;
const STATUS = "__tests__/status-line.test.tsx";

export const MUTANTS = [
  {
    name: "the words' node is kept when the words are equal",
    package: PKG,
    file: STATUS_LINE,
    find: "<span key={paneShortNote.report}>{paneShortNote.text}</span>",
    replace: "<span key={paneShortNote.text}>{paneShortNote.text}</span>",
    tests: [STATUS],
    grep: "W3",
  },
  {
    name: "the absolute placement is kept in the host's element",
    package: PKG,
    file: STATUS_LINE,
    find: '<div role="status" data-hpt-pane-short={paneShortNote != null ? paneShortNote.tile : undefined}>',
    replace: '<div role="status" style={{ position: "absolute" }} data-hpt-pane-short={paneShortNote != null ? paneShortNote.tile : undefined}>',
    tests: [STATUS],
    grep: "W2",
  },
  {
    name: "the line is made by another function than the export",
    package: PKG,
    file: REPORTS,
    find: ": defaultPaneShortLabel(event, title);\n",
    replace: ': defaultPaneShortLabel(event, title).replace("this pane", "the pane");\n',
    tests: [STATUS],
    grep: "W1",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/status-line-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
