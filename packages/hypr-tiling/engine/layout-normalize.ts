import { decideSplit, type SplitDecision } from "@n-uf/placement/tiling";
import {
  collectLeafFootprints,
  layoutDecisions,
  layoutSplitDecisions,
  storedRatio,
  type TilingLeafFootprint,
  type TilingRect,
  type TilingSplitDecisionInputs,
} from "./leaf-geometry";
import { splitAxisDimension } from "./pane-sizing";
import { splitGutterPx } from "./fold-layout";
import { tileMinOnlyForLayout } from "./least-size";
import {
  demoteAlongAxisStatic,
  normalizeStaticAxisFill,
  paneOwnedFields,
  reassertCollapsedExtentPins,
} from "./state";
import type {
  TilingDimension,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitAxis,
  TilingTileSpec,
  TilingTileSizingSource,
} from "./types";
import { TILING_DEFAULT_COLLAPSED_EXTENT_PX } from "./types";

/**
 * Idle-period safety-net delay after the last resize/rearrange move before a
 * belt-and-suspenders {@link normalizeLayout} pass. Commit-time normalize on
 * pointerup remains the primary reconciliation path.
 */
export const LAYOUT_RECONCILE_IDLE_MS: number = 150;

/**
 * Absolute slack (px) at which a layout is treated as failing the fill
 * invariant (`|sum(extents)+gutters - container| >= threshold`).
 */
export const LAYOUT_FILL_SLACK_TOLERANCE_PX: number = 1;

/**
 * Split ratios at or beyond this distance from 0/1 are treated as collapsed
 * (zero-width visual slots). Geometry normalize clamps them; integrity assessment
 * flags them so hosts can reset when combined with missing tiles.
 */
export const LAYOUT_COLLAPSED_RATIO_EPS: number = 0.02;

/** Options for container-aware layout reconciliation. */
export interface NormalizeLayoutOptions {
  /** Viewport / root container width in CSS pixels. */
  containerWidthPx: number;
  /** Viewport / root container height in CSS pixels. */
  containerHeightPx: number;
  /** Gap / min-pane / handle geometry used by the live renderer. */
  config: TilingLayoutConfig;
  /**
   * Host tile ids that must appear exactly once across leaves. When provided,
   * {@link normalizeLayout} enforces tile uniqueness + coverage and rebuilds a
   * sane default dwindle (or {@link fallbackLayout}) on integrity failure.
   */
  expectedTileIds?: ReadonlyArray<string>;
  /**
   * Preferred replacement tree when tile integrity fails badly. Geometry-
   * normalized before return. When omitted, a right-associative horizontal
   * dwindle is built from {@link expectedTileIds}.
   */
  fallbackLayout?: TilingLayoutNode;
  /**
   * Optional live per-tile minimum/maximum bounding boxes forwarded to geometry
   * resolution (`repairRatios` stays cap-free so caps never ratchet stored
   * ratios). Never written into the returned tree.
   */
  readonly tiles?: TilingTileSizingSource;
}

