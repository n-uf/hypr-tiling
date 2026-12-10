/**
 * Expanding collapsed panes: `@n-uf/placement/tiling`'s `layOutExpand`, which draws the stored layout with the panes
 * open. One expand opens one pane (the title-bar control, a command) or several at once (the divider between two
 * collapsed panes). See README, "Expanding a collapsed pane".
 */
import { layOutExpand, type Rect, type TilingCollapsed, type TilingExpand as PlacementExpand } from "@n-uf/placement/tiling";
import { foldDragLayoutOf } from "./fold-layout";
import { paneLeastSize } from "./least-size";
import { findLeafById, setLeafCollapsed } from "./state";
import { createTilingDragOps, type TilingDragTree } from "./tiling-drag-tree";
import type {
  TilingDimension,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneFit,
  TilingTileMinBBoxSource,
} from "./types";

/** What {@link expandLeafToFit} gives: the layout to commit, and the pane's shortfall when it opens cramped or stays collapsed. */
export interface TilingExpand {
  /** The layout with the pane open (and the ratios its panes gave way to written in), or `layout` as it came where it stays collapsed. */
  readonly layout: TilingLayoutNode;
  /** The pane's shortfall along the dimension it was collapsed on (a report, not a refusal), or null when it opens at its least size or more. */
  readonly short: TilingPaneFit | null;
}

/** What {@link expandLeavesToFit} gives: the layout to commit, and the report of the expand (the pane drawn under its least size, or the pane that stays collapsed). */
export interface TilingExpandMany {
  readonly layout: TilingLayoutNode;
  readonly short: readonly TilingPaneFit[];
}

/** The dimension a collapsed leaf is collapsed on: its record, else the one its title bar pin holds. */
function collapsedDimensionOf(leaf: TilingLeafNode): TilingDimension {
  if (leaf.collapsedDimension != null) return leaf.collapsedDimension;
  return leaf.sizing?.width === "static" && leaf.sizing.height !== "static" ? "width" : "height";
}

/** A placement fit as hypr-tiling reports it. */
function paneFitOf(fit: { readonly pane: string; readonly dimension: "width" | "height"; readonly needs: number; readonly gets: number }): TilingPaneFit {
  return { code: "fit", pane: fit.pane, dimension: fit.dimension, needs: fit.needs, gets: fit.gets };
}

/**
 * Expand the collapsed leaves `leafIds` of `layout` as ONE expand, laid out on `area` under `config`. It returns
 * placement's `layOutExpand` result and nothing of its own: either
 * - **opened**: `layout` is the stored layout with the panes open (what a window of this size shows had they never been
 *   collapsed), with ratios written only where the stored layout gave a pane no more than it holds collapsed (it then
 *   opens at its least size as far as the other panes can spare); `short` holds the first pane left under its least
 *   size, if any; or
 * - **refused** (placement's `refused`, all or nothing): where nothing can be spared, `layout` comes back as it was,
 *   every pane stays collapsed and `short` holds the one pane the expand is refused for, with what it needs and gets.
 *
 * Leaves that are not collapsed, or not in `layout`, are left out. On an `area` with no width or no height (a stage
 * not measured yet) there is nothing to judge: each pane simply opens. A drop never looks ahead to an expand: in a
 * drop a collapsed pane is owed its title bar and nothing more.
 *
 * The callers commit `layout` and report `short` through `onPaneShort` (each entry is a `TilingPaneFit`, carried
 * unchanged in `TilingPaneShortEvent.short`). Not exported from the package entries.
 *
 * @internal
 */
export function expandLeavesToFit(
  layout: TilingLayoutNode,
  leafIds: readonly string[],
  area: Rect,
  config: TilingLayoutConfig,
  collapsedExtentPx: number,
  tiles?: TilingTileMinBBoxSource,
): TilingExpandMany {
  const ids: string[] = [...new Set(leafIds)].filter((id) => findLeafById(layout, id)?.collapsed === true);
  if (ids.length === 0) return { layout, short: [] };
  let expanded: TilingLayoutNode = layout;
  for (const id of ids) expanded = setLeafCollapsed(expanded, id, false, collapsedExtentPx);
  if (!(area.width > 0 && area.height > 0)) return { layout: expanded, short: [] };

  // What each opening pane holds collapsed: the axis it is folded along and its title bar there.
  const leastShut = paneLeastSize(layout, config, tiles);
  const collapsed = new Map<string, TilingCollapsed>();
  for (const id of ids) {
    const leaf: TilingLeafNode = findLeafById(layout, id)!;
    const dimension: TilingDimension = collapsedDimensionOf(leaf);
    collapsed.set(leaf.tileId, { axis: dimension === "width" ? "x" : "y", length: leastShut(leaf.tileId)[dimension] });
  }

  const laid = foldDragLayoutOf(expanded, config, [], tiles);
  const options = { ...laid.options, ...(laid.fold != null ? { fold: laid.fold } : {}) };
  const result: PlacementExpand<TilingDragTree, string> = layOutExpand<TilingDragTree, string>({ layout: expanded }, collapsed, {
    ...options,
    ops: createTilingDragOps(),
    area,
    min: laid.min,
  });
  if (result.refused != null) return { layout, short: [paneFitOf(result.refused)] };
  return { layout: result.tree.layout ?? expanded, short: result.short != null ? [paneFitOf(result.short)] : [] };
}

/**
 * Expand the collapsed leaf `leafId` of `layout`: {@link expandLeavesToFit} of that one leaf, so placement's result as
 * it maps there: the layout with the pane open (`short` its shortfall, if it opens under its least size) or, refused,
 * the layout as it was with `short` naming the pane. A leaf that is not collapsed, or not in `layout`, comes back as it
 * is, with no report.
 *
 * @internal
 */
export function expandLeafToFit(
  layout: TilingLayoutNode,
  leafId: string,
  area: Rect,
  config: TilingLayoutConfig,
  collapsedExtentPx: number,
  tiles?: TilingTileMinBBoxSource,
): TilingExpand {
  const { layout: next, short } = expandLeavesToFit(layout, [leafId], area, config, collapsedExtentPx, tiles);
  return { layout: next, short: short[0] ?? null };
}
