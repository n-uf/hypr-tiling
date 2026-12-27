// The Phone view's second set of workspace tabs, in the frame's own menu bar: the same workspaces and the same panel as
// the desktop's tabs above it, with ids of its own. A pane dropped on either set goes to that workspace, and both
// mark it while the pane is over one.
import * as React from "react";
import type {
  TilingExternalDragHover,
  TilingExternalDragHoverResolver,
  TilingTheme,
  TilingWorkspaceSet,
} from "@n-uf/hypr-tiling";
import {
  useTilingWorkspaceTabs,
  type TilingWorkspaceTab,
  type UseTilingWorkspaceTabsResult,
} from "@n-uf/hypr-tiling/workspaces";

export function usePhoneViewTabs({
  workspaces,
  onWorkspacesChange,
  theme,
  desktop,
}: {
  workspaces: TilingWorkspaceSet;
  onWorkspacesChange: (next: TilingWorkspaceSet) => void;
  theme: TilingTheme | undefined;
  /** The desktop's tabs, whose panel these open too. */
  desktop: UseTilingWorkspaceTabsResult;
}): Pick<UseTilingWorkspaceTabsResult, "tabs" | "tablistProps" | "rendererProps"> {
  const phone: UseTilingWorkspaceTabsResult = useTilingWorkspaceTabs({ workspaces, onWorkspacesChange, theme, idPrefix: "phone-view-workspace" });
  const { tabs, tablistProps, rendererProps: onPhone } = phone;
  const { panelProps, rendererProps: onDesktop } = desktop;
  return {
    tablistProps,
    tabs: React.useMemo(
      () =>
        tabs.map((tab: TilingWorkspaceTab): TilingWorkspaceTab => ({
          ...tab,
          tabProps: { ...tab.tabProps, "aria-controls": panelProps(tab.workspace.id).id },
        })),
      [tabs, panelProps],
    ),
    rendererProps: React.useMemo(
      () => ({
        resolveExternalDragHover: (...at: Parameters<TilingExternalDragHoverResolver>) => onPhone.resolveExternalDragHover(...at) ?? onDesktop.resolveExternalDragHover(...at),
        onExternalDragHoverChange: (hover: TilingExternalDragHover | null): void => {
          onPhone.onExternalDragHoverChange(hover);
          onDesktop.onExternalDragHoverChange(hover);
        },
      }),
      [onPhone, onDesktop],
    ),
  };
}
