import { layoutSplitTree, type FixedLength, type MinLength, type Split, type SplitLayout, type SplitSide } from "@n-uf/placement/tiling";
import { pushFocusHistory, type FocusHistory } from "./focus-history";
import {
  collectMasterSlots,
  resolveLayoutGeometry,
  splitSidesOf,
  storedRatio,
  type TilingLayoutGeometry,
  type TilingRect,
  type TilingSplitGeometry,
} from "./leaf-geometry";
import { crossAxisDimension, pinPx, splitAxisDimension } from "./pane-sizing";
import {
  foldStepMemoFor,
  foldStepRules,
  splitGutterPx,
  subtreeFoldSteps,
  type FoldRailEdge,
  type FoldStep,
  type FoldStepMemo,
  type FoldStepRules,
} from "./split-fit";
import {
  TILING_DEFAULT_FOLD_SPINE_PX,
  type TilingDimension,
  type TilingFocusDirection,
  type TilingFoldConfig,
  type TilingGroupNode,
  type TilingLayoutConfig,
  type TilingLayoutNode,
  type TilingLeafNode,
  type TilingSplitAxis,
  type TilingSplitNode,
} from "./types";

/**
 * The fold plan: the layout keeps open the most panes it can guarantee, whichever pane is focused.
 *
 * The layout is laid out from the root with the renderer's own geometry (`resolveLayoutGeometry`). At each split,
 * top-down, the plan weighs the ways to draw it: kept, with each side laid out as its steps allow (the need with
 * folding in it, {@link subtreeFoldSteps}), or folded. It takes the way that keeps the most panes open on their fold
 * floors whichever side of every fold is shown, and on a tie it stays open. Each side is then decided the same way in
 * the length counted for it. Once all is decided, the plan draws: a kept split from its stored ratio on the needs of
 * the forms its sides chose (each at most the step kept for it), as placement decides a split, so the boundary stays
 * where the user set it and moves only as far as a side's need asks. Folded, the side holding focus stays open in the
 * split's box less a spine and a gap, and the other side becomes a spine on the edge where it sits (left or right of a
 * side-by-side split, top or bottom of a stacked one). Counted as drawn, drawn as counted.
 *
 * What folds depends on the layout, the container and the config only; focus chooses which side of a fold shows, and
 * no stored ratio decides anything (a split is judged at the length its parent counted for it, not at the box a
 * divider gave it). So a flip (a tap on a spine, a swipe) changes the plan only inside the split it turns, and a
 * divider never folds or unfolds anything. Pure and derived: the plan never changes the layout, and a stored layout is
 * the same on every screen. The container must be sized by the host, not by the layout's content.
 */

/** Which child of a split. */
export type TilingFoldSide = "first" | "second";

/** The edge of a folded split its spine sits on: where the folded side really is. */
export type TilingFoldEdge = "left" | "right" | "top" | "bottom";

/** One folded split of a {@link TilingFoldPlan}. */
export interface TilingFold {
  /** The folded split's id */
  splitId: string;
  /** The folded split's axis: `"horizontal"` folds sideways (spine left or right), `"vertical"` up or down */
  axis: TilingSplitAxis;
  /** The side that stays open */
  openSide: TilingFoldSide;
  /** The edge the spine sits on */
  spineEdge: TilingFoldEdge;
  /** The split's box */
  rect: TilingRect;
  /**
   * The spine's box: its part of the rail ({@link TilingFold.railRect}), which is the whole rail when the rail holds
   * this fold alone, else its share along the rail's length (weighted by its `leafIds`). The React renderer draws
   * it as one segment per pane in `leafIds`.
   */
  spineRect: TilingRect;
  /**
   * The open side's box: the split's box less the rail and the split's gap; a fold whose spine joined an enclosing
   * fold's rail gives up nothing, so its open side is the split's whole box
   */
  openRect: TilingRect;
  /**
   * The fold heading the rail this spine is drawn in: its own split id, or that of the enclosing fold on the same
   * edge whose rail it joined. Nested folds on one edge share one rail: a fold whose box starts where an enclosing
   * fold's open side starts on that edge, and spans the same length along it, adds a segment to that fold's rail
   * instead of a spine and gap of its own.
   */
  railSplitId: string;
  /** The whole rail's box, on {@link TilingFold.spineEdge}, `spineSizePx` thick across the split's axis */
  railRect: TilingRect;
  /** The leaves the spine stands for, one per pane (a group: its active member), in reading order */
  leafIds: ReadonlyArray<string>;
  /**
   * The leaf to focus to open the spine: of {@link TilingFold.leafIds}, the one focused most recently (by
   * `recentLeafIds`), else the first; `null` when the folded side shows no leaf
   */
  targetLeafId: string | null;
  /** The split id of the nearest enclosing fold, `null` for an outermost fold */
  parentSplitId: string | null;
}

/**
 * A layout's geometry with folds: {@link TilingLayoutGeometry} for what is open, plus the folds. Where nothing
 * folds and every kept split is drawn at the ratio the layout draws it at, `leaves` and `splits` are exactly
 * `resolveLayoutGeometry`'s.
 */
export interface TilingFoldPlan extends TilingLayoutGeometry {
  /** Each open (shown) leaf's rect, keyed by leaf id, in reading order; a leaf inside a spine has none */
  leaves: ReadonlyMap<string, TilingRect>;
  /**
   * Each laid-out split that did not fold, outside every spine, with the ratio it is drawn at: where its stored ratio
   * left a side short of its need, the ratio its boundary moved to. Derived: never stored.
   */
  splits: ReadonlyMap<string, TilingSplitGeometry>;
  /** The folded splits, outermost first, in reading order */
  folds: ReadonlyArray<TilingFold>;
  /** Each open leaf's enclosing folds, by split id, outermost first (empty: no fold encloses it) */
  leafFolds: ReadonlyMap<string, ReadonlyArray<string>>;
  /** Every leaf inside a spine, group members included */
  foldedLeafIds: ReadonlySet<string>;
}

/** The leaf a slot shows: a leaf itself, a group its active member (null when it has none). */
function shownLeafId(slot: TilingLeafNode | TilingGroupNode): string | null {
  if (slot.kind === "leaf") {
    return slot.id;
  }
  return slot.members.some((member: TilingLeafNode): boolean => member.id === slot.activeMemberId) ? slot.activeMemberId : null;
}

/** Every leaf under `node`, group members included, in reading order. */
function allLeafIds(node: TilingLayoutNode, out: Array<string> = []): Array<string> {
  if (node.kind === "leaf") {
    out.push(node.id);
  } else if (node.kind === "group") {
    for (const member of node.members) out.push(member.id);
  } else {
    allLeafIds(node.first, out);
    allLeafIds(node.second, out);
  }
  return out;
}

