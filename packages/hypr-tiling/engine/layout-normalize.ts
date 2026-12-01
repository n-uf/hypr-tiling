import { collectLeafFootprints, resolveLayoutGeometry, type TilingLeafFootprint } from "./leaf-geometry";
import {
  clampByMinSize,
  isStaticAlongSplitAxis,
  resolveRatioSafetyBounds,
  resolveStaticAlongExtents,
  splitAxisDimension,
  splitBoundaryGutterPx,
} from "./pane-sizing";
import {
  resizeRules,
  resolveSplitSideFloors,
  splitGutterPx,
  subtreeNeedPx,
  zeroFreeRules,
} from "./split-fit";
import {
  demoteAlongAxisStatic,
  normalizeStaticAxisFill,
  reassertCollapsedExtentPins,
} from "./state";
import type {
  TilingDimension,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitAxis,
  TilingSplitNode,
  TilingTile,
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
   *   doesn't fit that size and the repair leaves its geometry alone (a loader keeps such a tree as saved).
   */
  readonly ok: boolean;
  /**
   * True when empty/duplicate/missing/unknown tileIds, or a zero-area / overlapping pane, are present. Tile breaks
   * are rebuilt by the repair (the fallback, else the default dwindle); a zero-area or overlapping pane only where
   * the rebuilt tree has neither.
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
   * True when computed leaf geometry includes a zero-area leaf while the tree
   * still hosts tiles (empty visual slot). Only set when geometry options given.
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
}

/**
 * Options for {@link assertLayoutIntegrity} — tile coverage plus optional
 * container-aware geometry checks.
 */
export type AssertLayoutIntegrityOptions = AssessLayoutTileIntegrityOptions;

/** Options for {@link repairLayout} (same as {@link NormalizeLayoutOptions}). */
export type RepairLayoutOptions = NormalizeLayoutOptions;

function alongAxisPinPx(node: TilingLayoutNode, axis: TilingSplitAxis): number | null {
  const dimension: TilingDimension = splitAxisDimension(axis);
  const pinPx: number | undefined =
    dimension === "width" ? node.sizing?.widthPx : node.sizing?.heightPx;
  if (pinPx == null || !Number.isFinite(pinPx) || pinPx <= 0) {
    return null;
  }
  return pinPx;
}

/**
 * Unit-interval clamp for ratios normalize keeps on the tree.
 * Soft 5%/95% used to live here and silently undid chrome-floor size-outs after
 * {@link clampByMinSize} had already neutralized the safety net — keep only the
 * unit interval; per-side floors remain {@link clampByMinSize}'s job.
 */
function clampStoredRatio(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.5;
  }
  return Math.min(Math.max(value, 0), 1);
}

interface SplitAxisExtents {
  firstPx: number;
  secondPx: number;
  gutterPx: number;
  ratio: number;
  first: TilingLayoutNode;
  second: TilingLayoutNode;
}

/**
 * Judge one binary split in `containerPx` along its axis, as placement lays it out: the children's extents and the
 * ratio in effect. With `settle` (the repair) the children are settled first: pins under 1 px go (rule 4), and a pin
 * that starves its sibling goes where that restores a fit (rule 2); a collapse is never undone. Without it (the
 * fill-slack walk) the split is judged as it is. The one judgement every reader of a split's extents uses.
 */
