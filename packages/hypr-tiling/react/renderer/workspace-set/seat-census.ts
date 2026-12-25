/** Which workspaces seat each tile, and the fingerprint of a set's issues. */
import {
  queryWorkspaceSet,
  type TilingWorkspaceSet,
  type TilingWorkspaceSetIssue,
} from "../../../engine/workspace-set";
import type { TilingRetainedPane } from "../pane-identity";

/**
 * H6 — the set-wide seat census the wrapper hands the inner renderer: the
 * active tree's own (deduplicated, reading-order) tile ids, how many
 * workspaces seat each pool tile, and — under `keep-mounted` — the pool tiles
 * seated ONLY in inactive workspaces (with the first such workspace in tab
 * order). Pure; exported for tests.
 */
export interface TilingWorkspaceSeatCensus {
  /** Tile ids the active tree seats (deduplicated, reading order). */
  readonly activeTileIds: ReadonlyArray<string>;
  /** Seat count per tile id across the whole set (tiles seated ≥ 1 time). */
  readonly seatCounts: ReadonlyMap<string, number>;
  /** Pool tiles seated in no active-tree seat but in ≥ 1 inactive workspace. */
  readonly retainedPanes: ReadonlyArray<TilingRetainedPane>;
}

/** Build the {@link TilingWorkspaceSeatCensus} of `set` against the host tile pool. */
export function resolveWorkspaceSeatCensus(
  set: TilingWorkspaceSet,
  activeId: string,
  poolTileIds: ReadonlyArray<string>,
): TilingWorkspaceSeatCensus {
  const query = queryWorkspaceSet(set);
  const seatCounts: Map<string, number> = new Map<string, number>();
  const activeTileIds: string[] = [];
  const activeSeen: Set<string> = new Set<string>();
  for (const tileId of query.tileIds(activeId)) {
    if (!activeSeen.has(tileId)) {
      activeSeen.add(tileId);
      activeTileIds.push(tileId);
    }
  }
  const pool: Set<string> = new Set<string>(poolTileIds);
  const retained: TilingRetainedPane[] = [];
  const retainedSeen: Set<string> = new Set<string>();
  for (const workspace of set.workspaces) {
    const seenHere: Set<string> = new Set<string>();
    for (const tileId of query.tileIds(workspace.id)) {
      if (seenHere.has(tileId)) {
        continue;
      }
      seenHere.add(tileId);
      seatCounts.set(tileId, (seatCounts.get(tileId) ?? 0) + 1);
      if (
        workspace.id !== activeId &&
        !activeSeen.has(tileId) &&
        pool.has(tileId) &&
        !retainedSeen.has(tileId)
      ) {
        retainedSeen.add(tileId);
        retained.push({ tileId, workspaceId: workspace.id });
      }
    }
  }
  return { activeTileIds, seatCounts, retainedPanes: retained };
}

/** Stable fingerprint of an issue list — equal lists (same order) print the same string. */
export function workspaceSetIssueFingerprint(
  issues: ReadonlyArray<TilingWorkspaceSetIssue>,
): string {
  return issues
    .map(
      (issue: TilingWorkspaceSetIssue): string =>
        `${issue.kind}|${issue.workspaceId ?? ""}|${issue.leafId ?? ""}|${issue.tileId ?? ""}`,
    )
    .join("\n");
}
