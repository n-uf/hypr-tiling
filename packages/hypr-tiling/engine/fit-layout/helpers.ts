import {
  panesOf,
  type LeastSize,
  type MaxSize,
  type Split,
  type SplitLayout,
  type SplitOptions,
  type TilingFit,
} from "@n-uf/placement/tiling";
import { mapLayoutToSplit, sizingSplitOptions } from "../leaf-geometry";
import { paneLeastSize, paneMaxSize, shownTileOf, tileSizingEntryForLayout } from "../least-size";
import type {
  TilingDimension,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneFit,
  TilingSplitAxis,
  TilingSplitNode,
  TilingTileSizingSource,
} from "../types";
import type { TilingFitAxes } from "./types";

/** Short-room comparison tolerance matching `@n-uf/placement`'s `EPS` / `under`. */
const FIT_SHORT_EPS: number = 1e-6;

export const sanitizePx = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0);
export const engineAxis = (axis: "x" | "y"): TilingSplitAxis => (axis === "x" ? "horizontal" : "vertical");

/** Normalizes an optional `axes` setting to `"both" | "vertical" | "horizontal"`. */
export const resolveFitAxes = (axes: TilingFitAxes | undefined): TilingFitAxes => axes ?? "both";

/** Whether the container has positive extent along at least one requested axis. */
export const axesHasRoom = (axes: TilingFitAxes, width: number, height: number): boolean => {
  if (axes === "vertical") return height > 0;
  if (axes === "horizontal") return width > 0;
  return width > 0 || height > 0;
};

/** Whether `dimension` (`"width"` or `"height"`) participates in `axes`. */
export const axesIncludesDimension = (axes: TilingFitAxes, dimension: TilingDimension): boolean => {
  if (axes === "both") return true;
  return axes === "horizontal" ? dimension === "width" : dimension === "height";
};

/** Whether a split with `axis` (`"horizontal"` or `"vertical"`) may be written under `axes`. */
export const axesIncludesSplitAxis = (axes: TilingFitAxes, axis: TilingSplitAxis): boolean =>
  axes === "both" || axes === axis;

/** Masks a pane's natural size to zero along axes excluded by `axes`. */
export const maskNaturalForAxes = (
  raw: { readonly width: number; readonly height: number },
  axes: TilingFitAxes,
): { readonly width: number; readonly height: number } => ({
  width: axesIncludesDimension(axes, "width") ? sanitizePx(raw.width) : 0,
  height: axesIncludesDimension(axes, "height") ? sanitizePx(raw.height) : 0,
});

/** Keeps only solved split entries whose axis is allowed by `axes`. */
export function filterSolvedForAxes<K>(
  solved: ReadonlyMap<Split<K>, number>,
  axes: TilingFitAxes,
): ReadonlyMap<Split<K>, number> {
  if (axes === "both") {
    return solved;
  }
  const filtered = new Map<Split<K>, number>();
  for (const [mapped, ratio] of solved) {
    if (!("pane" in mapped) && mapped.axis !== undefined && axesIncludesSplitAxis(axes, engineAxis(mapped.axis))) {
      filtered.set(mapped, ratio);
    }
  }
  return filtered;
}

/** Returns `node` with each split mapped in `ratios` updated, keeping untouched subtrees by exact reference. */
function applyRatios<N extends TilingLayoutNode>(node: N, ratios: ReadonlyMap<TilingSplitNode, number>): N {
  if (node.kind !== "split") {
    return node;
  }
  const first: TilingLayoutNode = applyRatios(node.first, ratios);
  const second: TilingLayoutNode = applyRatios(node.second, ratios);
  const ratio: number = ratios.get(node) ?? node.ratio;
  if (first === node.first && second === node.second && ratio === node.ratio) {
    return node;
  }
  return { ...node, first, second, ratio };
}

/** Applies ratios keyed by mapped `Split<K>` nodes onto `layout` via `splitOf`. */
export function applySolvedRatios<N extends TilingLayoutNode, K>(
  layout: N,
  solved: ReadonlyMap<Split<K>, number>,
  splitOf: (mapped: Split<K>) => TilingSplitNode | undefined,
): N {
  const ratioBySplit = new Map<TilingSplitNode, number>();
  for (const [mapped, ratio] of solved) {
    const splitNode: TilingSplitNode | undefined = splitOf(mapped);
    if (splitNode != null) {
      ratioBySplit.set(splitNode, ratio);
    }
  }
  return ratioBySplit.size === 0 ? layout : applyRatios(layout, ratioBySplit);
}

