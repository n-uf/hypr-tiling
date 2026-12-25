/** The rail of folded spines under a held pointer: its mark, its scroll offset and its end zones. */
import { edgeScrollDepth } from "@n-uf/motion/drag";
import type { SplitFoldGeometry, TilingLaidOut } from "@n-uf/placement/tiling";
import type { DragMachinePoint } from "../../engine/drag-machine";
import type { TilingDragTree } from "../../engine/tiling-drag-tree";
import { DRAG_SPINE_ATTRIBUTE } from "./drag-spine-attribute";

export function markDragSpine(root: HTMLElement | null, pane: string | null): void {
  if (root == null) return;
  if (pane == null) root.removeAttribute(DRAG_SPINE_ATTRIBUTE);
  else if (root.getAttribute(DRAG_SPINE_ATTRIBUTE) !== pane) root.setAttribute(DRAG_SPINE_ATTRIBUTE, pane);
}

/** The rail headed by the fold of `splitId` as drawn in `root` (not one inside a hidden folded side), or null. */
export function drawnRailElementOf(root: HTMLElement | null, splitId: string): HTMLElement | null {
  if (root == null) {
    return null;
  }
  for (const element of root.querySelectorAll<HTMLElement>("[data-hpt-fold-rail]")) {
    if (element.getAttribute("data-hpt-fold-rail") === splitId && element.closest('[data-hpt-fold-side="folded"]') == null) {
      return element;
    }
  }
  return null;
}

/**
 * How far a rail's content is scrolled along its edge, px from the rail box's top or left (placement's `RailOffset`):
 * a sideways fold's rail runs top to bottom (`scrollTop`); a rail across runs left to right. hypr draws a scrolling
 * rail across with `direction: ltr`; where its direction is right-to-left after all (a host's style), its `scrollLeft`
 * counts from the right (0 there, negative to the left), so it is converted.
 * @internal
 */
export function railScrollOffsetOf(element: HTMLElement, axis: SplitFoldGeometry<string>["axis"]): number {
  if (axis === "x") {
    return element.scrollTop;
  }
  const rtl: boolean = typeof getComputedStyle === "function" && getComputedStyle(element).direction === "rtl";
  return rtl ? element.scrollWidth - element.clientWidth + element.scrollLeft : element.scrollLeft;
}

/** Writes `offset` (px from the rail box's top or left, as {@link railScrollOffsetOf} reads it) to a drawn rail. */
export function writeRailScrollOffset(element: HTMLElement, axis: SplitFoldGeometry<string>["axis"], offset: number): void {
  if (axis === "x") {
    element.scrollTop = offset;
    return;
  }
  const rtl: boolean = typeof getComputedStyle === "function" && getComputedStyle(element).direction === "rtl";
  element.scrollLeft = rtl ? offset - (element.scrollWidth - element.clientWidth) : offset;
}

/**
 * A rail of the frame drawn whose content runs past its box, with the held pointer in it: its element, how deep the
 * pointer is in an end zone (motion's `edgeScrollDepth`, signed), its offset and range, and whether that end still has
 * room to move. Null off every such rail (under `spineSegments: "shrink"` no rail runs past its box).
 * @internal
 */
export interface SpineEdgeZone {
  readonly element: HTMLElement;
  readonly fold: SplitFoldGeometry<string>;
  /** The axis the rail's content moves along, as motion reads it. */
  readonly along: "x" | "y";
  readonly depth: number;
  readonly offset: number;
  readonly max: number;
  readonly room: boolean;
}

export function spineEdgeZoneAt(root: HTMLElement | null, frame: TilingLaidOut<TilingDragTree, string>, point: DragMachinePoint): SpineEdgeZone | null {
  for (let i = 0; i < frame.folds.length; i++) {
    const fold: SplitFoldGeometry<string> = frame.folds[i]!;
    if (fold.railOf !== i || fold.id == null) continue;
    const r = fold.rail;
    if (point.x < r.x || point.x > r.x + r.width || point.y < r.y || point.y > r.y + r.height) continue;
    // A sideways fold's rail runs top to bottom; a rail across runs left to right.
    const along: "x" | "y" = fold.axis === "x" ? "y" : "x";
    const max: number = fold.railContentLength - (along === "y" ? r.height : r.width);
    const element: HTMLElement | null = max > 0 ? drawnRailElementOf(root, fold.id) : null;
    if (element == null) return null;
    const offset: number = railScrollOffsetOf(element, fold.axis);
    const depth: number = edgeScrollDepth(r, along, point);
    const room: boolean = depth < 0 ? offset > 0 : depth > 0 ? offset < max : false;
    return { element, fold, along, depth, offset, max, room };
  }
  return null;
}