/** Result of {@link assessLayoutTileIntegrity} / {@link assertLayoutIntegrity}. */
export interface LayoutTileIntegrityReport {
  /**
   * True when the tree is sound. Without a container size: tile coverage and uniqueness are sound and no split ratio
   * is collapsed ({@link hasCollapsedRatio}). With a container size and config, the check is the repair's own
   * question, and a tree is in one of three states:
   * - **`ok`**: tiles sound, no zero-area or overlapping pane, no fill slack, and {@link repairLayout} at that size
   *   would leave it as it is;
   * - **{@link requiresRepair}**: the repair at that size would change it (a ratio, a pin, a tile);
   * - **neither**, with {@link hasZeroAreaLeaf}, {@link hasOverlappingLeaves} or {@link hasFillSlack}: the tree
   *   doesn't fit that size, and the repair keeps it (it rebuilds a tree only for its tiles), as a loader does.
   */
  readonly ok: boolean;
  /**
   * True when empty, duplicate, missing or unknown tileIds are present, with or without a container size: exactly
   * the trees the repair rebuilds (the fallback, else the default dwindle). A zero-area or overlapping pane doesn't
   * set it ({@link hasZeroAreaLeaf}, {@link hasOverlappingLeaves}): the repair keeps a tree that doesn't fit a size.
   */
  readonly requiresRebuild: boolean;
  /**
   * With a container size and config: true when {@link repairLayout} at that size (without `expectedTileIds`) would
   * return a different tree. It is computed by running the repair (one tree walk and one geometry pass per call), so
   * keep checks with a size off hot paths. Without a size: false.
   */
  readonly requiresRepair: boolean;
  /** `tileId` values that appear on more than one leaf/group member. */
  readonly duplicateTileIds: ReadonlyArray<string>;
  /** Expected ids absent from the tree (only when `expectedTileIds` given). */
  readonly missingTileIds: ReadonlyArray<string>;
  /** Leaf tileIds not in `expectedTileIds` (only when that list is given). */
  readonly unknownTileIds: ReadonlyArray<string>;
  /** True when any leaf has an empty `tileId`. */
  readonly hasEmptyTileId: boolean;
  /**
   * True when any dwindle split ratio is collapsed near 0 or 1 ({@link LAYOUT_COLLAPSED_RATIO_EPS}). It counts towards
   * {@link ok} only when no container size is given; with one, the repair's own answer ({@link requiresRepair}) does.
   */
  readonly hasCollapsedRatio: boolean;
  /**
   * True when computed leaf geometry includes a pane under 1 px (the tree doesn't fit the size). Only set when
   * geometry options are given; it makes {@link ok} false, and the repair keeps the tree.
   */
  readonly hasZeroAreaLeaf: boolean;
  /**
   * True when any two leaf footprints overlap in computed geometry (bleed).
   * Only set when geometry options given.
   */
  readonly hasOverlappingLeaves: boolean;
  /**
   * True when fill slack exceeds {@link LAYOUT_FILL_SLACK_TOLERANCE_PX}.
   * Only set when geometry options given.
   */
  readonly hasFillSlack: boolean;
}

/** Options for {@link assessLayoutTileIntegrity}. */
export interface AssessLayoutTileIntegrityOptions {
  expectedTileIds?: ReadonlyArray<string>;
  /**
   * When provided with a positive container size, also assess geometric
   * integrity (zero-area leaves, overlapping footprints, fill slack).
   */
  containerWidthPx?: number;
  containerHeightPx?: number;
  config?: TilingLayoutConfig;
  /**
   * Optional live per-tile minimum/maximum bounding boxes forwarded to geometry
   * checks and repair assessment.
   */
  readonly tiles?: TilingTileSizingSource;
}

/**
 * Options for {@link assertLayoutIntegrity} — tile coverage plus optional
 * container-aware geometry checks.
 */
export type AssertLayoutIntegrityOptions = AssessLayoutTileIntegrityOptions;

/** Options for {@link repairLayout} (same as {@link NormalizeLayoutOptions}). */
export type RepairLayoutOptions = NormalizeLayoutOptions;

/**
 * The ratio the repair keeps on a binary split whose ratio does not decide it at this size: the ratio the layout
 * reads ({@link storedRatio}), so the split comes back where it was once its ratio decides again. Only a ratio
 * that is not a number at all becomes 0.5, the ratio placement lays it out at.
 */
function keptRatio(value: unknown): number {
  const ratio: number = storedRatio(value);
  return Number.isNaN(ratio) ? 0.5 : ratio;
}

/**
 * Unit-interval clamp for a master split's stored ratio, as placement's master clamp reads it: anything that is not a
 * finite number is 0.5.
 */
function clampStoredRatio(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.5;
  }
  return Math.min(Math.max(value, 0), 1);
}

/**
 * Rule 4: a pin under 1 px (along the split, or across it on a pane that isn't collapsed) carries nothing worth
 * keeping and draws a pane under 1 px, so it goes, at any size. Returns the child without it, or null.
 */
