import {
  normalizeStaticAxisFill,
  reassertCollapsedExtentPins,
} from "../state";
import type {
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingTileSizingSource,
} from "../types";
import { TILING_DEFAULT_COLLAPSED_EXTENT_PX } from "../types";
import { repairRatios } from "./geometry";
import { settleSubPixelPins } from "./geometry-internal";
import {
  assessIntegrityCore,
  rebuildForIntegrityFailure,
  sizedGeometry,
} from "./integrity-internal";
import type {
  AssertLayoutIntegrityOptions,
  AssessLayoutTileIntegrityOptions,
  LayoutTileIntegrityReport,
  NormalizeLayoutOptions,
  RepairLayoutOptions,
  SavedLayoutFit,
} from "./types";

function geometryNormalizeLayout(
  node: TilingLayoutNode,
  widthPx: number,
  heightPx: number,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): TilingLayoutNode {
  const collapsedExtentPx: number =
    config.collapsedExtentPx ?? TILING_DEFAULT_COLLAPSED_EXTENT_PX;
  // Pin reassert: rewrite stale collapse pins to the live
  // chrome extent before axis-fill / ratio reconcile so hydrate and settle
  // keep collapse geometry ≡ current config (see `reassertCollapsedExtentPins`).
  const pinReasserted: TilingLayoutNode = reassertCollapsedExtentPins(
    node,
    collapsedExtentPx,
  );
  const structurallyNormalized: TilingLayoutNode = settleSubPixelPins(
    normalizeStaticAxisFill(pinReasserted),
  );
  if (widthPx <= 1 || heightPx <= 1) {
    return structurallyNormalized;
  }
  return repairRatios(
    structurallyNormalized,
    widthPx,
    heightPx,
    config,
    undefined,
    tiles,
  ).tree;
}

/**
 * Tile-slot integrity report: uniqueness, expected coverage, empty/unknown
 * tileIds, collapsed ratios that create zero-width visual slots, and (when
 * container geometry is supplied) zero-area / overlapping leaves + fill slack,
 * and whether the repair at that size would change the tree
 * ({@link LayoutTileIntegrityReport.requiresRepair}, computed by running it).
 */
export function assessLayoutTileIntegrity(
  node: TilingLayoutNode,
  options: AssessLayoutTileIntegrityOptions = {},
): LayoutTileIntegrityReport {
  const core: LayoutTileIntegrityReport = assessIntegrityCore(node, options);
  const sized = sizedGeometry(options);
  if (sized == null) {
    return core;
  }
  // The repair's own answer. `normalizeLayout` assesses with `assessIntegrityCore`, never here, so this can't recurse.
  const requiresRepair: boolean = normalizeLayout(node, sized) !== node;
  return requiresRepair ? { ...core, ok: false, requiresRepair } : core;
}

/**
 * Full integrity check — same report as {@link assessLayoutTileIntegrity}.
 * Prefer this name at host commit/load gates; pass container + config when
 * geometric voids/overlaps must be detected, and whether the repair would
 * change the tree at that size.
 */
export function assertLayoutIntegrity(
  node: TilingLayoutNode,
  options: AssertLayoutIntegrityOptions = {},
): LayoutTileIntegrityReport {
  return assessLayoutTileIntegrity(node, options);
}

/**
 * True when `candidate` still hosts every tile from `expectedTileIds` exactly
 * once (no empties/dupes/extras). Used to refuse rearrange commits that would
 * persist a gap-closed / missing-tile tree.
 */
export function layoutCoversExpectedTiles(
  candidate: TilingLayoutNode,
  expectedTileIds: ReadonlyArray<string>,
): boolean {
  const report: LayoutTileIntegrityReport = assessLayoutTileIntegrity(
    candidate,
    { expectedTileIds },
  );
  return !report.requiresRebuild;
}

