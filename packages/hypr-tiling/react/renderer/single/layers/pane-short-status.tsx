"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { paneShortCaretStyle } from "../../pane-short-place";
import { PANE_SWITCHER_OVERLAY_Z_INDEX } from "../../pane-switcher-overlay";
import type { RenderedPanes } from "../branch/use-rendered-panes";

/**
 * The one status element: the words for a pane that came up short, in the host's `statusContainer` where
 * it resolves to an element (unplaced and unstyled), else by that pane (always mounted, so the
 * announcement is heard; always visible, so empty means zero size with nothing in it; only the card inside
 * comes and goes; never takes focus or a press).
 */
export function PaneShortStatus({ state }: { readonly state: RenderedPanes }): React.ReactNode {
  const {
    paneShort: { paneShortNote },
    look: { theme },
    words: { paneShortShown, statusHost },
  } = state;
  return statusHost != null ? (
      createPortal(
        <div role="status" data-hpt-pane-short={paneShortNote != null ? paneShortNote.tile : undefined}>
          {paneShortNote != null ? <span key={paneShortNote.report}>{paneShortNote.text}</span> : null}
        </div>,
        statusHost,
      )
    ) : (
    <div
      role="status"
      data-hpt-pane-short={paneShortShown != null ? paneShortShown.note.tile : undefined}
      style={{
        position: "absolute",
        left: paneShortShown?.left ?? 0,
        ...(paneShortShown?.bottom != null ? { bottom: paneShortShown.bottom } : { top: paneShortShown?.top ?? 0 }),
        maxWidth: paneShortShown != null ? paneShortShown.maxWidth : undefined,
        zIndex: PANE_SWITCHER_OVERLAY_Z_INDEX,
        pointerEvents: "none",
      }}
    >
      {paneShortShown != null ? (
        <div
          className={theme.topBar.switcherCard}
          // Blurred behind, so what the card lies over (another pane's title) never ghosts through the words.
          style={{
            position: "relative",
            padding: "5px 10px",
            maxWidth: "100%",
            fontSize: 12,
            lineHeight: "16px",
            pointerEvents: "none",
            boxSizing: "border-box",
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
            // Over another pane's title band: as tall as the band, the words centred in it.
            ...(paneShortShown.minHeight != null ? { minHeight: paneShortShown.minHeight, display: "flex", alignItems: "center" } : {}),
          }}
        >
          {paneShortShown.caret !== "none" ? (
            <div aria-hidden="true" className={theme.topBar.switcherCard} style={paneShortCaretStyle(paneShortShown.caret)} />
          ) : null}
          <span key={paneShortShown.note.report} className="hpt-pane-short-text">{paneShortShown.note.text}</span>
        </div>
      ) : null}
    </div>
    );
}
