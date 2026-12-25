import type {
  TilingLayoutMode,
  TilingLayoutNode,
  TilingMasterOrientation,
  TilingSplitNode,
} from "../types";
import { rewriteSplitById } from "./internal-tree";
import { readLeafNodeIds } from "./queries";

/** Ring order for `cycleSplitMasterOrientation` (left → top → right → bottom → …). */
const MASTER_ORIENTATION_RING: ReadonlyArray<TilingMasterOrientation> = [
  "left",
  "top",
  "right",
  "bottom",
];

/** Resolved (defaulted) master count for a split, clamped to its slot count. */
function resolvedMasterCount(split: TilingSplitNode): number {
  const slotCount: number = Math.max(readLeafNodeIds(split).length, 1);
  return Math.min(Math.max(Math.round(split.masterCount ?? 1), 1), slotCount);
}

/**
 * Set a split's layout mode (dwindle ⇄ master). The geometry resolver keys off
 * `layoutMode === "master"`; dwindle is the default for an undefined field, but
 * this stores the literal mode so the value round-trips through persistence.
 */
export function setSplitLayoutMode(
  layout: TilingLayoutNode,
  splitId: string,
  mode: TilingLayoutMode,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode =>
    (split.layoutMode ?? "dwindle") === mode ? split : { ...split, layoutMode: mode },
  );
}

/** Toggle a split between dwindle and master (the Hyprland layout-toggle analog). */
export function cycleSplitLayoutMode(
  layout: TilingLayoutNode,
  splitId: string,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode => ({
    ...split,
    layoutMode: (split.layoutMode ?? "dwindle") === "master" ? "dwindle" : "master",
  }));
}

/** Set a split's master-area count, clamped to `[1, slotCount]`. */
export function setSplitMasterCount(
  layout: TilingLayoutNode,
  splitId: string,
  count: number,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode => {
    const slotCount: number = Math.max(readLeafNodeIds(split).length, 1);
    const next: number = Math.min(Math.max(Math.round(count), 1), slotCount);
    return next === resolvedMasterCount(split) ? split : { ...split, masterCount: next };
  });
}

/** Add/remove master tiles by `delta`, clamped to `[1, slotCount]`. */
export function adjustSplitMasterCount(
  layout: TilingLayoutNode,
  splitId: string,
  delta: number,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode => {
    const slotCount: number = Math.max(readLeafNodeIds(split).length, 1);
    const current: number = resolvedMasterCount(split);
    const next: number = Math.min(Math.max(current + Math.round(delta), 1), slotCount);
    return next === current ? split : { ...split, masterCount: next };
  });
}

/** Set a split's master-area orientation. */
export function setSplitMasterOrientation(
  layout: TilingLayoutNode,
  splitId: string,
  orientation: TilingMasterOrientation,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode =>
    (split.masterOrientation ?? "left") === orientation
      ? split
      : { ...split, masterOrientation: orientation },
  );
}

/** Cycle a split's master orientation left → top → right → bottom → left. */
export function cycleSplitMasterOrientation(
  layout: TilingLayoutNode,
  splitId: string,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode => {
    const current: TilingMasterOrientation = split.masterOrientation ?? "left";
    const index: number = MASTER_ORIENTATION_RING.indexOf(current);
    const next: TilingMasterOrientation =
      MASTER_ORIENTATION_RING[(index + 1) % MASTER_ORIENTATION_RING.length];
    return { ...split, masterOrientation: next };
  });
}
