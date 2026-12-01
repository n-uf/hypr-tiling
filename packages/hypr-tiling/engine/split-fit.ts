import {
  resolveAlongAxisFloor,
  splitAxisDimension,
  splitBoundaryGutterPx,
  type AlongAxisFloorResolution,
} from "./pane-sizing";
import type {
  TilingDimension,
  TilingFoldConfig,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingSplitAxis,
  TilingSplitNode,
} from "./types";
import { TILING_DEFAULT_FOLD_SPINE_PX } from "./types";

/**
 * What a split needs: the one model every reader that sizes a split asks (the repair, the fill-slack walk, the
 * geometry's floor callback and so the renderer and the drag preview, the renderer's own split, and the grow reducer;
 * the fold plan asks for steps, the need with folding in it: {@link subtreeFoldSteps}). Internal: nothing here is
 * exported from an entry.
 *
 * A **need** is the least length a subtree can take along an axis:
 * - a pane (a leaf, a group, or a master split, which placement lays out flat and so counts as one pane): its floor
 *   from the reader's floor source;
 * - a split along the axis: its two children's needs plus its gutter;
 * - a split across the axis: the larger of its children's needs.
 *
 * Under the layout's resize floors a need counts floors and collapse pins, never another static pin (the repair may
 * drop one), so dropping a pin never changes a need: that is what keeps the repair a fixed point.
 *
 * Two terms cancel placement's arithmetic and go when placement's clamp lands a side at its floor (see
 * {@link PLACEMENT_LANDING_SHORTFALL}): the lift of a pane's floor to half its gutter plus 2 px, and the half gutter
 * a nested split adds at its boundary.
 */

/** The axis whose length is `dimension`. */
export function axisOfDimension(dimension: TilingDimension): TilingSplitAxis {
  return dimension === "width" ? "horizontal" : "vertical";
}

/** A split's boundary gutter: its own gap (else the config's) plus the handle. */
export function splitGutterPx(split: TilingSplitNode, config: TilingLayoutConfig): number {
  return splitBoundaryGutterPx(split.gapPx ?? config.gapPx, config.handleSizePx);
}

/**
 * STAND-IN for placement's clamp (placement item "a floor means a landed length"): placement clamps a side reported
 * at F to `F / (extent − gutter)` of the extent and then gives it `ratio × extent − gutter / 2`, so a side lands up to
 * half a gutter under its floor. A pane's resize floor is lifted to half its boundary's gutter plus this many px, so it
 * never lands under 2 px (1 px would sit on the integrity check's zero-area line, where float error crosses it), and
 * a nested split reports half its boundary's gutter on top of its need, so it gets the whole of it.
 * The canary `placement lands a side under its floor` goes red when placement changes; then this goes.
 */
export const PLACEMENT_LANDING_SHORTFALL: { readonly leastLandedPanePx: number; readonly nestedHalfGutter: boolean } = {
  leastLandedPanePx: 2,
  nestedHalfGutter: true,
};

/** A static pin in `dimension` of 1 px or more, or null. */
export function staticPinPx(node: TilingLayoutNode, dimension: TilingDimension): number | null {
  if (node.sizing?.[dimension] !== "static") return null;
  const px: number | undefined = dimension === "width" ? node.sizing?.widthPx : node.sizing?.heightPx;
  return px != null && Number.isFinite(px) && px >= 1 ? px : null;
}

/** Where a pane's floor comes from, and how a reader counts gutters. */
export interface SplitFitRules {
  /** The floor of a pane (a leaf, a group, a master split) along `dimension`, measured at `boundary`'s boundary. */
  readonly paneFloorPx: (pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null) => number;
  /** A split's gutter, or 0 for a reader that counts none. */
  readonly gutterPx: (split: TilingSplitNode) => number;
  /** Whether a nested split reports half its boundary's gutter on top of its need (placement's landing). */
  readonly nestedHalfGutter: boolean;
  /**
   * Whether a master split counts as one pane (the layout's view: placement lays its slots out flat). The grow
   * reducer counts through it, as it always has.
   */
  readonly masterIsPane: boolean;
}

/**
 * The least length `node` can take along `dimension`, measured at `boundary` (the nearest enclosing split along
 * `dimension`, whose boundary measures it; `null` at the root).
 */
