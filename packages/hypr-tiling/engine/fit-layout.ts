/**
 * Start ratios from what each pane asks for, and the least length a layout
 * works at, over `@n-uf/placement/tiling`'s `naturalRatios` and `splitLeast`.
 * Pure and framework-free: never reads DOM, never mutates the layout tree, and
 * re-exports nothing from `@n-uf/placement`.
 */
import {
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
} from "@n-uf/placement/tiling";
import { foldDragLayoutOf, foldSplitOf } from "./fold-layout";
import { mapLayoutToSplit, sizingSplitOptions } from "./leaf-geometry";
import { paneLeastSize, paneMaxSize, shownTileOf, tileSizingEntryForLayout, titleBarPx } from "./least-size";
import { pinPx, splitAxisDimension } from "./pane-sizing";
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

/** Short-room comparison tolerance matching `@n-uf/placement`'s `EPS`. */
const FIT_SHORT_EPS: number = 1e-6;

const sanitizePx = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0);
const engineAxis = (axis: "x" | "y"): TilingSplitAxis => (axis === "x" ? "horizontal" : "vertical");

/**
 * A child's fixed length along `axis` for start-ratio solving and least-extent
 * measurement: honors explicit `pinPx` (kept when the leaf is collapsed), and
 * also treats an authored bare `{ collapsed: true }` leaf without `sizing` as
 * kept at {@link titleBarPx} along its collapsed dimension (or the split axis
 * when unset).
 */
