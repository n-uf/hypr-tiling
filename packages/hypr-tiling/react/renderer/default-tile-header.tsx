"use client";

import * as React from "react";
import { isMultiSelectModifierActive } from "../../engine/multi-selection";
import type { TilingPaneControlAvailability } from "../../engine/pane-controls";
import { titleBarSizingModeId } from "../../engine/pane-sizing";
import { cn } from "../cn";
import type { TilingTheme } from "../theme";
import { handleTouchAction, TilingPaneTitleBarContent } from "../tiling-pane-primitives";
import type { TilingDefaultTileProps } from "../types";
import { disabledControlProps, headerControlClasses } from "./header-control-classes";
import { PaneTitleBarControls } from "./title-bar-controls";

/** The default tile's title bar: its title, the host's middle slot and its controls. Uses no hooks. */
export function defaultTileHeader(
  {
    leafId,
    tile,
    paneWidthPx,
    isFocused,
    isRearrangeEnabled,
    isTouchRearrangeEnabled,
    isMaximized,
    isMaximizeEnabled,
    isTitleBarDoubleClickEnabled,
    onToggleMaximize,
    isTitleBarSizingEnabled,
    paneControls,
    widthSizingMode,
    heightSizingMode,
    onSetSizingMode,
    onAcquireSpace,
    isCollapsed,
    onToggleCollapse,
    isMultiSelectGroupingEnabled,
    isMultiSelected,
    multiSelectionAction: multiSelectionActionNow,
    multiSelectionCount,
    onToggleMultiSelect,
    onGroupMultiSelection,
    onHandlePointerDown,
  }: TilingDefaultTileProps,
  theme: TilingTheme,
): React.ReactElement {
  const isNarrowHeader: boolean = paneWidthPx < 430;
  // A selected pane offers the Group control whenever at least two entries are
  // selected: live when `group-multi-selection` would change the layout
  // ("group" or "add-to-group"), or disabled with a reason when the selection
  // cannot be grouped (such as two or more tab groups selected).
  const groupButtonLive: boolean =
    multiSelectionActionNow?.kind === "group" || multiSelectionActionNow?.kind === "add-to-group";
  const groupButtonUnavailable: boolean =
    multiSelectionActionNow?.kind === "unavailable" ||
    (multiSelectionCount >= 2 && multiSelectionActionNow == null);
  const showGroupButton: boolean = isMultiSelected && (groupButtonLive || groupButtonUnavailable);
  const groupButtonAvailability: TilingPaneControlAvailability = groupButtonLive ? "live" : "disabled";
  const groupButtonReason: string =
    multiSelectionActionNow?.kind === "unavailable" && multiSelectionActionNow.reason === "several-groups"
      ? "cannot group: multiple tabbed groups are selected (deselect to at most one group)"
      : "cannot group the current selection";
  const hideSubtitle: boolean = paneWidthPx < 340;

  return (
    <header
      data-hpt-tile-header=""
      onPointerDown={onHandlePointerDown}
      onClick={(event: React.MouseEvent<HTMLElement>): void => {
        // Alt/Opt+click toggles this pane's multi-selection membership
        // WITHOUT changing focus. Stop propagation so the article-level
        // `onClick={onFocus}` (which clears the selection + focuses) never
        // runs. A plain click falls through to the article handler unchanged.
        if (
          isMultiSelectGroupingEnabled &&
          isMultiSelectModifierActive(event)
        ) {
          event.stopPropagation();
          event.preventDefault();
          onToggleMultiSelect();
        }
      }}
      style={{ touchAction: handleTouchAction({ isTouchRearrangeEnabled, isTitleBarDoubleClickEnabled }) }}
      className={cn(
        theme.paneHeader.base,
        "gap-2",
        isRearrangeEnabled
          ? "cursor-grab active:cursor-grabbing"
          : "cursor-default",
        isFocused ? theme.paneHeader.focused : "",
        isMultiSelected ? theme.paneHeader.selected : "",
      )}
    >
      <div
        data-hpt-tile-title={tile.titleBarContent != null ? "capped" : ""}
        className={cn(
          "min-w-0 text-left",
          tile.titleBarContent != null ? "max-w-[40%] shrink-0" : "",
        )}
      >
        <div
          className={cn(
            theme.paneHeader.titleText,
            theme.resolveAccentText(tile.accent),
          )}
          title={tile.title}
        >
          {tile.title}
        </div>
        {!hideSubtitle ? (
          <div
            className={cn(
              "truncate font-mono text-[9px] uppercase tracking-[0.13em]",
              theme.paneShell.subtitleText,
            )}
            title={tile.description ?? "drag header to swap"}
          >
            {tile.description ?? "drag header to swap"}
          </div>
        ) : null}
      </div>
      {tile.titleBarContent != null ? (
        <TilingPaneTitleBarContent
          data-hpt-tile-titlebar-content=""
          className="min-w-0 flex-1 overflow-hidden"
        >
          {tile.titleBarContent}
        </TilingPaneTitleBarContent>
      ) : null}
      <div data-hpt-tile-controls="" className="ml-auto flex shrink-0 items-center gap-1.5">
        {isMultiSelected ? (
          <span
            aria-label={`pane ${leafId} selected`}
            title="selected (Alt/Opt+click to deselect)"
            className={cn(
              "flex shrink-0 items-center justify-center rounded-md border font-mono leading-none",
              isNarrowHeader ? "h-4 w-4 text-[10px]" : "h-5 w-5 text-[11px]",
              theme.paneHeader.selectedBadge,
            )}
          >
            <span aria-hidden>{"\u2713"}</span>
          </span>
        ) : null}
        {showGroupButton ? (
          <button
            type="button"
            draggable={false}
            {...disabledControlProps(groupButtonAvailability)}
            title={
              multiSelectionActionNow?.kind === "add-to-group"
                ? "add the selected panes to the selected group"
                : multiSelectionActionNow?.kind === "group"
                  ? "group selected panes into a tabbed group"
                  : groupButtonReason
            }
            aria-label={
              multiSelectionActionNow?.kind === "add-to-group"
                ? "add the selected panes to the selected group"
                : multiSelectionActionNow?.kind === "group"
                  ? `group ${leafId} with the selected panes`
                  : groupButtonReason
            }
            onPointerDown={(
              event: React.PointerEvent<HTMLButtonElement>,
            ): void => {
              event.stopPropagation();
            }}
            onClick={(event: React.MouseEvent<HTMLButtonElement>): void => {
              event.stopPropagation();
              if (groupButtonLive) {
                onGroupMultiSelection(leafId);
              }
            }}
            className={cn(
              "flex shrink-0 items-center justify-center rounded-md border font-mono uppercase leading-none tracking-[0.1em] transition-colors",
              isNarrowHeader
                ? "h-4 px-1.5 text-[9px]"
                : "h-5 px-2 text-[10px]",
              theme.paneHeader.controlFocus,
              headerControlClasses(theme, groupButtonLive, !groupButtonLive),
            )}
          >
            <span>{isNarrowHeader ? "GRP" : "GROUP"}</span>
          </button>
        ) : null}
        {paneControls.collapse !== "hidden" ? (
          <button
            type="button"
            draggable={false}
            aria-pressed={isCollapsed}
            {...disabledControlProps(paneControls.collapse)}
            title={
              isCollapsed
                ? "expand pane (restore from titlebar-only)"
                : "collapse pane to titlebar-only"
            }
            aria-label={
              isCollapsed
                ? `expand pane ${leafId}`
                : `collapse pane ${leafId} to titlebar`
            }
            onPointerDown={(
              event: React.PointerEvent<HTMLButtonElement>,
            ): void => {
              event.stopPropagation();
            }}
            onClick={(event: React.MouseEvent<HTMLButtonElement>): void => {
              event.stopPropagation();
              onToggleCollapse();
            }}
            className={cn(
              "flex shrink-0 items-center justify-center rounded-md border font-mono leading-none transition-colors",
              isNarrowHeader ? "h-4 w-4 text-[10px]" : "h-5 w-5 text-[11px]",
              theme.paneHeader.controlFocus,
              headerControlClasses(theme, isCollapsed, paneControls.collapse === "disabled"),
            )}
          >
            <span aria-hidden>{isCollapsed ? "\u25B8" : "\u25BE"}</span>
          </button>
        ) : null}
        {isMaximizeEnabled ? (
          <button
            type="button"
            draggable={false}
            aria-pressed={isMaximized}
            title={
              isMaximized ? "restore pane (Esc)" : "maximize pane (Alt+Enter)"
            }
            aria-label={
              isMaximized
                ? `restore pane ${leafId}`
                : `maximize pane ${leafId}`
            }
            onPointerDown={(
              event: React.PointerEvent<HTMLButtonElement>,
            ): void => {
              event.stopPropagation();
            }}
            onClick={(event: React.MouseEvent<HTMLButtonElement>): void => {
              event.stopPropagation();
              onToggleMaximize();
            }}
            className={cn(
              "flex shrink-0 items-center justify-center rounded-md border font-mono leading-none transition-colors",
              isNarrowHeader ? "h-4 w-4 text-[10px]" : "h-5 w-5 text-[11px]",
              theme.paneHeader.controlFocus,
              headerControlClasses(theme, isMaximized, false),
            )}
          >
            <span aria-hidden>{isMaximized ? "\u2715" : "\u2922"}</span>
          </button>
        ) : null}
        <PaneTitleBarControls
          leafId={leafId}
          isSizingEnabled={isTitleBarSizingEnabled}
          acquireSpace={paneControls.acquireSpace}
          activeSizingMode={titleBarSizingModeId(
            widthSizingMode,
            heightSizingMode,
          )}
          compact={isNarrowHeader}
          onSetSizingMode={onSetSizingMode}
          onAcquireSpace={onAcquireSpace}
        />
      </div>
    </header>
  );
}
