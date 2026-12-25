/** The hit zones' shapes, labels and colours in the debug overlay. */
import type * as React from "react";
import {
  paneZoneCenterInsetPercent,
  paneZoneClipPaths,
  type TilingEdgeZone,
} from "../../engine/drop-intent-resolver";
import type { TilingObservabilityColorConfig, TilingPaneHitZoneOverlayDebugState } from "../types";

export function edgeZoneShortLabel(zone: TilingEdgeZone): string {
  if (zone === "left") {
    return "L";
  }
  if (zone === "right") {
    return "R";
  }
  if (zone === "top") {
    return "T";
  }
  return "B";
}

export function edgeZoneLabelPositionClassName(zone: TilingEdgeZone): string {
  if (zone === "left") {
    return "absolute left-1 top-1/2 -translate-y-1/2";
  }
  if (zone === "right") {
    return "absolute right-1 top-1/2 -translate-y-1/2";
  }
  if (zone === "top") {
    return "absolute top-1 left-1/2 -translate-x-1/2";
  }
  return "absolute bottom-1 left-1/2 -translate-x-1/2";
}

export function resolveHitZoneColorHex(
  zone: TilingEdgeZone,
  isValid: boolean,
  observabilityColors: TilingObservabilityColorConfig,
): string {
  if (!isValid) {
    return observabilityColors.hitZoneBlockedColorHex;
  }
  if (zone === "left") {
    return observabilityColors.hitZoneLeftColorHex;
  }
  if (zone === "right") {
    return observabilityColors.hitZoneRightColorHex;
  }
  if (zone === "top") {
    return observabilityColors.hitZoneTopColorHex;
  }
  return observabilityColors.hitZoneBottomColorHex;
}

/**
 * Overlay *paint* order for the four edge hit-zone trapezoids. This is
 * deliberately distinct from the resolver's canonical tie-break enumeration
 * (`DROP_EDGE_ZONES`, top→right→bottom→left): the overlay paints the horizontal
 * pair (left/right) before the vertical pair (top/bottom) so the DOM/stacking
 * sequence is stable and independent of resolution semantics. The trapezoids do
 * not overlap, so this order is purely cosmetic, but it is named explicitly so
 * the two orderings never silently converge.
 *
 * Resolution-order consumption (rejection reasons, `edgeCandidates`) flows into
 * this component already-ordered from `resolveDropIntentHitZoneDiagnostics`,
 * which enumerates with the canonical `DROP_EDGE_ZONES`; this paint-order
 * constant is the only place the renderer chooses its own edge ordering.
 */
export const DROP_EDGE_ZONE_PAINT_ORDER: ReadonlyArray<TilingEdgeZone> = [
  "left",
  "right",
  "top",
  "bottom",
];

type PaneCenterInsetPercent = NonNullable<TilingPaneHitZoneOverlayDebugState["centerInsetPercent"]>;

/** The edge trapezoids around a center inset by `inset` (percent): a side with no inset has no strip. */
function edgeZoneClipPathOf(zone: TilingEdgeZone, inset: PaneCenterInsetPercent): string {
  const [l, t, r, b] = [inset.left, inset.top, 100 - inset.right, 100 - inset.bottom].map((v: number): string => v.toFixed(4));
  if (zone === "top") return `polygon(0% 0%, 100% 0%, ${r}% ${t}%, ${l}% ${t}%)`;
  if (zone === "right") return `polygon(100% 0%, 100% 100%, ${r}% ${b}%, ${r}% ${t}%)`;
  if (zone === "bottom") return `polygon(0% 100%, 100% 100%, ${r}% ${b}%, ${l}% ${b}%)`;
  return `polygon(0% 0%, 0% 100%, ${l}% ${b}%, ${l}% ${t}%)`;
}

export function edgeZoneClipPathStyle(
  zone: TilingEdgeZone,
  centerRatioX: number,
  centerRatioY: number,
  inset?: PaneCenterInsetPercent,
): React.CSSProperties {
  return {
    position: "absolute",
    inset: 0,
    clipPath: inset == null ? paneZoneClipPaths(centerRatioX, centerRatioY)[zone] : edgeZoneClipPathOf(zone, inset),
  };
}

export function centerZoneInsetStyle(
  centerRatioX: number,
  centerRatioY: number,
  given?: PaneCenterInsetPercent,
): React.CSSProperties {
  const centered: { x: number; y: number } = paneZoneCenterInsetPercent(
    centerRatioX,
    centerRatioY,
  );
  const inset: PaneCenterInsetPercent = given ?? { left: centered.x, right: centered.x, top: centered.y, bottom: centered.y };
  return {
    position: "absolute",
    left: `${inset.left}%`,
    right: `${inset.right}%`,
    top: `${inset.top}%`,
    bottom: `${inset.bottom}%`,
  };
}
