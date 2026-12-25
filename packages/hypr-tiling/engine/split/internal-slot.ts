import type {
  TilingFocusDirection,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMovePlacement,
  TilingSplitAxis,
} from "../types";
import { withoutFields } from "./internal-collapse";
import { TILING_GROUP_MEMBER_DROPPED_FIELDS } from "./leaf-fields";
import { normalizeStaticAxisFill } from "./sizing";

/**
 * `leaf` as a member of a tab group: without {@link TILING_GROUP_MEMBER_DROPPED_FIELDS},
 * the same object when it has none.
 * @internal
 */
export function asGroupMember(leaf: TilingLeafNode): TilingLeafNode {
  if (!TILING_GROUP_MEMBER_DROPPED_FIELDS.some((field): boolean => leaf[field] !== undefined)) {
    return leaf;
  }
  return withoutFields(leaf, TILING_GROUP_MEMBER_DROPPED_FIELDS);
}

/** The split axis a direction distributes along (horizontal for left/right). @internal */
export function directionAxis(direction: TilingFocusDirection): TilingSplitAxis {
  return direction === "left" || direction === "right" ? "horizontal" : "vertical";
}

/**
 * The placement opposite the annex direction — where evicted panes re-seed (the
 * complementary region). `right → left`, `left → right`, `down → top`,
 * `up → bottom`. (Direction uses `up`/`down`; placement uses `top`/`bottom`.)
 * @internal
 */
export function complementaryPlacement(direction: TilingFocusDirection): TilingMovePlacement {
  switch (direction) {
    case "right":
      return "left";
    case "left":
      return "right";
    case "down":
      return "top";
    case "up":
      return "bottom";
  }
}

/** The axis perpendicular to `axis` — the off-axis the annex re-seed relocates into. @internal */
export function perpendicularAxis(axis: TilingSplitAxis): TilingSplitAxis {
  return axis === "horizontal" ? "vertical" : "horizontal";
}

/** The "after" (second-slot) placement along an axis: `bottom` for vertical, `right` for horizontal. @internal */
export function afterPlacementForAxis(axis: TilingSplitAxis): TilingMovePlacement {
  return axis === "vertical" ? "bottom" : "right";
}

/** The "before" (first-slot) placement along an axis: `top` for vertical, `left` for horizontal. @internal */
export function beforePlacementForAxis(axis: TilingSplitAxis): TilingMovePlacement {
  return axis === "vertical" ? "top" : "left";
}

/** True when a slot node (leaf or group) is the slot identified by `repId` (a leaf id or a group's member id). */
function slotMatchesRepId(node: TilingLayoutNode, repId: string): boolean {
  if (node.kind === "leaf") {
    return node.id === repId;
  }
  if (node.kind === "group") {
    return node.members.some((member: TilingLeafNode): boolean => member.id === repId);
  }
  return false;
}

interface ExtractedSlotResult {
  nextNode: TilingLayoutNode | null;
  extracted: TilingLayoutNode | null;
}

/**
 * Extract a whole SLOT (a bare leaf OR an entire group) identified by `repId`,
 * collapsing its now-single-child parent split exactly as `extractLeafNode` does
 * for a leaf. Unlike `extractLeafNode` (which removes a single MEMBER from a
 * group, shrinking it), this treats a group as ATOMIC — the group rides out as
 * one unit. This is the group-aware extraction the annex eviction uses so that
 * annexing toward a group relocates the whole group instead of dissolving it.
 */
function extractSlot(node: TilingLayoutNode, repId: string): ExtractedSlotResult {
  if (node.kind === "leaf" || node.kind === "group") {
    return slotMatchesRepId(node, repId)
      ? { nextNode: null, extracted: node }
      : { nextNode: node, extracted: null };
  }

  const firstExtraction: ExtractedSlotResult = extractSlot(node.first, repId);
  if (firstExtraction.extracted != null) {
    return {
      nextNode:
        firstExtraction.nextNode == null
          ? node.second
          : { ...node, first: firstExtraction.nextNode },
      extracted: firstExtraction.extracted,
    };
  }

  const secondExtraction: ExtractedSlotResult = extractSlot(node.second, repId);
  if (secondExtraction.extracted != null) {
    return {
      nextNode:
        secondExtraction.nextNode == null
          ? node.first
          : { ...node, second: secondExtraction.nextNode },
      extracted: secondExtraction.extracted,
    };
  }

  return { nextNode: node, extracted: null };
}

/** The whole slot node (leaf or group) identified by `repId`, or `null` if absent. @internal */
export function findSlotByRepId(node: TilingLayoutNode, repId: string): TilingLayoutNode | null {
  if (node.kind === "leaf" || node.kind === "group") {
    return slotMatchesRepId(node, repId) ? node : null;
  }
  return findSlotByRepId(node.first, repId) ?? findSlotByRepId(node.second, repId);
}

/** Remove a whole slot (leaf or group) by rep id and gap-close; unchanged ref when absent / root. @internal */
export function removeSlotByRepId(layout: TilingLayoutNode, repId: string): TilingLayoutNode {
  const extraction: ExtractedSlotResult = extractSlot(layout, repId);
  if (extraction.extracted == null || extraction.nextNode == null) {
    return layout;
  }
  return normalizeStaticAxisFill(extraction.nextNode);
}