function judgeSplit(
  node: TilingSplitNode,
  containerPx: number,
  config: TilingLayoutConfig,
  settle: boolean,
): SplitAxisExtents {
  const resolvedGapPx: number = node.gapPx ?? config.gapPx;
  const gutterPx: number = splitBoundaryGutterPx(resolvedGapPx, config.handleSizePx);

  let first: TilingLayoutNode = node.first;
  let second: TilingLayoutNode = node.second;

  if (settle) {
    // Each step drops a pin and leaves every need as it was (a need never counts a droppable pin), so the loop ends
    // and a second repair meets the split settled. The structural rule (two pinned siblings) runs before this, size
    // free, in `normalizeStaticAxisFill`; nothing below can create such a pair.
    for (;;) {
      const tiny: TilingLayoutNode | null = dropSubPixelPins(first, node.axis);
      if (tiny != null) {
        first = tiny;
        continue;
      }
      const tinySecond: TilingLayoutNode | null = dropSubPixelPins(second, node.axis);
      if (tinySecond != null) {
        second = tinySecond;
        continue;
      }
      const yielded: { first: TilingLayoutNode; second: TilingLayoutNode } | null = yieldStarvingPin(
        node,
        first,
        second,
        containerPx,
        config,
      );
      if (yielded != null) {
        first = yielded.first;
        second = yielded.second;
        continue;
      }
      break;
    }
  }

  // The branch, as placement lays the split out (`sizingSplitOptions`' `fixed`): two collapsed panes each keep their
  // own pin (the collapse void); otherwise the first child with a pin placement honours takes it and the other side
  // gets the rest; a static child with no usable pin is content-sized; otherwise the ratio, clamped between the two
  // sides' needs.
  if (isCollapseVoid(first, second, node.axis)) {
    return {
      firstPx: alongAxisPinPx(first, node.axis) as number,
      secondPx: alongAxisPinPx(second, node.axis) as number,
      gutterPx,
      ratio: clampStoredRatio(node.ratio),
      first,
      second,
    };
  }
  const firstPin: number | null = honouredPinPx(first, node.axis, containerPx, gutterPx);
  const secondPin: number | null = firstPin == null ? honouredPinPx(second, node.axis, containerPx, gutterPx) : null;
  if (firstPin != null || secondPin != null) {
    const extents = resolveStaticAlongExtents(
      containerPx,
      (firstPin ?? secondPin) as number,
      firstPin != null,
      resolvedGapPx,
      config.handleSizePx,
    ) as { firstPx: number; secondPx: number; gutterPx: number };
    return { ...extents, ratio: clampStoredRatio(node.ratio), first, second };
  }
  const firstStatic: boolean = isStaticAlongSplitAxis(first, node.axis) && alongAxisPinPx(first, node.axis) == null;
  const secondStatic: boolean = isStaticAlongSplitAxis(second, node.axis) && alongAxisPinPx(second, node.axis) == null;
  if (firstStatic !== secondStatic) {
    // Static without a usable pin → content-sized at runtime; keep the declaration and give the flexible sibling the
    // full remainder for nested recursion.
    const flexiblePx: number = Math.max(0, containerPx - gutterPx);
    return {
      firstPx: firstStatic ? 0 : flexiblePx,
      secondPx: firstStatic ? flexiblePx : 0,
      gutterPx,
      ratio: clampStoredRatio(node.ratio),
      first,
      second,
    };
  }

  const floors = resolveSplitSideFloors({ ...node, first, second }, config);
  const ratio: number = clampByMinSize(
    node.ratio,
    containerPx,
    gutterPx,
    floors.first.floorPx,
    floors.second.floorPx,
    resolveRatioSafetyBounds(floors.first, floors.second),
  );
  const halfGutter: number = gutterPx / 2;
  const firstPx: number = Math.max(0, containerPx * ratio - halfGutter);
  const secondPx: number = Math.max(0, containerPx * (1 - ratio) - halfGutter);
  return { firstPx, secondPx, gutterPx, ratio, first, second };
}

/** Two collapsed leaves, both static along the split with a usable pin: each keeps its own (the collapse void). */
function isCollapseVoid(first: TilingLayoutNode, second: TilingLayoutNode, axis: TilingSplitAxis): boolean {
  return (
    first.kind === "leaf" &&
    first.collapsed === true &&
    second.kind === "leaf" &&
    second.collapsed === true &&
    isStaticAlongSplitAxis(first, axis) &&
    isStaticAlongSplitAxis(second, axis) &&
    alongAxisPinPx(first, axis) != null &&
    alongAxisPinPx(second, axis) != null
  );
}

