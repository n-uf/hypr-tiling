/**
 * Expanding a collapsed pane: a change like a drop, laid out by `@n-uf/placement/tiling`'s `layOutChange`, never
 * refused over the pane's own size. See README, "Expanding a collapsed pane".
 */
import { layOutChange, layoutSplitTree, type Rect, type TilingChange, type TilingFit } from "@n-uf/placement/tiling";
import { foldDragLayoutOf, foldSplitOf } from "./fold-layout";
import { paneLeastSize } from "./least-size";
import { findLeafById, setLeafCollapsed } from "./state";
import { createTilingDragOps, type TilingDragTree } from "./tiling-drag-tree";
import type { TilingDimension, TilingLayoutConfig, TilingLayoutNode, TilingLeafNode } from "./types";

/** Two lengths this close are the same. */
const EPS = 1e-6;
/** How finely the room left for the pane is found (its pin, or the length it is owed), px. */
const PIN_STEP_PX = 0.5;

/** What {@link expandLeafToFit} gives: the layout to commit, and the pane's shortfall when it opens cramped or stays collapsed. */
export interface TilingExpand {
  /** The layout with the pane open (and the ratios its panes gave way to written in), or `layout` as it came where it stays collapsed. */
  readonly layout: TilingLayoutNode;
  /** The pane's shortfall along the dimension it was collapsed on (a report, not a refusal), or null when it opens at its least size or more. */
  readonly short: TilingFit<string> | null;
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

/**
 * Expand the collapsed leaf `leafId` of `layout`, laid out on `area` under `config`:
 * - it aims for the size it would have had open: its pin along the dimension it was collapsed on, else its place's
 *   share;
 * - the other panes give way, each no further than what it is owed (its least size, or its size now where that is
 *   smaller; another collapsed pane is owed its title bar and stays collapsed), up the tree;
 * - short of room it opens at what is left (a pinned pane at the largest pin that breaks no other pane), and where
 *   that is under its least size `short` names it with what it `needs` and `gets`;
 * - where it would get no more than its title bar it stays collapsed (`layout` comes back as it was), with the same
 *   report.
 *
 * A leaf that is not collapsed, or not in `layout`, comes back as it is, with no report. A drop never looks ahead to
 * an expand: in a drop a collapsed pane is owed its title bar and nothing more.
 *
 * The shortfall is computed, not yet public: the command router commits `layout` and drops `short` (the person sees
 * the pane open cramped, or stay collapsed). `short` has placement's fit shape (`TilingFit`), so a host surface can
 * carry it unchanged once a host needs one. Not exported from the package entries.
 *
 * @internal
 */
export function expandLeafToFit(layout: TilingLayoutNode, leafId: string, area: Rect, config: TilingLayoutConfig, collapsedExtentPx: number): TilingExpand {
  const leaf: TilingLeafNode | null = findLeafById(layout, leafId);
  if (leaf == null || leaf.collapsed !== true) return { layout, short: null };
  const tile: string = leaf.tileId;
  const dimension: TilingDimension = collapsedDimensionOf(leaf);
  const bar: number = paneLeastSize(layout, config)(tile)[dimension];
  const expanded: TilingLayoutNode = setLeafCollapsed(layout, leafId, false, collapsedExtentPx);
  const least: number = paneLeastSize(expanded, config)(tile)[dimension];

  const laid = foldDragLayoutOf(layout, config, []);
  const options = { ...laid.options, ...(laid.fold != null ? { fold: laid.fold } : {}) };
  const before: ReadonlyMap<string, Rect> = layoutSplitTree(foldSplitOf(layout), area, options).panes;
  // Judged open, the pane is owed its least size (a pane not in `before`), not the bar it is drawn at now: so the panes
  // anywhere up the tree give way to it, not only those beside it.
  const beforeOpen = new Map<string, Rect>(before);
  beforeOpen.delete(tile);
  const change = (tree: TilingLayoutNode, prior: ReadonlyMap<string, Rect> = before): TilingChange<TilingDragTree, string> =>
    layOutChange<TilingDragTree, string>({ layout: tree }, prior, { ...options, ops: createTilingDragOps(), area, min: paneLeastSize(tree, config) }, { first: [tile] });
  /** Whether `laidOut` leaves some pane other than the expanding one under what it is owed. */
  const breaksAnother = (laidOut: TilingChange<TilingDragTree, string>, tree: TilingLayoutNode): boolean => {
    const leastOf = paneLeastSize(tree, config);
    for (const [pane, rect] of laidOut.panes) {
      if (pane === tile) continue;
      const least = leastOf(pane);
      const now: Rect | undefined = before.get(pane);
      const owedWidth: number = now != null ? Math.min(least.width, now.width) : least.width;
      const owedHeight: number = now != null ? Math.min(least.height, now.height) : least.height;
      if (rect.width < owedWidth - EPS || rect.height < owedHeight - EPS) return true;
    }
    return false;
  };

  const aimed: TilingChange<TilingDragTree, string> = change(expanded, beforeOpen);
  if (!breaksAnother(aimed, expanded)) {
    const gets: number = aimed.panes.get(tile)?.[dimension] ?? 0;
    if (gets > bar + EPS) {
      const short: TilingFit<string> | null = gets < least - EPS ? { code: "fit", pane: tile, dimension, needs: least, gets } : null;
      return { layout: aimed.tree.layout ?? expanded, short };
    }
  }

  // Opened to its least size it breaks another pane: it is owed no more than the bar it is drawn at now.
  let laidOut: TilingChange<TilingDragTree, string> = change(expanded);
  const opened: TilingLeafNode | null = findLeafById(expanded, leafId);
  const pinKey = dimension === "width" ? "widthPx" : "heightPx";
  const pinned: number | undefined = opened?.sizing?.[dimension] === "static" ? opened.sizing[pinKey] : undefined;
  if (laidOut.short != null && pinned != null && pinned > bar) {
    // Its pin takes room another pane is owed: it opens at the largest pin that breaks none.
    let lo = bar;
    let hi = pinned;
    let best: TilingChange<TilingDragTree, string> | null = null;
    while (hi - lo > PIN_STEP_PX) {
      const mid = (lo + hi) / 2;
      const tried = change(withPin(expanded, leafId, dimension, mid));
      if (tried.short == null) {
        best = tried;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    laidOut = best ?? change(withPin(expanded, leafId, dimension, bar));
  }
  // Where even its title bar leaves another pane short, it gets no more than that bar.
  let gets: number = laidOut.short != null ? bar : (laidOut.panes.get(tile)?.[dimension] ?? 0);
  if (pinned == null && gets < least - EPS) {
    // Short of room: it opens at what is left once every other pane, up the tree too, is at what it is owed. The
    // largest length it can be owed that breaks no other pane (owed that much, the panes up the tree give way to it).
    const now: Rect = before.get(tile) ?? { x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY };
    const owing = (length: number): TilingChange<TilingDragTree, string> => {
      const prior = new Map<string, Rect>(before);
      prior.set(tile, { ...now, [dimension]: length });
      return change(expanded, prior);
    };
    let lo = Math.max(gets, bar);
    let hi = least;
    let best: TilingChange<TilingDragTree, string> | null = null;
    while (hi - lo > PIN_STEP_PX) {
      const mid = (lo + hi) / 2;
      const tried = owing(mid);
      if (!breaksAnother(tried, expanded) && (tried.panes.get(tile)?.[dimension] ?? 0) >= mid - EPS) {
        best = tried;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    if (best != null) {
      laidOut = best;
      gets = best.panes.get(tile)?.[dimension] ?? 0;
    }
  }
  if (gets <= bar + EPS) {
    return { layout, short: { code: "fit", pane: tile, dimension, needs: least, gets } };
  }
  const short: TilingFit<string> | null = gets < least - EPS ? { code: "fit", pane: tile, dimension, needs: least, gets } : null;
  return { layout: laidOut.tree.layout ?? expanded, short };
}

/** What {@link expandLeavesToFit} gives: the layout to commit, and each pane's shortfall, in the order expanded. */
export interface TilingExpandMany {
  readonly layout: TilingLayoutNode;
  readonly short: readonly TilingFit<string>[];
}

/**
 * Expand several collapsed leaves of `layout` as one change (the divider gesture that opens two collapsed panes
 * side by side): each is expanded by {@link expandLeafToFit} in turn, on the layout the one before left, so a pane
 * opened first is owed what it opened at while the next opens. The result is committed once; `short` holds the
 * shortfall of each pane that opened cramped or stayed collapsed. On an `area` with no width or no height (a stage not
 * measured yet) there is nothing to judge: each pane simply opens. @internal
 */
export function expandLeavesToFit(layout: TilingLayoutNode, leafIds: readonly string[], area: Rect, config: TilingLayoutConfig, collapsedExtentPx: number): TilingExpandMany {
  const measured: boolean = area.width > 0 && area.height > 0;
  let next: TilingLayoutNode = layout;
  const short: TilingFit<string>[] = [];
  for (const id of leafIds) {
    if (!measured) {
      next = setLeafCollapsed(next, id, false, collapsedExtentPx);
      continue;
    }
    const one: TilingExpand = expandLeafToFit(next, id, area, config, collapsedExtentPx);
    next = one.layout;
    if (one.short != null) short.push(one.short);
  }
  return { layout: next, short };
}
