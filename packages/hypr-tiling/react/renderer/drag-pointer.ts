/** Small reads of a drag's pointer, its handle and its target. */
import type { DragPointerType } from "../../engine/drag-machine";
import type { TilingDropIntentState as TilingDropState } from "../../engine/drop-intent-resolver";
import type { TilingRect } from "../../engine/leaf-geometry";
import type { TilingExternalDragHover } from "../types";

/** Same external target (kind / targetId / workspaceId) — the point may differ. */
export function isSameExternalDragTarget(
  a: TilingExternalDragHover | null,
  b: TilingExternalDragHover | null,
): boolean {
  if (a == null || b == null) {
    return a === b;
  }
  if (a.targetId !== b.targetId || (a.kind ?? "external") !== (b.kind ?? "external")) {
    return false;
  }
  return a.kind === "workspace-tab" && b.kind === "workspace-tab"
    ? a.workspaceId === b.workspaceId
    : true;
}

export function resolveDragPointerType(pointerType: string): DragPointerType {
  if (pointerType === "touch") {
    return "touch";
  }
  if (pointerType === "pen") {
    return "pen";
  }
  return "mouse";
}

/** A client-coordinate box (the subset of `DOMRect` a pickup reads). */
export interface TilingClientRectLike {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The drag handle a continued drag (a spring-load rearm) goes by: the handle
 * the drag was picked up by, measured again where it is now, when it is still
 * on the page inside the pane's new seat (stable pane identity moves the same
 * element there); else `null` (the pane was mounted afresh: no title bar to go
 * by).
 */
export function resolveRearmHandle(
  previous: { readonly element: HTMLElement } | null,
  seat: HTMLElement,
): { readonly element: HTMLElement; readonly rect: TilingClientRectLike } | null {
  const element: HTMLElement | null = previous?.element ?? null;
  // A group's strip sits beside its pane, inside the group's section.
  const holder: Element = seat.closest("[data-group-id]") ?? seat;
  if (element == null || !element.isConnected || !(holder.contains(element) || element.contains(seat))) {
    return null;
  }
  const rect: DOMRect = element.getBoundingClientRect();
  return { element, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } };
}
/**
 * Snap preview's seat look: the dragged pane settles into its landing once the
 * pointer is this far inside it (CSS px, at most a quarter of the landing's
 * smaller side), and stays settled while the pointer is in it and the held
 * place is the same. A look only: the room is made, and a release commits,
 * from the first frame the place is held.
 */
export const DRAG_SNAP_INSET_PX: number = 24;

/** What decides the tree a drop target commits: equal keys are the same drop. */
export function dropTargetKey(target: TilingDropState | null): string {
  return target == null
    ? ""
    : `${target.leafId}|${target.action}|${target.finalEdge ?? ""}|${target.selectedSplitZone ?? ""}|${target.memberInsertIndex ?? ""}`;
}

/** Whether point (`x`, `y`) lies in `rect` shrunk by `inset` on every side (edges included). */
export function isInsideRect(rect: TilingRect, x: number, y: number, inset: number): boolean {
  return (
    x >= rect.x + inset &&
    x <= rect.x + rect.width - inset &&
    y >= rect.y + inset &&
    y <= rect.y + rect.height - inset
  );
}

export function isPointerLikeEvent(
  event: MouseEvent | PointerEvent,
): event is PointerEvent {
  return "pointerId" in event;
}
