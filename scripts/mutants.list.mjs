// The mutants `scripts/mutants.mjs` runs: each property test with the mutants it claims to kill.
//
// A source mutant names a file, a `find` text that occurs exactly once in it, the `replace` text, and the test
// files that must fail with it. An arm entry (`arm: true`) is a stand-in that lives inside a property test and
// is asserted to fail there; it is listed so the list is complete, and the control run runs its test.

const PKG = "packages/hypr-tiling";
const SINGLE = `${PKG}/react/renderer/single`;
const HOST_REPORTS = `${SINGLE}/base/use-host-reports.ts`;
const REQUESTED = `${SINGLE}/base/use-requested-layout.ts`;
const SHORT_REPORTS = `${SINGLE}/base/use-pane-short-reports.ts`;
const SWITCHES = `${SINGLE}/base/use-interaction-switches.ts`;
const DRAG_HIT = `${SINGLE}/drawn/use-drag-hit.ts`;
const DRAWN_MAXIMIZE = `${SINGLE}/drawn/use-drawn-maximize.ts`;
const FOLD_FOCUS = `${SINGLE}/drawn/use-fold-focus.ts`;
const LIVE_DISPLAY = `${SINGLE}/drawn/use-live-drag-display.ts`;
const ARRIVAL_REPORTS = `${SINGLE}/held/use-arrival-reports.ts`;
const MOTION_SYNC = `${SINGLE}/held/use-leaf-motion-sync.ts`;
const COMMANDS = `${SINGLE}/commands/use-renderer-commands.ts`;
const COMMAND_HANDLE = `${SINGLE}/commands/use-command-handle.ts`;
const CONTROL_VERDICTS = `${SINGLE}/commands/use-pane-controls.ts`;
const DISPATCH = `${SINGLE}/commands/use-command-dispatch.ts`;
const FOCUS_COMMANDS = `${SINGLE}/commands/use-focus-commands.ts`;
const IDLE_SETTLE = `${SINGLE}/commands/use-idle-settle.ts`;
const MAXIMIZE_LIFT = `${SINGLE}/commands/use-maximize-lift.ts`;
const RESIZE_GESTURE = `${SINGLE}/commands/use-resize-gesture.ts`;
const DRAG_HOST = `${SINGLE}/input/use-drag-host.ts`;
const DRAG_INPUT = `${SINGLE}/input/use-drag-input.ts`;
const DRAG_SETTLE = `${SINGLE}/input/use-drag-settle.ts`;
const GROUP_PRESS = `${SINGLE}/input/use-group-press.ts`;
const HOVER_LOG = `${SINGLE}/input/use-live-hit-log.ts`;
const KEY_DOWN = `${SINGLE}/input/use-key-down.ts`;
const KEY_LISTENERS = `${SINGLE}/input/use-keyboard-listeners.ts`;
const REARM = `${SINGLE}/input/use-spring-load-rearm.ts`;
const SPINE_DWELL = `${SINGLE}/input/use-spine-dwell.ts`;
const WATCHDOG = `${SINGLE}/input/use-drag-watchdog.ts`;
const DRAW_DIVIDER = `${SINGLE}/branch/draw-split-divider.tsx`;
const DRAW_GROUP = `${SINGLE}/branch/draw-group.tsx`;
const DRAW_LEAF = `${SINGLE}/branch/draw-leaf.tsx`;
const DRAW_MASTER = `${SINGLE}/branch/draw-master.tsx`;
const DRAW_MAXIMIZED = `${SINGLE}/branch/draw-maximized-split.tsx`;
const DRAW_PANES = `${SINGLE}/branch/draw-panes.tsx`;
const DRAW_SPLIT = `${SINGLE}/branch/draw-split.tsx`;
const FOLDED_SPLIT = `${SINGLE}/branch/use-render-folded-split.tsx`;
const POOL_ENTRIES = `${SINGLE}/branch/use-stable-pane-entries.ts`;
const RENDER_BRANCH = `${SINGLE}/branch/use-render-branch.ts`;
const SPLIT_BOX = `${SINGLE}/branch/split-box.ts`;
const TILE_ARGS = `${SINGLE}/branch/leaf-tile-args.ts`;
const PANE_BARS = `${SINGLE}/layers/pane-bars.tsx`;
const HIT_OPEN = `${PKG}/react/renderer/drag-spine-open.ts`;
const SPLIT_DIVIDER = `${PKG}/react/renderer/split-divider.ts`;
const SPINE_RAIL = `${PKG}/react/renderer/drag-spine-rail.ts`;
const HIT_BUILD = `${PKG}/react/renderer/drag-hit-session.ts`;
const HIT_READ = `${PKG}/react/renderer/drag-hit-read.ts`;
const LAYOUT_PLACES = `${PKG}/react/renderer/layout-places.ts`;
const HEADER_CLASSES = `${PKG}/react/renderer/header-control-classes.ts`;
const BAR_CONTROLS = `${PKG}/react/renderer/title-bar-controls.tsx`;
const TILE_HEADER = `${PKG}/react/renderer/default-tile-header.tsx`;
const CHROME_CSS = `${PKG}/react/renderer/chrome-interaction-css.ts`;
const SET_RENDERER = `${PKG}/react/renderer/workspace-set/workspace-set-renderer.tsx`;
const SET_MEMORY = `${PKG}/react/renderer/workspace-set/use-set-memory.ts`;
const SET_REQUESTS = `${PKG}/react/renderer/workspace-set/use-set-requests.ts`;
const SET_READS = `${PKG}/react/renderer/workspace-set/use-set-reads.ts`;
const SET_REPORTS = `${PKG}/react/renderer/workspace-set/use-set-reports.ts`;
const SET_STEPS = `${PKG}/react/renderer/workspace-set/use-set-steps.ts`;
const SET_APPLY = `${PKG}/react/renderer/workspace-set/use-apply-workspace-step.ts`;
const SET_TAB_DROP = `${PKG}/react/renderer/workspace-set/use-workspace-tab-drop.ts`;
const SET_HANDLE = `${PKG}/react/renderer/workspace-set/use-set-command-handle.ts`;
const SET_DWELL = `${PKG}/react/renderer/workspace-set/use-spring-load-dwell.ts`;
const SET_SPRING = `${PKG}/react/renderer/workspace-set/use-spring-loaded-tabs.ts`;
const DRAWN = "__tests__/split-drawn.test.tsx";
const REPAIR = "__tests__/layout-repair-properties.test.ts";
const UNIT_SQUARE = "__tests__/unit-square.test.ts";
const SCROLL = "__tests__/stable-pane-scroll.test.tsx";
const ARRIVAL = "__tests__/workspace-arrival-motion.test.tsx";
const FOLD_FLIP = "__tests__/workspace-arrival-fold-flip.test.tsx";
const LEAF_MOTION = `${PKG}/engine/leaf-motion/motion.ts`;
const LEAF_MOTION_TEST = "__tests__/leaf-motion.test.ts";
const LEAF_RENDERER = "__tests__/leaf-motion-renderer.test.tsx";
const LEAF_FRAME = `${PKG}/react/leaf-motion-dom/measure.ts`;
const MAX_GLIDE = "__tests__/maximize-glide.test.tsx";
const HELD_LOOK = "__tests__/held-look-renderer.test.tsx";
const MAXIMIZE = "__tests__/pane-node-moves.test.tsx";
const PANE_SIZING = `${PKG}/engine/pane-sizing.ts`;
const LEAF_GEOMETRY = `${PKG}/engine/leaf-geometry/split-tree.ts`;
const FOLD_FLOORS = `${PKG}/engine/fold-layout/floors.ts`;
const FOLD_CACHE = `${PKG}/engine/fold-layout/cache.ts`;
const FOLD_PLAN = `${PKG}/engine/fold-layout/plan.ts`;
const FOLD_LAYOUT_TEST = "__tests__/fold-layout.test.ts";
const FOLD_RENDERER = "__tests__/fold-renderer.test.tsx";
const FOLD_DROP = "__tests__/folded-drop-targets.test.ts";
const FOLD_DRAG = "__tests__/fold-drag-renderer.test.tsx";
const SPINE_OPEN = `${PKG}/engine/spine-open.ts`;
const SPINE_OPEN_TEST = "__tests__/spine-open.test.ts";
const PARKED = "a held pane parked on a spine";
const HIT_SESSION = "__tests__/drag-hit-session.test.ts";
const KEPT_ORDER = `${PKG}/react/use-kept-order-keys.ts`;
const KEPT_ORDER_TEST = "__tests__/use-kept-order-keys.test.tsx";
const UNDRAWN = "__tests__/stable-pane-undrawn.test.tsx";
const GOLDEN_CLASSIFY = `${PKG}/__tests__/golden/classify.ts`;
const GOLDEN_CLASSIFY_TEST = "__tests__/golden-classify.test.ts";
const DRAG_OPS = `${PKG}/engine/drag-tree/ops.ts`;
const DRAG_MOVES = `${PKG}/engine/drag-tree/moves.ts`;
const STILL = "__tests__/still-panes.test.ts";
const MAX_DRAG = "__tests__/maximized-drag.test.tsx";
const SPRING_MAX = "__tests__/spring-load-maximized.test.tsx";
const MAX_LIFT = `${PKG}/engine/maximize-lift.ts`;
const DRAG_SELECTORS = `${PKG}/engine/drag-machine/selectors.ts`;
const CURRENT_PROPS = "__tests__/current-props-renderer.test.tsx";
const ROUTER = `${PKG}/engine/command-router/router.ts`;
const ROUTER_PLAN = `${PKG}/engine/command-router/plan.ts`;
const ROUTER_WORKSPACE = `${PKG}/engine/command-router/workspace.ts`;
const ROUTER_TARGETS = `${PKG}/engine/command-router/targets.ts`;
const ROUTER_TEST = "__tests__/command-router.test.ts";
const WORKSPACE_MEMORY = `${PKG}/engine/workspace-memory.ts`;
const COMMAND_STEP = `${PKG}/engine/command-step.ts`;
const COMMAND_CHAIN = `${PKG}/engine/command-chain.ts`;
const COMMAND_STEP_TEST = "__tests__/command-step.test.ts";
const COMMAND_CHAIN_TEST = "__tests__/command-chain.test.ts";
const PREDICATE = "__tests__/command-predicate-renderer.test.tsx";
const RESIZE_END = "__tests__/resize-end-report-renderer.test.tsx";
const IDLE_LATE = "__tests__/idle-settle-late-host-renderer.test.tsx";
const CHAIN_RENDERER = "__tests__/command-chain-renderer.test.tsx";
const COMMAND_NOTICE = `${PKG}/engine/command-notice.ts`;
const COMMAND_NOTICE_TEST = "__tests__/command-notice.test.ts";
const SPRING_LOAD = "__tests__/workspace-spring-load-wiring.test.tsx";
const PANE_CONTROLS = `${PKG}/engine/pane-controls.ts`;
const TITLE_BAR = "__tests__/title-bar-router-renderer.test.tsx";
const FORCED_COLORS = "__tests__/forced-colors-focus.test.tsx";
const PANE_CONTROLS_TEST = "__tests__/pane-controls.test.ts";
const THEME_ACCENTS = `${PKG}/react/theme/accents.ts`;
const THEME_BUILTINS = `${PKG}/react/theme/builtins.ts`;
// The dim of a dead control as theme/accents.ts writes it: the filter chain inside the class, and the declaration around it.
const DEAD_DIM_CHAIN =
  "var(--tw-blur,)_var(--tw-brightness,)_var(--tw-contrast,)_var(--tw-grayscale,)_var(--tw-hue-rotate,)_var(--tw-invert,)_var(--tw-saturate,)_var(--tw-sepia,)_var(--tw-drop-shadow,)_opacity(var(--hpt-control-dim,0.38))";
const deadDimDeclaration = (literal) => `export const DEAD_CONTROL_DIM =\n  "${literal}";\n`;
const SPLIT_SIZING = `${PKG}/engine/split/sizing.ts`;
const SPLIT_COLLAPSE = `${PKG}/engine/split/collapse.ts`;
const SPLIT_INTERNAL_COLLAPSE = `${PKG}/engine/split/internal-collapse.ts`;
const STATE_TEST = "__tests__/state.test.ts";
const COLLAPSE_PINNED = "__tests__/collapse-beside-pinned.test.ts";
/** The fill rule's test: a split is left alone where either child is collapsed along it. */
const FILL_EXEMPTION = "    !isCollapsedAlong(normalizedFirst, node.axis) &&\n    !isCollapsedAlong(normalizedSecond, node.axis) &&\n";
const DRAG_RECOVERY = `${PKG}/engine/drag-recovery.ts`;
const DRAG_RECOVERY_TEST = "__tests__/drag-recovery.test.ts";
const HELD_ENDS = "__tests__/drag-held-ends.test.tsx";
const PANE_SWITCHING = `${PKG}/engine/pane-switching/navigation.ts`;
const PANE_SWITCHING_TEST = "__tests__/pane-switching.test.ts";
const PANE_TABS = "__tests__/pane-tab-router-renderer.test.tsx";
const PANE_NUMBERS = "__tests__/pane-number-properties.test.tsx";
/** The idle settle's arming, up to its timer's first line (the mutant settles a layout read when it was armed). */
const IDLE_SETTLE_ARM = [
  "    cancelLayoutIdleSettle();",
  "    layoutIdleSettleHandleRef.current = frameLoop.setTimer(",
  "      (): void => {",
  "        layoutIdleSettleHandleRef.current = null;",
  "",
];
/** The dispatch the branch renderer hands every title bar (one command kind goes elsewhere in each mutant). */
const BRANCH_DISPATCH = "        dispatchCommandRef,\n";
const branchDispatches = (kind, body) =>
  [
    "        dispatchCommandRef: {",
    "          current: (command, via): boolean => {",
    `            if (command.kind !== "${kind}") return dispatchCommandRef.current(command, via);`,
    ...body,
    "          },",
    "        },",
    "",
  ].join("\n");
/** The renderer's focus report point: the request, then the report (the mutant swaps them). */
const REQUEST_THEN_REPORT_FOCUS = [
  "      requested.request({ focusedLeafId: leafId });",
  "      controller.updateFocusHistory(",
  "        (history: FocusHistory): FocusHistory =>",
  "          pushFocusHistory(history, leafId),",
  "      );",
  "      controller.setFocus(leafId);",
  "      // The pane already focused (DOM focus returning to it, a maximize moving",
  "      // DOM focus there, a focus command moving DOM focus to the pane it just",
  "      // reported) is no other pane: nothing to report.",
  "      if (leafId !== before) {",
  '        onFocusedLeafChange?.(leafId, "input");',
  "      }",
  "",
];
/**
 * The set-mode wrapper's workspace step: the set, a drop's moves and the switch, then the arrival (the mutant swaps
 * them). The first {@link SET_THEN_ARRIVAL_SWITCH} lines are the set, the moves and the switch.
 */
const SET_THEN_ARRIVAL = [
  "      if (next !== current) {",
  "        emitSet(next);",
  "      }",
  "      if (moved != null) {",
  "        // A drop's move: one report per pane that moved (a group's members, in tab order).",
  "        for (const leafId of moved.leafIds) {",
  "          onMoveLeafRef.current?.(leafId, from, moved.to);",
  "        }",
  "      }",
  "      if (switched) {",
  "        onWorkspaceSwitchRef.current?.({ from, to: next.activeId, via: switchVia });",
  "      }",
  "      if (focusChanged && nextFocus != null) {",
  "        handleFocusedLeafChange(nextFocus, focusReason);",
  "      }",
  "      if (nextMaximize !== maximize) {",
  "        handleMaximizedLeafChange(nextMaximize, maximizeReason);",
  "      }",
  "",
];
const SET_THEN_ARRIVAL_SWITCH = 12;
const PANE_OVERSCROLL = `${PKG}/react/pane-overscroll.ts`;
const PANE_OVERSCROLL_TEST = "__tests__/pane-overscroll.test.tsx";
const LATEST_REF = `${PKG}/react/use-latest-ref.ts`;
const LATEST_REF_TEST = "__tests__/latest-ref.test.tsx";
const REF_WRITES_TEST = "__tests__/ref-writes.test.tsx";
const MIRRORED_STATE = `${PKG}/react/use-mirrored-state.ts`;
const MIRRORED_STATE_TEST = "__tests__/mirrored-state.test.tsx";
const SET_CONTROLLER = `${PKG}/react/workspace-set-controller/use-view-edits.ts`;
const SET_CONTROLLER_TEST = "__tests__/workspace-set-controller.test.tsx";
/** The set controller's newest set (base, local trees, local active id), as `switchTo` reads it. */
const NEWEST_SET = [
  "      const current: TilingWorkspaceSet = viewedWorkspaceSet(",
  "        baseSetRef.current,",
  "        localTreesRef.current,",
  "        localActiveIdRef.current,",
  "      );\n",
].join("\n");

// The site (its tests run from apps/web on the site's jest config).
const WEB = "apps/web";
const STRIP = `${WEB}/src/shortcuts.tsx`;
const STRIP_TEST = "src/shortcuts-can-run.test.ts";
// The home tiles' title-bar buttons and their keyboard focus ring.
const HOME_RING = `${WEB}/src/focus-ring.ts`;
const HOME_RING_TEST = "src/home-focus-ring.test.tsx";
const WATCHED_REF = `${WEB}/src/watched-ref.ts`;
const WATCHED_REF_TEST = "src/watched-ref.test.tsx";

/** A stand-in inside a property test: `grep` selects the test that asserts it fails. */
const arm = (name, test, grep) => ({ name, package: PKG, tests: [test], grep, arm: true });

/** The repair suite's stand-ins and the property each must fail (the test file asserts the kill). */
const REPAIR_ARM = {
  identity: "P4",
  "always collapse": "S",
  "strip everything": "S",
  "always the default dwindle": "P7",
  "repair stores 0.5 where placement squeezes": "P4",
  "repair writes a ratio under a fixed lead": "S",
  "keep rule 2": "S",
  "keep rule 3": "S",
  "no 1 px guard": "P2",
  "floor callback still lifts": "F",
  "nested half gutter kept": "F",
  "old ratio bound": "L",
  "cross pin uncut": "Sound",
  "divider a full gutter under the gutter": "Sound",
  "kept side without net true": "X",
  "need from the split's own children summed without placement's net": "F",
  "raw ratio, not storedRatio": "X",
  "a collapse turns to the other axis": "K",
  "a fresh copy of what the repair left alone": "K",
};

