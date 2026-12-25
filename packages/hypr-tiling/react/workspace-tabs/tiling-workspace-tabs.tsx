import type * as React from "react";
import type { UseTilingWorkspaceTabsOptions, UseTilingWorkspaceTabsResult } from "./types";
import { useTilingWorkspaceTabs } from "./use-tiling-workspace-tabs";

/** Props of {@link TilingWorkspaceTabs}: the hook options plus the render prop. */
export interface TilingWorkspaceTabsProps extends UseTilingWorkspaceTabsOptions {
  /** Receives the hook result; return the strip's markup. */
  readonly children: (tabs: UseTilingWorkspaceTabsResult) => React.ReactNode;
}

/**
 * Render-prop form of {@link useTilingWorkspaceTabs}. Paints nothing itself.
 *
 * @example
 * ```tsx
 * <TilingWorkspaceTabs workspaces={set} onWorkspacesChange={setSet}>
 *   {({ tabs, tablistProps }) => (
 *     <div {...tablistProps}>
 *       {tabs.map((tab) => (
 *         <button key={tab.workspace.id} {...tab.tabProps}>{tab.workspace.name}</button>
 *       ))}
 *     </div>
 *   )}
 * </TilingWorkspaceTabs>
 * ```
 */
export function TilingWorkspaceTabs({
  children,
  ...options
}: TilingWorkspaceTabsProps): React.ReactElement {
  const result: UseTilingWorkspaceTabsResult = useTilingWorkspaceTabs(options);
  return <>{children(result)}</>;
}
