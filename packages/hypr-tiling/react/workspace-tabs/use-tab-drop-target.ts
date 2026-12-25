/** Every tab as a drop target: the renderer asks which tab a dragged leaf hovers, and reports the hover back. */
import * as React from "react";
import type {
  TilingClientPoint,
  TilingExternalDragHover,
  TilingExternalDragHoverResolver,
  TilingWorkspacePlacement,
} from "../../engine/types";
import { resolveWorkspaceTabHover, type TilingWorkspaceTabTarget } from "../../engine/workspace-tabs";
import { useLatestRef } from "../use-latest-ref";
import type { UseTilingWorkspaceTabsOptions, UseTilingWorkspaceTabsResult } from "./types";
import type { WorkspaceTabActions } from "./use-tab-actions";

/** The hovered tab and the renderer props that keep it. */
export function useTabDropTarget(
  dropPlacement: UseTilingWorkspaceTabsOptions["dropPlacement"],
  { workspacesRef, elementsRef }: WorkspaceTabActions,
): Pick<UseTilingWorkspaceTabsResult, "dropTargetWorkspaceId" | "rendererProps"> {
  const [dropTargetWorkspaceId, setDropTargetWorkspaceId] = React.useState<string | null>(null);
  const dropPlacementRef = useLatestRef(dropPlacement);

  const resolveExternalDragHover: TilingExternalDragHoverResolver = React.useCallback(
    (point: TilingClientPoint): TilingExternalDragHover | null => {
      const targets: TilingWorkspaceTabTarget[] = [];
      for (const workspace of workspacesRef.current.workspaces) {
        const element: HTMLElement | undefined = elementsRef.current.get(workspace.id);
        if (element == null) {
          continue;
        }
        const rect: DOMRect = element.getBoundingClientRect();
        const placement: TilingWorkspacePlacement | undefined =
          dropPlacementRef.current?.(workspace);
        targets.push({
          targetId: element.id,
          workspaceId: workspace.id,
          rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
          ...(placement === undefined ? {} : { placement }),
        });
      }
      return resolveWorkspaceTabHover(targets, point);
    },
    [dropPlacementRef, elementsRef, workspacesRef],
  );
  const onExternalDragHoverChange = React.useCallback(
    (hover: TilingExternalDragHover | null): void => {
      setDropTargetWorkspaceId(hover?.kind === "workspace-tab" ? hover.workspaceId : null);
    },
    [],
  );
  const rendererProps: UseTilingWorkspaceTabsResult["rendererProps"] = React.useMemo(
    () => ({ resolveExternalDragHover, onExternalDragHoverChange }),
    [resolveExternalDragHover, onExternalDragHoverChange],
  );

  return { dropTargetWorkspaceId, rendererProps };
}