function dropSubPixelPins(child: TilingLayoutNode, axis: TilingSplitAxis): TilingLayoutNode | null {
  const crossAxis: TilingSplitAxis = axis === "horizontal" ? "vertical" : "horizontal";
  const subPixel = (along: TilingSplitAxis): boolean => {
    const dimension: TilingDimension = splitAxisDimension(along);
    const pinPx: number | undefined = dimension === "width" ? child.sizing?.widthPx : child.sizing?.heightPx;
    return child.sizing?.[dimension] === "static" && pinPx != null && Number.isFinite(pinPx) && pinPx > 0 && pinPx < 1;
  };
  if (subPixel(axis)) {
    return demoteAlongAxisStatic(child, axis);
  }
  if (!(child.kind === "leaf" && child.collapsed === true) && subPixel(crossAxis)) {
    return demoteAlongAxisStatic(child, crossAxis);
  }
  return null;
}

/**
 * The size-free settle: rule 4 ({@link dropSubPixelPins}) on every child of a binary split, the same reference where
 * nothing goes. With two pinned siblings neither of which is collapsed (`normalizeStaticAxisFill`) it is the only way
 * the repair drops a pin: how far
 * a pin gives way at a size is placement's decision, made again at every size, so no pin or collapse is lost to a size.
 * A master split's subtree is not drawn by its splits, so it is left as it is.
 */
function settleSubPixelPins(node: TilingLayoutNode): TilingLayoutNode {
  if (node.kind !== "split" || node.layoutMode === "master") {
    return node;
  }
  const settle = (child: TilingLayoutNode): TilingLayoutNode => {
    let current: TilingLayoutNode = child;
    for (let dropped = dropSubPixelPins(current, node.axis); dropped != null; dropped = dropSubPixelPins(current, node.axis)) {
      current = dropped;
    }
    return settleSubPixelPins(current);
  };
  const first: TilingLayoutNode = settle(node.first);
  const second: TilingLayoutNode = settle(node.second);
  return first === node.first && second === node.second ? node : { ...node, first, second };
}

/** The number of split levels of `node`: 0 for a pane, else 1 and the deeper of its two sides. @internal */
export function splitDepth(node: TilingLayoutNode): number {
  return node.kind === "split" ? 1 + Math.max(splitDepth(node.first), splitDepth(node.second)) : 0;
}

/**
 * The repair's ratios at a size, from placement's layout of the settled tree ({@link layoutDecisions}). The repair is
 * hypr-tiling's own: it stores the ratio in effect where a ratio decides. Exactly, per split:
 * - where a ratio decides it (the ratio step, or a squeeze with a divider) it stores the ratio in effect of the
 *   **stored** ratio in the box the repaired tree draws that split in (placement's `decideSplit` on the box and the
 *   sides the layout read), so a repaired tree is drawn at its stored ratios (P4);
 * - any other split (a fixed or kept length decides it, or it has no room) keeps its stored ratio to the bit (in the
 *   unit interval), so a pin that gives way and comes back finds its neighbour's ratio as the user left it.
 * A master split keeps its ratio in the unit interval. Nothing else changes: the same reference where no ratio does.
 *
 * Every pass starts from the stored ratios, never from what the last pass wrote, so the repair does not ratchet: a
 * ratio is never the effect of an effect. A split's box depends only on the splits above it, so the pass that has the
 * ratios above right gets it right: the passes needed are at most the tree's depth (`splitDepth`), the bound.
 * @internal
 */
