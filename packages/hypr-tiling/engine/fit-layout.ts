/**
 * Start ratios from what each pane asks for, and the least length a layout
 * works at, over `@n-uf/placement/tiling`'s `naturalRatios`, `splitLeast`, and
 * `layOutChange`. Pure and framework-free: never reads DOM, never mutates the
 * layout tree, and re-exports nothing from `@n-uf/placement`.
 */
import {
  layOutChange,
  naturalRatios,
  splitLeast,
  type FixedLength,
  type LeastSize,
  type MaxSize,
  type Split,
  type SplitOptions,
  type TilingFit,
} from "@n-uf/placement/tiling";
import { foldDragLayoutOf, foldSplitOf } from "./fold-layout";
import { fixedAlong, mapLayoutToSplit, sizingSplitOptions } from "./leaf-geometry";
import { paneLeastSize, paneMaxSize, shownTileOf, tileSizingEntryForLayout } from "./least-size";
import { splitAxisDimension } from "./pane-sizing";
import { createTilingDragOps, type TilingDragTree } from "./tiling-drag-tree";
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
} from "./types";

/**
 * What each pane asks for when computing start ratios for a layout tree.
 * Read only while a fit runs.
 */
export interface TilingFitToContent {
  /** A tile's natural size in CSS px, title bar and borders included (same box as its least size). `0` asks for nothing. */
  readonly natural: (tileId: string) => { readonly width: number; readonly height: number };
  /** Whether a tile absorbs spare room along a dimension. Default: no tile grows. */
  readonly grows?: (tileId: string, dimension: TilingDimension) => boolean;
}

/**
 * Optional live inputs shared by {@link fitLayoutToContent} and
 * {@link measureLayoutLeastExtent}.
 */
export interface TilingFitLayoutOptions {
  /** Optional live per-tile sizing source (`minBBoxPx` / `maxBBoxPx`) matching the renderer's `tiles`. */
  readonly tiles?: TilingTileSizingSource;
}

