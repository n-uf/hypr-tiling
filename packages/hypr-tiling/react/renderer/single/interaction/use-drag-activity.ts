import * as React from "react";
import {
  activeDragSourceLeafId,
  activeResolvedTarget,
  type DragSubject,
  presentationDragSourceLeafId,
  presentationResolvedTarget,
} from "../../../../engine/drag-machine";
import type { TilingDropIntentState as TilingDropState } from "../../../../engine/drop-intent-resolver";
import { findGroupContainingLeaf } from "../../../../engine/state";
import type { TilingGroupNode } from "../../../types";
import { useLatestRef } from "../../../use-latest-ref";
import type { RendererBase } from "../base/use-renderer-base";
import type { DragGesture } from "./use-drag-gesture";
import type { InteractionMachine } from "./use-interaction-controller";

/** What the drag moves and where to, with the drag signals the host gets. */
export interface DragActivity {
  readonly dragSourceLeafId: string | null;
  readonly dragSubjectGroup: TilingGroupNode | null;
  readonly dragSubject: DragSubject;
  readonly dropState: TilingDropState | null;
  readonly presentationSourceLeafId: string | null;
  readonly presentationDropState: TilingDropState | null;
  readonly isDragGestureActive: boolean;
  readonly isDragActive: boolean;
}

export function useDragActivity(stage: RendererBase & {
  readonly machine: InteractionMachine;
  readonly gesture: DragGesture;
}): DragActivity {
  const {
    props: { layout, onDragActiveChange, onDragGestureActiveChange },
    machine: { dragState },
    gesture: { pendingSpringLoadRearm },
  } = stage;
  // Selectors off the single FSM state — the renderer reads these exactly where
  // it used to read the old useState slots.
  const dragSourceLeafId: string | null = activeDragSourceLeafId(dragState);
  // What the drag moves: the whole tab group the source is the active member
  // of (grabbed by its title bar or the empty part of its strip), or the one
  // pane (a tab torn off, an ungrouped pane). A group subject whose source is
  // no longer in a group is the one pane.
  const dragSubjectGroup: TilingGroupNode | null =
    dragState.phase !== "idle" && dragState.subject === "group"
      ? findGroupContainingLeaf(layout, dragState.sourceLeafId)
      : null;
  const dragSubject: DragSubject = dragSubjectGroup != null ? "group" : "pane";
  const dropState: TilingDropState | null = activeResolvedTarget(dragState);
  const presentationSourceLeafId: string | null =
    presentationDragSourceLeafId(dragState);
  const presentationDropState: TilingDropState | null =
    presentationResolvedTarget(dragState);
  // A drag gesture is materially in flight whenever the FSM is NOT idle
  // (`armed` / `dragging` / `settling`). Drives the `select-none` gate on the
  // tiling root so the browser cannot run its native pointer-drag text
  // selection across pane bodies mid-gesture; restored to default (selectable)
  // the instant the FSM returns to `idle`, so normal text selection in panes
  // still works at rest.
  const isDragGestureActive: boolean = dragState.phase !== "idle";
  // Set-mode wrapper mirror: a workspace swipe must never arm under a drag
  // (armed / dragging / settling) and yields when one picks up mid-gesture. A
  // press only a hold picks up is no drag yet: a swipe that starts on it is a swipe.
  const isWorkspaceSwipeBlocked: boolean =
    isDragGestureActive && !(dragState.phase === "armed" && dragState.holdOnly === true);
  React.useEffect((): void => {
    onDragGestureActiveChange?.(isWorkspaceSwipeBlocked);
  }, [onDragGestureActiveChange, isWorkspaceSwipeBlocked]);
  // The public drag signal (`onDragActiveChange`, the `isDragActive` render
  // arg): a pane or group drag from its pickup until its release or cancel was
  // carried out. The settle effect calls the drop's callbacks before the
  // machine is idle again, so `false` comes after them. A pane carried into
  // another workspace is one drag: the queued rearm keeps it active from the
  // claim to the continued drag. An armed press is no drag.
  const isDragActive: boolean =
    dragState.phase === "dragging" || dragState.phase === "settling" || pendingSpringLoadRearm != null;
  const onDragActiveChangeRef = useLatestRef(onDragActiveChange);
  // What the callback last reported: it starts from `false` and is not called at mount.
  const reportedDragActiveRef = React.useRef<boolean>(false);
  React.useLayoutEffect((): void => {
    if (reportedDragActiveRef.current !== isDragActive) {
      reportedDragActiveRef.current = isDragActive;
      onDragActiveChangeRef.current?.(isDragActive);
    }
  }, [isDragActive, onDragActiveChangeRef]);
  // An unmount mid-drag ends it for the host: a flag it keeps never stays stuck.
  React.useEffect(
    (): (() => void) => (): void => {
      if (reportedDragActiveRef.current) {
        reportedDragActiveRef.current = false;
        onDragActiveChangeRef.current?.(false);
      }
    },
    [onDragActiveChangeRef],
  );
  return {
    dragSourceLeafId, dragSubjectGroup, dragSubject, dropState, presentationSourceLeafId, presentationDropState,
    isDragGestureActive, isDragActive,
  };
}
