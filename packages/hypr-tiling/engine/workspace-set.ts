/**
 * Workspace set — several layout trees over ONE pool of tiles, one active
 * (`_agent/workspace-set-concept.md`). A workspace is a host-named tree
 * (`TilingLayoutNode | null`; `null` = an empty workspace). Leaves are the
 * shared item space: a leaf `{ id, tileId }` may be seated in several
 * workspaces (shown in each), at most once per workspace, and its `id` ↔
 * `tileId` binding is the same in every seat. Framework-free and pure: every
 * op returns a NEW set, or the SAME reference when it is a no-op, and never
 * throws on a bad id — the total-function contract of the tree reducers.
 *
 * Cross-tree moves reuse the tree reducers' halves (`extractLeafNode` +
 * `insertLeafInto`, `engine/state.ts`) instead of re-deriving them.
 */
import {
  extractLeafNode,
  findGroupById,
  findGroupContainingLeaf,
  findLeafById,
  insertLeafInto,
  isStructurallyValidLayout,
  normalizeStaticAxisFill,
  setActiveGroupMember,
  type ExtractedLeafResult,
} from "./state";
import { assertLayoutIntegrity, fitSavedLayout } from "./layout-normalize";
import type { TilingLayoutContainerSize } from "./persisted-layout";
import { readStoredLayoutNode } from "./persisted-shared";
import type {
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMinBBoxPx,
  TilingPaneCycleDirection,
  TilingPaneSizing,
  TilingSplitNode,
  TilingWorkspacePlacement,
} from "./types";

/** Host-minted workspace id — any non-empty string, unique within the set. */
export type TilingWorkspaceId = string;

/** One workspace: a stable id, a host-facing name, and its layout tree (`null` = empty). */
export interface TilingWorkspace {
  /** Unique within the set. Any non-empty string (e.g. `"main"`, `"ws:01H…"`). */
  readonly id: TilingWorkspaceId;
  /** Display name; 1..{@link TILING_WORKSPACE_NAME_MAX_CHARS} chars after trim. */
  readonly name: string;
  /** The workspace's tree, or `null` for an empty workspace. */
  readonly layout: TilingLayoutNode | null;
}

/**
 * The ordered collection of workspaces plus the active one — the value a set
 * host owns in state and hands to `TilingRenderer` via the `workspaces` prop.
 * Array order is tab order.
 */
export interface TilingWorkspaceSet {
  /** Tab order. At least one workspace. */
  readonly workspaces: ReadonlyArray<TilingWorkspace>;
  /** The rendered workspace. Always one of `workspaces[].id`. */
  readonly activeId: TilingWorkspaceId;
}

/** Maximum number of workspaces `createWorkspace` admits. */
export const TILING_WORKSPACES_MAX: number = 12;
/** Maximum workspace name length (after trim) `createWorkspace` / `renameWorkspace` admit. */
export const TILING_WORKSPACE_NAME_MAX_CHARS: number = 40;
/** Default placement when a leaf enters a tree without a host placement: a new root split, leaf last. */
export const TILING_DEFAULT_WORKSPACE_PLACEMENT: TilingWorkspacePlacement = {
  kind: "root",
  side: "second",
};
/** Id of the single workspace `workspaceSetOfLayout` mints for a one-tree host. */
export const TILING_MAIN_WORKSPACE_ID: TilingWorkspaceId = "main";
/** Name of the single workspace `workspaceSetOfLayout` mints for a one-tree host. */
export const TILING_MAIN_WORKSPACE_NAME: string = "Main";

// ───────────────────────────────────────────────────────────────────────────
// Names / lookup helpers
// ───────────────────────────────────────────────────────────────────────────

/**
 * Trim a workspace name and validate it against
 * {@link TILING_WORKSPACE_NAME_MAX_CHARS}. `null` when the trimmed name is
 * empty or too long — the ops refuse (return the set unchanged) on `null`.
 */
export function normalizeWorkspaceName(name: string): string | null {
  const trimmed: string = name.trim();
  if (trimmed.length === 0 || trimmed.length > TILING_WORKSPACE_NAME_MAX_CHARS) {
    return null;
  }
  return trimmed;
}

function workspaceIndex(set: TilingWorkspaceSet, id: TilingWorkspaceId): number {
  return set.workspaces.findIndex((workspace: TilingWorkspace): boolean => workspace.id === id);
}

function workspaceById(set: TilingWorkspaceSet, id: TilingWorkspaceId): TilingWorkspace | null {
  return set.workspaces.find((workspace: TilingWorkspace): boolean => workspace.id === id) ?? null;
}

/** Every leaf of a tree in reading order (group members in tab order); `[]` for `null`. */
function collectLeaves(tree: TilingLayoutNode | null): ReadonlyArray<TilingLeafNode> {
  if (tree == null) {
    return [];
  }
  if (tree.kind === "leaf") {
    return [tree];
  }
  if (tree.kind === "group") {
    return tree.members;
  }
  return [...collectLeaves(tree.first), ...collectLeaves(tree.second)];
}

/** Remove `leafId` from a nullable tree and gap-close; the root leaf → `null`. Same ref when absent. */
function removeLeafFromTree(
  tree: TilingLayoutNode | null,
  leafId: string,
): TilingLayoutNode | null {
  if (tree == null) {
    return null;
  }
  const extraction: ExtractedLeafResult = extractLeafNode(tree, leafId);
  if (extraction.extractedLeaf == null) {
    return tree;
  }
  return extraction.nextNode == null ? null : normalizeStaticAxisFill(extraction.nextNode);
}

function replaceLayoutAt(
  set: TilingWorkspaceSet,
  id: TilingWorkspaceId,
  layout: TilingLayoutNode | null,
): TilingWorkspaceSet {
  const index: number = workspaceIndex(set, id);
  if (index === -1 || set.workspaces[index].layout === layout) {
    return set;
  }
  const workspaces: TilingWorkspace[] = [...set.workspaces];
  workspaces[index] = { ...workspaces[index], layout };
  return { ...set, workspaces };
}

