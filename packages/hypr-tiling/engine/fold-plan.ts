import { pushFocusHistory, type FocusHistory } from "./focus-history";
import { collectMasterSlots, resolveLayoutGeometry, type TilingLayoutGeometry, type TilingRect, type TilingSplitGeometry } from "./leaf-geometry";
import { isStaticAlongSplitAxis, splitAxisDimension } from "./pane-sizing";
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
 * floors whichever side of every fold is shown, and on a tie it stays open. Kept, its boundary moves from where it is
 * drawn just far enough; folded, the side holding focus stays open in the split's box less a spine and a gap, and the
 * other side becomes a spine on the edge where it sits (left or right of a side-by-side split, top or bottom of a
 * stacked one). Each side is then laid out afresh in its box and its own splits are judged the same way.
 *
 * What folds depends on the layout, the container and the config only; focus chooses which side of a fold shows. So
 * a flip (a tap on a spine, a swipe) changes the plan only inside the split it turns. Pure and derived: the plan never
 * changes the layout, and a stored layout is the same on every screen. The container must be sized by the host, not by
 * the layout's content.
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
 * folds and no boundary moved to a floor (`folds` and `fittedRatios` empty), `leaves` and `splits` are exactly
 * `resolveLayoutGeometry`'s.
 */
export interface TilingFoldPlan extends TilingLayoutGeometry {
  /** Each open (shown) leaf's rect, keyed by leaf id, in reading order; a leaf inside a spine has none */
  leaves: ReadonlyMap<string, TilingRect>;
  /** Each laid-out split that did not fold, outside every spine */
  splits: ReadonlyMap<string, TilingSplitGeometry>;
  /** The folded splits, outermost first, in reading order */
  folds: ReadonlyArray<TilingFold>;
  /**
   * The splits that fit but whose stored ratio left a child under its fold floor, by split id: the ratio they were
   * laid out at instead, which moves the boundary to the floor. Derived, like the folds: never stored.
   */
  fittedRatios: ReadonlyMap<string, number>;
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

/** Px this close count as on the floor: no refit. */
const FLOOR_EPSILON_PX: number = 1e-6;

/**
 * What a split is judged on: its box, the ratio the geometry draws it at, the rail edges its box sits against, and
 * the fold rules with their memo. Never the focus: what folds depends on the layout and the box only.
 */
export interface FoldJudgeInput {
  readonly split: TilingSplitNode;
  readonly rect: TilingRect;
  /** The ratio in effect where the split is drawn (the geometry's), the start of any boundary move */
  readonly drawnRatio: number;
  readonly rails: ReadonlySet<FoldRailEdge>;
  readonly config: TilingLayoutConfig;
  readonly fold: TilingFoldConfig;
  readonly rules: FoldStepRules;
  readonly memo: FoldStepMemo;
}

/**
 * What a split does in its box: `"fold"`; a ratio to draw it at, its boundary moved; or `null`, drawn as it is.
 * @internal The plan takes {@link judgeSplitByCount}; the parameter exists for the property suite's other rules.
 */
export type FoldJudge = (input: FoldJudgeInput) => "fold" | number | null;

/**
 * The ratio that moves the boundary of `split`, drawn at `drawnRatio` in `extentPx`, just far enough that its sides get
 * `firstPx` and `secondPx`, in the geometry's own terms (the boundary is the middle of the gutter: the first side gets
 * `ratio × extent − gutter / 2`); `null` where it is there already. A split with a side static along it keeps its pins
 * and moves nothing, and so does a ratio that isn't a finite number.
 */
export function refitFoldRatio(split: TilingSplitNode, extentPx: number, gutterPx: number, drawnRatio: number, firstPx: number, secondPx: number): number | null {
  if (!Number.isFinite(drawnRatio) || extentPx <= 0 || isStaticAlongSplitAxis(split.first, split.axis) || isStaticAlongSplitAxis(split.second, split.axis)) {
    return null;
  }
  const ratio: number = Math.min(1, Math.max(0, drawnRatio));
  const halfGutterPx: number = gutterPx / 2;
  if (firstPx > 0 && ratio * extentPx - halfGutterPx < firstPx - FLOOR_EPSILON_PX) {
    return (firstPx + halfGutterPx) / extentPx;
  }
  if (secondPx > 0 && (1 - ratio) * extentPx - halfGutterPx < secondPx - FLOOR_EPSILON_PX) {
    return 1 - (secondPx + halfGutterPx) / extentPx;
  }
  return null;
}

/**
 * The fold plan's rule: of the ways to draw the split, kept or folded, take the one that keeps the most panes open
 * on their fold floors whichever pane is focused; on a tie, stay open.
 * - Kept: each pair of its sides' steps ({@link subtreeFoldSteps}) that fits its extent less its gutter; the pair
 *   with the most panes, and of those the one whose range holds the drawn boundary nearest.
 * - Folded: its own folded steps that fit its extent.
 * - It folds only when folding keeps strictly more panes than the best kept pair, or no pair fits. Kept, its
 *   boundary moves from where it is drawn just far enough for that pair ({@link refitFoldRatio}).
 */
export function judgeSplitByCount(input: FoldJudgeInput): "fold" | number | null {
  const { split, rect, drawnRatio, rails, config, rules, memo } = input;
  const extentPx: number = Math.max(0, split.axis === "horizontal" ? rect.width : rect.height);
  const gutterPx: number = splitGutterPx(split, config);
  const dimension: TilingDimension = splitAxisDimension(split.axis);
  const [firstEdge, secondEdge]: [FoldRailEdge, FoldRailEdge] = split.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"];
  const onEdge = (edge: FoldRailEdge): ReadonlySet<FoldRailEdge> => (rails.has(edge) ? new Set<FoldRailEdge>([edge]) : NO_RAIL_EDGES);
  const firstSteps: ReadonlyArray<FoldStep> = subtreeFoldSteps(split.first, dimension, split, onEdge(firstEdge), rules, memo);
  const secondSteps: ReadonlyArray<FoldStep> = subtreeFoldSteps(split.second, dimension, split, onEdge(secondEdge), rules, memo);
  const roomPx: number = Math.max(0, extentPx - gutterPx) + FLOOR_EPSILON_PX;
  const drawnFirstPx: number = Math.min(1, Math.max(0, Number.isFinite(drawnRatio) ? drawnRatio : 0.5)) * extentPx - gutterPx / 2;
  let best: { panes: number; movePx: number; firstPx: number; secondPx: number } | null = null;
  for (const a of firstSteps) {
    for (const b of secondSteps) {
      if (a.lengthPx + b.lengthPx > roomPx && a.lengthPx + b.lengthPx > 0) continue;
      const highPx: number = extentPx - gutterPx - b.lengthPx;
      const movePx: number = drawnFirstPx < a.lengthPx ? a.lengthPx - drawnFirstPx : drawnFirstPx > highPx ? drawnFirstPx - highPx : 0;
      const panes: number = a.panes + b.panes;
      if (best == null || panes > best.panes || (panes === best.panes && movePx < best.movePx - FLOOR_EPSILON_PX)) {
        best = { panes, movePx, firstPx: a.lengthPx, secondPx: b.lengthPx };
      }
    }
  }
  if (best == null) return "fold";
  let foldedPanes: number = -1;
  for (const step of subtreeFoldSteps(split, dimension, null, rails, rules, memo, "folded")) {
    if (step.lengthPx <= extentPx + FLOOR_EPSILON_PX) foldedPanes = Math.max(foldedPanes, step.panes);
  }
  if (foldedPanes > best.panes) return "fold";
  return refitFoldRatio(split, extentPx, gutterPx, drawnRatio, best.firstPx, best.secondPx);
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
  readonly fittedRatios: Map<string, number>;
}

const emptyParts = (): PlanParts => ({
  leaves: new Map<string, TilingRect>(),
  splits: new Map<string, TilingSplitGeometry>(),
  folds: [],
  leafFolds: new Map<string, ReadonlyArray<string>>(),
  foldedLeafIds: new Set<string>(),
  fittedRatios: new Map<string, number>(),
});

/** The plan's walk over `layout`: `visit` judges a node in its geometry; `foldSplit` draws a split as folded. */
interface FoldPlanner {
  visit(node: TilingLayoutNode, geometry: TilingLayoutGeometry, enclosing: ReadonlyArray<string>, rails: OpenRails): void;
  foldSplit(node: TilingSplitNode, rect: TilingRect, enclosing: ReadonlyArray<string>, rails: OpenRails): void;
}

function createFoldPlanner(
  layout: TilingLayoutNode,
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
  preferred: ReadonlyArray<string>,
  judge: FoldJudge,
  parts: PlanParts,
): FoldPlanner {
  const spinePx: number = positivePx(fold.spineSizePx) ?? TILING_DEFAULT_FOLD_SPINE_PX;
  const rules: FoldStepRules = foldStepRules(config, fold);
  const memo: FoldStepMemo = foldStepMemoFor(layout, config);

  const visitSlot = (slot: TilingLeafNode | TilingGroupNode, geometry: TilingLayoutGeometry, enclosing: ReadonlyArray<string>): void => {
    const leafId: string | null = shownLeafId(slot);
    const rect: TilingRect | undefined = leafId == null ? undefined : geometry.leaves.get(leafId);
    if (leafId != null && rect != null) {
      parts.leaves.set(leafId, rect);
      parts.leafFolds.set(leafId, enclosing);
    }
  };

  const foldSplit = (node: TilingSplitNode, rect: TilingRect, enclosing: ReadonlyArray<string>, rails: OpenRails): void => {
    // Focus chooses the side that shows, and only here.
    const openSide: TilingFoldSide = openSideOf(node, preferred);
    const foldedSide: TilingFoldSide = openSide === "first" ? "second" : "first";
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
    const folded: TilingLayoutNode = node[foldedSide];
    const spineLeafIds: Array<string> = shownLeafIds(folded);
    const target: string | undefined = preferred.find((leafId: string): boolean => spineLeafIds.includes(leafId));
    parts.folds.push({
      splitId: node.id,
      axis: node.axis,
      openSide,
      spineEdge,
      rect: { ...rect },
      spineRect: { ...railRect },
      openRect,
      railSplitId,
      railRect,
      leafIds: spineLeafIds,
      targetLeafId: target ?? spineLeafIds[0] ?? null,
      parentSplitId: enclosing.length > 0 ? enclosing[enclosing.length - 1] : null,
    });
    for (const leafId of allLeafIds(folded)) parts.foldedLeafIds.add(leafId);
    const open: TilingLayoutNode = node[openSide];
    const openRails: OpenRails =
      own == null ? rails : { ...rails, [spineEdge]: { splitId: node.id, rect: railRect, boundaryPx: railBoundaryPx(openRect, spineEdge) } };
    visit(open, resolveLayoutGeometry(open, openRect, config), [...enclosing, node.id], openRails);
  };

  const visit = (node: TilingLayoutNode, geometry: TilingLayoutGeometry, enclosing: ReadonlyArray<string>, rails: OpenRails): void => {
    if (node.kind !== "split") {
      visitSlot(node, geometry, enclosing);
      return;
    }
    const splitGeometry: TilingSplitGeometry | undefined = geometry.splits.get(node.id);
    if (splitGeometry == null) {
      return;
    }
    if (node.layoutMode === "master") {
      parts.splits.set(node.id, splitGeometry);
      for (const slot of collectMasterSlots(node)) {
        if (slot.kind !== "split") visitSlot(slot, geometry, enclosing);
      }
      return;
    }
    const here: ReadonlySet<FoldRailEdge> = new Set<FoldRailEdge>(
      EDGES.filter((edge: TilingFoldEdge): boolean => {
        const rail: OpenRail | undefined = rails[edge];
        return rail != null && joinsRail(rail, splitGeometry.rect, edge);
      }),
    );
    const judged: "fold" | number | null = judge({
      split: node,
      rect: splitGeometry.rect,
      drawnRatio: splitGeometry.ratio,
      rails: here,
      config,
      fold,
      rules,
      memo,
    });
    if (judged === "fold") {
      foldSplit(node, splitGeometry.rect, enclosing, rails);
      return;
    }
    let kept: TilingLayoutGeometry = geometry;
    if (judged != null) {
      // The boundary moves: the split's subtree is laid out afresh at the fitted ratio.
      parts.fittedRatios.set(node.id, judged);
      kept = resolveLayoutGeometry({ ...node, ratio: judged }, splitGeometry.rect, config);
    }
    parts.splits.set(node.id, kept.splits.get(node.id) ?? splitGeometry);
    visit(node.first, kept, enclosing, rails);
    visit(node.second, kept, enclosing, rails);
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
 * - A kept split whose drawn boundary leaves a side short moves its boundary from where it is drawn just far enough
 *   (reported in `fittedRatios`). A split with a child static along it keeps its pins.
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
    return { leaves: base.leaves, splits: base.splits, folds: parts.folds, fittedRatios: parts.fittedRatios, leafFolds: parts.leafFolds, foldedLeafIds: parts.foldedLeafIds };
  }
  const preferred: ReadonlyArray<string> = focusedLeafId == null ? recentLeafIds : [focusedLeafId, ...recentLeafIds];
  createFoldPlanner(layout, config, fold, preferred, judge, parts).visit(layout, base, NO_FOLDS, NO_RAILS);
  const folds: Array<TilingFold> = withRailSegments(parts.folds);
  if (folds.length === 0 && parts.fittedRatios.size === 0) {
    return { leaves: base.leaves, splits: base.splits, folds, fittedRatios: parts.fittedRatios, leafFolds: parts.leafFolds, foldedLeafIds: parts.foldedLeafIds };
  }
  return { leaves: parts.leaves, splits: parts.splits, folds, fittedRatios: parts.fittedRatios, leafFolds: parts.leafFolds, foldedLeafIds: parts.foldedLeafIds };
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
    const fitted: number | undefined = parts.fittedRatios.get(node.id);
    if (fitted != null) out.fittedRatios.set(node.id, fitted);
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
  for (const [splitId, ratio] of plan.fittedRatios) if (!insideSplits.has(splitId)) parts.fittedRatios.set(splitId, ratio);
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
  createFoldPlanner(layout, config, foldConfig, preferred, judgeSplitByCount, parts).foldSplit(node, fold.rect, enclosing, rails);
  const ordered: PlanParts = inPlanOrder(layout, parts);
  return {
    leaves: ordered.leaves,
    splits: ordered.splits,
    folds: withRailSegments(ordered.folds),
    fittedRatios: ordered.fittedRatios,
    leafFolds: ordered.leafFolds,
    foldedLeafIds: ordered.foldedLeafIds,
  };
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