export function subtreeNeedPx(
  node: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  rules: SplitFitRules,
): number {
  if (node.kind !== "split" || (node.layoutMode === "master" && rules.masterIsPane)) {
    return rules.paneFloorPx(node, dimension, boundary);
  }
  if (splitAxisDimension(node.axis) !== dimension) {
    return Math.max(subtreeNeedPx(node.first, dimension, boundary, rules), subtreeNeedPx(node.second, dimension, boundary, rules));
  }
  const own: number =
    subtreeNeedPx(node.first, dimension, node, rules) + rules.gutterPx(node) + subtreeNeedPx(node.second, dimension, node, rules);
  return own + (rules.nestedHalfGutter && boundary != null ? rules.gutterPx(boundary) / 2 : 0);
}

/**
 * The layout's resize floors: the `resizeFloor` chain (`resolveAlongAxisFloor`, reading the boundary's
 * `minPaneSizePx`), lifted to half the boundary's gutter plus {@link PLACEMENT_LANDING_SHORTFALL}'s 2 px; a collapsed
 * pane counts its pin along its collapse dimension; any other static pin is left out.
 */
export function resizeRules(config: TilingLayoutConfig): SplitFitRules {
  return layoutRules(config, (pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null): number =>
    resolveAlongAxisFloor(pane, axisOfDimension(dimension), boundary?.minPaneSizePx, config).floorPx,
  );
}

/** The least that keeps every pane above zero: each pane at 2 px, lifted like {@link resizeRules}. */
export function zeroFreeRules(config: TilingLayoutConfig): SplitFitRules {
  return layoutRules(config, (): number => 0);
}

function layoutRules(
  config: TilingLayoutConfig,
  baseFloorPx: (pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null) => number,
): SplitFitRules {
  const gutterPx = (split: TilingSplitNode): number => splitGutterPx(split, config);
  return {
    gutterPx,
    nestedHalfGutter: PLACEMENT_LANDING_SHORTFALL.nestedHalfGutter,
    masterIsPane: true,
    paneFloorPx: (pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null): number => {
      // A floor is a length along a split; where no split measures this dimension the pane spans the container and
      // needs only to stay above zero.
      if (boundary == null) {
        return PLACEMENT_LANDING_SHORTFALL.leastLandedPanePx;
      }
      const halfGutterPx: number = gutterPx(boundary) / 2;
      const floorPx: number = Math.max(baseFloorPx(pane, dimension, boundary), halfGutterPx + PLACEMENT_LANDING_SHORTFALL.leastLandedPanePx);
      // A collapsed pane occupies its title bar; any other pin is left out (the repair may drop it, and a need must
      // not move when it does).
      const pinPx: number | null = staticPinPx(pane, dimension);
      return pane.kind === "leaf" && pane.collapsed === true && pinPx != null ? pinPx : floorPx;
    },
  };
}

/**
 * The grow reducer's floors: every pane `minPaneSizePx`, no gutters, no pins (a grow pushes a sibling to its
 * aggregate minimum; the geometry's clamp then lands it).
 */
export function growRules(minPaneSizePx: number): SplitFitRules {
  return { gutterPx: (): number => 0, nestedHalfGutter: false, masterIsPane: false, paneFloorPx: (): number => minPaneSizePx };
}

const positivePx = (px: number | undefined): number | undefined =>
  px != null && Number.isFinite(px) && px > 0 ? px : undefined;

/** The fold config's own floor on `dimension`, if it sets one. */
function foldMinPx(fold: TilingFoldConfig, dimension: TilingDimension): number | undefined {
  const min = fold.minPanePx;
  if (min == null) return undefined;
  return positivePx(typeof min === "number" ? min : dimension === "width" ? min.width : min.height);
}

/**
 * The fold plan's floor of a pane along `dimension`, most specific first: a static pin (a collapsed leaf's title
 * bar), a leaf's own `minBBoxPx`, the boundary's `minPaneSizePx` (0 included: the split opts out), the fold config's
 * `minPanePx`, the config's `minPaneSizePx`. `resizeFloor` and `collapsedExtentPx` don't enter it.
 */
