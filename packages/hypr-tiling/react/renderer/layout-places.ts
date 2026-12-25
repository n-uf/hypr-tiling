/** Reads of the layout tree: kept-order places, the way to a maximized pane, mounted panes and group members. */
import { collectMasterSlots } from "../../engine/leaf-geometry";
import { STABLE_PANE_ATTRIBUTE } from "../pane-scroll-keeper";
import type { TilingGroupNode, TilingLayoutNode, TilingLeafNode, TilingRenderTileGroupContext } from "../types";
import type { KeptOrderKeys } from "../use-kept-order-keys";
import { EMPTY_IDS } from "./pane-visibility";

/**
 * The place of each kept-order list in the tree (the kept-order record's
 * places), by the id of the node that draws it.
 * - A master-stack's slots: the split's way down from the root, a side at a
 *   time ("r", then ".0" for a first side and ".1" for a second). Every split
 *   arm draws its sides in the same two child positions, so a place is the
 *   element React reuses there, whatever the split's id.
 * - A group's member places: its tree place and "/members" (the list sits in
 *   the group's content box, not where a master-stack's slots sit). In a
 *   master-stack, slots are flattened: a group slot's place goes by its slot
 *   id, as its slot element does (keyed by the master's record), so a group
 *   there whose id changes gets a new slot element anyway.
 * The lifted copy of a dragged group draws its own list, at `LIFTED_MEMBERS_PLACE`.
 */
export function keptOrderPlacesOf(layout: TilingLayoutNode): ReadonlyMap<string, string> {
  const places: Map<string, string> = new Map<string, string>();
  const walk = (at: TilingLayoutNode, place: string): void => {
    if (at.kind === "group") {
      places.set(at.id, `${place}/members`);
      return;
    }
    if (at.kind !== "split") return;
    if (at.layoutMode === "master") {
      places.set(at.id, place);
      for (const slot of collectMasterSlots(at)) {
        if (slot.kind === "group") places.set(slot.id, `${place}>${slot.id}/members`);
      }
      return;
    }
    walk(at.first, `${place}.0`);
    walk(at.second, `${place}.1`);
  };
  walk(layout, "r");
  return places;
}

/** The kept-order place of the lifted copy's member places (`keptOrderPlacesOf`). */
export const LIFTED_MEMBERS_PLACE: string = "lift/members";

/** The kept-order place of the stable pane pool's panes (outside the tree). */
export const STABLE_PANE_POOL_PLACE: string = "pool";

/** A group's members in the order its member places were first drawn at `place` (the kept-order record). */
export function membersInFirstDrawnOrder(
  group: TilingGroupNode,
  place: string,
  record: KeptOrderKeys,
): ReadonlyArray<TilingLeafNode> {
  const byId: Map<string, TilingLeafNode> = new Map<string, TilingLeafNode>(
    group.members.map((member: TilingLeafNode): [string, TilingLeafNode] => [member.id, member]),
  );
  return record
    .firstDrawnOrder(place, [...byId.keys()])
    .map((id: string): TilingLeafNode => byId.get(id) as TilingLeafNode);
}

/**
 * The ids of the nodes on the way from `node` down to the leaf `leafId`, both
 * included (a group member's group too), or none when `leafId` is not there.
 * Each of them draws the maximized pane over its whole box, in place.
 */
export function maximizePathOf(node: TilingLayoutNode, leafId: string): ReadonlySet<string> {
  const path: string[] = [];
  const walk = (at: TilingLayoutNode): boolean => {
    path.push(at.id);
    let found: boolean;
    if (at.kind === "leaf") {
      found = at.id === leafId;
    } else if (at.kind === "group") {
      found = at.members.some((member: TilingLeafNode): boolean => member.id === leafId);
      if (found) path.push(leafId);
    } else {
      found = walk(at.first) || walk(at.second);
    }
    if (!found) path.pop();
    return found;
  };
  return walk(node) ? new Set<string>(path) : EMPTY_IDS;
}

/** How many mounted panes `node` holds (every group member counts), leaving out the leaf `emptyLeafId`. */
function mountedPanesIn(
  node: TilingLayoutNode,
  mounted: ReadonlySet<string>,
  emptyLeafId: string | null,
): number {
  if (node.kind === "leaf") {
    return node.id !== emptyLeafId && mounted.has(node.tileId) ? 1 : 0;
  }
  if (node.kind === "group") {
    return node.members.filter(
      (member: TilingLeafNode): boolean => member.id !== emptyLeafId && mounted.has(member.tileId),
    ).length;
  }
  return mountedPanesIn(node.first, mounted, emptyLeafId) + mountedPanesIn(node.second, mounted, emptyLeafId);
}

/** Each slot's weight: the mounted panes it holds, without the leaf `emptyLeafId`. */
export function weightOfMasterSlot(
  slots: ReadonlyArray<TilingLayoutNode>,
  mounted: ReadonlySet<string>,
  emptyLeafId: string | null,
): (slotId: string) => number {
  const weightBySlot: Map<string, number> = new Map<string, number>(
    slots.map((slot: TilingLayoutNode): [string, number] => [slot.id, mountedPanesIn(slot, mounted, emptyLeafId)]),
  );
  return (slotId: string): number => weightBySlot.get(slotId) ?? 0;
}

/**
 * This renderer's pane wrapper that holds `element`: the outermost `[data-hpt-pane]` under `root` (a renderer nested
 * inside a pane has its own, deeper ones), or `null`.
 */
export function outermostPaneWithin(root: Element, element: Element): Element | null {
  let own: Element | null = null;
  for (
    let at: Element | null = element.closest(`[${STABLE_PANE_ATTRIBUTE}]`);
    at != null && root.contains(at);
    at = at.parentElement?.closest(`[${STABLE_PANE_ATTRIBUTE}]`) ?? null
  ) {
    own = at;
  }
  return own;
}

/** Every leaf of a tree, group members included, in tree order. */
export function leavesOfNode(node: TilingLayoutNode): TilingLeafNode[] {
  if (node.kind === "leaf") return [node];
  if (node.kind === "group") return [...node.members];
  return [...leavesOfNode(node.first), ...leavesOfNode(node.second)];
}

/**
 * The group context a pane reads: a drawn pane only as its group's active
 * member (a tab torn off and held is a loose pane), a hidden one as any member.
 */
export function groupContextForLeaf(
  contexts: ReadonlyMap<string, TilingRenderTileGroupContext>,
  leafId: string,
  isHidden: boolean,
): TilingRenderTileGroupContext | null {
  const context: TilingRenderTileGroupContext | undefined = contexts.get(leafId);
  if (context == null) return null;
  if (isHidden) return context;
  return context.members.some((member): boolean => member.leafId === leafId && member.isActive) ? context : null;
}
