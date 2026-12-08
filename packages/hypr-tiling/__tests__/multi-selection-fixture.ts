/**
 * Seeded layouts for the multi-selection properties: 1-7 slots, nested splits, groups of two and three members, now
 * and then a master split; and the walks over them the properties read.
 */
import type {
  TilingLayoutNode,
  TilingLeafNode,
  TilingMultiSelectionEntry,
  TilingSplitNode,
} from "../engine/types";

export type Random = () => number;

export const pick = <T>(random: Random, items: ReadonlyArray<T>): T => items[Math.floor(random() * items.length)];

function randomTree(random: Random, slots: number, ids: { leaf: number; split: number; group: number }, groupChance: number): TilingLayoutNode {
  if (slots === 1) {
    if (random() < groupChance) {
      const size: number = random() < 0.5 ? 2 : 3;
      const members: TilingLeafNode[] = Array.from({ length: size }, (): TilingLeafNode => {
        const n: number = ids.leaf++;
        return { kind: "leaf", id: `L${n}`, tileId: `t${n}` };
      });
      return { kind: "group", id: `G${ids.group++}`, members, activeMemberId: pick(random, members).id };
    }
    const n: number = ids.leaf++;
    return { kind: "leaf", id: `L${n}`, tileId: `t${n}` };
  }
  const first: number = 1 + Math.floor(random() * (slots - 1));
  const split: TilingSplitNode = {
    kind: "split",
    id: `S${ids.split++}`,
    axis: random() < 0.5 ? "horizontal" : "vertical",
    ratio: pick(random, [0.3, 0.5, 0.6]),
    first: randomTree(random, first, ids, groupChance),
    second: randomTree(random, slots - first, ids, groupChance),
  };
  return random() < 0.15 ? { ...split, layoutMode: "master", masterCount: 1, masterOrientation: "left" } : split;
}

/** A seeded layout of 1 to `maxSlots` slots; each slot is a group with `groupChance`. */
export function randomLayout(random: Random, maxSlots: number = 7, groupChance: number = 0.35): TilingLayoutNode {
  return randomTree(random, 1 + Math.floor(random() * maxSlots), { leaf: 0, split: 0, group: 0 }, groupChance);
}

/** Every slot of a layout as an entry: a loose pane, or a whole group. */
export function slotEntries(node: TilingLayoutNode): TilingMultiSelectionEntry[] {
  if (node.kind === "leaf") return [{ kind: "pane", id: node.id }];
  if (node.kind === "group") return [{ kind: "group", id: node.id }];
  return [...slotEntries(node.first), ...slotEntries(node.second)];
}

/** Every leaf id, group members included. */
export function allLeafIds(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.id];
  if (node.kind === "group") return node.members.map((member: TilingLeafNode): string => member.id);
  return [...allLeafIds(node.first), ...allLeafIds(node.second)];
}

/** Every tile id, group members included. */
export function allTileIds(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.tileId];
  if (node.kind === "group") return node.members.map((member: TilingLeafNode): string => member.tileId);
  return [...allTileIds(node.first), ...allTileIds(node.second)];
}

/** How many leaves sit in a group. */
export function groupedLeafCount(node: TilingLayoutNode): number {
  if (node.kind === "leaf") return 0;
  if (node.kind === "group") return node.members.length;
  return groupedLeafCount(node.first) + groupedLeafCount(node.second);
}