/** The leaf each pane under `node` shows, in reading order. */
function shownLeafIds(node: TilingLayoutNode, out: Array<string> = []): Array<string> {
  if (node.kind === "split") {
    shownLeafIds(node.first, out);
    shownLeafIds(node.second, out);
  } else {
    const shown: string | null = shownLeafId(node);
    if (shown != null) out.push(shown);
  }
  return out;
}

const positivePx = (px: number | undefined): number | undefined =>
  px != null && Number.isFinite(px) && px > 0 ? px : undefined;

/** Px this close count as fitting. */
const FLOOR_EPSILON_PX: number = 1e-6;

/**
 * What a split is judged on: the length counted for it, the rail edges its box sits against, and the fold rules with
 * their memo. Never the focus and never a stored ratio: what folds depends on the layout and the container only.
 */
export interface FoldJudgeInput {
  readonly split: TilingSplitNode;
  /**
   * The split at the lengths its parent counted for it, never at the box a stored ratio drew: a kept parent counts
   * each side at the need of the step it keeps (across, a side pinned shorter at its pin, as drawn); a fold's open side
   * at the counted length less the spine and gap. Its `x` and `y` are the box's.
   */
  readonly rect: TilingRect;
  /**
   * The most the split's box can measure across its axis, whatever the stored ratios: the container cut by the needs
   * of what sits beside it. A node inside pinned across at least this long spans the box as drawn, so its spines join
   * a rail on that length; one pinned shorter is counted as not joining (it may still join where the box is shorter).
   */
  readonly crossMaxPx: number;
  readonly rails: ReadonlySet<FoldRailEdge>;
  readonly config: TilingLayoutConfig;
  readonly fold: TilingFoldConfig;
  readonly rules: FoldStepRules;
  readonly memo: FoldStepMemo;
}

/** The pair of steps a kept split keeps: each side's need along the split, in the form it is drawn in. @internal */
export interface FoldKeptPair {
  readonly firstPx: number;
  readonly secondPx: number;
}

/**
 * What a split does: `"fold"`, or kept with the pair of steps it keeps.
 * @internal The plan takes {@link judgeSplitByCount}; the parameter exists for the property suite's other rules.
 */
export type FoldJudge = (input: FoldJudgeInput) => "fold" | FoldKeptPair;

/**
 * The fold plan's rule: of the ways to draw the split, kept or folded, take the one that keeps the most panes open
 * on their fold floors whichever pane is focused; on a tie, stay open.
 * - Kept: each pair of its sides' steps ({@link subtreeFoldSteps}) that fits its counted length less its gutter; the
 *   pair with the most panes, and of those the one whose range holds the split's middle nearest (a fixed point, so no
 *   stored ratio chooses the pair).
 * - Folded: its own folded steps that fit its counted length.
 * - It folds only when folding keeps strictly more panes than the best kept pair, or no pair fits.
 */
export function judgeSplitByCount(input: FoldJudgeInput): "fold" | FoldKeptPair {
  const { split, rect, rails, config, rules, memo } = input;
  const extentPx: number = Math.max(0, split.axis === "horizontal" ? rect.width : rect.height);
  const gutterPx: number = splitGutterPx(split, config);
  const dimension: TilingDimension = splitAxisDimension(split.axis);
  const [firstEdge, secondEdge]: [FoldRailEdge, FoldRailEdge] = split.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"];
  const onEdge = (edge: FoldRailEdge): ReadonlySet<FoldRailEdge> => (rails.has(edge) ? new Set<FoldRailEdge>([edge]) : NO_RAIL_EDGES);
  // Rails as drawn: a node inside pinned across reaches a rail where its pin spans the box across, whatever the ratios.
  const crossPx: number = Math.max(0, input.crossMaxPx);
  const firstSteps: ReadonlyArray<FoldStep> = subtreeFoldSteps(split.first, dimension, split, onEdge(firstEdge), rules, memo, "any", crossPx);
  const secondSteps: ReadonlyArray<FoldStep> = subtreeFoldSteps(split.second, dimension, split, onEdge(secondEdge), rules, memo, "any", crossPx);
  const roomPx: number = Math.max(0, extentPx - gutterPx) + FLOOR_EPSILON_PX;
  const middlePx: number = extentPx / 2 - gutterPx / 2;
  let best: { panes: number; movePx: number; firstPx: number; secondPx: number } | null = null;
  for (const a of firstSteps) {
    for (const b of secondSteps) {
      if (a.lengthPx + b.lengthPx > roomPx && a.lengthPx + b.lengthPx > 0) continue;
      const highPx: number = extentPx - gutterPx - b.lengthPx;
      const movePx: number = middlePx < a.lengthPx ? a.lengthPx - middlePx : middlePx > highPx ? middlePx - highPx : 0;
      const panes: number = a.panes + b.panes;
      if (best == null || panes > best.panes || (panes === best.panes && movePx < best.movePx - FLOOR_EPSILON_PX)) {
        best = { panes, movePx, firstPx: a.lengthPx, secondPx: b.lengthPx };
      }
    }
  }
  if (best == null) return "fold";
  let foldedPanes: number = -1;
  for (const step of subtreeFoldSteps(split, dimension, null, rails, rules, memo, "folded", crossPx)) {
    if (step.lengthPx <= extentPx + FLOOR_EPSILON_PX) foldedPanes = Math.max(foldedPanes, step.panes);
  }
  if (foldedPanes > best.panes) return "fold";
  return { firstPx: best.firstPx, secondPx: best.secondPx };
}

/**
 * A kept split's two sides as the plan drew it: each side's need (of the forms chosen inside it, as placement measured
 * it), its net and its fixed length. A host that decides the split again, at its drawn extent or a candidate ratio (the
 * renderer, a divider), calls placement's `decideSplit` with these sides and `storedRatio` of its ratio: the decision
 * the plan made. @internal
 */
export interface TilingKeptSplit {
  readonly a: SplitSide;
  readonly b: SplitSide;
}

/** A width and a height. */
interface Lengths {
  readonly width: number;
  readonly height: number;
}

/**
 * What a node's box is known to measure whatever the stored ratios: the length counted for it (what its parent's
 * decision guarantees it) and the most it can measure (the container cut by the needs of what sits beside it).
 */
interface Room {
  readonly counted: Lengths;
  readonly most: Lengths;
}

/** Each plan's kept splits, by split id; a plan with folding off has none (no plan applies). */
const KEPT_SPLITS: WeakMap<TilingFoldPlan, ReadonlyMap<string, TilingKeptSplit>> = new WeakMap<TilingFoldPlan, ReadonlyMap<string, TilingKeptSplit>>();