/** Converts placement's `TilingFit<K>` to hypr-tiling's `TilingPaneFit` without re-exporting placement types. */
export function toPaneFit<K>(fit: TilingFit<K> | null, tileIdOf: (pane: K) => string): TilingPaneFit | null {
  return fit == null
    ? null
    : { code: "fit", pane: tileIdOf(fit.pane), dimension: fit.dimension, needs: fit.needs, gets: fit.gets };
}

/**
 * First open pane in tree order left under its least size, width before height, or `null`.
 * Only dimensions included in `axes` count, so a shortfall on an excluded axis is
 * neither reported nor able to hide a later one on an included axis.
 */
export function firstShortOf<K>(
  split: Split<K>,
  laid: SplitLayout<K>,
  leastOfKey: (key: K) => { readonly width: number; readonly height: number },
  tileIdOfKey: (key: K) => string,
  axes: TilingFitAxes = "both",
): TilingPaneFit | null {
  const checksWidth: boolean = axesIncludesDimension(axes, "width");
  const checksHeight: boolean = axesIncludesDimension(axes, "height");
  for (const key of panesOf(split)) {
    const rect = laid.panes.get(key);
    if (!rect) {
      continue;
    }
    const least = leastOfKey(key);
    if (checksWidth && rect.width < least.width - FIT_SHORT_EPS) {
      return { code: "fit", pane: tileIdOfKey(key), dimension: "width", needs: least.width, gets: rect.width };
    }
    if (checksHeight && rect.height < least.height - FIT_SHORT_EPS) {
      return { code: "fit", pane: tileIdOfKey(key), dimension: "height", needs: least.height, gets: rect.height };
    }
  }
  return null;
}

/**
 * Reconciles `changed` (from `layOutChange`) against `original` and `solvedIds`:
 * - Any split NOT in `solvedIds` (left-alone, kept, fitting pinned, master, or folded)
 *   restores `original.ratio` (setting `restoredLeftAlone = true` if `layOutChange` had moved it).
 * - Any split IN `solvedIds` syncs to its drawn ratio in `changedSplits` when `changed !== next`
 *   and `geom.step` is `"ratio"` or `"squeezed"`.
 * - Reuses `original` subtrees by exact reference whenever ratios and children match.
 */
export function finalizeFitTree<N extends TilingLayoutNode>(
  original: N,
  next: N,
  changed: N,
  solvedIds: ReadonlySet<string>,
  changedSplits: ReadonlyMap<string, { readonly ratio: number; readonly step: string }>,
  keyOf: (split: TilingSplitNode) => string,
): { readonly layout: N; readonly restoredLeftAlone: boolean } {
  const changedFromNext: boolean = changed !== next;
  let restoredLeftAlone = false;
  const walk = (orig: TilingLayoutNode, cur: TilingLayoutNode): TilingLayoutNode => {
    if (orig.kind !== "split" || cur.kind !== "split") {
      return orig === cur ? orig : cur;
    }
    const key: string = keyOf(orig);
    const first: TilingLayoutNode = walk(orig.first, cur.first);
    const second: TilingLayoutNode = walk(orig.second, cur.second);
    let ratio: number;
    if (!solvedIds.has(key)) {
      if (cur.ratio !== orig.ratio) {
        restoredLeftAlone = true;
      }
      ratio = orig.ratio;
    } else if (changedFromNext) {
      const geom = changedSplits.get(key);
      ratio = geom != null && (geom.step === "ratio" || geom.step === "squeezed") ? geom.ratio : cur.ratio;
    } else {
      ratio = cur.ratio;
    }
    if (first === orig.first && second === orig.second && ratio === orig.ratio) {
      return orig;
    }
    if (first === cur.first && second === cur.second && ratio === cur.ratio) {
      return cur;
    }
    return { ...cur, first, second, ratio };
  };
  return { layout: walk(original, changed) as N, restoredLeftAlone };
}

/** Records the layout node corresponding to each mapped split/pane node from `foldSplitOf`. */
export function indexMappedTree(
  layout: TilingLayoutNode,
  mapped: Split<string>,
  slotByKey: Map<string, TilingLeafNode | TilingGroupNode>,
  splitById: Map<string, TilingSplitNode>,
): void {
  if (layout.kind !== "split") {
    slotByKey.set(shownTileOf(layout), layout);
    return;
  }
  splitById.set(layout.id, layout);
  if (!("pane" in mapped)) {
    indexMappedTree(layout.first, mapped.a, slotByKey, splitById);
    indexMappedTree(layout.second, mapped.b, slotByKey, splitById);
  }
}