interface LeafSeat {
  readonly workspaceId: TilingWorkspaceId;
  readonly leaf: TilingLeafNode;
}

/** The seat of `leafId` to read node payload from: the active workspace's when it has one, else the first in order. */
function primarySeat(set: TilingWorkspaceSet, leafId: string): LeafSeat | null {
  const active: TilingWorkspace | null = workspaceById(set, set.activeId);
  const activeLeaf: TilingLeafNode | null =
    active?.layout == null ? null : findLeafById(active.layout, leafId);
  if (active != null && activeLeaf != null) {
    return { workspaceId: active.id, leaf: activeLeaf };
  }
  for (const workspace of set.workspaces) {
    const leaf: TilingLeafNode | null =
      workspace.layout == null ? null : findLeafById(workspace.layout, leafId);
    if (leaf != null) {
      return { workspaceId: workspace.id, leaf };
    }
  }
  return null;
}

// ───────────────────────────────────────────────────────────────────────────
// Construction
// ───────────────────────────────────────────────────────────────────────────

/**
 * Single-tree sugar: the one-workspace set a `layout` / `onLayoutChange` host
 * is projected onto (`{ workspaces: [{ id, name, layout }], activeId: id }`).
 */
export function workspaceSetOfLayout(
  layout: TilingLayoutNode | null,
  id: TilingWorkspaceId = TILING_MAIN_WORKSPACE_ID,
  name: string = TILING_MAIN_WORKSPACE_NAME,
): TilingWorkspaceSet {
  return { workspaces: [{ id, name, layout }], activeId: id };
}

/** The workspace `set.activeId` names, or `null` when it names none (an integrity issue). */
export function activeWorkspace(set: TilingWorkspaceSet): TilingWorkspace | null {
  return workspaceById(set, set.activeId);
}

/** The workspace with `id`, or `null` when absent. */
export function findWorkspaceById(
  set: TilingWorkspaceSet,
  id: TilingWorkspaceId,
): TilingWorkspace | null {
  return workspaceById(set, id);
}

/** Input to {@link createWorkspace}. */
export interface CreateWorkspaceInput {
  /** Unique within the set. Refused (unchanged set) when empty or already present. */
  readonly id: TilingWorkspaceId;
  /** Display name; refused when it normalises to `null` (see {@link normalizeWorkspaceName}). */
  readonly name: string;
  /**
   * Initial tree. Default `null` (empty). A leaf already seated in another
   * workspace is MOVED here (replace wins) so no tree ends up with a stale
   * second seat the host did not ask for; use {@link showInWorkspace} to share.
   */
  readonly layout?: TilingLayoutNode | null;
  /** Insertion index in tab order. Default: append. Clamped to `[0, length]`. */
  readonly at?: number;
  /** Make the new workspace active. Default `false`. */
  readonly activate?: boolean;
}

/**
 * Append (or insert at `at`) a workspace. Unchanged when the id is empty or
 * taken, the name is invalid, or the set already holds
 * {@link TILING_WORKSPACES_MAX} workspaces.
 */
export function createWorkspace(
  set: TilingWorkspaceSet,
  input: CreateWorkspaceInput,
): TilingWorkspaceSet {
  const name: string | null = normalizeWorkspaceName(input.name);
  if (
    input.id.length === 0 ||
    name == null ||
    workspaceById(set, input.id) != null ||
    set.workspaces.length >= TILING_WORKSPACES_MAX
  ) {
    return set;
  }
  const layout: TilingLayoutNode | null = input.layout ?? null;
  // Replace wins: leaves the new tree seats leave their other seats.
  let stripped: TilingWorkspaceSet = set;
  if (layout != null) {
    if (!isStructurallyValidLayout(layout)) {
      return set;
    }
    for (const leaf of collectLeaves(layout)) {
      for (const workspace of stripped.workspaces) {
        stripped = replaceLayoutAt(stripped, workspace.id, removeLeafFromTree(workspace.layout, leaf.id));
      }
    }
  }
  const at: number = Math.min(
    Math.max(input.at ?? stripped.workspaces.length, 0),
    stripped.workspaces.length,
  );
  const workspaces: TilingWorkspace[] = [...stripped.workspaces];
  workspaces.splice(at, 0, { id: input.id, name, layout });
  return {
    workspaces,
    activeId: input.activate === true ? input.id : stripped.activeId,
  };
}

/** Rename a workspace. Unchanged when the id is unknown, the name is invalid, or already equal. */
export function renameWorkspace(
  set: TilingWorkspaceSet,
  id: TilingWorkspaceId,
  name: string,
): TilingWorkspaceSet {
  const normalized: string | null = normalizeWorkspaceName(name);
  const index: number = workspaceIndex(set, id);
  if (normalized == null || index === -1 || set.workspaces[index].name === normalized) {
    return set;
  }
  const workspaces: TilingWorkspace[] = [...set.workspaces];
  workspaces[index] = { ...workspaces[index], name: normalized };
  return { ...set, workspaces };
}

/** The result of {@link deleteWorkspace}. */
export interface TilingDeleteWorkspaceResult {
  /** The set without the workspace (the input by reference when refused). */
  readonly set: TilingWorkspaceSet;
  /**
   * Tile ids that were shown ONLY in the deleted workspace, in that tree's
   * reading order — they are now seated nowhere, so a host with a tile
   * registry reconciles (DashAI: items shown nowhere leave `items`). Empty
   * when refused.
   */
  readonly removedTileIds: ReadonlyArray<string>;
}

