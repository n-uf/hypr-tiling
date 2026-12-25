"use client";

import * as React from "react";
import type { themeJoin, TilingThemeDragChromeTokens } from "../theme";
import type { TilingDefaultTileProps } from "../types";
import { rgbaFromHex } from "./colors";
import { dropIntentLabel } from "./drop-preview";
import { centerZoneInsetStyle, edgeZoneClipPathStyle } from "./hit-zone-styles";

/** The default tile's drop layer: the resolved target's tint, the zone hints and the debug words. Uses no hooks. */
export function defaultTileDropLayer(
  {
    isDropTarget,
    dropZone,
    preview,
    showDropBorderHints,
    showDropIntentTranslucentBg,
    showDropIntentDebug,
    dropHitZoneCenterRatioX,
    dropHitZoneCenterRatioY,
    observabilityColors,
    observabilityColorEnables,
    isInvalidDrop,
    dropIntentDebugPath,
    dropIntentDebugAction,
  }: TilingDefaultTileProps,
  dragChrome: TilingThemeDragChromeTokens,
  join: ReturnType<typeof themeJoin>,
): React.ReactElement {
  const dropTargetBorderEnabled: boolean =
    observabilityColorEnables.dragTargetBorderEnabled;
  const dropTargetBorderColor: string = rgbaFromHex(
    observabilityColors.dragTargetBorderColorHex,
    0.8,
    [103, 232, 249],
  );
  const dropTargetBackgroundColor: string = rgbaFromHex(
    observabilityColors.dragTargetBorderColorHex,
    0.12,
    [103, 232, 249],
  );
  const dropTargetShadowColor: string = rgbaFromHex(
    observabilityColors.dragTargetBorderColorHex,
    0.28,
    [103, 232, 249],
  );
  const dropIntentHintBackgroundColor: string = rgbaFromHex(
    observabilityColors.dragTargetBorderColorHex,
    0.18,
    [103, 232, 249],
  );
  const dropIntentHintOutlineColor: string = rgbaFromHex(
    observabilityColors.dragTargetBorderColorHex,
    0.65,
    [103, 232, 249],
  );
  const shouldRenderDropTargetBorder: boolean =
    dropTargetBorderEnabled && isDropTarget;
  const shouldRenderDropIntentBorderHints: boolean =
    showDropBorderHints && dropTargetBorderEnabled;

  return (
    <div
      data-hpt-drop-intent-overlay=""
      className="hpt-overlay-inset"
    >
      <div
        data-hpt-drop-intent-frame=""
        className={join(
          dragChrome.dropIntentLayer,
          isInvalidDrop ? "hpt-drop-intent-invalid" : "",
        )}
        style={
          isInvalidDrop
            ? undefined
            : {
                borderColor: shouldRenderDropTargetBorder
                  ? dropTargetBorderColor
                  : undefined,
                backgroundColor: shouldRenderDropTargetBorder
                  ? dropTargetBackgroundColor
                  : undefined,
                boxShadow: shouldRenderDropTargetBorder
                  ? `inset 0 0 0 1px ${dropTargetShadowColor}`
                  : undefined,
              }
        }
      >
        {(shouldRenderDropIntentBorderHints ||
          showDropIntentTranslucentBg) &&
        dropZone != null &&
        dropZone !== "center" ? (
          <div
            style={{
              ...edgeZoneClipPathStyle(
                dropZone,
                dropHitZoneCenterRatioX,
                dropHitZoneCenterRatioY,
              ),
              backgroundColor: showDropIntentTranslucentBg
                ? dropIntentHintBackgroundColor
                : undefined,
              outline: shouldRenderDropIntentBorderHints
                ? `1px solid ${dropIntentHintOutlineColor}`
                : undefined,
              outlineOffset: "-1px",
            }}
          />
        ) : null}
        {(shouldRenderDropIntentBorderHints ||
          showDropIntentTranslucentBg) &&
        dropZone === "center" ? (
          <div
            className={join(
              "hpt-drop-center",
              shouldRenderDropIntentBorderHints ? "hpt-overlay-outlined" : "",
            )}
            style={{
              ...centerZoneInsetStyle(
                dropHitZoneCenterRatioX,
                dropHitZoneCenterRatioY,
              ),
              borderColor: shouldRenderDropIntentBorderHints
                ? dropIntentHintOutlineColor
                : undefined,
              backgroundColor: showDropIntentTranslucentBg
                ? rgbaFromHex(
                    observabilityColors.hitZoneCenterColorHex,
                    0.12,
                    [16, 185, 129],
                  )
                : undefined,
            }}
          />
        ) : null}

        {showDropIntentDebug && preview != null ? (
          <div className="hpt-overlay-label hpt-overlay-label-preview">
            drop preview: {preview.role} | drop intent:{" "}
            {dropIntentLabel(preview.zone)} | action:{" "}
            {dropIntentDebugAction ?? "edge-insert"} | axis path:{" "}
            {dropIntentDebugPath ?? "none"} | partner:{" "}
            {preview.partnerLeafId}
          </div>
        ) : null}

        {showDropIntentDebug &&
        dropZone != null &&
        preview == null &&
        !isInvalidDrop ? (
          <div className="hpt-overlay-label hpt-overlay-label-intent">
            drop intent: {dropIntentLabel(dropZone)} | action:{" "}
            {dropIntentDebugAction ?? "edge-insert"} | axis path:{" "}
            {dropIntentDebugPath ?? "none"}
          </div>
        ) : null}

        {isInvalidDrop ? (
          <div className="hpt-drop-refused">
            <div className="hpt-overlay-label hpt-overlay-label-refused">
              invalid drop: same tile
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