/**
 * Shared unfolded split-tree mapping and `layOutChange` ops keyed by slot index
 * (safe even when a layout repeats split IDs or shown tile keys).
 */
export function createUnfoldedFitContext<T extends TilingLayoutNode>(
  layout: T,
  config: TilingLayoutConfig,
  tiles: TilingTileSizingSource | undefined,
) {
  const tileEntry = tileSizingEntryForLayout(layout, tiles);
  const tileSizing = tileEntry.map;
  const nodeOfMapped = new WeakMap<Split<number>, TilingLayoutNode>();
  const splitOfMapped = new WeakMap<Split<number>, TilingSplitNode>();
  const slotsOfRoot = new WeakMap<Split<number>, ReadonlyArray<TilingLeafNode | TilingGroupNode>>();
  const leastOfRoot = new WeakMap<Split<number>, (pane: string) => { readonly width: number; readonly height: number }>();
  const maxOfRoot = new WeakMap<Split<number>, MaxSize<string> | null>();
  const treeOfLayout = new WeakMap<TilingLayoutNode, Split<number>>();

  const mapTree = (root: TilingLayoutNode): Split<number> => {
    const existing = treeOfLayout.get(root);
    if (existing != null) {
      return existing;
    }
    const slots: Array<TilingLeafNode | TilingGroupNode> = [];
    let nextSplitId = 0;
    const tree: Split<number> = mapLayoutToSplit<number>(
      root,
      (slot: TilingLeafNode | TilingGroupNode): number => {
        const key: number = slots.length;
        slots.push(slot);
        return key;
      },
      (): string => String(nextSplitId++),
      (mapped: Split<number>, node: TilingLayoutNode): void => {
        nodeOfMapped.set(mapped, node);
        if (node.kind === "split") {
          splitOfMapped.set(mapped, node);
        }
      },
    );
    slotsOfRoot.set(tree, slots);
    treeOfLayout.set(root, tree);
    return tree;
  };

  const leastFor = (root: Split<number>): ((pane: string) => { readonly width: number; readonly height: number }) => {
    let cached = leastOfRoot.get(root);
    if (cached == null) {
      cached = paneLeastSize(nodeOfMapped.get(root) ?? null, config, tileSizing);
      leastOfRoot.set(root, cached);
    }
    return cached;
  };

  const maxFor = (root: Split<number>): MaxSize<string> | null => {
    let cached = maxOfRoot.get(root);
    if (cached === undefined) {
      cached = paneMaxSize(nodeOfMapped.get(root) ?? null, tileSizing) ?? null;
      maxOfRoot.set(root, cached);
    }
    return cached;
  };

  const min: LeastSize<number> = (key: number, splitTree: Split<number>) => {
    const slot = slotsOfRoot.get(splitTree)?.[key];
    return slot == null ? { width: 0, height: 0 } : leastFor(splitTree)(shownTileOf(slot));
  };

  const max: MaxSize<number> | undefined = !tileEntry.hasCaps
    ? undefined
    : (key: number, splitTree: Split<number>) => {
        const slot = slotsOfRoot.get(splitTree)?.[key];
        const caps = maxFor(splitTree);
        return slot == null || caps == null
          ? undefined
          : caps(shownTileOf(slot), splitTree as unknown as Split<string>);
      };

  const options: SplitOptions<number> = sizingSplitOptions<number>(
    config,
    (child: Split<number>): TilingLayoutNode | undefined => nodeOfMapped.get(child),
    (split: Split<number>): TilingSplitNode | undefined => splitOfMapped.get(split),
    min,
    tileSizing,
    max,
  );

  const rootSplit: Split<number> = mapTree(layout);
  const rootSlots: ReadonlyArray<TilingLeafNode | TilingGroupNode> = slotsOfRoot.get(rootSplit)!;
  const ops = {
    split: (node: T): Split<number> | null => mapTree(node),
    ratios: (node: T, ratios: ReadonlyMap<Split<number>, number>): T =>
      applySolvedRatios(node, ratios, (mapped: Split<number>): TilingSplitNode | undefined => splitOfMapped.get(mapped)),
  };

  return { rootSplit, rootSlots, splitOfMapped, min, options, ops };
}