/**
 * Delete a workspace. The LAST workspace is never deleted (refused, unchanged
 * set). Leaves shown only there leave the set (reported as `removedTileIds`);
 * leaves also shown elsewhere keep their other seats. When the deleted
 * workspace was active, the previous one in tab order becomes active, else
 * the next.
 */
export function deleteWorkspace(
  set: TilingWorkspaceSet,
  id: TilingWorkspaceId,
): TilingDeleteWorkspaceResult {
  const index: number = workspaceIndex(set, id);
  if (index === -1 || set.workspaces.length <= 1) {
    return { set, removedTileIds: [] };
  }
  const removed: TilingWorkspace = set.workspaces[index];
  const remaining: ReadonlyArray<TilingWorkspace> = set.workspaces.filter(
    (workspace: TilingWorkspace): boolean => workspace.id !== id,
  );
  const shownElsewhere: Set<string> = new Set<string>(
    remaining.flatMap((workspace: TilingWorkspace): ReadonlyArray<string> =>
      collectLeaves(workspace.layout).map((leaf: TilingLeafNode): string => leaf.tileId),
    ),
  );
  const removedTileIds: ReadonlyArray<string> = collectLeaves(removed.layout)
    .map((leaf: TilingLeafNode): string => leaf.tileId)
    .filter((tileId: string): boolean => !shownElsewhere.has(tileId));
  const nextActiveId: TilingWorkspaceId =
    set.activeId === id
      ? (remaining[Math.max(index - 1, 0)]?.id ?? remaining[0].id)
      : set.activeId;
  return {
    set: { workspaces: remaining, activeId: nextActiveId },
    removedTileIds,
  };
}

/** Make `id` the active workspace. Unchanged when unknown or already active. */
export function switchWorkspace(
  set: TilingWorkspaceSet,
  id: TilingWorkspaceId,
): TilingWorkspaceSet {
  if (set.activeId === id || workspaceById(set, id) == null) {
    return set;
  }
  return { ...set, activeId: id };
}

/** Activate the next / previous workspace in tab order (wraps). Unchanged with one workspace. */
export function cycleWorkspace(
  set: TilingWorkspaceSet,
  direction: TilingPaneCycleDirection,
): TilingWorkspaceSet {
  const count: number = set.workspaces.length;
  if (count < 2) {
    return set;
  }
  const index: number = Math.max(workspaceIndex(set, set.activeId), 0);
  const step: number = direction === "next" ? 1 : -1;
  return switchWorkspace(set, set.workspaces[(index + step + count) % count].id);
}

/**
 * Replace ONE workspace's tree — the in-tree commit path the renderer uses in
 * set mode (a drag / resize / collapse edit of the active tree). Only that
 * workspace changes; other seats are untouched (a cross-tree move is
 * {@link moveLeafToWorkspace}). Unchanged when the id is unknown, the tree is
 * the same reference, or a non-null tree fails `isStructurallyValidLayout`.
 */
export function setWorkspaceLayout(
  set: TilingWorkspaceSet,
  id: TilingWorkspaceId,
  layout: TilingLayoutNode | null,
): TilingWorkspaceSet {
  if (layout != null && !isStructurallyValidLayout(layout)) {
    return set;
  }
  return replaceLayoutAt(set, id, layout);
}

// ───────────────────────────────────────────────────────────────────────────
// Reset to defaults
// ───────────────────────────────────────────────────────────────────────────

function paneSizingEquals(a: TilingPaneSizing | undefined, b: TilingPaneSizing | undefined): boolean {
  if (a === b) {
    return true;
  }
  return a?.width === b?.width && a?.height === b?.height && a?.widthPx === b?.widthPx && a?.heightPx === b?.heightPx;
}

function minBBoxEquals(a: TilingMinBBoxPx | undefined, b: TilingMinBBoxPx | undefined): boolean {
  if (a === b) {
    return true;
  }
  return a?.widthPx === b?.widthPx && a?.heightPx === b?.heightPx;
}

function leafPayloadEquals(a: TilingLeafNode, b: TilingLeafNode): boolean {
  return (
    a.id === b.id &&
    a.tileId === b.tileId &&
    paneSizingEquals(a.sizing, b.sizing) &&
    minBBoxEquals(a.minBBoxPx, b.minBBoxPx) &&
    a.resizeFloor === b.resizeFloor &&
    a.collapsed === b.collapsed &&
    paneSizingEquals(a.collapsedRestore, b.collapsedRestore) &&
    a.collapsedDimension === b.collapsedDimension
  );
}

/**
 * Structural equality of two persisted layout trees (or both `null`): every field of every node, children in order.
 * @internal
 */
export function layoutsEqual(a: TilingLayoutNode | null, b: TilingLayoutNode | null): boolean {
  if (a === b) {
    return true;
  }
  if (a == null || b == null || a.kind !== b.kind) {
    return false;
  }
  if (a.kind === "leaf" && b.kind === "leaf") {
    return leafPayloadEquals(a, b);
  }
  if (a.kind === "group" && b.kind === "group") {
    return (
      a.id === b.id &&
      a.activeMemberId === b.activeMemberId &&
      paneSizingEquals(a.sizing, b.sizing) &&
      a.members.length === b.members.length &&
      a.members.every((member: TilingLeafNode, index: number): boolean =>
        leafPayloadEquals(member, b.members[index]),
      )
    );
  }
  const left: TilingSplitNode = a as TilingSplitNode;
  const right: TilingSplitNode = b as TilingSplitNode;
  return (
    left.id === right.id &&
    left.axis === right.axis &&
    left.ratio === right.ratio &&
    left.gapPx === right.gapPx &&
    left.minPaneSizePx === right.minPaneSizePx &&
    paneSizingEquals(left.sizing, right.sizing) &&
    left.layoutMode === right.layoutMode &&
    left.masterCount === right.masterCount &&
    left.masterOrientation === right.masterOrientation &&
    layoutsEqual(left.first, right.first) &&
    layoutsEqual(left.second, right.second)
  );
}

