"use client";

import * as React from "react";
import { isResizeAxisEnabled } from "../../../../engine/interaction-capabilities";
import type { TilingSplitNode } from "../../../types";
import { cn } from "../../../cn";
import {
  TILING_DIVIDER_HIT_EXTEND_VAR,
  TILING_DIVIDER_TOUCH_TARGET_MIN_PX,
  type TilingResizeCursor,
} from "../../chrome-interaction-css";
import { resolveSplitDividerRenderMode, type TilingSplitDividerRenderMode } from "../../split-divider";
import type { BranchInputs } from "./branch-types";
import type { SplitBox } from "./split-box";

/** Draws a split's boundary: its divider, a spacer of the same gutter where it has none, or nothing. */
export function drawSplitDivider(
  { theme, interactionCapabilities, beginResize, handleSeparatorKeyDown }: BranchInputs,
  node: TilingSplitNode,
  box: SplitBox,
): React.ReactElement | null {
  const { resolvedGapPx, isHorizontal, axisContainerSizePx, bothCollapsedVoidLeafIds, boundaryGutterPx, sides, decision } = box;
  const isBothCollapsedVoid: boolean = bothCollapsedVoidLeafIds != null;
  const isDividerResizeEnabled: boolean = isResizeAxisEnabled(
    interactionCapabilities.resize,
    node.axis,
  );
  // A divider where no fixed length decides the split (placement's
  // `divider`). The both-collapsed-siblings void stays resizable too
  // (drag/keyboard nudge un-collapses both); every other fixed length hides
  // it (a lone collapsed pane's escape is its expand control, not a drag
  // that has no live geometry effect while pinned).
  const isBoundaryResizable: boolean =
    isBothCollapsedVoid || decision.divider;
  const dividerRenderMode: TilingSplitDividerRenderMode =
    resolveSplitDividerRenderMode({
      isBoundaryResizable,
      resizeHandlesVisible: interactionCapabilities.resizeHandlesVisible,
      isResizeAxisEnabled: isDividerResizeEnabled,
    });
  const renderDivider: boolean =
    dividerRenderMode !== "render-divider-absent";
  // The gutter as drawn: a split under its gutter (placement's no room)
  // lays both sides at no size and its second side at the box's end, so
  // the gutter takes the whole box there.
  const drawnGutterPx: number =
    decision.step === "no-room"
      ? Math.min(boundaryGutterPx, Math.max(0, axisContainerSizePx))
      : boundaryGutterPx;
  const renderStaticGapSpacer: boolean =
    !renderDivider && drawnGutterPx > 0;
  const isRenderedDividerInteractive: boolean =
    dividerRenderMode === "render-divider-enabled-visible" ||
    dividerRenderMode === "render-divider-enabled-hidden";
  const isDividerChromeVisible: boolean =
    dividerRenderMode === "render-divider-enabled-visible" ||
    dividerRenderMode === "render-divider-disabled-visible";
  // An interactive divider belongs to the resize gesture from the first
  // touch: `touch-action: none` keeps the browser from taking the drag for a
  // pan (which cancels our pointer stream), and no selection or callout may
  // start on it (a press-and-hold otherwise selects text across both panes
  // on iOS, which needs the -webkit- spellings, set in the chrome stylesheet
  // with the hit area). Inert dividers keep native touch behaviour.
  const dividerTouchStyle: React.CSSProperties = isRenderedDividerInteractive
    ? ({
        touchAction: "none",
        userSelect: "none",
        [TILING_DIVIDER_HIT_EXTEND_VAR]: `${Math.max(
          0,
          Math.ceil((TILING_DIVIDER_TOUCH_TARGET_MIN_PX - boundaryGutterPx) / 2),
        )}px`,
      } as React.CSSProperties)
    : {};
  return renderDivider ? (
    <div
      role="separator"
      data-hpt-divider={isHorizontal ? "col" : "row"}
      // A vertical divider (between SIDE-BY-SIDE panes, split axis
      // "horizontal") is itself oriented vertically; a horizontal
      // divider (between STACKED panes, axis "vertical") is oriented
      // horizontally.
      aria-orientation={isHorizontal ? "vertical" : "horizontal"}
      aria-label={
        isRenderedDividerInteractive
          ? `resize split ${node.id}`
          : `split ${node.id} (resize disabled)`
      }
      aria-disabled={!isRenderedDividerInteractive}
      // The split ratio is the FIRST child's fraction; surface it as a
      // 0–100 percentage for assistive tech + keyboard resize.
      aria-valuenow={Math.round(decision.ratio * 100)}
      aria-valuemin={5}
      aria-valuemax={95}
      aria-valuetext={`${Math.round(decision.ratio * 100)}%`}
      data-resize-enabled={isRenderedDividerInteractive}
      // Cursor is supplied by the SDK-shipped chrome stylesheet
      // (`TILING_CHROME_CURSOR_CSS`) keyed off this attribute — NOT by
      // Tailwind `cursor-*` utilities — so the resize affordance resolves
      // even when a consumer's Tailwind build does not scan our dist.
      // interactive → col/row; visible+inert → inherit; hidden+inert →
      // default.
      data-hpt-resize-cursor={
        isRenderedDividerInteractive
          ? isHorizontal
            ? ("col" satisfies TilingResizeCursor)
            : ("row" satisfies TilingResizeCursor)
          : isDividerChromeVisible
            ? undefined
            : ("default" satisfies TilingResizeCursor)
      }
      tabIndex={isRenderedDividerInteractive ? 0 : -1}
      onPointerDown={
        isRenderedDividerInteractive
          ? (event: React.PointerEvent<HTMLDivElement>): void =>
              beginResize(
                event,
                node,
                boundaryGutterPx,
                sides,
                bothCollapsedVoidLeafIds,
              )
          : undefined
      }
      onKeyDown={
        isRenderedDividerInteractive
          ? (event: React.KeyboardEvent<HTMLDivElement>): void =>
              handleSeparatorKeyDown(
                event,
                node,
                axisContainerSizePx,
                boundaryGutterPx,
                sides,
                bothCollapsedVoidLeafIds,
              )
          : undefined
      }
      className={cn(
        theme.divider.base,
        // Cursor moved to the SDK-shipped stylesheet (see
        // `data-hpt-resize-cursor` above); only sizing + theme paint
        // remain as class strings here.
        isDividerChromeVisible
          ? cn(
              isRenderedDividerInteractive
                ? theme.divider.visibleInteractive
                : theme.divider.visibleStatic,
              isHorizontal ? "h-full" : "w-full",
            )
          : cn(
              theme.divider.hidden,
              isHorizontal ? "h-full" : "w-full",
            ),
      )}
      style={
        // Full-gutter hit target: outer box = gapPx + handleSizePx so
        // col/row-resize cursor + pointer drag work across the whole
        // inter-pane strip (not only the center handleSizePx paint).
        // Theme `bg-clip-content` keeps chrome painted on the center
        // content box only (padding stays transparent host chrome).
        // Under its gutter the strip is the whole box, its padding cut
        // to fit inside it.
        isHorizontal
          ? {
              ...dividerTouchStyle,
              width: drawnGutterPx,
              flexShrink: 0,
              boxSizing: "border-box",
              paddingLeft: Math.min(resolvedGapPx, drawnGutterPx) / 2,
              paddingRight: Math.min(resolvedGapPx, drawnGutterPx) / 2,
            }
          : {
              ...dividerTouchStyle,
              height: drawnGutterPx,
              flexShrink: 0,
              boxSizing: "border-box",
              paddingTop: Math.min(resolvedGapPx, drawnGutterPx) / 2,
              paddingBottom: Math.min(resolvedGapPx, drawnGutterPx) / 2,
            }
      }
    />
  ) : renderStaticGapSpacer ? (
    <div
      aria-hidden="true"
      data-static-gap-spacer=""
      className="shrink-0 bg-transparent"
      style={
        isHorizontal
          ? { width: drawnGutterPx, height: "100%" }
          : { height: drawnGutterPx, width: "100%" }
      }
    />
  ) : null;
}
