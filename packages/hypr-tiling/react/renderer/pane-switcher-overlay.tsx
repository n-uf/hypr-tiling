"use client";

import * as React from "react";
import { themeJoin, type TilingTheme, useTilingTheme } from "../theme";
import type { TilingTile } from "../types";

export interface PaneTabDescriptor {
  leafId: string;
  title: string;
  accent: TilingTile["accent"];
}

export const PANE_SWITCHER_OVERLAY_Z_INDEX: number = 240;

/**
 * macOS Cmd+Tab-style centered switcher overlay. Lists every pane as a small
 * card (number + title) and highlights the currently-selected pane. Driven by
 * the held-modifier cycle flow; clicking a card commits that selection
 * immediately. Keyboard-first, but pointer-interactive for parity with the OS
 * switcher.
 */
export function PaneSwitcherOverlay({
  tabs,
  selectedLeafId,
  onSelect,
}: {
  tabs: ReadonlyArray<PaneTabDescriptor>;
  selectedLeafId: string;
  onSelect: (leafId: string) => void;
}): React.ReactElement {
  const theme: TilingTheme = useTilingTheme();
  return (
    <div
      data-hpt-pane-switcher=""
      style={{ zIndex: PANE_SWITCHER_OVERLAY_Z_INDEX }}
      role="dialog"
      aria-label="pane switcher"
    >
      <div data-hpt-pane-switcher-card="" className={theme.topBar.switcherCard}>
        <div className="hpt-switcher-hint">
          switch pane — hold modifier, release to commit, esc to cancel
        </div>
        <div data-hpt-pane-switcher-list="">
          {tabs.map(
            (tab: PaneTabDescriptor, tabIndex: number): React.ReactElement => {
              const isSelected: boolean = tab.leafId === selectedLeafId;
              return (
                <button
                  key={`pane-switcher-${tab.leafId}`}
                  type="button"
                  aria-current={isSelected}
                  title={`select pane ${tab.leafId} (Alt+${tabIndex + 1})`}
                  onClick={(): void => onSelect(tab.leafId)}
                  data-hpt-accent={tab.accent}
                  className={themeJoin(theme)(
                    "hpt-switcher-key",
                    isSelected
                      ? theme.resolveTabActive(tab.accent)
                      : theme.topBar.switcherCardInactive,
                  )}
                >
                  <span className="hpt-switcher-number">
                    {tabIndex + 1}
                  </span>
                  <span className="hpt-switcher-title">
                    {tab.title}
                  </span>
                </button>
              );
            },
          )}
        </div>
      </div>
    </div>
  );
}
