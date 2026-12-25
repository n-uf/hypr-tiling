import type {
  TilingLayoutConfig,
  TilingLayoutContainerSize,
  TilingWorkspacePlacement,
} from "../types";
import type { WorkspaceSetIntegrityOptions } from "./integrity";
import type { TilingWorkspaceId, TilingWorkspaceSet } from "./types";

/**
 * What {@link repairWorkspaceSet} did, in application order:
 *
 * - `workspace-created` — empty set → one `main` / "Main" workspace.
 * - `workspace-dropped` — a workspace with an empty or duplicate id was
 *   removed; leaves shown only there moved to the kept workspace.
 * - `workspace-renamed` — an invalid name was replaced.
 * - `tree-rebuilt` — a structurally invalid tree was rebuilt from its distinct
 *   leaves in reading order.
 * - `leaf-rebound` — a leaf whose id / tile binding disagreed with an earlier
 *   seat was rewritten to the canonical id.
 * - `leaf-removed` — a mismatched seat that could not be rebound was removed.
 * - `unknown-tile-pruned` — a seat of a tile outside `expectedTileIds` was removed.
 * - `orphan-seated` — an expected tile shown nowhere was seated (only under
 *   `orphanTiles: "seat-in-active"`).
 * - `geometry-repaired` — a tree's sizes were fitted to
 *   {@link RepairWorkspaceSetOptions.geometry}: split ratios, fill slack,
 *   static sizes that cannot fit. The tiles it shows do not change, and the
 *   replaced tree passes `assertLayoutIntegrity` at that size.
 * - `active-reset` — a dangling `activeId` now names the first workspace.
 */
export type TilingWorkspaceSetRepairReason =
  | "workspace-created"
  | "workspace-dropped"
  | "workspace-renamed"
  | "tree-rebuilt"
  | "leaf-rebound"
  | "leaf-removed"
  | "unknown-tile-pruned"
  | "orphan-seated"
  | "geometry-repaired"
  | "active-reset";

/** The container a set's trees are fitted to by {@link repairWorkspaceSet}. */
export interface TilingWorkspaceSetGeometry extends TilingLayoutContainerSize {
  /** Gap, minimum pane and handle sizes, as passed to the renderer. */
  readonly config: TilingLayoutConfig;
}

/** Options for {@link repairWorkspaceSet}. */
export interface RepairWorkspaceSetOptions extends WorkspaceSetIntegrityOptions {
  /** Where orphan expected tiles are seated. Default: the active workspace. */
  readonly orphanWorkspaceId?: TilingWorkspaceId;
  /** Placement for seated orphans. Default {@link TILING_DEFAULT_WORKSPACE_PLACEMENT}. */
  readonly orphanPlacement?: TilingWorkspacePlacement;
  /**
   * Leaf id for a tile the repair has to seat from scratch (an orphan with no
   * seat anywhere). Default `` `leaf:${tileId}` ``, the same as the renderer's
   * `mintLeafId`; a host with its own scheme passes it so repaired seats match
   * the ids it mints.
   */
  readonly mintLeafId?: (tileId: string) => string;
  /**
   * Also fit every tree's sizes to this container, by the rule every saved-layout
   * loader shares (`createPersistedTilingLayout` too): for each workspace with a
   * tree, in order, the tree is replaced by `repairLayout(tree, { config, size,
   * fallbackLayout: tree })` only when that result differs and
   * `assertLayoutIntegrity(result, { config, size })` calls it `ok`. A tree that
   * doesn't fit the container stays as saved, and nothing is reported for it.
   * Neither call gets `expectedTileIds`, so the tiles a tree shows never change.
   * Skipped when either side is 1 px or less. Omit it to repair structure and
   * tiles only.
   */
  readonly geometry?: TilingWorkspaceSetGeometry;
}

/**
 * One fix of {@link repairWorkspaceSet}, beside its reason code. The codes and
 * ids are facts; a host turns them into its own sentences.
 *
 * | reason | `workspaceId` | `leafId` | `tileId` |
 * |---|---|---|---|
 * | `workspace-created` | the new workspace | – | – |
 * | `workspace-dropped` | the dropped one (an input id, may be `""`) | – | – |
 * | `workspace-renamed`, `tree-rebuilt`, `geometry-repaired` | that workspace | – | – |
 * | `leaf-rebound` | that workspace | the seat's id before | the tile |
 * | `leaf-removed`, `unknown-tile-pruned` | that workspace | the removed seat | the tile |
 * | `orphan-seated` | where it was seated | the new seat | the tile |
 * | `active-reset` | the new active workspace | – | – |
 */
export interface TilingWorkspaceSetRepairDetail {
  /** The rule that fired. */
  readonly reason: TilingWorkspaceSetRepairReason;
  /** The workspace the fix is about: an id of the input or of the result. */
  readonly workspaceId: TilingWorkspaceId;
  /** The seat the fix is about, for the seat reasons. */
  readonly leafId?: string;
  /** The tile the fix is about, for the seat reasons. */
  readonly tileId?: string;
}

/** The result of {@link repairWorkspaceSet}. */
export interface TilingWorkspaceSetRepairResult {
  /** The repaired set (the input by reference when nothing was wrong). */
  readonly set: TilingWorkspaceSet;
  /** Every rule that fired, in application order, one entry per fix. */
  readonly reasons: ReadonlyArray<TilingWorkspaceSetRepairReason>;
  /** One detail per entry of `reasons`, in the same order. */
  readonly details: ReadonlyArray<TilingWorkspaceSetRepairDetail>;
}

/**
 * The workspace-set default leaf id for a tile seated from scratch:
 * `` `leaf:${tileId}` ``. Used by {@link repairWorkspaceSet} and by the
 * renderer's `orphanTiles: "seat-in-active"`. Not exported from an entry.
 */
export function defaultWorkspaceMintLeafId(tileId: string): string {
  return `leaf:${tileId}`;
}
