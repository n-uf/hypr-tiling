import { readStoredLayoutNode } from "../persisted-shared";
import { isStructurallyValidLayout } from "../state";
import type { TilingLayoutNode } from "../types";
import { bindingsOf, collectLeaves, STORED_WORKSPACES_MAX, type LeafBinding, type LeafIds } from "./internal";
import {
  TILING_WORKSPACE_NAME_MAX_CHARS,
  normalizeWorkspaceName,
  type TilingWorkspace,
  type TilingWorkspaceId,
  type TilingWorkspaceSet,
} from "./types";

/**
 * The set-level invariants {@link workspaceSetIssues} checks (per-tree
 * structure is `isStructurallyValidLayout`):
 *
 * - `no-workspaces` — the set is empty.
 * - `empty-workspace-id` / `duplicate-workspace-id` — workspace ids are
 *   non-empty and unique.
 * - `invalid-workspace-name` — a name that fails {@link normalizeWorkspaceName}.
 * - `active-workspace-missing` — `activeId` names no workspace.
 * - `invalid-tree` — a tree fails `isStructurallyValidLayout` (duplicate leaf
 *   or tile inside one tree, empty ids, bad split).
 * - `leaf-tile-binding-mismatch` — a leaf id bound to a different tile id (or
 *   a tile id to a different leaf id) than in an earlier workspace; a leaf id
 *   resolves to ONE logical pane across the set.
 * - `orphan-tile` — an `expectedTileIds` member seated in no workspace.
 * - `unknown-tile` — a seated tile absent from `expectedTileIds`.
 */
export type TilingWorkspaceSetIssueKind =
  | "no-workspaces"
  | "empty-workspace-id"
  | "duplicate-workspace-id"
  | "invalid-workspace-name"
  | "active-workspace-missing"
  | "invalid-tree"
  | "leaf-tile-binding-mismatch"
  | "orphan-tile"
  | "unknown-tile";

/** One integrity finding of {@link workspaceSetIssues}. */
export interface TilingWorkspaceSetIssue {
  /** Which invariant is broken. */
  readonly kind: TilingWorkspaceSetIssueKind;
  /** The workspace the finding is about, when it is workspace-local. */
  readonly workspaceId?: TilingWorkspaceId;
  /** The leaf the finding is about, when leaf-local. */
  readonly leafId?: string;
  /** The tile the finding is about, when tile-local. */
  readonly tileId?: string;
  /** Human-readable summary. */
  readonly message: string;
}

/** Options for {@link workspaceSetIssues} / {@link repairWorkspaceSet}. */
export interface WorkspaceSetIntegrityOptions {
  /**
   * The host's tile registry, set-wide. When given, every expected tile must
   * be seated in ≥ 1 workspace (`orphan-tile`) and no tree may seat an
   * unknown tile (`unknown-tile`). Omit to check structure only.
   */
  readonly expectedTileIds?: ReadonlyArray<string>;
  /**
   * What an expected tile that no workspace shows (an orphan) means. Read only
   * with {@link WorkspaceSetIntegrityOptions.expectedTileIds}; the two values
   * mean what they mean for the renderer's `orphanTiles`.
   *
   * - `"seat-in-active"` (default): an orphan is an `orphan-tile` issue, and
   *   {@link repairWorkspaceSet} shows it in `orphanWorkspaceId` (default the
   *   active workspace).
   * - `"ignore"`: an orphan is allowed, for a host that lets people close
   *   tiles: it is no issue and the repair leaves it hidden.
   *
   * Under both, a shown tile outside `expectedTileIds` is an `unknown-tile`
   * issue, and the repair removes its seat.
   */
  readonly orphanTiles?: "seat-in-active" | "ignore";
}

/**
 * Walk a set and report every violated invariant (see
 * {@link TilingWorkspaceSetIssueKind}). Empty array = the set is sound. Pure.
 */
export function workspaceSetIssues(
  set: TilingWorkspaceSet,
  options: WorkspaceSetIntegrityOptions = {},
): ReadonlyArray<TilingWorkspaceSetIssue> {
  const views: ReadonlyArray<WorkspaceView> = set.workspaces.map(({ id, name, layout }: TilingWorkspace): WorkspaceView => ({
    id,
    name,
    seats: collectLeaves(layout),
    sound: layout == null || isStructurallyValidLayout(layout),
  }));
  return workspaceViewIssues(views, set.activeId, options);
}

/** What the set's invariants read of a workspace, whatever holds its panes. @internal */
export interface WorkspaceView {
  readonly id: TilingWorkspaceId;
  readonly name: string;
  /** In reading order. */
  readonly seats: ReadonlyArray<LeafIds>;
  /** Whether its own layout is well formed. */
  readonly sound: boolean;
}