/**
 * Commit-time layout reconciliation. At any size: tiles are healed (a sane default tree rebuilt rather than empty,
 * duplicate, missing or unknown slots), collapse pins follow the live chrome extent, the
 * {@link normalizeStaticAxisFill} both-static filler invariant holds, and a pin under 1 px goes. At a container size,
 * each split whose ratio decides it stores the ratio placement lays it out at (its sides' floors and needs met where
 * they fit); a pin or collapse is never dropped for a size, as placement decides again at every size how far a pin
 * gives way. Only broken tiles rebuild a tree: one that doesn't fit the size (a pane under 1 px) is kept, with its
 * groups, pins and collapses, and drawn as placement lays it out there. When
 * {@link NormalizeLayoutOptions.expectedTileIds} is set, coverage is enforced against the host tile map.
 *
 * Pure and idempotent when the tree already satisfies the invariants (returns
 * the same reference). Call on every resize/rearrange gesture end, on idle
 * settle, and when hydrating a persisted layout with a known container size.
 */
export function normalizeLayout(
  node: TilingLayoutNode,
  options: NormalizeLayoutOptions,
): TilingLayoutNode {
  const widthPx: number = Math.max(0, options.containerWidthPx);
  const heightPx: number = Math.max(0, options.containerHeightPx);
  const expectedTileIds: ReadonlyArray<string> | undefined =
    options.expectedTileIds;

  let working: TilingLayoutNode = node;
  const preIntegrity: LayoutTileIntegrityReport = assessIntegrityCore(
    working,
    expectedTileIds != null ? { expectedTileIds } : {},
  );
  if (preIntegrity.requiresRebuild) {
    working = rebuildForIntegrityFailure(node, options, expectedTileIds);
  }

  // Geometry alone never replaces a tree: the geometry pass writes no tile id, so the tiles are sound from here on,
  // and a tree that doesn't fit the size (a pane under 1 px) is kept and drawn as placement lays it out there.
  return geometryNormalizeLayout(working, widthPx, heightPx, options.config, options.tiles);
}

/**
 * The one loader rule, for every helper that loads a saved tree (`createPersistedTilingLayout`,
 * `repairWorkspaceSet`'s `geometry`): tiles and structure are repaired at any size; the geometry repair at `size` is
 * kept only when its result is `ok` at that size ({@link assertLayoutIntegrity}). A tree that doesn't fit the
 * container, which is only the size of the moment, stays as it was given, by reference.
 * @internal
 */
export function fitSavedLayout(
  tree: TilingLayoutNode,
  size: SavedLayoutFit,
  tiles: { readonly expectedTileIds?: ReadonlyArray<string>; readonly fallbackLayout?: TilingLayoutNode } = {},
): TilingLayoutNode {
  const sound: TilingLayoutNode = normalizeLayout(tree, {
    containerWidthPx: 0,
    containerHeightPx: 0,
    config: size.config,
    expectedTileIds: tiles.expectedTileIds,
    fallbackLayout: tiles.fallbackLayout,
  });
  if (size.containerWidthPx <= 1 || size.containerHeightPx <= 1) {
    return sound;
  }
  // The host's fallback serves the tile step only (above). `sound` as the fallback here keeps the sized pass from
  // ever rebuilding to another tree, also when the host's own fallback has broken tiles; the repair keeps a tree
  // that doesn't fit, and the `ok` check below keeps the saved one where the fitted one isn't sound at this size.
  const fitted: TilingLayoutNode = normalizeLayout(sound, { ...size, fallbackLayout: sound });
  return fitted !== sound && assertLayoutIntegrity(fitted, size).ok ? fitted : sound;
}

/**
 * Explicit repair entry — identical to {@link normalizeLayout}. Prefer this
 * name at host load/persist gates that must never store an integrity-failing
 * tree.
 */
export function repairLayout(
  node: TilingLayoutNode,
  options: RepairLayoutOptions,
): TilingLayoutNode {
  return normalizeLayout(node, options);
}