const sanitizePx = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0);
const engineAxis = (axis: "x" | "y"): TilingSplitAxis => (axis === "x" ? "horizontal" : "vertical");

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
function applySolvedRatios<N extends TilingLayoutNode, K>(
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

/**
 * Reuses `original` (and any structurally identical subtrees) whenever
 * `updated` has the exact same split ratios, preserving reference identity even
 * if an intermediate pass adjusted and restored a ratio.
 */
function reuseUnchangedTree<N extends TilingLayoutNode>(original: N, updated: N): N {
  if (original === updated || original.kind !== "split" || updated.kind !== "split") {
    return updated;
  }
  const first: TilingLayoutNode = reuseUnchangedTree(original.first, updated.first);
  const second: TilingLayoutNode = reuseUnchangedTree(original.second, updated.second);
  if (first === original.first && second === original.second && updated.ratio === original.ratio) {
    return original;
  }
  if (first === updated.first && second === updated.second) {
    return updated;
  }
  return { ...updated, first, second };
}

/** Converts placement's `TilingFit<K>` to hypr-tiling's `TilingPaneFit` without re-exporting placement types. */
function toPaneFit<K>(fit: TilingFit<K> | null, tileIdOf: (pane: K) => string): TilingPaneFit | null {
  return fit == null
    ? null
    : { code: "fit", pane: tileIdOf(fit.pane), dimension: fit.dimension, needs: fit.needs, gets: fit.gets };
}

/** Collects `split.id -> TilingSplitNode` in reading order. */
function collectSplitsByIdMap(node: TilingLayoutNode, out = new Map<string, TilingSplitNode>()): Map<string, TilingSplitNode> {
  if (node.kind === "split") {
    out.set(node.id, node);
    collectSplitsByIdMap(node.first, out);
    collectSplitsByIdMap(node.second, out);
  }
  return out;
}

/**
 * Syncs ratios strictly for splits in `solvedIds` after `layOutChange` modifies
 * an ancestor, keeping left-alone, kept, fitting pinned, and folded splits
 * untouched.
 */
function syncSolvedRatios<N extends TilingLayoutNode>(
  layout: N,
  solvedIds: ReadonlySet<string>,
  splits: ReadonlyMap<string, { readonly ratio: number; readonly step: string }>,
  splitById: ReadonlyMap<string, TilingSplitNode>,
): N {
  if (solvedIds.size === 0) {
    return layout;
  }
  const synced = new Map<TilingSplitNode, number>();
  for (const id of solvedIds) {
    const geom = splits.get(id);
    const splitNode = splitById.get(id);
    if (splitNode != null && geom != null && (geom.step === "ratio" || geom.step === "squeezed")) {
      synced.set(splitNode, geom.ratio);
    }
  }
  return synced.size === 0 ? layout : applyRatios(layout, synced);
}

/** Records the layout node corresponding to each mapped split/pane node from `foldSplitOf`. */
function indexMappedTree(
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
function createUnfoldedFitContext<T extends TilingLayoutNode>(
  layout: T,
  config: TilingLayoutConfig,
  tiles: TilingTileSizingSource | undefined,
) {
  const tileEntry = tileSizingEntryForLayout(layout, tiles);
  const tileSizing = tileEntry.map;
  const nodeOfMapped = new WeakMap<Split<number>, TilingLayoutNode>();
  const splitOfMapped = new WeakMap<Split<number>, TilingSplitNode>();
  const slotsOfRoot = new WeakMap<Split<number>, ReadonlyArray<TilingLeafNode | TilingGroupNode>>();
  const splitByIdOfRoot = new WeakMap<Split<number>, ReadonlyMap<string, TilingSplitNode>>();
  const leastOfRoot = new WeakMap<Split<number>, (pane: string) => { readonly width: number; readonly height: number }>();
  const maxOfRoot = new WeakMap<Split<number>, MaxSize<string> | null>();
  const treeOfLayout = new WeakMap<TilingLayoutNode, Split<number>>();

  const mapTree = (root: TilingLayoutNode): Split<number> => {
    const existing = treeOfLayout.get(root);
    if (existing != null) {
      return existing;
    }
    const slots: Array<TilingLeafNode | TilingGroupNode> = [];
    const splitById = new Map<string, TilingSplitNode>();
    let nextSplitId = 0;
    const tree: Split<number> = mapLayoutToSplit<number>(
      root,
      (slot: TilingLeafNode | TilingGroupNode): number => {
        const key: number = slots.length;
        slots.push(slot);
        return key;
      },
      (split: TilingSplitNode): string => {
        const id = String(nextSplitId++);
        splitById.set(id, split);
        return id;
      },
      (mapped: Split<number>, node: TilingLayoutNode): void => {
        nodeOfMapped.set(mapped, node);
        if (node.kind === "split") {
          splitOfMapped.set(mapped, node);
        }
      },
    );
    slotsOfRoot.set(tree, slots);
    splitByIdOfRoot.set(tree, splitById);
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

  const splitsByIdOf = (node: T): ReadonlyMap<string, TilingSplitNode> => splitByIdOfRoot.get(mapTree(node)) ?? new Map();

  return { rootSplit, rootSlots, splitOfMapped, splitsByIdOf, min, options, ops };
}

/**
 * The least extent (CSS px) `layout` works at along `axis`: every pane at its
 * canonical least size (reading `leaf.minBBoxPx`, live `options.tiles`,
 * `split.minPaneSizePx`, `config.fold?.minPanePx`, and `config.minPaneSizePx`),
 * collapsed leaves at their title bar extent (defaulting to
 * {@link TILING_DEFAULT_COLLAPSED_EXTENT_PX}), non-kept pins yielding to their
 * pane's least size, and gutters added along `axis`.
 */
export function measureLayoutLeastExtent(
  layout: TilingLayoutNode,
  axis: TilingSplitAxis,
  config: Pick<TilingLayoutConfig, "gapPx" | "minPaneSizePx" | "handleSizePx" | "collapsedExtentPx" | "fold">,
  options?: TilingFitLayoutOptions,
): number {
  const fullConfig: TilingLayoutConfig = {
    gapPx: config.gapPx,
    minPaneSizePx: config.minPaneSizePx,
    handleSizePx: config.handleSizePx,
    ...(config.collapsedExtentPx !== undefined ? { collapsedExtentPx: config.collapsedExtentPx } : {}),
    ...(config.fold !== undefined ? { fold: config.fold } : {}),
  };
  const slots: Array<TilingLeafNode | TilingGroupNode> = [];
  const nodeOfMapped = new WeakMap<Split<number>, TilingLayoutNode>();
  const tree: Split<number> = mapLayoutToSplit<number>(
    layout,
    (slot: TilingLeafNode | TilingGroupNode): number => {
      const key: number = slots.length;
      slots.push(slot);
      return key;
    },
    (): string => "",
    (mapped: Split<number>, node: TilingLayoutNode): void => {
      nodeOfMapped.set(mapped, node);
    },
  );
  const least = paneLeastSize(layout, fullConfig, options?.tiles);
  const fixed = (child: Split<number>, ax: "x" | "y"): FixedLength | undefined => {
    const node: TilingLayoutNode | undefined = nodeOfMapped.get(child);
    return node == null ? undefined : fixedAlong(node, engineAxis(ax), fullConfig);
  };
  const min: LeastSize<number> = (key: number) => least(shownTileOf(slots[key]!));
  return splitLeast(tree, axis === "horizontal" ? "x" : "y", {
    gap: fullConfig.gapPx,
    handle: fullConfig.handleSizePx,
    fixed,
    min,
  });
}

/**
 * Computes start ratios for `layout` inside `container` from each pane's
 * natural size and growth preference, returning a new tree only when at least
 * one split ratio changes (otherwise returning `layout` by exact reference),
 * plus the first open pane left under its least size (`short`) or `null` (via
 * `@n-uf/placement/tiling`'s `layOutChange`, with every pane owed its least
 * size).
 *
 * Passing `0` for one dimension skips splits on that axis and returns
 * `short: null`. Passing `0` for both returns `layout` unchanged without
 * calling `fit.natural` or `fit.grows`.
 *
 * Collapsed leaves are treated as kept title bars without calling
 * `fit.natural` or `fit.grows`. Tab groups aggregate `Math.max` for natural
 * size and `some` uncollapsed for growth across all members, invariant to
 * `activeMemberId`.
 */
export function fitLayoutToContent<T extends TilingLayoutNode>(
  layout: T,
  container: { readonly width: number; readonly height: number },
  config: TilingLayoutConfig,
  fit: TilingFitToContent,
  options?: TilingFitLayoutOptions,
): { readonly layout: T; readonly short: TilingPaneFit | null } {
  const width: number = sanitizePx(container.width);
  const height: number = sanitizePx(container.height);
  if (width === 0 && height === 0) {
    return { layout, short: null };
  }

  const naturalCache = new Map<string, { readonly width: number; readonly height: number }>();
  const askNatural = (tileId: string): { readonly width: number; readonly height: number } => {
    const cached = naturalCache.get(tileId);
    if (cached != null) {
      return cached;
    }
    const raw = fit.natural(tileId);
    const cleaned = { width: sanitizePx(raw.width), height: sanitizePx(raw.height) };
    naturalCache.set(tileId, cleaned);
    return cleaned;
  };

  const growsCache = new Map<string, boolean>();
  const askGrows = (tileId: string, dimension: TilingDimension): boolean => {
    if (!fit.grows) {
      return false;
    }
    const key = `${dimension}:${tileId}`;
    const cached = growsCache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const answer: boolean = fit.grows(tileId, dimension);
    growsCache.set(key, answer);
    return answer;
  };

  const slotNatural = (slot: TilingLeafNode | TilingGroupNode): { readonly width: number; readonly height: number } => {
    if (slot.kind === "leaf") {
      return slot.collapsed === true ? { width: 0, height: 0 } : askNatural(slot.tileId);
    }
    let maxWidth = 0;
    let maxHeight = 0;
    for (const member of slot.members) {
      if (member.collapsed === true) {
        continue;
      }
      const size = askNatural(member.tileId);
      maxWidth = Math.max(maxWidth, size.width);
      maxHeight = Math.max(maxHeight, size.height);
    }
    return { width: maxWidth, height: maxHeight };
  };

  const slotGrows = (slot: TilingLeafNode | TilingGroupNode, axis: "x" | "y"): boolean => {
    const dimension: TilingDimension = splitAxisDimension(engineAxis(axis));
    if (slot.kind === "leaf") {
      return slot.collapsed === true ? false : askGrows(slot.tileId, dimension);
    }
    return slot.members.some((member: TilingLeafNode): boolean => member.collapsed !== true && askGrows(member.tileId, dimension));
  };

  const area = { x: 0, y: 0, width, height };
  const bothMeasured: boolean = width > 0 && height > 0;

  if (config.fold && bothMeasured) {
    const drag = foldDragLayoutOf(layout, config, [], options?.tiles);
    if (drag.fold != null) {
      const tree: Split<string> = foldSplitOf(layout);
      const slotByKey = new Map<string, TilingLeafNode | TilingGroupNode>();
      const splitById = new Map<string, TilingSplitNode>();
      indexMappedTree(layout, tree, slotByKey, splitById);

      const solved = naturalRatios(tree, area, {
        ...drag.options,
        fold: drag.fold,
        min: drag.min,
        natural: (pane: string) => slotNatural(slotByKey.get(pane)!),
        grows: (pane: string, ax: "x" | "y"): boolean => slotGrows(slotByKey.get(pane)!, ax),
      });
      const solvedIds = new Set<string>();
      for (const mapped of solved.keys()) {
        if (!("pane" in mapped) && mapped.id !== undefined) {
          solvedIds.add(mapped.id);
        }
      }
      const next: T = applySolvedRatios(layout, solved, (mapped: Split<string>): TilingSplitNode | undefined =>
        "pane" in mapped || mapped.id === undefined ? undefined : splitById.get(mapped.id),
      );
      const nextDrag = foldDragLayoutOf(next, config, [], options?.tiles);
      const changed = layOutChange<TilingDragTree, string>({ layout: next }, new Map(), {
        ...nextDrag.options,
        ...(nextDrag.fold != null ? { fold: nextDrag.fold } : {}),
        ops: createTilingDragOps(),
        area,
        min: nextDrag.min,
      });
      const afterChange = (changed.tree.layout ?? next) as T;
      const synced: T =
        afterChange === next
          ? afterChange
          : syncSolvedRatios(afterChange, solvedIds, changed.splits, collectSplitsByIdMap(afterChange));
      return {
        layout: reuseUnchangedTree(layout, synced),
        short: toPaneFit(changed.short, (pane: string): string => pane),
      };
    }
  }

  const ctx = createUnfoldedFitContext(layout, config, options?.tiles);
  const solved = naturalRatios(ctx.rootSplit, area, {
    ...ctx.options,
    min: ctx.min,
    natural: (key: number) => slotNatural(ctx.rootSlots[key]!),
    grows: (key: number, ax: "x" | "y"): boolean => slotGrows(ctx.rootSlots[key]!, ax),
  });
  const solvedIds = new Set<string>();
  for (const mapped of solved.keys()) {
    if (!("pane" in mapped) && mapped.id !== undefined) {
      solvedIds.add(mapped.id);
    }
  }
  const next: T = applySolvedRatios(layout, solved, (mapped: Split<number>): TilingSplitNode | undefined =>
    ctx.splitOfMapped.get(mapped),
  );
  if (!bothMeasured) {
    return { layout: next, short: null };
  }
  const changed = layOutChange<T, number>(next, new Map(), {
    ...ctx.options,
    ops: ctx.ops,
    area,
    min: ctx.min,
  });
  const synced: T =
    changed.tree === next
      ? changed.tree
      : syncSolvedRatios(changed.tree, solvedIds, changed.splits, ctx.splitsByIdOf(changed.tree));
  return {
    layout: reuseUnchangedTree(layout, synced),
    short: toPaneFit(changed.short, (key: number): string => shownTileOf(ctx.rootSlots[key]!)),
  };
}
