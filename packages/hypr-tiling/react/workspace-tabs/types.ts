/** What the workspace tab strip takes from its host and hands back. */
import type * as React from "react";
import type {
  TilingExternalDragHover,
  TilingExternalDragHoverResolver,
  TilingWorkspacePlacement,
} from "../../engine/types";
import type {
  CreateWorkspaceInput,
  TilingDeleteWorkspaceResult,
  TilingWorkspace,
  TilingWorkspaceSet,
} from "../../engine/workspace-set";
import type { TilingWorkspaceTabsOrientation } from "../../engine/workspace-tabs";
import type { TilingTheme } from "../theme";

/** Options of {@link useTilingWorkspaceTabs}. */
export interface UseTilingWorkspaceTabsOptions {
  /** The controlled workspace set the strip presents (the same object the renderer gets). */
  readonly workspaces: TilingWorkspaceSet;
  /** Receives the next set for every edit the strip performs (switch, rename, close, create). */
  readonly onWorkspacesChange: (workspaces: TilingWorkspaceSet) => void;
  /**
   * Prefix for the generated DOM ids: tabs are `${idPrefix}-tab-${workspaceId}`,
   * panels `${idPrefix}-panel-${workspaceId}`. Default `"hpt-workspace"`.
   */
  readonly idPrefix?: string;
  /** Arrow keys that move focus. Default `"horizontal"` (Left / Right). */
  readonly orientation?: TilingWorkspaceTabsOrientation;
  /**
   * `"manual"` (default, WAI-ARIA recommended for tabs that swap heavy
   * content): arrows move focus, Enter / Space activates. `"automatic"`:
   * moving focus also activates.
   */
  readonly activation?: "manual" | "automatic";
  /**
   * The rename affordance: F2 on a focused tab (or `tab.requestRename()`)
   * asks the host to open its editor; the host commits with
   * `tab.rename(name)`. Absent → F2 is not handled.
   */
  readonly onRenameRequest?: (workspace: TilingWorkspace) => void;
  /**
   * The close affordance: Delete on a focused tab (or `tab.requestClose()`)
   * asks the host to confirm; the host commits with `tab.close()`. Absent →
   * Delete is not handled.
   */
  readonly onCloseRequest?: (workspace: TilingWorkspace) => void;
  /**
   * Where a leaf dropped on a workspace's tab lands in that workspace.
   * Undefined → the engine default (root, second side).
   */
  readonly dropPlacement?: (workspace: TilingWorkspace) => TilingWorkspacePlacement | undefined;
  /**
   * Theme whose `workspaceTab*` tokens class the strip. Default: the
   * `TilingThemeProvider` context, else the library default theme.
   */
  readonly theme?: TilingTheme;
}

/** Props {@link TilingWorkspaceTab.tabProps} hands to the `tab` element. */
export interface TilingWorkspaceTabElementProps {
  /** WAI-ARIA role. */
  readonly role: "tab";
  /** `${idPrefix}-tab-${workspaceId}` — also the drop target's `targetId`. */
  readonly id: string;
  /** Keeps a `<button>` out of form submission. */
  readonly type: "button";
  /** `true` on the set's active workspace. */
  readonly "aria-selected": boolean;
  /** The matching `tabpanel` id. */
  readonly "aria-controls": string;
  /** Roving focus: `0` on the focused tab, `-1` elsewhere. */
  readonly tabIndex: 0 | -1;
  /** Theme `workspaceTab` (+ `workspaceTabActive` / `workspaceTabDropTarget`) tokens; `undefined` when unstyled. */
  readonly className: string | undefined;
  /** The workspace id, for styling hooks and tests. */
  readonly "data-workspace-id": string;
  /** Present (`""`) on the active tab. */
  readonly "data-active": "" | undefined;
  /** Present (`""`) while a dragged leaf hovers this tab. */
  readonly "data-drop-target": "" | undefined;
  /** Registers the element for focus management and drop hit-testing. */
  readonly ref: (element: HTMLElement | null) => void;
  /** Activates the workspace and takes the roving focus. */
  readonly onClick: () => void;
  /** Takes the roving focus. */
  readonly onFocus: () => void;
  /** The keyboard model (arrows / Home / End / Enter / Space / F2 / Delete). */
  readonly onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
}

