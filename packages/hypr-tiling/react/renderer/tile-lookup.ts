import type { TilingTile } from "../types";

/**
 * The tile registry is accepted as an ordered array or a `Map`. A plain array
 * is the natural shape for a config-driven dashboard; a `Map` is what the lab
 * passes. `resolveTile` reads a tile by id from either.
 */
function isTileArray(
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>,
): tiles is ReadonlyArray<TilingTile> {
  return Array.isArray(tiles);
}

export function resolveTile(
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>,
  tileId: string,
): TilingTile | undefined {
  if (isTileArray(tiles)) {
    return tiles.find((tile: TilingTile): boolean => tile.id === tileId);
  }
  return tiles.get(tileId);
}
