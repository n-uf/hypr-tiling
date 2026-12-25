"use client";

import * as React from "react";
import { tabDoubleClickMaximizeCommand } from "../../../../engine/commands";
import { PaneLabChrome } from "../../pane-lab-chrome";
import { PaneTabStrip } from "../../pane-tab-strip";
import type { RenderedPanes } from "../branch/use-rendered-panes";

/** The bars above the panes: the lab chrome, and the pane tab strip where it is placed on top. */
export function TopBars({ state }: { readonly state: RenderedPanes }): React.ReactElement {
  const {
    props: { renderPaneTabLabel },
    switches: {
      paneTabStripOptions, showContentToggle, isPaneContentVisible, setIsPaneContentVisible,
      tabDoubleClickMaximizeEnabled,
    },
    tabs: { paneStripTabs, showPaneTabStrip, tabStripAccentPicker, tabStripThemePicker, showPaneLabChrome },
    cursor: { prefersReducedMotion },
    dispatch: { dispatchCommand, activatePaneTab },
  } = state;
  return (
    <>
      {showPaneLabChrome ? (
        <div data-hpt-bar-slot="top" className="mb-1.5 shrink-0">
          <PaneLabChrome
            isPaneContentVisible={isPaneContentVisible}
            showContentToggle={showContentToggle}
            accentPicker={tabStripAccentPicker}
            themePicker={tabStripThemePicker}
            onPaneContentVisibilityChange={setIsPaneContentVisible}
          />
        </div>
      ) : null}
      {showPaneTabStrip && paneTabStripOptions.placement === "top" ? (
        <div data-hpt-bar-slot="top" className="mb-1.5 shrink-0">
          <PaneTabStrip
            tabs={paneStripTabs}
            options={paneTabStripOptions}
            renderTabLabel={renderPaneTabLabel}
            prefersReducedMotion={prefersReducedMotion}
            onSelect={activatePaneTab}
            onTabDoubleClickMaximize={
              tabDoubleClickMaximizeEnabled
                ? (leafId: string): void => {
                    dispatchCommand(tabDoubleClickMaximizeCommand(leafId));
                  }
                : null
            }
          />
        </div>
      ) : null}
    </>
  );
}

/** The pane tab strip, where it is placed at the bottom. */
export function BottomBar({ state }: { readonly state: RenderedPanes }): React.ReactElement | null {
  const {
    props: { renderPaneTabLabel },
    switches: { paneTabStripOptions, tabDoubleClickMaximizeEnabled },
    tabs: { paneStripTabs, showPaneTabStrip },
    cursor: { prefersReducedMotion },
    dispatch: { dispatchCommand, activatePaneTab },
  } = state;
  return showPaneTabStrip && paneTabStripOptions.placement === "bottom" ? (
    <div data-hpt-bar-slot="bottom" className="mt-1.5 shrink-0">
      <PaneTabStrip
        tabs={paneStripTabs}
        options={paneTabStripOptions}
        renderTabLabel={renderPaneTabLabel}
        prefersReducedMotion={prefersReducedMotion}
        onSelect={activatePaneTab}
        onTabDoubleClickMaximize={
          tabDoubleClickMaximizeEnabled
            ? (leafId: string): void => {
                dispatchCommand(tabDoubleClickMaximizeCommand(leafId));
              }
            : null
        }
      />
    </div>
  ) : null;
}