export function repairRatios(
  node: TilingLayoutNode,
  widthPx: number,
  heightPx: number,
  config: TilingLayoutConfig,
  bound: number = splitDepth(node),
  tiles?: TilingTileSizingSource,
): { readonly tree: TilingLayoutNode; readonly passes: number } {
  const container: TilingRect = { x: 0, y: 0, width: widthPx, height: heightPx };
  // Anti-ratcheting rule: strip `maxBBoxPx` so ratio repair runs with `need` and `net` only (no `max`),
  // preventing wide -> normalize -> narrow cycles from baking cap-clamped ratios into stored splits.
  const capFreeTiles: TilingTileSizingSource | undefined = tileMinOnlyForLayout(node, tiles);
  /**
   * `current` (the tree with some ratios written, the same shape as `original`) with each split's ratio set from its
   * own layout: the ratio in effect of the stored ratio of `original` in its box where a ratio decides it, else that
   * stored ratio.
   */
  const write = (original: TilingLayoutNode, current: TilingLayoutNode, decisions: ReadonlyMap<string, TilingSplitDecisionInputs>): TilingLayoutNode => {
    if (current.kind !== "split" || original.kind !== "split") {
      return current;
    }
    if (current.layoutMode === "master") {
      const ratio: number = clampStoredRatio(current.ratio);
      return ratio === current.ratio ? current : { ...current, ratio };
    }
    const decided: TilingSplitDecisionInputs | undefined = decisions.get(current.id);
    // A repeated split id keeps the one laid out last: only the node the decision was made for reads it.
    const byRatio: boolean =
      decided != null &&
      decided.split === current &&
      (decided.geometry.step === "ratio" || (decided.geometry.step === "squeezed" && decided.geometry.divider != null));
    const stored: number = keptRatio(original.ratio);
    let ratio: number = stored;
    if (byRatio) {
      const { geometry, a, b } = decided as TilingSplitDecisionInputs;
      const extentPx: number = current.axis === "horizontal" ? geometry.rect.width : geometry.rect.height;
      ratio = decideSplit(extentPx, splitGutterPx(current, config), stored, a, b).ratio;
    }
    const first: TilingLayoutNode = write(original.first, current.first, decisions);
    const second: TilingLayoutNode = write(original.second, current.second, decisions);
    return ratio === current.ratio && first === current.first && second === current.second
      ? current
      : { ...current, ratio, first, second };
  };
  // A ratio is written only where the returned tree's own layout reads it. The ratios written from one layout move
  // the boxes of the splits below, so a split that read its ratio there may have no room (or a pin deciding it) in
  // the returned tree: its ratio goes back to the stored one, which nothing reads. The tree is laid out again until
  // no ratio moves, at most `bound` times: the splits at level k are right after pass k.
  let current: TilingLayoutNode = node;
  let passes: number = 0;
  while (passes < bound) {
    const next: TilingLayoutNode = write(node, current, layoutDecisions(current, container, config, capFreeTiles));
    passes += 1;
    if (next === current) {
      break;
    }
    current = next;
  }
  return { tree: current, passes };
}

function normalizeLayoutNode(
  node: TilingLayoutNode,
  widthPx: number,
  heightPx: number,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): TilingLayoutNode {
  return repairRatios(node, widthPx, heightPx, config, undefined, tiles).tree;
}

function collectTileIds(node: TilingLayoutNode, out: string[]): void {
  if (node.kind === "leaf") {
    out.push(node.tileId);
    return;
  }
  if (node.kind === "group") {
    for (const member of node.members) {
      out.push(member.tileId);
    }
    return;
  }
  collectTileIds(node.first, out);
  collectTileIds(node.second, out);
}

function hasCollapsedRatioSplit(node: TilingLayoutNode): boolean {
  if (node.kind === "leaf" || node.kind === "group") {
    return false;
  }
  if (node.layoutMode !== "master") {
    const ratio: number = node.ratio;
    if (
      !Number.isFinite(ratio) ||
      ratio <= LAYOUT_COLLAPSED_RATIO_EPS ||
      ratio >= 1 - LAYOUT_COLLAPSED_RATIO_EPS
    ) {
      return true;
    }
  }
  return hasCollapsedRatioSplit(node.first) || hasCollapsedRatioSplit(node.second);
}

const GEOMETRY_OVERLAP_EPS_PX: number = 0.5;
/**
 * A pane narrower than this is zero-area: 1 px, less a float tolerance, so a pane placement lands at a 1 px floor
 * (which can come out a hair under 1 after the ratio round trip) is not taken for an empty slot.
 */
