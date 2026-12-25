import type { TilingDropAction, TilingLeafDropZone } from "./drag";
import type { TilingSplitAxis } from "./layout";
import type { TilingPaneFootprint } from "./space";

/** Snapshot of the tuning knobs that shaped a drop-intent resolution. */
export interface TilingDropIntentTuningState {
  /** Symmetric center swap-zone fraction in effect. */
  centerRatio: number;
  /** Edge threshold fraction derived from the center ratio. */
  edgeThresholdRatio: number;
  /** `window.devicePixelRatio` the geometry snapped to. */
  devicePixelRatio: number;
}

/** Full diagnostic snapshot of a single drop-intent resolution (observability). */
export interface TilingDropIntentDebugState {
  /** The hovered leaf this resolution targets. */
  leafId: string;
  /** The resolved drop zone under the cursor. */
  zone: TilingLeafDropZone;
  /** The resolved drop action. */
  action: TilingDropAction;
  /** The nearest edge the cursor points toward (pre-fallback). */
  dominantEdge: Exclude<TilingLeafDropZone, "center">;
  /** The edge finally selected after fallbacks, or `null`. */
  finalEdge: Exclude<TilingLeafDropZone, "center"> | null;
  /** Why the dominant edge was replaced by a fallback, or `null`. */
  fallbackReason: string | null;
  /** Why the action was blocked, or `null` when unblocked. */
  blockedReason: string | null;
  /** Split axes from the root to the target, describing the containment path. */
  axisPath: ReadonlyArray<TilingSplitAxis>;
  /** Edge threshold fraction in effect. */
  edgeThresholdRatio: number;
  /** Center rectangle width (CSS px), or `null` when unmeasured. */
  centerRectWidthPx: number | null;
  /** Center rectangle height (CSS px), or `null` when unmeasured. */
  centerRectHeightPx: number | null;
  /** Cursor distance to the center rectangle (CSS px), or `null`. */
  centerDistancePx: number | null;
  /** Cursor distance to the nearest edge (CSS px), or `null`. */
  nearestEdgeDistancePx: number | null;
  /** Pane-local cursor X (CSS px), or `null`. */
  paneLocalX: number | null;
  /** Pane-local cursor Y (CSS px), or `null`. */
  paneLocalY: number | null;
  /** The ancestor split chosen for a split-container insert, or `null`. */
  targetSplitId: string | null;
  /** Which child slot of that split the insert targets, or `null`. */
  targetSplitPlacement: "first" | "second" | null;
  /** The edge zone selected on the chosen split, or `null`. */
  selectedSplitZone: Exclude<TilingLeafDropZone, "center"> | null;
  /** Cursor distance to the selected split edge (CSS px), or `null`. */
  selectedSplitDistancePx: number | null;
  /** Reasons candidate splits were rejected during resolution. */
  rejectedSplitReasons: ReadonlyArray<string>;
  /** The tuning knobs that shaped this resolution. */
  tuning: TilingDropIntentTuningState;
}

/** Per-edge validity diagnostic for the live drag hit-log. */
export interface TilingLiveHitEdgeDebugState {
  /** The edge zone this diagnostic describes. */
  zone: Exclude<TilingLeafDropZone, "center">;
  /** Whether an insert on this edge is currently valid. */
  isValid: boolean;
  /** Why the edge was rejected, or `null` when valid. */
  rejectionReason: string | null;
}

/** A cursor position in viewport (client) coordinates. */
export interface TilingViewportCursorState {
  /** Client X (CSS px). */
  x: number;
  /** Client Y (CSS px). */
  y: number;
}

/**
 * Live drag/hover hit-log snapshot streamed via `onLiveHitLogChange` — the
 * observability feed the `/devtools` panel renders. `null` when there is no
 * active hover/drag.
 */
