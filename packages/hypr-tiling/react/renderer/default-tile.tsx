"use client";

import * as React from "react";
import {
  resolveDragChrome,
  resolvePaneDropAffordanceClasses,
  themeJoin,
  type TilingTheme,
  type TilingThemeDragChromeTokens,
  useTilingTheme,
} from "../theme";
import type { TilingDefaultTileProps } from "../types";
import { rgbaFromHex } from "./colors";
import { defaultTileDropLayer } from "./default-tile-drop-layer";
import { defaultTileHeader } from "./default-tile-header";
import { PaneHitZoneOverlay } from "./pane-hit-zone-overlay";

/** The built-in pane: its header, its body, and the drop layer while a drag is over it. */
export function DefaultTilingTile(props: TilingDefaultTileProps): React.ReactElement {
  const {
    leafId,
    tile,
    paneBodyRenderMode,
    isDragSource,
    isDropTarget,
    isFocused,
    preview,
    showDropIntentDebug,
    paneHitZonesAlpha,
    paneHitZoneDebug,
    observabilityColors,
    observabilityColorEnables,
    isDropEligible,
    isHoveringDropCandidate,
    isInvalidDrop,
    onFocus,
    onPointerMove,
    onPointerLeave,
  } = props;
  const theme: TilingTheme = useTilingTheme();
  const dragChrome: TilingThemeDragChromeTokens = resolveDragChrome(theme);
  const shouldRenderPaneContent: boolean =
    paneBodyRenderMode === "render-content";
  const shouldRenderDropLayer: boolean =
    isDropTarget || preview != null || isInvalidDrop;
  const dragSourceBorderStyle: React.CSSProperties =
    isDragSource && observabilityColorEnables.dragSourceBorderEnabled
      ? {
          borderColor: rgbaFromHex(
            observabilityColors.dragSourceBorderColorHex,
            0.85,
            [240, 171, 252],
          ),
        }
      : {};

  return (
    <article
      className={themeJoin(theme)(
        // The box itself. No UA outline: the focus frame is the theme's
        // border/glow (Shift alone promotes `:focus-visible` on this focusable
        // article).
        "hpt-tile",
        // Pane host shell: the active theme's pane-surface token (bg/gradient,
        // radius, shadow/rim, backdrop-filter) tinted with the pane's accent.
        // No resting BORDER outline from the surface itself: focus, drop-target
        // / eligibility / invalid rings, and the drag-source observability
        // border all supply their own width when active. A backdrop-filter in
        // the surface token creates a containing block for position:fixed
        // DESCENDANTS only — the drag cursor is portaled to the overlay portal
        // container (default `document.body`, see `overlayPortalContainer`;
        // not a descendant), so this never reintroduces drift.
        theme.paneShell.surface,
        theme.resolvePaneAccentSurface(tile.accent),
        // Drop-affordance rings. The hover-target / resolved-target highlight
        // (which reused the accent focus color) is intentionally GONE — during a
        // drag the only focus affordance is the dragged pane, and the
        // destination is shown by the drop preview. Only the rose invalid-drop
        // ring remains (the faint dashed eligibility hint was removed in
        // `773dcff`; `resolvePaneDropAffordanceClasses` now emits the
        // invalid-drop ring alone).
        resolvePaneDropAffordanceClasses(theme, {
          isDropEligible,
          isHoveringDropCandidate,
          isDropTarget,
          isInvalidDrop,
        }),
        // Source-pane dimming is NOT applied here: the renderer dims the whole
        // leaf wrapper (`dragChrome.sourcePane`) so a custom `renderTile` and
        // this default tile dim identically — one opacity over the entire pane.
        isDragSource && observabilityColorEnables.dragSourceBorderEnabled
          ? "hpt-tile-drag-source"
          : "",
        isFocused ? theme.resolveFocusFrame(tile.accent) : "",
      )}
      data-hpt-accent={tile.accent}
      style={dragSourceBorderStyle}
      data-leaf-id={leafId}
      tabIndex={0}
      onFocus={onFocus}
      onClick={onFocus}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      {paneHitZoneDebug != null ? (
        <PaneHitZoneOverlay
          paneHitZoneDebug={paneHitZoneDebug}
          paneHitZonesAlpha={paneHitZonesAlpha}
          showDropIntentDebug={showDropIntentDebug}
          observabilityColors={observabilityColors}
        />
      ) : null}
      {shouldRenderDropLayer ? defaultTileDropLayer(props, dragChrome, themeJoin(theme)) : null}
      {defaultTileHeader(props, theme)}

      <div data-hpt-tile-body="" className={theme.paneShell.bodyText}>
        {shouldRenderPaneContent ? (
          <React.Fragment key="pane-content-visible">
            {tile.content != null
              ? tile.content
              : (tile.rows ?? []).map(
                  (row: string, rowIndex: number): React.ReactElement => (
                    <div
                      key={`${tile.id}-row-${rowIndex}`}
                      className="hpt-pane-row"
                    >
                      {row}
                    </div>
                  ),
                )}
          </React.Fragment>
        ) : null}
      </div>
    </article>
  );
}
