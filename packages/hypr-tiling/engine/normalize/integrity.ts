import type {
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitAxis,
  TilingTileSpec,
} from "../types";

/**
 * Host tile-registry → expected id list for reconcile. Stable order: array
 * order, or `Map` insertion order.
 */
export function expectedTileIdsFromHostTiles(
  tiles: ReadonlyArray<TilingTileSpec> | ReadonlyMap<string, TilingTileSpec>,
): ReadonlyArray<string> {
  if (!(tiles instanceof Map) && Array.isArray(tiles)) {
    return tiles.map((tile: TilingTileSpec): string => tile.id);
  }
  const byId = tiles as ReadonlyMap<string, TilingTileSpec>;
  return [...byId.keys()];
}

/**
 * Right-associative horizontal dwindle over `tileIds` with equal first-share
 * ratios (`1/n`, `1/(n-1)`, …). Used when integrity fails and no
 * {@link NormalizeLayoutOptions.fallbackLayout} is supplied.
 */
export function buildDefaultDwindleLayout(
  tileIds: ReadonlyArray<string>,
  axis: TilingSplitAxis = "horizontal",
): TilingLayoutNode {
  if (tileIds.length === 0) {
    return { kind: "leaf", id: "leaf-empty", tileId: "empty" };
  }
  if (tileIds.length === 1) {
    const only: string = tileIds[0]!;
    return { kind: "leaf", id: `leaf-${only}`, tileId: only };
  }
  const firstTileId: string = tileIds[0]!;
  const rest: ReadonlyArray<string> = tileIds.slice(1);
  const first: TilingLeafNode = {
    kind: "leaf",
    id: `leaf-${firstTileId}`,
    tileId: firstTileId,
  };
  return {
    kind: "split",
    id: `split-${firstTileId}`,
    axis,
    ratio: 1 / tileIds.length,
    first,
    second: buildDefaultDwindleLayout(rest, axis),
  };
}
