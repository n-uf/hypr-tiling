import * as React from "react";
import { collectLeafFootprints, footprintsByLeafId, type TilingRect } from "../../../../engine/leaf-geometry";
import { findGroupContainingLeaf, findLeafById } from "../../../../engine/state";
import type {
  TilingGroupNode,
  TilingLeafNode,
  TilingPaneFootprint,
  TilingPaneTab,
  TilingTile,
  TilingTileAccent,
} from "../../../types";
import type { PaneTabStripAccentPicker, PaneTabStripThemePicker } from "../../pane-lab-chrome";
import type { PaneTabDescriptor } from "../../pane-switcher-overlay";
import { resolveTile } from "../../tile-lookup";
import type { InteractionState } from "../interaction/use-interaction-state";
import type { DrawnMaximize } from "./use-drawn-maximize";
import type { FoldFocus } from "./use-fold-focus";

/** The panes' footprints, the tabs of the strip and the switcher, and the top bar's pickers. */
export interface PaneTabs {
  readonly leafFootprintsById: ReadonlyMap<string, TilingPaneFootprint>;
  readonly paneStripTabs: ReadonlyArray<TilingPaneTab>;
  readonly paneTabs: ReadonlyArray<PaneTabDescriptor>;
  readonly showPaneTabStrip: boolean;
  readonly tabStripAccentPicker: PaneTabStripAccentPicker | null;
  readonly tabStripThemePicker: PaneTabStripThemePicker | null;
  readonly showPaneLabChrome: boolean;
}

export function usePaneTabs(stage: InteractionState & {
  readonly maximize: DrawnMaximize;
  readonly folds: FoldFocus;
}): PaneTabs {
  const {
    props: { layout, tiles, config, onTileAccentChange, onThemeChange },
    look: { theme },
    size: { viewportSize, activeTileSizing },
    switches: { isPaneSwitchingEnabled, showTabStripMode, showContentToggle },
    maximize: { activeFocusedLeafId, activeMaximizedLeafId, layoutForPaneTabs, paneTabLeafIds },
    folds: { layoutFoldPlan },
  } = stage;
  // Hit-testing, overlays and drag read the panes where they are drawn: with
  // folds, the open panes only (a pane on a spine has no footprint).
  const leafFootprintsById: ReadonlyMap<string, TilingPaneFootprint> =
    React.useMemo(
      (): ReadonlyMap<string, TilingPaneFootprint> =>
        layoutFoldPlan != null
          ? new Map<string, TilingPaneFootprint>(
              [...layoutFoldPlan.leaves].map(
                ([leafId, rect]: [string, TilingRect]): [
                  string,
                  TilingPaneFootprint,
                ] => [
                  leafId,
                  {
                    left: rect.x,
                    top: rect.y,
                    width: rect.width,
                    height: rect.height,
                  },
                ],
              ),
            )
          : footprintsByLeafId(
              collectLeafFootprints(
                layout,
                0,
                0,
                viewportSize.width,
                viewportSize.height,
                config,
                activeTileSizing,
              ),
            ),
      [activeTileSizing, config, layout, layoutFoldPlan, viewportSize.height, viewportSize.width],
    );
  const paneStripTabs: ReadonlyArray<TilingPaneTab> = React.useMemo(
    (): ReadonlyArray<TilingPaneTab> =>
      paneTabLeafIds.map((leafId: string, index: number): TilingPaneTab => {
        const leaf: TilingLeafNode | null = findLeafById(
          layoutForPaneTabs,
          leafId,
        );
        const tile: TilingTile | undefined =
          leaf != null ? resolveTile(tiles, leaf.tileId) : undefined;
        const group: TilingGroupNode | null = findGroupContainingLeaf(
          layout,
          leafId,
        );
        return {
          leafId,
          tileId: leaf?.tileId ?? leafId,
          title: tile?.title ?? leafId,
          active: leafId === activeFocusedLeafId,
          maximized: leafId === activeMaximizedLeafId,
          ordinal: index + 1,
          groupId: group?.id ?? null,
          memberCount: group?.members.length ?? 1,
        };
      }),
    [
      activeFocusedLeafId,
      activeMaximizedLeafId,
      layout,
      layoutForPaneTabs,
      paneTabLeafIds,
      tiles,
    ],
  );
  const paneTabs: ReadonlyArray<PaneTabDescriptor> = React.useMemo(
    (): ReadonlyArray<PaneTabDescriptor> =>
      paneStripTabs.map((tab: TilingPaneTab): PaneTabDescriptor => {
        const tile: TilingTile | undefined = resolveTile(tiles, tab.tileId);
        return {
          leafId: tab.leafId,
          title: tab.title,
          accent: tile?.accent ?? "cyan",
        };
      }),
    [paneStripTabs, tiles],
  );
  const showPaneTabStrip: boolean =
    isPaneSwitchingEnabled &&
    paneStripTabs.length > 0 &&
    (showTabStripMode === true ||
      (showTabStripMode === "maximized" && activeMaximizedLeafId != null));
  // Focused tile + its current accent — the target the top-bar accent picker
  // recolors. Null when nothing is focused or the focused leaf has no tile.
  const focusedTileAccentTarget: {
    tileId: string;
    accent: TilingTileAccent;
  } | null = React.useMemo(() => {
    if (activeFocusedLeafId == null) {
      return null;
    }
    const leaf: TilingLeafNode | null = findLeafById(
      layout,
      activeFocusedLeafId,
    );
    if (leaf == null) {
      return null;
    }
    const tile: TilingTile | undefined = resolveTile(tiles, leaf.tileId);
    if (tile == null) {
      return null;
    }
    return { tileId: leaf.tileId, accent: tile.accent ?? "cyan" };
  }, [activeFocusedLeafId, layout, tiles]);
  const tabStripAccentPicker: PaneTabStripAccentPicker | null =
    React.useMemo(() => {
      if (onTileAccentChange == null || focusedTileAccentTarget == null) {
        return null;
      }
      const targetTileId: string = focusedTileAccentTarget.tileId;
      return {
        activeAccent: focusedTileAccentTarget.accent,
        onSelect: (accent: TilingTileAccent): void =>
          onTileAccentChange(targetTileId, accent),
      };
    }, [focusedTileAccentTarget, onTileAccentChange]);
  // Theme switcher config for the top bar — present only when the consumer wires
  // `onThemeChange` (controlled `themeId`). Mirrors the accent-picker pattern:
  // the active theme id (for the active-chip highlight) + a commit callback.
  const tabStripThemePicker: PaneTabStripThemePicker | null =
    React.useMemo(() => {
      if (onThemeChange == null) {
        return null;
      }
      return {
        activeThemeId: theme.id,
        onSelect: onThemeChange,
      };
    }, [onThemeChange, theme.id]);
  const showPaneLabChrome: boolean =
    isPaneSwitchingEnabled &&
    showTabStripMode === true &&
    (tabStripThemePicker != null ||
      tabStripAccentPicker != null ||
      showContentToggle);
  return {
    leafFootprintsById, paneStripTabs, paneTabs, showPaneTabStrip, tabStripAccentPicker, tabStripThemePicker,
    showPaneLabChrome,
  };
}