function fixedAlongForFit(
  node: TilingLayoutNode,
  axis: TilingSplitAxis,
  config: TilingLayoutConfig,
): FixedLength | undefined {
  const dimension: TilingDimension = splitAxisDimension(axis);
  const pinned: number | null = pinPx(node, dimension);
  if (pinned != null) {
    return { length: pinned, keep: node.kind === "leaf" && node.collapsed === true };
  }
  if (node.kind === "leaf" && node.collapsed === true && (node.collapsedDimension ?? dimension) === dimension) {
    return { length: titleBarPx(config), keep: true };
  }
  return undefined;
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

/** Records the layout node corresponding to each mapped split/pane node from `foldSplitOf`. */
function indexMappedTree(
  layout: TilingLayoutNode,
  mapped: Split<string>,
  nodeOfMapped: Map<Split<string>, TilingLayoutNode>,
  slotByKey: Map<string, TilingLeafNode | TilingGroupNode>,
  splitById: Map<string, TilingSplitNode>,
): void {
  nodeOfMapped.set(mapped, layout);
  if (layout.kind !== "split") {
    slotByKey.set(shownTileOf(layout), layout);
    return;
  }
  splitById.set(layout.id, layout);
  if (!("pane" in mapped)) {
    indexMappedTree(layout.first, mapped.a, nodeOfMapped, slotByKey, splitById);
    indexMappedTree(layout.second, mapped.b, nodeOfMapped, slotByKey, splitById);
  }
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

/** Builds a split-tree mapping and `fitOpts` for an unfolded layout pass (keyed by slot index). */
function mapUnfoldedForFit(
  layout: TilingLayoutNode,
  config: TilingLayoutConfig,
  tiles: TilingTileSizingSource | undefined,
): {
  readonly tree: Split<number>;
  readonly slots: ReadonlyArray<TilingLeafNode | TilingGroupNode>;
  readonly splits: ReadonlyMap<string, TilingSplitNode>;
  readonly min: LeastSize<number>;
  readonly options: SplitOptions<number>;
} {
  const slots: Array<TilingLeafNode | TilingGroupNode> = [];
  const splits = new Map<string, TilingSplitNode>();
  const tree: Split<number> = mapLayoutToSplit<number>(
    layout,
    (slot: TilingLeafNode | TilingGroupNode): number => {
      const key: number = slots.length;
      slots.push(slot);
      return key;
    },
    (split: TilingSplitNode): string => {
      const id: string = String(splits.size);
      splits.set(id, split);
      return id;
    },
  );
  const nodeOf = (child: Split<number>): TilingLayoutNode | undefined =>
    "pane" in child ? slots[child.pane] : child.id !== undefined ? splits.get(child.id) : undefined;
  const splitNodeOf = (split: Split<number>): TilingSplitNode | undefined =>
    "pane" in split || split.id === undefined ? undefined : splits.get(split.id);
  const tileSizing = tileSizingEntryForLayout(layout, tiles).map;
  const least = paneLeastSize(layout, config, tileSizing);
  const min: LeastSize<number> = (key: number) => least(shownTileOf(slots[key]!));
  const maxByTile: MaxSize<string> | undefined = paneMaxSize(layout, tileSizing);
  const max: MaxSize<number> | undefined =
    maxByTile == null
      ? undefined
      : (key: number, splitTree: Split<number>) => maxByTile(shownTileOf(slots[key]!), splitTree as unknown as Split<string>);
  const baseOptions: SplitOptions<number> = sizingSplitOptions(config, nodeOf, splitNodeOf, min, tileSizing, max);
  const fixed = (child: Split<number>, axis: "x" | "y"): FixedLength | undefined => {
    const node: TilingLayoutNode | undefined = nodeOf(child);
    return node == null ? undefined : fixedAlongForFit(node, engineAxis(axis), config);
  };
  return { tree, slots, splits, min, options: { ...baseOptions, fixed } };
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
  const splits = new Map<string, TilingSplitNode>();
  const tree: Split<number> = mapLayoutToSplit<number>(
    layout,
    (slot: TilingLeafNode | TilingGroupNode): number => {
      const key: number = slots.length;
      slots.push(slot);
      return key;
    },
    (split: TilingSplitNode): string => {
      const id: string = String(splits.size);
      splits.set(id, split);
      return id;
    },
  );
  const least = paneLeastSize(layout, fullConfig, options?.tiles);
  const fixed = (child: Split<number>, ax: "x" | "y"): FixedLength | undefined => {
    const node: TilingLayoutNode | undefined =
      "pane" in child ? slots[child.pane] : child.id !== undefined ? splits.get(child.id) : undefined;
    return node == null ? undefined : fixedAlongForFit(node, engineAxis(ax), fullConfig);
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
 * plus the first open pane left under its least size (`short`) or `null`.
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
      const nodeOfMapped = new Map<Split<string>, TilingLayoutNode>();
      const slotByKey = new Map<string, TilingLeafNode | TilingGroupNode>();
      const splitById = new Map<string, TilingSplitNode>();
      indexMappedTree(layout, tree, nodeOfMapped, slotByKey, splitById);

      const fitOpts = {
        ...drag.options,
        fixed: (child: Split<string>, ax: "x" | "y"): FixedLength | undefined => {
          const node: TilingLayoutNode | undefined = nodeOfMapped.get(child);
          return node == null ? undefined : fixedAlongForFit(node, engineAxis(ax), config);
        },
        fold: drag.fold,
      };
      const solved = naturalRatios(tree, area, {
        ...fitOpts,
        min: drag.min,
        natural: (pane: string) => slotNatural(slotByKey.get(pane)!),
        grows: (pane: string, ax: "x" | "y"): boolean => slotGrows(slotByKey.get(pane)!, ax),
      });
      const ratioBySplit = new Map<TilingSplitNode, number>();
      for (const [mapped, ratio] of solved) {
        if (!("pane" in mapped) && mapped.id !== undefined) {
          const splitNode: TilingSplitNode | undefined = splitById.get(mapped.id);
          if (splitNode != null) {
            ratioBySplit.set(splitNode, ratio);
          }
        }
      }
      const next: T = applyRatios(layout, ratioBySplit);
      const nextDrag = foldDragLayoutOf(next, config, [], options?.tiles);
      const nextTree: Split<string> = foldSplitOf(next);
      const nextNodeOfMapped = new Map<Split<string>, TilingLayoutNode>();
      indexMappedTree(next, nextTree, nextNodeOfMapped, new Map(), new Map());
      const nextFitOpts = {
        ...nextDrag.options,
        fixed: (child: Split<string>, ax: "x" | "y"): FixedLength | undefined => {
          const node: TilingLayoutNode | undefined = nextNodeOfMapped.get(child);
          return node == null ? undefined : fixedAlongForFit(node, engineAxis(ax), config);
        },
        ...(nextDrag.fold != null ? { fold: nextDrag.fold } : {}),
      };
      const laid = layoutSplitTree(nextTree, area, nextFitOpts);
      return {
        layout: next,
        short: firstShortOf(nextTree, laid, (key: string) => nextDrag.min(key, nextTree), (key: string): string => key),
      };
    }
  }

  const mapped = mapUnfoldedForFit(layout, config, options?.tiles);
  const solved = naturalRatios(mapped.tree, area, {
    ...mapped.options,
    min: mapped.min,
    natural: (key: number) => slotNatural(mapped.slots[key]!),
    grows: (key: number, ax: "x" | "y"): boolean => slotGrows(mapped.slots[key]!, ax),
  });
  const ratioBySplit = new Map<TilingSplitNode, number>();
  for (const [node, ratio] of solved) {
    if (!("pane" in node) && node.id !== undefined) {
      const splitNode: TilingSplitNode | undefined = mapped.splits.get(node.id);
      if (splitNode != null) {
        ratioBySplit.set(splitNode, ratio);
      }
    }
  }
  const next: T = applyRatios(layout, ratioBySplit);
  if (!bothMeasured) {
    return { layout: next, short: null };
  }
  const nextMapped = mapUnfoldedForFit(next, config, options?.tiles);
  const laid = layoutSplitTree(nextMapped.tree, area, nextMapped.options);
  return {
    layout: next,
    short: firstShortOf(
      nextMapped.tree,
      laid,
      (key: number) => nextMapped.min(key, nextMapped.tree),
      (key: number): string => shownTileOf(nextMapped.slots[key]!),
    ),
  };
}