export function foldPaneFloorPx(
  pane: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
): number {
  const pin: number | null = staticPinPx(pane, dimension);
  if (pin != null) return pin;
  const leafFloor: number | undefined =
    pane.kind === "leaf" ? positivePx(dimension === "width" ? pane.minBBoxPx?.widthPx : pane.minBBoxPx?.heightPx) : undefined;
  const splitFloor: number | undefined =
    boundary?.minPaneSizePx != null && Number.isFinite(boundary.minPaneSizePx) && boundary.minPaneSizePx >= 0
      ? boundary.minPaneSizePx
      : undefined;
  return leafFloor ?? splitFloor ?? foldMinPx(fold, dimension) ?? Math.max(0, config.minPaneSizePx || 0);
}

/** The floor one side of a binary split reports to the clamp, and whether the 5–95 % net is off for it. */
export function sideFloor(child: TilingLayoutNode, split: TilingSplitNode, config: TilingLayoutConfig, rules: SplitFitRules = resizeRules(config)): AlongAxisFloorResolution {
  const nested: boolean = child.kind === "split" && child.layoutMode !== "master";
  return {
    floorPx: subtreeNeedPx(child, splitAxisDimension(split.axis), split, rules),
    // The net is off beside a chrome floor (as before) and beside a nested split's need, which is a real requirement
    // the net must neither raise nor cap.
    isChromeFloor: nested || resolveAlongAxisFloor(child, split.axis, split.minPaneSizePx, config).isChromeFloor,
  };
}

/**
 * Both sides' floors of a binary split under the layout's resize floors: what the renderer's split, the divider
 * drag and nudge, the geometry and the repair all clamp with.
 */
export function resolveSplitSideFloors(
  split: TilingSplitNode,
  config: TilingLayoutConfig,
): { first: AlongAxisFloorResolution; second: AlongAxisFloorResolution } {
  const rules: SplitFitRules = resizeRules(config);
  return { first: sideFloor(split.first, split, config, rules), second: sideFloor(split.second, split, config, rules) };
}

// ---------------------------------------------------------------- the need with folding in it

/** An edge of a box: where a fold's spine, and so a rail, can sit. */
export type FoldRailEdge = "left" | "right" | "top" | "bottom";

/**
 * One way a subtree can be laid out along an axis with folding on: the least length at which it keeps `panes` panes
 * open, each on its fold floor, whichever side of every fold in it is shown.
 */
export interface FoldStep {
  readonly lengthPx: number;
  readonly panes: number;
}

/** The fold plan's rules: the shared ones with the fold floor source, plus what a folded side's spine costs. */
export interface FoldStepRules extends SplitFitRules {
  /** A folded side's spine plus the split's gap: what a fold takes from its open side when its spine is on no rail. */
  readonly spineCostPx: (split: TilingSplitNode) => number;
}

/**
 * The fold floors: the fold chain ({@link foldPaneFloorPx}), the split's gutter, no lift and no nested half gutter
 * (the fold plan lands a boundary exactly on a length with its own refit, not through placement's clamp, so it needs
 * neither), a master split as one pane (placement lays its slots out flat).
 */
export function foldStepRules(config: TilingLayoutConfig, fold: TilingFoldConfig): FoldStepRules {
  const spinePx: number =
    fold.spineSizePx != null && Number.isFinite(fold.spineSizePx) && fold.spineSizePx > 0 ? fold.spineSizePx : TILING_DEFAULT_FOLD_SPINE_PX;
  return {
    paneFloorPx: (pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null): number =>
      foldPaneFloorPx(pane, dimension, boundary, config, fold),
    gutterPx: (split: TilingSplitNode): number => splitGutterPx(split, config),
    nestedHalfGutter: false,
    masterIsPane: true,
    spineCostPx: (split: TilingSplitNode): number => spinePx + Math.max(0, split.gapPx ?? config.gapPx),
  };
}

/** Step lists by node, then by dimension, boundary, rails and form. */
export type FoldStepMemo = Map<TilingLayoutNode, Map<string, ReadonlyArray<FoldStep>>>;

const FOLD_STEP_MEMOS: WeakMap<TilingLayoutNode, WeakMap<TilingLayoutConfig, FoldStepMemo>> = new WeakMap();

