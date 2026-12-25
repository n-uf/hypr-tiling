"use client";

import * as React from "react";
import { TILING_TILE_ACCENT_SWATCHES } from "../../engine/accent-hues";
import { cn } from "../cn";
import { TILING_THEMES, type TilingTheme, type TilingThemeId, useTilingTheme } from "../theme";
import type { TilingTileAccent, TilingTileAccentSwatch } from "../types";

/**
 * Accent-picker config handed to the top-bar tab strip. Present only when the
 * consumer wires `onTileAccentChange`; carries the focused tile's current
 * accent (for the active-swatch ring) and a commit callback already bound to
 * the focused tile id.
 */
export interface PaneTabStripAccentPicker {
  activeAccent: TilingTileAccent;
  onSelect: (accent: TilingTileAccent) => void;
}

/**
 * Theme-switcher config handed to the top-bar tab strip. Present only when the
 * consumer wires `onThemeChange`; carries the active theme id (for the
 * active-chip highlight) and a commit callback. Mirrors the accent picker.
 */
export interface PaneTabStripThemePicker {
  /**
   * The active theme's id for the active-chip highlight. Wide (`TilingTheme["id"]`)
   * because a consumer-authored `theme` prop can carry a custom id — such an id
   * simply matches no built-in chip. The switcher itself stays built-ins-only.
   */
  activeThemeId: TilingTheme["id"];
  onSelect: (themeId: TilingThemeId) => void;
}

export function PaneLabChrome({
  isPaneContentVisible,
  showContentToggle,
  accentPicker,
  themePicker,
  onPaneContentVisibilityChange,
}: {
  isPaneContentVisible: boolean;
  showContentToggle: boolean;
  accentPicker: PaneTabStripAccentPicker | null;
  themePicker: PaneTabStripThemePicker | null;
  onPaneContentVisibilityChange: (nextVisible: boolean) => void;
}): React.ReactElement {
  const theme: TilingTheme = useTilingTheme();
  return (
    <div data-hpt-top-bar="" className={theme.topBar.container}>
      <div
        data-hpt-top-bar-title=""
        aria-label="hypr tiling title"
        className={theme.topBar.titleText}
      >
        HYPR TILING
      </div>
      {themePicker != null ? (
        <div
          data-hpt-top-bar-group=""
          role="group"
          aria-label="renderer theme"
          className={theme.topBar.controlGroup}
        >
          {TILING_THEMES.map((entry: TilingTheme): React.ReactElement => {
            // TILING_THEMES enumerates the built-in registry only, so every
            // entry's id is a `TilingThemeId` member (the widened `TilingTheme["id"]`
            // admits consumer-minted ids that never appear in this list).
            const entryThemeId: TilingThemeId = entry.id as TilingThemeId;
            const isActiveTheme: boolean =
              entry.id === themePicker.activeThemeId;
            return (
              <button
                key={`theme-${entry.id}`}
                type="button"
                aria-label={`set renderer theme to ${entry.label}`}
                aria-pressed={isActiveTheme}
                title={entry.label}
                onClick={(): void => themePicker.onSelect(entryThemeId)}
                className={cn(
                  "rounded px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors",
                  isActiveTheme
                    ? "bg-white/15 text-white"
                    : "text-slate-400 hover:bg-white/5 hover:text-slate-100",
                )}
              >
                {entry.label}
              </button>
            );
          })}
        </div>
      ) : null}
      {accentPicker != null ? (
        <div
          data-hpt-top-bar-group=""
          role="group"
          aria-label="focused pane accent palette"
          className={theme.topBar.pickerGroup}
        >
          {TILING_TILE_ACCENT_SWATCHES.map(
            (swatch: TilingTileAccentSwatch): React.ReactElement => {
              const isActiveAccent: boolean =
                swatch.accent === accentPicker.activeAccent;
              return (
                <button
                  key={`accent-${swatch.accent}`}
                  type="button"
                  aria-label={`set focused pane accent to ${swatch.label}`}
                  aria-pressed={isActiveAccent}
                  title={swatch.label}
                  onClick={(): void => accentPicker.onSelect(swatch.accent)}
                  className={cn(
                    "h-3.5 w-3.5 rounded-full border transition-transform hover:scale-110",
                    swatch.swatchClassName,
                    isActiveAccent
                      ? "border-white ring-1 ring-white/70"
                      : "border-white/25",
                  )}
                />
              );
            },
          )}
        </div>
      ) : null}
      {showContentToggle ? (
        <label
          data-hpt-top-bar-toggle=""
          className="flex shrink-0 cursor-pointer select-none items-center gap-1 px-1 py-1 font-mono text-[8px] uppercase tracking-[0.1em] text-slate-400 hover:text-slate-100"
          title={
            isPaneContentVisible ? "Hide pane content" : "Show pane content"
          }
        >
          <input
            type="checkbox"
            className="h-3 w-3 accent-slate-400"
            checked={isPaneContentVisible}
            onChange={(event: React.ChangeEvent<HTMLInputElement>): void => {
              onPaneContentVisibilityChange(event.currentTarget.checked);
            }}
            aria-label={
              isPaneContentVisible ? "hide pane content" : "show pane content"
            }
          />
          content
        </label>
      ) : null}
    </div>
  );
}
