/**
 * Start ratios from what each pane asks for, and the least length a layout
 * works at, over `@n-uf/placement/tiling`'s `naturalRatios`, `splitLeast`, and
 * `layOutChange`. Pure and framework-free: never reads DOM, never mutates the
 * layout tree, and re-exports nothing from `@n-uf/placement`.
 */
import {
  layOutChange,
  layoutSplitTree,
  naturalRatios,
  panesOf,
  splitLeast,
  type FixedLength,
  type LeastSize,
  type MaxSize,
  type Split,
  type SplitLayout,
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

/** Short-room comparison tolerance matching `@n-uf/placement`'s `EPS` / `under`. */
const FIT_SHORT_EPS: number = 1e-6;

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

/** Converts placement's `TilingFit<K>` to hypr-tiling's `TilingPaneFit` without re-exporting placement types. */
function toPaneFit<K>(fit: TilingFit<K> | null, tileIdOf: (pane: K) => string): TilingPaneFit | null {
  return fit == null
    ? null
    : { code: "fit", pane: tileIdOf(fit.pane), dimension: fit.dimension, needs: fit.needs, gets: fit.gets };
}

/** First open pane in tree order left under its least size, width before height, or `null`. */
function firstShortOf<K>(
  split: Split<K>,
  laid: SplitLayout<K>,
  leastOfKey: (key: K) => { readonly width: number; readonly height: number },
  tileIdOfKey: (key: K) => string,
): TilingPaneFit | null {
  for (const key of panesOf(split)) {
    const rect = laid.panes.get(key);
    if (!rect) {
      continue;
    }
    const least = leastOfKey(key);
    if (rect.width < least.width - FIT_SHORT_EPS) {
      return { code: "fit", pane: tileIdOfKey(key), dimension: "width", needs: least.width, gets: rect.width };
    }
    if (rect.height < least.height - FIT_SHORT_EPS) {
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
function finalizeFitTree<N extends TilingLayoutNode>(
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
 * size, while keeping left-alone splits at their stored ratio).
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
      const finalized = finalizeFitTree(
        layout,
        next,
        afterChange,
        solvedIds,
        changed.splits,
        (splitNode: TilingSplitNode): string => splitNode.id,
      );
      if (!finalized.restoredLeftAlone) {
        return {
          layout: finalized.layout,
          short: toPaneFit(changed.short, (pane: string): string => pane),
        };
      }
      const finalDrag = foldDragLayoutOf(finalized.layout, config, [], options?.tiles);
      const finalTree: Split<string> = foldSplitOf(finalized.layout);
      const laid = layoutSplitTree(finalTree, area, {
        ...finalDrag.options,
        ...(finalDrag.fold != null ? { fold: finalDrag.fold } : {}),
      });
      return {
        layout: finalized.layout,
        short: firstShortOf(finalTree, laid, (key: string) => finalDrag.min(key, finalTree), (key: string): string => key),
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
  let seq = 0;
  const finalized = finalizeFitTree(
    layout,
    next,
    changed.tree,
    solvedIds,
    changed.splits,
    (): string => String(seq++),
  );
  if (!finalized.restoredLeftAlone) {
    return {
      layout: finalized.layout,
      short: toPaneFit(changed.short, (key: number): string => shownTileOf(ctx.rootSlots[key]!)),
    };
  }
  const finalTree: Split<number> = ctx.ops.split(finalized.layout)!;
  const laid = layoutSplitTree(finalTree, area, ctx.options);
  return {
    layout: finalized.layout,
    short: firstShortOf(
      finalTree,
      laid,
      (key: number) => ctx.min(key, finalTree),
      (key: number): string => shownTileOf(ctx.rootSlots[key]!),
    ),
  };
}