/** {@link workspaceSetIssues} over what it reads of each workspace. @internal */
export function workspaceViewIssues(
  workspaces: ReadonlyArray<WorkspaceView>,
  activeId: TilingWorkspaceId,
  options: WorkspaceSetIntegrityOptions = {},
): ReadonlyArray<TilingWorkspaceSetIssue> {
  const issues: TilingWorkspaceSetIssue[] = [];
  if (workspaces.length === 0) {
    issues.push({ kind: "no-workspaces", message: "workspace set has no workspaces" });
  }
  const seenIds: Set<string> = new Set<string>();
  for (const workspace of workspaces) {
    if (workspace.id.length === 0) {
      issues.push({ kind: "empty-workspace-id", workspaceId: workspace.id, message: "workspace id is empty" });
    } else if (seenIds.has(workspace.id)) {
      issues.push({
        kind: "duplicate-workspace-id",
        workspaceId: workspace.id,
        message: `duplicate workspace id ${workspace.id}`,
      });
    }
    seenIds.add(workspace.id);
    if (normalizeWorkspaceName(workspace.name) !== workspace.name) {
      issues.push({
        kind: "invalid-workspace-name",
        workspaceId: workspace.id,
        message: `workspace ${workspace.id} name must be 1..${TILING_WORKSPACE_NAME_MAX_CHARS} trimmed chars`,
      });
    }
    if (!workspace.sound) {
      issues.push({
        kind: "invalid-tree",
        workspaceId: workspace.id,
        message: `workspace ${workspace.id} tree is structurally invalid`,
      });
    }
  }
  if (workspaces.length > 0 && !seenIds.has(activeId)) {
    issues.push({
      kind: "active-workspace-missing",
      message: `activeId ${activeId} names no workspace`,
    });
  }
  const { byLeaf, byTile } = bindingsOf(workspaces.map((workspace: WorkspaceView): ReadonlyArray<LeafIds> => workspace.seats));
  for (const workspace of workspaces) {
    for (const leaf of workspace.seats) {
      const canonicalByLeaf: LeafBinding | undefined = byLeaf.get(leaf.id);
      const canonicalByTile: LeafBinding | undefined = byTile.get(leaf.tileId);
      if (canonicalByLeaf?.tileId !== leaf.tileId || canonicalByTile?.leafId !== leaf.id) {
        issues.push({
          kind: "leaf-tile-binding-mismatch",
          workspaceId: workspace.id,
          leafId: leaf.id,
          tileId: leaf.tileId,
          message: `leaf ${leaf.id} → tile ${leaf.tileId} in ${workspace.id} disagrees with an earlier seat`,
        });
      }
    }
  }
  if (options.expectedTileIds != null) {
    const expected: Set<string> = new Set<string>(options.expectedTileIds);
    const seated: Set<string> = new Set<string>();
    for (const workspace of workspaces) {
      for (const leaf of workspace.seats) {
        seated.add(leaf.tileId);
        if (!expected.has(leaf.tileId)) {
          issues.push({
            kind: "unknown-tile",
            workspaceId: workspace.id,
            leafId: leaf.id,
            tileId: leaf.tileId,
            message: `tile ${leaf.tileId} seated in ${workspace.id} is not an expected tile`,
          });
        }
      }
    }
    if (options.orphanTiles !== "ignore") {
      for (const tileId of options.expectedTileIds) {
        if (!seated.has(tileId)) {
          issues.push({ kind: "orphan-tile", tileId, message: `tile ${tileId} is shown in no workspace` });
        }
      }
    }
  }
  return issues;
}

/** One stored workspace as a checked copy, or `null` (see {@link parseWorkspaceSet}). @internal */
export function readStoredWorkspace(value: unknown): TilingWorkspace | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as { readonly id?: unknown; readonly name?: unknown; readonly layout?: unknown };
  if (typeof record.id !== "string" || typeof record.name !== "string") {
    return null;
  }
  if (record.layout === null) {
    return { id: record.id, name: record.name, layout: null };
  }
  const layout: TilingLayoutNode | null = readStoredLayoutNode(record.layout);
  if (layout === null) {
    return null;
  }
  return { id: record.id, name: record.name, layout };
}

/**
 * Read an unknown value (for example parsed JSON from storage) as a workspace
 * set: a copy holding only the known fields, every one type-checked, or `null`.
 *
 * Accepted: an object with `activeId` (a string) and `workspaces`, a non-empty
 * array of objects `{ id: string, name: string, layout: null | tree }`. A tree
 * is a leaf, a split (both children present) or a tab group whose members are
 * leaves; every optional field present must have its documented type. More
 * than 1024 workspaces, or a tree deeper than 1024 levels, is rejected: a bound
 * on untrusted input, not a limit on a set.
 *
 * Shape only: an empty or duplicate id, a bad name, a ratio outside [0, 1], a
 * dangling `activeId` or a tile outside the host's list parse fine, and
 * {@link repairWorkspaceSet} fixes them. Never throws.
 */
export function parseWorkspaceSet(value: unknown): TilingWorkspaceSet | null {
  return readStoredSet(value, readStoredWorkspace);
}

/** The set `value` stores, each workspace as `read` gives it, or `null` where it is no set or `read` gives one up. @internal */
export function readStoredSet<W>(
  value: unknown,
  read: (entry: unknown) => W | null,
): { readonly activeId: TilingWorkspaceId; readonly workspaces: ReadonlyArray<W> } | null {
  try {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return null;
    }
    const record = value as { readonly activeId?: unknown; readonly workspaces?: unknown };
    if (typeof record.activeId !== "string" || !Array.isArray(record.workspaces)) {
      return null;
    }
    const entries: ReadonlyArray<unknown> = record.workspaces;
    if (entries.length < 1 || entries.length > STORED_WORKSPACES_MAX) {
      return null;
    }
    const workspaces: W[] = [];
    for (const entry of entries) {
      const workspace: W | null = read(entry);
      if (workspace === null) {
        return null;
      }
      workspaces.push(workspace);
    }
    return { activeId: record.activeId, workspaces };
  } catch {
    // A getter that throws, or a value too deep for the stack.
    return null;
  }
}