/**
 * Structural equality of two workspace sets: tab-order ids, names, `activeId`,
 * and every persisted layout-tree field (leaf ids / tile ids / sizing /
 * collapse / min-bbox, split axis / ratio / children / master flags, group
 * ids / members / active tab). Same-reference inputs are equal.
 */
export function workspaceSetEquals(a: TilingWorkspaceSet, b: TilingWorkspaceSet): boolean {
  if (a === b) {
    return true;
  }
  if (a.activeId !== b.activeId || a.workspaces.length !== b.workspaces.length) {
    return false;
  }
  for (let index: number = 0; index < a.workspaces.length; index += 1) {
    const left: TilingWorkspace = a.workspaces[index];
    const right: TilingWorkspace = b.workspaces[index];
    if (left.id !== right.id || left.name !== right.name || !layoutsEqual(left.layout, right.layout)) {
      return false;
    }
  }
  return true;
}

/**
 * Replace ONE workspace's `layout` and `name` from the workspace of the same
 * id in `defaults`. `activeId` is unchanged. When `defaults` has no such id,
 * the workspace's `layout` becomes `null` and its name is kept. Unchanged
 * (same reference) when the id is unknown or the workspace already matches.
 */
export function resetWorkspaceLayout(
  set: TilingWorkspaceSet,
  defaults: TilingWorkspaceSet,
  workspaceId: string = set.activeId,
): TilingWorkspaceSet {
  const index: number = workspaceIndex(set, workspaceId);
  if (index === -1) {
    return set;
  }
  const current: TilingWorkspace = set.workspaces[index];
  const seed: TilingWorkspace | null = workspaceById(defaults, workspaceId);
  const nextLayout: TilingLayoutNode | null = seed?.layout ?? null;
  const nextName: string = seed?.name ?? current.name;
  if (current.name === nextName && layoutsEqual(current.layout, nextLayout)) {
    return set;
  }
  const workspaces: TilingWorkspace[] = [...set.workspaces];
  workspaces[index] = { ...current, name: nextName, layout: nextLayout };
  return { ...set, workspaces };
}

/**
 * Replace the whole set with `defaults`, keeping `set.activeId` when that id
 * exists in `defaults` (otherwise `defaults.activeId`). Same reference when
 * the result is already structurally equal to `set`.
 */
export function resetWorkspaceSet(
  set: TilingWorkspaceSet,
  defaults: TilingWorkspaceSet,
): TilingWorkspaceSet {
  const activeId: TilingWorkspaceId =
    workspaceById(defaults, set.activeId) != null ? set.activeId : defaults.activeId;
  const next: TilingWorkspaceSet =
    defaults.activeId === activeId ? defaults : { ...defaults, activeId };
  return workspaceSetEquals(set, next) ? set : next;
}

// ───────────────────────────────────────────────────────────────────────────
// Leaf seating across workspaces
// ───────────────────────────────────────────────────────────────────────────

/**
 * Move a leaf to workspace `to` at `placement`: it leaves EVERY workspace that
 * shows it and is seated once in `to` (the drag-onto-a-tab commit; DashAI
 * `moveItem`). The node payload (`sizing`, `collapsed`, `minBBoxPx`) travels
 * from the active workspace's seat when it has one, else the first seat in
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
 * both; DashAI `showItem`). The new seat is a fresh `{ id, tileId }` node —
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
 * Remove a leaf's seat from workspace `from` (DashAI `hideItem`). When that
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

// ───────────────────────────────────────────────────────────────────────────
// Tile-keyed seating (H5) — resolve leaf via workspacesOfTile + the leaf id
// found in that tree. Set invariant: one leaf id ↔ one tile id across the set.
// ───────────────────────────────────────────────────────────────────────────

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

// ───────────────────────────────────────────────────────────────────────────
// Read facade
// ───────────────────────────────────────────────────────────────────────────

/** Read-only view over a set — the set-level analogue of `queryTilingLayout`. */
export interface TilingWorkspaceSetQuery {
  /** The active workspace (the first one when `activeId` is dangling). */
  readonly active: TilingWorkspace;
  /** Look a workspace up by id. */
  readonly workspace: (id: TilingWorkspaceId) => TilingWorkspace | null;
  /** Ids of the workspaces showing `leafId`, in tab order. */
  readonly workspacesOfLeaf: (leafId: string) => ReadonlyArray<TilingWorkspaceId>;
  /** Ids of the workspaces showing `tileId`, in tab order. */
  readonly workspacesOfTile: (tileId: string) => ReadonlyArray<TilingWorkspaceId>;
  /** Every leaf id of one workspace in reading order (group members in tab order). */
  readonly leafIds: (workspaceId: TilingWorkspaceId) => ReadonlyArray<string>;
  /** Every tile id of one workspace in reading order. */
  readonly tileIds: (workspaceId: TilingWorkspaceId) => ReadonlyArray<string>;
  /** Number of leaves a workspace shows (`0` for an empty one). */
  readonly leafCount: (workspaceId: TilingWorkspaceId) => number;
  /** The workspace after / before `workspaceId` in tab order (wraps); `null` with one workspace. */
  readonly neighbour: (
    workspaceId: TilingWorkspaceId,
    direction: TilingPaneCycleDirection,
  ) => TilingWorkspaceId | null;
}

