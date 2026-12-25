import type { TilingPaneControlsAvailability } from "../../engine/pane-controls";
import type {
  TilingDropAction,
  TilingObservabilityColorConfig,
  TilingObservabilityColorEnableConfig,
  TilingPaneHitZoneOverlayDebugState,
} from "../../engine/types";
import type { TilingRenderTileProps } from "./render-tile";

/**
 * The INTERNAL superset of {@link TilingRenderTileProps} the renderer builds for
 * its own default pane (`DefaultTilingTile`). It carries the consumer contract
 * PLUS the debug / observability fields (drop-intent debug labels, hit-zone
 * geometry, observability overlay colors) that the built-in pane and the
 * `/devtools` observability panel consume to paint their overlays. These fields
 * are deliberately OFF the consumer {@link TilingRenderTileProps} contract: a
 * custom `renderTile` never receives them, keeping the public pane args clean.
 *
 * @internal
 */
export interface TilingDefaultTileProps extends TilingRenderTileProps {
  /**
   * How the default tile draws the controls that follow the command router's verdict for this pane (the acquire-space
   * arrows, collapse). A custom `renderTile` is not given this: it asks `handle.canRun`.
   */
  paneControls: TilingPaneControlsAvailability;
  /**
   * Whether a touch on the title bar can pick the pane up (see {@link TilingRenderTileProps.isTouchRearrangeEnabled}).
   * The title bar's `touch-action: pinch-zoom` follows it.
   */
  isTouchRearrangeEnabled: boolean;
  /** Human-readable drop-intent resolution path (debug overlay), or `null`. */
  dropIntentDebugPath: string | null;
  /** The resolved drop action for the debug overlay, or `null`. */
  dropIntentDebugAction: TilingDropAction | null;
  /** Whether translucent projected landing overlays are shown. */
  showDropPreviewOverlays: boolean;
  /** Whether drop border hints are painted on candidate panes. */
  showDropBorderHints: boolean;
  /** Whether the translucent drop-intent background tint is shown. */
  showDropIntentTranslucentBg: boolean;
  /** Whether the drop-intent debug overlay is shown. */
  showDropIntentDebug: boolean;
  /**
   * Center swap-zone fraction of the adjustable drop hit-zone geometry. Drives
   * the per-pane drop-intent hint overlay's clip-paths so the drawn hint tracks
   * the caller-tuned `centerRatio` (keeping it consistent with the resolver
   * and the `PaneHitZoneOverlay`). Default `0.34`.
   */
  dropHitZoneCenterRatio: number;
  /**
   * Per-axis HORIZONTAL swap-zone fraction for the per-pane drop-intent hint
   * overlay clip-paths (the X boundaries). Equals `dropHitZoneCenterRatio` when
   * no per-axis override diverges them. Default `0.34`.
   */
  dropHitZoneCenterRatioX: number;
  /** Per-axis VERTICAL swap-zone fraction for the per-pane drop hint overlay (the Y boundaries). Default `0.34`. */
  dropHitZoneCenterRatioY: number;
  /** Opacity `[0, 1]` for the pane hit-zone debug overlay. */
  paneHitZonesAlpha: number;
  /** Per-pane hit-zone overlay debug state, or `null` when not shown. */
  paneHitZoneDebug: TilingPaneHitZoneOverlayDebugState | null;
  /** Resolved observability overlay colors (hex) for this pane's overlays. */
  observabilityColors: TilingObservabilityColorConfig;
  /** Per-subject observability overlay visibility toggles. */
  observabilityColorEnables: TilingObservabilityColorEnableConfig;
}
