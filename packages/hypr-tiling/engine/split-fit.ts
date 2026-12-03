import { countedPinPx, pinnedFloorPx, resolveAlongAxisFloor, splitAxisDimension, splitBoundaryGutterPx } from "./pane-sizing";
import type {
  TilingDimension,
  TilingFoldConfig,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingSplitNode,
} from "./types";
import { TILING_DEFAULT_FOLD_SPINE_PX } from "./types";

/**
 * The fold plan's need: how long a subtree must be along an axis to keep a number of panes open on their fold floors
 * ({@link subtreeFoldSteps}). Every other reader that sizes a split (the geometry, so the renderer and the drag
 * preview, the divider drag and nudge, the repair, the fill-slack check, the grow and annex reducers) asks placement
 * (`decideSplit`, and the needs its layout measures). Internal: nothing here is exported from an entry.
 *
 * A **need** is the least length a subtree can take along an axis:
 * - a pane (a leaf, a group, or a master split, which placement lays out flat and so counts as one pane): its floor
 *   from the reader's floor source;
 * - a split along the axis: its two children's needs plus its gutter;
 * - a split across the axis: the larger of its children's needs.
 */

/** A split's boundary gutter: its own gap (else the config's) plus the handle. */
export function splitGutterPx(split: TilingSplitNode, config: TilingLayoutConfig): number {
  return splitBoundaryGutterPx(split.gapPx ?? config.gapPx, config.handleSizePx);
}

/** Where a pane's floor comes from, and how a reader counts gutters. */
export interface SplitFitRules {
  /** The floor of a pane (a leaf, a group, a master split) along `dimension`, measured at `boundary`'s boundary. */
  readonly paneFloorPx: (pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null) => number;
  /** A split's gutter. */
  readonly gutterPx: (split: TilingSplitNode) => number;
}

/**
 * The least length `node` can take along `dimension`, measured at `boundary` (the nearest enclosing split along
 * `dimension`, whose boundary measures it; `null` at the root): the last step of a pin-free, rail-free
 * {@link subtreeFoldSteps}, which the fold suites check it against.
 */
export function subtreeNeedPx(
  node: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  rules: SplitFitRules,
): number {
  if (node.kind !== "split" || node.layoutMode === "master") {
    return rules.paneFloorPx(node, dimension, boundary);
  }
  if (splitAxisDimension(node.axis) !== dimension) {
    return Math.max(subtreeNeedPx(node.first, dimension, boundary, rules), subtreeNeedPx(node.second, dimension, boundary, rules));
  }
  return subtreeNeedPx(node.first, dimension, node, rules) + rules.gutterPx(node) + subtreeNeedPx(node.second, dimension, node, rules);
}

const positivePx = (px: number | undefined): number | undefined =>
  px != null && Number.isFinite(px) && px > 0 ? px : undefined;

/** A pin the fold plan counts ({@link countedPinPx}): it neither sets a fold floor nor stops a rail under 1 px. */
const foldPinPx: (node: TilingLayoutNode, dimension: TilingDimension) => number | null = countedPinPx;

/** The fold config's own floor on `dimension`, if it sets one. */
function foldMinPx(fold: TilingFoldConfig, dimension: TilingDimension): number | undefined {
  const min = fold.minPanePx;
  if (min == null) return undefined;
  return positivePx(typeof min === "number" ? min : dimension === "width" ? min.width : min.height);
}

/**
 * A pane's one floor along `dimension` while folding is on: the larger of what the host asks for before the pane
 * folds and what the pane can be drawn at, and at least 1 px. A request cannot go under what can be drawn.
 * - What the host asks for, most specific first: a leaf's own `minBBoxPx`, the boundary's `minPaneSizePx` (0
 *   included: the split opts out), the fold config's `minPanePx`, the config's `minPaneSizePx`.
 * - What it can be drawn at: its resize floor (placement's, the floor its divider stops at: the title bar,
 *   `collapsedExtentPx`, unless `resizeFloor: "body"`). So a split with `minPaneSizePx: 0` opts its panes out down to
 *   the title bar, not to 0.
 *
 * A pin is a length, not a floor: it is not part of this chain. A pane pinned along `dimension` counts at the smaller
 * of its pin and its floor ({@link pinnedFloorPx}, the rule the geometry's floors share), since placement lets a pin
 * give way down to that need before anything folds; a collapsed leaf's title bar is kept, so it counts exactly.
 */