/** Build a read-only {@link TilingWorkspaceSetQuery} over `set`. */
export function queryWorkspaceSet(set: TilingWorkspaceSet): TilingWorkspaceSetQuery {
  const leavesOf = (workspaceId: TilingWorkspaceId): ReadonlyArray<TilingLeafNode> =>
    collectLeaves(workspaceById(set, workspaceId)?.layout ?? null);
  return {
    active: workspaceById(set, set.activeId) ?? set.workspaces[0],
    workspace: (id: TilingWorkspaceId): TilingWorkspace | null => workspaceById(set, id),
    workspacesOfLeaf: (leafId: string): ReadonlyArray<TilingWorkspaceId> =>
      set.workspaces
        .filter(
          (workspace: TilingWorkspace): boolean =>
            workspace.layout != null && findLeafById(workspace.layout, leafId) != null,
        )
        .map((workspace: TilingWorkspace): TilingWorkspaceId => workspace.id),
    workspacesOfTile: (tileId: string): ReadonlyArray<TilingWorkspaceId> =>
      set.workspaces
        .filter((workspace: TilingWorkspace): boolean =>
          collectLeaves(workspace.layout).some((leaf: TilingLeafNode): boolean => leaf.tileId === tileId),
        )
        .map((workspace: TilingWorkspace): TilingWorkspaceId => workspace.id),
    leafIds: (workspaceId: TilingWorkspaceId): ReadonlyArray<string> =>
      leavesOf(workspaceId).map((leaf: TilingLeafNode): string => leaf.id),
    tileIds: (workspaceId: TilingWorkspaceId): ReadonlyArray<string> =>
      leavesOf(workspaceId).map((leaf: TilingLeafNode): string => leaf.tileId),
    leafCount: (workspaceId: TilingWorkspaceId): number => leavesOf(workspaceId).length,
    neighbour: (
      workspaceId: TilingWorkspaceId,
      direction: TilingPaneCycleDirection,
    ): TilingWorkspaceId | null => {
      const count: number = set.workspaces.length;
      const index: number = workspaceIndex(set, workspaceId);
      if (count < 2 || index === -1) {
        return null;
      }
      const step: number = direction === "next" ? 1 : -1;
      return set.workspaces[(index + step + count) % count].id;
    },
  };
}

// ───────────────────────────────────────────────────────────────────────────
// Integrity
// ───────────────────────────────────────────────────────────────────────────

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

/** Canonical leaf-id ↔ tile-id binding: the first seat in tab / reading order wins. */
interface LeafBinding {
  readonly leafId: string;
  readonly tileId: string;
}

function collectBindings(set: TilingWorkspaceSet): {
  byLeaf: Map<string, LeafBinding>;
  byTile: Map<string, LeafBinding>;
} {
  const byLeaf: Map<string, LeafBinding> = new Map<string, LeafBinding>();
  const byTile: Map<string, LeafBinding> = new Map<string, LeafBinding>();
  for (const workspace of set.workspaces) {
    for (const leaf of collectLeaves(workspace.layout)) {
      if (!byLeaf.has(leaf.id) && !byTile.has(leaf.tileId)) {
        const binding: LeafBinding = { leafId: leaf.id, tileId: leaf.tileId };
        byLeaf.set(leaf.id, binding);
        byTile.set(leaf.tileId, binding);
      }
    }
  }
  return { byLeaf, byTile };
}

/**
 * Walk a set and report every violated invariant (see
 * {@link TilingWorkspaceSetIssueKind}). Empty array = the set is sound. Pure.
 */
