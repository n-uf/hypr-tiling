import type {
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingTileSizingSource,
} from "../types";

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

/** A container size and the config the geometry reads, for {@link fitSavedLayout}. @internal */
export interface SavedLayoutFit {
  readonly config: TilingLayoutConfig;
  readonly containerWidthPx: number;
  readonly containerHeightPx: number;
  readonly tiles?: TilingTileSizingSource;
}
