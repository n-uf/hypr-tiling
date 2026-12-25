"use client";

import * as React from "react";
import { TabStrip, type TabStripItem } from "../group-tab-strip";
import type { ResolvedTilingPaneTabStripOptions, TilingPaneTab } from "../types";

export function PaneTabStrip({
  tabs,
  options,
  renderTabLabel = options.renderTabLabel,
  prefersReducedMotion,
  onSelect,
  onTabDoubleClickMaximize,
}: {
  tabs: ReadonlyArray<TilingPaneTab>;
  options: ResolvedTilingPaneTabStripOptions;
  /** The renderer's `renderPaneTabLabel`; the capability's label where it is unset. */
  renderTabLabel?: (tab: TilingPaneTab) => React.ReactNode;
  prefersReducedMotion: boolean;
  onSelect: (leafId: string) => void;
  /**
   * Toggle the tab's leaf maximize on a double-click of the tab, or `null` when
   * the `tabDoubleClickMaximize` capability (or `maximize`) is disabled — in
   * which case no double-click handler is wired and single-click activation is
   * the only tab behavior. A real `onDoubleClick` (`dblclick`) handler is used
   * so the single-click activation (`onSelect`) is never the surface that fires
   * the toggle.
   */
  onTabDoubleClickMaximize: ((leafId: string) => void) | null;
}): React.ReactElement {
  const anyMaximized: boolean = tabs.some(
    (tab: TilingPaneTab): boolean => tab.maximized,
  );
  const items: ReadonlyArray<TabStripItem> = tabs.map(
    (tab: TilingPaneTab): TabStripItem => ({
      id: tab.leafId,
      title: tab.title,
      selected: anyMaximized ? tab.maximized : tab.active,
    }),
  );
  return (
    <TabStrip
      items={items}
      theme={options.theme}
      height={options.height}
      prefersReducedMotion={prefersReducedMotion}
      ariaLabel="tiling panes"
      className="hpt-pane-tab-strip"
      placement={options.placement}
      placementAttrName="data-hpt-pane-tab-placement"
      isMergeTarget={false}
      setRef={null}
      onActivate={(index: number): void => {
        const tab: TilingPaneTab | undefined = tabs[index];
        if (tab != null) {
          onSelect(tab.leafId);
        }
      }}
      onTabDoubleClick={
        onTabDoubleClickMaximize != null
          ? (index: number): void => {
              const tab: TilingPaneTab | undefined = tabs[index];
              if (tab != null) {
                onTabDoubleClickMaximize(tab.leafId);
              }
            }
          : null
      }
      renderItemLabel={(item: TabStripItem, index: number): React.ReactNode => {
        const tab: TilingPaneTab | undefined = tabs[index];
        if (tab == null) {
          return item.title;
        }
        return renderTabLabel != null ? renderTabLabel(tab) : tab.title;
      }}
      trailing={null}
      tabIndexAttrName={null}
      nested={false}
    />
  );
}