export function workspaceSetIssues(
  set: TilingWorkspaceSet,
  options: WorkspaceSetIntegrityOptions = {},
): ReadonlyArray<TilingWorkspaceSetIssue> {
  const issues: TilingWorkspaceSetIssue[] = [];
  if (set.workspaces.length === 0) {
    issues.push({ kind: "no-workspaces", message: "workspace set has no workspaces" });
  }
  const seenIds: Set<string> = new Set<string>();
  for (const workspace of set.workspaces) {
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
    if (workspace.layout != null && !isStructurallyValidLayout(workspace.layout)) {
      issues.push({
        kind: "invalid-tree",
        workspaceId: workspace.id,
        message: `workspace ${workspace.id} tree is structurally invalid`,
      });
    }
  }
  if (set.workspaces.length > 0 && !seenIds.has(set.activeId)) {
    issues.push({
      kind: "active-workspace-missing",
      message: `activeId ${set.activeId} names no workspace`,
    });
  }
  const { byLeaf, byTile } = collectBindings(set);
  for (const workspace of set.workspaces) {
    for (const leaf of collectLeaves(workspace.layout)) {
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
    for (const workspace of set.workspaces) {
      for (const leaf of collectLeaves(workspace.layout)) {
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

// ───────────────────────────────────────────────────────────────────────────
// Repair
// ───────────────────────────────────────────────────────────────────────────

/**
 * What {@link repairWorkspaceSet} did, in application order:
 *
 * - `workspace-created` — empty set → one `main` / "Main" workspace.
 * - `workspace-dropped` — a workspace with an empty or duplicate id was
 *   removed; leaves shown only there moved to the kept workspace.
 * - `workspace-renamed` — an invalid name was replaced.
 * - `tree-rebuilt` — a structurally invalid tree was rebuilt from its distinct
 *   leaves in reading order.
 * - `leaf-rebound` — a leaf whose id / tile binding disagreed with an earlier
 *   seat was rewritten to the canonical id.
 * - `leaf-removed` — a mismatched seat that could not be rebound was removed.
 * - `unknown-tile-pruned` — a seat of a tile outside `expectedTileIds` was removed.
 * - `orphan-seated` — an expected tile shown nowhere was seated (only under
 *   `orphanTiles: "seat-in-active"`).
 * - `geometry-repaired` — a tree's sizes were fitted to
 *   {@link RepairWorkspaceSetOptions.geometry}: split ratios, fill slack,
 *   static sizes that cannot fit. The tiles it shows do not change, and the
 *   replaced tree passes `assertLayoutIntegrity` at that size.
 * - `active-reset` — a dangling `activeId` now names the first workspace.
 */
export type TilingWorkspaceSetRepairReason =
  | "workspace-created"
  | "workspace-dropped"
  | "workspace-renamed"
  | "tree-rebuilt"
  | "leaf-rebound"
  | "leaf-removed"
  | "unknown-tile-pruned"
  | "orphan-seated"
  | "geometry-repaired"
  | "active-reset";

/** The container a set's trees are fitted to by {@link repairWorkspaceSet}. */
export interface TilingWorkspaceSetGeometry extends TilingLayoutContainerSize {
  /** Gap, minimum pane and handle sizes, as passed to the renderer. */
  readonly config: TilingLayoutConfig;
}

/** Options for {@link repairWorkspaceSet}. */
export interface RepairWorkspaceSetOptions extends WorkspaceSetIntegrityOptions {
  /** Where orphan expected tiles are seated. Default: the active workspace. */
  readonly orphanWorkspaceId?: TilingWorkspaceId;
  /** Placement for seated orphans. Default {@link TILING_DEFAULT_WORKSPACE_PLACEMENT}. */
  readonly orphanPlacement?: TilingWorkspacePlacement;
  /**
   * Leaf id for a tile the repair has to seat from scratch (an orphan with no
   * seat anywhere). Default `` `leaf:${tileId}` ``, the same as the renderer's
   * `mintLeafId`; a host with its own scheme passes it so repaired seats match
   * the ids it mints.
   */
  readonly mintLeafId?: (tileId: string) => string;
  /**
   * Also fit every tree's sizes to this container, by the rule every saved-layout
   * loader shares (`createPersistedTilingLayout` too): for each workspace with a
   * tree, in order, the tree is replaced by `repairLayout(tree, { config, size,
   * fallbackLayout: tree })` only when that result differs and
   * `assertLayoutIntegrity(result, { config, size })` calls it `ok`. A tree that
   * doesn't fit the container stays as saved, and nothing is reported for it.
   * Neither call gets `expectedTileIds`, so the tiles a tree shows never change.
   * Skipped when either side is 1 px or less. Omit it to repair structure and
   * tiles only.
   */
  readonly geometry?: TilingWorkspaceSetGeometry;
}

/**
 * One fix of {@link repairWorkspaceSet}, beside its reason code. The codes and
 * ids are facts; a host turns them into its own sentences.
 *
 * | reason | `workspaceId` | `leafId` | `tileId` |
 * |---|---|---|---|
 * | `workspace-created` | the new workspace | – | – |
 * | `workspace-dropped` | the dropped one (an input id, may be `""`) | – | – |
 * | `workspace-renamed`, `tree-rebuilt`, `geometry-repaired` | that workspace | – | – |
 * | `leaf-rebound` | that workspace | the seat's id before | the tile |
 * | `leaf-removed`, `unknown-tile-pruned` | that workspace | the removed seat | the tile |
 * | `orphan-seated` | where it was seated | the new seat | the tile |
 * | `active-reset` | the new active workspace | – | – |
 */
export interface TilingWorkspaceSetRepairDetail {
  /** The rule that fired. */
  readonly reason: TilingWorkspaceSetRepairReason;
  /** The workspace the fix is about: an id of the input or of the result. */
  readonly workspaceId: TilingWorkspaceId;
  /** The seat the fix is about, for the seat reasons. */
  readonly leafId?: string;
  /** The tile the fix is about, for the seat reasons. */
  readonly tileId?: string;
}

/** The result of {@link repairWorkspaceSet}. */
export interface TilingWorkspaceSetRepairResult {
  /** The repaired set (the input by reference when nothing was wrong). */
  readonly set: TilingWorkspaceSet;
  /** Every rule that fired, in application order, one entry per fix. */
  readonly reasons: ReadonlyArray<TilingWorkspaceSetRepairReason>;
  /** One detail per entry of `reasons`, in the same order. */
  readonly details: ReadonlyArray<TilingWorkspaceSetRepairDetail>;
}

/**
 * The workspace-set default leaf id for a tile seated from scratch:
 * `` `leaf:${tileId}` ``. Used by {@link repairWorkspaceSet} and by the
 * renderer's `orphanTiles: "seat-in-active"`. Not exported from an entry.
 */
export function defaultWorkspaceMintLeafId(tileId: string): string {
  return `leaf:${tileId}`;
}

/** One stored workspace as a checked copy, or `null` (see {@link parseWorkspaceSet}). */
function readWorkspace(value: unknown): TilingWorkspace | null {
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
 * Accepted: an object with `activeId` (a string) and `workspaces`, an array of
 * 1 to {@link TILING_WORKSPACES_MAX} objects `{ id: string, name: string,
 * layout: null | tree }`. A tree is a leaf, a split (both children present) or
 * a tab group whose members are leaves; every optional field present must
 * have its documented type, and trees deeper than 1024 levels are rejected.
 *
 * Shape only: an empty or duplicate id, a bad name, a ratio outside [0, 1], a
 * dangling `activeId` or a tile outside the host's list parse fine, and
 * {@link repairWorkspaceSet} fixes them. Never throws.
 */
export function parseWorkspaceSet(value: unknown): TilingWorkspaceSet | null {
  try {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return null;
    }
    const record = value as { readonly activeId?: unknown; readonly workspaces?: unknown };
    if (typeof record.activeId !== "string" || !Array.isArray(record.workspaces)) {
      return null;
    }
    const entries: ReadonlyArray<unknown> = record.workspaces;
    if (entries.length < 1 || entries.length > TILING_WORKSPACES_MAX) {
      return null;
    }
    const workspaces: TilingWorkspace[] = [];
    for (const entry of entries) {
      const workspace: TilingWorkspace | null = readWorkspace(entry);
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

/** Rebuild an invalid tree from its distinct leaves in reading order (first occurrence of a leaf id / tile id wins). */
function rebuildTree(tree: TilingLayoutNode): TilingLayoutNode | null {
  const seenLeafIds: Set<string> = new Set<string>();
  const seenTileIds: Set<string> = new Set<string>();
  let rebuilt: TilingLayoutNode | null = null;
  for (const leaf of collectLeaves(tree)) {
    if (
      leaf.id.length === 0 ||
      leaf.tileId.length === 0 ||
      seenLeafIds.has(leaf.id) ||
      seenTileIds.has(leaf.tileId)
    ) {
      continue;
    }
    seenLeafIds.add(leaf.id);
    seenTileIds.add(leaf.tileId);
    rebuilt = insertLeafInto(rebuilt, { kind: "leaf", id: leaf.id, tileId: leaf.tileId });
  }
  return rebuilt;
}

/** Rewrite one leaf's id in place (leaf or group member); the group's active id follows. */
function rebindLeafId(
  tree: TilingLayoutNode,
  fromLeafId: string,
  toLeafId: string,
): TilingLayoutNode {
  if (tree.kind === "leaf") {
    return tree.id === fromLeafId ? { ...tree, id: toLeafId } : tree;
  }
  if (tree.kind === "group") {
    if (!tree.members.some((member: TilingLeafNode): boolean => member.id === fromLeafId)) {
      return tree;
    }
    const group: TilingGroupNode = {
      ...tree,
      members: tree.members.map((member: TilingLeafNode): TilingLeafNode =>
        member.id === fromLeafId ? { ...member, id: toLeafId } : member,
      ),
      activeMemberId: tree.activeMemberId === fromLeafId ? toLeafId : tree.activeMemberId,
    };
    return group;
  }
  const first: TilingLayoutNode = rebindLeafId(tree.first, fromLeafId, toLeafId);
  const second: TilingLayoutNode = rebindLeafId(tree.second, fromLeafId, toLeafId);
  return first === tree.first && second === tree.second ? tree : { ...tree, first, second };
}

/**
 * Deterministically repair a set so {@link workspaceSetIssues} (with the same
 * options) is empty afterwards. Rules run in the order of
 * {@link TilingWorkspaceSetRepairReason}; every fix is reported. A sound set
 * is returned by reference with no reasons. Pure.
 */
export function repairWorkspaceSet(
  set: TilingWorkspaceSet,
  options: RepairWorkspaceSetOptions = {},
): TilingWorkspaceSetRepairResult {
  const reasons: TilingWorkspaceSetRepairReason[] = [];
  const details: TilingWorkspaceSetRepairDetail[] = [];
  const fix = (
    reason: TilingWorkspaceSetRepairReason,
    workspaceId: TilingWorkspaceId,
    leaf?: { readonly leafId: string; readonly tileId: string },
  ): void => {
    reasons.push(reason);
    details.push(leaf == null ? { reason, workspaceId } : { reason, workspaceId, leafId: leaf.leafId, tileId: leaf.tileId });
  };
  let workspaces: TilingWorkspace[] = [...set.workspaces];
  let activeId: TilingWorkspaceId = set.activeId;

  // 1. Empty set → one main workspace.
  if (workspaces.length === 0) {
    workspaces = [{ id: TILING_MAIN_WORKSPACE_ID, name: TILING_MAIN_WORKSPACE_NAME, layout: null }];
    activeId = TILING_MAIN_WORKSPACE_ID;
    fix("workspace-created", TILING_MAIN_WORKSPACE_ID);
  }

  // 2. Empty / duplicate ids → drop, moving leaves shown only there into the kept workspace.
  const kept: TilingWorkspace[] = [];
  const dropped: TilingWorkspace[] = [];
  const seenIds: Set<string> = new Set<string>();
  for (const workspace of workspaces) {
    if (workspace.id.length === 0 || seenIds.has(workspace.id)) {
      dropped.push(workspace);
      continue;
    }
    seenIds.add(workspace.id);
    kept.push(workspace);
  }
  if (dropped.length > 0) {
    if (kept.length === 0) {
      kept.push({ id: TILING_MAIN_WORKSPACE_ID, name: TILING_MAIN_WORKSPACE_NAME, layout: null });
      fix("workspace-created", TILING_MAIN_WORKSPACE_ID);
    }
    for (const workspace of dropped) {
      const sink: TilingWorkspace =
        kept.find((candidate: TilingWorkspace): boolean => candidate.id === workspace.id) ?? kept[0];
      const sinkIndex: number = kept.indexOf(sink);
      let sinkTree: TilingLayoutNode | null = sink.layout;
      for (const leaf of collectLeaves(workspace.layout)) {
        const shownElsewhere: boolean = kept.some(
          (candidate: TilingWorkspace): boolean =>
            candidate !== sink &&
            collectLeaves(candidate.layout).some((seat: TilingLeafNode): boolean => seat.tileId === leaf.tileId),
        );
        const inSink: boolean = collectLeaves(sinkTree).some(
          (seat: TilingLeafNode): boolean => seat.tileId === leaf.tileId || seat.id === leaf.id,
        );
        if (!shownElsewhere && !inSink) {
          sinkTree = insertLeafInto(sinkTree, { kind: "leaf", id: leaf.id, tileId: leaf.tileId });
        }
      }
      kept[sinkIndex] = { ...sink, layout: sinkTree };
      fix("workspace-dropped", workspace.id);
    }
    workspaces = kept;
  }

  // 3. Invalid names.
  workspaces = workspaces.map((workspace: TilingWorkspace, index: number): TilingWorkspace => {
    const normalized: string | null = normalizeWorkspaceName(workspace.name);
    if (normalized === workspace.name) {
      return workspace;
    }
    fix("workspace-renamed", workspace.id);
    const name: string =
      normalized ?? (workspace.name.trim().length === 0
        ? `Workspace ${index + 1}`
        : workspace.name.trim().slice(0, TILING_WORKSPACE_NAME_MAX_CHARS));
    return { ...workspace, name };
  });

  // 4. Structurally invalid trees → rebuilt from their distinct leaves.
  workspaces = workspaces.map((workspace: TilingWorkspace): TilingWorkspace => {
    if (workspace.layout == null || isStructurallyValidLayout(workspace.layout)) {
      return workspace;
    }
    fix("tree-rebuilt", workspace.id);
    return { ...workspace, layout: rebuildTree(workspace.layout) };
  });

  // 5. Leaf ↔ tile binding: canonical = first seat; rebind or remove later disagreeing seats.
  let working: TilingWorkspaceSet = { workspaces, activeId };
  const { byLeaf, byTile } = collectBindings(working);
  for (const workspace of working.workspaces) {
    let tree: TilingLayoutNode | null = workspace.layout;
    for (const leaf of collectLeaves(workspace.layout)) {
      if (tree == null) {
        break;
      }
      const canonical: LeafBinding | undefined = byTile.get(leaf.tileId);
      if (canonical != null && canonical.leafId === leaf.id) {
        continue;
      }
      if (canonical != null && findLeafById(tree, canonical.leafId) == null) {
        tree = rebindLeafId(tree, leaf.id, canonical.leafId);
        fix("leaf-rebound", workspace.id, { leafId: leaf.id, tileId: leaf.tileId });
        continue;
      }
      // The tile's canonical leaf id is already in this tree, or this leaf id
      // is canonically bound to another tile: the seat is a duplicate → remove.
      if (canonical != null || byLeaf.get(leaf.id)?.tileId !== leaf.tileId) {
        tree = removeLeafFromTree(tree, leaf.id);
        fix("leaf-removed", workspace.id, { leafId: leaf.id, tileId: leaf.tileId });
      }
    }
    working = replaceLayoutAt(working, workspace.id, tree);
  }

  // 6. Unknown tiles pruned; 7. orphans seated.
  if (options.expectedTileIds != null) {
    const expected: Set<string> = new Set<string>(options.expectedTileIds);
    for (const workspace of working.workspaces) {
      let tree: TilingLayoutNode | null = workspace.layout;
      for (const leaf of collectLeaves(workspace.layout)) {
        if (!expected.has(leaf.tileId)) {
          tree = removeLeafFromTree(tree, leaf.id);
          fix("unknown-tile-pruned", workspace.id, { leafId: leaf.id, tileId: leaf.tileId });
        }
      }
      working = replaceLayoutAt(working, workspace.id, tree);
    }
    const seated: Map<string, string> = new Map<string, string>();
    const usedLeafIds: Set<string> = new Set<string>();
    for (const workspace of working.workspaces) {
      for (const leaf of collectLeaves(workspace.layout)) {
        seated.set(leaf.tileId, leaf.id);
        usedLeafIds.add(leaf.id);
      }
    }
    const orphanWorkspaceId: TilingWorkspaceId =
      options.orphanWorkspaceId != null && workspaceById(working, options.orphanWorkspaceId) != null
        ? options.orphanWorkspaceId
        : workspaceById(working, working.activeId)?.id ?? working.workspaces[0].id;
    const mint: (tileId: string) => string = options.mintLeafId ?? defaultWorkspaceMintLeafId;
    const orphansToSeat: ReadonlyArray<string> = options.orphanTiles === "ignore" ? [] : options.expectedTileIds;
    for (const tileId of orphansToSeat) {
      if (seated.has(tileId)) {
        continue;
      }
      let leafId: string = mint(tileId);
      let suffix: number = 2;
      while (usedLeafIds.has(leafId) || leafId.length === 0) {
        leafId = `${mint(tileId)}-${suffix}`;
        suffix += 1;
      }
      usedLeafIds.add(leafId);
      seated.set(tileId, leafId);
      const sink: TilingWorkspace | null = workspaceById(working, orphanWorkspaceId);
      working = replaceLayoutAt(
        working,
        orphanWorkspaceId,
        insertLeafInto(
          sink?.layout ?? null,
          { kind: "leaf", id: leafId, tileId },
          options.orphanPlacement ?? TILING_DEFAULT_WORKSPACE_PLACEMENT,
        ),
      );
      fix("orphan-seated", orphanWorkspaceId, { leafId, tileId });
    }
  }

  // 8. Geometry: each tree's sizes fitted to the container (tiles never change).
  const geometry: TilingWorkspaceSetGeometry | undefined = options.geometry;
  if (geometry != null && geometry.containerWidthPx > 1 && geometry.containerHeightPx > 1) {
    const size = {
      config: geometry.config,
      containerWidthPx: geometry.containerWidthPx,
      containerHeightPx: geometry.containerHeightPx,
    };
    for (const workspace of working.workspaces) {
      const tree: TilingLayoutNode | null = workspace.layout;
      if (tree == null) {
        continue;
      }
      // The loader rule every saved-layout helper shares: replaced only by a tree that is `ok` at this size; one that
      // doesn't fit stays as saved (so a second repair finds the same trees and changes nothing).
      const fitted: TilingLayoutNode = fitSavedLayout(tree, size);
      if (fitted === tree || layoutsEqual(fitted, tree)) {
        continue;
      }
      // `fitSavedLayout` hands back the size-free settle of a tree that doesn't fit (a pin dropped beside another pin),
      // which is no fit: only a tree that is `ok` at this size replaces the saved one.
      if (!assertLayoutIntegrity(fitted, size).ok) {
        continue;
      }
      working = replaceLayoutAt(working, workspace.id, fitted);
      fix("geometry-repaired", workspace.id);
    }
  }

  // 9. Dangling active id.
  if (workspaceById(working, working.activeId) == null) {
    working = { ...working, activeId: working.workspaces[0].id };
    fix("active-reset", working.activeId);
  }

  if (reasons.length === 0) {
    return { set, reasons, details };
  }
  return { set: working, reasons, details };
}
