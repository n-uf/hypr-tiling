"use client";

import * as React from "react";
import { cn } from "../../../cn";
import {
  DROP_INDICATOR_OVER_FADED_PANE_Z_INDEX,
  DROP_INDICATOR_Z_INDEX,
  SWAP_COLOR,
  SWAP_WASH_Z_INDEX,
} from "../../stacking";
import { resolveTile } from "../../tile-lookup";
import type { RenderedPanes } from "../branch/use-rendered-panes";

/**
 * Indicator mode: where the pane will land, drawn above the resting panes
 * and below the dragged one; it jumps between targets (no animation).
 */
export function DropIndicator({ state }: { readonly state: RenderedPanes }): React.ReactElement | null {
  const {
    look: { dragChrome },
    lift: { dropIndicatorRect },
    held: { resolvedHeldLook },
  } = state;
  return dropIndicatorRect != null ? (
    <div
      className={cn("pointer-events-none absolute", dragChrome.dropIndicator)}
      data-hpt-drop-indicator=""
      aria-hidden
      style={{
        left: dropIndicatorRect.x,
        top: dropIndicatorRect.y,
        width: dropIndicatorRect.width,
        height: dropIndicatorRect.height,
        zIndex:
          resolvedHeldLook === "fade"
            ? DROP_INDICATOR_OVER_FADED_PANE_Z_INDEX
            : DROP_INDICATOR_Z_INDEX,
      }}
    />
  ) : null;
}

/**
 * A held swap, in the indicator: where the partner lands (the pane's old
 * place, reopened) is marked by a tinted wash in the swap colour with ⇄ and
 * the partner's name. No frame, outline or shadow; above the held pane, so
 * no held look hides it.
 */
export function SwapWash({ state }: { readonly state: RenderedPanes }): React.ReactElement | null {
  const {
    props: { tiles },
    hit: { isLiveDragging },
    live: { shownSnap, swapPreview },
  } = state;
  const swapWashTitle: string | null =
    swapPreview == null
      ? null
      : (resolveTile(tiles, swapPreview.partnerTileId)?.title ?? swapPreview.partnerTileId);
  return (
    // Indicator only: snap to slot draws a held swap landed, the partner plainly in the old place.
    isLiveDragging && swapPreview != null && !shownSnap ? (
      <div
        className="pointer-events-none absolute"
        data-hpt-swap-wash=""
        data-hpt-swap-partner={swapPreview.partnerTileId}
        aria-hidden
        style={{
          left: swapPreview.partnerRect.x,
          top: swapPreview.partnerRect.y,
          width: swapPreview.partnerRect.width,
          height: swapPreview.partnerRect.height,
          zIndex: SWAP_WASH_Z_INDEX,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          padding: 12,
          border: "none",
          outline: "none",
          boxShadow: "none",
          borderRadius: 8,
          background: `color-mix(in srgb, ${SWAP_COLOR} 26%, transparent)`,
          backdropFilter: "blur(3px)",
          WebkitBackdropFilter: "blur(3px)",
          color: SWAP_COLOR,
          fontWeight: 650,
          fontSize: 14,
          lineHeight: 1.25,
          textAlign: "center",
          overflow: "hidden",
        }}
      >
        <span style={{ fontSize: 18 }}>⇄</span>
        <span style={{ maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {swapWashTitle}
        </span>
      </div>
    ) : null
  );
}
