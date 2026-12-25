"use client";

import * as React from "react";
import type { TilingEdgeZone } from "../../engine/drop-intent-resolver";
import type {
  TilingObservabilityColorConfig,
  TilingPaneHitZoneCandidateDebugState,
  TilingPaneHitZoneOverlayDebugState,
} from "../types";
import { rgbaFromHex } from "./colors";
import {
  centerZoneInsetStyle,
  DROP_EDGE_ZONE_PAINT_ORDER,
  edgeZoneClipPathStyle,
  edgeZoneShortLabel,
  resolveHitZoneColorHex,
} from "./hit-zone-styles";

export function PaneHitZoneOverlay({
  paneHitZoneDebug,
  paneHitZonesAlpha,
  showDropIntentDebug,
  observabilityColors,
}: {
  paneHitZoneDebug: TilingPaneHitZoneOverlayDebugState;
  paneHitZonesAlpha: number;
  showDropIntentDebug: boolean;
  observabilityColors: TilingObservabilityColorConfig;
}): React.ReactElement {
  const centerRatio: number = paneHitZoneDebug.centerRatio;
  const centerRatioX: number = paneHitZoneDebug.centerRatioX;
  const centerRatioY: number = paneHitZoneDebug.centerRatioY;
  const edgeCandidateByZone: ReadonlyMap<
    TilingEdgeZone,
    TilingPaneHitZoneCandidateDebugState
  > = new Map(
    paneHitZoneDebug.edgeCandidates.map(
      (
        candidate: TilingPaneHitZoneCandidateDebugState,
      ): [TilingEdgeZone, TilingPaneHitZoneCandidateDebugState] => [
        candidate.zone,
        candidate,
      ],
    ),
  );
  const centerColorHex: string = paneHitZoneDebug.centerIsValid
    ? observabilityColors.hitZoneCenterColorHex
    : observabilityColors.hitZoneBlockedColorHex;
  return (
    <div
      data-hpt-hit-zone-overlay=""
      className="hpt-overlay-inset"
      aria-hidden
    >
      <div data-hpt-hit-zone-frame="" className="hpt-zone-frame">
        {DROP_EDGE_ZONE_PAINT_ORDER.map(
          (zone: TilingEdgeZone): React.ReactElement => {
            const edgeCandidate:
              | TilingPaneHitZoneCandidateDebugState
              | undefined = edgeCandidateByZone.get(zone);
            const isValid: boolean = edgeCandidate?.isValid ?? true;
            const edgeColorHex: string = resolveHitZoneColorHex(
              zone,
              isValid,
              observabilityColors,
            );
            return (
              <div
                key={`zone-${zone}`}
                style={{
                  ...edgeZoneClipPathStyle(zone, centerRatioX, centerRatioY, paneHitZoneDebug.centerInsetPercent),
                  backgroundColor: rgbaFromHex(
                    edgeColorHex,
                    paneHitZonesAlpha,
                    [14, 165, 233],
                  ),
                }}
                title={edgeCandidate?.rejectionReason ?? `${zone} valid`}
              >
                <div className={`hpt-zone-label hpt-zone-label-${zone}`}>
                  {edgeZoneShortLabel(zone)} {isValid ? "ok" : "blocked"}
                </div>
              </div>
            );
          },
        )}
        <div
          className="hpt-drop-center hpt-overlay-outlined"
          data-hpt-hit-zone-center={paneHitZoneDebug.leafId}
          style={{
            ...centerZoneInsetStyle(centerRatioX, centerRatioY, paneHitZoneDebug.centerInsetPercent),
            borderColor: rgbaFromHex(
              centerColorHex,
              Math.min(1, paneHitZonesAlpha + 0.55),
              [16, 185, 129],
            ),
            backgroundColor: rgbaFromHex(
              centerColorHex,
              paneHitZonesAlpha,
              [16, 185, 129],
            ),
          }}
        >
          <div className="hpt-zone-label hpt-zone-label-center">
            center swap {paneHitZoneDebug.centerIsValid ? "ok" : "blocked"}
          </div>
        </div>
        {showDropIntentDebug ? (
          <div className="hpt-zone-note">
            partition: center {Math.round(centerRatio * 100)}% | edge band{" "}
            {Math.round(
              paneHitZoneDebug.centerRatio === 0
                ? 0
                : ((1 - centerRatio) / 2) * 100,
            )}
            %
          </div>
        ) : null}
      </div>
    </div>
  );
}
