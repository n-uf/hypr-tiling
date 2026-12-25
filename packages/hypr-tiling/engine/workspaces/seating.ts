import {
  findGroupById,
  findGroupContainingLeaf,
  findLeafById,
  insertLeafInto,
  setActiveGroupMember,
} from "../state";
import type {
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
  TilingWorkspacePlacement,
} from "../types";
import {
  collectLeaves,
  primarySeat,
  removeLeafFromTree,
  replaceLayoutAt,
  workspaceById,
  type LeafSeat,
} from "./internal";
import { switchWorkspace } from "./lifecycle";
import { queryWorkspaceSet } from "./query";
import {
  TILING_DEFAULT_WORKSPACE_PLACEMENT,
  type TilingWorkspace,
  type TilingWorkspaceId,
  type TilingWorkspaceSet,
} from "./types";

/**
 * Move a leaf to workspace `to` at `placement`: it leaves EVERY workspace that
 * shows it and is seated once in `to` (the drag-onto-a-tab commit). The node
 * payload (`sizing`, `collapsed`, `minBBoxPx`) travels from the active workspace's seat when it has one, else the first seat in
 * tab order; the collapse pin is re-asserted on the destination axis by
 * `insertLeafInto`. When `to` is the leaf's only workspace this is a
 * same-tree re-seat (extract + insert). Unchanged when the leaf or `to` is
 * unknown. A source tree whose only leaf moved out becomes `null`.
 */
export function moveLeafToWorkspace(
  set: TilingWorkspaceSet,
  leafId: string,
  to: TilingWorkspaceId,
  placement: TilingWorkspacePlacement = TILING_DEFAULT_WORKSPACE_PLACEMENT,
): TilingWorkspaceSet {
  if (workspaceById(set, to) == null) {
    return set;
  }
  const seat: LeafSeat | null = primarySeat(set, leafId);
  if (seat == null) {
    return set;
  }
  let next: TilingWorkspaceSet = set;
  for (const workspace of set.workspaces) {
    next = replaceLayoutAt(next, workspace.id, removeLeafFromTree(workspace.layout, leafId));
  }
  const target: TilingWorkspace | null = workspaceById(next, to);
  return replaceLayoutAt(next, to, insertLeafInto(target?.layout ?? null, seat.leaf, placement));
}

/**
 * Move the whole tab group `groupId` to workspace `to` at `placement`
 * ({@link moveLeafToWorkspace} for a group): every member leaves EVERY
 * workspace that shows it and the group is seated once in `to`, with its
 * members, their order and its active tab kept. The group comes from the
 * active workspace when it has it, else the first workspace in tab order that
 * does. When `to` is the group's only workspace this is a same-tree re-seat.
 * Unchanged when the group or `to` is unknown. A source tree the group was
 * the whole of becomes `null`.
 */
export function moveGroupToWorkspace(
  set: TilingWorkspaceSet,
  groupId: string,
  to: TilingWorkspaceId,
  placement: TilingWorkspacePlacement = TILING_DEFAULT_WORKSPACE_PLACEMENT,
): TilingWorkspaceSet {
  if (workspaceById(set, to) == null) {
    return set;
  }
  const active: TilingWorkspace | null = workspaceById(set, set.activeId);
  const group: TilingGroupNode | null =
    (active?.layout == null ? null : findGroupById(active.layout, groupId)) ??
    set.workspaces
      .map((workspace: TilingWorkspace): TilingGroupNode | null =>
        workspace.layout == null ? null : findGroupById(workspace.layout, groupId),
      )
      .find((found: TilingGroupNode | null): boolean => found != null) ??
    null;
  if (group == null) {
    return set;
  }
  let next: TilingWorkspaceSet = set;
  for (const workspace of set.workspaces) {
    let tree: TilingLayoutNode | null = workspace.layout;
    for (const member of group.members) {
      tree = removeLeafFromTree(tree, member.id);
    }
    next = replaceLayoutAt(next, workspace.id, tree);
  }
  const target: TilingWorkspace | null = workspaceById(next, to);
  return replaceLayoutAt(next, to, insertLeafInto(target?.layout ?? null, group, placement));
}

/**
 * Seat a leaf that is already in the set in ANOTHER workspace too (shown in
 * both). The new seat is a fresh `{ id, tileId }` node —
 * `sizing` / `collapsed` are per workspace. Unchanged when the leaf is
 * unknown, `to` is unknown, or `to` already shows it.
 */
