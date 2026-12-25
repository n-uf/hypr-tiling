"use client";

import * as React from "react";
import { tabDoubleClickMaximizeCommand } from "../../../../engine/commands";
import { PaneLabChrome } from "../../pane-lab-chrome";
import { PaneTabStrip } from "../../pane-tab-strip";
import type { RenderedPanes } from "../branch/use-rendered-panes";

function PaneStripBar({
  state,
  placement,
}: {
  readonly state: RenderedPanes;
  readonly placement: "top" | "bottom";
}): React.ReactElement | null {
  const {
    props: { renderPaneTabLabel },
    switches: { paneTabStripOptions, tabDoubleClickMaximizeEnabled },
    tabs: { paneStripTabs, showPaneTabStrip },
    cursor: { prefersReducedMotion },
    dispatch: { dispatchCommand, activatePaneTab },
  } = state;
  if (!showPaneTabStrip || paneTabStripOptions.placement !== placement) {
    return null;
  }
  return (
    <div
      data-hpt-bar-slot={placement}
      className={placement === "top" ? "mb-1.5 shrink-0" : "mt-1.5 shrink-0"}
    >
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
  );
}

/** The bars above the panes: the lab chrome, and the pane tab strip where it is placed on top. */
export function TopBars({ state }: { readonly state: RenderedPanes }): React.ReactElement {
  const {
    switches: { showContentToggle, isPaneContentVisible, setIsPaneContentVisible },
    tabs: { tabStripAccentPicker, tabStripThemePicker, showPaneLabChrome },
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
      <PaneStripBar state={state} placement="top" />
    </>
  );
}

/** The pane tab strip, where it is placed at the bottom. */
export function BottomBar({ state }: { readonly state: RenderedPanes }): React.ReactElement | null {
  return <PaneStripBar state={state} placement="bottom" />;
}