/**
 * The memo for `layout` under `config`. Steps read neither the container nor the focus, so every plan of one layout
 * and config (the drawn plan, the drag gate's, each fold preview) shares one memo. It holds nothing an answer depends
 * on beyond its inputs: a new layout or config object starts a new one. It is keyed by object identity, so a layout or
 * config changed in place (rather than replaced) would read stale steps; the renderer and the engine never do that.
 */
export function foldStepMemoFor(layout: TilingLayoutNode, config: TilingLayoutConfig): FoldStepMemo {
  let byConfig: WeakMap<TilingLayoutConfig, FoldStepMemo> | undefined = FOLD_STEP_MEMOS.get(layout);
  if (byConfig == null) {
    byConfig = new WeakMap<TilingLayoutConfig, FoldStepMemo>();
    FOLD_STEP_MEMOS.set(layout, byConfig);
  }
  let memo: FoldStepMemo | undefined = byConfig.get(config);
  if (memo == null) {
    memo = new Map();
    byConfig.set(config, memo);
  }
  return memo;
}

const NO_RAILS: ReadonlySet<FoldRailEdge> = new Set<FoldRailEdge>();

const sideEdges = (split: TilingSplitNode): [FoldRailEdge, FoldRailEdge] =>
  split.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"];

const railOn = (rails: ReadonlySet<FoldRailEdge>, edge: FoldRailEdge): ReadonlySet<FoldRailEdge> =>
  rails.has(edge) ? new Set<FoldRailEdge>([edge]) : NO_RAILS;

/** The leaves a pane shows: a leaf 1, a group 1 (0 with no active member), a master split every leaf it shows. */
function shownPaneCount(node: TilingLayoutNode): number {
  if (node.kind === "leaf") return 1;
  if (node.kind === "group") return node.members.some((member): boolean => member.id === node.activeMemberId) ? 1 : 0;
  return shownPaneCount(node.first) + shownPaneCount(node.second);
}

/** Only the steps that gain a pane: lengths and counts both strictly increase. */
function frontier(steps: ReadonlyArray<FoldStep>): Array<FoldStep> {
  const sorted: Array<FoldStep> = [...steps].sort((a: FoldStep, b: FoldStep): number => a.lengthPx - b.lengthPx || b.panes - a.panes);
  const out: Array<FoldStep> = [];
  for (const step of sorted) {
    if (out.length === 0 || step.panes > out[out.length - 1].panes) out.push(step);
  }
  return out;
}

/** The least length among `steps` that keeps at least `panes` open, or Infinity. */
function leastLengthFor(steps: ReadonlyArray<FoldStep>, panes: number): number {
  for (const step of steps) {
    if (step.panes >= panes) return step.lengthPx;
  }
  return Infinity;
}

/**
 * The steps of `node` along `dimension`, measured at `boundary` (as {@link subtreeNeedPx}). `rails`: the edges where
 * the node's box sits against an open rail, where a spine joins that rail and costs nothing. `form`: `"any"`;
 * `"folded"` for only the ways where `node` itself folds; `"open-side"` for a fold's open side, laid out afresh in the
 * whole open box, so its own pins don't apply.
 *
 * - A pane (a leaf, a group, a master split): one step, its floor and the leaves it shows.
 * - A node with a static pin along `dimension`: one step at its pin, with the most panes its own steps keep within
 *   the pin (its least step's count where none fits). A node pinned across `dimension` doesn't span its box's length,
 *   so no rail on that length reaches it.
 * - A split across `dimension`: each pair of its sides' steps, the larger length, the panes added. A split across is
 *   counted as if it did not fold across.
 * - A split along `dimension`, kept: each pair, the lengths plus its gutter, the panes added; a side keeps a rail only
 *   on the edge it touches.
 * - Folded: for each count from 0 up to the smaller of its sides' most, the larger of the two sides' least lengths for
 *   that count, each side with its own spine cost (its spine is on the other edge). A fold promises only the count it
 *   keeps whichever side is shown.
 *
 * The last step of a pin-free, rail-free subtree is {@link subtreeNeedPx} with the same rules.
 */