export function showInWorkspace(
  set: TilingWorkspaceSet,
  leafId: string,
  to: TilingWorkspaceId,
  placement: TilingWorkspacePlacement = TILING_DEFAULT_WORKSPACE_PLACEMENT,
): TilingWorkspaceSet {
  const target: TilingWorkspace | null = workspaceById(set, to);
  if (target == null) {
    return set;
  }
  if (target.layout != null && findLeafById(target.layout, leafId) != null) {
    return set;
  }
  const seat: LeafSeat | null = primarySeat(set, leafId);
  if (seat == null) {
    return set;
  }
  const fresh: TilingLeafNode = { kind: "leaf", id: seat.leaf.id, tileId: seat.leaf.tileId };
  return replaceLayoutAt(set, to, insertLeafInto(target.layout, fresh, placement));
}

/**
 * Remove a leaf's seat from workspace `from`. When that
 * was its only seat the leaf leaves the set — consult
 * {@link queryWorkspaceSet}.`workspacesOfLeaf` first if the host must keep
 * every item shown somewhere. Unchanged when `from` does not show the leaf.
 */
export function hideFromWorkspace(
  set: TilingWorkspaceSet,
  leafId: string,
  from: TilingWorkspaceId,
): TilingWorkspaceSet {
  const source: TilingWorkspace | null = workspaceById(set, from);
  if (source == null) {
    return set;
  }
  return replaceLayoutAt(set, from, removeLeafFromTree(source.layout, leafId));
}

/** The leaf id bound to `tileId` in the first workspace (tab order) that shows it. */
function leafIdOfTile(set: TilingWorkspaceSet, tileId: string): string | null {
  for (const workspace of set.workspaces) {
    const found: TilingLeafNode | undefined = collectLeaves(workspace.layout).find(
      (leaf: TilingLeafNode): boolean => leaf.tileId === tileId,
    );
    if (found != null) {
      return found.id;
    }
  }
  return null;
}

/**
 * Options for {@link moveTileToWorkspace}. The engine never invents leaf ids:
 * a tile seated nowhere is seated only when `leaf.id` is given.
 */
export interface MoveTileToWorkspaceOptions {
  /**
   * Leaf id to mint when `tileId` is seated nowhere. Ignored when the tile
   * already has a seat (the existing binding wins). Empty / already-used ids
   * are refused (the set is returned unchanged).
   */
  readonly leaf?: {
    readonly id: string;
  };
}

/**
 * Move a tile to workspace `to` at `placement`: it leaves EVERY workspace that
 * shows it and is seated once in `to`. Resolves the leaf through
 * {@link queryWorkspaceSet}.`workspacesOfTile` (one leaf id ↔ one tile id).
 * When the tile is seated nowhere it is seated only if `options.leaf.id` is
 * given (a fresh `{ kind: "leaf", id, tileId }`); otherwise the set is
 * unchanged. Unchanged when `to` is unknown, the minted leaf id is empty or
 * already used, or the tile is unknown and no mint id is given.
 */
export function moveTileToWorkspace(
  set: TilingWorkspaceSet,
  tileId: string,
  to: TilingWorkspaceId,
  placement: TilingWorkspacePlacement = TILING_DEFAULT_WORKSPACE_PLACEMENT,
  options?: MoveTileToWorkspaceOptions,
): TilingWorkspaceSet {
  const leafId: string | null = leafIdOfTile(set, tileId);
  if (leafId != null) {
    return moveLeafToWorkspace(set, leafId, to, placement);
  }
  const mintedId: string | undefined = options?.leaf?.id;
  if (mintedId == null || mintedId.length === 0 || workspaceById(set, to) == null) {
    return set;
  }
  if (primarySeat(set, mintedId) != null) {
    return set;
  }
  const target: TilingWorkspace | null = workspaceById(set, to);
  if (target == null) {
    return set;
  }
  const fresh: TilingLeafNode = { kind: "leaf", id: mintedId, tileId };
  return replaceLayoutAt(set, to, insertLeafInto(target.layout, fresh, placement));
}

/**
 * Seat a tile that is already in the set in ANOTHER workspace too (shown in
 * both). Unchanged when the tile is unknown, `to` is unknown, or `to` already
 * shows it. Never mints a leaf id — a tile seated nowhere stays seated nowhere.
 */