export interface TilingLiveHitLogState {
  /** The leaf currently under the cursor. */
  hoveredLeafId: string;
  /** The pre-drag hover source leaf, or `null`. */
  sourceLeafId: string | null;
  /** The in-flight drag source leaf, or `null` when not dragging. */
  dragSourceLeafId: string | null;
  /** Current cursor position (client coords). */
  cursorViewport: TilingViewportCursorState;
  /** Measured footprint of the hover source pane, or `null`. */
  sourcePaneFootprint: TilingPaneFootprint | null;
  /** Measured footprint of the drag source pane, or `null`. */
  dragSourcePaneFootprint: TilingPaneFootprint | null;
  /** Whether a drag is currently in flight. */
  isDragging: boolean;
  /** The resolver's zone under the cursor, or `"none"`. */
  resolverZone: TilingLeafDropZone | "none";
  /** Symmetric center swap-zone fraction in effect. */
  centerRatio: number;
  /** Edge threshold fraction in effect. */
  edgeThresholdRatio: number;
  /** Center rectangle width (CSS px). */
  centerRectWidthPx: number;
  /** Center rectangle height (CSS px). */
  centerRectHeightPx: number;
  /** Whether the center (swap) zone is currently a valid target. */
  centerIsValid: boolean;
  /** Why the center zone is blocked, or `null`. */
  centerBlockedReason: string | null;
  /** Per-edge validity diagnostics for the four insert edges. */
  edgeDiagnostics: ReadonlyArray<TilingLiveHitEdgeDebugState>;
  /** The full resolved drop-intent snapshot, or `null`. */
  intent: TilingDropIntentDebugState | null;
  /**
   * The leaf at the place the drop lands on, as it was before the drop (swap target or edge-insert source). After a
   * swap that leaf has moved to the dragged pane's old place; the pane that landed is the dragged pane's leaf, which
   * takes the focus.
   */
  landingLeafId?: string | null;
  /** Resolved drop action for the active hover target (observability). */
  presentationDropAction?: TilingDropAction | null;
}

/** Per-edge validity candidate for the pane hit-zone overlay. */
export interface TilingPaneHitZoneCandidateDebugState {
  /** The edge zone this candidate describes. */
  zone: Exclude<TilingLeafDropZone, "center">;
  /** Whether an insert on this edge is currently valid. */
  isValid: boolean;
  /** Why the edge was rejected, or `null` when valid. */
  rejectionReason: string | null;
}

/** Per-pane hit-zone overlay state driving the five-region debug visualization. */
export interface TilingPaneHitZoneOverlayDebugState {
  /** The leaf this overlay is drawn over. */
  leafId: string;
  /** The active drag source leaf, or `null`. */
  dragSourceLeafId: string | null;
  /** Symmetric center swap-zone fraction. */
  centerRatio: number;
  /** Per-axis HORIZONTAL swap-zone fraction (drives the X clip-path boundaries). */
  centerRatioX: number;
  /** Per-axis VERTICAL swap-zone fraction (drives the Y clip-path boundaries). */
  centerRatioY: number;
  /** Center rectangle width (CSS px). */
  centerRectWidthPx: number;
  /** Center rectangle height (CSS px). */
  centerRectHeightPx: number;
  /**
   * The center rectangle's inset from each pane edge (percent of the pane), as the drag's hit has it: a run neighbor's
   * swap is off-center or reaches an edge where a side is gone. Omitted: centered, from `centerRatioX` / `centerRatioY`.
   */
  centerInsetPercent?: { left: number; top: number; right: number; bottom: number };
  /** Whether the center (swap) zone is a valid target. */
  centerIsValid: boolean;
  /** Why the center zone is blocked, or `null`. */
  centerBlockedReason: string | null;
  /** Per-edge validity candidates for the four insert edges. */
  edgeCandidates: ReadonlyArray<TilingPaneHitZoneCandidateDebugState>;
}

/**
 * Hex colors for the drag/drop observability overlays (borders, projected
 * landing fills, and hit-zone tints). Consumed by the renderer overlays and the
 * `/devtools` observability panel; see `TILING_OBSERVABILITY_COLOR_DEFAULTS`.
 */