/** The repair's tail, and the geometry rebuild it once had (put back by two mutants). */
const REPAIR_TAIL = "  return geometryNormalizeLayout(working, widthPx, heightPx, options.config, options.tiles);";
const geometryRebuild = (onlyWhereTheRebuiltFits) =>
  [
    "  const healed = geometryNormalizeLayout(working, widthPx, heightPx, options.config, options.tiles);",
    "  const sized = { expectedTileIds, containerWidthPx: widthPx, containerHeightPx: heightPx, config: options.config };",
    "  const post = assessIntegrityCore(healed, sized);",
    "  if (post.hasZeroAreaLeaf || post.hasOverlappingLeaves) {",
    "    const rebuilt = geometryNormalizeLayout(rebuildForIntegrityFailure(node, options, expectedTileIds), widthPx, heightPx, options.config, options.tiles);",
    onlyWhereTheRebuiltFits
      ? "    const again = assessIntegrityCore(rebuilt, sized);\n    if (!again.hasZeroAreaLeaf && !again.hasOverlappingLeaves) return rebuilt;"
      : "    return rebuilt;",
    "  }",
    "  return healed;",
  ].join("\n");

export const MUTANTS = [
  // The renderer draws what the layout says (split-drawn: drawn boxes equal resolveLayoutGeometry; dividers stop
  // each side at its need).
  {
    name: "renderer: a pin across is not cut to its box",
    package: PKG,
    file: SPLIT_BOX,
    find: "return pin != null && pin < crossContainerSizePx ? pin : null;",
    replace: "return pin != null ? pin : null;",
    tests: [DRAWN],
  },
  {
    name: "renderer: a leaf's own pin set inline on its wrapper",
    package: PKG,
    file: DRAW_LEAF,
    find: "const leafWrapperStyle: React.CSSProperties = {};",
    replace: "const leafWrapperStyle: React.CSSProperties = { width: node.sizing?.widthPx, height: node.sizing?.heightPx };",
    tests: [DRAWN],
  },
  {
    name: "renderer: a full divider in a box under its gutter",
    package: PKG,
    file: DRAW_DIVIDER,
    find: "? Math.min(boundaryGutterPx, Math.max(0, axisContainerSizePx))",
    replace: "? boundaryGutterPx",
    tests: [DRAWN],
  },
  // The split's decision is the layout's; the sides it draws with now feed the divider's stops and the fixed-length
  // checks, so the first side's need is dropped there.
  {
    name: "renderer: the first side drawn without its need",
    package: PKG,
    file: SPLIT_BOX,
    find: "const sides: { a: SplitSide; b: SplitSide } = kept ?? splitDecisionSides(node, config, drawnTileSizing);",
    replace:
      "const sides: { a: SplitSide; b: SplitSide } = { a: { ...(kept ?? splitDecisionSides(node, config, drawnTileSizing)).a, need: undefined }, b: (kept ?? splitDecisionSides(node, config, drawnTileSizing)).b };",
    tests: [DRAWN],
  },
  // A drawing path passes no least size: the split is decided again from its sides (`decideSplit`), which never read a
  // pane's least size, instead of read from the layout call (`min` inside). The property is "drawn equals layout".
  {
    name: "renderer: a drawing path passes no least size (an unfolded split decided again from its sides)",
    package: PKG,
    file: SPLIT_BOX,
    find: "? layoutSplitDecisions(displayLayout, { x: 0, y: 0, width: viewportSize.width, height: viewportSize.height }, config, drawnTileSizing).get(node.id)",
    replace: '? layoutSplitDecisions(displayLayout, { x: 0, y: 0, width: viewportSize.width, height: viewportSize.height }, config, drawnTileSizing).get("")',
    tests: [DRAWN],
    grep: "drawn equals layout",
  },
  {
    name: "renderer: a pinned side drawn content-sized",
    package: PKG,
    file: SPLIT_BOX,
    find: "return pxBasis(decidedPx);",
    replace: 'return { flexGrow: 0, flexShrink: 0, flexBasis: "auto" };',
    tests: [DRAWN],
  },
  {
    name: "divider: the old ratio bound instead of the split decision",
    package: PKG,
    file: SPLIT_DIVIDER,
    find: [
      "  return decideSplit(",
      "    extentPx,",
      "    gutterPx,",
      "    storedRatio(candidate),",
      "    { need: first.need, net: first.net, ...(first.max != null ? { max: first.max } : {}) },",
      "    { need: second.need, net: second.net, ...(second.max != null ? { max: second.max } : {}) },",
      "  ).ratio;",
    ].join("\n"),
    replace: [
      "  const room: number = Math.max(1, extentPx - gutterPx);",
      "  const lo: number = (first.need ?? 0) / room;",
      "  return Math.min(Math.max(storedRatio(candidate), lo), Math.max(lo, 1 - (second.need ?? 0) / room));",
    ].join("\n"),
    tests: [DRAWN],
  },

  // The repair.
  // A ratio is written only where the returned tree's own layout reads it: the tree is laid out again after the write
  // (`repairRatios`, at most `splitDepth` passes), and a split that read its ratio only in the first layout goes back to
  // its stored ratio.
  //
  // Two source mutants of that loop are EQUIVALENT on the measured population, so they are not listed (a listed mutant
  // must be killed): `while (passes < bound)` -> `while (passes < 1)` (one pass, not depth passes) and
  // `write(node, current, …)` -> `write(current, current, …)` (each pass starting from what the last one wrote, not from
  // the stored ratio). Measured by "E: the repair stores the stored ratio's effect in its box" over 3055 cases: a repair
  // of one pass, of the full bound, and every ratio in effect written at once move 0 boxes against the tree drawn
  // as stored (0, 0 and 0 violations), so no tree of the population tells the variants apart: the pass bound and the
  // start from the stored ratio are the repair's argument (levels settle one pass each; no effect of an effect), not a
  // behaviour a case of this population can break. Ran on 2026-12-08: both survived. The old entry of this list (a count
  // of splits as the bound) stopped matching in 0867b999 and is removed with them.
  // A saved tree that does not fit the size stays as saved: the set's geometry step replaces it only by a tree that is ok there.
  {
    name: "workspace set: the settle of a tree that does not fit replaces the saved one",
    package: PKG,
    file: `${PKG}/engine/workspaces/repair.ts`,
    find: "if (!assertLayoutIntegrity(fitted, size).ok) {",
    replace: "if (false && !assertLayoutIntegrity(fitted, size).ok) {",
    tests: ["__tests__/persisted-workspace-set.test.ts"],
    grep: "does not fit the size stays as saved",
  },
  {
    name: "repair: stores the drawn ratio whatever decides the split",
    package: PKG,
    file: `${PKG}/engine/normalize/geometry.ts`,
    find: '(decided.geometry.step === "ratio" || (decided.geometry.step === "squeezed" && decided.geometry.divider != null));',
    replace: "true;",
    tests: [REPAIR],
  },
  {
    name: "repair: a pane landed at a 1 px floor counts as zero-area",
    package: PKG,
    file: `${PKG}/engine/normalize/geometry-internal.ts`,
    find: "const GEOMETRY_ZERO_AREA_EPS_PX: number = 1 - 1e-6;",
    replace: "const GEOMETRY_ZERO_AREA_EPS_PX: number = 1;",
    // The divider test once caught it through a geometry rebuild after the drag; the repair no longer has one, so the
    // flag only reaches the report (a repaired tree that fits comes out not ok).
    tests: [REPAIR],
  },
  // The repair keeps a tree with sound tiles at any size (K), and the report's rebuild flag is the tile check (R).
  {
    name: "repair: a tree with a pane under 1 px swapped where the rebuilt tree fits",
    package: PKG,
    file: `${PKG}/engine/normalize/reconcile.ts`,
    find: REPAIR_TAIL,
    replace: geometryRebuild(true),
    tests: [REPAIR],
  },
  {
    name: "repair: a tree with a pane under 1 px always rebuilt",
    package: PKG,
    file: `${PKG}/engine/normalize/reconcile.ts`,
    find: REPAIR_TAIL,
    replace: geometryRebuild(false),
    tests: [REPAIR],
  },
  {
    name: "report: requiresRebuild counts a zero-area or overlapping pane",
    package: PKG,
    file: `${PKG}/engine/normalize/integrity-internal.ts`,
    find: "const requiresRebuild: boolean = tileSlotBroken;",
    replace: "const requiresRebuild: boolean = tileSlotBroken || hasZeroAreaLeaf || hasOverlappingLeaves;",
    tests: [REPAIR],
  },
  {
    name: "report: ok with a size ignores a zero-area or overlapping pane",
    package: PKG,
    file: `${PKG}/engine/normalize/integrity-internal.ts`,
    find: "? !requiresRebuild && !hasZeroAreaLeaf && !hasOverlappingLeaves && !hasFillSlack",
    replace: "? !requiresRebuild && !hasFillSlack",
    tests: [REPAIR],
  },

  // The folded layout: one floor per pane and the pin rules, against the recorded plans (fold-layout).
  {
    name: "one floor: the fold chain's asked floor alone",
    package: PKG,
    file: FOLD_FLOORS,
    find: "return Math.max(asked, drawable, 1);",
    replace: "return Math.max(asked, 1);",
    tests: [FOLD_LAYOUT_TEST],
  },
  {
    name: "one floor: the resize floor alone",
    package: PKG,
    file: FOLD_FLOORS,
    find: "return Math.max(asked, drawable, 1);",
    replace: "return Math.max(drawable, 1);",
    tests: [FOLD_LAYOUT_TEST],
  },
  {
    name: "pin rule: a collapsed pane's title bar is not exact",
    package: PKG,
    file: PANE_SIZING,
    find: '  if (node.kind === "leaf" && node.collapsed === true && (node.collapsedDimension ?? dimension) === dimension) return pin;\n',
    replace: "",
    tests: [FOLD_LAYOUT_TEST],
  },
  {
    name: "pin rule: a collapsed pane's pin is exact in its other dimension too",
    package: PKG,
    file: PANE_SIZING,
    find: '  if (node.kind === "leaf" && node.collapsed === true && (node.collapsedDimension ?? dimension) === dimension) return pin;\n',
    replace: '  if (node.kind === "leaf" && node.collapsed === true) return pin;\n',
    tests: [FOLD_LAYOUT_TEST],
  },
  {
    name: "pin rule: a pin is counted in full",
    package: PKG,
    file: PANE_SIZING,
    find: "return Math.min(pin, floorPx);",
    replace: "return pin;",
    tests: [FOLD_LAYOUT_TEST],
  },
  {
    name: "pin rule: a pin under 1 px sets a floor",
    package: PKG,
    file: PANE_SIZING,
    find: "return pin != null && pin >= 1 ? pin : null;",
    replace: "return pin;",
    tests: ["__tests__/fold-plan.test.ts", FOLD_LAYOUT_TEST],
  },
  {
    name: "pin rule: the geometry's floor ignores the pin",
    package: PKG,
    file: LEAF_GEOMETRY,
    find: "return { min: pinnedFloorPx(node, splitAxisDimension(axis), floor, config), net: !resolved.isChromeFloor };",
    replace: "return { min: floor, net: !resolved.isChromeFloor };",
    tests: [REPAIR],
  },
  // The drag over a folded layout: it hit-tests and judges the layout drawn, with the drawn fold order.
  {
    name: "folded drag: the drag lays out without the fold",
    package: PKG,
    file: DRAG_OPS,
    find: "    ...(laid.fold != null ? { fold: laid.fold } : {}),\n",
    replace: "",
    tests: [FOLD_DROP, FOLD_DRAG],
  },
  {
    name: "folded drag: the drop commits another fold order than its preview",
    package: PKG,
    file: DRAG_SETTLE,
    find: "controller.setFoldOrder(foldOrderOf(committed.order));",
    replace: "void committed;",
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: the fold order list reset on a focus change",
    package: PKG,
    file: FOLD_FOCUS,
    find: "order === foldOrder ? drawnFoldOrder : foldOrderToFront(order, foldFocusTileId),",
    replace: "order[0] === foldFocusTileId && order.length === 1 ? order : [foldFocusTileId],",
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: a focus change stores another order array than the one drawn",
    package: PKG,
    file: FOLD_FOCUS,
    find: "order === foldOrder ? drawnFoldOrder : foldOrderToFront(order, foldFocusTileId),",
    replace: "foldOrderToFront(order, foldFocusTileId),",
    tests: ["__tests__/workspace-memory-fold.test.tsx"],
  },
  {
    name: "folded drag: the renderer passes no rail offset to the drag",
    package: PKG,
    file: DRAG_HIT,
    find: "      railOffset: readRailOffset,\n",
    replace: "",
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: a right-to-left rail's offset read as if from the left",
    package: PKG,
    file: SPINE_RAIL,
    find: "return rtl ? element.scrollWidth - element.clientWidth + element.scrollLeft : element.scrollLeft;",
    replace: "return element.scrollLeft;",
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: a rail across read by its vertical scroll",
    package: PKG,
    file: SPINE_RAIL,
    find: '  if (axis === "x") {\n    return element.scrollTop;',
    replace: '  if (axis === "x" || axis === "y") {\n    return element.scrollTop;',
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: a scrolling rail across keeps the page's direction",
    package: PKG,
    file: FOLDED_SPLIT,
    find: '...(railScrolls ? { direction: "ltr" as const } : {}),',
    replace: "",
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: a label on a scrolling rail across takes the rail's direction",
    package: PKG,
    file: FOLDED_SPLIT,
    find: '{...(railScrolls && !isHorizontal ? { dir: "auto" } : {})}',
    replace: "",
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: a cancelled carry stores no fold order",
    package: PKG,
    file: DRAG_SETTLE,
    find: "      controller.setFoldOrder(carriedEnd);",
    replace: "      void carriedEnd;",
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: move mode keeps running when the layout folds",
    package: PKG,
    file: KEY_LISTENERS,
    find: "      !isLeafRearrangeEligible(moveModeState.sourceLeafId) ||\n      isLayoutFolded ||\n",
    replace: "      !isLeafRearrangeEligible(moveModeState.sourceLeafId) ||\n",
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: a custom tile told a touch picks up while folded",
    package: PKG,
    file: TILE_ARGS,
    find: "isTouchRearrangeEnabled: isLeafRearrangeEligible(node.id) && isTouchRearrangeEnabled,",
    replace: "isTouchRearrangeEnabled: isLeafRearrangeEligible(node.id),",
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: a custom tile told a touch never picks up",
    package: PKG,
    file: TILE_ARGS,
    find: "isTouchRearrangeEnabled: isLeafRearrangeEligible(node.id) && isTouchRearrangeEnabled,",
    replace: "isTouchRearrangeEnabled: false,",
    tests: [FOLD_DRAG],
  },
  // Parking a held pane on a spine opens it. These run on the libraries' source while placement's rule is unreleased:
  // `node scripts/mutants.mjs --jest-config jest.live.config.js` (a local config, not in the repo).
  {
    name: "parking on a spine: the dwell fires at once",
    package: PKG,
    file: SPINE_OPEN,
    find: "  return resolveSpringLoadConfig(capability ?? {});",
    replace: "  return { dwellMs: 0 };",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: the open puts the pane after the held one",
    package: PKG,
    file: HIT_OPEN,
    find: "      foldOrder: spineOpenOrder(known.drag.lift.order, pane),",
    replace:
      "      foldOrder: [known.sourceLeafId, ...spineOpenOrder(known.drag.lift.order, pane).filter((k: string): boolean => k !== known.sourceLeafId)],",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: the order stored, the drag not laid out again",
    package: PKG,
    file: SPINE_DWELL,
    find: "    setDragHit({ session: next, lift: hold.lift });",
    replace: "    controller.setFoldOrder(next.foldOrder);",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: the dwell keyed by the rail (another segment of it continues the dwell)",
    package: PKG,
    file: SPINE_OPEN,
    find: '  return dwellReducer<string, never>(state, { type: "hover", t, key }, { dwell: config.dwellMs });',
    replace:
      '  return state.phase === "dwelling" && key !== null ? { ...state, key } : dwellReducer<string, never>(state, { type: "hover", t, key }, { dwell: config.dwellMs });',
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: leaving the opened pane folds it again",
    package: PKG,
    file: SPINE_DWELL,
    find: "    const spent: SpineDwellState = spineDwellRef.current;",
    replace: [
      "    if (key === null && session.opens > 0 && session.drag.lift.order[0] !== session.arrival.order[0]) {",
      "      openParkedSpine(session.arrival.order[0]!);",
      "    }",
      "    const spent: SpineDwellState = spineDwellRef.current;",
    ].join("\n"),
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: Escape stores the end order",
    package: PKG,
    file: HIT_BUILD,
    find: "  if (session.released && (session.opens > 0 || session.carried != null)) {",
    replace: "  if (session.opens > 0 || session.carried != null) {",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: a drop stores the lift's order",
    package: PKG,
    file: DRAG_SETTLE,
    find: "controller.setFoldOrder(foldOrderOf(committed.order));",
    replace: "controller.setFoldOrder(foldOrderOf(dragHitRef.current?.session.drag.lift.order ?? committed.order));",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: the held pane's own segment dwells",
    package: PKG,
    file: SPINE_OPEN,
    find: "  if (folded == null || inEdgeZoneWithRoom || held.has(folded)) return null;",
    replace: "  if (folded == null || inEdgeZoneWithRoom) return null;",
    tests: [SPINE_OPEN_TEST],
  },
  {
    name: "parking on a spine: the dwell not reset when a drag ends",
    package: PKG,
    file: SPINE_DWELL,
    find: "  const stopSpineDwell = (): void => {\n    spineDwellRef.current = SPINE_DWELL_IDLE;\n",
    replace: "  const stopSpineDwell = (): void => {\n",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: an end zone with room dwells",
    package: PKG,
    file: SPINE_OPEN,
    find: "  if (folded == null || inEdgeZoneWithRoom || held.has(folded)) return null;",
    replace: "  if (folded == null || held.has(folded)) return null;",
    tests: [SPINE_OPEN_TEST],
  },
  {
    name: "parking on a spine: the rail steps past its content",
    package: PKG,
    file: SPINE_DWELL,
    find: "    const offset: number = edgeScrollStep(zone.fold.rail, zone.along, point, zone.offset, zone.max, now - running.last);",
    replace: "    const offset: number = edgeScrollStep(zone.fold.rail, zone.along, point, zone.offset, Infinity, now - running.last);",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: the hit not read again after a rail step",
    package: PKG,
    file: SPINE_DWELL,
    find: "    spineScrollRef.current = { handle: frameLoop.requestFrame(stepSpineScroll), last: now };\n    readSpineAgain();\n",
    replace: "    spineScrollRef.current = { handle: frameLoop.requestFrame(stepSpineScroll), last: now };\n",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: the open's order is the pane alone",
    package: PKG,
    file: SPINE_OPEN,
    find: "  return foldOrderToFront(liftOrder, pane);",
    replace: "  return [pane];",
    tests: [SPINE_OPEN_TEST],
  },
  {
    name: "parking on a spine: the open builds its order itself, not with the click's function",
    package: PKG,
    file: HIT_OPEN,
    find: "      foldOrder: spineOpenOrder(known.drag.lift.order, pane),",
    replace: "      foldOrder: [pane, ...known.drag.lift.order.filter((k: string): boolean => k !== pane)],",
    tests: [SPINE_OPEN_TEST],
  },
  {
    name: "parking on a spine: a gap continues the dwell",
    package: PKG,
    file: SPINE_OPEN,
    find: '  return dwellReducer<string, never>(state, { type: "hover", t, key }, { dwell: config.dwellMs });',
    replace: '  return key === null && state.phase === "dwelling" ? state : dwellReducer<string, never>(state, { type: "hover", t, key }, { dwell: config.dwellMs });',
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: a release that places nothing after an open puts the pick-up order back",
    package: PKG,
    file: HIT_BUILD,
    find: "    return parkEndOrder(own, { order: lift.order, open: new Set<string>(lift.layout.keys()) });",
    replace: "    return session.carried == null ? null : carriedEndOrder(own, session.arrival);",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: the dwell runs with the switch off",
    package: PKG,
    file: SPINE_OPEN,
    find: "  const capability = fold.springLoad;",
    replace: "  const capability = fold.springLoad || undefined;",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: the dwell not reset when the settle ends",
    package: PKG,
    file: SPINE_DWELL,
    find: '    const before: SpineDwellState = settling == null && spent.phase === "fired" ? SPINE_DWELL_IDLE : spent;',
    replace: "    const before: SpineDwellState = spent;",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: a carry, an open and Escape store the carry's end order on the lift after the open",
    package: PKG,
    file: HIT_BUILD,
    find: "  return session.carried == null ? null : carriedEndOrder(own, session.arrival);",
    replace: "  return session.carried == null ? null : carriedEndOrder(own, { order: lift.order, open: new Set<string>(lift.layout.keys()) });",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: a rebuild drops the opened order",
    package: PKG,
    file: HIT_BUILD,
    find: "      foldOrder: known.foldOrder,",
    replace: "      foldOrder: inputs.foldOrder,",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: an unmount leaves the dwell's timer armed",
    package: PKG,
    file: SPINE_DWELL,
    find: "      if (timer.current != null) {\n        frameLoop.clearTimer(timer.current);\n        timer.current = null;\n      }\n",
    replace: "",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: an unmount leaves the rail's next step queued",
    package: PKG,
    file: SPINE_DWELL,
    find: "        frameLoop.cancelFrame(scroll.current.handle);\n        scroll.current = null;\n",
    replace: "",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  // After an open, the person sees it: the settle, until the pointer leaves the segment it parked on.
  {
    name: "after an open: the margin is not capped",
    package: PKG,
    file: HIT_READ,
    find: "  const mx: number = Math.min(edge, box.width * cap);\n  const my: number = Math.min(edge, box.height * cap);",
    replace: "  const mx: number = edge;\n  const my: number = edge;",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: the dwell not stopped when its drag ends",
    package: PKG,
    file: DRAG_SETTLE,
    find: "    // The drag is over: no dwell or rail step outlives it.\n    stopSpineDwell();\n",
    replace: "    // The drag is over: no dwell or rail step outlives it.\n",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  // A session's first paint is the frame of its first read: a pickup starts at home, a session made in mid-drag
  // is not primed and reads at once.
  {
    name: "a drag's first read passes nothing held when a home exists",
    package: PKG,
    file: HIT_BUILD,
    find: 'return createDragHitSession(inputs.carried == null ? { ...inputs, start: "home" } : inputs, sourceLeafId, subject, measure());',
    replace: "return createDragHitSession(inputs, sourceLeafId, subject, measure());",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "a rebuilt session is primed with home",
    package: PKG,
    file: HIT_BUILD,
    find: "      carried: known.carried,\n      opens: known.opens,\n",
    replace: '      carried: known.carried,\n      start: "home",\n      opens: known.opens,\n',
    tests: [HIT_SESSION],
    grep: "where a session's hold starts",
  },
  {
    name: "a rebuild waits for the next sample",
    package: PKG,
    file: DRAG_HIT,
    find: "      setDragHit(dragHitShown);\n      readSpineAgain();\n",
    replace: "      setDragHit(dragHitShown);\n",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  // A pane carried in on a spring-loaded tab arrives in mid-drag: its rearm reads at once, at the carry's point, from
  // nothing held.
  {
    name: "an arrival waits for the next sample",
    package: PKG,
    file: REARM,
    find: "    inputDriver.captureInitialTarget(request.leafId, request.client, request.pointerId);\n",
    replace: "",
    tests: [FOLD_DRAG],
    grep: "a pane carried in on a spring-loaded tab reads at once",
  },
  {
    name: "a pane carried in is primed with home",
    package: PKG,
    file: HIT_BUILD,
    find: 'return createDragHitSession(inputs.carried == null ? { ...inputs, start: "home" } : inputs, sourceLeafId, subject, measure());',
    replace: 'return createDragHitSession({ ...inputs, start: "home" }, sourceLeafId, subject, measure());',
    tests: [FOLD_DRAG, HIT_SESSION],
    grep: "a pane carried in",
  },
  {
    name: "after an open: the first read at the fire",
    package: PKG,
    file: HIT_READ,
    find: "    if (settleKeeps(settle, point, session.hit.intent.tuning.band, session.hit.cap)) {",
    replace: "    if (false) {",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "after an open: a dwell runs during the settle",
    package: PKG,
    file: SPINE_DWELL,
    find: "    const settling: DragSettle | null = session.settle;",
    replace: "    const settling: DragSettle | null = null;",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "after an open: the settle never ends",
    package: PKG,
    file: HIT_READ,
    find: "    if (settleKeeps(settle, point, session.hit.intent.tuning.band, session.hit.cap)) {",
    replace: "    if (true) {",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "after an open: the box is the whole rail",
    package: PKG,
    file: HIT_OPEN,
    find: "      settle: box == null ? null : { key: pane, box },",
    replace: [
      "      settle:",
      "        box == null",
      "          ? null",
      "          : {",
      "              key: pane,",
      "              box:",
      "                box.height >= box.width",
      "                  ? { x: box.x, y: 0, width: box.width, height: known.height }",
      "                  : { x: 0, y: box.y, width: known.width, height: box.height },",
      "            },",
    ].join("\n"),
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "after an open: the settle ends on a timer",
    package: PKG,
    file: HIT_READ,
    find: "  if (settle != null) {\n    if (settleKeeps(settle, point, session.hit.intent.tuning.band, session.hit.cap)) {",
    replace: [
      "  if (settle != null) {",
      "    const settledAt: number = ((settle as { at?: number }).at ??= performance.now());",
      "    if (performance.now() - settledAt < 300) {",
    ].join("\n"),
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "after an open: the settle survives into the next drag",
    package: PKG,
    file: HIT_BUILD,
    find: '    return createDragHitSession(inputs.carried == null ? { ...inputs, start: "home" } : inputs, sourceLeafId, subject, measure());',
    replace: [
      '    const fresh: DragHitSession = createDragHitSession(inputs.carried == null ? { ...inputs, start: "home" } : inputs, sourceLeafId, subject, measure());',
      "    fresh.settle = known?.settle ?? fresh.settle;",
      "    return fresh;",
    ].join("\n"),
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  // The frame drawn during the settle comes from the hold (nothing held: the base under snap, the lift under the
  // indicator), not from `session.frame`. (No mutant for "the settle's `session.frame` is always the base" or "...
  // always the lift": while the settle runs `session.frame` is read only for the rail's end zones, which are unused
  // then (the dwell reports the settle's key and the rail does not scroll), and the read that ends the settle sets it
  // again before anything else reads it, so both survive every preview.) The drawn frame's red controls are the two
  // below, each changing one preview's frame only.
  {
    name: "after an open: snap draws the lift during the settle",
    package: PKG,
    file: LIVE_DISPLAY,
    find: '      if (shownBasis === "lift" || heldPlace?.kind === "home") {',
    replace: '      if (shownBasis === "lift" || heldPlace?.kind === "home" || heldPlace == null) {',
    tests: [FOLD_DRAG],
    grep: "during the settle the frame drawn is the one for nothing held",
  },
  {
    name: "after an open: the indicator draws the base during the settle",
    package: PKG,
    file: LIVE_DISPLAY,
    find: '      if (shownBasis === "lift" || heldPlace?.kind === "home") {',
    replace: '      if ((shownBasis === "lift" && heldPlace != null) || heldPlace?.kind === "home") {',
    tests: [FOLD_DRAG],
    grep: "during the settle the frame drawn is the one for nothing held",
  },
  // (No mutant for "a group's strip opens with its first tab": the open never writes a group's active tab.)
  {
    name: "parking on a spine: the rail moves at one speed, not by the ramp",
    package: PKG,
    file: SPINE_DWELL,
    find: "    const offset: number = edgeScrollStep(zone.fold.rail, zone.along, point, zone.offset, zone.max, now - running.last);",
    replace: "    const offset: number = Math.min(zone.max, Math.max(0, zone.offset + (Math.sign(zone.depth) * 800 * (now - running.last)) / 1000));",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "parking on a spine: a second open starts from the order at pick-up",
    package: PKG,
    file: HIT_OPEN,
    find: "      foldOrder: spineOpenOrder(known.drag.lift.order, pane),",
    replace: "      foldOrder: spineOpenOrder(known.arrival.order, pane),",
    tests: [FOLD_DRAG],
    grep: PARKED,
  },
  {
    name: "folded drag: the drag handle blocks the fold swipe while folded",
    package: PKG,
    file: `${PKG}/react/tiling-pane-primitives.tsx`,
    find: "style={handleTouchAction(pane) == null ? style : { touchAction: handleTouchAction(pane), ...style }}",
    replace: 'style={{ touchAction: "pinch-zoom", ...style }}',
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: the fold order stored where nothing folds",
    package: PKG,
    file: FOLD_FOCUS,
    find: "    if (isFoldConfigured && foldFocusTileId != null) {",
    replace: "    if (foldFocusTileId != null) {",
    tests: [SCROLL],
  },
  {
    name: "folded drag: a held drag over a fold resolves nothing",
    package: PKG,
    file: DRAG_HOST,
    find: [
      "      if (!isRearrangeEnabled) {",
      "        // No hit is read, so a refusal kept from an earlier sample no longer applies: the release must not report it.",
      "        if (dragHitRef.current != null) {",
      "          dragHitRef.current.session.refusedFit = null;",
      "        }",
      "        markDragSpine(viewportRef.current, null);",
      "        stopSpineDwell();",
      "        return null;",
      "      }",
      "      const live: DragMachineState",
    ].join("\n"),
    replace: [
      "      if (!isRearrangeEnabled || stage.size.isLayoutFolded) {",
      "        // No hit is read, so a refusal kept from an earlier sample no longer applies: the release must not report it.",
      "        if (dragHitRef.current != null) {",
      "          dragHitRef.current.session.refusedFit = null;",
      "        }",
      "        markDragSpine(viewportRef.current, null);",
      "        stopSpineDwell();",
      "        return null;",
      "      }",
      "      const live: DragMachineState",
    ].join("\n"),
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: pickup gated while folded for mouse",
    package: PKG,
    file: SWITCHES,
    find: "const isRearrangeEnabled: boolean = commandGates.rearrangeEnabled;",
    replace: "const isRearrangeEnabled: boolean = commandGates.rearrangeEnabled && !isLayoutFolded;",
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: touch pickup allowed while folded",
    package: PKG,
    file: SWITCHES,
    find: "  const isTouchRearrangeEnabled: boolean =\n    isRearrangeEnabled && (!isLayoutFolded || interactionCapabilities.touchDrag.enable);",
    replace: "  const isTouchRearrangeEnabled: boolean = isRearrangeEnabled;",
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: the rail offset not passed to the drag",
    package: PKG,
    file: DRAG_OPS,
    find: "    ...(params.railOffset != null ? { railOffset: params.railOffset } : {}),\n",
    replace: "",
    tests: [FOLD_DROP],
  },
  {
    name: "folded drag: the scroll container drawn without the content length",
    package: PKG,
    file: FOLDED_SPLIT,
    find: "? { width: 1, height: railContentPx }",
    replace: "? { width: 1, height: railLengthPx }",
    tests: [FOLD_DRAG],
  },
  // A drag over a fold keeps its hold over a strip painted in the frame on screen, and reads that strip from the hold.
  // (The rule itself is placement's hit; its seam in this repo is how the renderer reads and uses the answer.)
  {
    name: "folded drag: the strip under the pointer read with foldedAt while a pane is held",
    package: PKG,
    file: HIT_READ,
    find: "  session.folded = read.folded?.pane ?? null;\n",
    replace: "  session.folded = session.hit.foldedAt(point)?.pane ?? null;\n",
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: a held pane at home over a painted strip is no longer at home",
    package: PKG,
    file: HIT_READ,
    find: '  session.atHome = read.held?.kind === "home";\n',
    replace: '  session.atHome = read.held?.kind === "home" && read.folded == null;\n',
    tests: [FOLD_DRAG],
  },
  {
    name: "folded drag: a held place over a painted strip drops to nothing",
    package: PKG,
    file: HIT_READ,
    find: '  if (read.held != null && read.held.kind !== "home") {\n    return tilingDropStateOf(',
    replace: '  if (read.held != null && read.held.kind !== "home" && read.folded == null) {\n    return tilingDropStateOf(',
    tests: [FOLD_DRAG],
  },
  // The folded layout's adapter: placement's layout mapped back to the fold plan the renderer draws.
  {
    name: "adapter: a spine's target chosen among panes a group hides",
    package: PKG,
    file: FOLD_PLAN,
    find: "    if (facts.shown.has(leafId)) targetOrder.push(key);\n",
    replace: "    targetOrder.push(key);\n",
    tests: [FOLD_LAYOUT_TEST],
  },
  {
    name: "adapter: a group showing nothing counts a pane",
    package: PKG,
    file: FOLD_CACHE,
    find: "weight: empty.size === 0 ? undefined : (pane: string): 0 | 1 => (empty.has(pane) ? 0 : 1),",
    replace: "weight: undefined,",
    tests: [FOLD_LAYOUT_TEST],
  },
  {
    name: "adapter: a flip preview without the drawn order after the open panes",
    package: PKG,
    file: FOLD_PLAN,
    find: "[key, ...open, ...inputs.order]",
    replace: "[key, ...open]",
    tests: [FOLD_LAYOUT_TEST],
  },
  {
    name: "adapter: an open leaf's enclosing folds lose the fold it sits in",
    package: PKG,
    file: FOLD_PLAN,
    find: "walk(node[folded.openSide], [...enclosing, node.id]);",
    replace: "walk(node[folded.openSide], enclosing);",
    tests: [FOLD_LAYOUT_TEST],
  },
  {
    name: "adapter: a kept split's sides without the needs the fold chose",
    package: PKG,
    file: FOLD_PLAN,
    find: "const sides = splitSidesOf(node, config, geometry.needs, cacheSlot.tileSizing, geometry.caps);",
    replace: "const sides = splitSidesOf(node, config, [geometry.needs[1], geometry.needs[0]], cacheSlot.tileSizing, geometry.caps);",
    tests: [FOLD_LAYOUT_TEST],
  },
  {
    name: "adapter: no spine segments",
    package: PKG,
    file: FOLD_PLAN,
    find: "for (const [key, rect] of laid.spines) {",
    replace: "for (const [key, rect] of new Map<string, TilingRect>()) {",
    tests: [FOLD_LAYOUT_TEST, FOLD_RENDERER],
  },
  {
    name: "rail: a segment drawn at the rail's start, not at its own rect",
    package: PKG,
    file: FOLDED_SPLIT,
    find: "top: segment.y - fold.railRect.y,",
    replace: "top: 0,",
    tests: [FOLD_RENDERER],
  },
  {
    name: "rail: a long label overflows its segment instead of ending in an ellipsis",
    package: PKG,
    file: FOLDED_SPLIT,
    find: '"block overflow-hidden text-ellipsis whitespace-nowrap",',
    replace: '"block !overflow-visible whitespace-nowrap",',
    tests: [FOLD_RENDERER],
  },
  {
    name: "renderer: a split drawn open for a maximize reported missing from the plan",
    package: PKG,
    file: SPLIT_BOX,
    find: "kept == null && maximizePathIds.size === 0 && hidden",
    replace: "kept == null && hidden",
    tests: [MAXIMIZE],
  },
  {
    name: "divider: a press that never moves writes a tree",
    package: PKG,
    file: RESIZE_GESTURE,
    find: "      if (!moved) {\n        setResizeState(null);\n        return;\n      }\n",
    replace: "",
    tests: [DRAWN],
  },

  // The stable pane's scroll keeper.
  {
    name: "scroll keeper: no listener at mount",
    package: PKG,
    file: `${PKG}/react/pane-scroll-keeper.tsx`,
    find: "componentDidMount(): void {\n    this.listen();",
    replace: "componentDidMount(): void {",
    tests: [SCROLL],
    grep: "first update",
  },
  {
    name: "scroll keeper: instanceof Element misses another window's scrollers",
    package: PKG,
    file: `${PKG}/react/pane-scroll-keeper.tsx`,
    find: "      isElementNode(target) &&",
    replace: "      target instanceof Element &&",
    tests: ["__tests__/pane-scroll-keeper-realm.test.tsx"],
  },

  // A change before a switched-to workspace's first painted frame does not animate. The panes' glides keep it through
  // the leaf motion: a jumped rect is checked (not seen until a frame ends), a held or handed-over one is believed.
  // One entry per route that moves a pane in, each with its own grep, so each route shows its own kill.
  ...["move with follow", "tab drop", "spring load"].map((route) => ({
    name: `leaf motion: a jump is believed (${route})`,
    package: PKG,
    file: LEAF_MOTION,
    find: "const state: LeafState = place(id, rect, undefined, false);",
    replace: "const state: LeafState = place(id, rect, undefined, true);",
    tests: [ARRIVAL],
    grep: `pane moved in .${route}`,
  })),
  {
    name: "leaf motion: a jump is believed (unit, first mount)",
    package: PKG,
    file: LEAF_MOTION,
    find: "const state: LeafState = place(id, rect, undefined, false);",
    replace: "const state: LeafState = place(id, rect, undefined, true);",
    tests: [LEAF_MOTION_TEST],
    grep: "a target before a jump is seen",
  },
  {
    name: "leaf motion: a held or handed-over rect is not believed",
    package: PKG,
    file: LEAF_MOTION,
    find: "if (seen || at != null) {",
    replace: "if (at != null) {",
    tests: [LEAF_MOTION_TEST, HELD_LOOK],
  },
  {
    name: "leaf motion: a hold is only checked",
    package: PKG,
    file: LEAF_MOTION,
    find: "place(id, rect, at, true);",
    replace: "place(id, rect, at, false);",
    tests: [LEAF_MOTION_TEST],
    grep: "a held rect is on screen|a divider drag",
  },
  {
    name: "leaf motion: a handover is only checked",
    package: PKG,
    file: LEAF_MOTION,
    find: "const state: LeafState = place(id, rect, undefined, true);",
    replace: "const state: LeafState = place(id, rect, undefined, false);",
    tests: [LEAF_MOTION_TEST, HELD_LOOK],
    grep: "handover|thumbnail dropped into a slot of another size",
  },
  {
    name: "renderer: a resized container glides",
    package: PKG,
    file: MOTION_SYNC,
    find: "} else if (!known || firstSync || resized) {",
    replace: "} else if (!known || firstSync) {",
    tests: [LEAF_RENDERER],
    grep: "resize",
  },
  // A maximize or restore that shows or hides the renderer's own tab strip glides: snap only when the host resized
  // the renderer, carry the leaves whenever their container moved within the root.
  {
    name: "maximize glide: the renderer's own strip counted as a resize",
    package: PKG,
    file: LEAF_FRAME,
    find: "    snap: resized && (rootResized || arriving),",
    replace: "    snap: resized,",
    tests: [MAX_GLIDE],
    grep: "glides from where the pane is on screen|the restore glides back",
  },
  {
    name: "maximize glide: no carry",
    package: PKG,
    file: MOTION_SYNC,
    find: "      motion.rebase(change.moveX, change.moveY);",
    replace: "      void 0;",
    tests: [MAX_GLIDE],
    grep: "glides from where the pane is on screen|the restore glides back|root that grows",
  },
  {
    name: "maximize glide: every container resize taken for the renderer's own strip",
    package: PKG,
    file: LEAF_FRAME,
    find: "    snap: resized && (rootResized || arriving),",
    replace: "    snap: resized && arriving,",
    tests: [LEAF_RENDERER],
    grep: "a resized container snaps",
  },
  {
    name: "maximize glide: carried by the size change, not the move",
    package: PKG,
    file: LEAF_FRAME,
    find: "    moveY: next.y - previous.y,",
    replace: "    moveY: previous.height - next.height,",
    tests: [MAX_GLIDE],
    grep: "strip under the viewport",
  },
  {
    name: "maximize glide: carry sign flipped",
    package: PKG,
    file: MOTION_SYNC,
    find: "      motion.rebase(change.moveX, change.moveY);",
    replace: "      motion.rebase(-change.moveX, -change.moveY);",
    tests: [MAX_GLIDE],
    grep: "glides from where the pane is on screen",
  },
  {
    name: "maximize glide: carried by a hold, which says the rect was seen",
    package: PKG,
    file: MOTION_SYNC,
    find: "      motion.rebase(change.moveX, change.moveY);",
    replace:
      "      for (const id of motion.ids()) {\n        const drawn = motion.drawn(id);\n        if (drawn != null) motion.hold(id, { ...drawn, x: drawn.x - change.moveX, y: drawn.y - change.moveY });\n      }",
    tests: [MAX_GLIDE],
    grep: "right after a snap",
  },
  {
    name: "maximize glide: a root-only change snaps",
    package: PKG,
    file: LEAF_FRAME,
    find: "    snap: resized && (rootResized || arriving),",
    replace: "    snap: rootResized || (resized && arriving),",
    tests: [MAX_GLIDE],
    grep: "root that grows",
  },
  {
    name: "maximize glide: the root's size not stored on a snapping sync",
    package: PKG,
    file: MOTION_SYNC,
    find: "    leafMotionFrameRef.current = frame;",
    replace:
      "    leafMotionFrameRef.current =\n      change.snap && previousFrame != null\n        ? { ...frame, rootWidth: previousFrame.rootWidth, rootHeight: previousFrame.rootHeight }\n        : frame;",
    tests: [MAX_GLIDE],
    grep: "right after a snap",
  },
  {
    name: "maximize glide: a layout held apart from its goal not carried",
    package: PKG,
    file: LEAF_MOTION,
    find: "state.layout = laidOutAtGoal ? state.goal : moved(state.layout);",
    replace: "state.layout = laidOutAtGoal ? state.goal : state.layout;",
    tests: [LEAF_MOTION_TEST],
    grep: "laid out apart from its goal",
  },
  {
    name: "maximize glide: the handover rect left in the old frame",
    package: PKG,
    file: MOTION_SYNC,
    find: "        handover.rect.x -= change.moveX;\n        handover.rect.y -= change.moveY;\n",
    replace: "",
    tests: [MAX_GLIDE],
    grep: "lands from its handover",
  },
  {
    name: "maximize glide: an arrival no longer keeps its jump",
    package: PKG,
    file: LEAF_FRAME,
    find: "    snap: resized && (rootResized || arriving),",
    replace: "    snap: resized && rootResized,",
    tests: [MAX_GLIDE],
    grep: "keeps its jump",
  },
  // The window itself is read by the renderer's own animations: the fold flip and the pop-in.
  {
    name: "unpainted window: never opens (fold flip)",
    package: PKG,
    file: MOTION_SYNC,
    find: "unpaintedArrival.begin();",
    replace: "void 0;",
    tests: [FOLD_FLIP],
    grep: "back from another workspace",
  },
  {
    name: "unpainted window: never opens (pop-in beside a pane moved in)",
    package: PKG,
    file: MOTION_SYNC,
    find: "unpaintedArrival.begin();",
    replace: "void 0;",
    tests: [ARRIVAL],
    grep: "pane moved in .move with follow",
  },
  {
    name: "renderer: a pane pops in before the arrival's first paint",
    package: PKG,
    file: MOTION_SYNC,
    find: "          anyKnownStays &&\n          !unpaintedArrival.isOpen() &&",
    replace: "          anyKnownStays &&",
    tests: [ARRIVAL],
    grep: "pane moved in .move with follow",
  },
  {
    name: "unpainted window: the arrival stays seen through StrictMode's second effect run",
    package: PKG,
    file: REQUESTED,
    find: "seenArrivalRef.current = undefined;",
    replace: "void 0;",
    tests: [FOLD_FLIP],
    grep: "under StrictMode, back from an empty workspace",
  },

  // Spring load: a tick that finds the dwell not yet over by the clock arms the timer again.
  {
    name: "spring load: an early tick does not arm the timer again",
    package: PKG,
    file: SET_DWELL,
    find: '        if (event.type === "TICK" && before.phase === "dwelling") {\n          armTick(before);\n        }\n',
    replace: "",
    tests: ["__tests__/workspace-spring-load-wiring.test.tsx"],
  },

  // The set-mode wrapper takes its own focus from any focus report, whatever its reason.
  {
    name: "set wrapper: ignores a stale focus report",
    package: PKG,
    file: SET_REPORTS,
    find: "      if (!focusControlledByHost) {\n        setOwnFocusedLeafId(leafId);",
    replace: '      if (!focusControlledByHost && reason !== "stale") {\n        setOwnFocusedLeafId(leafId);',
    tests: ["__tests__/workspace-memory.test.tsx"],
    grep: "first focus is reported at mount",
  },

  // A maximize draws the pane from its own place (pane-node-moves: no pane moves, the maximized one alone is shown,
  // its group shows it, the strip only where it is kept; it gets the whole width, what it covers its width at rest,
// folded layouts included).
  {
    name: "maximize: a split on the way drawn as at rest",
    package: PKG,
    file: DRAW_SPLIT,
    find: "  if (isOnMaximizePath) {\n    return drawMaximizedSplit(",
    replace: "  if (false as boolean) {\n    return drawMaximizedSplit(",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: a pane it covers sized against the whole box",
    package: PKG,
    file: DRAW_MAXIMIZED,
    find: '? renderBranch(paneEntries, child, rest.width, rest.height, false, rest.lookup, "undrawn")',
    replace: '? renderBranch(paneEntries, child, containerWidthPx, containerHeightPx, false, rest.lookup, "undrawn")',
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: a split on the way sized by the box it is drawn in, not its box at rest",
    package: PKG,
    file: DRAW_SPLIT,
    find: "splitBoxOf(inputs, place, node, isOnMaximizePath)",
    replace:
      'splitBoxOf(inputs, node.axis === "horizontal" ? { ...place, restWidthPx: place.containerWidthPx } : { ...place, restHeightPx: place.containerHeightPx }, node, isOnMaximizePath)',
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: the master-stack slot holding it given its footprint's width",
    package: PKG,
    file: DRAW_MASTER,
    find: "holdsMaximized ? containerWidthPx : slotFootprint.width,",
    replace: "slotFootprint.width,",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: a master-stack slot holding it drawn at its footprint",
    package: PKG,
    file: DRAW_MASTER,
    find: "const holdsMaximized: boolean = isOnMaximizePath && maximizePathIds.has(slot.id);",
    replace: "const holdsMaximized: boolean = false;",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: a split on the way sized across by the box it is drawn in",
    package: PKG,
    file: DRAW_SPLIT,
    find: "splitBoxOf(inputs, place, node, isOnMaximizePath)",
    replace:
      'splitBoxOf(inputs, node.axis === "horizontal" ? { ...place, restHeightPx: place.containerHeightPx } : { ...place, restWidthPx: place.containerWidthPx }, node, isOnMaximizePath)',
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: the master-stack slot holding it given no box at rest",
    package: PKG,
    file: DRAW_MASTER,
    find: "holdsMaximized ? { width: slotFootprint.width, height: slotFootprint.height } : null,",
    replace: "null,",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: the tree drawn from the plan with nothing folded",
    package: PKG,
    file: DRAW_PANES,
    find: "maximizeRestFoldLookup ?? displayFoldLookup,",
    replace: "displayFoldLookup,",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: a folded split on the way sizes its sides by its ratio",
    package: PKG,
    file: DRAW_MAXIMIZED,
    find: "if (fold == null) return { width: widthPx, height: heightPx, lookup };",
    replace: "if (true as boolean) return { width: widthPx, height: heightPx, lookup };",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: a group shows its own active tab",
    package: PKG,
    file: DRAW_GROUP,
    find: "!isLiftedPane && maximizePathIds.has(node.id) ? activeMaximizedLeafId : null;",
    replace: "null;",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: the group strip kept whatever keepGroupTabStrip says",
    package: PKG,
    file: DRAW_GROUP,
    find: "(maximizedMemberId == null || keepGroupTabStrip);",
    replace: "true;",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "slot keys: the commit adds to the record instead of replacing it",
    package: PKG,
    file: KEPT_ORDER,
    find: "committedRef.current = draft;",
    replace: "committedRef.current = new Map([...committedRef.current, ...draft]);",
    tests: [KEPT_ORDER_TEST],
  },
  {
    name: "slot keys: each render makes the last render's draft the record",
    package: PKG,
    file: KEPT_ORDER,
    find: "  draftRef.current = draft;\n",
    replace: "  committedRef.current = draftRef.current;\n  draftRef.current = draft;\n",
    tests: [KEPT_ORDER_TEST],
  },
  {
    name: "slot keys: a fresh key may be an id",
    package: PKG,
    file: KEPT_ORDER,
    find: "} while (taken.has(key));",
    replace: "} while (taken.size < 0);",
    tests: [KEPT_ORDER_TEST],
  },
  {
    name: "slot keys: a place with no record starts from counters",
    package: PKG,
    file: KEPT_ORDER,
    find: "?? byId(ids);",
    replace: "?? [];",
    tests: [KEPT_ORDER_TEST],
  },
  {
    name: "slot keys: recorded by split id, not by place",
    package: PKG,
    file: DRAW_MASTER,
    find: "keptOrderPlaces.get(node.id) ?? `id:${node.id}`;",
    replace: "`id:${node.id}`;",
    tests: [MAXIMIZE],
    grep: "master-stack",
  },
  {
    name: "slot keys: slot mode records nothing",
    package: PKG,
    file: DRAW_MASTER,
    find: "keptOrderKeys.recordIds(masterPlace, masterSlotIds);",
    replace: "void masterSlotIds;",
    tests: [MAXIMIZE],
    grep: "keeps its slot elements",
  },
  {
    name: "member order: the record is ignored, the order given is drawn",
    package: PKG,
    file: KEPT_ORDER,
    find: "previousAt(place, ids).map((entry: KeptOrderKey): string => entry.id),",
    replace: "ids,",
    tests: [KEPT_ORDER_TEST],
  },
  {
    name: "member order: no draft is written",
    package: PKG,
    file: KEPT_ORDER,
    find: "draftRef.current.set(place, byId(order));",
    replace: "void byId;",
    tests: [KEPT_ORDER_TEST],
  },
  {
    name: "member order: written to the committed record during render",
    package: PKG,
    file: KEPT_ORDER,
    find: "draftRef.current.set(place, byId(order));",
    replace: "(committedRef.current as Map<string, ReadonlyArray<KeptOrderKey>>).set(place, byId(order));",
    tests: [KEPT_ORDER_TEST],
  },
  {
    name: "member order: read from the committed record only, not this render's draft first",
    package: PKG,
    file: KEPT_ORDER,
    find: "previousAt(place, ids).map((entry: KeptOrderKey): string => entry.id),",
    replace: "(committedRef.current.get(place) ?? byId(ids)).map((entry: KeptOrderKey): string => entry.id),",
    tests: [KEPT_ORDER_TEST],
  },
  {
    name: "member order: recorded by group id, not by place",
    package: PKG,
    file: DRAW_GROUP,
    find: "(keptOrderPlaces.get(groupNode.id) ?? `id:${groupNode.id}/members`)",
    replace: "`id:${groupNode.id}/members`",
    tests: [UNDRAWN],
    grep: "a group whose id changes keeps its member places",
  },
  {
    name: "member order: a group slot's place drops its slot",
    package: PKG,
    file: LAYOUT_PLACES,
    find: "places.set(slot.id, `${place}>${slot.id}/members`);",
    replace: "places.set(slot.id, `${place}/members`);",
    tests: [UNDRAWN],
    grep: "two groups in one master-stack",
  },
  {
    name: "pool order: the record is not read",
    package: PKG,
    file: POOL_ENTRIES,
    find: "keptOrderKeys.firstDrawnOrder(STABLE_PANE_POOL_PLACE, [...stablePaneEntries.keys()])",
    replace: "[...stablePaneEntries.keys()]",
    tests: [UNDRAWN],
  },

  // The golden classifier: a moved focus case is explained only by a sized reason that reaches a pane the move involves.
  {
    name: "golden classifier: a sized reason anywhere in the tree explains a focus case",
    package: PKG,
    file: GOLDEN_CLASSIFY,
    find: "const reaches = (scope: TilingLayoutNode): boolean => readLeafNodeIds(scope).some((id) => panes.has(id));",
    replace: "const reaches = (_scope: TilingLayoutNode): boolean => true;",
    tests: [GOLDEN_CLASSIFY_TEST],
  },
  {
    name: "golden classifier: a master split counts as a sized reason",
    package: PKG,
    file: GOLDEN_CLASSIFY,
    find: "    if (node.kind === \"split\") {\n      if (node.gapPx != null && node.gapPx > 0 && reaches(node)) out.add(`split gap ${node.id}`);\n",
    replace: "    if (node.kind === \"split\") {\n      if (node.layoutMode === \"master\" && reaches(node)) out.add(`master ${node.id}`);\n      if (node.gapPx != null && node.gapPx > 0 && reaches(node)) out.add(`split gap ${node.id}`);\n",
    tests: [GOLDEN_CLASSIFY_TEST],
  },

  // Only a statically sized pane is still: no split stills the panes under it (still-panes, generated trees).
  {
    name: "still panes: a split with an unpinned static-along child stills every pane under it",
    package: PKG,
    file: DRAG_MOVES,
    find: "    walk(node.first, node.axis);\n    walk(node.second, node.axis);",
    replace: [
      "    const axis: TilingSplitAxis = node.axis;",
      "    const unpinned = (child: TilingLayoutNode): boolean =>",
      '      isStaticInDimension(child, axis === "horizontal" ? "width" : "height") &&',
      '      (axis === "horizontal" ? child.sizing?.widthPx : child.sizing?.heightPx) == null;',
      "    const all = (inner: TilingLayoutNode): void => {",
      '      if (inner.kind === "leaf") gated.add(inner.id);',
      '      else if (inner.kind === "group") gated.add(inner.activeMemberId);',
      "      else { all(inner.first); all(inner.second); }",
      "    };",
      "    if (unpinned(node.first) || unpinned(node.second)) all(node);",
      "    walk(node.first, node.axis);",
      "    walk(node.second, node.axis);",
    ].join("\n"),
    tests: [STILL],
  },
  {
    name: "still panes: any static-along child, pinned too, stills its split's panes",
    package: PKG,
    file: DRAG_MOVES,
    find: "    walk(node.first, node.axis);\n    walk(node.second, node.axis);",
    replace: [
      "    const axis: TilingSplitAxis = node.axis;",
      "    const all = (inner: TilingLayoutNode): void => {",
      '      if (inner.kind === "leaf") gated.add(inner.id);',
      '      else if (inner.kind === "group") gated.add(inner.activeMemberId);',
      "      else { all(inner.first); all(inner.second); }",
      "    };",
      '    const dimension = axis === "horizontal" ? "width" : "height";',
      "    if (isStaticInDimension(node.first, dimension) || isStaticInDimension(node.second, dimension)) all(node);",
      "    walk(node.first, node.axis);",
      "    walk(node.second, node.axis);",
    ].join("\n"),
    tests: [STILL],
  },
  {
    name: "still panes: a static leaf is not marked",
    package: PKG,
    file: DRAG_MOVES,
    find: "      if (selfStatic) {",
    replace: '      if (selfStatic && node.id === "") {',
    tests: [STILL],
  },
  {
    name: "still panes: a collapsed leaf is judged on both dimensions",
    package: PKG,
    file: DRAG_MOVES,
    find: "node.collapsed === true && parentAxis != null",
    replace: "node.collapsed === true && parentAxis == null",
    tests: [STILL],
  },
  {
    name: "still panes: a group is judged by its active member's sizing",
    package: PKG,
    file: DRAG_MOVES,
    find: '      if (isStaticInDimension(node, "width") || isStaticInDimension(node, "height")) {\n        gated.add(node.activeMemberId);',
    replace: [
      "      const active: TilingLayoutNode = node.members.find((member) => member.id === node.activeMemberId) ?? node;",
      '      if (isStaticInDimension(active, "width") || isStaticInDimension(active, "height")) {',
      "        gated.add(node.activeMemberId);",
    ].join("\n"),
    tests: [STILL],
  },
  {
    name: "still panes: a static group is not marked",
    package: PKG,
    file: DRAG_MOVES,
    find: "        gated.add(node.activeMemberId);",
    replace: "        void node.activeMemberId;",
    tests: [STILL],
  },
  {
    name: "still panes: a move's drag takes no still panes",
    package: PKG,
    file: DRAG_MOVES,
    find: "    still: tilingStillTiles(layout, gated),\n  });\n  if (drag == null) {",
    replace: "  });\n  if (drag == null) {",
    tests: [STILL],
  },

  // A drag over a maximized pane: the lift restores it, a cancel gives it back (maximized-drag, seeded trees).
  {
    name: "maximized drag: the held drag draws the maximize",
    package: PKG,
    file: DRAWN_MAXIMIZE,
    find: "    liftEndGiveBack ?? (isFrameOwnedByDrag ? null : controlledMaximizedLeafId);",
    replace: "    liftEndGiveBack ?? (false ? null : controlledMaximizedLeafId);",
    tests: [MAX_DRAG, SPRING_MAX],
  },
  {
    name: "maximized drag: the lift reports no restore",
    package: PKG,
    file: MAXIMIZE_LIFT,
    find: "carriedLeafIds: EMPTY_LEAF_IDS });\n        setMaximizedLeaf(null);",
    replace: "carriedLeafIds: EMPTY_LEAF_IDS });",
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: the restore is reported on every render while held",
    package: PKG,
    file: MAXIMIZE_LIFT,
    find: "        isLiftOfMaximized &&\n        liftRestoredLeafId == null &&\n        isMaximizeEnabled &&",
    replace: "        isLiftOfMaximized &&\n        isMaximizeEnabled &&",
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: a press restores before the pane is lifted",
    package: PKG,
    file: DRAG_SELECTORS,
    find: '  if (state.phase !== "dragging" || maximizedLeafId == null) {',
    replace: '  if (state.phase === "idle" || maximizedLeafId == null) {',
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: a drag lifts only what its source holds",
    package: PKG,
    file: DRAG_SELECTORS,
    find: "  return group != null && group.members.some((member: TilingLeafNode): boolean => member.id === maximizedLeafId);",
    replace: "  return true;",
    tests: [SPRING_MAX],
  },
  {
    name: "maximized drag: a cancel gives no maximize back",
    package: PKG,
    file: MAXIMIZE_LIFT,
    find: "          setMaximizedLeaf(liftEndGiveBack);",
    replace: "          void liftEndGiveBack;",
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: a cancel gives the maximize back without checking the pane is still there",
    package: PKG,
    file: MAX_LIFT,
    find: "  const stays = (leafId: string): boolean => !taken.includes(leafId) && findLeafById(layout, leafId) != null;",
    replace: "  const stays = (leafId: string): boolean => !taken.includes(leafId);",
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: the give-back checks the held pane, not the maximized one",
    package: PKG,
    file: MAX_LIFT,
    find: "  if (!stays(lifted)) {",
    replace: "  if (!stays(params.heldLeafIds[0] ?? lifted)) {",
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: a give-back after a drop",
    package: PKG,
    file: MAX_LIFT,
    find: '  if (end === "drop" || lifted == null ||',
    replace: "  if (lifted == null ||",
    tests: [MAX_DRAG, SPRING_MAX],
  },
  {
    name: "maximized drag: a cancel's settle draws the restored tree until the report lands",
    package: PKG,
    file: DRAWN_MAXIMIZE,
    find: "    liftEndGiveBack ?? (isFrameOwnedByDrag ? null : controlledMaximizedLeafId);",
    replace: "    isFrameOwnedByDrag ? null : controlledMaximizedLeafId;",
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: a give-back over a newer maximize",
    package: PKG,
    file: MAX_LIFT,
    find: " || !params.maximizeEnabled || params.held != null) {",
    replace: " || !params.maximizeEnabled) {",
    tests: [SPRING_MAX],
  },
  // A pane carried into a maximized workspace by a spring-loaded tab (spring-load-maximized, seeded drag stories).
  {
    name: "spring load: the lift only where the drag began",
    package: PKG,
    file: WORKSPACE_MEMORY,
    find: "    params.carried === true && restored != null",
    replace: "    false && restored != null",
    tests: [SPRING_MAX],
  },
  {
    name: "spring load: the carry's lift is applied after the arrival is drawn",
    package: PKG,
    file: WORKSPACE_MEMORY,
    find: "  const arrivedMaximize: string | null | undefined = lifted != null ? null : restored;",
    replace: "  const arrivedMaximize: string | null | undefined = restored;",
    tests: [SPRING_MAX],
  },
  {
    name: "spring load: a give-back after a carry that landed",
    package: PKG,
    file: MAX_LIFT,
    find: "  return placed ? null : lifted;",
    replace: "  return lifted;",
    tests: [SPRING_MAX],
  },
  {
    name: "spring load: the origin forgets its maximize on carrying out",
    package: PKG,
    file: SET_APPLY,
    find: "        liftedMaximize: lift?.workspaceId === from ? lift.leafId : null,",
    replace: "        liftedMaximize: lift?.workspaceId === from && lift.carriedLeafIds.length > 0 ? lift.leafId : null,",
    tests: [SPRING_MAX],
  },
  {
    name: "spring load: a workspace the pane only passed through loses its maximize",
    package: PKG,
    file: SET_APPLY,
    find: "        liftedMaximize: lift?.workspaceId === from ? lift.leafId : null,",
    replace: "        liftedMaximize: lift?.workspaceId === from && lift.carriedLeafIds.length === 0 ? lift.leafId : null,",
    tests: [SPRING_MAX],
  },
  {
    name: "maximized drag: a settle with no lift hides the maximize it arrives with",
    package: PKG,
    file: DRAWN_MAXIMIZE,
    find: "(liftMaximizedLeafId != null || (isPaneHeldHere && controlledMaximizedLeafId != null));",
    replace: "(liftMaximizedLeafId != null || controlledMaximizedLeafId != null);",
    tests: [SPRING_MAX],
  },
  {
    name: "maximized drag: a host's claim takes nothing away",
    package: PKG,
    file: MAX_LIFT,
    find: '  const taken: ReadonlyArray<string> = end === "claim" ? params.heldLeafIds : [];',
    replace: "  const taken: ReadonlyArray<string> = [];",
    tests: [SPRING_MAX],
  },
  {
    name: "maximized drag: a host's claim ends as a cancel",
    package: PKG,
    file: MAX_LIFT,
    find: '  return params.outcome === "claimed" && !params.carryClaimHere ? "claim" : "cancel";',
    replace: '  return "cancel";',
    tests: [SPRING_MAX],
  },
  {
    name: "spring load: the carry's own claim ends as a host's claim",
    package: PKG,
    file: MAX_LIFT,
    find: '  return params.outcome === "claimed" && !params.carryClaimHere ? "claim" : "cancel";',
    replace: '  return params.outcome === "claimed" ? "claim" : "cancel";',
    tests: [SPRING_MAX],
  },
  {
    name: "spring load: a workspace left keeps the lifted maximize though its pane left",
    package: PKG,
    file: MAX_LIFT,
    find: "  return params.layoutAfter != null && findLeafById(params.layoutAfter, params.lifted) != null ? params.lifted : null;",
    replace: "  return params.lifted;",
    tests: [SPRING_MAX],
  },
  {
    name: "spring load: a workspace left comes back with its lift over a newer maximize",
    package: PKG,
    file: MAX_LIFT,
    find: "  if (params.held != null || params.lifted == null) {",
    replace: "  if (params.lifted == null) {",
    tests: [SPRING_MAX],
  },
  {
    name: "maximized drag: a group stops showing the tab the maximize showed while held",
    package: PKG,
    file: DRAWN_MAXIMIZE,
    find: "layoutWithMaximizedGroupMember(layout, activeMaximizedLeafId ?? dragShownTabLeafId)",
    replace: "layoutWithMaximizedGroupMember(layout, activeMaximizedLeafId)",
    tests: [MAX_DRAG],
  },
  {
    name: "current props: the tree keeps the seat counts it was built with",
    package: PKG,
    file: RENDER_BRANCH,
    find: "      tileSeatCounts,\n      paneWorkspaceId,\n      isCollapseEnabled,",
    replace: "      paneWorkspaceId,\n      isCollapseEnabled,",
    tests: [CURRENT_PROPS],
  },
  {
    name: "current props: the hover diagnostics keep the hit-zone geometry they were built with",
    package: PKG,
    file: HOVER_LOG,
    find: "      measurementPort,\n      interactionCapabilities.dropHitZoneGeometry,\n    ],",
    replace: "      measurementPort,\n    ],",
    tests: [CURRENT_PROPS],
  },
  {
    name: "pane overscroll: contained whatever the page",
    package: PKG,
    file: PANE_OVERSCROLL,
    find: "    if (shouldContainPaneOverscroll(root)) {",
    replace: "    if (true) {",
    tests: [PANE_OVERSCROLL_TEST],
  },
  {
    name: "pane overscroll: only the document is asked, not the scrollers above",
    package: PKG,
    file: PANE_OVERSCROLL,
    find: "    if (scrollsY(node, view)) {\n      return false;\n    }",
    replace: "    if (scrollsY(node, view) && false) {\n      return false;\n    }",
    tests: [PANE_OVERSCROLL_TEST],
  },
  {
    name: "pane overscroll: a page pinned by overflow on html counts as scrolling",
    package: PKG,
    file: PANE_OVERSCROLL,
    find: "  if (CLOSED_OVERFLOW.has(viewportY)) {",
    replace: "  if (false) {",
    tests: [PANE_OVERSCROLL_TEST],
  },
  {
    name: "pane overscroll: a body that scrolls under a closed html is not asked",
    package: PKG,
    file: PANE_OVERSCROLL,
    find: "  if (body != null && !bodyReachesViewport && scrollsY(body, view)) {",
    replace: "  if (false) {",
    tests: [PANE_OVERSCROLL_TEST],
  },
  {
    name: "pane overscroll: body's overflow decides the viewport even when html's is not visible",
    package: PKG,
    file: PANE_OVERSCROLL,
    find: "  const viewportY: string = bodyReachesViewport && body != null ? overflowYOf(body, view) : htmlY;",
    replace: "  const viewportY: string = body != null ? overflowYOf(body, view) : htmlY;",
    tests: [PANE_OVERSCROLL_TEST],
  },
  {
    name: "pane overscroll: the walk stops at a shadow root",
    package: PKG,
    file: PANE_OVERSCROLL,
    find: '  return top !== node.ownerDocument && "host" in top ? (top as ShadowRoot).host : null;',
    replace: "  return null;",
    tests: [PANE_OVERSCROLL_TEST],
  },
  {
    name: "pane overscroll: contained inside a frame",
    package: PKG,
    file: PANE_OVERSCROLL,
    find: "  if (view == null || inFrame(view)) {",
    replace: "  if (view == null) {",
    tests: [PANE_OVERSCROLL_TEST],
  },
  {
    name: "pane overscroll: decided on the first wheel, not on pointerover",
    package: PKG,
    file: PANE_OVERSCROLL,
    find: '  root.addEventListener("pointerover", update);',
    replace: '  root.addEventListener("wheel", update, { passive: true });',
    tests: [PANE_OVERSCROLL_TEST],
  },

  // The command predicate: canRun is "the router would change something", and the router keeps only changes.
  {
    name: "command predicate: the capability gate alone",
    package: PKG,
    file: ROUTER,
    find: "  return routeTilingCommand(state, command) !== null;\n}",
    replace: "  return isCommandEnabled(command, state.gates);\n}",
    tests: [ROUTER_TEST, PREDICATE],
  },
  {
    name: "command predicate: a focus already there counts as a change",
    package: PKG,
    file: ROUTER,
    find: "    candidate.focusLeafId !== state.focusedLeafId &&\n",
    replace: "",
    tests: [ROUTER_TEST, PREDICATE],
  },
  {
    name: "command predicate: document focus already there counts as a change",
    package: PKG,
    file: ROUTER,
    find: "    candidate.domFocusLeafId !== state.domFocusLeafId &&\n",
    replace: "",
    tests: [ROUTER_TEST],
  },
  {
    name: "command predicate: a pane that cannot take focus still gets a document-focus step",
    package: PKG,
    file: ROUTER,
    find: "    state.measure.paneFocusable(candidate.domFocusLeafId)",
    replace: "    candidate.domFocusLeafId != null",
    tests: [ROUTER_TEST],
  },
  {
    name: "command predicate: focus may rest on a pane not drawn",
    package: PKG,
    file: ROUTER,
    find: "    drawnAfter.includes(candidate.focusLeafId)",
    replace: "    drawnAfter.length >= 0",
    tests: [ROUTER_TEST],
  },
  {
    name: "command predicate: a folded layout runs move commands",
    package: PKG,
    file: ROUTER,
    find: 'if (state.folded && commandRequiredCapability(command) === "rearrangeEnabled") {',
    replace: 'if (false && state.folded && commandRequiredCapability(command) === "rearrangeEnabled") {',
    tests: [ROUTER_TEST, "__tests__/command-gates-renderer.test.tsx"],
  },
  {
    name: "command predicate: toggle-maximize takes an id the layout does not have",
    package: PKG,
    file: ROUTER_PLAN,
    find: "      const id: string | null = targetLeaf(state, command.leafId);\n      return id == null ? null : { maximizedLeafId: resolveMaximizeToggle",
    replace: "      const id: string | null = command.leafId ?? state.focusedLeafId;\n      return id == null ? null : { maximizedLeafId: resolveMaximizeToggle",
    tests: [ROUTER_TEST],
  },
  {
    name: "command predicate: move mode opens with nowhere to go",
    package: PKG,
    file: ROUTER_PLAN,
    find: "      if (!DIRECTIONS.some((direction: TilingFocusDirection): boolean => aimFor(state, id, direction) != null)) {",
    replace: "      if (DIRECTIONS.length === 0) {",
    tests: [ROUTER_TEST],
  },
  {
    name: "command predicate: move mode opens on a pane off screen",
    package: PKG,
    file: ROUTER_PLAN,
    find: "if (id == null || !onScreen || collectStaticGatedLeafIds(layout).has(id)) {",
    replace: "if (id == null || (!onScreen && false) || collectStaticGatedLeafIds(layout).has(id)) {",
    tests: [ROUTER_TEST],
  },
  {
    name: "command predicate: a reveal focuses a pane the maximize hides",
    package: PKG,
    file: ROUTER_WORKSPACE,
    find: "readLeafNodeIds(layoutWithMaximizedGroupMember(revealedLayout, maximizedLeafId))",
    replace: "readLeafNodeIds(revealedLayout)",
    tests: [ROUTER_TEST],
  },
  {
    name: "command predicate: a key is consumed whether or not its command runs",
    package: PKG,
    file: KEY_DOWN,
    find: '      if (dispatchCommand(keyboardActionToCommand(action), "key")) {\n        preventDefault();\n      }',
    replace: '      dispatchCommand(keyboardActionToCommand(action), "key");\n      preventDefault();',
    tests: [PREDICATE],
  },
  {
    name: "command predicate: subscribers are not told when move mode opens",
    package: PKG,
    file: COMMAND_HANDLE,
    find: "      seen.moveModeState !== moveModeState ||\n",
    replace: "",
    tests: [PREDICATE],
  },
  {
    name: "command notice: the config is not an input",
    package: PKG,
    file: COMMAND_HANDLE,
    find: "      !sameData(seen.config, config) ||\n",
    replace: "",
    tests: [PREDICATE],
  },
  {
    name: "command notice: the config is compared by identity",
    package: PKG,
    file: COMMAND_HANDLE,
    find: "      !sameData(seen.config, config) ||\n",
    replace: "      seen.config !== config ||\n",
    tests: [PREDICATE],
  },
  {
    name: "command notice: the expected tiles are not an input",
    package: PKG,
    file: COMMAND_HANDLE,
    find: "      !sameData(seen.expectedTileIds, expectedTileIds)\n",
    replace: "      false\n",
    tests: [PREDICATE],
  },
  {
    name: "command notice: the expected tiles are compared by identity",
    package: PKG,
    file: COMMAND_HANDLE,
    find: "      !sameData(seen.expectedTileIds, expectedTileIds)\n",
    replace: "      seen.expectedTileIds !== expectedTileIds\n",
    tests: [PREDICATE],
  },
  {
    name: "command notice: the wrapper tells for an equal set",
    package: PKG,
    file: SET_HANDLE,
    find: "      !workspaceSetEquals(seen.workspaces, workspaces) ||\n",
    replace: "      seen.workspaces !== workspaces ||\n",
    tests: [PREDICATE],
  },
  {
    name: "command notice: the wrapper tells for an equal seed",
    package: PKG,
    file: SET_HANDLE,
    find: "        !workspaceSetEquals(seen.workspaceDefaults, workspaceDefaults)) ||\n",
    replace: "        seen.workspaceDefaults !== workspaceDefaults) ||\n",
    tests: [PREDICATE],
  },
  {
    name: "command notice: the wrapper never settles",
    package: PKG,
    file: SET_HANDLE,
    find: "    commandNotice.settle();\n",
    replace: "",
    tests: [PREDICATE],
  },
  {
    name: "command notice: the inner renderer asks a notice of its own beside the wrapper",
    package: PKG,
    file: REQUESTED,
    find: "const commandNotice: TilingCommandNotice = commandNoticeProp ?? ownCommandNotice;",
    replace: "const commandNotice: TilingCommandNotice = ownCommandNotice;",
    tests: [PREDICATE],
  },
  {
    name: "command notice: the inner renderer asks before its handle is refreshed",
    package: PKG,
    file: COMMAND_HANDLE,
    find: "  React.useLayoutEffect((): void => {\n    const seen = seenCommandInputsRef.current;",
    replace: "  React.useInsertionEffect((): void => {\n    const seen = seenCommandInputsRef.current;",
    tests: [PREDICATE],
  },
  // Telling last, after the wrapper's own layout effects, is kept for the memory those effects write; no property of the
  // mounted renderer reads it, so this one is killed in the notice's own test only.
  {
    name: "command notice: the inner renderer tells at once beside the wrapper",
    package: PKG,
    file: COMMAND_NOTICE,
    find: "      if (fromOuter || outerInCommit) {",
    replace: "      if (fromOuter) {",
    tests: [COMMAND_NOTICE_TEST],
  },
  {
    name: "command notice: the version moves twice for a notification",
    package: PKG,
    file: COMMAND_NOTICE,
    find: "    version += 1;\n",
    replace: "    version += 2;\n",
    tests: [COMMAND_NOTICE_TEST, PREDICATE],
  },
  {
    name: "command notice: a commit does not move the token",
    package: PKG,
    file: COMMAND_NOTICE,
    find: "      token += 1;\n",
    replace: "",
    tests: [COMMAND_NOTICE_TEST, PREDICATE],
  },
  {
    name: "command notice: an ask outlives its commit",
    package: PKG,
    file: COMMAND_NOTICE,
    find: "      token += 1;\n      pending = false;\n",
    replace: "      token += 1;\n",
    tests: [COMMAND_NOTICE_TEST],
  },
  {
    name: "command notice: a commit is told again by effects that run twice",
    package: PKG,
    file: COMMAND_NOTICE,
    find: "    if (toldFor === token) {\n      return;\n    }\n",
    replace: "",
    tests: [COMMAND_NOTICE_TEST],
  },
  {
    name: "latest ref: written during render",
    package: PKG,
    file: LATEST_REF,
    find: "  React.useInsertionEffect((): void => {\n    ref.current = value;\n  });",
    replace: "  ref.current = value;",
    tests: [LATEST_REF_TEST],
  },
  {
    name: "latest ref: written in a layout effect",
    package: PKG,
    file: LATEST_REF,
    find: "  React.useInsertionEffect((): void => {",
    replace: "  React.useLayoutEffect((): void => {",
    tests: [LATEST_REF_TEST],
  },
  {
    name: "latest ref: the renderer's layout callback written during render again",
    package: PKG,
    file: SHORT_REPORTS,
    find: "  const onLayoutChangeRef = useLatestRef(onLayoutChange);",
    replace: "  const onLayoutChangeRef = React.useRef(onLayoutChange);\n  onLayoutChangeRef.current = onLayoutChange;",
    tests: [LATEST_REF_TEST],
  },
  {
    name: "state mirror: the set controller's base written during render again",
    package: PKG,
    file: `${PKG}/react/workspace-set-controller/use-workspace-set-session.ts`,
    find: "  const [baseSet, setBaseSet, baseSetRef] = useMirroredState<TilingWorkspaceSet>(value);\n",
    replace:
      "  const [baseSet, setBaseSet, baseSetRef] = useMirroredState<TilingWorkspaceSet>(value);\n" +
      "  (baseSetRef as { current: TilingWorkspaceSet }).current = baseSet;\n",
    tests: [REF_WRITES_TEST],
  },
  {
    name: "drag hit: a session outlives its lift",
    package: PKG,
    file: DRAG_HIT,
    find: "anchor == null || mirrored?.lift.anchor === anchor ? mirrored : null",
    replace: "mirrored",
    tests: ["__tests__/held-drag-renderer.test.tsx"],
    grep: "a pane lifted again on the unchanged tree",
  },
  {
    name: "mirrored state: the setter does not write the mirror",
    package: PKG,
    file: MIRRORED_STATE,
    find: "    mirror.current = next;\n",
    replace: "",
    tests: [MIRRORED_STATE_TEST],
  },
  {
    name: "set controller: switchTo reads the committed set",
    package: PKG,
    file: SET_CONTROLLER,
    find: NEWEST_SET,
    replace: "      const current: TilingWorkspaceSet = viewedRef.current;\n",
    tests: [SET_CONTROLLER_TEST],
    grep: "a switch reads the newest set asked for",
  },
  {
    name: "set controller: a tree report reads the newest set",
    package: PKG,
    file: SET_CONTROLLER,
    find: "      const current: TilingWorkspaceSet = viewedRef.current;\n",
    replace: NEWEST_SET,
    tests: [SET_CONTROLLER_TEST],
    grep: "a report drawn on the committed set",
  },
  {
    name: "tab strip: panel props read the committed set",
    package: PKG,
    file: `${PKG}/react/workspace-tabs/use-tiling-workspace-tabs.ts`,
    find: "      hidden: workspaceId !== activeId,",
    replace: "      hidden: workspaceId !== actions.workspacesRef.current.activeId,",
    tests: [REF_WRITES_TEST],
  },
  {
    name: "swipe stage: a switch reads the committed set",
    package: PKG,
    file: `${PKG}/react/workspace-swipe-stage/use-stage-switches.ts`,
    find: "      begin(to, workspaceSwitchDirection(workspaces, from, to), false);",
    replace: "      begin(to, workspaceSwitchDirection(workspacesRef.current, from, to), false);",
    tests: [REF_WRITES_TEST],
  },
  {
    name: "swipe config: cached during render",
    package: PKG,
    file: `${PKG}/react/workspace-swipe/use-paged-swipe.ts`,
    find: [
      "  const [held, setHeld] = React.useState<{ key: string; config: TilingSwipeConfig }>(",
      "    (): { key: string; config: TilingSwipeConfig } => ({ key, config }),",
      "  );",
      "  if (held.key !== key) {",
      "    setHeld({ key, config });",
      "    return config;",
      "  }",
      "  return held.config;",
    ].join("\n"),
    replace: [
      "  const held = React.useRef<{ key: string; config: TilingSwipeConfig } | null>(null);",
      "  if (held.current == null || held.current.key !== key) {",
      "    held.current = { key, config };",
      "  }",
      "  return held.current.config;",
    ].join("\n"),
    tests: [REF_WRITES_TEST],
  },
  {
    name: "stable pool: last renders recorded during render",
    package: PKG,
    file: POOL_ENTRIES,
    find: "    const lastEntries: ReadonlyMap<string, StablePaneEntry> = lastStablePaneEntriesRef.current;\n",
    replace:
      "    const lastEntries: ReadonlyMap<string, StablePaneEntry> = lastStablePaneEntriesRef.current;\n" +
      "    for (const [tileId, entry] of drawnPaneEntries) lastStablePaneEntriesRef.current.set(tileId, entry);\n",
    tests: [REF_WRITES_TEST],
    grep: "a render React discards does not become the parked pane's props",
  },
  {
    name: "stale focus record: not cleared once the focus is live",
    package: PKG,
    file: ARRIVAL_REPORTS,
    find: "    } else {\n      recordStaleFocus(null);\n    }\n",
    replace: "    }\n",
    tests: ["__tests__/stale-controlled-state.test.tsx"],
    grep: "reports again when the same id goes stale after it was live once more",
  },
  {
    name: "stale focus: render never reads the kept replacement",
    package: PKG,
    file: WORKSPACE_MEMORY,
    find: "  if (kept != null && onScreen.includes(kept)) {\n    return kept;\n  }\n",
    replace: "",
    tests: ["__tests__/stale-controlled-state.test.tsx"],
    grep: "the fold opens the pane reported for it",
  },

  // The command step gives the whole state a command asks for, with the rules a commit applies (command-step: an
  // echo host applying the reports ends at the step's state; the state is one a commit could draw; named cases).
  {
    name: "command step: a later command reads the focus from before the step",
    package: PKG,
    file: COMMAND_STEP,
    find: "    focus = step.focus.leafId;\n",
    replace: "",
    tests: [COMMAND_STEP_TEST],
  },
  {
    name: "command step: a switch keeps the old workspace's layout",
    package: PKG,
    file: COMMAND_STEP,
    find: "    if (activeLayout != null) {\n      layout = activeLayout;\n    }\n",
    replace: "",
    tests: [COMMAND_STEP_TEST],
  },
  {
    name: "command step: the workspace left remembers nothing",
    package: PKG,
    file: WORKSPACE_MEMORY,
    find: "      memory.set(params.from, drawnMemoryEntry(focus != null && onScreen.includes(focus) ? focus : null, drawnMaximize));\n",
    replace: "",
    tests: [COMMAND_STEP_TEST, CHAIN_RENDERER],
  },
  {
    name: "command step: the focus history left to the commit",
    package: PKG,
    file: COMMAND_STEP,
    find: "  history = pruneFocusHistory(history, readLeafNodeIds(layout));\n",
    replace: "",
    tests: [COMMAND_STEP_TEST],
  },
  {
    name: "command step: a stale maximize kept",
    package: PKG,
    file: COMMAND_STEP,
    find: "  const nextMaximize: string | null = maximize != null && findLeafById(layout, maximize) == null ? null : maximize;\n",
    replace: "  const nextMaximize: string | null = maximize;\n",
    tests: [COMMAND_STEP_TEST],
  },
  {
    name: "command reports: the collapse diff left out",
    package: PKG,
    file: COMMAND_STEP,
    find: '      reports.push({ kind: "collapsed", event });\n',
    replace: "",
    tests: [COMMAND_STEP_TEST],
  },
  // The requested state lives until a clear or the end of the synchronous run, and holds only what a host answers.
  {
    name: "requested state: no end-of-run clear",
    package: PKG,
    file: COMMAND_CHAIN,
    find: "      if (scheduledFor !== generation) {",
    replace: "      if (scheduledFor !== generation && false) {",
    tests: [COMMAND_CHAIN_TEST],
  },
  {
    name: "requested state: a clear scheduled for an older request clears a newer one",
    package: PKG,
    file: COMMAND_CHAIN,
    find: "          if (generation === owner) {",
    replace: "          if (generation >= owner) {",
    tests: [COMMAND_CHAIN_TEST],
  },
  {
    name: "requested state: holds the move mode, which is read live",
    package: PKG,
    file: COMMAND_CHAIN,
    find: "    maximizedLeafId: next.maximizedLeafId,\n",
    replace: "    maximizedLeafId: next.maximizedLeafId,\n    ...({ moveMode: next.moveMode } as object),\n",
    tests: [COMMAND_CHAIN_TEST],
  },

  // The renderer: commands in one handler build on each other (command-chain-renderer: named cases as a batch and
  // one per commit, the default tile, a dispatch from inside a report, a commit inside the handler).
  {
    name: "commands in one handler: dispatch reads the commit only",
    package: PKG,
    file: DISPATCH,
    find:
      "      const state: TilingCommandState = requested.read(readCommandState());\n" +
      "      const verdict: TilingCommandVerdict = routeTilingCommandVerdict(state, command);\n",
    replace:
      "      const state: TilingCommandState = readCommandState();\n" +
      "      const verdict: TilingCommandVerdict = routeTilingCommandVerdict(state, command);\n",
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: the focus reported before it is requested",
    package: PKG,
    file: FOCUS_COMMANDS,
    find: REQUEST_THEN_REPORT_FOCUS.join("\n"),
    replace: [...REQUEST_THEN_REPORT_FOCUS.slice(1, -1), REQUEST_THEN_REPORT_FOCUS[0], ""].join("\n"),
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: the renderer's commit leaves the requested state",
    package: PKG,
    file: REQUESTED,
    find: "    requested.clear(); // the renderer's commit clears what was requested\n",
    replace: "",
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: a focus compared with the commit, not the request",
    package: PKG,
    file: FOCUS_COMMANDS,
    find: "      const before: string | null = requestedFocus !== undefined ? requestedFocus : activeFocusedLeafId;\n",
    replace: "      const before: string | null = activeFocusedLeafId;\n",
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: a maximize reported is not requested",
    package: PKG,
    file: FOCUS_COMMANDS,
    find: "      requested.request({ maximizedLeafId: nextLeafId });\n",
    replace: "",
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: a layout edit reported is not requested",
    package: PKG,
    file: HOST_REPORTS,
    find: "      requested.request({ layout: next });\n",
    replace: "",
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: a maximize compared with the commit, not only with a request",
    package: PKG,
    file: FOCUS_COMMANDS,
    find: "      if (requestedMaximize !== undefined && requestedMaximize === nextLeafId) {\n",
    replace: "      if ((requestedMaximize !== undefined ? requestedMaximize : stage.maximize.activeMaximizedLeafId) === nextLeafId) {\n",
    tests: [MAX_DRAG],
  },
  {
    name: "commands in one handler: a missing target refused as a rule",
    package: PKG,
    file: ROUTER_TARGETS,
    find: '  return namesMissingTarget(state, command) ? "no-target" : reason;\n',
    replace: "  return reason;\n",
    tests: [COMMAND_STEP_TEST],
  },
  // Jump numbers (command-router: the verdict of a number that is no pane or member; command-step: the named case).
  {
    name: "jump numbers: a group member number past the members is refused as a rule",
    package: PKG,
    file: ROUTER_TARGETS,
    find: "    return group != null && jumpedGroupMemberId(group, command.memberNumber) == null;\n",
    replace: "    return false;\n",
    tests: [ROUTER_TEST, COMMAND_STEP_TEST],
  },
  {
    name: "jump numbers: a pane number past the panes is refused as a rule",
    package: PKG,
    file: ROUTER_TARGETS,
    find: "    return resolveJumpedPaneId(layout, state.maximizedLeafId, command.paneNumber) == null;\n",
    replace: "    return false;\n",
    tests: [ROUTER_TEST, COMMAND_STEP_TEST],
  },
  {
    name: "jump numbers: a fractional or NaN number is taken for a position",
    package: PKG,
    file: PANE_SWITCHING,
    find: "  if (!Number.isInteger(paneNumber)) {\n",
    replace: "  if (false) {\n",
    tests: [ROUTER_TEST],
  },
  // The end of a divider resize (resize-end-report-renderer: what the host holds against what the end reports).
  {
    name: "resize end: reports the tree its last frame already reported",
    package: PKG,
    file: RESIZE_GESTURE,
    find: "      if (reportedTree == null || !layoutsEqual(normalized, reportedTree)) {\n",
    replace: "      if (true) {\n",
    tests: [RESIZE_END],
  },
  {
    name: "resize end: builds on the host's commit alone, not on the gesture's last ratio",
    package: PKG,
    file: RESIZE_GESTURE,
    find: "      const ratio: number | null = pendingRatio ?? reportedRatio;\n",
    replace: "      const ratio: number | null = pendingRatio;\n",
    tests: [RESIZE_END],
  },
  {
    name: "resize end: a frame does not keep the tree it reported",
    package: PKG,
    file: RESIZE_GESTURE,
    find: "          reportedTree = frameTree;\n",
    replace: "",
    tests: [RESIZE_END],
  },
  // The idle settle against the last report (idle-settle-late-host-renderer: late, ignoring and editing hosts, a report
  // from inside a report, the set-mode wrapper's report; command-chain: the holder's last report).
  {
    name: "idle settle: normalizes a layout older than the last report",
    package: PKG,
    file: IDLE_SETTLE,
    find: "        if (lastReported != null && !layoutsEqual(lastReported, committedLayoutRef.current)) {\n",
    replace: "        if (false) {\n",
    tests: [IDLE_LATE],
  },
  {
    name: "idle settle: a layout edit reported is not noted as the last report",
    package: PKG,
    file: HOST_REPORTS,
    find: "      requested.noteReportedLayout(next);\n",
    replace: "",
    tests: [IDLE_LATE],
  },
  {
    name: "idle settle: the last report is noted after the host has heard it",
    package: PKG,
    file: HOST_REPORTS,
    find: "      requested.noteReportedLayout(next);\n      onLayoutChangeRef.current(next);\n",
    replace: "      onLayoutChangeRef.current(next);\n      requested.noteReportedLayout(next);\n",
    tests: [IDLE_LATE],
  },
  {
    name: "idle settle: a set's active layout is not noted as the last report",
    package: PKG,
    file: SET_READS,
    find: "        requestedState.noteReportedLayout(layoutOfNext);\n",
    replace: "",
    tests: [IDLE_LATE],
  },
  {
    name: "idle settle: a clear forgets the last report",
    package: PKG,
    file: COMMAND_CHAIN,
    find: "    held = EMPTY;\n    generation += 1;\n",
    replace: "    held = EMPTY;\n    reported = null;\n    generation += 1;\n",
    tests: [COMMAND_CHAIN_TEST],
  },
  {
    name: "idle settle: an advance is noted as a report",
    package: PKG,
    file: COMMAND_CHAIN,
    find: "      holder.request(requestedPatchOf(next));\n",
    replace: "      holder.request(requestedPatchOf(next));\n      reported = next.layout;\n",
    tests: [COMMAND_CHAIN_TEST],
  },
  {
    name: "commands in one handler: the inner renderer owns a holder of its own in set mode",
    package: PKG,
    file: SET_RENDERER,
    find: "        requestedState={requestedState}\n",
    replace: "",
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: the wrapper's commit leaves the requested state",
    package: PKG,
    file: SET_REQUESTS,
    find: "    requestedState.clear(); // the wrapper's commit clears what was requested\n",
    replace: "",
    tests: [CHAIN_RENDERER],
  },
  // Set mode: switches and set changes in one handler (command-chain-renderer: the set cases and the property).
  {
    name: "commands in one handler: a switch's arrival reported before its set",
    package: PKG,
    file: SET_APPLY,
    find: SET_THEN_ARRIVAL.join("\n"),
    replace: [
      ...SET_THEN_ARRIVAL.slice(SET_THEN_ARRIVAL_SWITCH, -1),
      ...SET_THEN_ARRIVAL.slice(0, SET_THEN_ARRIVAL_SWITCH),
      "",
    ].join("\n"),
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: a layout edit reads the committed set",
    package: PKG,
    file: SET_REPORTS,
    find: "      const current: TilingWorkspaceSet = readSet(); // the layout edit's set\n",
    replace: "      const current: TilingWorkspaceSet = state.requests.workspacesRef.current;\n",
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: the router reads the committed set",
    package: PKG,
    file: SET_STEPS,
    find: "      const set: TilingWorkspaceSet = readSet(); // the router's set\n",
    replace: "      const set: TilingWorkspaceSet = wiring.requests.workspacesRef.current;\n",
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: a switch does not write the memory it leaves",
    package: PKG,
    file: SET_APPLY,
    find: "        memory,\n        ...(focusChanged ? { focusedLeafId: nextFocus } : {}),\n",
    replace: "        ...(focusChanged ? { focusedLeafId: nextFocus } : {}),\n",
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: a switch with no focus held applies the arrival focus rule",
    package: PKG,
    file: SET_APPLY,
    find: "          focusHeld: heldFocus !== undefined,\n",
    replace: "          focusHeld: true,\n",
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: the commit reports a switch's arrival again",
    package: PKG,
    file: ARRIVAL_REPORTS,
    find: "    const reportArrival: boolean = workspaceArrival?.reported !== true;\n",
    replace: "    const reportArrival: boolean = true;\n",
    tests: [CHAIN_RENDERER],
  },
  {
    name: "commands in one handler: the commit reports a command's stale focus and maximize again",
    package: PKG,
    file: SET_MEMORY,
    find: "    stepStaleRef.current?.set === workspaces ? stepStaleRef.current.reported : undefined;\n",
    replace: "    undefined;\n",
    tests: [CHAIN_RENDERER],
  },
  // Drops on a workspace tab and the layout readers (workspace-spring-load-wiring: commands after a drop or a spring
  // load; command-chain-renderer: a host that ignores a layout).
  {
    name: "commands in one handler: a tab drop reports its move before it requests the drop",
    package: PKG,
    file: SET_TAB_DROP,
    find: '      applyWorkspaceStep(workspaceDropStep(current, next, leafId), "tab-drop", dropMoved);\n',
    replace: [
      "      for (const movedLeafId of dropMoved.leafIds) {",
      "        state.requests.onMoveLeafRef.current?.(movedLeafId, current.activeId, dropMoved.to);",
      "      }",
      '      applyWorkspaceStep(workspaceDropStep(current, next, leafId), "tab-drop", null);',
      "",
    ].join("\n"),
    tests: [SPRING_LOAD],
  },
  {
    name: "commands in one handler: the spring load reads the committed set",
    package: PKG,
    file: SET_SPRING,
    find: "    const current: TilingWorkspaceSet = readSet(); // the spring load's set\n",
    replace: "    const current: TilingWorkspaceSet = state.requests.workspacesRef.current;\n",
    tests: [SPRING_LOAD],
  },
  {
    name: "commands in one handler: the idle settle sends a layout the host ignored again",
    package: PKG,
    file: IDLE_SETTLE,
    find: IDLE_SETTLE_ARM.join("\n"),
    replace: [
      IDLE_SETTLE_ARM[0],
      "    const asked: TilingLayoutNode = stage.requests.readLayout();",
      ...IDLE_SETTLE_ARM.slice(1, -1),
      "        if (asked !== committedLayoutRef.current) {",
      "          commitLayoutChange(asked);",
      "          return;",
      "        }",
      "",
    ].join("\n"),
    tests: [CHAIN_RENDERER],
  },
  // The pane title-bar controls (title-bar-router-renderer: each control against its command written out).
  {
    name: "title bar: maximize toggles from the maximize of its render",
    package: PKG,
    file: RENDER_BRANCH,
    find: BRANCH_DISPATCH,
    replace: branchDispatches("toggle-maximize", [
      "            const leafId: string | null = command.leafId ?? null;",
      "            stage.focus.setMaximizedLeaf(activeMaximizedLeafId === leafId ? null : leafId);",
      "            return true;",
    ]),
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: collapse commits without the router",
    package: PKG,
    file: RENDER_BRANCH,
    find: BRANCH_DISPATCH,
    replace: branchDispatches("toggle-collapse", [
      "            stage.host.commitLayoutChange(stage.requests.readLayout());",
      "            return true;",
    ]),
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a sizing press that changes nothing still reports the layout",
    package: PKG,
    file: RENDER_BRANCH,
    find: BRANCH_DISPATCH,
    replace: branchDispatches("set-sizing", [
      "            if (dispatchCommandRef.current(command, via)) return true;",
      "            stage.host.commitLayoutChange(stage.requests.readLayout());",
      "            return false;",
    ]),
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a sizing callback dispatches through the dispatch of its render",
    package: PKG,
    file: RENDER_BRANCH,
    find: BRANCH_DISPATCH,
    replace: branchDispatches("set-sizing", ["            return stage.dispatch.dispatchCommand(command, via);"]),
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: acquire space skips its capability",
    package: PKG,
    file: TILE_ARGS,
    find: '      dispatchCommandRef.current(paneControlCommand(node.id, { kind: "acquire-space", direction }));\n',
    replace: [
      "            applyCommandStep(",
      "              routeTilingCommand(",
      "                { ...requested.read(readCommandState()), gates: { ...commandGates, acquireSpaceEnabled: true } },",
      '                paneControlCommand(node.id, { kind: "acquire-space", direction }),',
      "              ) ?? {},",
      '              "command",',
      "            );",
      "",
    ].join("\n"),
    tests: [TITLE_BAR],
  },
  {
    name: "pane controls: a sizing press asks for another mode",
    package: PKG,
    file: PANE_CONTROLS,
    find: '      return { kind: "set-sizing", leafId, mode: control.mode };\n',
    replace:
      '      return { kind: "set-sizing", leafId, mode: control.mode === "static-width" ? "static-height" : control.mode };\n',
    tests: [TITLE_BAR],
  },
  {
    name: "pane controls: an arrow asks for another direction",
    package: PKG,
    file: PANE_CONTROLS,
    find: '      return { kind: "acquire-space", leafId, direction: control.direction };\n',
    replace:
      '      return { kind: "acquire-space", leafId, direction: control.direction === "right" ? "left" : control.direction };\n',
    tests: [TITLE_BAR],
  },
  {
    name: "pane controls: maximize asks for maximize, not its toggle",
    package: PKG,
    file: PANE_CONTROLS,
    find: '      return { kind: "toggle-maximize", leafId };\n',
    replace: '      return { kind: "maximize", leafId };\n',
    tests: [TITLE_BAR],
  },
  // How the default tile draws the controls that follow the router's verdict (title-bar-router-renderer: each drawn
  // control against `canRun`, the three approved cases, the theme token; pane-controls: the map itself).
  {
    name: "title bar: an arrow the router refuses is drawn live",
    package: PKG,
    file: PANE_CONTROLS,
    find: '  return unmeasured ? "live" : "disabled";\n',
    replace: '  return "live";\n',
    tests: [TITLE_BAR, PANE_CONTROLS_TEST],
  },
  {
    name: "title bar: an arrow the router runs is drawn disabled",
    package: PKG,
    file: PANE_CONTROLS,
    find: '  if ("step" in verdict || verdict.refused === "fit") return "live";\n',
    replace: '  if ("step" in verdict) return "disabled";\n  if (verdict.refused === "fit") return "live";\n',
    tests: [TITLE_BAR, PANE_CONTROLS_TEST],
  },
  {
    name: "title bar: a capability the host switched off is drawn disabled, not hidden",
    package: PKG,
    file: PANE_CONTROLS,
    find: '  if (verdict.refused === "gate") return "hidden";\n',
    replace: '  if (verdict.refused === "gate") return "disabled";\n',
    tests: [TITLE_BAR, PANE_CONTROLS_TEST],
  },
  {
    name: "title bar: arrows are drawn disabled before the viewport has a size",
    package: PKG,
    file: PANE_CONTROLS,
    find: '  return unmeasured ? "live" : "disabled";\n',
    replace: '  return "disabled";\n',
    tests: [PANE_CONTROLS_TEST],
  },
  {
    name: "title bar: collapse is drawn on a pane inside a tab group",
    package: PKG,
    file: PANE_CONTROLS,
    find: "findGroupContainingLeaf(inputs.layout, leafId) != null",
    replace: "false",
    tests: [TITLE_BAR, PANE_CONTROLS_TEST],
  },
  {
    name: "title bar: the map holds only the shown tab of a group, not its hidden tabs",
    package: PKG,
    file: PANE_CONTROLS,
    find: "new Set([...readLeafNodeIds(inputs.layout), ...readGroupMemberIds(inputs.layout)])",
    replace: "new Set(readLeafNodeIds(inputs.layout))",
    tests: [TITLE_BAR, PANE_CONTROLS_TEST],
  },
  {
    name: "title bar: the availability map is not keyed on the gates",
    package: PKG,
    file: CONTROL_VERDICTS,
    find: "      activeTileSizing,\n      commandGates,\n      paneControlsConfig,\n",
    replace: "      activeTileSizing,\n      paneControlsConfig,\n",
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a dead control gets the disabled attribute, not aria-disabled",
    package: PKG,
    file: HEADER_CLASSES,
    find: '  return availability === "disabled" ? { "aria-disabled": true } : {};\n',
    replace: '  return availability === "disabled" ? { disabled: true } : {};\n',
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: the availability map is not keyed on the layout",
    package: PKG,
    file: CONTROL_VERDICTS,
    find: "      isViewportMeasured,\n      layout,\n      resolvedCollapsedExtentPx,\n      viewportSize.height,\n",
    replace: "      isViewportMeasured,\n      resolvedCollapsedExtentPx,\n      viewportSize.height,\n",
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a dead arrow keeps its hover classes",
    package: PKG,
    file: BAR_CONTROLS,
    find: [
      '                  acquireSpace[button.direction] === "disabled"',
      "                    ? refusedControlClasses(theme)",
      '                    : "hover:border-cyan-200/40 hover:bg-cyan-400/15 hover:text-cyan-50",',
      "",
    ].join("\n"),
    replace: [
      '                  "hover:border-cyan-200/40 hover:bg-cyan-400/15 hover:text-cyan-50",',
      '                  acquireSpace[button.direction] === "disabled" ? refusedControlClasses(theme) : "",',
      "",
    ].join("\n"),
    tests: [TITLE_BAR],
  },
  // The renderer chooses between a theme's header control looks and never edits one: one mutant per clause of the
  // property (title-bar-router-renderer, "by property: ... a theme whose every token is marked").
  {
    name: "title bar: the renderer drops a class from a theme's token",
    package: PKG,
    file: HEADER_CLASSES,
    find: "    pressed ? header.controlActive : header.controlIdle,\n",
    replace: '    (pressed ? header.controlActive : header.controlIdle).replace(/^\\S+\\s*/, ""),\n',
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a refused control loses the theme's disabled token",
    package: PKG,
    file: HEADER_CLASSES,
    find: "  return cn(resolveControlDisabled(theme), DEAD_CONTROL_DIM);\n",
    replace: "  return cn(DEAD_CONTROL_DIM);\n",
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a live control gets the disabled token and the dim",
    package: PKG,
    file: HEADER_CLASSES,
    find: "    refused ? refusedControlClasses(theme) : pressed ? header.controlActiveEnabled : header.controlIdleEnabled,\n",
    replace:
      "    refusedControlClasses(theme),\n    refused ? undefined : pressed ? header.controlActiveEnabled : header.controlIdleEnabled,\n",
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a live control is marked aria-disabled",
    package: PKG,
    file: HEADER_CLASSES,
    find: '  return availability === "disabled" ? { "aria-disabled": true } : {};\n',
    replace: '  return availability !== "hidden" ? { "aria-disabled": true } : {};\n',
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: the live-only token is applied to a refused control",
    package: PKG,
    file: HEADER_CLASSES,
    find: "    refused ? refusedControlClasses(theme) : pressed ? header.controlActiveEnabled : header.controlIdleEnabled,\n",
    replace:
      "    refused ? refusedControlClasses(theme) : undefined,\n    pressed ? header.controlActiveEnabled : header.controlIdleEnabled,\n",
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a refused control's keyboard ring is drawn dimmed",
    package: PKG,
    file: CHROME_CSS,
    find: "${REFUSED_CONTROL_FOCUS_CSS}`;\n",
    replace: "`;\n",
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a built-in theme moves a live-only class back into its shared token",
    package: PKG,
    file: THEME_BUILTINS,
    find: '    controlIdleEnabled: "hover:border-slate-500 hover:bg-slate-700/60 hover:text-slate-100",\n',
    replace: '    controlIdleEnabled: "hover:border-slate-500 hover:text-slate-100",\n',
    tests: ["__tests__/header-control-looks.test.tsx"],
  },
  {
    name: "title bar: a dimmed control dims through its own opacity again",
    package: PKG,
    file: THEME_ACCENTS,
    find: deadDimDeclaration(`![filter:${DEAD_DIM_CHAIN}]`),
    replace: deadDimDeclaration("opacity-[0.38]"),
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a dimmed control loses the filter utilities of its theme",
    package: PKG,
    file: THEME_ACCENTS,
    find: deadDimDeclaration(`![filter:${DEAD_DIM_CHAIN}]`),
    replace: deadDimDeclaration("[filter:opacity(0.38)]"),
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a variant filter class of the theme can undo the dim",
    package: PKG,
    file: THEME_ACCENTS,
    find: deadDimDeclaration(`![filter:${DEAD_DIM_CHAIN}]`),
    replace: deadDimDeclaration(`[filter:${DEAD_DIM_CHAIN}]`),
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a dimmed control does not read the drop-shadow of its theme",
    package: PKG,
    file: THEME_ACCENTS,
    find: deadDimDeclaration(`![filter:${DEAD_DIM_CHAIN}]`),
    replace: deadDimDeclaration(`![filter:${DEAD_DIM_CHAIN.replace("_var(--tw-drop-shadow,)", "")}]`),
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a dead control is not dimmed by the renderer",
    package: PKG,
    file: HEADER_CLASSES,
    find: "  return cn(resolveControlDisabled(theme), DEAD_CONTROL_DIM);\n",
    replace: "  return cn(resolveControlDisabled(theme));\n",
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: the theme's disabled token is ignored",
    package: PKG,
    file: THEME_ACCENTS,
    find: "  return theme.paneHeader.controlDisabled ?? DEFAULT_CONTROL_DISABLED;\n",
    replace: "  return DEFAULT_CONTROL_DISABLED;\n",
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a built-in theme's controls draw no keyboard ring",
    package: PKG,
    file: THEME_BUILTINS,
    find: '    controlFocus: "focus-visible:ring-2 focus-visible:ring-slate-400/60",\n',
    replace: '    controlFocus: "",\n',
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: controlFocus is not applied to an arrow",
    package: PKG,
    file: BAR_CONTROLS,
    find: [
      '                  "flex items-center justify-center rounded border border-transparent font-mono leading-none text-slate-300 transition-colors",',
      "                  theme.paneHeader.controlFocus,",
      "",
    ].join("\n"),
    replace:
      '                  "flex items-center justify-center rounded border border-transparent font-mono leading-none text-slate-300 transition-colors",\n',
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: controlFocus is not applied to a refused control",
    package: PKG,
    file: TILE_HEADER,
    find: [
      "              theme.paneHeader.controlFocus,",
      '              headerControlClasses(theme, isCollapsed, paneControls.collapse === "disabled"),',
      "",
    ].join("\n"),
    replace: [
      '              paneControls.collapse === "disabled" ? undefined : theme.paneHeader.controlFocus,',
      '              headerControlClasses(theme, isCollapsed, paneControls.collapse === "disabled"),',
      "",
    ].join("\n"),
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: controlFocus is not applied to a refused arrow",
    package: PKG,
    file: BAR_CONTROLS,
    find: [
      "                  theme.paneHeader.controlFocus,",
      '                  acquireSpace[button.direction] === "disabled"',
      "",
    ].join("\n"),
    replace: [
      '                  acquireSpace[button.direction] === "disabled" ? undefined : theme.paneHeader.controlFocus,',
      '                  acquireSpace[button.direction] === "disabled"',
      "",
    ].join("\n"),
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: an arrow draws its glyph as bare text",
    package: PKG,
    file: BAR_CONTROLS,
    find: "                <span aria-hidden>{button.glyph}</span>\n",
    replace: "                {button.glyph}\n",
    tests: [TITLE_BAR],
  },
  {
    name: "title bar: a pressed maximize draws no keyboard ring",
    package: PKG,
    file: TILE_HEADER,
    find: [
      '              isNarrowHeader ? "h-4 w-4 text-[10px]" : "h-5 w-5 text-[11px]",',
      "              theme.paneHeader.controlFocus,",
      "              headerControlClasses(theme, isMaximized, false),",
      "",
    ].join("\n"),
    replace: [
      '              isNarrowHeader ? "h-4 w-4 text-[10px]" : "h-5 w-5 text-[11px]",',
      "              headerControlClasses(theme, isMaximized, false),",
      "",
    ].join("\n"),
    tests: [TITLE_BAR],
  },
  // Forced colors (forced-colors-focus: every focusable chrome element shows keyboard focus with an outline there).
  {
    name: "forced colors: the outline rule loses to the rule that removes outlines",
    package: PKG,
    file: CHROME_CSS,
    find: '[role="separator"], a, summary, article[data-leaf-id], [data-leaf-id]):focus-visible {',
    replace: '[role="separator"], a, summary, [data-leaf-id]):focus-visible {',
    tests: [FORCED_COLORS],
  },
  {
    name: "forced colors: a divider gets no outline",
    package: PKG,
    file: CHROME_CSS,
    find: '.hpt-root :is(button, [role="tab"], [role="separator"], a, summary, article',
    replace: '.hpt-root :is(button, [role="tab"], a, summary, article',
    tests: [FORCED_COLORS],
  },
  {
    name: "forced colors: a pane root gets no outline",
    package: PKG,
    file: CHROME_CSS,
    find: '[role="separator"], a, summary, article[data-leaf-id], [data-leaf-id]):focus-visible {',
    replace: '[role="separator"], a, summary):not([data-leaf-id]):focus-visible {',
    tests: [FORCED_COLORS],
  },
  {
    name: "forced colors: the outline is drawn outside, where a rail clips it",
    package: PKG,
    file: CHROME_CSS,
    find: "    outline: 2px solid Highlight;\n    outline-offset: -2px;\n",
    replace: "    outline: 2px solid Highlight;\n    outline-offset: 1px;\n",
    tests: [FORCED_COLORS],
  },
  {
    name: "forced colors: the outline is a box-shadow, dropped there",
    package: PKG,
    file: CHROME_CSS,
    find: "    outline: 2px solid Highlight;\n    outline-offset: -2px;\n",
    replace: "    box-shadow: 0 0 0 2px Highlight;\n",
    tests: [FORCED_COLORS],
  },
  {
    name: "home focus ring: one skin's title-bar buttons draw no ring",
    package: WEB,
    file: HOME_RING,
    find: '  canvas: "focus-visible:ring-2 focus-visible:ring-cyan-300/60",\n',
    replace: '  canvas: "focus-visible:ring-cyan-300/60",\n',
    tests: [HOME_RING_TEST],
  },
  {
    name: "home focus ring: the maximize button draws no ring",
    package: WEB,
    file: `${WEB}/src/tile.tsx`,
    find: "hover:text-amber-100 ${SKIN_FOCUS_RING.mosaic}`}",
    replace: "hover:text-amber-100`}",
    tests: [HOME_RING_TEST],
  },
  {
    name: "home focus ring: the selection's Group button draws no ring",
    package: WEB,
    file: `${WEB}/src/group-title-actions.tsx`,
    find: "          commit: `${look.commit} ${ring}`,\n",
    replace: "          commit: look.commit,\n",
    tests: [HOME_RING_TEST],
  },
  // Pane numbers (pane-number-properties: the number you read is the pane you get; pane-tab-router-renderer: each
  // tab and card against its reports written out; the router and pane-switching units).
  {
    name: "pane numbers: a group's number stands for its shown tab while another member is maximized",
    package: PKG,
    file: PANE_SWITCHING,
    find: "  return readLeafNodeIds(layoutWithMaximizedGroupMember(layout, maximizedLeafId));\n",
    replace: "  return readLeafNodeIds(layout);\n",
    tests: [PANE_NUMBERS, PANE_SWITCHING_TEST, ROUTER_TEST, PANE_TABS],
  },
  {
    name: "pane numbers: the router's jump counts the layout, not the slots",
    package: PKG,
    file: ROUTER_PLAN,
    find: "      const next: string | null = resolveJumpedPaneId(layout, state.maximizedLeafId, command.paneNumber);\n",
    replace: "      const next: string | null = resolveJumpedPaneId(layout, null, command.paneNumber);\n",
    tests: [PANE_NUMBERS, ROUTER_TEST, PANE_TABS],
  },
  {
    name: "pane numbers: the router's cycle counts the layout, not the slots",
    package: PKG,
    file: ROUTER_PLAN,
    find: "      const numbered: ReadonlyArray<string> = readNumberedPaneIds(layout, state.maximizedLeafId);\n",
    replace: "      const numbered: ReadonlyArray<string> = readLeafNodeIds(layout);\n",
    tests: [PANE_NUMBERS, ROUTER_TEST],
  },
  {
    name: "pane numbers: the tabs number from the layout's leaves",
    package: PKG,
    file: DRAWN_MAXIMIZE,
    find: "    (): ReadonlyArray<string> => readNumberedPaneIds(layout, activeMaximizedLeafId ?? dragShownTabLeafId),\n",
    replace: "    (): ReadonlyArray<string> => stage.slices.leafIds,\n",
    tests: [PANE_NUMBERS, PANE_TABS],
  },
  {
    name: "pane numbers: folded panes get no tab",
    package: PKG,
    file: PANE_BARS,
    find: '        <div data-hpt-bar-slot="top" className="mb-1.5 shrink-0">\n          <PaneTabStrip\n            tabs={paneStripTabs}\n',
    replace: [
      '        <div data-hpt-bar-slot="top" className="mb-1.5 shrink-0">',
      "          <PaneTabStrip",
      "            tabs={paneStripTabs.filter((tab): boolean => state.folds.layoutFoldPlan == null || state.folds.layoutFoldPlan.leaves.has(tab.leafId))}",
      "",
    ].join("\n"),
    tests: [PANE_NUMBERS],
  },
  {
    name: "pane numbers: a jump to the current pane still reports its maximize",
    package: PKG,
    file: DISPATCH,
    find: '        dispatchCommandRef.current({ kind: "focus-jump", paneNumber });\n',
    replace: [
      '        if (!dispatchCommandRef.current({ kind: "focus-jump", paneNumber })) {',
      '          stage.props.onMaximizedLeafChange?.(state.maximizedLeafId, "input");',
      "        }",
      "",
    ].join("\n"),
    tests: [PANE_NUMBERS, PANE_TABS],
  },
  {
    name: "pane tabs: a tab activates without the router",
    package: PKG,
    file: COMMANDS,
    find: "  const dispatch: CommandDispatch = useCommandDispatch({ ...stage, state, flush });\n",
    replace: [
      "  const routed: CommandDispatch = useCommandDispatch({ ...stage, state, flush });",
      "  const dispatch: CommandDispatch = {",
      "    ...routed,",
      "    activatePaneTab: (leafId: string): void => {",
      "      focus.setFocusedLeaf(leafId);",
      "      focus.setMaximizedLeaf(leafId);",
      "    },",
      "  };",
      "",
    ].join("\n"),
    tests: [PANE_TABS, PANE_NUMBERS],
  },
  {
    name: "pane tabs: the tab reads the maximize of the last commit, not the one asked for",
    package: PKG,
    file: DISPATCH,
    find: "      const state: TilingCommandState = requested.read(readCommandState());\n      const paneNumber",
    replace: "      const state: TilingCommandState = readCommandState();\n      const paneNumber",
    tests: [PANE_TABS],
  },
  {
    name: "pane tabs: the switcher's commit sets focus directly",
    package: PKG,
    file: DISPATCH,
    find: "      activatePaneTab(commitPaneSwitcher(switcherState));\n",
    replace: [
      "      const leafId = commitPaneSwitcher(switcherState);",
      "      requested.request({ focusedLeafId: leafId });",
      "      controller.setFocus(leafId);",
      '      stage.props.onFocusedLeafChange?.(leafId, "input");',
      "",
    ].join("\n"),
    tests: [PANE_TABS],
  },
  {
    name: "pane tabs: the switcher opens over the layout's leaves",
    package: PKG,
    file: KEY_DOWN,
    find: "            const opened: TilingPaneSwitcherState | null = openPaneSwitcher(\n              paneTabLeafIds,\n",
    replace: "            const opened: TilingPaneSwitcherState | null = openPaneSwitcher(\n              stage.slices.leafIds,\n",
    tests: [PANE_TABS],
  },
  {
    name: "pane tabs: a pane number off by one",
    package: PKG,
    file: PANE_SWITCHING,
    find: "  return index < 0 ? null : index + 1;\n",
    replace: "  return index < 0 ? null : index;\n",
    tests: [PANE_SWITCHING_TEST, PANE_TABS],
  },
  {
    name: "pane tabs: paneOrdinal counts the layout's leaves",
    package: PKG,
    file: RENDER_BRANCH,
    find: "        paneTabLeafIds,\n",
    replace: "        paneTabLeafIds: stage.slices.leafIds,\n",
    tests: [PANE_TABS],
  },
  {
    name: "group tabs: a custom tile's activateMember holds the dispatch of its render",
    package: PKG,
    file: GROUP_PRESS,
    find: '          dispatchCommandRef.current({\n            kind: "group-tab-jump",\n',
    replace: '          stage.dispatch.dispatchCommand({\n            kind: "group-tab-jump",\n',
    tests: [PANE_TABS],
  },

  // A held drag ends only on its ends: the idle watchdog keeps a drag whose root holds the pointer, and a lost capture
  // with the button down is taken back (drag-held-ends, the spring-load carry held still, the pure verdicts).
  {
    name: "held drag: an idle expiry ignores the held pointer",
    package: PKG,
    file: DRAG_RECOVERY,
    find: "  if (params.pointerHeld) {\n",
    replace: "  if (false) {\n",
    tests: [DRAG_RECOVERY_TEST, HELD_ENDS],
  },
  {
    name: "held drag: the watchdog reads no pointer capture",
    package: PKG,
    file: WATCHDOG,
    find: "&& pointerCapturePort.has(live.pointerId),",
    replace: "&& false,",
    tests: [HELD_ENDS, SPRING_LOAD],
  },
  {
    name: "held drag: an expiry that keeps the drag does not arm the watchdog again",
    package: PKG,
    file: WATCHDOG,
    find: 'if (verdict === "rearm") {',
    replace: 'if (String(verdict) === "never") {',
    tests: [HELD_ENDS, SPRING_LOAD],
  },
  {
    name: "held drag: the watchdog ignores a seated drop",
    package: PKG,
    file: WATCHDOG,
    find: "competingCancelAllowed: inputDriver.shouldDispatchCompetingCancel(),",
    replace: "competingCancelAllowed: true,",
    tests: [HELD_ENDS],
  },
  {
    name: "held drag: a drag that lost its pointer never ends",
    package: PKG,
    file: DRAG_RECOVERY,
    find: '  return params.competingCancelAllowed ? "cancel" : "rearm";\n',
    replace: '  return "rearm";\n',
    tests: [DRAG_RECOVERY_TEST, HELD_ENDS],
  },
  {
    name: "held drag: a lost capture the root still holds is taken again",
    package: PKG,
    file: DRAG_RECOVERY,
    find: "  if (params.rootHoldsCapture) {\n",
    replace: "  if (false) {\n",
    tests: [DRAG_RECOVERY_TEST, HELD_ENDS],
  },
  {
    name: "held drag: a lost capture with the button up is taken back",
    package: PKG,
    file: DRAG_RECOVERY,
    find: "  if (params.buttons === 0) {\n",
    replace: "  if (false) {\n",
    tests: [DRAG_RECOVERY_TEST, HELD_ENDS],
  },
  {
    name: "held drag: a lost capture is taken back after the drag ended",
    package: PKG,
    file: DRAG_RECOVERY,
    find: "  if (!params.live || params.latched) {\n",
    replace: "  if (false) {\n",
    tests: [DRAG_RECOVERY_TEST, HELD_ENDS],
  },
  {
    name: "held drag: a host taking the pointer again is fought without end",
    package: PKG,
    file: DRAG_RECOVERY,
    find: "  if (params.retakenSinceMove) {\n",
    replace: "  if (false) {\n",
    tests: [DRAG_RECOVERY_TEST, HELD_ENDS],
  },
  {
    name: "held drag: a move does not allow another take-back",
    package: PKG,
    file: DRAG_INPUT,
    find: "      captureRetakenSinceMove = false;\n",
    replace: "",
    tests: [HELD_ENDS],
  },
  {
    name: "held drag: a lost capture is not taken back",
    package: PKG,
    file: DRAG_INPUT,
    find: "if (pointerCapturePort.capture(owningPointerId)) { // lost capture",
    replace: "if (true) { // lost capture",
    tests: [HELD_ENDS],
  },
  {
    name: "held drag: a take-back that throws leaves the drag hanging",
    package: PKG,
    file: DRAG_INPUT,
    find: 'dispatchDrag({ type: "POINTER_CANCEL", pointerId: owningPointerId }); // pointer gone',
    replace: "void 0; // pointer gone",
    tests: [HELD_ENDS],
  },

  // The site's shortcut strip: every chip listed from the static HTML on, and the handle the ref holds now.
  {
    name: "site strip: a chip whose command would do nothing is taken away",
    package: WEB,
    file: STRIP,
    find: "{section.entries.map(",
    replace: "{section.entries.filter((shown) => shown.runnable).map(",
    tests: [STRIP_TEST],
  },
  {
    name: "site strip: chips can be pressed before the handle answers",
    package: WEB,
    file: STRIP,
    find: "disabled={!entry.runnable}",
    replace: "disabled={false}",
    tests: [STRIP_TEST],
  },
  {
    name: "site strip: a disabled chip draws a smaller box",
    package: WEB,
    file: STRIP,
    find: "rounded border border-white/[0.04] bg-transparent px-1.5 py-1",
    replace: "rounded border border-white/[0.04] bg-transparent px-1 py-1",
    tests: [STRIP_TEST],
  },
  {
    name: "site strip: keys for workspaces the page can never hold are listed",
    package: WEB,
    file: STRIP,
    find: "binding.command.index <= maxWorkspaces,",
    replace: "binding.command.index <= 9,",
    tests: [STRIP_TEST],
  },
  {
    name: "site strip: switch keys follow the set's length, so a workspace added later adds a chip",
    package: WEB,
    file: STRIP,
    find: "binding.command.index <= maxWorkspaces,",
    replace: "binding.command.index <= workspaces.length,",
    tests: [STRIP_TEST],
  },
  {
    name: "site strip: binds the handle once",
    package: WEB,
    file: STRIP,
    find: "const unwatch: () => void = handleRef.watch(bind);",
    replace: "const unwatch: () => void = (): void => undefined;",
    tests: [STRIP_TEST],
  },
  {
    name: "site strip: keeps listening to the old handle",
    package: WEB,
    file: STRIP,
    find: "        unbind();\n        bound = handle;",
    replace: "        bound = handle;",
    tests: [STRIP_TEST],
  },
  {
    name: "site strip: a new handle reading the same version is not re-read",
    package: WEB,
    file: STRIP,
    find: "return `${number}:${handle.version()}`;",
    replace: "return `${handle.version()}`;",
    tests: [STRIP_TEST],
  },
  {
    name: "site watched ref: writing the value held tells the listeners",
    package: WEB,
    file: WATCHED_REF,
    find: "      if (Object.is(next, value)) {\n        return;\n      }\n",
    replace: "",
    tests: [WATCHED_REF_TEST],
  },
  {
    name: "site watched ref: a listener taken off during the write is still told",
    package: WEB,
    file: WATCHED_REF,
    find: "if (listeners.has(listener)) {",
    replace: "if (true) {",
    tests: [WATCHED_REF_TEST],
  },

  // A collapse belongs to its pane (collapse-beside-pinned: the cases, both orders and axes, and the property).
  {
    name: "collapse beside a pin: only two collapsed panes are left alone",
    package: PKG,
    file: SPLIT_SIZING,
    find: FILL_EXEMPTION,
    replace: "    !(isCollapsedAlong(normalizedFirst, node.axis) && isCollapsedAlong(normalizedSecond, node.axis)) &&\n",
    tests: [COLLAPSE_PINNED],
  },
  {
    name: "collapse beside a pin: only a collapsed first child is left alone",
    package: PKG,
    file: SPLIT_SIZING,
    find: FILL_EXEMPTION,
    replace: "    !isCollapsedAlong(normalizedFirst, node.axis) &&\n",
    tests: [COLLAPSE_PINNED],
  },
  {
    name: "collapse beside a pin: the pinned sibling is demoted instead",
    package: PKG,
    file: SPLIT_SIZING,
    find: "  if (\n" + FILL_EXEMPTION,
    replace: [
      "  if (isCollapsedAlong(normalizedFirst, node.axis) !== isCollapsedAlong(normalizedSecond, node.axis)) {",
      "    return isCollapsedAlong(normalizedFirst, node.axis)",
      "      ? { ...node, first: normalizedFirst, second: demoteAlongAxisStatic(normalizedSecond, node.axis) }",
      "      : { ...node, first: demoteAlongAxisStatic(normalizedFirst, node.axis), second: normalizedSecond };",
      "  }",
      "  if (",
      FILL_EXEMPTION,
    ].join("\n"),
    tests: [COLLAPSE_PINNED],
  },
  {
    name: "collapse beside a pin: two pinned panes both keep their pins",
    package: PKG,
    file: SPLIT_SIZING,
    find: "    normalizedSecond = demoteAlongAxisStatic(normalizedSecond, node.axis);\n",
    replace: "",
    tests: [COLLAPSE_PINNED, STATE_TEST],
  },
  {
    name: "collapse beside a pin: a group or split flagged collapsed counts",
    package: PKG,
    file: SPLIT_INTERNAL_COLLAPSE,
    find: '  return node.kind === "leaf" && node.collapsed === true && node.collapsedDimension === splitAxisDimension(axis);\n',
    replace:
      '  return (node as TilingLeafNode).collapsed === true && (node.kind !== "leaf" || node.collapsedDimension === splitAxisDimension(axis));\n',
    tests: [COLLAPSE_PINNED],
  },
  {
    name: "collapse beside a pin: a leaf collapsed across its split counts",
    package: PKG,
    file: SPLIT_INTERNAL_COLLAPSE,
    find: '  return node.kind === "leaf" && node.collapsed === true && node.collapsedDimension === splitAxisDimension(axis);\n',
    replace: '  return node.kind === "leaf" && node.collapsed === true;\n',
    tests: [COLLAPSE_PINNED],
  },
  {
    name: "collapse beside a pin: an expand keeps its own pin and the second child yields",
    package: PKG,
    file: SPLIT_COLLAPSE,
    find: "      : expandLeafNode(node, sibling != null && yieldsBeside(sibling, parentAxis) ? parentAxis : null);\n",
    replace: "      : expandLeafNode(node, null);\n",
    tests: [COLLAPSE_PINNED],
  },
  {
    name: "collapse beside a pin: an expand demotes its pinned sibling",
    package: PKG,
    file: SPLIT_COLLAPSE,
    find: [
      "  // (and skip spurious `onLayoutChange` / collapse events on an idempotent set).",
      "  if (nextFirst === node.first && nextSecond === node.second) {",
      "    return node;",
      "  }",
      "",
    ].join("\n"),
    replace: [
      "  // (and skip spurious `onLayoutChange` / collapse events on an idempotent set).",
      "  if (nextFirst === node.first && nextSecond === node.second) {",
      "    return node;",
      "  }",
      // `demoteAlongAxisStatic` spelled out: the file does not import it, and a mutant must fail by its test.
      "  const demoted = (side: TilingLayoutNode): TilingLayoutNode => {",
      '    if (side.kind === "leaf" && side.collapsed === true) return expandLeafNode(side, node.axis);',
      "    if (side.sizing == null) return side;",
      '    if (node.axis === "horizontal") {',
      '      return { ...side, sizing: side.sizing.height === "static" ? { height: "static", heightPx: side.sizing.heightPx } : undefined };',
      "    }",
      '    return { ...side, sizing: side.sizing.width === "static" ? { width: "static", widthPx: side.sizing.widthPx } : undefined };',
      "  };",
      '  if (!collapsed && nextFirst !== node.first && nextFirst.kind === "leaf" && nextFirst.id === leafId) {',
      "    return { ...node, first: nextFirst, second: demoted(nextSecond) };",
      "  }",
      '  if (!collapsed && nextSecond !== node.second && nextSecond.kind === "leaf" && nextSecond.id === leafId) {',
      "    return { ...node, first: demoted(nextFirst), second: nextSecond };",
      "  }",
      "",
    ].join("\n"),
    tests: [COLLAPSE_PINNED],
  },
  {
    name: "collapse beside a pin: a split holding a collapsed leaf counts as collapsed",
    package: PKG,
    file: SPLIT_INTERNAL_COLLAPSE,
    find: '  return node.kind === "leaf" && node.collapsed === true && node.collapsedDimension === splitAxisDimension(axis);\n',
    replace: [
      '  if (node.kind === "split") {',
      "    return isCollapsedAlong(node.first, node.axis) || isCollapsedAlong(node.second, node.axis);",
      "  }",
      '  return node.kind === "leaf" && node.collapsed === true && node.collapsedDimension === splitAxisDimension(axis);',
      "",
    ].join("\n"),
    tests: [COLLAPSE_PINNED],
  },
  {
    name: "collapse beside a pin: pinning the second child beside a collapsed first is undone",
    package: PKG,
    file: SPLIT_SIZING,
    find: FILL_EXEMPTION,
    replace: "    !isCollapsedAlong(normalizedSecond, node.axis) &&\n",
    tests: [COLLAPSE_PINNED],
  },
  {
    name: "title bar: a press on the sizing mode shown pressed pins the drawn length again",
    package: PKG,
    file: BAR_CONTROLS,
    find: '                    onSetSizingMode(isActive ? "flexible" : button.mode);\n',
    replace: "                    onSetSizingMode(button.mode);\n",
    tests: [TITLE_BAR],
  },

  // Stand-ins inside the property tests.
  ...Object.entries(REPAIR_ARM).map(([name, owner]) => arm(`repair suite: ${name}`, REPAIR, `the stand-in "${name}" fails ${owner}`)),
  arm("unit square: laid out with the floors", UNIT_SQUARE, "the mutant that lays the unit square out with the floors"),
];
