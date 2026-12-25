import type * as React from "react";
import { TILING_MAIN_WORKSPACE_ID } from "../../../../engine/workspace-set";
import type { TilingCommandHandle } from "../../../types";
import { TILING_OBSERVABILITY_COLOR_DEFAULTS, TILING_OBSERVABILITY_COLOR_ENABLE_DEFAULTS } from "../../defaults";
import type { TilingSingleLayoutRendererProps } from "../../inner-renderer-props";
import { DEFAULT_DRAG_ANIMATION_SPEED_PERCENT } from "../../motion-settings";

/** The renderer's props with every default filled in. */
export type RendererProps = TilingSingleLayoutRendererProps &
  Required<Pick<TilingSingleLayoutRendererProps, "paneIdentity" | "showDropPreviewOverlays" | "observabilityColors" | "observabilityColorEnables" | "projectedOverlayBackgroundAlpha" | "dragAnimationEnabled" | "dragPreview" | "dragPreviewMakesRoom" | "heldLook" | "survivorReflowSpeedPercent" | "chromeFocusOutline" | "showDropBorderHints" | "showDropIntentTranslucentBg" | "showDropIntentDebug" | "showPaneHitZones" | "paneHitZonesAlpha" | "paneHitZoneSourceLeafId" | "externalDragHover" | "workspaceCommandsEnabled" | "workspaceId">>;

/** What the renderer is called with. */
export interface RendererInputs {
  readonly props: RendererProps;
  readonly ref: React.ForwardedRef<TilingCommandHandle>;
}

/** Fills in the defaults of the props a host left out. */
export function resolveRendererProps({
  paneIdentity = "auto",
  showDropPreviewOverlays = true,
  observabilityColors = TILING_OBSERVABILITY_COLOR_DEFAULTS,
  observabilityColorEnables = TILING_OBSERVABILITY_COLOR_ENABLE_DEFAULTS,
  projectedOverlayBackgroundAlpha = 0.9,
  dragAnimationEnabled = true,
  dragPreview = "snap",
  dragPreviewMakesRoom = false,
  heldLook = "auto",
  survivorReflowSpeedPercent = DEFAULT_DRAG_ANIMATION_SPEED_PERCENT,
  chromeFocusOutline = "suppress",
  showDropBorderHints = true,
  showDropIntentTranslucentBg = true,
  showDropIntentDebug = false,
  showPaneHitZones = false,
  paneHitZonesAlpha = 0.2,
  paneHitZoneSourceLeafId = null,
  externalDragHover = null,
  workspaceCommandsEnabled = false,
  workspaceId = TILING_MAIN_WORKSPACE_ID,
  ...rest
}: TilingSingleLayoutRendererProps): RendererProps {
  return {
    ...rest,
    paneIdentity,
    showDropPreviewOverlays,
    observabilityColors,
    observabilityColorEnables,
    projectedOverlayBackgroundAlpha,
    dragAnimationEnabled,
    dragPreview,
    dragPreviewMakesRoom,
    heldLook,
    survivorReflowSpeedPercent,
    chromeFocusOutline,
    showDropBorderHints,
    showDropIntentTranslucentBg,
    showDropIntentDebug,
    showPaneHitZones,
    paneHitZonesAlpha,
    paneHitZoneSourceLeafId,
    externalDragHover,
    workspaceCommandsEnabled,
    workspaceId,
  };
}