export function subtreeFoldSteps(
  node: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  rails: ReadonlySet<FoldRailEdge>,
  rules: FoldStepRules,
  memo: FoldStepMemo,
  form: "any" | "folded" | "open-side" = "any",
): ReadonlyArray<FoldStep> {
  const across: TilingDimension = dimension === "width" ? "height" : "width";
  const reach: ReadonlySet<FoldRailEdge> = form !== "open-side" && rails.size > 0 && staticPinPx(node, across) != null ? NO_RAILS : rails;
  const key: string = `${dimension}|${boundary?.id ?? ""}|${[...reach].sort().join(",")}|${form}`;
  let byKey: Map<string, ReadonlyArray<FoldStep>> | undefined = memo.get(node);
  const known: ReadonlyArray<FoldStep> | undefined = byKey?.get(key);
  if (known != null) return known;
  const steps: ReadonlyArray<FoldStep> = buildFoldSteps(node, dimension, boundary, reach, rules, memo, form);
  if (byKey == null) {
    byKey = new Map();
    memo.set(node, byKey);
  }
  byKey.set(key, steps);
  return steps;
}

function buildFoldSteps(
  node: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  rails: ReadonlySet<FoldRailEdge>,
  rules: FoldStepRules,
  memo: FoldStepMemo,
  form: "any" | "folded" | "open-side",
): ReadonlyArray<FoldStep> {
  if (node.kind !== "split" || (node.layoutMode === "master" && rules.masterIsPane)) {
    return [{ lengthPx: rules.paneFloorPx(node, dimension, boundary), panes: shownPaneCount(node) }];
  }
  const pinPx: number | null = staticPinPx(node, dimension);
  if (pinPx != null && form === "any") {
    const within: ReadonlyArray<FoldStep> = subtreeFoldSteps(node, dimension, boundary, rails, rules, memo, "open-side");
    let panes: number = within[0]?.panes ?? 0;
    for (const step of within) {
      if (step.lengthPx <= pinPx) panes = step.panes;
    }
    return [{ lengthPx: pinPx, panes }];
  }
  if (splitAxisDimension(node.axis) !== dimension) {
    const a: ReadonlyArray<FoldStep> = subtreeFoldSteps(node.first, dimension, boundary, NO_RAILS, rules, memo);
    const b: ReadonlyArray<FoldStep> = subtreeFoldSteps(node.second, dimension, boundary, NO_RAILS, rules, memo);
    return frontier(a.flatMap((x: FoldStep): Array<FoldStep> => b.map((y: FoldStep): FoldStep => ({ lengthPx: Math.max(x.lengthPx, y.lengthPx), panes: x.panes + y.panes }))));
  }
  const [firstEdge, secondEdge] = sideEdges(node);
  const out: Array<FoldStep> = [];
  if (form !== "folded") {
    const a: ReadonlyArray<FoldStep> = subtreeFoldSteps(node.first, dimension, node, railOn(rails, firstEdge), rules, memo);
    const b: ReadonlyArray<FoldStep> = subtreeFoldSteps(node.second, dimension, node, railOn(rails, secondEdge), rules, memo);
    const gutterPx: number = rules.gutterPx(node);
    for (const x of a) {
      for (const y of b) out.push({ lengthPx: x.lengthPx + gutterPx + y.lengthPx, panes: x.panes + y.panes });
    }
  }
  const shown = (side: "first" | "second"): Array<FoldStep> => {
    const openEdge: FoldRailEdge = side === "first" ? firstEdge : secondEdge;
    const spineEdge: FoldRailEdge = side === "first" ? secondEdge : firstEdge;
    const costPx: number = rails.has(spineEdge) ? 0 : rules.spineCostPx(node);
    const openRails: ReadonlySet<FoldRailEdge> = new Set<FoldRailEdge>([...railOn(rails, openEdge), spineEdge]);
    return subtreeFoldSteps(node[side], dimension, node, openRails, rules, memo, "open-side").map(
      (step: FoldStep): FoldStep => ({ lengthPx: step.lengthPx + costPx, panes: step.panes }),
    );
  };
  const first: Array<FoldStep> = shown("first");
  const second: Array<FoldStep> = shown("second");
  const most: number = Math.min(first[first.length - 1]?.panes ?? 0, second[second.length - 1]?.panes ?? 0);
  for (let panes = 0; panes <= most; panes += 1) {
    out.push({ lengthPx: Math.max(leastLengthFor(first, panes), leastLengthFor(second, panes)), panes });
  }
  return frontier(out);
}
