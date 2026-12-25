#!/usr/bin/env node
// Red controls for "A pane that comes up short says so, once" (`onPaneShort` and its words:
// `__tests__/pane-short-renderer.test.tsx`, `__tests__/pane-short-drop-renderer.test.tsx`): each mutant is one way to
// get the rule wrong, and the clause named in its `grep` must fail on it, by name.
//
// The first control has three parts: the title-bar control and an imperative `dispatch` share the renderer's one
// command path (both dispatch as "command"), so "fire only from the title-bar control" is one mutant per other path:
// the keys silenced, the divider silenced, and the handle routing on its own and skipping the report.
//
// The list is read by the repo's runner, which applies each mutant, runs the named test and puts the file back:
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/pane-short-mutants.mjs   (from the repo root)
// Run this file directly to do the same: `node packages/hypr-tiling/scripts/pane-short-mutants.mjs [runner flags]`.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const RENDERER = `${PKG}/react/tiling-renderer.tsx`;
const HIT_READ = `${PKG}/react/renderer/drag-hit-read.ts`;
const ROUTER = `${PKG}/engine/command-router/helpers.ts`;
const EXPAND_TEST = "__tests__/pane-short-renderer.test.tsx";
const DROP_TEST = "__tests__/pane-short-drop-renderer.test.tsx";

export const MUTANTS = [
  {
    name: "fire only from the title-bar control: the keys silent",
    package: PKG,
    file: RENDERER,
    find: "      if (verdict.step.paneShort !== undefined) {\n",
    replace: '      if (verdict.step.paneShort !== undefined && via !== "key") {\n',
    tests: [EXPAND_TEST],
    grep: "a key bound to the expand reports once too",
  },
  {
    name: "fire only from the title-bar control: the divider silent",
    package: PKG,
    file: RENDERER,
    find: "      reportPaneShort(\n        short.map(",
    replace: "      if (Boolean(0)) reportPaneShort(\n        short.map(",
    tests: [EXPAND_TEST],
    grep: "the divider between two collapsed panes opens both as stored and reports the first one under its least size",
  },
  {
    name: "fire only from the title-bar control: the imperative dispatch silent",
    package: PKG,
    file: RENDERER,
    find: "      dispatch: (command: TilingCommand): void => {\n        dispatchCommand(command);\n      },\n",
    replace:
      '      dispatch: (command: TilingCommand): void => {\n        const verdict: TilingCommandVerdict = routeTilingCommandVerdict(requested.read(readCommandState()), command);\n        if ("step" in verdict) applyCommandStep(verdict.step, "command");\n      },\n',
    tests: [EXPAND_TEST],
    grep: "an imperative dispatch reports once too",
  },
  {
    name: "fire on every refused drag frame",
    package: PKG,
    file: RENDERER,
    find: "      feedSpineDwell(session, point);\n",
    replace:
      '      feedSpineDwell(session, point);\n      if (session.refusedFit != null) reportPaneShort([{ cause: "drop", leafId: session.sourceLeafId, applied: false, short: session.refusedFit }]);\n',
    tests: [DROP_TEST],
    grep: "is refused for room while held, and says nothing until the release",
  },
  {
    name: "report a drop refused for any reason, not only for room",
    package: PKG,
    file: HIT_READ,
    find: '    session.refusedFit = refusal?.code === "fit" ? refusal : null;\n',
    replace: "    session.refusedFit = refusal != null ? (refusal as DragHitSession[\"refusedFit\"]) : null;\n",
    tests: [DROP_TEST],
    grep: "a drop refused for a reason other than room keeps nothing to report on its release",
  },
  {
    name: "drop the event when the pane stays collapsed",
    package: PKG,
    file: RENDERER,
    find: "          reportPaneShort([verdict.paneShort]);\n",
    replace: "",
    tests: [EXPAND_TEST],
    grep: "a pane the expand is refused for stays collapsed, still live, and reports once",
  },
  {
    name: "keep a stale refusal when the hit is not read (rearranging switched off mid-drag)",
    package: PKG,
    file: RENDERER,
    find: "      if (!isRearrangeEnabled) {\n        // No hit is read, so a refusal kept from an earlier sample no longer applies: the release must not report it.\n        if (dragHitRef.current != null) {\n          dragHitRef.current.session.refusedFit = null;\n        }\n",
    replace: "      if (!isRearrangeEnabled) {\n",
    tests: [DROP_TEST],
    grep: "rearranging switched off after a refused hover: the release reports nothing",
  },
  {
    name: "fire for an expand that gets its least size",
    package: PKG,
    file: ROUTER,
    find: "  if (short == null) {\n    return { layout: next };\n  }\n",
    replace:
      '  if (short == null) {\n    return { layout: next, paneShort: { cause: "expand", leafId: id, applied: true, short: { code: "fit", pane: id, dimension: "height", needs: 0, gets: 0 } } };\n  }\n',
    tests: [EXPAND_TEST],
    grep: "an expand that gets its least size reports nothing and shows nothing",
  },
  {
    name: "show the words on the pane acted on, not the pane that is short",
    package: PKG,
    file: RENDERER,
    find: "        const pane: string = event.short.pane;\n",
    replace: "        const pane: string = findLeafById(readLayout(), event.leafId)?.tileId ?? event.short.pane;\n",
    tests: [DROP_TEST],
    grep: "the words sit on that pane, not the one dragged",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/pane-short-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