const GEOMETRY_ZERO_AREA_EPS_PX: number = 1 - 1e-6;

function footprintsOverlap(
  a: TilingLeafFootprint,
  b: TilingLeafFootprint,
): boolean {
  const aRight: number = a.left + a.width;
  const aBottom: number = a.top + a.height;
  const bRight: number = b.left + b.width;
  const bBottom: number = b.top + b.height;
  const overlapW: number =
    Math.min(aRight, bRight) - Math.max(a.left, b.left);
  const overlapH: number =
    Math.min(aBottom, bBottom) - Math.max(a.top, b.top);
  return overlapW > GEOMETRY_OVERLAP_EPS_PX && overlapH > GEOMETRY_OVERLAP_EPS_PX;
}

function assessGeometryIntegrity(
  node: TilingLayoutNode,
  widthPx: number,
  heightPx: number,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): {
  hasZeroAreaLeaf: boolean;
  hasOverlappingLeaves: boolean;
  hasFillSlack: boolean;
} {
  if (widthPx <= 1 || heightPx <= 1) {
    return {
      hasZeroAreaLeaf: false,
      hasOverlappingLeaves: false,
      hasFillSlack: false,
    };
  }
  const footprints: ReadonlyArray<TilingLeafFootprint> = collectLeafFootprints(
    node,
    0,
    0,
    widthPx,
    heightPx,
    config,
    tiles,
  );
  let hasZeroAreaLeaf: boolean = false;
  for (const footprint of footprints) {
    if (
      footprint.width < GEOMETRY_ZERO_AREA_EPS_PX ||
      footprint.height < GEOMETRY_ZERO_AREA_EPS_PX
    ) {
      hasZeroAreaLeaf = true;
      break;
    }
  }
  let hasOverlappingLeaves: boolean = false;
  for (let i = 0; i < footprints.length && !hasOverlappingLeaves; i += 1) {
    const a: TilingLeafFootprint = footprints[i]!;
    if (a.width < GEOMETRY_ZERO_AREA_EPS_PX || a.height < GEOMETRY_ZERO_AREA_EPS_PX) {
      continue;
    }
    for (let j = i + 1; j < footprints.length; j += 1) {
      const b: TilingLeafFootprint = footprints[j]!;
      if (
        b.width < GEOMETRY_ZERO_AREA_EPS_PX ||
        b.height < GEOMETRY_ZERO_AREA_EPS_PX
      ) {
        continue;
      }
      if (footprintsOverlap(a, b)) {
        hasOverlappingLeaves = true;
        break;
      }
    }
  }
  const slackPx: number = measureLayoutFillSlackPx(node, {
    containerWidthPx: widthPx,
    containerHeightPx: heightPx,
    config,
    ...(tiles != null ? { tiles } : {}),
  });
  return {
    hasZeroAreaLeaf,
    hasOverlappingLeaves,
    hasFillSlack: slackPx >= LAYOUT_FILL_SLACK_TOLERANCE_PX,
  };
}

/**
 * The integrity report without {@link LayoutTileIntegrityReport.requiresRepair} (always false here): what the repair
 * itself assesses with, so the public check, which runs the repair, never recurses.
 */
