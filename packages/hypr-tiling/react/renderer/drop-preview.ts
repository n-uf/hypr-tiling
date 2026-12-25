/** The drop's words and the in-tile drop preview of a leaf. */
import type { TilingDropIntentState as TilingDropState } from "../../engine/drop-intent-resolver";
import type { TilingLeafDropPreview, TilingLeafDropZone, TilingSplitAxis } from "../types";

export function dropIntentLabel(zone: TilingLeafDropZone): string {
  if (zone === "left") {
    return "left edge insert";
  }
  if (zone === "right") {
    return "right edge insert";
  }
  if (zone === "top") {
    return "top edge insert";
  }
  if (zone === "bottom") {
    return "bottom edge insert";
  }
  return "center swap";
}

export function dropIntentAxisPathLabel(
  axisPath: ReadonlyArray<TilingSplitAxis>,
): string {
  if (axisPath.length === 0) {
    return "none";
  }
  return axisPath.join(" -> ");
}

export function resolveLeafDropPreview(
  leafId: string,
  dragSourceLeafId: string | null,
  dropState: TilingDropState | null,
): TilingLeafDropPreview | null {
  if (
    dragSourceLeafId == null ||
    dropState == null ||
    dropState.leafId === dragSourceLeafId
  ) {
    return null;
  }
  if (dropState.action === "group-merge") {
    // Strip hits (`fallbackReason: "group-tab-strip"`) and host
    // `groupDropTargetRef` hits (`"host-group-drop-target"`) both arrive as
    // this action. Only the target pane paints the merge ring; the source
    // keeps `preview: null`.
    if (leafId !== dropState.leafId) {
      return null;
    }
    return {
      role: "drop-target-result-shadow",
      mode: "group-merge",
      zone: dropState.zone,
      partnerLeafId: dragSourceLeafId,
    };
  }
  if (dropState.action !== "swap" && dropState.action !== "edge-insert") {
    return null;
  }

  if (dropState.zone === "center") {
    if (leafId === dragSourceLeafId) {
      return {
        role: "drag-source-landing-shadow",
        mode: "swap",
        zone: "center",
        partnerLeafId: dropState.leafId,
      };
    }
    if (leafId === dropState.leafId) {
      return {
        role: "drop-target-result-shadow",
        mode: "swap",
        zone: "center",
        partnerLeafId: dragSourceLeafId,
      };
    }
    return null;
  }

  if (leafId === dragSourceLeafId) {
    return {
      role: "drag-source-landing-shadow",
      mode: "edge-insert",
      zone: dropState.zone,
      partnerLeafId: dropState.leafId,
    };
  }
  if (leafId === dropState.leafId) {
    return {
      role: "drop-target-result-shadow",
      mode: "edge-insert",
      zone: dropState.zone,
      partnerLeafId: dragSourceLeafId,
    };
  }

  return null;
}

/**
 * Live-mode gate for the per-tile in-tile drop-preview shadow (System B). In live
 * (Hyprland) drag mode the destination shows NO result shadow — the held pane
 * and its drop preview say where it lands — so the per-tile preview is suppressed.
 * In preview mode the result shadow is the intended feedback, so the pure
 * `resolveLeafDropPreview` value passes through. Mirrors the System A gate shape
 * (`showProjectedLandingOverlays = showDropPreviewOverlays && !liveDragModeEnabled`)
 * and keeps `resolveLeafDropPreview` a pure preview-mode function.
 */
export function resolveLeafDropPreviewForMode(
  liveDragModeEnabled: boolean,
  leafId: string,
  dragSourceLeafId: string | null,
  dropState: TilingDropState | null,
): TilingLeafDropPreview | null {
  if (liveDragModeEnabled) {
    return null;
  }
  return resolveLeafDropPreview(leafId, dragSourceLeafId, dropState);
}
