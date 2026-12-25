import { layoutSplitTree, type Split, type SplitLayout } from "@n-uf/placement/tiling";
import type {
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneFootprint,
  TilingTileSizingSource,
} from "../types";
import { footprintsOf, layOut, mapLayoutToSplit } from "./split-tree";
import type { TilingLeafFootprint, TilingPaneKey } from "./types";

const UNIT_SQUARE_MEMO: WeakMap<TilingLayoutNode, ReadonlyArray<TilingLeafFootprint>> = new WeakMap();

/**
 * The layout in a unit square, for topological directional-neighbor search
 * (`findLeafByDirection`), in reading order: the tree's halves. Every binary
 * split is laid out at 0.5 with no gap, no floor and no fixed length; a master
 * split keeps its stored master ratio (placement's master clamp). Directional
 * focus is purely positional (centers + axis overlap), so it reads the tree's
 * shape, not any size: px floors and pins mean nothing in a 1-unit box.
 * @internal
 */
export function collectNormalizedLeafFootprints(node: TilingLayoutNode): ReadonlyArray<TilingLeafFootprint> {
  const known: ReadonlyArray<TilingLeafFootprint> | undefined = UNIT_SQUARE_MEMO.get(node);
  if (known != null) return known;
  const shown: Array<string | null> = [];
  const keyOf = (slot: TilingLeafNode | TilingGroupNode): TilingPaneKey => {
    shown.push(
      slot.kind === "leaf"
        ? slot.id
        : slot.members.some((member: TilingLeafNode): boolean => member.id === slot.activeMemberId)
          ? slot.activeMemberId
          : null,
    );
    return shown.length - 1;
  };
  let splitCount: number = 0;
  const halves = (split: Split<TilingPaneKey>): Split<TilingPaneKey> => {
    if ("pane" in split) return split;
    const { gap: _gap, ...rest } = split;
    return { ...rest, a: halves(split.a), b: halves(split.b), ratio: split.master == null ? 0.5 : split.ratio };
  };
  const tree: Split<TilingPaneKey> = halves(mapLayoutToSplit<TilingPaneKey>(node, keyOf, (): string => String(splitCount++)));
  const laid: SplitLayout<TilingPaneKey> = layoutSplitTree(tree, { x: 0, y: 0, width: 1, height: 1 });
  const footprints: Array<TilingLeafFootprint> = [];
  for (const [key, rect] of laid.panes) {
    const leafId: string | null = shown[key] ?? null;
    if (leafId != null) footprints.push({ leafId, left: rect.x, top: rect.y, width: rect.width, height: rect.height });
  }
  UNIT_SQUARE_MEMO.set(node, footprints);
  return footprints;
}

/**
 * Every shown leaf's footprint in the box `left`/`top`/`width`/`height`, in
 * reading order (placement's `layoutSplitTree` over the mapped tree): a binary
 * split puts the middle of its gutter (gap + handle) at `ratio` of its extent,
 * after its floors, unless a static child's pin decides; a master split lays its
 * slots out as master and stack; a group shows its active member only (inactive
 * members have no footprint, so they are never hit-tested / overlaid).
 * @internal
 */
export function collectLeafFootprints(
  node: TilingLayoutNode,
  left: number,
  top: number,
  width: number,
  height: number,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): ReadonlyArray<TilingLeafFootprint> {
  const { mapped, laid } = layOut(node, left, top, width, height, config, tiles);
  return footprintsOf(mapped, laid);
}

/** @internal */
export function footprintsByLeafId(
  footprints: ReadonlyArray<TilingLeafFootprint>,
): ReadonlyMap<string, TilingPaneFootprint> {
  return new Map<string, TilingPaneFootprint>(
    footprints.map((footprint: TilingLeafFootprint): [string, TilingPaneFootprint] => [
      footprint.leafId,
      {
        left: footprint.left,
        top: footprint.top,
        width: footprint.width,
        height: footprint.height,
      },
    ]),
  );
}

const FOOTPRINT_DELTA_EPSILON_PX: number = 0.5;

/** @internal */
export function isFootprintChanged(previous: TilingPaneFootprint, next: TilingPaneFootprint): boolean {
  return (
    Math.abs(previous.left - next.left) > FOOTPRINT_DELTA_EPSILON_PX ||
    Math.abs(previous.top - next.top) > FOOTPRINT_DELTA_EPSILON_PX ||
    Math.abs(previous.width - next.width) > FOOTPRINT_DELTA_EPSILON_PX ||
    Math.abs(previous.height - next.height) > FOOTPRINT_DELTA_EPSILON_PX
  );
}
