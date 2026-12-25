/** The headless tab strip, put together from its actions, its drop target and its entries. */
import * as React from "react";
import { useTilingTheme, type TilingTheme } from "../theme";
import type {
  TilingWorkspacePanelElementProps,
  TilingWorkspaceTab,
  TilingWorkspaceTablistElementProps,
  UseTilingWorkspaceTabsOptions,
  UseTilingWorkspaceTabsResult,
} from "./types";
import { useTabActions } from "./use-tab-actions";
import { useTabDropTarget } from "./use-tab-drop-target";
import { useTabEntries } from "./use-tab-entries";

const DEFAULT_ID_PREFIX: string = "hpt-workspace";

/**
 * Headless workspace tab strip over a controlled {@link TilingWorkspaceSet}.
 * Returns per-tab props (`role="tab"`, `aria-selected`, roving `tabIndex`,
 * keyboard handling), `tablist` / `tabpanel` props, rename / close
 * affordances, and the renderer props that make every tab a native drop
 * target. Renders nothing itself.
 */
export function useTilingWorkspaceTabs(
  options: UseTilingWorkspaceTabsOptions,
): UseTilingWorkspaceTabsResult {
  const {
    workspaces,
    onWorkspacesChange,
    idPrefix = DEFAULT_ID_PREFIX,
    orientation = "horizontal",
    activation = "manual",
    onRenameRequest,
    onCloseRequest,
    dropPlacement,
    theme: themeOption,
  } = options;
  const contextTheme: TilingTheme = useTilingTheme();
  const theme: TilingTheme = themeOption ?? contextTheme;

  const actions = useTabActions({ workspaces, onWorkspacesChange });
  const { dropTargetWorkspaceId, rendererProps } = useTabDropTarget(dropPlacement, actions);
  const tabs: ReadonlyArray<TilingWorkspaceTab> = useTabEntries(
    {
      workspaces,
      idPrefix,
      orientation,
      activation,
      onRenameRequest,
      onCloseRequest,
      theme,
      dropTargetWorkspaceId,
    },
    actions,
  );

  const activeTab: TilingWorkspaceTab | null =
    tabs.find((tab: TilingWorkspaceTab): boolean => tab.isActive) ?? null;

  const tablistProps: TilingWorkspaceTablistElementProps = React.useMemo(
    () => ({
      role: "tablist",
      "aria-orientation": orientation,
      className: theme.workspaceTabs,
    }),
    [orientation, theme.workspaceTabs],
  );

  const activeId: string = workspaces.activeId;
  const panelProps = React.useCallback(
    (workspaceId: string): TilingWorkspacePanelElementProps => ({
      role: "tabpanel",
      id: `${idPrefix}-panel-${workspaceId}`,
      "aria-labelledby": `${idPrefix}-tab-${workspaceId}`,
      hidden: workspaceId !== activeId,
    }),
    [activeId, idPrefix],
  );

  const { create, focusTab } = actions;
  return {
    tabs,
    activeTab,
    tablistProps,
    panelProps,
    dropTargetWorkspaceId,
    rendererProps,
    create,
    focusTab,
  };
}