/** A child's along pin when placement honours it (1 px or more, and with the gutter less than the extent), or null. */
function honouredPinPx(child: TilingLayoutNode, axis: TilingSplitAxis, containerPx: number, gutterPx: number): number | null {
  if (!isStaticAlongSplitAxis(child, axis)) {
    return null;
  }
  const pinPx: number | null = alongAxisPinPx(child, axis);
  return pinPx != null && pinPx >= 1 && pinPx + gutterPx < containerPx ? pinPx : null;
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
 * Rule 2, a STAND-IN for placement (placement item "a fixed side yields to its sibling's need"): placement honours a
 * pin that fits with the gutter even when it leaves its sibling under its need. The repair drops such a pin (never a
 * collapse) only where that restores a fit: the sibling's floors if they can be restored, else its zero-free need
 * (every pane at 2 px). Otherwise the pin stays. The canary `placement honours a pin over a starved sibling` goes red
 * when placement changes; then this goes, and the pin is laid out by its ratio until the room comes back.
 */
function yieldStarvingPin(
  split: TilingSplitNode,
  first: TilingLayoutNode,
  second: TilingLayoutNode,
  containerPx: number,
  config: TilingLayoutConfig,
): { first: TilingLayoutNode; second: TilingLayoutNode } | null {
  const gutterPx: number = splitGutterPx(split, config);
  const firstPin: number | null = honouredPinPx(first, split.axis, containerPx, gutterPx);
  const pinnedIsFirst: boolean = firstPin != null;
  const pinned: TilingLayoutNode = pinnedIsFirst ? first : second;
  const pinPx: number | null = firstPin ?? honouredPinPx(second, split.axis, containerPx, gutterPx);
  if (pinPx == null || (pinned.kind === "leaf" && pinned.collapsed === true)) {
    return null;
  }
  const sibling: TilingLayoutNode = pinnedIsFirst ? second : first;
  const dimension: TilingDimension = splitAxisDimension(split.axis);
  const yielded: TilingLayoutNode = demoteAlongAxisStatic(pinned, split.axis);
  const result = pinnedIsFirst ? { first: yielded, second } : { first, second: yielded };
  for (const rules of [resizeRules(config), zeroFreeRules(config)]) {
    const siblingNeedPx: number = subtreeNeedPx(sibling, dimension, split, rules);
    if (pinPx + gutterPx + siblingNeedPx <= containerPx) {
      return null; // the pin leaves its sibling what it needs at this level: keep it
    }
    const withoutPx: number =
      subtreeNeedPx(yielded, dimension, split, rules) + siblingNeedPx;
    if (withoutPx <= containerPx - gutterPx) {
      return result;
    }
  }
  return null;
}

function normalizeLayoutNode(
  node: TilingLayoutNode,
  widthPx: number,
  heightPx: number,
  config: TilingLayoutConfig,
): TilingLayoutNode {
  if (node.kind === "leaf") {
    return node;
  }

  if (node.kind === "group") {
    return node;
  }

  // A master split's slots are laid out flat by placement (master and stack, its own 5–95 % clamp): the ratios and
  // pins of the splits under it are not drawn, so the repair leaves that subtree as it is and only keeps the master
  // ratio in the unit interval.
  if (node.layoutMode === "master") {
    const ratio: number = clampStoredRatio(node.ratio);
    return ratio === node.ratio ? node : { ...node, ratio };
  }

  const axisContainerPx: number = node.axis === "horizontal" ? widthPx : heightPx;
  const reconciled: SplitAxisExtents = judgeSplit(
    node,
    axisContainerPx,
    config,
    true,
  );

  const firstWidth: number =
    node.axis === "horizontal" ? reconciled.firstPx : widthPx;
  const firstHeight: number =
    node.axis === "horizontal" ? heightPx : reconciled.firstPx;
  const secondWidth: number =
    node.axis === "horizontal" ? reconciled.secondPx : widthPx;
  const secondHeight: number =
    node.axis === "horizontal" ? heightPx : reconciled.secondPx;

  // Content-sized static without pin: recurse with the parent extent so nested
  // pins still fit-guard against a real container (0 would demote everything).
  const nestedFirstWidth: number = firstWidth > 0 ? firstWidth : widthPx;
  const nestedFirstHeight: number = firstHeight > 0 ? firstHeight : heightPx;
  const nestedSecondWidth: number = secondWidth > 0 ? secondWidth : widthPx;
  const nestedSecondHeight: number = secondHeight > 0 ? secondHeight : heightPx;

  const first: TilingLayoutNode = normalizeLayoutNode(
    reconciled.first,
    nestedFirstWidth,
    nestedFirstHeight,
    config,
  );
  const second: TilingLayoutNode = normalizeLayoutNode(
    reconciled.second,
    nestedSecondWidth,
    nestedSecondHeight,
    config,
  );

  if (
    reconciled.ratio === node.ratio &&
    first === node.first &&
    second === node.second
  ) {
    return node;
  }

  return {
    ...node,
    ratio: reconciled.ratio,
    first,
    second,
  };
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
const GEOMETRY_ZERO_AREA_EPS_PX: number = 1;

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
    const geometry = assessGeometryIntegrity(node, widthPx, heightPx, config);
    hasZeroAreaLeaf = geometry.hasZeroAreaLeaf;
    hasOverlappingLeaves = geometry.hasOverlappingLeaves;
    hasFillSlack = geometry.hasFillSlack;
  }

  const tileSlotBroken: boolean =
    hasEmptyTileId ||
    duplicateTileIds.length > 0 ||
    missingTileIds.length > 0 ||
    unknownTileIds.length > 0;
  // Zero-area / overlap are hard integrity failures (void / bleed).
  const requiresRebuild: boolean =
    tileSlotBroken || hasZeroAreaLeaf || hasOverlappingLeaves;
  const withSize: boolean = sizedGeometry(options) != null;

  return {
    ok: withSize ? !requiresRebuild && !hasFillSlack : !requiresRebuild && !hasCollapsedRatio,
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
): { containerWidthPx: number; containerHeightPx: number; config: TilingLayoutConfig } | null {
  const { containerWidthPx, containerHeightPx, config } = options;
  return containerWidthPx != null && containerHeightPx != null && config != null && containerWidthPx > 1 && containerHeightPx > 1
    ? { containerWidthPx, containerHeightPx, config }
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
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>,
): ReadonlyArray<string> {
  if (!(tiles instanceof Map) && Array.isArray(tiles)) {
    return tiles.map((tile: TilingTile): string => tile.id);
  }
  const byId = tiles as ReadonlyMap<string, TilingTile>;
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
  const structurallyNormalized: TilingLayoutNode =
    normalizeStaticAxisFill(pinReasserted);
  if (widthPx <= 1 || heightPx <= 1) {
    return structurallyNormalized;
  }
  return normalizeLayoutNode(
    structurallyNormalized,
    widthPx,
    heightPx,
    config,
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
 * Commit-time layout reconciliation: demote unfit static pins, clamp split
 * ratios against min-pane + full gutters, enforce the
 * {@link normalizeStaticAxisFill} both-static filler invariant so
 * panes+gutters fill the container, and heal tile-slot / geometric integrity
 * failures by rebuilding a sane default tree rather than leaving empty/void /
 * overlapping slots. When {@link NormalizeLayoutOptions.expectedTileIds} is
 * set, coverage is enforced against the host tile map.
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

  let healed: TilingLayoutNode = geometryNormalizeLayout(
    working,
    widthPx,
    heightPx,
    options.config,
  );
  healed = dropHarmfulCrossPins(healed, widthPx, heightPx, options.config);

  // Post-geometry gate. A tile break left after the geometry is rebuilt, as before. A zero-area or overlapping pane
  // alone is rebuilt only when the rebuilt tree (the fallback, else the default dwindle) has neither: replacing the
  // user's tree by one that doesn't fit either gains nothing.
  const geometryOptions = {
    expectedTileIds,
    containerWidthPx: widthPx,
    containerHeightPx: heightPx,
    config: options.config,
  };
  const postIntegrity: LayoutTileIntegrityReport = assessIntegrityCore(healed, geometryOptions);
  if (postIntegrity.requiresRebuild) {
    const rebuilt: TilingLayoutNode = dropHarmfulCrossPins(
      geometryNormalizeLayout(rebuildForIntegrityFailure(node, options, expectedTileIds), widthPx, heightPx, options.config),
      widthPx,
      heightPx,
      options.config,
    );
    const tileBroken: boolean =
      preIntegrity.requiresRebuild ||
      postIntegrity.hasEmptyTileId ||
      postIntegrity.duplicateTileIds.length > 0 ||
      postIntegrity.missingTileIds.length > 0 ||
      postIntegrity.unknownTileIds.length > 0;
    if (tileBroken || !assessIntegrityCore(rebuilt, geometryOptions).requiresRebuild) {
      healed = rebuilt;
    }
  }

  return healed;
}

/** A container size and the config the geometry reads, for {@link fitSavedLayout}. @internal */
export interface SavedLayoutFit {
  readonly config: TilingLayoutConfig;
  readonly containerWidthPx: number;
  readonly containerHeightPx: number;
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
  // The host's fallback serves the tile step only: at a size, a tree is never swapped for another one, so a tree that
  // doesn't fit stays as saved rather than giving way to the fallback.
  const fitted: TilingLayoutNode = normalizeLayout(sound, { ...size, fallbackLayout: sound });
  return fitted !== sound && assertLayoutIntegrity(fitted, size).ok ? fitted : sound;
}

/**
 * Rule 3, a STAND-IN for placement (placement draws a pane static across its split at its pin even when the pin is
 * larger than the split's box): where the tree as drawn has panes that overlap or cross the container's edge, every
 * pin across a split that is larger than that split's box is dropped, and the result is kept only when it has
 * neither. A cross pin that sticks out of its box but harms nothing is kept. The canary `placement draws a cross pin
 * larger than its box` goes red when placement changes; then this goes.
 */
function dropHarmfulCrossPins(
  node: TilingLayoutNode,
  widthPx: number,
  heightPx: number,
  config: TilingLayoutConfig,
): TilingLayoutNode {
  if (widthPx <= 1 || heightPx <= 1 || !drawsOutOfPlace(node, widthPx, heightPx, config)) {
    return node;
  }
  const splits = resolveLayoutGeometry(node, { x: 0, y: 0, width: widthPx, height: heightPx }, config).splits;
  const visit = (current: TilingLayoutNode): TilingLayoutNode => {
    if (current.kind !== "split" || current.layoutMode === "master") {
      return current;
    }
    const box = splits.get(current.id)?.rect;
    const crossAxis: TilingSplitAxis = current.axis === "horizontal" ? "vertical" : "horizontal";
    const crossPx: number = box == null ? Infinity : current.axis === "horizontal" ? box.height : box.width;
    const fit = (child: TilingLayoutNode): TilingLayoutNode => {
      if ((child.kind === "leaf" && child.collapsed === true) || !isStaticAlongSplitAxis(child, crossAxis)) {
        return child;
      }
      const pinPx: number | null = alongAxisPinPx(child, crossAxis);
      return pinPx != null && pinPx > crossPx + GEOMETRY_OVERLAP_EPS_PX ? demoteAlongAxisStatic(child, crossAxis) : child;
    };
    const first: TilingLayoutNode = visit(fit(current.first));
    const second: TilingLayoutNode = visit(fit(current.second));
    return first === current.first && second === current.second ? current : { ...current, first, second };
  };
  const dropped: TilingLayoutNode = visit(node);
  if (dropped === node) {
    return node;
  }
  const settled: TilingLayoutNode = geometryNormalizeLayout(dropped, widthPx, heightPx, config);
  return drawsOutOfPlace(settled, widthPx, heightPx, config) ? node : settled;
}

/** Whether, as drawn, two panes overlap or a pane crosses the container's edge. */
function drawsOutOfPlace(node: TilingLayoutNode, widthPx: number, heightPx: number, config: TilingLayoutConfig): boolean {
  const footprints: ReadonlyArray<TilingLeafFootprint> = collectLeafFootprints(node, 0, 0, widthPx, heightPx, config);
  for (const footprint of footprints) {
    if (
      footprint.left < -GEOMETRY_OVERLAP_EPS_PX ||
      footprint.top < -GEOMETRY_OVERLAP_EPS_PX ||
      footprint.left + footprint.width > widthPx + GEOMETRY_OVERLAP_EPS_PX ||
      footprint.top + footprint.height > heightPx + GEOMETRY_OVERLAP_EPS_PX
    ) {
      return true;
    }
  }
  for (let i = 0; i < footprints.length; i += 1) {
    for (let j = i + 1; j < footprints.length; j += 1) {
      if (footprintsOverlap(footprints[i]!, footprints[j]!)) {
        return true;
      }
    }
  }
  return false;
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
 * A rebuilt leaf keeps what the user set on its tile: its sizing and its collapse (the collapse pin is re-pinned to
 * the axis of its new parent by `normalizeStaticAxisFill`).
 */
function withPriorState(leaf: TilingLeafNode, source: TilingLayoutNode): TilingLeafNode {
  const prior: TilingLeafNode | null = findLeafByTileId(source, leaf.tileId);
  if (prior == null || (prior.sizing == null && prior.collapsed !== true)) {
    return leaf;
  }
  const next: TilingLeafNode = prior.sizing == null ? { ...leaf } : { ...leaf, sizing: prior.sizing };
  if (prior.collapsed === true) {
    next.collapsed = true;
    if (prior.collapsedDimension != null) next.collapsedDimension = prior.collapsedDimension;
    if (prior.collapsedRestore != null) next.collapsedRestore = prior.collapsedRestore;
  }
  return next;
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

interface AxisSlackWalk {
  maxSlackPx: number;
}

function walkFillSlack(
  node: TilingLayoutNode,
  widthPx: number,
  heightPx: number,
  config: TilingLayoutConfig,
  acc: AxisSlackWalk,
): void {
  if (node.kind === "leaf" || node.kind === "group") {
    return;
  }
  // A master split's slots are laid out flat: there is no binary fill inside it to measure.
  if (node.layoutMode === "master") {
    return;
  }

  const axisContainerPx: number = node.axis === "horizontal" ? widthPx : heightPx;
  // The split as drawn (no settle): the same judgement the repair makes.
  const judged: SplitAxisExtents = judgeSplit(node, axisContainerPx, config, false);
  const firstPx: number = judged.firstPx;
  const secondPx: number = judged.secondPx;

  // The collapse void's leftover axis space is intentional, not slack.
  if (!isCollapseVoid(node.first, node.second, node.axis)) {
    const allocatedPx: number = firstPx + secondPx + judged.gutterPx;
    const slackPx: number = Math.abs(allocatedPx - axisContainerPx);
    if (slackPx > acc.maxSlackPx) {
      acc.maxSlackPx = slackPx;
    }
  }

  const firstWidth: number = node.axis === "horizontal" ? firstPx : widthPx;
  const firstHeight: number = node.axis === "horizontal" ? heightPx : firstPx;
  const secondWidth: number = node.axis === "horizontal" ? secondPx : widthPx;
  const secondHeight: number = node.axis === "horizontal" ? heightPx : secondPx;

  walkFillSlack(
    node.first,
    firstWidth > 0 ? firstWidth : widthPx,
    firstHeight > 0 ? firstHeight : heightPx,
    config,
    acc,
  );
  walkFillSlack(
    node.second,
    secondWidth > 0 ? secondWidth : widthPx,
    secondHeight > 0 ? secondHeight : heightPx,
    config,
    acc,
  );
}

/**
 * Largest absolute fill slack across the tree: `|sum(child extents)+gutter -
 * container|` per binary split. Values `>= {@link LAYOUT_FILL_SLACK_TOLERANCE_PX}`
 * indicate layout underflow/overflow (dead-space voids).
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
  const acc: AxisSlackWalk = { maxSlackPx: 0 };
  walkFillSlack(node, widthPx, heightPx, options.config, acc);
  return acc.maxSlackPx;
}
