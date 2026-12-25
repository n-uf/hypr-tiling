// The renderer's default values: the layout config, the observability colours and which of them are on.
import type {
  TilingLayoutConfig,
  TilingObservabilityColorConfig,
  TilingObservabilityColorEnableConfig,
} from "../types";

export const TILING_OBSERVABILITY_COLOR_DEFAULTS: TilingObservabilityColorConfig =
  {
    dragSourceBorderColorHex: "#f0abfc",
    dragTargetBorderColorHex: "#67e8f9",
    projectedSourceBorderColorHex: "#fde68a",
    projectedTargetBorderColorHex: "#86efac",
    projectedSuccessorBorderColorHex: "#93c5fd",
    projectedSourceFillColorHex: "#f59e0b",
    projectedTargetFillColorHex: "#10b981",
    projectedSuccessorFillColorHex: "#3b82f6",
    hitZoneLeftColorHex: "#0ea5e9",
    hitZoneRightColorHex: "#a855f7",
    hitZoneTopColorHex: "#f59e0b",
    hitZoneBottomColorHex: "#14b8a6",
    hitZoneCenterColorHex: "#10b981",
    hitZoneBlockedColorHex: "#fb7185",
  };

/**
 * Observability color-layer enables. The two LIVE-drag layers (source border
 * + seat tint, drop-target border / fill / inset shadow) default OFF: they are
 * inline-style debug overlays that would otherwise paint over the theme's
 * `dragChrome` on every consumer drag (a pink seat tint and a cyan target ring
 * no host theme authored). Toggle them on from the observability panel (or pass
 * `observabilityColorEnables`) when diagnosing drop resolution. The
 * PREVIEW-mode projected-landing layers stay on — they only render when
 * `showDropPreviewOverlays` is set and live drag mode is off.
 */
export const TILING_OBSERVABILITY_COLOR_ENABLE_DEFAULTS: TilingObservabilityColorEnableConfig =
  {
    dragSourceBorderEnabled: false,
    dragTargetBorderEnabled: false,
    projectedSourceBorderEnabled: true,
    projectedTargetBorderEnabled: true,
    projectedSourceFillEnabled: true,
    projectedTargetFillEnabled: true,
    projectedSuccessorBorderEnabled: true,
    projectedSuccessorFillEnabled: true,
  };

/**
 * Recommended baseline layout config — the generic gap / min-pane / handle
 * scale. `config` stays a required renderer prop (spacing is explicit at the
 * call site), but consumers that don't tune spacing can spread this for a
 * tasteful, well-readable inter-pane gutter out of the box instead of inventing
 * their own magic numbers. `gapPx` + `handleSizePx` together form the visible
 * inter-pane gap (the divider element's hit-target spans the full
 * `gapPx + handleSizePx` gutter via padding; chrome paints only the center
 * `handleSizePx` through `bg-clip-content`. Each child subtracts
 * `(gapPx + handleSizePx) / 2` of basis — see `splitGapOffsetPx` in the split
 * renderer for the balancing math).
 */
export const DEFAULT_TILING_LAYOUT_CONFIG: TilingLayoutConfig = {
  gapPx: 6,
  minPaneSizePx: 96,
  handleSizePx: 4,
};
