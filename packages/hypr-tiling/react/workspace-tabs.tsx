/**
 * Headless workspace tab strip:
 * `useTilingWorkspaceTabs` owns the WAI-ARIA `tablist` / `tab` semantics,
 * roving focus, the keyboard model (arrows / Home / End / Enter / F2 /
 * Delete), rename + close affordance hooks and the drop-target wiring to the
 * renderer (`resolveExternalDragHover` hit-tests the registered tab rects, so
 * the host never writes one). It paints NOTHING: the only classes it emits
 * are the theme's `workspaceTab*` tokens (absent by default). The render-prop
 * `TilingWorkspaceTabs` is the same hook for hosts that prefer JSX.
 */
export { TilingWorkspaceTabs, type TilingWorkspaceTabsProps } from "./workspace-tabs/tiling-workspace-tabs";
export type {
  TilingWorkspacePanelElementProps,
  TilingWorkspaceTab,
  TilingWorkspaceTabElementProps,
  TilingWorkspaceTablistElementProps,
  UseTilingWorkspaceTabsOptions,
  UseTilingWorkspaceTabsResult,
} from "./workspace-tabs/types";
export { useTilingWorkspaceTabs } from "./workspace-tabs/use-tiling-workspace-tabs";
