/** What a fold plan holds. Its own module: the plan (`./fold-plan`) and its layout (`./fold-layout`) both read it. */
import type { SplitDecision, SplitSide } from "@n-uf/placement/tiling";
import type { TilingLayoutGeometry, TilingRect, TilingSplitGeometry } from "./leaf-geometry";
import type { TilingSplitAxis } from "./types";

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
   * it as one segment per pane in `leafIds`, each an equal part of it.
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

/**
 * A kept split's two sides as the plan drew it: each side's need (of the forms chosen inside it, as placement measured
 * it), its net and its fixed length, and the decision the plan made (placement's, from the layout with `min`: the side
 * lengths, the ratio in effect, the step, the divider). The renderer draws the decision; a divider decides at a
 * candidate ratio with the sides (needs and net: no pin decides a split that has a divider). `decision` is absent where
 * a child of the split has no box in the plan (a pane inside a spine), and the renderer then decides from the sides.
 * @internal
 */
export interface TilingKeptSplit {
  readonly a: SplitSide;
  readonly b: SplitSide;
  readonly decision?: SplitDecision;
}
