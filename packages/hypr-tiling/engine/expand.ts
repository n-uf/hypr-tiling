/**
 * Expanding collapsed panes: a change like a drop, laid out by `@n-uf/placement/tiling`'s `layOutChange`, never
 * refused over the panes' own sizes. One change opens one pane (the title-bar control, a command) or several at once
 * (the divider between two collapsed panes). See README, "Expanding a collapsed pane".
 */
import { layOutChange, layoutSplitTree, type Rect, type TilingChange, type TilingFit } from "@n-uf/placement/tiling";
import { foldDragLayoutOf, foldSplitOf } from "./fold-layout";
import { paneLeastSize } from "./least-size";
import { findLeafById, setLeafCollapsed } from "./state";
import { createTilingDragOps, type TilingDragTree } from "./tiling-drag-tree";
import type { TilingDimension, TilingLayoutConfig, TilingLayoutNode, TilingLeafNode } from "./types";

/** Two lengths this close are the same. */
const EPS = 1e-6;
/** How finely the room left for the panes is found (a pin, or the length a pane is owed), px. */
const PIN_STEP_PX = 0.5;

/** What {@link expandLeafToFit} gives: the layout to commit, and the pane's shortfall when it opens cramped or stays collapsed. */
export interface TilingExpand {
  /** The layout with the pane open (and the ratios its panes gave way to written in), or `layout` as it came where it stays collapsed. */
  readonly layout: TilingLayoutNode;
  /** The pane's shortfall along the dimension it was collapsed on (a report, not a refusal), or null when it opens at its least size or more. */
  readonly short: TilingFit<string> | null;
}

/** What {@link expandLeavesToFit} gives: the layout to commit, and the shortfall of each pane that opened cramped or stayed collapsed. */
export interface TilingExpandMany {
  readonly layout: TilingLayoutNode;
  readonly short: readonly TilingFit<string>[];
}

/** The dimension a collapsed leaf is collapsed on: its record, else the one its title bar pin holds. */
function collapsedDimensionOf(leaf: TilingLeafNode): TilingDimension {
  if (leaf.collapsedDimension != null) return leaf.collapsedDimension;
  return leaf.sizing?.width === "static" && leaf.sizing.height !== "static" ? "width" : "height";
}

/** `layout` with the leaf `leafId` pinned to `px` along `dimension`, its other sizing kept. */
function withPin(layout: TilingLayoutNode, leafId: string, dimension: TilingDimension, px: number): TilingLayoutNode {
  const pin = (node: TilingLayoutNode): TilingLayoutNode => {
    if (node.kind === "leaf") {
      return node.id !== leafId ? node : { ...node, sizing: { ...node.sizing, [dimension]: "static", [dimension === "width" ? "widthPx" : "heightPx"]: px } };
    }
    if (node.kind === "group") return node;
    const first: TilingLayoutNode = pin(node.first);
    const second: TilingLayoutNode = pin(node.second);
    return first === node.first && second === node.second ? node : { ...node, first, second };
  };
  return pin(layout);
}

/** A pane one change opens: where it is collapsed, its title bar there, its least size open and its pin, if any. */
interface Opening {
  readonly leafId: string;
  readonly tile: string;
  readonly dimension: TilingDimension;
  readonly bar: number;
  readonly least: number;
  readonly pin: number | undefined;
}