/** Props {@link UseTilingWorkspaceTabsResult.tablistProps} hands to the `tablist` element. */
export interface TilingWorkspaceTablistElementProps {
  /** WAI-ARIA role. */
  readonly role: "tablist";
  /** The strip's axis (drives which arrow keys move focus). */
  readonly "aria-orientation": TilingWorkspaceTabsOrientation;
  /** Theme `workspaceTabs` token; `undefined` when unstyled. */
  readonly className: string | undefined;
}

/** Props {@link UseTilingWorkspaceTabsResult.panelProps} hands to a workspace's `tabpanel`. */
export interface TilingWorkspacePanelElementProps {
  /** WAI-ARIA role. */
  readonly role: "tabpanel";
  /** `${idPrefix}-panel-${workspaceId}`. */
  readonly id: string;
  /** The owning tab's id. */
  readonly "aria-labelledby": string;
  /** `true` for every workspace but the active one. */
  readonly hidden: boolean;
}

/** One workspace as the strip presents it. */
export interface TilingWorkspaceTab {
  /** The workspace this tab presents. */
  readonly workspace: TilingWorkspace;
  /** Position in the strip. */
  readonly index: number;
  /** The `tab` element's DOM id. */
  readonly id: string;
  /** Is this the set's active workspace. */
  readonly isActive: boolean;
  /** Does this tab hold the roving focus (the one `tabIndex: 0` tab). */
  readonly isFocused: boolean;
  /** Is a dragged leaf hovering this tab (the renderer's resolved workspace-tab hover). */
  readonly isDropTarget: boolean;
  /** Spread onto the `tab` element (a `<button>`). */
  readonly tabProps: TilingWorkspaceTabElementProps;
  /** Switch to this workspace. */
  readonly activate: () => void;
  /** Rename; `false` when the engine refused (empty / over-long / unchanged name). */
  readonly rename: (name: string) => boolean;
  /** Delete this workspace (refused for the last one). Returns the engine result. */
  readonly close: () => TilingDeleteWorkspaceResult;
  /** Fire the host's rename affordance (`onRenameRequest`). */
  readonly requestRename: () => void;
  /** Fire the host's close affordance (`onCloseRequest`). */
  readonly requestClose: () => void;
}

/** What {@link useTilingWorkspaceTabs} returns. */
export interface UseTilingWorkspaceTabsResult {
  /** One entry per workspace, in set order. */
  readonly tabs: ReadonlyArray<TilingWorkspaceTab>;
  /** The set's active tab (`null` only for a dangling `activeId`). */
  readonly activeTab: TilingWorkspaceTab | null;
  /** Spread onto the `tablist` element. */
  readonly tablistProps: TilingWorkspaceTablistElementProps;
  /** Props for the `tabpanel` presenting `workspaceId` (the renderer's container, typically). */
  readonly panelProps: (workspaceId: string) => TilingWorkspacePanelElementProps;
  /** The workspace whose tab a dragged leaf is hovering, else `null`. */
  readonly dropTargetWorkspaceId: string | null;
  /**
   * Spread onto `TilingRenderer`: the tab hit-test as
   * `resolveExternalDragHover` plus `onExternalDragHoverChange` feeding
   * `isDropTarget` back. No host hit-test, no host claim.
   */
  readonly rendererProps: {
    readonly resolveExternalDragHover: TilingExternalDragHoverResolver;
    readonly onExternalDragHoverChange: (hover: TilingExternalDragHover | null) => void;
  };
  /** Create a workspace (`createWorkspace`); `false` when the engine refused. */
  readonly create: (input: CreateWorkspaceInput) => boolean;
  /** Move the roving focus to a tab (and focus its element). */
  readonly focusTab: (workspaceId: string) => void;
}