export function showTileInWorkspace(
  set: TilingWorkspaceSet,
  tileId: string,
  to: TilingWorkspaceId,
  placement: TilingWorkspacePlacement = TILING_DEFAULT_WORKSPACE_PLACEMENT,
): TilingWorkspaceSet {
  const leafId: string | null = leafIdOfTile(set, tileId);
  if (leafId == null) {
    return set;
  }
  return showInWorkspace(set, leafId, to, placement);
}

/** The result of {@link hideTileFromWorkspace}. */
export interface TilingHideTileResult {
  /** The set without that seat (the input by reference when refused). */
  readonly set: TilingWorkspaceSet;
  /** `true` when the tile now has no seat in any workspace. */
  readonly orphaned: boolean;
}

/**
 * Remove a tile's seat from workspace `from`. `orphaned` is `true` when the
 * tile now has no seat anywhere (including when it was already seated nowhere).
 * Unchanged (same set reference) when `from` does not show the tile.
 */
export function hideTileFromWorkspace(
  set: TilingWorkspaceSet,
  tileId: string,
  from: TilingWorkspaceId,
): TilingHideTileResult {
  const leafId: string | null = leafIdOfTile(set, tileId);
  if (leafId == null) {
    return { set, orphaned: true };
  }
  const next: TilingWorkspaceSet = hideFromWorkspace(set, leafId, from);
  return { set: next, orphaned: leafIdOfTile(next, tileId) == null };
}

/**
 * Remove every seat of `tileId`. Unchanged when the tile is seated nowhere.
 */
export function removeTile(set: TilingWorkspaceSet, tileId: string): TilingWorkspaceSet {
  const leafId: string | null = leafIdOfTile(set, tileId);
  if (leafId == null) {
    return set;
  }
  let next: TilingWorkspaceSet = set;
  for (const workspace of set.workspaces) {
    next = hideFromWorkspace(next, leafId, workspace.id);
  }
  return next;
}

/**
 * What {@link revealTile} changed: nothing, only the group tab, only the
 * active workspace, or both.
 */
export type TilingRevealTileChanged = "none" | "tab" | "workspace" | "both";

/** The result of {@link revealTile} when the tile is seated in at least one workspace. */
export interface TilingRevealTileResult {
  /** The set after the reveal (the input by reference when `changed` is `"none"`). */
  readonly set: TilingWorkspaceSet;
  /** The workspace the tile was revealed in. */
  readonly workspaceId: TilingWorkspaceId;
  /** The leaf id bound to the tile (set-unique). */
  readonly leafId: string;
  /** Whether the active workspace and/or a group tab changed. */
  readonly changed: TilingRevealTileChanged;
}

/**
 * Reveal a tile: pick `prefer` when that workspace shows it, else the first
 * workspace in tab order that does. Switch `activeId` if needed (`changed`
 * includes `"workspace"`); if the leaf is a group member that is not the
 * group's `activeMemberId`, make it active (`changed` includes `"tab"`).
 * Returns `null` when the tile is seated nowhere. Same set reference when
 * `changed` is `"none"`.
 */
export function revealTile(
  set: TilingWorkspaceSet,
  tileId: string,
  prefer?: TilingWorkspaceId,
): TilingRevealTileResult | null {
  const seats: ReadonlyArray<TilingWorkspaceId> = queryWorkspaceSet(set).workspacesOfTile(tileId);
  if (seats.length === 0) {
    return null;
  }
  const workspaceId: TilingWorkspaceId =
    prefer != null && seats.includes(prefer) ? prefer : seats[0];
  const leafId: string | null = leafIdOfTile(set, tileId);
  if (leafId == null) {
    return null;
  }
  let next: TilingWorkspaceSet = set;
  let workspaceChanged: boolean = false;
  let tabChanged: boolean = false;
  if (set.activeId !== workspaceId) {
    next = switchWorkspace(next, workspaceId);
    workspaceChanged = true;
  }
  const dest: TilingWorkspace | null = workspaceById(next, workspaceId);
  if (dest?.layout != null) {
    const group: TilingGroupNode | null = findGroupContainingLeaf(dest.layout, leafId);
    if (group != null && group.activeMemberId !== leafId) {
      next = replaceLayoutAt(next, workspaceId, setActiveGroupMember(dest.layout, group.id, leafId));
      tabChanged = true;
    }
  }
  const changed: TilingRevealTileChanged =
    workspaceChanged && tabChanged
      ? "both"
      : workspaceChanged
        ? "workspace"
        : tabChanged
          ? "tab"
          : "none";
  return {
    set: changed === "none" ? set : next,
    workspaceId,
    leafId,
    changed,
  };
}
