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
  splitLeast,
  type FixedLength,
  type LeastSize,
  type Split,
} from "@n-uf/placement/tiling";
import { foldDragLayoutOf, foldSplitOf } from "../fold-layout";
import { fixedAlong, mapLayoutToSplit } from "../leaf-geometry";
import { paneLeastSize, shownTileOf } from "../least-size";
import { splitAxisDimension } from "../pane-sizing";
import { createTilingDragOps, type TilingDragTree } from "../tiling-drag-tree";
import type {
  TilingDimension,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneFit,
  TilingSplitAxis,
  TilingSplitNode,
} from "../types";
import {
  applySolvedRatios,
  axesHasRoom,
  axesIncludesDimension,
  createUnfoldedFitContext,
  engineAxis,
  filterSolvedForAxes,
  finalizeFitTree,
  firstShortOf,
  indexMappedTree,
  maskNaturalForAxes,
  resolveFitAxes,
  sanitizePx,
  toPaneFit,
} from "./helpers";
import type { TilingFitAxes, TilingFitLayoutOptions, TilingFitToContent, TilingFitToContentWithAxes } from "./types";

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
  const axes: TilingFitAxes = resolveFitAxes((fit as TilingFitToContentWithAxes).axes);
  const width: number = sanitizePx(container.width);
  const height: number = sanitizePx(container.height);
  if (!axesHasRoom(axes, width, height)) {
    return { layout, short: null };
  }

  const naturalCache = new Map<string, { readonly width: number; readonly height: number }>();
  const askNatural = (tileId: string): { readonly width: number; readonly height: number } => {
    const cached = naturalCache.get(tileId);
    if (cached != null) {
      return cached;
    }
    const raw = fit.natural(tileId);
    const cleaned = maskNaturalForAxes(raw, axes);
    naturalCache.set(tileId, cleaned);
    return cleaned;
  };

  const growsCache = new Map<string, boolean>();
  const askGrows = (tileId: string, dimension: TilingDimension): boolean => {
    if (!fit.grows || !axesIncludesDimension(axes, dimension)) {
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

      const solved = filterSolvedForAxes(
        naturalRatios(tree, area, {
          ...drag.options,
          fold: drag.fold,
          min: drag.min,
          natural: (pane: string) => slotNatural(slotByKey.get(pane)!),
          grows: (pane: string, ax: "x" | "y"): boolean => slotGrows(slotByKey.get(pane)!, ax),
        }),
        axes,
      );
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
      // `changed.short` checks width before height, so a single-axis fit looks for its own shortfall below.
      if (!finalized.restoredLeftAlone && axes === "both") {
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
        short: firstShortOf(
          finalTree,
          laid,
          (key: string) => finalDrag.min(key, finalTree),
          (key: string): string => key,
          axes,
        ),
      };
    }
  }

  const ctx = createUnfoldedFitContext(layout, config, options?.tiles);
  const solved = filterSolvedForAxes(
    naturalRatios(ctx.rootSplit, area, {
      ...ctx.options,
      min: ctx.min,
      natural: (key: number) => slotNatural(ctx.rootSlots[key]!),
      grows: (key: number, ax: "x" | "y"): boolean => slotGrows(ctx.rootSlots[key]!, ax),
    }),
    axes,
  );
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
  // As on the folded path: only a both-axes fit can take `changed.short` as it is.
  if (!finalized.restoredLeftAlone && axes === "both") {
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
      axes,
    ),
  };
}

/**
 * Typed entry point accepting {@link TilingFitToContentWithAxes} (`axes?: "both" | "vertical" | "horizontal"`).
 * Delegates directly to {@link fitLayoutToContent} without altering its exported API signature.
 */
export function fitLayoutForAxes<T extends TilingLayoutNode>(
  layout: T,
  container: { readonly width: number; readonly height: number },
  config: TilingLayoutConfig,
  fit: TilingFitToContentWithAxes,
  options?: TilingFitLayoutOptions,
): { readonly layout: T; readonly short: TilingPaneFit | null } {
  return fitLayoutToContent(layout, container, config, fit, options);
}
