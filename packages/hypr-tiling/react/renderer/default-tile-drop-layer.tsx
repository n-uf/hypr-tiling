"use client";

import * as React from "react";
import { cn } from "../cn";
import type { TilingThemeDragChromeTokens } from "../theme";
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
      className="pointer-events-none absolute inset-0 z-10 p-1"
    >
      <div
        data-hpt-drop-intent-frame=""
        className={cn(
          "relative h-full w-full",
          dragChrome.dropIntentLayer,
          isInvalidDrop ? "border-rose-300/80" : "",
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
            className={cn(
              "rounded-md",
              shouldRenderDropIntentBorderHints ? "border" : "",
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
          <div className="absolute left-2 top-2 rounded border border-cyan-200/70 bg-cyan-500/25 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-cyan-50">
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
          <div className="absolute left-2 top-2 rounded border border-cyan-200/60 bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-cyan-50">
            drop intent: {dropIntentLabel(dropZone)} | action:{" "}
            {dropIntentDebugAction ?? "edge-insert"} | axis path:{" "}
            {dropIntentDebugPath ?? "none"}
          </div>
        ) : null}

        {isInvalidDrop ? (
          <div className="absolute inset-2 rounded-md border border-rose-300/80 bg-rose-400/15">
            <div className="absolute left-2 top-2 rounded border border-rose-300/70 bg-rose-500/20 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-rose-50">
              invalid drop: same tile
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