/**
 * Expand the collapsed leaves `leafIds` of `layout` as ONE change, laid out on `area` under `config`. Every pane it
 * opens is judged open together:
 * - each aims for the size it would have had open: its pin along the dimension it was collapsed on, else its place's
 *   share, and is owed at least its least size;
 * - the other panes give way, each no further than what it is owed (its least size, or its size now where that is
 *   smaller; another collapsed pane is owed its title bar and stays collapsed), up the tree;
 * - short of room they open at what is left: the largest share of the way from the title bar to that aim, the same
 *   share for each, that breaks no other pane (a pinned pane at that share of its pin); where a pane opened is under
 *   its least size `short` names it with what it `needs` and `gets`;
 * - a pane that would get no more than its title bar stays collapsed (the others open without it), with the same
 *   report; where none opens, `layout` comes back as it was.
 *
 * Leaves that are not collapsed, or not in `layout`, are left out. On an `area` with no width or no height (a stage
 * not measured yet) there is nothing to judge: each pane simply opens. A drop never looks ahead to an expand: in a
 * drop a collapsed pane is owed its title bar and nothing more.
 *
 * The shortfall is computed, not yet public: the callers commit `layout` and drop `short` (the person sees the pane
 * open cramped, or stay collapsed). `short` has placement's fit shape (`TilingFit`), so a host surface can carry it
 * unchanged once a host needs one. Not exported from the package entries.
 *
 * @internal
 */
