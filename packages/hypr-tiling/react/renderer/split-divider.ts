/** How a split's divider is drawn and where it stops. */
import { decideSplit, type SplitSide } from "@n-uf/placement/tiling";
import { storedRatio } from "../../engine/leaf-geometry";

export type TilingSplitDividerRenderMode =
  | "render-divider-absent"
  | "render-divider-enabled-visible"
  | "render-divider-enabled-hidden"
  | "render-divider-disabled-visible"
  | "render-divider-disabled-hidden";

interface TilingSplitDividerRenderPolicyInput {
  isBoundaryResizable: boolean;
  resizeHandlesVisible: boolean;
  isResizeAxisEnabled: boolean;
}

/**
 * Canonical split-divider policy. Boundary-resizable decides whether a divider
 * hit-target exists at all; resize capability decides interactivity; handle
 * visibility decides divider chrome only.
 */
export function resolveSplitDividerRenderMode(
  input: TilingSplitDividerRenderPolicyInput,
): TilingSplitDividerRenderMode {
  if (!input.isBoundaryResizable) {
    return "render-divider-absent";
  }
  if (input.isResizeAxisEnabled) {
    return input.resizeHandlesVisible
      ? "render-divider-enabled-visible"
      : "render-divider-enabled-hidden";
  }
  return input.resizeHandlesVisible
    ? "render-divider-disabled-visible"
    : "render-divider-disabled-hidden";
}

/**
 * A divider's candidate ratio as its split takes it: placement's decision with
 * the two sides' needs and nets only, so a drag or a nudge stops each side at
 * exactly its need (or the net's 5 %). No fixed length goes in: a fixed or kept
 * length makes the decision ignore the ratio, and a divider is drawn only where
 * none decides its split (the void between two collapsed panes un-collapses
 * them on a press, before this is asked).
 */
export function dividerRatio(
  candidate: number,
  extentPx: number,
  gutterPx: number,
  first: SplitSide,
  second: SplitSide,
): number {
  return decideSplit(
    extentPx,
    gutterPx,
    storedRatio(candidate),
    { need: first.need, net: first.net, ...(first.max != null ? { max: first.max } : {}) },
    { need: second.need, net: second.net, ...(second.max != null ? { max: second.max } : {}) },
  ).ratio;
}