/** Each plan's folded splits' room, by split id: what a preview judges the turned split in. */
const FOLD_ROOM: WeakMap<TilingFoldPlan, ReadonlyMap<string, Room>> = new WeakMap<TilingFoldPlan, ReadonlyMap<string, Room>>();

/**
 * The kept splits of `plan`, by split id: one for every split it draws with a divider (outside every spine, master
 * splits aside), or `null` where no plan applies (folding off, or a layout that repeats a split id). @internal
 */
export function foldKeptSplitsOf(plan: TilingFoldPlan): ReadonlyMap<string, TilingKeptSplit> | null {
  return KEPT_SPLITS.get(plan) ?? null;
}

/**
 * The length each folded split of `plan` was judged at, by split id: its box cut to what the split around it counted
 * for it. `null` where no plan applies. @internal For the property suite.
 */
export function foldCountedLengthsOf(plan: TilingFoldPlan): ReadonlyMap<string, { readonly width: number; readonly height: number }> | null {
  const rooms: ReadonlyMap<string, Room> | undefined = FOLD_ROOM.get(plan);
  return rooms == null ? null : new Map([...rooms].map(([splitId, room]: [string, Room]): [string, Lengths] => [splitId, room.counted]));
}

/**
 * A kept split laid out in `rect` from its stored ratio, on the needs of `pair`, each side's net and fixed length
 * as the layout reads them ({@link splitSidesOf}), and each child's pin across: placement's own arithmetic for one
 * split, as the renderer draws it. Its geometry, its sides' boxes, and its sides with the needs placement measured.
 */
