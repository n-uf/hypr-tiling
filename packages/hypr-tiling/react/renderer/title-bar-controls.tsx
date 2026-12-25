"use client";

import * as React from "react";
import type { TilingPaneControlAvailability } from "../../engine/pane-controls";
import { themeJoin, type TilingTheme, useTilingTheme } from "../theme";
import type { TilingFocusDirection, TilingTitleBarSizingMode } from "../types";
import { disabledControlProps, refusedControlClasses } from "./header-control-classes";

/** Stops title-bar button pointer-downs from bubbling into the pane drag handle. @internal */
export function stopHeaderButtonPointerDown(event: React.PointerEvent<HTMLButtonElement>): void {
  event.stopPropagation();
}

interface TitleBarSizingButton {
  mode: TilingTitleBarSizingMode;
  label: string;
  compactLabel: string;
  title: string;
}

/**
 * Per-pane title-bar sizing actions. STATIC actions freeze the pane to its
 * MEASURED current bbox (the renderer measures + pins on click); FLEX clears the
 * pin. The pane the control lives in IS the target (no target-pane selector).
 */
const TITLE_BAR_SIZING_BUTTONS: ReadonlyArray<TitleBarSizingButton> = [
  {
    mode: "flexible",
    label: "flex",
    compactLabel: "f",
    title:
      "Flexible — ratio-distributed in both dimensions (clears any frozen size)",
  },
  {
    mode: "static-height",
    label: "h",
    compactLabel: "h",
    title:
      "Static height — freeze this pane's height to its current measured pixels",
  },
  {
    mode: "static-width",
    label: "w",
    compactLabel: "w",
    title:
      "Static width — freeze this pane's width to its current measured pixels",
  },
  {
    mode: "static-both",
    label: "both",
    compactLabel: "b",
    title:
      "Static both — freeze this pane's width and height to its current measured pixels",
  },
];

interface TitleBarAcquireButton {
  direction: TilingFocusDirection;
  glyph: string;
  title: string;
}

/**
 * Per-pane directional acquire-space actions, each the `acquire-space` command
 * toward its direction: claim the maximum available space in a direction via
 * `annexDirection` (evict every pane in the vector to the
 * edge, re-seed them into the complementary region pinned at minimum; falls
 * through to the `growLeafToward` ratio-push when nothing lies in the vector).
 */
const TITLE_BAR_ACQUIRE_BUTTONS: ReadonlyArray<TitleBarAcquireButton> = [
  {
    direction: "left",
    glyph: "\u2190",
    title: "Acquire space to the left (grow this pane leftward to the edge)",
  },
  {
    direction: "up",
    glyph: "\u2191",
    title: "Acquire space upward (grow this pane up to the edge)",
  },
  {
    direction: "down",
    glyph: "\u2193",
    title: "Acquire space downward (grow this pane down to the edge)",
  },
  {
    direction: "right",
    glyph: "\u2192",
    title: "Acquire space to the right (grow this pane rightward to the edge)",
  },
];

export function PaneTitleBarControls({
  leafId,
  isSizingEnabled,
  acquireSpace,
  activeSizingMode,
  compact,
  onSetSizingMode,
  onAcquireSpace,
}: {
  leafId: string;
  isSizingEnabled: boolean;
  /**
   * How each acquire-space arrow is drawn, from the router's verdict. `hidden` is a capability refusal, which hides
   * all four, the group included. An arrow the router refuses for what the layout says (an edge already reached)
   * stays in place, dimmed: the arrows must not move when a pane reaches an edge, which the Group control may.
   */
  acquireSpace: Readonly<Record<TilingFocusDirection, TilingPaneControlAvailability>>;
  activeSizingMode: TilingTitleBarSizingMode;
  compact: boolean;
  onSetSizingMode: (mode: TilingTitleBarSizingMode) => void;
  onAcquireSpace: (direction: TilingFocusDirection) => void;
}): React.ReactElement | null {
  const theme: TilingTheme = useTilingTheme();
  const isAcquireSpaceEnabled: boolean = TITLE_BAR_ACQUIRE_BUTTONS.some(
    (button: TitleBarAcquireButton): boolean => acquireSpace[button.direction] !== "hidden",
  );
  if (!isSizingEnabled && !isAcquireSpaceEnabled) {
    return null;
  }
  const join = themeJoin(theme);
  return (
    <div data-hpt-tile-control-group="" className="hpt-tile-controls">
      {isSizingEnabled ? (
        <div
          data-hpt-tile-control-group=""
          className="hpt-key-group"
          role="group"
          aria-label={`pane ${leafId} sizing`}
        >
          {TITLE_BAR_SIZING_BUTTONS.map(
            (button: TitleBarSizingButton): React.ReactElement => {
              const isActive: boolean = button.mode === activeSizingMode;
              return (
                <button
                  key={`size-${button.mode}`}
                  type="button"
                  draggable={false}
                  aria-pressed={isActive}
                  title={button.title}
                  aria-label={`${button.title} (pane ${leafId})`}
                  onPointerDown={(
                    event: React.PointerEvent<HTMLButtonElement>,
                  ): void => {
                    event.stopPropagation();
                  }}
                  onClick={(
                    event: React.MouseEvent<HTMLButtonElement>,
                  ): void => {
                    event.stopPropagation();
                    // A press on the mode shown pressed unpins: it never stores the length the pane is drawn at.
                    onSetSizingMode(isActive ? "flexible" : button.mode);
                  }}
                  className={join(
                    "hpt-size-key",
                    compact ? "hpt-size-key-compact" : "",
                    isActive ? "hpt-size-key-on" : "hpt-size-key-off",
                    theme.paneHeader.controlFocus,
                  )}
                >
                  {compact ? button.compactLabel : button.label}
                </button>
              );
            },
          )}
        </div>
      ) : null}
      {isAcquireSpaceEnabled ? (
        <div
          data-hpt-tile-control-group=""
          className="hpt-key-group"
          role="group"
          aria-label={`pane ${leafId} acquire space`}
        >
          {TITLE_BAR_ACQUIRE_BUTTONS.map(
            (button: TitleBarAcquireButton): React.ReactElement => (
              <button
                key={`acquire-${button.direction}`}
                type="button"
                draggable={false}
                title={button.title}
                aria-label={`${button.title} (pane ${leafId})`}
                {...disabledControlProps(acquireSpace[button.direction])}
                onPointerDown={stopHeaderButtonPointerDown}
                onClick={(event: React.MouseEvent<HTMLButtonElement>): void => {
                  event.stopPropagation();
                  onAcquireSpace(button.direction);
                }}
                className={join(
                  compact ? "hpt-key hpt-key-compact hpt-arrow-key" : "hpt-key hpt-arrow-key",
                  theme.paneHeader.controlFocus,
                  acquireSpace[button.direction] === "disabled"
                    ? refusedControlClasses(theme)
                    : "hpt-arrow-key-live",
                )}
              >
                <span aria-hidden>{button.glyph}</span>
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
