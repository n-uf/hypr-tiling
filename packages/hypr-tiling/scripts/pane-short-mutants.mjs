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
const SINGLE = `${PKG}/react/renderer/single`;
const REPORTS = `${SINGLE}/base/use-pane-short-reports.ts`;
const COMMANDS = `${SINGLE}/commands/use-renderer-commands.ts`;
const DISPATCH = `${SINGLE}/commands/use-command-dispatch.ts`;
const DIVIDER = `${SINGLE}/commands/use-divider-handlers.ts`;
const DRAG_HOST = `${SINGLE}/input/use-drag-host.ts`;
const HIT_READ = `${PKG}/react/renderer/drag-hit-read.ts`;
const ROUTER = `${PKG}/engine/command-router/helpers.ts`;
const EXPAND_TEST = "__tests__/pane-short-renderer.test.tsx";
const DROP_TEST = "__tests__/pane-short-drop-renderer.test.tsx";

export const MUTANTS = [
  {
    name: "fire only from the title-bar control: the keys silent",
    package: PKG,
    file: DISPATCH,
    find: "      if (verdict.step.paneShort !== undefined) {\n",
    replace: '      if (verdict.step.paneShort !== undefined && via !== "key") {\n',
    tests: [EXPAND_TEST],
    grep: "a key bound to the expand reports once too",
  },
  {
    name: "fire only from the title-bar control: the divider silent",
    package: PKG,
    file: DIVIDER,
    find: "      reportPaneShort(\n        short.map(",
    replace: "      if (Boolean(0)) reportPaneShort(\n        short.map(",
    tests: [EXPAND_TEST],
    grep: "the divider between two collapsed panes opens both as stored and reports the first one under its least size",
  },
  {
    name: "fire only from the title-bar control: the imperative dispatch silent",
    package: PKG,
    file: COMMANDS,
    find: "  useCommandHandle({ ...stage, state, fit, flush, dispatch, controls });\n",
    // The handle gets a dispatch of its own whose reports go nowhere: `Boolean` takes them, and keeps one identity.
    replace: [
      "  const silent: CommandDispatch = useCommandDispatch({ ...stage, paneShort: { ...stage.paneShort, reportPaneShort: Boolean }, state, flush });",
      "  useCommandHandle({ ...stage, state, fit, flush, dispatch: silent, controls });",
      "",
    ].join("\n"),
    tests: [EXPAND_TEST],
    grep: "an imperative dispatch reports once too",
  },
  {
    name: "fire on every refused drag frame",
    package: PKG,
    file: DRAG_HOST,
    find: "      feedSpineDwell(session, point);\n",
    replace:
      '      feedSpineDwell(session, point);\n      if (session.refusedFit != null) stage.paneShort.reportPaneShort([{ cause: "drop", leafId: session.sourceLeafId, applied: false, short: session.refusedFit }]);\n',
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
    file: DISPATCH,
    find: "          reportPaneShort([verdict.paneShort]);\n",
    replace: "",
    tests: [EXPAND_TEST],
    grep: "a pane the expand is refused for stays collapsed, still live, and reports once",
  },
  {
    name: "keep a stale refusal when the hit is not read (rearranging switched off mid-drag)",
    package: PKG,
    file: DRAG_HOST,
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
    file: REPORTS,
    find: [
      "  const paneShortTilesRef = useLatestRef(tiles);",
      "  // The words for a pane that came up short (`onPaneShort`), shown by that",
      "  // pane in the one status element, until the next action or",
      "  // `TILING_PANE_SHORT_MESSAGE_MS`.",
      "  const [paneShortNote, setPaneShortNote] = React.useState<PaneShortNote | null>(null);",
      "  const paneShortReportsRef = React.useRef<number>(0);",
      "  // Once per request: `onPaneShort` for each report, then the words of those",
      "  // the label gives words for (one request may report two panes: the divider).",
      "  const reportPaneShort = React.useCallback(",
      "    (events: ReadonlyArray<TilingPaneShortEvent>): void => {",
      "      if (events.length === 0) {",
      "        return;",
      "      }",
      "      const words: string[] = [];",
      "      let tile: string | null = null;",
      "      for (const event of events) {",
      "        onPaneShortRef.current?.(event);",
      "        // The words are about the pane that is short, and sit on it: not the pane acted on (a drop's dragged pane).",
      "        const pane: string = event.short.pane;",
      "",
    ].join("\n"),
    replace: [
      "  const paneShortTilesRef = useLatestRef(tiles);",
      "  const paneShortLayoutRef = useLatestRef(stage.props.layout);",
      "  // The words for a pane that came up short (`onPaneShort`), shown by that",
      "  // pane in the one status element, until the next action or",
      "  // `TILING_PANE_SHORT_MESSAGE_MS`.",
      "  const [paneShortNote, setPaneShortNote] = React.useState<PaneShortNote | null>(null);",
      "  const paneShortReportsRef = React.useRef<number>(0);",
      "  // Once per request: `onPaneShort` for each report, then the words of those",
      "  // the label gives words for (one request may report two panes: the divider).",
      "  const reportPaneShort = React.useCallback(",
      "    (events: ReadonlyArray<TilingPaneShortEvent>): void => {",
      "      if (events.length === 0) {",
      "        return;",
      "      }",
      "      const words: string[] = [];",
      "      let tile: string | null = null;",
      "      for (const event of events) {",
      "        onPaneShortRef.current?.(event);",
      "        // The words are about the pane that is short, and sit on it: not the pane acted on (a drop's dragged pane).",
      "        const tileAt = (at: typeof paneShortLayoutRef.current): string | undefined =>",
      '          at.kind === "leaf"',
      "            ? (at.id === event.leafId ? at.tileId : undefined)",
      '            : at.kind === "group"',
      "              ? at.members.find((member): boolean => member.id === event.leafId)?.tileId",
      "              : (tileAt(at.first) ?? tileAt(at.second));",
      "        const pane: string = tileAt(paneShortLayoutRef.current) ?? event.short.pane;",
      "",
    ].join("\n"),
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