function layOutKept(
  node: TilingSplitNode,
  rect: TilingRect,
  pair: FoldKeptPair,
  config: TilingLayoutConfig,
): { geometry: TilingSplitGeometry; first: TilingRect; second: TilingRect; kept: TilingKeptSplit } {
  const sides: { a: SplitSide; b: SplitSide } = splitSidesOf(node, config);
  const tree: Split<0 | 1> = {
    id: "s",
    a: { pane: 0 },
    b: { pane: 1 },
    axis: node.axis === "horizontal" ? "x" : "y",
    ratio: storedRatio(node.ratio),
    ...(node.gapPx != null ? { gap: node.gapPx } : {}),
  };
  const across: TilingDimension = crossAxisDimension(node.axis);
  const isSecond = (child: Split<0 | 1>): boolean => "pane" in child && child.pane === 1;
  const laid: SplitLayout<0 | 1> = layoutSplitTree(tree, { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, {
    gap: config.gapPx,
    handle: config.handleSizePx,
    floor: (child: Split<0 | 1>): MinLength => (isSecond(child) ? { min: pair.secondPx, net: sides.b.net } : { min: pair.firstPx, net: sides.a.net }),
    fixed: (child: Split<0 | 1>): FixedLength | undefined => (isSecond(child) ? sides.b.fixed : sides.a.fixed),
    fixedAcross: (child: Split<0 | 1>): number | undefined => pinPx(isSecond(child) ? node.second : node.first, across) ?? undefined,
  });
  const geometry = laid.splits.get("s");
  const toRect = (r: TilingRect | undefined): TilingRect => (r == null ? { x: rect.x, y: rect.y, width: 0, height: 0 } : { x: r.x, y: r.y, width: r.width, height: r.height });
  const needs: readonly [number, number] = geometry?.needs ?? [pair.firstPx, pair.secondPx];
  return {
    geometry: { rect: { ...rect }, ratio: geometry?.ratio ?? storedRatio(node.ratio) },
    first: toRect(laid.panes.get(0)),
    second: toRect(laid.panes.get(1)),
    kept: { a: { ...sides.a, need: needs[0] }, b: { ...sides.b, need: needs[1] } },
  };
}

/** Whether every split id in `node` is unique (the geometry keys splits by id). */
function hasUniqueSplitIds(node: TilingLayoutNode, seen: Set<string> = new Set<string>()): boolean {
  if (node.kind !== "split") return true;
  if (seen.has(node.id)) return false;
  seen.add(node.id);
  return hasUniqueSplitIds(node.first, seen) && hasUniqueSplitIds(node.second, seen);
}

/** The side of `split` holding the first of `preferred` it holds, else `"first"`. */
function openSideOf(split: TilingSplitNode, preferred: ReadonlyArray<string>): TilingFoldSide {
  const first: Set<string> = new Set<string>(allLeafIds(split.first));
  const second: Set<string> = new Set<string>(allLeafIds(split.second));
  for (const leafId of preferred) {
    if (first.has(leafId)) return "first";
    if (second.has(leafId)) return "second";
  }
  return "first";
}

/** The spine's and the open side's boxes in a folded split's `rect`. */
function foldBoxes(rect: TilingRect, axis: TilingSplitAxis, spineEdge: TilingFoldEdge, spinePx: number, gapPx: number): { spineRect: TilingRect; openRect: TilingRect } {
  if (axis === "horizontal") {
    const spineWidth: number = Math.max(0, Math.min(spinePx, rect.width));
    const openWidth: number = Math.max(0, rect.width - spinePx - gapPx);
    return spineEdge === "left"
      ? {
          spineRect: { x: rect.x, y: rect.y, width: spineWidth, height: rect.height },
          openRect: { x: rect.x + rect.width - openWidth, y: rect.y, width: openWidth, height: rect.height },
        }
      : {
          spineRect: { x: rect.x + rect.width - spineWidth, y: rect.y, width: spineWidth, height: rect.height },
          openRect: { x: rect.x, y: rect.y, width: openWidth, height: rect.height },
        };
  }
  const spineHeight: number = Math.max(0, Math.min(spinePx, rect.height));
  const openHeight: number = Math.max(0, rect.height - spinePx - gapPx);
  return spineEdge === "top"
    ? {
        spineRect: { x: rect.x, y: rect.y, width: rect.width, height: spineHeight },
        openRect: { x: rect.x, y: rect.y + rect.height - openHeight, width: rect.width, height: openHeight },
      }
    : {
        spineRect: { x: rect.x, y: rect.y + rect.height - spineHeight, width: rect.width, height: spineHeight },
        openRect: { x: rect.x, y: rect.y, width: rect.width, height: openHeight },
      };
}

const NO_FOLDS: ReadonlyArray<string> = [];

const NO_RAIL_EDGES: ReadonlySet<FoldRailEdge> = new Set<FoldRailEdge>();

const EDGES: ReadonlyArray<TilingFoldEdge> = ["left", "right", "top", "bottom"];

/** Px between two segments of one rail. */
export const TILING_FOLD_RAIL_SEGMENT_GAP_PX: number = 2;

/** A rail open on one edge: the fold heading it, its box, and where the open side next to it starts. */
interface OpenRail {
  splitId: string;
  rect: TilingRect;
  /** The open side's edge next to the rail: an x for a left or right rail, a y for a top or bottom one */
  boundaryPx: number;
}

type OpenRails = Readonly<Partial<Record<TilingFoldEdge, OpenRail>>>;

const NO_RAILS: OpenRails = {};

const nearPx = (a: number, b: number): boolean => Math.abs(a - b) <= 0.5;

/** Whether a fold in `rect` with its spine on `edge` sits right against `rail`, along its whole length. */
function joinsRail(rail: OpenRail, rect: TilingRect, edge: TilingFoldEdge): boolean {
  switch (edge) {
    case "left":
      return nearPx(rect.x, rail.boundaryPx) && nearPx(rect.y, rail.rect.y) && nearPx(rect.height, rail.rect.height);
    case "right":
      return nearPx(rect.x + rect.width, rail.boundaryPx) && nearPx(rect.y, rail.rect.y) && nearPx(rect.height, rail.rect.height);
    case "top":
      return nearPx(rect.y, rail.boundaryPx) && nearPx(rect.x, rail.rect.x) && nearPx(rect.width, rail.rect.width);
    case "bottom":
      return nearPx(rect.y + rect.height, rail.boundaryPx) && nearPx(rect.x, rail.rect.x) && nearPx(rect.width, rail.rect.width);
  }
}

/** Where the open side next to a rail on `edge` starts, given that side's box. */
function railBoundaryPx(openRect: TilingRect, edge: TilingFoldEdge): number {
  switch (edge) {
    case "left":
      return openRect.x;
    case "right":
      return openRect.x + openRect.width;
    case "top":
      return openRect.y;
    case "bottom":
      return openRect.y + openRect.height;
  }
}

/**
 * The rail's segments, one per fold on it (outermost first, from the rail's top or left end), each as long as its
 * share of the rail by the panes it stands for, with {@link TILING_FOLD_RAIL_SEGMENT_GAP_PX} between two.
 */
function railSegments(railRect: TilingRect, axis: TilingSplitAxis, weights: ReadonlyArray<number>): Array<TilingRect> {
  const along: boolean = axis === "horizontal"; // a side-by-side fold's rail runs top to bottom
  const lengthPx: number = along ? railRect.height : railRect.width;
  const gapPx: number = weights.length > 1 ? Math.min(TILING_FOLD_RAIL_SEGMENT_GAP_PX, lengthPx / (weights.length * 4)) : 0;
  const totalWeight: number = weights.reduce((sum: number, weight: number): number => sum + weight, 0);
  const freePx: number = Math.max(0, lengthPx - gapPx * (weights.length - 1));
  const segments: Array<TilingRect> = [];
  let offsetPx: number = 0;
  weights.forEach((weight: number, index: number): void => {
    const segmentPx: number = index === weights.length - 1 ? Math.max(0, lengthPx - offsetPx) : (freePx * weight) / totalWeight;
    segments.push(
      along
        ? { x: railRect.x, y: railRect.y + offsetPx, width: railRect.width, height: segmentPx }
        : { x: railRect.x + offsetPx, y: railRect.y, width: segmentPx, height: railRect.height },
    );
    offsetPx += segmentPx + gapPx;
  });
  return segments;
}

/** What a plan collects as it walks the tree. */
interface PlanParts {
  readonly leaves: Map<string, TilingRect>;
  readonly splits: Map<string, TilingSplitGeometry>;
  readonly folds: Array<TilingFold>;
  readonly leafFolds: Map<string, ReadonlyArray<string>>;
  readonly foldedLeafIds: Set<string>;
  /** Each kept split's sides, by split id */
  readonly kept: Map<string, TilingKeptSplit>;
  /** Each folded split's room, by split id */
  readonly rooms: Map<string, Room>;
  /** Whether a kept split is drawn at another ratio than the layout draws it at (folding off) */
  moved: boolean;
}

const emptyParts = (): PlanParts => ({
  leaves: new Map<string, TilingRect>(),
  splits: new Map<string, TilingSplitGeometry>(),
  folds: [],
  leafFolds: new Map<string, ReadonlyArray<string>>(),
  foldedLeafIds: new Set<string>(),
  kept: new Map<string, TilingKeptSplit>(),
  rooms: new Map<string, Room>(),
  moved: false,
});

/** Ratios this close are one. */
const RATIO_EPSILON: number = 1e-9;

/**
 * The plan's walk over `layout`: `visit` decides a node top-down in the room its parent left it, then draws it in its
 * box; `foldSplit` does both for a split as folded.
 */
interface FoldPlanner {
  visit(node: TilingLayoutNode, rect: TilingRect, room: Room, enclosing: ReadonlyArray<string>, rails: OpenRails): void;
  foldSplit(node: TilingSplitNode, rect: TilingRect, room: Room, enclosing: ReadonlyArray<string>, rails: OpenRails): void;
}

/** One side of a folded split laid out as the open one: its box, its room and rails, and what the spine takes. */
interface OpenLayout {
  readonly spineEdge: TilingFoldEdge;
  readonly openRect: TilingRect;
  readonly railRect: TilingRect;
  readonly railSplitId: string;
  readonly openRails: OpenRails;
  readonly openRoom: Room;
  /** What the spine and the split's gap take from the split's length: none where the spine joins a rail. */
  readonly takenPx: number;
}

/** A node as the plan decided it, before it is drawn: what folds, and the forms each kept split's sides chose. */
type Decided =
  | { readonly kind: "pane"; readonly node: TilingLayoutNode }
  | {
      readonly kind: "kept";
      readonly node: TilingSplitNode;
      /** The pair of steps the judge kept: what each side keeps at the least. */
      readonly pair: FoldKeptPair;
      readonly first: Decided;
      readonly second: Decided;
    }
  | {
      readonly kind: "fold";
      readonly node: TilingSplitNode;
      readonly room: Room;
      readonly openSide: TilingFoldSide;
      /** Each side decided as the open one: whichever shows, the split holds room for it. */
      readonly sides: Readonly<Record<TilingFoldSide, { readonly layout: OpenLayout; readonly decided: Decided }>>;
    };

type DecidedFold = Extract<Decided, { kind: "fold" }>;

/**
 * The least length among `steps` that keeps as many panes open as the most `pairPx` keeps: what a side needs to keep
 * its pair's panes. `pairPx` where no step fits in it (a judge that keeps a length off the step list).
 */
function leastKeepingPx(steps: ReadonlyArray<FoldStep>, pairPx: number): number {
  let panes: number = -1;
  for (const step of steps) if (step.lengthPx <= pairPx + FLOOR_EPSILON_PX) panes = Math.max(panes, step.panes);
  if (panes < 0) return pairPx;
  let least: number = pairPx;
  for (const step of steps) if (step.panes >= panes) least = Math.min(least, step.lengthPx);
  return least;
}

/**
 * `base` is the layout with folding off, for telling whether a kept split moved (`null`: not asked, as in a
 * preview, which always holds a fold).
 */
function createFoldPlanner(
  layout: TilingLayoutNode,
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
  preferred: ReadonlyArray<string>,
  judge: FoldJudge,
  parts: PlanParts,
  base: TilingLayoutGeometry | null,
): FoldPlanner {
  const spinePx: number = positivePx(fold.spineSizePx) ?? TILING_DEFAULT_FOLD_SPINE_PX;
  const rules: FoldStepRules = foldStepRules(config, fold);
  const memo: FoldStepMemo = foldStepMemoFor(layout, config);

  const visitSlot = (slot: TilingLeafNode | TilingGroupNode, rect: TilingRect | undefined, enclosing: ReadonlyArray<string>): void => {
    const leafId: string | null = shownLeafId(slot);
    if (leafId != null && rect != null) {
      parts.leaves.set(leafId, { ...rect });
      parts.leafFolds.set(leafId, enclosing);
    }
  };

  /** `side` of folded `node` laid out as the open one in `rect`, with the other side's spine on its edge. */
  const openLayout = (node: TilingSplitNode, side: TilingFoldSide, rect: TilingRect, room: Room, rails: OpenRails): OpenLayout => {
    const foldedSide: TilingFoldSide = side === "first" ? "second" : "first";
    const spineEdge: TilingFoldEdge =
      node.axis === "horizontal" ? (foldedSide === "first" ? "left" : "right") : foldedSide === "first" ? "top" : "bottom";
    const gapPx: number = Math.max(0, node.gapPx ?? config.gapPx);
    // A fold right against an enclosing fold's rail on the same edge joins that rail: no spine or gap of its own.
    const rail: OpenRail | undefined = rails[spineEdge];
    const joined: boolean = rail != null && joinsRail(rail, rect, spineEdge);
    const own = joined ? null : foldBoxes(rect, node.axis, spineEdge, spinePx, gapPx);
    const openRect: TilingRect = own == null ? { ...rect } : own.openRect;
    const railRect: TilingRect = own == null ? { ...(rail as OpenRail).rect } : own.spineRect;
    const railSplitId: string = own == null ? (rail as OpenRail).splitId : node.id;
    const openRails: OpenRails =
      own == null ? rails : { ...rails, [spineEdge]: { splitId: node.id, rect: railRect, boundaryPx: railBoundaryPx(openRect, spineEdge) } };
    // The open side's room is the split's less what the spine and gap take: a length, not read from the box.
    const along: keyof Lengths = node.axis === "horizontal" ? "width" : "height";
    const takenPx: number = own == null ? 0 : spinePx + gapPx;
    const openRoom: Room = {
      counted: { ...room.counted, [along]: Math.max(0, room.counted[along] - takenPx) },
      most: { ...room.most, [along]: Math.max(0, room.most[along] - takenPx) },
    };
    return { spineEdge, openRect, railRect, railSplitId, openRails, openRoom, takenPx };
  };

  /** `node` decided as folded: each side decided as the open one. Focus chooses the side that shows, and only here. */
  const decideFold = (node: TilingSplitNode, rect: TilingRect, room: Room, rails: OpenRails): DecidedFold => {
    const sideOf = (side: TilingFoldSide): { layout: OpenLayout; decided: Decided } => {
      const layout: OpenLayout = openLayout(node, side, rect, room, rails);
      return { layout, decided: decide(node[side], layout.openRect, layout.openRoom, layout.openRails) };
    };
    return { kind: "fold", node, room, openSide: openSideOf(node, preferred), sides: { first: sideOf("first"), second: sideOf("second") } };
  };

  /**
   * What folds, top-down. A split is judged at the length its parent counted for it, never at its box, so no stored
   * ratio decides anything; the box `rect` is read for edge facts only (which rails it sits against along its whole
   * length), which no ratio moves.
   *
   * A kept split's sides are counted one after the other (across, a side pinned shorter at its pin, as drawn): the
   * first at what the second needs to keep its pair's panes leaves ({@link leastKeepingPx}), then the second at what
   * the first's chosen forms leave. So slack a side cannot use goes to the other, each side is decided once, the two
   * fit by construction, and neither keeps fewer panes than the pair the judge kept. Where both sides could use the
   * slack, the first takes it: the order is the tree's, never a ratio's or the focus's.
   */
  const decide = (node: TilingLayoutNode, rect: TilingRect, room: Room, rails: OpenRails): Decided => {
    if (node.kind !== "split" || node.layoutMode === "master") return { kind: "pane", node };
    const here: ReadonlySet<FoldRailEdge> = new Set<FoldRailEdge>(
      EDGES.filter((edge: TilingFoldEdge): boolean => {
        const rail: OpenRail | undefined = rails[edge];
        return rail != null && joinsRail(rail, rect, edge);
      }),
    );
    const judgedLengths: Lengths = { width: Math.max(0, room.counted.width), height: Math.max(0, room.counted.height) };
    const along: keyof Lengths = node.axis === "horizontal" ? "width" : "height";
    const across: keyof Lengths = along === "width" ? "height" : "width";
    const crossMaxPx: number = Math.max(rect[across], room.most[across]);
    const judged: "fold" | FoldKeptPair = judge({
      split: node,
      rect: { x: rect.x, y: rect.y, ...judgedLengths },
      crossMaxPx,
      rails: here,
      config,
      fold,
      rules,
      memo,
    });
    if (judged === "fold") return decideFold(node, rect, { counted: judgedLengths, most: room.most }, rails);
    const laid = layOutKept(node, rect, judged, config);
    const gutterPx: number = splitGutterPx(node, config);
    const sideRoom = (child: TilingLayoutNode, needPx: number, otherNeedPx: number): Room => {
      const pinAcross: number | null = pinPx(child, across);
      return {
        counted: { ...judgedLengths, [along]: needPx, [across]: pinAcross == null ? judgedLengths[across] : Math.min(pinAcross, judgedLengths[across]) },
        most: { ...room.most, [along]: Math.max(0, room.most[along] - gutterPx - otherNeedPx) },
      };
    };
    const dimension: TilingDimension = splitAxisDimension(node.axis);
    const roomPx: number = Math.max(0, judgedLengths[along] - gutterPx);
    const secondEdge: FoldRailEdge = node.axis === "horizontal" ? "right" : "bottom";
    const secondRails: ReadonlySet<FoldRailEdge> = here.has(secondEdge) ? new Set<FoldRailEdge>([secondEdge]) : NO_RAIL_EDGES;
    const secondSteps: ReadonlyArray<FoldStep> = subtreeFoldSteps(node.second, dimension, node, secondRails, rules, memo, "any", Math.max(0, crossMaxPx));
    const secondLeastPx: number = leastKeepingPx(secondSteps, judged.secondPx);
    const first: Decided = decide(node.first, laid.first, sideRoom(node.first, Math.max(0, roomPx - secondLeastPx), secondLeastPx), rails);
    const firstNeedPx: number = chosenNeedPx(first, dimension, node);
    // The second side's box with the first at its chosen need: no divider draws it longer than what the first leaves.
    const secondRect: TilingRect = layOutKept(node, rect, { firstPx: firstNeedPx, secondPx: secondLeastPx }, config).second;
    const second: Decided = decide(node.second, secondRect, sideRoom(node.second, Math.max(0, roomPx - firstNeedPx), firstNeedPx), rails);
    return { kind: "kept", node, pair: judged, first, second };
  };

  const chosenNeeds: WeakMap<Decided, Map<string, number>> = new WeakMap<Decided, Map<string, number>>();

  /**
   * The need along `dimension` of the forms `decided` chose, measured by `boundary` (the nearest split along it): a
   * pane its floor; a kept split its sides' chosen needs plus its gutter along, the larger of them across; a fold the
   * larger over its two sides each as the open one, plus what its spine takes along, so focus moves nothing outside it.
   */
  const chosenNeedPx = (decided: Decided, dimension: TilingDimension, boundary: TilingSplitNode | null): number => {
    if (decided.kind === "pane") return rules.paneFloorPx(decided.node, dimension, boundary);
    const key: string = `${dimension}|${boundary?.id ?? ""}`;
    const known: number | undefined = chosenNeeds.get(decided)?.get(key);
    if (known != null) return known;
    const node: TilingSplitNode = decided.node;
    const alongIt: boolean = splitAxisDimension(node.axis) === dimension;
    let needPx: number = 0;
    if (decided.kind === "kept") {
      needPx = alongIt
        ? chosenNeedPx(decided.first, dimension, node) + splitGutterPx(node, config) + chosenNeedPx(decided.second, dimension, node)
        : Math.max(chosenNeedPx(decided.first, dimension, boundary), chosenNeedPx(decided.second, dimension, boundary));
    } else {
      for (const side of ["first", "second"] as const) {
        const { layout, decided: open } = decided.sides[side];
        needPx = Math.max(needPx, alongIt ? chosenNeedPx(open, dimension, node) + layout.takenPx : chosenNeedPx(open, dimension, boundary));
      }
    }
    const byKey: Map<string, number> = chosenNeeds.get(decided) ?? new Map<string, number>();
    byKey.set(key, needPx);
    chosenNeeds.set(decided, byKey);
    return needPx;
  };

  /** Draws `decided` in `rect`: a kept split from its stored ratio on the chosen needs of its sides. */
  const draw = (decided: Decided, rect: TilingRect, enclosing: ReadonlyArray<string>, rails: OpenRails): void => {
    if (decided.kind === "fold") {
      drawFold(decided, rect, enclosing, rails);
      return;
    }
    if (decided.kind === "pane") {
      const node: TilingLayoutNode = decided.node;
      if (node.kind !== "split") {
        visitSlot(node, rect, enclosing);
        return;
      }
      // A master split never folds: laid out as the layout lays it out, its slots flat.
      const geometry: TilingLayoutGeometry = resolveLayoutGeometry(node, rect, config);
      const own: TilingSplitGeometry | undefined = geometry.splits.get(node.id);
      if (own != null) parts.splits.set(node.id, own);
      for (const slot of collectMasterSlots(node)) {
        if (slot.kind !== "split") visitSlot(slot, shownLeafId(slot) == null ? undefined : geometry.leaves.get(shownLeafId(slot) as string), enclosing);
      }
      return;
    }
    const node: TilingSplitNode = decided.node;
    const dimension: TilingDimension = splitAxisDimension(node.axis);
    const pair: FoldKeptPair = { firstPx: chosenNeedPx(decided.first, dimension, node), secondPx: chosenNeedPx(decided.second, dimension, node) };
    const laid = layOutKept(node, rect, pair, config);
    parts.splits.set(node.id, laid.geometry);
    parts.kept.set(node.id, laid.kept);
    if (base != null && !parts.moved) {
      const off: TilingSplitGeometry | undefined = base.splits.get(node.id);
      if (off == null || !(Math.abs(off.ratio - laid.geometry.ratio) <= RATIO_EPSILON)) parts.moved = true;
    }
    draw(decided.first, laid.first, enclosing, rails);
    draw(decided.second, laid.second, enclosing, rails);
  };

  /** Draws a folded split: its open side in the box less the spine, the other side a spine on its edge. */
  const drawFold = (decided: DecidedFold, rect: TilingRect, enclosing: ReadonlyArray<string>, rails: OpenRails): void => {
    const node: TilingSplitNode = decided.node;
    parts.rooms.set(node.id, decided.room);
    const openSide: TilingFoldSide = decided.openSide;
    const layout: OpenLayout = openLayout(node, openSide, rect, decided.room, rails);
    const folded: TilingLayoutNode = node[openSide === "first" ? "second" : "first"];
    const spineLeafIds: Array<string> = shownLeafIds(folded);
    const target: string | undefined = preferred.find((leafId: string): boolean => spineLeafIds.includes(leafId));
    parts.folds.push({
      splitId: node.id,
      axis: node.axis,
      openSide,
      spineEdge: layout.spineEdge,
      rect: { ...rect },
      spineRect: { ...layout.railRect },
      openRect: layout.openRect,
      railSplitId: layout.railSplitId,
      railRect: layout.railRect,
      leafIds: spineLeafIds,
      targetLeafId: target ?? spineLeafIds[0] ?? null,
      parentSplitId: enclosing.length > 0 ? enclosing[enclosing.length - 1] : null,
    });
    for (const leafId of allLeafIds(folded)) parts.foldedLeafIds.add(leafId);
    draw(decided.sides[openSide].decided, layout.openRect, [...enclosing, node.id], layout.openRails);
  };

  const visit = (node: TilingLayoutNode, rect: TilingRect, room: Room, enclosing: ReadonlyArray<string>, rails: OpenRails): void => {
    draw(decide(node, rect, room, rails), rect, enclosing, rails);
  };

  const foldSplit = (node: TilingSplitNode, rect: TilingRect, room: Room, enclosing: ReadonlyArray<string>, rails: OpenRails): void => {
    drawFold(decideFold(node, rect, room, rails), rect, enclosing, rails);
  };

  return { visit, foldSplit };
}

/** A rail holding more than one fold: each fold's spine is its segment of the rail (folds copied, never changed). */
function withRailSegments(folds: ReadonlyArray<TilingFold>): Array<TilingFold> {
  const out: Array<TilingFold> = folds.map((fold: TilingFold): TilingFold => ({ ...fold, spineRect: { ...fold.railRect } }));
  const railMembers: Map<string, Array<TilingFold>> = new Map<string, Array<TilingFold>>();
  for (const fold of out) {
    const members: Array<TilingFold> | undefined = railMembers.get(fold.railSplitId);
    if (members == null) railMembers.set(fold.railSplitId, [fold]);
    else members.push(fold);
  }
  for (const members of railMembers.values()) {
    if (members.length < 2) continue;
    const segments: Array<TilingRect> = railSegments(
      members[0].railRect,
      members[0].axis,
      members.map((fold: TilingFold): number => Math.max(1, fold.leafIds.length)),
    );
    members.forEach((fold: TilingFold, index: number): void => {
      fold.spineRect = segments[index];
    });
  }
  return out;
}

/**
 * Where every pane of `layout` sits in `container` once the splits have folded that keep more panes open folded (see
 * {@link TilingFold}): pure, derived only, never written into the layout.
 *
 * - With `config.fold` off (undefined or `false`), `leaves` and `splits` are exactly
 *   `resolveLayoutGeometry(layout, container, config)`'s. With it on, so are they wherever every pane already gets
 *   its fold floor where it is drawn: a desktop layout whose panes are all above the floor is unchanged.
 * - The layout keeps open the most panes it can keep on their fold floors whichever pane is focused. A split folds
 *   only when that keeps more panes open than keeping it, counting what the splits inside it can fold; on a tie it
 *   stays open (see {@link judgeSplitByCount}). So a layout whose panes can all be given their floors folds nothing.
 * - A kept split is drawn from its stored ratio, as placement decides a split, on the needs the plan counted for its
 *   sides: where the stored ratio leaves a side short, its boundary moves just far enough (`splits` holds the ratio
 *   drawn). What folds never depends on a stored ratio: each split is judged at the length its parent counted for it.
 * - The open side is the one holding `focusedLeafId`, else the one holding the first of `recentLeafIds` it holds,
 *   else the first. It is laid out afresh in the split's box less the spine (`spineSizePx`) and the split's gap. This is
 *   the only thing focus decides.
 * - Nested folds on one edge share one rail: a fold whose box sits right against an enclosing fold's open side on
 *   that edge, along its whole length, adds a segment to that rail (see {@link TilingFold.railSplitId}) and its open
 *   side keeps the split's whole box.
 * - A `layoutMode: "master"` split never folds.
 * - Split ids must be unique, as the layout requires; a tree that repeats one is laid out unfolded.
 */
export function resolveFoldPlan(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  focusedLeafId: string | null,
  recentLeafIds: ReadonlyArray<string> = [],
): TilingFoldPlan {
  return resolveFoldPlanWith(judgeSplitByCount, layout, container, config, focusedLeafId, recentLeafIds);
}

/**
 * {@link resolveFoldPlan} with the rule that judges each split given.
 * @internal For the property suite, which runs its properties against other rules too.
 */
export function resolveFoldPlanWith(
  judge: FoldJudge,
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  focusedLeafId: string | null,
  recentLeafIds: ReadonlyArray<string> = [],
): TilingFoldPlan {
  const base: TilingLayoutGeometry = resolveLayoutGeometry(layout, container, config);
  const fold: false | TilingFoldConfig | undefined = config.fold;
  const parts: PlanParts = emptyParts();
  if (!fold || !hasUniqueSplitIds(layout)) {
    for (const leafId of base.leaves.keys()) parts.leafFolds.set(leafId, NO_FOLDS);
    return { leaves: base.leaves, splits: base.splits, folds: parts.folds, leafFolds: parts.leafFolds, foldedLeafIds: parts.foldedLeafIds };
  }
  const preferred: ReadonlyArray<string> = focusedLeafId == null ? recentLeafIds : [focusedLeafId, ...recentLeafIds];
  createFoldPlanner(layout, config, fold, preferred, judge, parts, base).visit(layout, container, wholeRoom(container), NO_FOLDS, NO_RAILS);
  const folds: Array<TilingFold> = withRailSegments(parts.folds);
  const drawn: TilingLayoutGeometry = folds.length === 0 && !parts.moved ? base : parts;
  return withSideTables({ leaves: drawn.leaves, splits: drawn.splits, folds, leafFolds: parts.leafFolds, foldedLeafIds: parts.foldedLeafIds }, parts);
}

/** `plan` with its kept splits and its folds' counted lengths recorded (a plan where folding is on). */
function withSideTables(plan: TilingFoldPlan, parts: PlanParts): TilingFoldPlan {
  KEPT_SPLITS.set(plan, parts.kept);
  FOLD_ROOM.set(plan, parts.rooms);
  return plan;
}

/** The room of a box nothing outside it constrains: counted and at most its own size. */
function wholeRoom(rect: TilingRect): Room {
  const size: Lengths = { width: rect.width, height: rect.height };
  return { counted: size, most: size };
}

/**
 * The plan once `fold` has turned: the plan focusing `fold.targetLeafId` (what a tap on its spine or a swipe does),
 * with the focus history the way that focus leaves it (`pushFocusHistory`). The renderer draws a fold's folded side
 * from it, so the pane coming in is already laid out as it will be open: its width, the folds inside it, a rail it no
 * longer joins. `null` when the fold has no pane to open.
 */
export function previewFoldFlip(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  fold: TilingFold,
  history: FocusHistory,
): TilingFoldPlan | null {
  const target: string | null = fold.targetLeafId;
  if (target == null) return null;
  const recent: ReadonlyArray<string> = [...pushFocusHistory(history, target).entries].reverse();
  return resolveFoldPlan(layout, container, config, target, recent);
}

/** The split with id `splitId` under `node`, or null. */
function findSplitNode(node: TilingLayoutNode, splitId: string): TilingSplitNode | null {
  if (node.kind !== "split") return null;
  if (node.id === splitId) return node;
  return findSplitNode(node.first, splitId) ?? findSplitNode(node.second, splitId);
}

/** Every split id under `node`, itself included. */
function allSplitIds(node: TilingLayoutNode, out: Set<string> = new Set<string>()): Set<string> {
  if (node.kind !== "split") return out;
  out.add(node.id);
  allSplitIds(node.first, out);
  allSplitIds(node.second, out);
  return out;
}

/** `parts` in the order a walk of the whole plan would produce them (reading order, outermost first). */
function inPlanOrder(layout: TilingLayoutNode, parts: PlanParts): PlanParts {
  const out: PlanParts = { ...emptyParts(), foldedLeafIds: parts.foldedLeafIds };
  const foldById: Map<string, TilingFold> = new Map<string, TilingFold>(parts.folds.map((fold: TilingFold): [string, TilingFold] => [fold.splitId, fold]));
  const slot = (node: TilingLeafNode | TilingGroupNode): void => {
    const leafId: string | null = shownLeafId(node);
    const rect: TilingRect | undefined = leafId == null ? undefined : parts.leaves.get(leafId);
    if (leafId == null || rect == null) return;
    out.leaves.set(leafId, rect);
    out.leafFolds.set(leafId, parts.leafFolds.get(leafId) ?? NO_FOLDS);
  };
  const walk = (node: TilingLayoutNode): void => {
    if (node.kind !== "split") {
      slot(node);
      return;
    }
    if (node.layoutMode === "master") {
      const geometry: TilingSplitGeometry | undefined = parts.splits.get(node.id);
      if (geometry != null) out.splits.set(node.id, geometry);
      for (const member of collectMasterSlots(node)) {
        if (member.kind !== "split") slot(member);
      }
      return;
    }
    const fold: TilingFold | undefined = foldById.get(node.id);
    if (fold != null) {
      out.folds.push(fold);
      walk(node[fold.openSide]);
      return;
    }
    const geometry: TilingSplitGeometry | undefined = parts.splits.get(node.id);
    if (geometry == null) return;
    out.splits.set(node.id, geometry);
    walk(node.first);
    walk(node.second);
  };
  walk(layout);
  return out;
}

/**
 * The plan once `fold` has turned, built from `plan` (the plan the tree is drawn with, of the same layout, container
 * and config): a flip changes the plan only inside the split it turns, so the preview is `plan` with that one split
 * planned again, its folded side opened and laid out in its box. Inside the turned split it equals
 * {@link previewFoldFlip}. Outside it, it is `plan` as drawn; that equals {@link previewFoldFlip} too where `plan`
 * focused the latest entry of `history` and the push doesn't drop an entry, and elsewhere keeps what is drawn (the side
 * a fold outside shows is chosen from the focus history, which the drawn plan may have read differently). Where `plan`
 * doesn't hold `fold`, the whole plan is computed.
 */
export function previewFoldFlipFrom(
  plan: TilingFoldPlan,
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  fold: TilingFold,
  history: FocusHistory,
): TilingFoldPlan | null {
  const target: string | null = fold.targetLeafId;
  if (target == null) return null;
  const foldConfig: false | TilingFoldConfig | undefined = config.fold;
  const node: TilingSplitNode | null = findSplitNode(layout, fold.splitId);
  const foldById: Map<string, TilingFold> = new Map<string, TilingFold>(plan.folds.map((each: TilingFold): [string, TilingFold] => [each.splitId, each]));
  if (!foldConfig || node == null || foldById.get(fold.splitId) == null || !hasUniqueSplitIds(layout)) {
    return previewFoldFlip(layout, container, config, fold, history);
  }
  const recent: ReadonlyArray<string> = [...pushFocusHistory(history, target).entries].reverse();
  const preferred: ReadonlyArray<string> = [target, ...recent];
  // Everything outside the turned split stays as it is.
  const insideSplits: Set<string> = allSplitIds(node);
  const insideLeaves: Set<string> = new Set<string>(allLeafIds(node));
  const parts: PlanParts = emptyParts();
  for (const [leafId, rect] of plan.leaves) if (!insideLeaves.has(leafId)) parts.leaves.set(leafId, rect);
  for (const [leafId, enclosing] of plan.leafFolds) if (!insideLeaves.has(leafId)) parts.leafFolds.set(leafId, enclosing);
  for (const leafId of plan.foldedLeafIds) if (!insideLeaves.has(leafId)) parts.foldedLeafIds.add(leafId);
  for (const [splitId, geometry] of plan.splits) if (!insideSplits.has(splitId)) parts.splits.set(splitId, geometry);
  for (const [splitId, kept] of KEPT_SPLITS.get(plan) ?? []) if (!insideSplits.has(splitId)) parts.kept.set(splitId, kept);
  for (const [splitId, room] of FOLD_ROOM.get(plan) ?? []) if (!insideSplits.has(splitId)) parts.rooms.set(splitId, room);
  for (const each of plan.folds) if (!insideSplits.has(each.splitId)) parts.folds.push(each);
  // The folds around it, outermost first, and the rails they leave open at its box.
  const enclosing: Array<string> = [];
  for (let id: string | null = fold.parentSplitId; id != null; id = foldById.get(id)?.parentSplitId ?? null) enclosing.unshift(id);
  let rails: OpenRails = NO_RAILS;
  for (const id of enclosing) {
    const around: TilingFold | undefined = foldById.get(id);
    if (around == null || around.railSplitId !== around.splitId) continue;
    rails = { ...rails, [around.spineEdge]: { splitId: around.splitId, rect: around.railRect, boundaryPx: railBoundaryPx(around.openRect, around.spineEdge) } };
  }
  // The turned split is judged at the length the plan counted for it, as the whole plan would.
  const room: Room = FOLD_ROOM.get(plan)?.get(fold.splitId) ?? wholeRoom(fold.rect);
  createFoldPlanner(layout, config, foldConfig, preferred, judgeSplitByCount, parts, null).foldSplit(node, fold.rect, room, enclosing, rails);
  const ordered: PlanParts = inPlanOrder(layout, parts);
  return withSideTables(
    {
      leaves: ordered.leaves,
      splits: ordered.splits,
      folds: withRailSegments(ordered.folds),
      leafFolds: ordered.leafFolds,
      foldedLeafIds: ordered.foldedLeafIds,
    },
    parts,
  );
}

/**
 * The fold to turn to reach what lies `direction` of `leafId` (an open leaf of `plan`): the nearest enclosing fold
 * on that axis whose spine is on that side (`"right"` → a side-by-side fold with its spine on the right). `null` when
 * there is none: past the last fold that way (where a swipe carries on into the next workspace), or `leafId` is not
 * open.
 */
export function findFoldToward(plan: TilingFoldPlan, leafId: string, direction: TilingFocusDirection): TilingFold | null {
  const enclosing: ReadonlyArray<string> | undefined = plan.leafFolds.get(leafId);
  if (enclosing == null) return null;
  const edge: TilingFoldEdge = direction === "up" ? "top" : direction === "down" ? "bottom" : direction;
  for (let index = enclosing.length - 1; index >= 0; index -= 1) {
    const fold: TilingFold | undefined = plan.folds.find((candidate: TilingFold): boolean => candidate.splitId === enclosing[index]);
    if (fold != null && fold.spineEdge === edge) return fold;
  }
  return null;
}
