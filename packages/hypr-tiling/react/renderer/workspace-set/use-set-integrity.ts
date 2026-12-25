import * as React from "react";
import { expectedTileIdsFromHostTiles } from "../../../engine/layout-normalize";
import { type TilingWorkspaceSetIssue, workspaceSetIssues } from "../../../engine/workspace-set";
import { useLatestRef } from "../../use-latest-ref";
import type { TilingRetainedPane } from "../pane-identity";
import {
  resolveWorkspaceSeatCensus,
  type TilingWorkspaceSeatCensus,
  workspaceSetIssueFingerprint,
} from "./seat-census";
import type { WorkspaceSetRendererProps } from "./set-props";

/** Who seats each pool tile across the set, and the set's issues, reported when they change. */
export interface WorkspaceSetIntegrity {
  readonly poolTileIds: ReadonlyArray<string>;
  readonly census: TilingWorkspaceSeatCensus;
  readonly issues: ReadonlyArray<TilingWorkspaceSetIssue>;
  readonly retainedPanes: ReadonlyArray<TilingRetainedPane> | undefined;
}

export function useWorkspaceSetIntegrity({
  workspaces,
  activeId,
  tiles,
  orphanTiles,
  onIntegrityIssues,
  inactiveWorkspaces,
}: Pick<WorkspaceSetRendererProps, "workspaces" | "tiles" | "onIntegrityIssues"> &
  Required<Pick<WorkspaceSetRendererProps, "orphanTiles" | "inactiveWorkspaces">> & {
    readonly activeId: string;
  }): WorkspaceSetIntegrity {
  // H6 — `tiles` is the WHOLE pool. Coverage is judged set-wide here; the
  // inner renderer only heals the tiles the ACTIVE tree seats itself, so a
  // tile seated only in an inactive workspace (or a pool tile no workspace
  // seats) is never pulled into the active tree by the coverage heal.
  const poolTileIds: ReadonlyArray<string> = React.useMemo(
    (): ReadonlyArray<string> => expectedTileIdsFromHostTiles(tiles),
    [tiles],
  );
  const census: TilingWorkspaceSeatCensus = React.useMemo(
    (): TilingWorkspaceSeatCensus =>
      resolveWorkspaceSeatCensus(workspaces, activeId, poolTileIds),
    [workspaces, activeId, poolTileIds],
  );
  const issues: ReadonlyArray<TilingWorkspaceSetIssue> = React.useMemo(
    (): ReadonlyArray<TilingWorkspaceSetIssue> =>
      orphanTiles === "ignore"
        ? []
        : workspaceSetIssues(workspaces, { expectedTileIds: poolTileIds }),
    [orphanTiles, workspaces, poolTileIds],
  );
  const issueFingerprint: string = workspaceSetIssueFingerprint(issues);
  const onIntegrityIssuesRef = useLatestRef(onIntegrityIssues);
  // `"report"` / `"seat-in-active"`: deliver the issue list when it CHANGES
  // (fingerprint), including the transition back to clean. A set that mounts
  // clean fires nothing.
  const reportedFingerprintRef = React.useRef<string>("");
  React.useEffect((): void => {
    if (orphanTiles === "ignore") {
      return;
    }
    if (reportedFingerprintRef.current === issueFingerprint) {
      return;
    }
    reportedFingerprintRef.current = issueFingerprint;
    onIntegrityIssuesRef.current?.(issues);
  }, [onIntegrityIssuesRef, orphanTiles, issueFingerprint, issues]);
  const retainedPanes: ReadonlyArray<TilingRetainedPane> | undefined =
    inactiveWorkspaces === "keep-mounted" ? census.retainedPanes : undefined;
  return { poolTileIds, census, issues, retainedPanes };
}