export function foldPaneFloorPx(
  pane: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
): number {
  return pinnedFloorPx(pane, dimension, paneFloorPx(pane, dimension, boundary, config, fold));
}

/** A pane's one floor, its pin aside (see {@link foldPaneFloorPx}). */
function paneFloorPx(
  pane: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
): number {
  const leafFloor: number | undefined =
    pane.kind === "leaf" ? positivePx(dimension === "width" ? pane.minBBoxPx?.widthPx : pane.minBBoxPx?.heightPx) : undefined;
  const splitFloor: number | undefined =
    boundary?.minPaneSizePx != null && Number.isFinite(boundary.minPaneSizePx) && boundary.minPaneSizePx >= 0
      ? boundary.minPaneSizePx
      : undefined;
  const asked: number = leafFloor ?? splitFloor ?? foldMinPx(fold, dimension) ?? Math.max(0, config.minPaneSizePx || 0);
  const drawable: number = resolveAlongAxisFloor(pane, dimension === "width" ? "horizontal" : "vertical", boundary?.minPaneSizePx, config).floorPx;
  return Math.max(asked, drawable, 1);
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
 * The fold floors: the fold chain ({@link foldPaneFloorPx}), the split's gutter, a master split as one pane
 * (placement lays its slots out flat).
 */
export function foldStepRules(config: TilingLayoutConfig, fold: TilingFoldConfig): FoldStepRules {
  const spinePx: number =
    fold.spineSizePx != null && Number.isFinite(fold.spineSizePx) && fold.spineSizePx > 0 ? fold.spineSizePx : TILING_DEFAULT_FOLD_SPINE_PX;
  return {
    paneFloorPx: (pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null): number =>
      foldPaneFloorPx(pane, dimension, boundary, config, fold),
    gutterPx: (split: TilingSplitNode): number => splitGutterPx(split, config),
    spineCostPx: (split: TilingSplitNode): number => spinePx + Math.max(0, split.gapPx ?? config.gapPx),
  };
}

/** Step lists by node, then by dimension, boundary, rails and form. */
export type FoldStepMemo = Map<TilingLayoutNode, Map<string, ReadonlyArray<FoldStep>>>;

const FOLD_STEP_MEMOS: WeakMap<TilingLayoutNode, WeakMap<TilingLayoutConfig, FoldStepMemo>> = new WeakMap();

/**
 * The memo for `layout` under `config`. Steps read the focus never and the container only through the bound across,
 * which is in every entry's key, so every plan of one layout and config (the drawn plan, the drag gate's, each fold
 * preview, at any container size) shares one memo. It holds nothing an answer depends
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

/** Px this close count as the same length. */
const FIT_EPSILON_PX: number = 1e-6;

/**
 * No bound across: below a split across, a side's box across is a share of the split's, not the judged box's, so no
 * node inside pinned across is taken to span it.
 */
const NO_BOUND_PX: number = Number.POSITIVE_INFINITY;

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
 * The least length among `steps` that keeps as many panes as the most any step no longer than `lengthPx` keeps:
 * what a side counted at `lengthPx` needs at least. `lengthPx` itself where no step fits. @internal
 */
export function leastKeepingPx(steps: ReadonlyArray<FoldStep>, lengthPx: number): number {
  let panes: number = -1;
  for (const step of steps) if (step.lengthPx <= lengthPx + FIT_EPSILON_PX) panes = Math.max(panes, step.panes);
  if (panes < 0) return lengthPx;
  let least: number = lengthPx;
  for (const step of steps) if (step.panes >= panes) least = Math.min(least, step.lengthPx);
  return least;
}

/** The pair of steps a kept split keeps, and the panes they add up to. @internal */
export interface FoldKeptSteps {
  readonly panes: number;
  readonly firstPx: number;
  readonly secondPx: number;
}

/**
 * The fold plan's kept pair: of the pairs of side steps that fit `extentPx` less `gutterPx`, the one with the most
 * panes, and of those the one whose range holds `middlePx` (the first side's length at the middle) nearest. `null`
 * where no pair fits. The plan's judge and the step list of a split across share it, so both count one rule. @internal
 */
export function bestKeptPair(
  firstSteps: ReadonlyArray<FoldStep>,
  secondSteps: ReadonlyArray<FoldStep>,
  extentPx: number,
  gutterPx: number,
  middlePx: number,
): FoldKeptSteps | null {
  const roomPx: number = Math.max(0, extentPx - gutterPx) + FIT_EPSILON_PX;
  let best: { panes: number; movePx: number; firstPx: number; secondPx: number } | null = null;
  for (const a of firstSteps) {
    for (const b of secondSteps) {
      if (a.lengthPx + b.lengthPx > roomPx && a.lengthPx + b.lengthPx > 0) continue;
      const highPx: number = extentPx - gutterPx - b.lengthPx;
      const movePx: number = middlePx < a.lengthPx ? a.lengthPx - middlePx : middlePx > highPx ? middlePx - highPx : 0;
      const panes: number = a.panes + b.panes;
      if (best == null || panes > best.panes || (panes === best.panes && movePx < best.movePx - FIT_EPSILON_PX)) {
        best = { panes, movePx, firstPx: a.lengthPx, secondPx: b.lengthPx };
      }
    }
  }
  return best == null ? null : { panes: best.panes, firstPx: best.firstPx, secondPx: best.secondPx };
}

/** The most panes a split keeps folded at `extentPx`, from its `"folded"` steps; -1 where none fits. */
function foldedPanesAt(foldedSteps: ReadonlyArray<FoldStep>, extentPx: number): number {
  let panes: number = -1;
  for (const step of foldedSteps) if (step.lengthPx <= extentPx + FIT_EPSILON_PX) panes = Math.max(panes, step.panes);
  return panes;
}

/**
 * The fold plan's count rule for a split at `extentPx` along its axis: kept with the pair {@link bestKeptPair} takes,
 * unless folding keeps strictly more panes or no pair fits. @internal
 */
export function countRule(
  firstSteps: ReadonlyArray<FoldStep>,
  secondSteps: ReadonlyArray<FoldStep>,
  foldedSteps: ReadonlyArray<FoldStep>,
  extentPx: number,
  gutterPx: number,
  middlePx: number,
): "fold" | FoldKeptSteps {
  const kept: FoldKeptSteps | null = bestKeptPair(firstSteps, secondSteps, extentPx, gutterPx, middlePx);
  if (kept == null) return "fold";
  return foldedPanesAt(foldedSteps, extentPx) > kept.panes ? "fold" : kept;
}

/**
 * The steps of `node` along `dimension`, measured at `boundary` (as {@link subtreeNeedPx}). `rails`: the edges where
 * the node's box sits against an open rail, where a spine joins that rail and costs nothing. `form`: `"any"`;
 * `"folded"` for only the ways where `node` itself folds; `"open-side"` for a fold's open side, laid out afresh in the
 * whole open box, so its own pins don't apply.
 *
 * - A pane (a leaf, a group, a master split): one step, its floor and the leaves it shows (a pinned pane at the
 *   smaller of its pin and its floor, see {@link foldPaneFloorPx}).
 * - A split with a pin along `dimension`: its own steps up to the pin, since placement lets the pin give way down to
 *   them; one pinned shorter than its least step is drawn at that step, since placement holds a pin no shorter than
 *   its side's need.
 * - A node inside pinned across `dimension` shorter than `crossPx` (the judged box's length across) doesn't span the
 *   box, so no rail on that length reaches it; one pinned no shorter is cut to the box and spans it, as drawn.
 * - A split across `dimension`, in the form its own judge gives it at `crossCountedPx` (the length the node is counted
 *   at across `dimension`), by the plan's count rule ({@link countRule}) over its own steps, its own rails and spine.
 *   Kept: each pair of its sides' steps, the larger length, the panes added, each side counted across at its share
 *   (the first at what the second needs to keep its step's panes leaves, the second at what the first needs leaves).
 *   Folded: for each count up to the smaller of its sides' most, the larger of the two sides' least lengths, each side
 *   counted across at the length less the spine where it joins no rail. Inside that judgement, splits back along
 *   `dimension` are counted kept (depth one: a full two-dimensional count would need each axis's count for the other's
 *   length). With no length across given (Infinity), every split across is counted kept.
 * - A split along `dimension`, kept: each pair, the lengths plus its gutter, the panes added; a side keeps a rail only
 *   on the edge it touches, and is counted across at its pin where that is shorter.
 * - Folded: for each count from 0 up to the smaller of its sides' most, the larger of the two sides' least lengths for
 *   that count, each side with its own spine cost (its spine is on the other edge). A fold promises only the count it
 *   keeps whichever side is shown.
 *
 * `rails` holds edges along `dimension` and, for a split across, the edges along its own axis. The last step of a
 * pin-free, rail-free subtree with no length across is {@link subtreeNeedPx} with the same rules.
 */
export function subtreeFoldSteps(
  node: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  rails: ReadonlySet<FoldRailEdge>,
  rules: FoldStepRules,
  memo: FoldStepMemo,
  form: "any" | "folded" | "open-side" = "any",
  crossPx: number = Number.POSITIVE_INFINITY,
  crossCountedPx: number = Number.POSITIVE_INFINITY,
): ReadonlyArray<FoldStep> {
  const across: TilingDimension = dimension === "width" ? "height" : "width";
  // A node inside, pinned across shorter than the box it sits in, is drawn short of the rail and no spine in it joins
  // the rail; one pinned no shorter is cut to the box, spans it and joins, as drawn. The judged split's own rails
  // (`"folded"`) and a fold's open side (laid out afresh) are the drawing's already.
  const acrossPin: number | null = form === "any" && rails.size > 0 ? foldPinPx(node, across) : null;
  const reach: ReadonlySet<FoldRailEdge> = acrossPin != null && acrossPin < crossPx - FIT_EPSILON_PX ? NO_RAILS : rails;
  // The bound across is in the key even where no rail reaches the node: a fold inside opens a rail on its spine's
  // edge, and what lies along that rail is judged against the same bound.
  // The length across is in the key wherever a split across can be judged at it: a subtree with no split across
  // `dimension` never reads it.
  const counted: number = holdsSplitAcross(node, dimension) ? Math.max(0, crossCountedPx) : Number.POSITIVE_INFINITY;
  // A pane's one step reads its floor at the boundary only: no rail, form or bound across. A split across reads no
  // bound across past the rails it lets through.
  const pane: boolean = node.kind !== "split" || node.layoutMode === "master";
  const bound: number | "" = !pane && splitAxisDimension((node as TilingSplitNode).axis) === dimension ? crossPx : "";
  const key: string = pane
    ? `${dimension}|${boundary?.id ?? ""}`
    : `${dimension}|${boundary?.id ?? ""}|${[...reach].sort().join(",")}|${form}|${bound}|${counted}`;
  let byKey: Map<string, ReadonlyArray<FoldStep>> | undefined = memo.get(node);
  const known: ReadonlyArray<FoldStep> | undefined = byKey?.get(key);
  if (known != null) return known;
  const steps: ReadonlyArray<FoldStep> = buildFoldSteps(node, dimension, boundary, reach, rules, memo, form, crossPx, counted);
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
  crossPx: number,
  crossCountedPx: number,
): ReadonlyArray<FoldStep> {
  if (node.kind !== "split" || node.layoutMode === "master") {
    return [{ lengthPx: rules.paneFloorPx(node, dimension, boundary), panes: shownPaneCount(node) }];
  }
  const pin: number | null = foldPinPx(node, dimension);
  if (pin != null && form === "any") {
    // A pinned split gives way down to its own needs, as a pinned pane does: its steps up to the pin. One pinned
    // shorter than its least step is drawn at that step (placement holds a fixed length no shorter than its need).
    const within: ReadonlyArray<FoldStep> = subtreeFoldSteps(node, dimension, boundary, rails, rules, memo, "open-side", crossPx, crossCountedPx);
    const fitting: Array<FoldStep> = within.filter((step: FoldStep): boolean => step.lengthPx <= pin);
    return fitting.length > 0 ? fitting : within.slice(0, 1);
  }
  if (splitAxisDimension(node.axis) !== dimension) {
    return acrossSplitSteps(node, dimension, boundary, rails, rules, memo, crossCountedPx);
  }
  const [firstEdge, secondEdge] = sideEdges(node);
  const out: Array<FoldStep> = [];
  if (form !== "folded") {
    // Each side spans the split across, so it is counted at the split's length across, or at its pin where shorter.
    // With no length across given, none is: every split across stays counted kept.
    const acrossOf = (side: TilingLayoutNode): number => {
      const acrossPin: number | null = Number.isFinite(crossCountedPx) ? foldPinPx(side, dimension === "width" ? "height" : "width") : null;
      return acrossPin == null ? crossCountedPx : Math.min(acrossPin, crossCountedPx);
    };
    const a: ReadonlyArray<FoldStep> = subtreeFoldSteps(node.first, dimension, node, railOn(rails, firstEdge), rules, memo, "any", crossPx, acrossOf(node.first));
    const b: ReadonlyArray<FoldStep> = subtreeFoldSteps(node.second, dimension, node, railOn(rails, secondEdge), rules, memo, "any", crossPx, acrossOf(node.second));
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
    return subtreeFoldSteps(node[side], dimension, node, openRails, rules, memo, "open-side", crossPx, crossCountedPx).map(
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

const SUBTREE_FACTS: WeakMap<TilingLayoutNode, Map<string, boolean>> = new WeakMap();

/** `fact` of `node`, computed once per node object (layouts are replaced, never changed in place). */
function subtreeFact(node: TilingLayoutNode, key: string, fact: () => boolean): boolean {
  let byKey: Map<string, boolean> | undefined = SUBTREE_FACTS.get(node);
  if (byKey == null) {
    byKey = new Map();
    SUBTREE_FACTS.set(node, byKey);
  }
  const known: boolean | undefined = byKey.get(key);
  if (known != null) return known;
  const value: boolean = fact();
  byKey.set(key, value);
  return value;
}

/** Whether `node`'s subtree, `node` included, holds a split (not a master split) across `dimension`. */
function holdsSplitAcross(node: TilingLayoutNode, dimension: TilingDimension): boolean {
  if (node.kind !== "split" || node.layoutMode === "master") return false;
  return subtreeFact(node, `across|${dimension}`, (): boolean =>
    splitAxisDimension(node.axis) !== dimension || holdsSplitAcross(node.first, dimension) || holdsSplitAcross(node.second, dimension),
  );
}

/** Whether a node strictly inside `node` is pinned along `dimension`. */
function pinnedInside(node: TilingLayoutNode, dimension: TilingDimension): boolean {
  if (node.kind !== "split") return false;
  const pinnedIn = (child: TilingLayoutNode): boolean => foldPinPx(child, dimension) != null || pinnedInside(child, dimension);
  return subtreeFact(node, `pin|${dimension}`, (): boolean => pinnedIn(node.first) || pinnedIn(node.second));
}

/** Each pair of `a` and `b` side by side across: the larger length, the panes added. */
const besideSteps = (a: ReadonlyArray<FoldStep>, b: ReadonlyArray<FoldStep>): Array<FoldStep> =>
  frontier(a.flatMap((x: FoldStep): Array<FoldStep> => b.map((y: FoldStep): FoldStep => ({ lengthPx: Math.max(x.lengthPx, y.lengthPx), panes: x.panes + y.panes }))));

/**
 * The steps along `dimension` of `node`, a split across it, in the form its own judge gives it at `lengthPx` (its
 * length along its own axis). See {@link subtreeFoldSteps}. Its own steps are counted with no length across them, so a
 * split back along `dimension` inside is counted kept: depth one.
 */
function acrossSplitSteps(
  node: TilingSplitNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  rails: ReadonlySet<FoldRailEdge>,
  rules: FoldStepRules,
  memo: FoldStepMemo,
  lengthPx: number,
): ReadonlyArray<FoldStep> {
  if (!Number.isFinite(lengthPx)) {
    return besideSteps(
      subtreeFoldSteps(node.first, dimension, boundary, NO_RAILS, rules, memo),
      subtreeFoldSteps(node.second, dimension, boundary, NO_RAILS, rules, memo),
    );
  }
  const own: TilingDimension = splitAxisDimension(node.axis);
  const [firstEdge, secondEdge] = sideEdges(node);
  const ownRails: ReadonlySet<FoldRailEdge> = new Set<FoldRailEdge>([...railOn(rails, firstEdge), ...railOn(rails, secondEdge)]);
  // The judge's own inputs, as the plan gives them: each side's steps with the rail on the edge it touches, its folded
  // steps with its rails, its gutter and its middle.
  const firstOwn: ReadonlyArray<FoldStep> = subtreeFoldSteps(node.first, own, node, railOn(rails, firstEdge), rules, memo);
  const secondOwn: ReadonlyArray<FoldStep> = subtreeFoldSteps(node.second, own, node, railOn(rails, secondEdge), rules, memo);
  const gutterPx: number = rules.gutterPx(node);
  // Counted at its all-open need or longer, it keeps every pane and each side gets at least its own all-open need, and
  // so on down: the same steps as with no length across, unless a pin along its axis inside cuts a side shorter.
  const allOpenPx: number = (firstOwn[firstOwn.length - 1]?.lengthPx ?? 0) + gutterPx + (secondOwn[secondOwn.length - 1]?.lengthPx ?? 0);
  if (lengthPx + FIT_EPSILON_PX >= allOpenPx && !pinnedInside(node, own)) {
    return acrossSplitSteps(node, dimension, boundary, rails, rules, memo, Number.POSITIVE_INFINITY);
  }
  const judged: "fold" | FoldKeptSteps = countRule(
    firstOwn,
    secondOwn,
    subtreeFoldSteps(node, own, null, ownRails, rules, memo, "folded"),
    lengthPx,
    gutterPx,
    lengthPx / 2 - gutterPx / 2,
  );
  // A side spans the split along `dimension` but not its rails there (they run the split's whole length across);
  // it touches the rail on its own edge, unless pinned along `dimension`, where it may fall short of it.
  const sideRails = (side: TilingLayoutNode, edges: ReadonlySet<FoldRailEdge>): ReadonlySet<FoldRailEdge> =>
    foldPinPx(side, dimension) == null ? edges : NO_RAILS;
  if (judged !== "fold") {
    const roomPx: number = Math.max(0, lengthPx - gutterPx);
    const firstPx: number = Math.max(0, roomPx - leastKeepingPx(secondOwn, judged.secondPx));
    const secondPx: number = Math.max(0, roomPx - leastKeepingPx(firstOwn, firstPx));
    return besideSteps(
      subtreeFoldSteps(node.first, dimension, boundary, sideRails(node.first, railOn(rails, firstEdge)), rules, memo, "any", NO_BOUND_PX, firstPx),
      subtreeFoldSteps(node.second, dimension, boundary, sideRails(node.second, railOn(rails, secondEdge)), rules, memo, "any", NO_BOUND_PX, secondPx),
    );
  }
  const shown = (side: "first" | "second"): ReadonlyArray<FoldStep> => {
    const openEdge: FoldRailEdge = side === "first" ? firstEdge : secondEdge;
    const spineEdge: FoldRailEdge = side === "first" ? secondEdge : firstEdge;
    const openPx: number = Math.max(0, lengthPx - (rails.has(spineEdge) ? 0 : rules.spineCostPx(node)));
    const openRails: ReadonlySet<FoldRailEdge> = new Set<FoldRailEdge>([...railOn(rails, openEdge), spineEdge]);
    return subtreeFoldSteps(node[side], dimension, boundary, sideRails(node[side], openRails), rules, memo, "open-side", NO_BOUND_PX, openPx);
  };
  const first: ReadonlyArray<FoldStep> = shown("first");
  const second: ReadonlyArray<FoldStep> = shown("second");
  const most: number = Math.min(first[first.length - 1]?.panes ?? 0, second[second.length - 1]?.panes ?? 0);
  const out: Array<FoldStep> = [];
  for (let panes = 0; panes <= most; panes += 1) {
    out.push({ lengthPx: Math.max(leastLengthFor(first, panes), leastLengthFor(second, panes)), panes });
  }
  return frontier(out);
}