export interface TilingObservabilityColorConfig {
  /** Border color of the drag source pane. */
  dragSourceBorderColorHex: string;
  /** Border color of the drag target pane. */
  dragTargetBorderColorHex: string;
  /** Border color of the projected source (S') landing. */
  projectedSourceBorderColorHex: string;
  /** Border color of the projected target (T') landing. */
  projectedTargetBorderColorHex: string;
  /** Border color of the projected successor landing. */
  projectedSuccessorBorderColorHex: string;
  /** Fill color of the projected source (S') landing. */
  projectedSourceFillColorHex: string;
  /** Fill color of the projected target (T') landing. */
  projectedTargetFillColorHex: string;
  /** Fill color of the projected successor landing. */
  projectedSuccessorFillColorHex: string;
  /** Tint of the left insert hit zone. */
  hitZoneLeftColorHex: string;
  /** Tint of the right insert hit zone. */
  hitZoneRightColorHex: string;
  /** Tint of the top insert hit zone. */
  hitZoneTopColorHex: string;
  /** Tint of the bottom insert hit zone. */
  hitZoneBottomColorHex: string;
  /** Tint of the center swap hit zone. */
  hitZoneCenterColorHex: string;
  /** Tint applied when a hit zone is blocked. */
  hitZoneBlockedColorHex: string;
}

/** Per-subject overlay/border visibility toggles for the observability panel. */
export interface TilingObservabilityColorEnableConfig {
  /** Whether the drag source border overlay is drawn. */
  dragSourceBorderEnabled: boolean;
  /** Whether the drag target border overlay is drawn. */
  dragTargetBorderEnabled: boolean;
  /** Whether the projected source (S') border overlay is drawn. */
  projectedSourceBorderEnabled: boolean;
  /** Whether the projected target (T') border overlay is drawn. */
  projectedTargetBorderEnabled: boolean;
  /** Whether the projected source (S') fill overlay is drawn. */
  projectedSourceFillEnabled: boolean;
  /** Whether the projected target (T') fill overlay is drawn. */
  projectedTargetFillEnabled: boolean;
  /** Whether the projected successor border overlay is drawn. */
  projectedSuccessorBorderEnabled: boolean;
  /** Whether the projected successor fill overlay is drawn. */
  projectedSuccessorFillEnabled: boolean;
}

/**
 * The debug / observability inputs to {@link TilingRenderer}. Deliberately OFF
 * the consumer {@link TilingRendererProps} contract — they drive the drag/drop
 * observability overlays, hit-zone visualizations, and telemetry feeds that the
 * `/devtools` observability panel consumes, not any consumer-facing behavior.
 * Reach for them through the `@n-uf/hypr-tiling/devtools` entry (which exports
 * the renderer typed to also accept these); the curated `.` renderer surface
 * stays free of debug cruft.
 *
 * @public
 */
export interface TilingRendererObservabilityProps {
  /** Observability hook: notified with the current projected-overlay count. */
  onProjectedOverlayCountChange?: (count: number) => void;
  /** Override colors (hex) for the drag/drop observability overlays. */
  observabilityColors?: TilingObservabilityColorConfig;
  /** Per-subject visibility toggles for the observability overlays. */
  observabilityColorEnables?: TilingObservabilityColorEnableConfig;
  /** Whether the translucent drop-intent background tint is shown during a drag. */
  showDropIntentTranslucentBg?: boolean;
  /**
   * Whether the drop-intent debug overlay is shown: the "drop intent | action |
   * axis path" caption over the target pane during a drag, the projected
   * landing labels and the hit-zone partition readout. Off by default: a
   * devtools aid, not app chrome.
   */
  showDropIntentDebug?: boolean;
  /** Whether the five-region pane hit-zone debug overlay is shown. */
  showPaneHitZones?: boolean;
  /** Opacity `[0, 1]` for the pane hit-zone debug overlay. */
  paneHitZonesAlpha?: number;
  /** Force the hit-zone overlay to treat this leaf as the drag source (debug). */
  paneHitZoneSourceLeafId?: string | null;
  /** Observability hook: notified with the resolved drop intent (or `null`). */
  onDropIntentChange?: (intent: TilingDropIntentDebugState | null) => void;
  /** Observability hook: notified with the live drag/hover hit-log (or `null`). */
  onLiveHitLogChange?: (state: TilingLiveHitLogState | null) => void;
}
