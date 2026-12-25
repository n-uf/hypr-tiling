import * as React from "react";
import {
  defaultWorkspaceMintLeafId,
  repairWorkspaceSet,
  TILING_DEFAULT_WORKSPACE_PLACEMENT,
  type TilingWorkspaceSet,
} from "../../../engine/workspace-set";
import { useLatestRef } from "../../use-latest-ref";
import type { WorkspaceSetRendererProps } from "./set-props";
import type { WorkspaceSetIntegrity } from "./use-set-integrity";
import type { WorkspaceSetReads } from "./use-set-reads";

/** `orphanTiles: "seat-in-active"`: seats the pool tiles no workspace seats. */
export function useOrphanRepair({
  workspaces,
  orphanTiles,
  issues,
  poolTileIds,
  mintLeafId,
  emitSet,
}: Pick<WorkspaceSetRendererProps, "workspaces" | "mintLeafId"> &
  Required<Pick<WorkspaceSetRendererProps, "orphanTiles">> &
  Pick<WorkspaceSetIntegrity, "issues" | "poolTileIds"> &
  Pick<WorkspaceSetReads, "emitSet">): void {
  // H6 `orphanTiles: "seat-in-active"`: repair once per offending set
  // identity — the host applies the emitted set (issues → empty) or ignores
  // it (same identity seen again → no second emission).
  const repairedSetRef = React.useRef<TilingWorkspaceSet | null>(null);
  const mintLeafIdRef = useLatestRef(mintLeafId);
  React.useLayoutEffect((): void => {
    if (orphanTiles !== "seat-in-active" || issues.length === 0) {
      return;
    }
    if (repairedSetRef.current === workspaces) {
      return;
    }
    repairedSetRef.current = workspaces;
    const repaired = repairWorkspaceSet(workspaces, {
      expectedTileIds: poolTileIds,
      orphanPlacement: TILING_DEFAULT_WORKSPACE_PLACEMENT,
      mintLeafId: mintLeafIdRef.current ?? defaultWorkspaceMintLeafId,
    });
    if (repaired.set !== workspaces) {
      emitSet(repaired.set);
    }
  }, [emitSet, mintLeafIdRef, orphanTiles, issues, workspaces, poolTileIds]);
}
