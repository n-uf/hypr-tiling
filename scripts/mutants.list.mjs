// The mutants `scripts/mutants.mjs` runs: each property test with the mutants it claims to kill.
//
// A source mutant names a file, a `find` text that occurs exactly once in it, the `replace` text, and the test
// files that must fail with it. An arm entry (`arm: true`) is a stand-in that lives inside a property test and
// is asserted to fail there; it is listed so the list is complete, and the control run runs its test.

const PKG = "packages/hypr-tiling";
const RENDERER = `${PKG}/react/tiling-renderer.tsx`;
const DRAWN = "__tests__/split-drawn.test.tsx";
const REPAIR = "__tests__/layout-repair-properties.test.ts";
const FOLD_PIN = "__tests__/fold-pin-floor.test.ts";
const UNIT_SQUARE = "__tests__/unit-square.test.ts";
const SCROLL = "__tests__/stable-pane-scroll.test.tsx";
const ARRIVAL = "__tests__/workspace-arrival-motion.test.tsx";
const FOLD_FLIP = "__tests__/workspace-arrival-fold-flip.test.tsx";
const LEAF_MOTION = `${PKG}/engine/leaf-motion.ts`;
const LEAF_MOTION_TEST = "__tests__/leaf-motion.test.ts";
const LEAF_RENDERER = "__tests__/leaf-motion-renderer.test.tsx";
const HELD_LOOK = "__tests__/held-look-renderer.test.tsx";
const MAXIMIZE = "__tests__/pane-node-moves.test.tsx";
const FOLD_FLOOR = "__tests__/fold-floor.test.ts";
const FOLD_LEAST = "__tests__/fold-least.test.ts";
const SPLIT_FIT = `${PKG}/engine/split-fit.ts`;
const PANE_SIZING = `${PKG}/engine/pane-sizing.ts`;
const LEAF_GEOMETRY = `${PKG}/engine/leaf-geometry.ts`;
const FOLD_PLAN = `${PKG}/engine/fold-plan.ts`;
const KEPT_ORDER = `${PKG}/react/use-kept-order-keys.ts`;
const KEPT_ORDER_TEST = "__tests__/use-kept-order-keys.test.tsx";
const UNDRAWN = "__tests__/stable-pane-undrawn.test.tsx";
const GOLDEN_CLASSIFY = `${PKG}/__tests__/golden/classify.ts`;
const GOLDEN_CLASSIFY_TEST = "__tests__/golden-classify.test.ts";
const DRAG_TREE = `${PKG}/engine/tiling-drag-tree.ts`;
const STILL = "__tests__/still-panes.test.ts";
const MAX_DRAG = "__tests__/maximized-drag.test.tsx";
const DRAG_MACHINE = `${PKG}/engine/drag-machine.ts`;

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
const REPAIR_TAIL = "  return geometryNormalizeLayout(working, widthPx, heightPx, options.config);";
const geometryRebuild = (onlyWhereTheRebuiltFits) =>
  [
    "  const healed = geometryNormalizeLayout(working, widthPx, heightPx, options.config);",
    "  const sized = { expectedTileIds, containerWidthPx: widthPx, containerHeightPx: heightPx, config: options.config };",
    "  const post = assessIntegrityCore(healed, sized);",
    "  if (post.hasZeroAreaLeaf || post.hasOverlappingLeaves) {",
    "    const rebuilt = geometryNormalizeLayout(rebuildForIntegrityFailure(node, options, expectedTileIds), widthPx, heightPx, options.config);",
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
    file: RENDERER,
    find: "return pin != null && pin < crossContainerSizePx ? pin : null;",
    replace: "return pin != null ? pin : null;",
    tests: [DRAWN],
  },
  {
    name: "renderer: a leaf's own pin set inline on its wrapper",
    package: PKG,
    file: RENDERER,
    find: "const leafWrapperStyle: React.CSSProperties = {};",
    replace: "const leafWrapperStyle: React.CSSProperties = { width: node.sizing?.widthPx, height: node.sizing?.heightPx };",
    tests: [DRAWN],
  },
  {
    name: "renderer: a full divider in a box under its gutter",
    package: PKG,
    file: RENDERER,
    find: "? Math.min(boundaryGutterPx, Math.max(0, axisContainerSizePx))",
    replace: "? boundaryGutterPx",
    tests: [DRAWN],
  },
  {
    name: "renderer: the first side drawn without its need",
    package: PKG,
    file: RENDERER,
    find: "isViewportMeasured ? sides.a : {},",
    replace: "{},",
    tests: [DRAWN],
  },
  {
    name: "renderer: a pinned side drawn content-sized",
    package: PKG,
    file: RENDERER,
    find: "return pxBasis(decidedPx);",
    replace: 'return { flexGrow: 0, flexShrink: 0, flexBasis: "auto" };',
    tests: [DRAWN],
  },
  {
    name: "divider: the old ratio bound instead of the split decision",
    package: PKG,
    file: RENDERER,
    find: [
      "  return decideSplit(",
      "    extentPx,",
      "    gutterPx,",
      "    storedRatio(candidate),",
      "    { need: first.need, net: first.net },",
      "    { need: second.need, net: second.net },",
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
  {
    name: "repair: stores the drawn ratio whatever decides the split",
    package: PKG,
    file: `${PKG}/engine/layout-normalize.ts`,
    find: '(decided.geometry.step === "ratio" || (decided.geometry.step === "squeezed" && decided.geometry.divider != null));',
    replace: "true;",
    tests: [REPAIR],
  },
  {
    name: "repair: a pane landed at a 1 px floor counts as zero-area",
    package: PKG,
    file: `${PKG}/engine/layout-normalize.ts`,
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
    file: `${PKG}/engine/layout-normalize.ts`,
    find: REPAIR_TAIL,
    replace: geometryRebuild(true),
    tests: [REPAIR],
  },
  {
    name: "repair: a tree with a pane under 1 px always rebuilt",
    package: PKG,
    file: `${PKG}/engine/layout-normalize.ts`,
    find: REPAIR_TAIL,
    replace: geometryRebuild(false),
    tests: [REPAIR],
  },
  {
    name: "report: requiresRebuild counts a zero-area or overlapping pane",
    package: PKG,
    file: `${PKG}/engine/layout-normalize.ts`,
    find: "const requiresRebuild: boolean = tileSlotBroken;",
    replace: "const requiresRebuild: boolean = tileSlotBroken || hasZeroAreaLeaf || hasOverlappingLeaves;",
    tests: [REPAIR],
  },
  {
    name: "report: ok with a size ignores a zero-area or overlapping pane",
    package: PKG,
    file: `${PKG}/engine/layout-normalize.ts`,
    find: "? !requiresRebuild && !hasZeroAreaLeaf && !hasOverlappingLeaves && !hasFillSlack",
    replace: "? !requiresRebuild && !hasFillSlack",
    tests: [REPAIR],
  },

  // The fold plan: one floor per pane (fold-floor), pins (fold-pin-floor), rails as drawn, the plan's decisions.
  {
    name: "one floor: the fold chain's asked floor alone",
    package: PKG,
    file: SPLIT_FIT,
    find: "return Math.max(asked, drawable, 1);",
    replace: "return Math.max(asked, 1);",
    tests: [FOLD_FLOOR],
  },
  {
    name: "one floor: the resize floor alone",
    package: PKG,
    file: SPLIT_FIT,
    find: "return Math.max(asked, drawable, 1);",
    replace: "return Math.max(drawable, 1);",
    tests: [FOLD_FLOOR],
  },
  {
    name: "pin rule: a collapsed pane's title bar is not exact",
    package: PKG,
    file: PANE_SIZING,
    find: '  if (node.kind === "leaf" && node.collapsed === true && (node.collapsedDimension ?? dimension) === dimension) return pin;\n',
    replace: "",
    tests: [FOLD_PIN],
  },
  {
    name: "pin rule: a collapsed pane's pin is exact in its other dimension too",
    package: PKG,
    file: PANE_SIZING,
    find: '  if (node.kind === "leaf" && node.collapsed === true && (node.collapsedDimension ?? dimension) === dimension) return pin;\n',
    replace: '  if (node.kind === "leaf" && node.collapsed === true) return pin;\n',
    tests: [FOLD_PIN],
  },
  {
    name: "pin rule: a pin is counted in full",
    package: PKG,
    file: PANE_SIZING,
    find: "return Math.min(pin, floorPx);",
    replace: "return pin;",
    tests: [FOLD_PIN, FOLD_FLOOR],
  },
  {
    name: "pin rule: a pin under 1 px sets a floor",
    package: PKG,
    file: PANE_SIZING,
    find: "return pin != null && pin >= 1 ? pin : null;",
    replace: "return pin;",
    tests: ["__tests__/fold-plan.test.ts"],
  },
  {
    name: "pin rule: the geometry's floor ignores the pin",
    package: PKG,
    file: LEAF_GEOMETRY,
    find: "return { min: pinnedFloorPx(node, splitAxisDimension(axis), floor), net: !resolved.isChromeFloor };",
    replace: "return { min: floor, net: !resolved.isChromeFloor };",
    tests: [FOLD_PIN, REPAIR],
  },
  {
    name: "fold chain: a pinned split shorter than its least step is counted at its pin",
    package: PKG,
    file: SPLIT_FIT,
    find: "return fitting.length > 0 ? fitting : within.slice(0, 1);",
    replace: "return fitting.length > 0 ? fitting : [{ lengthPx: pin, panes: within[0]?.panes ?? 0 }];",
    tests: [FOLD_LEAST],
  },
  {
    name: "rails: a node pinned short across still reaches the rail",
    package: PKG,
    file: SPLIT_FIT,
    find: "const reach: ReadonlySet<FoldRailEdge> = acrossPin != null && acrossPin < crossPx - FIT_EPSILON_PX ? NO_RAILS : rails;",
    replace: "const reach: ReadonlySet<FoldRailEdge> = rails;",
    tests: [FOLD_FLOOR],
  },
  {
    name: "rails: the shared steps keyed without the bound across where no rail reaches",
    package: PKG,
    file: SPLIT_FIT,
    find: "|${form}|${crossPx}`;",
    replace: "|${form}${reach.size > 0 ? `|${crossPx}` : \"\"}`;",
    tests: [FOLD_FLOOR],
  },
  {
    name: "rails: a pin across judged against the box alone",
    package: PKG,
    file: FOLD_PLAN,
    find: "crossMaxPx: Math.max(rect[across], room.most[across]),",
    replace: "crossMaxPx: rect[across],",
    tests: [FOLD_FLOOR],
  },
  {
    name: "judge: the tie broken at the stored ratio, not the middle",
    package: PKG,
    file: FOLD_PLAN,
    find: "const middlePx: number = extentPx / 2 - gutterPx / 2;",
    replace: "const middlePx: number = storedRatio(split.ratio) * (extentPx - gutterPx);",
    tests: [FOLD_LEAST],
  },
  {
    name: "judge: a split judged at its drawn box, not its counted length",
    package: PKG,
    file: FOLD_PLAN,
    find: "const judgedLengths: Lengths = { width: Math.max(0, Math.min(rect.width, room.counted.width)), height: Math.max(0, Math.min(rect.height, room.counted.height)) };",
    replace: "const judgedLengths: Lengths = { width: rect.width, height: rect.height };",
    tests: [FOLD_LEAST],
  },
  {
    name: "plan: a kept split without its entry",
    package: PKG,
    file: FOLD_PLAN,
    find: "    parts.kept.set(node.id, laid.kept);\n",
    replace: "",
    tests: [FOLD_FLOOR],
  },
  {
    name: "plan: a kept split drawn from the middle, not the stored ratio",
    package: PKG,
    file: FOLD_PLAN,
    find: "ratio: storedRatio(node.ratio),",
    replace: "ratio: 0.5,",
    tests: [FOLD_FLOOR],
  },
  {
    name: "renderer: a split drawn with the resize sides, not the plan's",
    package: PKG,
    file: RENDERER,
    find: "const sides: { a: SplitSide; b: SplitSide } = kept ?? splitDecisionSides(node, config);",
    replace: "const sides: { a: SplitSide; b: SplitSide } = splitDecisionSides(node, config);",
    tests: [DRAWN],
  },
  {
    name: "renderer: a split drawn open for a maximize reported missing from the plan",
    package: PKG,
    file: RENDERER,
    find: "kept == null && maximizePathIds.size === 0 && hidden",
    replace: "kept == null && hidden",
    tests: [MAXIMIZE],
  },
  {
    name: "divider: a press that never moves writes a tree",
    package: PKG,
    file: RENDERER,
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
    file: RENDERER,
    find: "} else if (!known || firstSync || resized) {",
    replace: "} else if (!known || firstSync) {",
    tests: [LEAF_RENDERER],
    grep: "resize",
  },
  // The window itself is read by the renderer's own animations: the fold flip and the pop-in.
  {
    name: "unpainted window: never opens (fold flip)",
    package: PKG,
    file: RENDERER,
    find: "unpaintedArrival.begin();",
    replace: "void 0;",
    tests: [FOLD_FLIP],
    grep: "back from another workspace",
  },
  {
    name: "unpainted window: never opens (pop-in beside a pane moved in)",
    package: PKG,
    file: RENDERER,
    find: "unpaintedArrival.begin();",
    replace: "void 0;",
    tests: [ARRIVAL],
    grep: "pane moved in .move with follow",
  },
  {
    name: "renderer: a pane pops in before the arrival's first paint",
    package: PKG,
    file: RENDERER,
    find: "anyKnownStays && !unpaintedArrival.isOpen()",
    replace: "anyKnownStays",
    tests: [ARRIVAL],
    grep: "pane moved in .move with follow",
  },
  {
    name: "unpainted window: the arrival stays seen through StrictMode's second effect run",
    package: PKG,
    file: RENDERER,
    find: "seenArrivalRef.current = undefined;",
    replace: "void 0;",
    tests: [FOLD_FLIP],
    grep: "under StrictMode, back from an empty workspace",
  },

  // Spring load: a tick that finds the dwell not yet over by the clock arms the timer again.
  {
    name: "spring load: an early tick does not arm the timer again",
    package: PKG,
    file: RENDERER,
    find: '        if (event.type === "TICK" && before.phase === "dwelling") {\n          armTick(before);\n        }\n',
    replace: "",
    tests: ["__tests__/workspace-spring-load-wiring.test.tsx"],
  },

  // The set-mode wrapper takes its own focus from any focus report, whatever its reason.
  {
    name: "set wrapper: ignores a stale focus report",
    package: PKG,
    file: RENDERER,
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
    file: RENDERER,
    find: "      if (isOnMaximizePath) {\n        const maximizedSide",
    replace: "      if (false as boolean) {\n        const maximizedSide",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: a pane it covers sized against the whole box",
    package: PKG,
    file: RENDERER,
    find: '? renderBranch(child, rest.width, rest.height, false, rest.lookup, "undrawn")',
    replace: '? renderBranch(child, containerWidthPx, containerHeightPx, false, rest.lookup, "undrawn")',
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: a split on the way sized by the box it is drawn in, not its box at rest",
    package: PKG,
    file: RENDERER,
    find: "      const axisContainerSizePx: number = isHorizontal\n        ? restWidthPx\n        : restHeightPx;",
    replace: "      const axisContainerSizePx: number = isHorizontal\n        ? containerWidthPx\n        : containerHeightPx;",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: the master-stack slot holding it given its footprint's width",
    package: PKG,
    file: RENDERER,
    find: "holdsMaximized ? containerWidthPx : slotFootprint.width,",
    replace: "slotFootprint.width,",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: a master-stack slot holding it drawn at its footprint",
    package: PKG,
    file: RENDERER,
    find: "const holdsMaximized: boolean = isOnMaximizePath && maximizePathIds.has(slot.id);",
    replace: "const holdsMaximized: boolean = false;",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: a split on the way sized across by the box it is drawn in",
    package: PKG,
    file: RENDERER,
    find: "      const crossContainerSizePx: number = isHorizontal\n        ? restHeightPx\n        : restWidthPx;",
    replace: "      const crossContainerSizePx: number = isHorizontal\n        ? containerHeightPx\n        : containerWidthPx;",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: the master-stack slot holding it given no box at rest",
    package: PKG,
    file: RENDERER,
    find: "holdsMaximized ? { width: slotFootprint.width, height: slotFootprint.height } : null,",
    replace: "null,",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: the tree drawn from the plan with nothing folded",
    package: PKG,
    file: RENDERER,
    find: "maximizeRestFoldLookup ?? displayFoldLookup,",
    replace: "displayFoldLookup,",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: a folded split on the way sizes its sides by its ratio",
    package: PKG,
    file: RENDERER,
    find: "if (fold == null) return { width: widthPx, height: heightPx, lookup };",
    replace: "if (true as boolean) return { width: widthPx, height: heightPx, lookup };",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: a group shows its own active tab",
    package: PKG,
    file: RENDERER,
    find: "!isLiftedPane && maximizePathIds.has(node.id) ? activeMaximizedLeafId : null;",
    replace: "null;",
    tests: [MAXIMIZE],
    grep: "a maximize moves no pane",
  },
  {
    name: "maximize: the group strip kept whatever keepGroupTabStrip says",
    package: PKG,
    file: RENDERER,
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
    file: RENDERER,
    find: "keptOrderPlaces.get(node.id) ?? `id:${node.id}`;",
    replace: "`id:${node.id}`;",
    tests: [MAXIMIZE],
    grep: "master-stack",
  },
  {
    name: "slot keys: slot mode records nothing",
    package: PKG,
    file: RENDERER,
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
    file: RENDERER,
    find: "(keptOrderPlaces.get(groupNode.id) ?? `id:${groupNode.id}/members`)",
    replace: "`id:${groupNode.id}/members`",
    tests: [UNDRAWN],
    grep: "a group whose id changes keeps its member places",
  },
  {
    name: "member order: a group slot's place drops its slot",
    package: PKG,
    file: RENDERER,
    find: "places.set(slot.id, `${place}>${slot.id}/members`);",
    replace: "places.set(slot.id, `${place}/members`);",
    tests: [UNDRAWN],
    grep: "two groups in one master-stack",
  },
  {
    name: "pool order: the record is not read",
    package: PKG,
    file: RENDERER,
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
    file: DRAG_TREE,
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
    file: DRAG_TREE,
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
    file: DRAG_TREE,
    find: "      if (selfStatic) {",
    replace: '      if (selfStatic && node.id === "") {',
    tests: [STILL],
  },
  {
    name: "still panes: a collapsed leaf is judged on both dimensions",
    package: PKG,
    file: DRAG_TREE,
    find: "node.collapsed === true && parentAxis != null",
    replace: "node.collapsed === true && parentAxis == null",
    tests: [STILL],
  },
  {
    name: "still panes: a group is judged by its active member's sizing",
    package: PKG,
    file: DRAG_TREE,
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
    file: DRAG_TREE,
    find: "        gated.add(node.activeMemberId);",
    replace: "        void node.activeMemberId;",
    tests: [STILL],
  },
  {
    name: "still panes: a move's drag takes no still panes",
    package: PKG,
    file: DRAG_TREE,
    find: "    still: tilingStillTiles(layout, gated),\n  });\n  if (drag == null) {",
    replace: "  });\n  if (drag == null) {",
    tests: [STILL],
  },

  // A drag over a maximized pane: the lift restores it, a cancel gives it back (maximized-drag, seeded trees).
  {
    name: "maximized drag: the held drag draws the maximize",
    package: PKG,
    file: RENDERER,
    find: "const drawnMaximizeValue: string | null = isFrameOwnedByDrag\n    ? null",
    replace: "const drawnMaximizeValue: string | null = false\n    ? null",
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: the lift reports no restore",
    package: PKG,
    file: RENDERER,
    find: "        setLiftRestoredLeafId(controlledMaximizedLeafId);\n        setMaximizedLeaf(null);",
    replace: "        setLiftRestoredLeafId(controlledMaximizedLeafId);",
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: the restore is reported on every render while held",
    package: PKG,
    file: RENDERER,
    find: "        liftRestoredLeafId == null &&\n        isMaximizeEnabled &&",
    replace: "        isMaximizeEnabled &&",
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: a press restores before the pane is lifted",
    package: PKG,
    file: DRAG_MACHINE,
    find: '  if (state.phase !== "dragging" || maximizedLeafId == null) {',
    replace: '  if (state.phase === "idle" || maximizedLeafId == null) {',
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: a drag that only arrives over a maximize restores it",
    package: PKG,
    file: DRAG_MACHINE,
    find: "  if (state.sourceLeafId === maximizedLeafId) {",
    replace: "  if (state.sourceLeafId !== maximizedLeafId) {",
    tests: [ARRIVAL],
  },
  {
    name: "maximized drag: a cancel gives no maximize back",
    package: PKG,
    file: RENDERER,
    find: "          setMaximizedLeaf(liftRestoredLeafId);",
    replace: "          void liftRestoredLeafId;",
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: a commit gives the maximize back too",
    package: PKG,
    file: RENDERER,
    find: '      if (settleOutcome === "cancel" && liftRestoredLeafId != null',
    replace: "      if (settleOutcome != null && liftRestoredLeafId != null",
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: a cancel's settle draws the restored tree until the report lands",
    package: PKG,
    file: RENDERER,
    find: "      ? (liftRestoredLeafId ?? controlledMaximizedLeafId)\n      : controlledMaximizedLeafId;",
    replace: "      ? controlledMaximizedLeafId\n      : controlledMaximizedLeafId;",
    tests: [MAX_DRAG],
  },
  {
    name: "maximized drag: a group stops showing the tab the maximize showed while held",
    package: PKG,
    file: RENDERER,
    find: "layoutWithMaximizedGroupMember(layout, activeMaximizedLeafId ?? dragShownTabLeafId)",
    replace: "layoutWithMaximizedGroupMember(layout, activeMaximizedLeafId)",
    tests: [MAX_DRAG],
  },

  // Stand-ins inside the property tests.
  ...Object.entries(REPAIR_ARM).map(([name, owner]) => arm(`repair suite: ${name}`, REPAIR, `the stand-in "${name}" fails ${owner}`)),
  arm("fold floor: a pin kept in full", FOLD_PIN, "the mutant fold chain keeps a pin in full fails"),
  arm("fold floor: pins dropped", FOLD_PIN, "the mutant fold chain drops pins fails"),
  arm("unit square: laid out with the floors", UNIT_SQUARE, "the mutant that lays the unit square out with the floors"),
];
