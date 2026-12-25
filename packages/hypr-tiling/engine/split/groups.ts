import type {
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneCycleDirection,
} from "../types";
import { extractLeafNode, type ExtractedLeafResult } from "./extract";
import { asGroupMember } from "./internal-slot";
import { replaceNodeById } from "./internal-tree";
import {
  findGroupById,
  findGroupContainingLeaf,
  findLeafById,
} from "./queries";
import { normalizeStaticAxisFill } from "./sizing";

/**
 * Find the group `groupId` and rewrite it via `rewrite`, returning the SAME
 * reference when nothing changes — the find-by-id spine for the active-member
 * reducers (mirrors `rewriteSplitById`).
 */
function rewriteGroupById(
  node: TilingLayoutNode,
  groupId: string,
  rewrite: (group: TilingGroupNode) => TilingLayoutNode,
): TilingLayoutNode {
  if (node.kind === "leaf") {
    return node;
  }
  if (node.kind === "group") {
    return node.id === groupId ? rewrite(node) : node;
  }
  const first: TilingLayoutNode = rewriteGroupById(node.first, groupId, rewrite);
  const second: TilingLayoutNode = rewriteGroupById(node.second, groupId, rewrite);
  if (first === node.first && second === node.second) {
    return node;
  }
  return { ...node, first, second };
}

/**
 * Fold ≥1 leaves into a right-leaning dwindle split chain (the inverse of
 * grouping): `[a]` → `a`; `[a, b]` → `split(a, b)`; `[a, b, c]` →
 * `split(a, split(b, c))`. Used by `ungroupNode` / `removeMemberFromGroup` to
 * explode a group back into the binary tree.
 */
function membersToSplitChain(
  members: ReadonlyArray<TilingLeafNode>,
  idSeed: string,
): TilingLayoutNode {
  const last: TilingLeafNode = members[members.length - 1];
  let chain: TilingLayoutNode = last;
  for (let index = members.length - 2; index >= 0; index -= 1) {
    const head: TilingLeafNode = members[index];
    chain = {
      kind: "split",
      id: `${idSeed}-${head.id}`,
      axis: "horizontal",
      ratio: 0.5,
      first: head,
      second: chain,
    };
  }
  return chain;
}

/** Options for `groupLeaves`: an explicit host/anchor + an explicit group id. */
export interface GroupLeavesOptions {
  /**
   * The pane whose slot the merged group occupies and whose tile is the active
   * tab — the clicked pane for the header Group button, or the resolved host for
   * Alt+G. Defaults to the FIRST resolvable id in `leafIds` when omitted.
   */
  hostLeafId?: string;
  /** Explicit group id; defaults to `group-<hostLeafId>`. */
  groupId?: string;
}

/**
 * The flat, host-first, de-duplicated member order for `groupLeaves`: the host
 * leaf, then (if the host was itself a group member) its group-mates in their
 * existing left-to-right order, then the remaining selection in insertion order
 * with every touched group expanded to its full membership in existing order.
 * Selecting ANY one member of a group therefore pulls in that group's ENTIRE
 * membership.
 */