function assessIntegrityCore(
  node: TilingLayoutNode,
  options: AssessLayoutTileIntegrityOptions,
): LayoutTileIntegrityReport {
  const tileIds: string[] = [];
  collectTileIds(node, tileIds);

  const counts = new Map<string, number>();
  let hasEmptyTileId: boolean = false;
  for (const tileId of tileIds) {
    if (tileId.length === 0) {
      hasEmptyTileId = true;
      continue;
    }
    counts.set(tileId, (counts.get(tileId) ?? 0) + 1);
  }

  const duplicateTileIds: string[] = [];
  for (const [tileId, count] of counts) {
    if (count > 1) {
      duplicateTileIds.push(tileId);
    }
  }
  duplicateTileIds.sort();

  const expected: ReadonlyArray<string> | undefined = options.expectedTileIds;
  const missingTileIds: string[] = [];
  const unknownTileIds: string[] = [];
  if (expected != null) {
    const expectedSet = new Set(expected);
    const present = new Set(
      tileIds.filter((tileId: string): boolean => tileId.length > 0),
    );
    for (const tileId of expected) {
      if (!present.has(tileId)) {
        missingTileIds.push(tileId);
      }
    }
    for (const tileId of present) {
      if (!expectedSet.has(tileId)) {
        unknownTileIds.push(tileId);
      }
    }
    unknownTileIds.sort();
  }

  const hasCollapsedRatio: boolean = hasCollapsedRatioSplit(node);

  let hasZeroAreaLeaf: boolean = false;
  let hasOverlappingLeaves: boolean = false;
  let hasFillSlack: boolean = false;
  const widthPx: number | undefined = options.containerWidthPx;
  const heightPx: number | undefined = options.containerHeightPx;
  const config: TilingLayoutConfig | undefined = options.config;
  if (
    widthPx != null &&
    heightPx != null &&
    config != null &&
    widthPx > 1 &&
    heightPx > 1
  ) {
    const geometry = assessGeometryIntegrity(node, widthPx, heightPx, config, options.tiles);
    hasZeroAreaLeaf = geometry.hasZeroAreaLeaf;
    hasOverlappingLeaves = geometry.hasOverlappingLeaves;
    hasFillSlack = geometry.hasFillSlack;
  }

  const tileSlotBroken: boolean =
    hasEmptyTileId ||
    duplicateTileIds.length > 0 ||
    missingTileIds.length > 0 ||
    unknownTileIds.length > 0;
  // The repair rebuilds a tree for its tiles only. A zero-area or overlapping pane (the tree doesn't fit this size)
  // makes it not `ok`, and the repair keeps it.
  const requiresRebuild: boolean = tileSlotBroken;
  const withSize: boolean = sizedGeometry(options) != null;

  return {
    ok: withSize
      ? !requiresRebuild && !hasZeroAreaLeaf && !hasOverlappingLeaves && !hasFillSlack
      : !requiresRebuild && !hasCollapsedRatio,
    requiresRebuild,
    requiresRepair: false,
    duplicateTileIds,
    missingTileIds,
    unknownTileIds,
    hasEmptyTileId,
    hasCollapsedRatio,
    hasZeroAreaLeaf,
    hasOverlappingLeaves,
    hasFillSlack,
  };
}

/** The container size and config of an assessment, when both are given and the size is above 1 px. */
function sizedGeometry(
  options: AssessLayoutTileIntegrityOptions,
): {
  containerWidthPx: number;
  containerHeightPx: number;
  config: TilingLayoutConfig;
  readonly tiles?: TilingTileSizingSource;
} | null {
  const { containerWidthPx, containerHeightPx, config, tiles } = options;
  return containerWidthPx != null && containerHeightPx != null && config != null && containerWidthPx > 1 && containerHeightPx > 1
    ? { containerWidthPx, containerHeightPx, config, ...(tiles != null ? { tiles } : {}) }
    : null;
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
  return normalizeLayoutNode(
    structurallyNormalized,
    widthPx,
    heightPx,
    config,
    tiles,
  );
}

function uniquePresentTileIds(node: TilingLayoutNode): string[] {
  const tileIds: string[] = [];
  collectTileIds(node, tileIds);
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const tileId of tileIds) {
    if (tileId.length === 0 || seen.has(tileId)) {
      continue;
    }
    seen.add(tileId);
    unique.push(tileId);
  }
  return unique;
}

