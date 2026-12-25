/** The drag's parts (tab strips, title bars, host drop elements), measured once at the lift. */
import type { DragMachinePoint } from "../../engine/drag-machine";
import type { TilingRect } from "../../engine/leaf-geometry";
import type { MeasurementPort } from "../../engine/measurement-port";
import { collectGroups, findGroupContainingLeaf, findLeafById } from "../../engine/state";
import type { TilingDragPartGeometry } from "../../engine/tiling-drag-tree";
import { isTitleBarStrip } from "../../engine/title-bar-strip";
import type { TilingGroupNode, TilingLeafNode, TilingPaneFootprint } from "../types";
import { clientToViewportPoint, type ViewportClientFrame } from "../viewport-frame";
import type { DragHitInputs } from "./drag-hit-types";

/** A client rect in viewport layout px, through the viewport's frame. */
function viewportRectOf(frame: ViewportClientFrame, r: { left: number; top: number; right: number; bottom: number }): TilingRect {
  const a: DragMachinePoint = clientToViewportPoint(frame, { x: r.left, y: r.top });
  const b: DragMachinePoint = clientToViewportPoint(frame, { x: r.right, y: r.bottom });
  return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
}

/**
 * The drag's parts, measured ONCE at the lift from the DOM as it stands then: each group's tab strip (its band from
 * the slot's top, where its first tab starts, the gap between tabs, and each tab's width by tile) and each pane's
 * host drop elements (`groupDropTargetRef`, as insets from its slot's edges). The hit lays them on whatever rect its
 * layout draws the pane at; nothing is measured again during the drag. Each group's tab widths are its own, so a tab
 * with no measure (one dropped in) takes the mean of that group's tabs.
 * @internal
 */
export function measureDragPartGeometry(
  port: Pick<MeasurementPort, "measureGroupTabStripRect" | "measureGroupTabMemberRects" | "measureGroupDropTargetRects">,
  inputs: DragHitInputs,
  frame: ViewportClientFrame,
): TilingDragPartGeometry {
  let strip: TilingDragPartGeometry["strip"];
  const strips: Map<string, NonNullable<TilingDragPartGeometry["strip"]>> = new Map();
  for (const group of collectGroups(inputs.layout)) {
    const slot: TilingPaneFootprint | undefined = inputs.footprints.get(group.activeMemberId);
    const stripRect: DOMRect | null = port.measureGroupTabStripRect(group.id);
    if (slot == null || stripRect == null) {
      continue;
    }
    const widths: Map<string, number> = new Map<string, number>();
    const band: TilingRect = viewportRectOf(frame, stripRect);
    const tabs: TilingRect[] = port
      .measureGroupTabMemberRects(group.id)
      .map((t): TilingRect & { index: number } => ({ ...viewportRectOf(frame, t), index: t.index }))
      .sort((p: TilingRect, q: TilingRect): number => p.x - q.x);
    tabs.forEach((t: TilingRect & { index?: number }): void => {
      const member: TilingLeafNode | undefined = group.members[t.index ?? -1];
      if (member != null) {
        widths.set(member.tileId, t.width);
      }
    });
    // Each group's own strip; the first one measured stands for a group that has none (made by a drop).
    const gaps: number[] = tabs.slice(1).map((t: TilingRect, i: number): number => t.x - (tabs[i]!.x + tabs[i]!.width));
    const own: NonNullable<TilingDragPartGeometry["strip"]> = {
      top: band.y - slot.top,
      height: band.height,
      left: tabs.length > 0 ? tabs[0]!.x - band.x : 0,
      gap: gaps.length > 0 ? Math.max(0, gaps.reduce((s: number, g: number): number => s + g, 0) / gaps.length) : 0,
      widths,
    };
    strips.set(group.id, own);
    strip ??= own;
  }
  const bands: Map<string, Array<{ left: number; top: number; right: number; height: number }>> = new Map();
  const tileOfLeaf = (id: string): string | null => findLeafById(inputs.layout, id)?.tileId ?? null;
  for (const leafId of inputs.footprints.keys()) {
    const slot: TilingPaneFootprint | undefined = inputs.footprints.get(leafId);
    const tile: string | null = tileOfLeaf(leafId);
    if (slot == null || tile == null) {
      continue;
    }
    for (const r of port.measureGroupDropTargetRects(leafId)) {
      const v: TilingRect = viewportRectOf(frame, r);
      const list = bands.get(tile) ?? [];
      const top: number = v.y - slot.top;
      // An element claims its own rect. Only a title bar (`isTitleBarStrip`, the one definition) widens to the head
      // row, full width from the pane's top to its bottom. Under a group's tab strip drawn across the top, the pane's
      // own top is the strip's bottom (`leafTop`), as the held look reads it.
      const paneRect: TilingRect = { x: slot.left, y: slot.top, width: slot.width, height: slot.height };
      const group: TilingGroupNode | null = findGroupContainingLeaf(inputs.layout, leafId);
      const groupStrip: NonNullable<TilingDragPartGeometry["strip"]> | undefined = group != null ? strips.get(group.id) : undefined;
      const leafTop: number =
        groupStrip != null && groupStrip.top + groupStrip.height / 2 <= slot.height / 2 ? groupStrip.top + groupStrip.height : 0;
      list.push(
        isTitleBarStrip(paneRect, v, leafTop)
          ? { left: 0, top: 0, right: 0, height: top + v.height }
          : { left: v.x - slot.left, top, right: slot.left + slot.width - (v.x + v.width), height: v.height },
      );
      bands.set(tile, list);
      // A group's drawn member's element stands for the group, so whichever member it draws later (after a torn
      // tab, the next one) keeps the title bar.
      if (group != null && group.activeMemberId === leafId) {
        bands.set(group.id, list);
      }
    }
  }
  return { ...(strip != null ? { strip } : {}), strips, bands };
}
