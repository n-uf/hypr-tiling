/** The tabs as the host draws them: one entry per workspace, with its props and the keyboard model. */
import * as React from "react";
import {
  deleteWorkspace,
  renameWorkspace,
  type TilingDeleteWorkspaceResult,
  type TilingWorkspace,
  type TilingWorkspaceSet,
} from "../../engine/workspace-set";
import {
  resolveWorkspaceTabKey,
  type TilingWorkspaceTabKeyAction,
  type TilingWorkspaceTabsOrientation,
} from "../../engine/workspace-tabs";
import { cn } from "../cn";
import type { TilingTheme } from "../theme";
import type { TilingWorkspaceTab, UseTilingWorkspaceTabsOptions } from "./types";
import type { WorkspaceTabActions } from "./use-tab-actions";

/** What the entries are drawn from: the host's options with their defaults applied, and the hovered tab. */
interface TabEntriesInput
  extends Pick<UseTilingWorkspaceTabsOptions, "workspaces" | "onRenameRequest" | "onCloseRequest"> {
  readonly idPrefix: string;
  readonly orientation: TilingWorkspaceTabsOrientation;
  readonly activation: "manual" | "automatic";
  readonly theme: TilingTheme;
  readonly dropTargetWorkspaceId: string | null;
}

/** One {@link TilingWorkspaceTab} per workspace, in set order. */
export function useTabEntries(
  {
    workspaces,
    idPrefix,
    orientation,
    activation,
    onRenameRequest,
    onCloseRequest,
    theme,
    dropTargetWorkspaceId,
  }: TabEntriesInput,
  { workspacesRef, elementsRef, resolvedFocusedId, setFocusedWorkspaceId, commit, focusTab, activate }: WorkspaceTabActions,
): ReadonlyArray<TilingWorkspaceTab> {
  const handleKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLElement>, workspace: TilingWorkspace): void => {
      const current: TilingWorkspaceSet = workspacesRef.current;
      const orderedIds: ReadonlyArray<string> = current.workspaces.map(
        (candidate: TilingWorkspace): string => candidate.id,
      );
      const action: TilingWorkspaceTabKeyAction | null = resolveWorkspaceTabKey(
        event.key,
        orderedIds.indexOf(workspace.id),
        orderedIds.length,
        orientation,
      );
      if (action == null) {
        return;
      }
      if (action.kind === "rename" && onRenameRequest == null) {
        return;
      }
      if (action.kind === "close" && onCloseRequest == null) {
        return;
      }
      event.preventDefault();
      switch (action.kind) {
        case "focus": {
          const targetId: string = orderedIds[action.index];
          focusTab(targetId);
          if (activation === "automatic") {
            activate(targetId);
          }
          return;
        }
        case "activate":
          activate(workspace.id);
          return;
        case "rename":
          onRenameRequest?.(workspace);
          return;
        case "close":
          onCloseRequest?.(workspace);
          return;
      }
    },
    [activate, activation, focusTab, onCloseRequest, onRenameRequest, orientation, workspacesRef],
  );

  const tabs: ReadonlyArray<TilingWorkspaceTab> = React.useMemo(
    (): ReadonlyArray<TilingWorkspaceTab> =>
      workspaces.workspaces.map((workspace: TilingWorkspace, index: number): TilingWorkspaceTab => {
        const isActive: boolean = workspace.id === workspaces.activeId;
        const isFocused: boolean = workspace.id === resolvedFocusedId;
        const isDropTarget: boolean = workspace.id === dropTargetWorkspaceId;
        const id: string = `${idPrefix}-tab-${workspace.id}`;
        const className: string = cn(
          theme.workspaceTab,
          isActive ? theme.workspaceTabActive : undefined,
          isDropTarget ? theme.workspaceTabDropTarget : undefined,
        );
        return {
          workspace,
          index,
          id,
          isActive,
          isFocused,
          isDropTarget,
          tabProps: {
            role: "tab",
            id,
            type: "button",
            "aria-selected": isActive,
            "aria-controls": `${idPrefix}-panel-${workspace.id}`,
            tabIndex: isFocused ? 0 : -1,
            className: className === "" ? undefined : className,
            "data-workspace-id": workspace.id,
            "data-active": isActive ? "" : undefined,
            "data-drop-target": isDropTarget ? "" : undefined,
            ref: (element: HTMLElement | null): void => {
              if (element == null) {
                elementsRef.current.delete(workspace.id);
              } else {
                elementsRef.current.set(workspace.id, element);
              }
            },
            onClick: (): void => {
              setFocusedWorkspaceId(workspace.id);
              activate(workspace.id);
            },
            onFocus: (): void => {
              setFocusedWorkspaceId(workspace.id);
            },
            onKeyDown: (event: React.KeyboardEvent<HTMLElement>): void => {
              handleKeyDown(event, workspace);
            },
          },
          activate: (): void => {
            activate(workspace.id);
          },
          rename: (name: string): boolean =>
            commit(renameWorkspace(workspacesRef.current, workspace.id, name)),
          close: (): TilingDeleteWorkspaceResult => {
            const result: TilingDeleteWorkspaceResult = deleteWorkspace(
              workspacesRef.current,
              workspace.id,
            );
            commit(result.set);
            return result;
          },
          requestRename: (): void => {
            onRenameRequest?.(workspace);
          },
          requestClose: (): void => {
            onCloseRequest?.(workspace);
          },
        };
      }),
    [
      activate,
      commit,
      dropTargetWorkspaceId,
      elementsRef,
      handleKeyDown,
      idPrefix,
      onCloseRequest,
      onRenameRequest,
      resolvedFocusedId,
      setFocusedWorkspaceId,
      theme.workspaceTab,
      theme.workspaceTabActive,
      theme.workspaceTabDropTarget,
      workspaces,
      workspacesRef,
    ],
  );

  return tabs;
}