function flatGroupMemberOrder(
  layout: TilingLayoutNode,
  selectionIds: ReadonlyArray<string>,
  hostLeafId: string,
): ReadonlyArray<string> {
  const ordered: string[] = [];
  const seen: Set<string> = new Set<string>();
  const push = (id: string): void => {
    if (!seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  };
  // A selected id contributes its WHOLE group (existing member order) when it is
  // a group member, else just itself.
  const expand = (id: string): ReadonlyArray<string> => {
    const group: TilingGroupNode | null = findGroupContainingLeaf(layout, id);
    return group != null
      ? group.members.map((member: TilingLeafNode): string => member.id)
      : [id];
  };
  // Host first (then its group-mates, if the host was grouped).
  push(hostLeafId);
  for (const id of expand(hostLeafId)) {
    push(id);
  }
  // Then the rest of the selection in insertion order, each expanded.
  for (const selectionId of selectionIds) {
    if (selectionId === hostLeafId) {
      continue;
    }
    for (const id of expand(selectionId)) {
      push(id);
    }
  }
  return ordered;
}

/**
 * Fold a selection of leaves and/or group members into ONE flat tabbed group
 * occupying the HOST pane's slot. Any existing group the selection touches is
 * DISSOLVED and its full membership folded into the single result — there is
 * never a nested group-within-a-group nor a partial group, and selecting any one
 * member of a group pulls in the whole group (see `flatGroupMemberOrder`). The
 * host pane's tile is the active tab and its slot hosts the merged group; every
 * other involved slot closes and the tree reflows. Returns the layout UNCHANGED
 * when fewer than two distinct resolvable leaves result (a group needs ≥2
 * members) or the host is unresolvable.
 *
 * @remarks
 * The no-op return (same reference) is load-bearing: a caller tells "nothing to
 * group" by the same layout coming back. Pass `options.hostLeafId` to pin which
 * pane keeps the slot and becomes the active tab; otherwise the first
 * resolvable id in `leafIds` is the host. The `group-leaves` command runs this
 * on any panes; the multi-selection's own command (`group-multi-selection`)
 * takes loose panes and whole groups and never merges two groups.
 *
 * @example
 * ```ts
 * import { groupLeaves } from "@n-uf/hypr-tiling/engine";
 *
 * const next = groupLeaves(layout, ["a", "b"], { hostLeafId: "b" });
 * if (next !== layout) {
 *   setLayout(next);
 * }
 * ```
 *
 * @see {@link GroupLeavesOptions} for the host-pinning option.
 */
export function groupLeaves(
  layout: TilingLayoutNode,
  leafIds: ReadonlyArray<string>,
  options?: GroupLeavesOptions,
): TilingLayoutNode {
  // The host (anchor): the explicit option, else the first id that resolves to a
  // real leaf (loose leaf OR a member of an existing group).
  const hostLeafId: string | undefined =
    options?.hostLeafId ??
    leafIds.find((id: string): boolean => findLeafById(layout, id) != null);
  if (hostLeafId == null || findLeafById(layout, hostLeafId) == null) {
    return layout;
  }

  const orderedIds: ReadonlyArray<string> = flatGroupMemberOrder(
    layout,
    leafIds,
    hostLeafId,
  );
  const memberLeaves: ReadonlyArray<TilingLeafNode> = orderedIds
    .map((id: string): TilingLeafNode | null => findLeafById(layout, id))
    .filter((leaf: TilingLeafNode | null): leaf is TilingLeafNode => leaf != null);
  if (memberLeaves.length < 2) {
    return layout;
  }

  // Extract every NON-host member from wherever it sits: a loose leaf collapses
  // its parent split; a group member is pulled from its group (which collapses to
  // a bare leaf when one member is left, or empties). The host stays put so its
  // slot becomes the group's slot — and when the host was itself a group member,
  // removing its (all-pulled-in) group-mates collapses that group down to the
  // bare host leaf at the group's old slot, which then hosts the merged group.
  let working: TilingLayoutNode = layout;
  for (const member of memberLeaves) {
    if (member.id === hostLeafId) {
      continue;
    }
    const extraction: ExtractedLeafResult = extractLeafNode(working, member.id);
    if (extraction.nextNode == null) {
      // Would empty the tree — impossible while the host remains, but guard so
      // the reducer never yields a null layout.
      return layout;
    }
    working = extraction.nextNode;
  }

  const group: TilingGroupNode = {
    kind: "group",
    id: options?.groupId ?? `group-${hostLeafId}`,
    members: memberLeaves.map(asGroupMember),
    activeMemberId: hostLeafId,
  };
  // The host is now a bare leaf at its (or its dissolved group's) slot. Swap it
  // for the merged group. A failed swap (host vanished) aborts losslessly on the
  // ORIGINAL layout rather than returning the members-extracted `working` tree.
  const placed: TilingLayoutNode = replaceNodeById(working, hostLeafId, group);
  if (placed === working) {
    return layout;
  }
  return normalizeStaticAxisFill(placed);
}

/**
 * Explode a group back into a dwindle split chain of its members (the inverse of
 * `groupLeaves`). A 1-member group collapses to the bare leaf. Returns the
 * layout unchanged when `groupId` is absent.
 */
export function ungroupNode(layout: TilingLayoutNode, groupId: string): TilingLayoutNode {
  const group: TilingGroupNode | null = findGroupById(layout, groupId);
  if (group == null) {
    return layout;
  }
  const replacement: TilingLayoutNode = membersToSplitChain(group.members, `ungroup-${groupId}`);
  return normalizeStaticAxisFill(replaceNodeById(layout, groupId, replacement));
}

/** Insert `moved` into `existing` at clamped `insertIndex` (or end when omitted/non-finite). @internal */
export function spliceMembersAt(
  existing: ReadonlyArray<TilingLeafNode>,
  moved: ReadonlyArray<TilingLeafNode>,
  insertIndex?: number,
): TilingLeafNode[] {
  const members: TilingLeafNode[] = existing.slice();
  const at: number =
    insertIndex == null || !Number.isFinite(insertIndex)
      ? members.length
      : Math.max(0, Math.min(Math.trunc(insertIndex), members.length));
  members.splice(at, 0, ...moved);
  return members;
}

/**
 * Extract `sourceLeafId` from wherever it sits and insert it as a member of
 * `groupId` (the drag-into-group commit). `insertIndex` is the member slot
 * (0 = before the current first member); omitted or out of range appends.
 * The newly added member becomes active (focus follows the merge). Returns
 * the layout unchanged when the group is absent or the source leaf is
 * already a member of that group.
 */
export function addLeafToGroup(
  layout: TilingLayoutNode,
  groupId: string,
  sourceLeafId: string,
  insertIndex?: number,
): TilingLayoutNode {
  const group: TilingGroupNode | null = findGroupById(layout, groupId);
  if (group == null) {
    return layout;
  }
  if (group.members.some((member: TilingLeafNode): boolean => member.id === sourceLeafId)) {
    return layout;
  }
  const extraction: ExtractedLeafResult = extractLeafNode(layout, sourceLeafId);
  if (extraction.extractedLeaf == null || extraction.nextNode == null) {
    return layout;
  }
  const member: TilingLeafNode = asGroupMember(extraction.extractedLeaf);
  const members: TilingLeafNode[] = spliceMembersAt(group.members, [member], insertIndex);
  const nextGroup: TilingGroupNode = {
    ...group,
    members,
    activeMemberId: member.id,
  };
  return normalizeStaticAxisFill(replaceNodeById(extraction.nextNode, groupId, nextGroup));
}

/**
 * Remove `memberId` from `groupId` and re-seat it as a sibling leaf beside the
 * group's slot. The group collapses to a bare leaf when only one member would
 * remain (a group of one is degenerate). Returns the layout unchanged when the
 * group or member is absent.
 */
export function removeMemberFromGroup(
  layout: TilingLayoutNode,
  groupId: string,
  memberId: string,
): TilingLayoutNode {
  const group: TilingGroupNode | null = findGroupById(layout, groupId);
  if (group == null) {
    return layout;
  }
  const removed: TilingLeafNode | undefined = group.members.find(
    (member: TilingLeafNode): boolean => member.id === memberId,
  );
  if (removed == null) {
    return layout;
  }
  const remaining: ReadonlyArray<TilingLeafNode> = group.members.filter(
    (member: TilingLeafNode): boolean => member.id !== memberId,
  );
  // A group of one: the member was all of it, so it takes the group's slot alone.
  if (remaining.length === 0) {
    return normalizeStaticAxisFill(replaceNodeById(layout, groupId, removed));
  }
  // The group's surviving slot: a bare leaf when one member is left, else the
  // group minus the removed member (active follows if it was the removed one).
  const survivingSlot: TilingLayoutNode =
    remaining.length === 1
      ? remaining[0]
      : {
          ...group,
          members: remaining,
          activeMemberId:
            group.activeMemberId === memberId ? remaining[0].id : group.activeMemberId,
        };
  const replacement: TilingLayoutNode = {
    kind: "split",
    id: `ungroup-member-${memberId}`,
    axis: "horizontal",
    ratio: 0.5,
    first: survivingSlot,
    second: removed,
  };
  return normalizeStaticAxisFill(replaceNodeById(layout, groupId, replacement));
}

/** Activate a specific member tab of a group. Same ref when already active or absent. */
export function setActiveGroupMember(
  layout: TilingLayoutNode,
  groupId: string,
  memberId: string,
): TilingLayoutNode {
  return rewriteGroupById(layout, groupId, (group: TilingGroupNode): TilingLayoutNode => {
    if (group.activeMemberId === memberId) {
      return group;
    }
    if (!group.members.some((member: TilingLeafNode): boolean => member.id === memberId)) {
      return group;
    }
    return { ...group, activeMemberId: memberId };
  });
}

/** Advance the active member tab one step around the member ring (wraparound). */
export function cycleActiveGroupMember(
  layout: TilingLayoutNode,
  groupId: string,
  direction: TilingPaneCycleDirection,
): TilingLayoutNode {
  return rewriteGroupById(layout, groupId, (group: TilingGroupNode): TilingLayoutNode => {
    if (group.members.length < 2) {
      return group;
    }
    const index: number = group.members.findIndex(
      (member: TilingLeafNode): boolean => member.id === group.activeMemberId,
    );
    const step: number = direction === "next" ? 1 : -1;
    const nextIndex: number =
      (index + step + group.members.length) % group.members.length;
    return { ...group, activeMemberId: group.members[nextIndex].id };
  });
}

/**
 * The layout as drawn: if `maximizedLeafId` is a group member, that group shows it (reports it as `activeMemberId`;
 * maximizing a hidden member shows it). The live layout is not written. `readLeafNodeIds` of the result are the panes
 * on screen: the only ones focus can rest on.
 * @internal
 */
export function layoutWithMaximizedGroupMember(
  layout: TilingLayoutNode,
  maximizedLeafId: string | null,
): TilingLayoutNode {
  if (maximizedLeafId == null) {
    return layout;
  }
  const group: TilingGroupNode | null = findGroupContainingLeaf(layout, maximizedLeafId);
  if (group == null || group.activeMemberId === maximizedLeafId) {
    return layout;
  }
  return setActiveGroupMember(layout, group.id, maximizedLeafId);
}