function rebuildForIntegrityFailure(
  source: TilingLayoutNode,
  options: NormalizeLayoutOptions,
  expectedTileIds: ReadonlyArray<string> | undefined,
): TilingLayoutNode {
  if (options.fallbackLayout != null) {
    return options.fallbackLayout;
  }
  const rebuildIds: ReadonlyArray<string> =
    expectedTileIds != null && expectedTileIds.length > 0
      ? expectedTileIds
      : uniquePresentTileIds(source);
  if (rebuildIds.length === 0) {
    return source;
  }
  return preserveLeafSizingByTileId(
    source,
    buildDefaultDwindleLayout(rebuildIds),
  );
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

/** A container size and the config the geometry reads, for {@link fitSavedLayout}. @internal */
export interface SavedLayoutFit {
  readonly config: TilingLayoutConfig;
  readonly containerWidthPx: number;
  readonly containerHeightPx: number;
  readonly tiles?: TilingTileSizingSource;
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

function findLeafByTileId(
  node: TilingLayoutNode,
  tileId: string,
): TilingLeafNode | null {
  if (node.kind === "leaf") {
    return node.tileId === tileId ? node : null;
  }
  if (node.kind === "group") {
    return node.members.find((member) => member.tileId === tileId) ?? null;
  }
  return (
    findLeafByTileId(node.first, tileId) ?? findLeafByTileId(node.second, tileId)
  );
}

/**
 * A rebuilt leaf keeps everything its pane owns ({@link paneOwnedFields}: its sizing, floors, resize floor and collapse;
 * every field but the leaf's identity), so a field added to the leaf later is kept too. The collapse pin is re-pinned
 * to the axis of its new parent by `normalizeStaticAxisFill`.
 */
function withPriorState(leaf: TilingLeafNode, source: TilingLayoutNode): TilingLeafNode {
  const prior: TilingLeafNode | null = findLeafByTileId(source, leaf.tileId);
  if (prior == null) {
    return leaf;
  }
  const owned: Partial<TilingLeafNode> = paneOwnedFields(prior);
  return Object.keys(owned).length === 0 ? leaf : { ...leaf, ...owned };
}

function preserveLeafSizingByTileId(
  source: TilingLayoutNode,
  target: TilingLayoutNode,
): TilingLayoutNode {
  if (target.kind === "leaf") {
    return withPriorState(target, source);
  }
  if (target.kind === "group") {
    return {
      ...target,
      members: target.members.map((member: TilingLeafNode): TilingLeafNode => withPriorState(member, source)),
    };
  }
  return {
    ...target,
    first: preserveLeafSizingByTileId(source, target.first),
    second: preserveLeafSizingByTileId(source, target.second),
  };
}

/**
 * Largest absolute fill slack across the tree: per binary split, as placement decides it in its box
 * (`decideSplit` with the sides of one placement layout, {@link layoutDecisions}), `|first + second + gutter − box|`
 * along the split. Placement fills every box its gutter fits, so the slack is above 0 only in a box narrower than
 * its gutter (both sides 0, the gutter not drawn whole). Two kept lengths (two collapsed panes) leave the room
 * between them empty on purpose: that split isn't measured. A master split's slots are laid out flat and aren't
 * measured either. Values `>= {@link LAYOUT_FILL_SLACK_TOLERANCE_PX}` count as fill slack.
 */
export function measureLayoutFillSlackPx(
  node: TilingLayoutNode,
  options: NormalizeLayoutOptions,
): number {
  const widthPx: number = Math.max(0, options.containerWidthPx);
  const heightPx: number = Math.max(0, options.containerHeightPx);
  if (widthPx <= 1 || heightPx <= 1) {
    return 0;
  }
  let maxSlackPx: number = 0;
  const box: TilingRect = { x: 0, y: 0, width: widthPx, height: heightPx };
  const laid: ReadonlyMap<string, SplitDecision> = layoutSplitDecisions(node, box, options.config, options.tiles);
  for (const { split, geometry, a, b } of layoutDecisions(node, box, options.config, options.tiles).values()) {
    if (a.fixed?.keep === true && b.fixed?.keep === true) {
      continue;
    }
    const decided: SplitDecision | undefined = laid.get(split.id);
    if (decided == null) continue;
    const extentPx: number = split.axis === "horizontal" ? geometry.rect.width : geometry.rect.height;
    const gutterPx: number = splitGutterPx(split, options.config);
    maxSlackPx = Math.max(maxSlackPx, Math.abs(decided.a + decided.b + gutterPx - extentPx));
  }
  return maxSlackPx;
}
