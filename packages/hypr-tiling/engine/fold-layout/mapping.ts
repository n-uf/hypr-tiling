import type { LeastSize, Split, SplitOptions } from "@n-uf/placement/tiling";
import type {
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingTileSizingSource,
} from "../types";
import {
  ROOTS,
  cacheSlotOf,
  entryFor,
  mapNode,
  minOfSlot,
  optionsOfSlot,
} from "./cache";

/**
 * `node` as placement's split tree, keyed by tile id, from the per-node mapping: each split with its own id, axis,
 * ratio (as `storedRatio` reads it; a master split's as stored) and gap, or for a master split its count and side and
 * no gap, as the geometry maps it. What it returns is a root: the tree a layout is laid out from, which {@link
 * treeLeastSize} answers for (the mapped subtrees inside it are not roots).
 * @internal
 */
export function foldSplitOf(node: TilingLayoutNode): Split<string> {
  const mapped: Split<string> = mapNode(node);
  ROOTS.add(mapped);
  return mapped;
}

/**
 * Placement's `min` under `config` (and optional active live `tiles`): each pane's least size in the tree being laid
 * out, `paneLeastSize` of the layout `tree` (a root of {@link foldSplitOf}) stands for. A pane is owed its least size
 * where it lands, so the answer is the tree's own, never the tree the change started from. One function per
 * `(config, tileSizingKey)`, so the options stay one object while effective sizing constraints are unchanged.
 * @internal
 */
export function treeLeastSize(
  config: TilingLayoutConfig,
  layout?: TilingLayoutNode | null,
  tiles?: TilingTileSizingSource,
): LeastSize<string> {
  return minOfSlot(config, cacheSlotOf(config, entryFor(layout, tiles)));
}

/**
 * The layout options of every tree mapped by {@link foldSplitOf} under `config` (and optional active live `tiles`):
 * the gap and handle, and each mapped child's fixed lengths, floors, and caps, read off the node it stands for
 * (`sizingSplitOptions`). One object per `(config, tileSizingKey)`, so the renderer's layout, each flip preview and a
 * drag over the same config and live sizing constraints share placement's step memo.
 * @internal
 */
export function foldLayoutSplitOptions(
  config: TilingLayoutConfig,
  layout?: TilingLayoutNode | null,
  tiles?: TilingTileSizingSource,
): SplitOptions<string> {
  return optionsOfSlot(config, cacheSlotOf(config, entryFor(layout, tiles)));
}
