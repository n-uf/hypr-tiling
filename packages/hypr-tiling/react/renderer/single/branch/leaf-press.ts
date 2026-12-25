import type * as React from "react";
import type { DragMachineState } from "../../../../engine/drag-machine";
import { isSecondFinger } from "../../../second-finger";
import { isInteractiveControlTarget } from "../../../../engine/interactive-controls";
import { isMultiSelectModifierActive } from "../../../../engine/multi-selection";
import { findGroupContainingLeaf } from "../../../../engine/state";
import type { TilingLeafNode } from "../../../types";
import { paneRootFromElement } from "../../../pane-root";
import { resolveDragPointerType, type TilingClientRectLike } from "../../drag-pointer";
import type { BranchInputs } from "./branch-types";

/** A focus that lands in a pane: the user's choice, unless the renderer made it or it went to a header control. */
export function focusLeaf(
  { controller, restoringFocusRef, setFocusedLeaf, clearMultiSelection }: BranchInputs,
  node: TilingLeafNode,
  event: React.SyntheticEvent<HTMLElement> | undefined,
): void {
  // The renderer putting focus back after a move is not a choice.
  if (restoringFocusRef.current) {
    return;
  }
  // Header-control guard: when a multi-selection is active and DOM
  // focus moves to a header CONTROL button (the Group button, the
  // maximize button), do NOTHING — neither clear the selection nor
  // re-focus. A button takes focus on pointer-down, so its `focusin`
  // bubbles to this article `onFocus` BEFORE the button's own `click`
  // is delivered. Clearing the selection here re-renders and UNMOUNTS
  // the Group button (its `isMultiSelected` guard flips false), so the
  // pending click never lands `onGroupMultiSelection` — the "Group
  // button seems to have no trigger" defect. The control's effect
  // lives in its own `onClick`, so swallowing this focus is inert.
  if (
    controller.getState().multiSelect.length > 0 &&
    event?.target instanceof Element &&
    event.target.closest("button") != null
  ) {
    return;
  }
  // A plain click / keyboard focus establishes a single focus, which
  // supersedes (and clears) any in-progress multi-selection. The
  // Alt/Opt+click path never reaches here — it is intercepted in the
  // header click handler (stopPropagation) and the pointer-down gate
  // (preventDefault blocks the native focus).
  clearMultiSelection();
  setFocusedLeaf(node.id);
}

/**
 * Pointer-Events pickup on the drag handle (the title-bar grip). Capture
 * is taken (on the stable root) only once the pickup threshold is
 * crossed, in the window pointermove listener — so a sub-threshold tap
 * stays a click and is never stolen from the title bar.
 */
export function pressLeafHandle(
  {
    layout, onLiveHitLogChange, interactionCapabilities, isLayoutFolded, isLeafRearrangeEligible,
    isMultiSelectGroupingEnabled, dispatchDrag, dragStateRef, lastDragClientPointRef, pressHandleRef,
    drawnClientRectOf, setFocusedLeaf, clearMultiSelection, countTitleBarPress, groupFrameClientRect,
  }: BranchInputs,
  node: TilingLeafNode,
  event: React.PointerEvent<HTMLElement>,
): void {
  // Alt/Opt+click on the header is a multi-select TOGGLE (handled in
  // the header `onClick`), not a drag pickup or focus change. Block the
  // native focus + text selection here so the click never establishes a
  // single focus (which would clear the selection). Works regardless of
  // drag eligibility, so a non-rearrangeable pane is still selectable.
  // Skipped for embedded interactive controls so their own click/focus
  // behavior is untouched.
  if (
    isMultiSelectGroupingEnabled &&
    isMultiSelectModifierActive(event)
  ) {
    if (!isInteractiveControlTarget(event.target)) {
      event.preventDefault();
    }
    return;
  }
  countTitleBarPress(node.id, event);
  // Per-leaf gate: a statically sized pane is not a drag source.
  if (!isLeafRearrangeEligible(node.id)) {
    return;
  }
  if (event.pointerType === "mouse" && event.button !== 0) {
    return;
  }
  // Touch-drag enable gate: when a consumer reserves touch for
  // tap/scroll (`touchDrag.enable: false`), a touch press never starts a
  // drag. Mouse/pen are unaffected.
  if (
    event.pointerType === "touch" &&
    !interactionCapabilities.touchDrag.enable
  ) {
    return;
  }
  // A second finger has just ended the first one's press (the window
  // listener above); it starts none of its own with two fingers down.
  if (isSecondFinger(event)) {
    return;
  }
  const currentPhase: DragMachineState["phase"] =
    dragStateRef.current.phase;
  if (currentPhase === "armed" || currentPhase === "dragging") {
    return;
  }
  // Synchronously stop the browser from STARTING a text selection on
  // this press (the `select-none` class only lands on the next render,
  // too late to cancel a selection the pointerdown itself begins), and
  // clear any pre-existing selection so it does not linger highlighted
  // through the drag. Skipped for interactive title-bar controls so
  // their native focus/click behavior is untouched. Safe before
  // capture: `setPointerCapture` runs later on threshold crossing.
  if (!isInteractiveControlTarget(event.target)) {
    event.preventDefault();
    if (typeof window !== "undefined") {
      window.getSelection()?.removeAllRanges();
    }
  }
  // A plain (no-modifier) header press starts a drag pickup and/or
  // establishes a single focus — both supersede the multi-selection.
  clearMultiSelection();
  setFocusedLeaf(node.id);
  onLiveHitLogChange?.(null);
  const sourcePaneElement: HTMLElement =
    paneRootFromElement(event.currentTarget, node.id) ??
    event.currentTarget;
  // Pick the pane up where it is DRAWN: mid-glide the article's own
  // box is its layout size at a translated origin, so ask the leaf
  // motion (viewport-relative) and only fall back to the box at rest.
  const paneRect: TilingClientRectLike =
    drawnClientRectOf(node.tileId) ??
    sourcePaneElement.getBoundingClientRect();
  // The title bar of a pane in a tab group picks up the WHOLE group
  // (held by its frame: strip and pane); a tab tears off one pane.
  const isGroupedPane: boolean =
    (findGroupContainingLeaf(layout, node.id)?.members.length ?? 0) >= 2;
  const sourcePaneRect: TilingClientRectLike = isGroupedPane
    ? groupFrameClientRect(paneRect)
    : paneRect;
  lastDragClientPointRef.current = { x: event.clientX, y: event.clientY };
  pressHandleRef.current = {
    element: event.currentTarget,
    rect: event.currentTarget.getBoundingClientRect(),
  };
  dispatchDrag({
    type: "POINTER_DOWN",
    pointerId: event.nativeEvent.pointerId,
    pointerType: resolveDragPointerType(event.pointerType),
    // While the layout folds only a held touch picks up: a travel
    // before that is the fold swipe's gesture, or a scroll.
    holdOnly: event.pointerType === "touch" && isLayoutFolded,
    sourceLeafId: node.id,
    ...(isGroupedPane ? { subject: "group" as const } : {}),
    anchorFootprint: {
      left: sourcePaneRect.left,
      top: sourcePaneRect.top,
      width: sourcePaneRect.width,
      height: sourcePaneRect.height,
    },
    pointerAnchorOffset: {
      x: event.clientX - sourcePaneRect.left,
      y: event.clientY - sourcePaneRect.top,
    },
    originClient: { x: event.clientX, y: event.clientY },
  });
}