export function expandLeavesToFit(layout: TilingLayoutNode, leafIds: readonly string[], area: Rect, config: TilingLayoutConfig, collapsedExtentPx: number): TilingExpandMany {
  const ids: string[] = [...new Set(leafIds)].filter((id) => findLeafById(layout, id)?.collapsed === true);
  if (ids.length === 0) return { layout, short: [] };
  let expanded: TilingLayoutNode = layout;
  for (const id of ids) expanded = setLeafCollapsed(expanded, id, false, collapsedExtentPx);
  if (!(area.width > 0 && area.height > 0)) return { layout: expanded, short: [] };

  const leastShut = paneLeastSize(layout, config);
  const leastOpen = paneLeastSize(expanded, config);
  const openings: Opening[] = ids.map((leafId): Opening => {
    const leaf: TilingLeafNode = findLeafById(layout, leafId)!;
    const dimension: TilingDimension = collapsedDimensionOf(leaf);
    const opened: TilingLeafNode | null = findLeafById(expanded, leafId);
    const pin: number | undefined = opened?.sizing?.[dimension] === "static" ? opened.sizing[dimension === "width" ? "widthPx" : "heightPx"] : undefined;
    return { leafId, tile: leaf.tileId, dimension, bar: leastShut(leaf.tileId)[dimension], least: leastOpen(leaf.tileId)[dimension], pin };
  });
  const tiles: Set<string> = new Set(openings.map((o) => o.tile));

  const laid = foldDragLayoutOf(layout, config, []);
  const options = { ...laid.options, ...(laid.fold != null ? { fold: laid.fold } : {}) };
  const before: ReadonlyMap<string, Rect> = layoutSplitTree(foldSplitOf(layout), area, options).panes;
  const change = (tree: TilingLayoutNode, prior: ReadonlyMap<string, Rect>): TilingChange<TilingDragTree, string> =>
    layOutChange<TilingDragTree, string>({ layout: tree }, prior, { ...options, ops: createTilingDragOps(), area, min: paneLeastSize(tree, config) }, { first: openings.map((o) => o.tile) });
  const getsOf = (laidOut: TilingChange<TilingDragTree, string>, o: Opening): number => laidOut.panes.get(o.tile)?.[o.dimension] ?? 0;
  /** Whether `laidOut` leaves some pane other than those opening under what it is owed. */
  const breaksAnother = (laidOut: TilingChange<TilingDragTree, string>, tree: TilingLayoutNode): boolean => {
    const leastOf = paneLeastSize(tree, config);
    for (const [pane, rect] of laidOut.panes) {
      if (tiles.has(pane)) continue;
      const least = leastOf(pane);
      const now: Rect | undefined = before.get(pane);
      const owedWidth: number = now != null ? Math.min(least.width, now.width) : least.width;
      const owedHeight: number = now != null ? Math.min(least.height, now.height) : least.height;
      if (rect.width < owedWidth - EPS || rect.height < owedHeight - EPS) return true;
    }
    return false;
  };

  // Judged open, each pane is owed its least size (a pane not in `before`), not the bar it is drawn at now: so the
  // panes anywhere up the tree give way to it, not only those beside it.
  const open = new Map<string, Rect>(before);
  for (const tile of tiles) open.delete(tile);
  let result: TilingChange<TilingDragTree, string> = change(expanded, open);
  /** Even at their title bars the panes leave another pane short. */
  let noneFits = false;

  if (breaksAnother(result, expanded) || openings.some((o) => getsOf(result, o) <= o.bar + EPS)) {
    // Short of room: the panes are owed a share `t` of the way from their title bar to their aim (a pinned pane is
    // pinned there); at `t = 0` each is owed its bar. The largest share that breaks no other pane and gives each what
    // it is owed; kept only where it gives the panes more than `t = 0` does.
    const at = (t: number): { readonly laidOut: TilingChange<TilingDragTree, string>; readonly owed: readonly number[] } => {
      let tree: TilingLayoutNode = expanded;
      const prior = new Map<string, Rect>(before);
      const owed: number[] = openings.map((o): number => {
        const length: number = o.bar + t * Math.max(0, (o.pin ?? o.least) - o.bar);
        if (o.pin != null) tree = withPin(tree, o.leafId, o.dimension, length);
        const now: Rect = before.get(o.tile) ?? { x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY };
        prior.set(o.tile, { ...now, [o.dimension]: length });
        return length;
      });
      return { laidOut: change(tree, prior), owed };
    };
    const fits = (tried: { readonly laidOut: TilingChange<TilingDragTree, string>; readonly owed: readonly number[] }): boolean =>
      !breaksAnother(tried.laidOut, expanded) && openings.every((o, i) => getsOf(tried.laidOut, o) >= tried.owed[i]! - EPS);
    const atBar = at(0);
    const span: number = Math.max(...openings.map((o) => Math.max(0, (o.pin ?? o.least) - o.bar)));
    let lo = 0;
    let hi = 1;
    let best: TilingChange<TilingDragTree, string> | null = null;
    while ((hi - lo) * span > PIN_STEP_PX) {
      const mid = (lo + hi) / 2;
      const tried = at(mid);
      if (fits(tried)) {
        best = tried.laidOut;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const total = (laidOut: TilingChange<TilingDragTree, string>): number => openings.reduce((sum, o) => sum + getsOf(laidOut, o), 0);
    const barFits: boolean = fits(atBar);
    result = best != null && (!barFits || total(best) > total(atBar.laidOut) + EPS) ? best : atBar.laidOut;
    noneFits = best == null && !barFits;
  }

  // One decision: a pane stays collapsed where it would get no more than its title bar, or where even the title bars
  // leave another pane short (then none opens).
  const stays: Opening[] = openings.filter((o) => noneFits || getsOf(result, o) <= o.bar + EPS);
  if (stays.length > 0) {
    const shut: TilingFit<string>[] = stays.map((o) => ({ code: "fit", pane: o.tile, dimension: o.dimension, needs: o.least, gets: o.bar }));
    if (stays.length === openings.length) return { layout, short: shut };
    // Those that get no more than their bar stay collapsed; the others open, as one change, without them.
    const rest: TilingExpandMany = expandLeavesToFit(layout, openings.filter((o) => !stays.includes(o)).map((o) => o.leafId), area, config, collapsedExtentPx);
    return { layout: rest.layout, short: [...rest.short, ...shut] };
  }
  const short: TilingFit<string>[] = [];
  for (const o of openings) {
    const gets: number = getsOf(result, o);
    if (gets < o.least - EPS) short.push({ code: "fit", pane: o.tile, dimension: o.dimension, needs: o.least, gets });
  }
  return { layout: result.tree.layout ?? expanded, short };
}

/**
 * Expand the collapsed leaf `leafId` of `layout`: {@link expandLeavesToFit} of that one leaf. A leaf that is not
 * collapsed, or not in `layout`, comes back as it is, with no report.
 *
 * @internal
 */
export function expandLeafToFit(layout: TilingLayoutNode, leafId: string, area: Rect, config: TilingLayoutConfig, collapsedExtentPx: number): TilingExpand {
  const { layout: next, short } = expandLeavesToFit(layout, [leafId], area, config, collapsedExtentPx);
  return { layout: next, short: short[0] ?? null };
}
