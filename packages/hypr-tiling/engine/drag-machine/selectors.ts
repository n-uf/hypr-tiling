import { findGroupContainingLeaf, findLeafById, removeGroupNode, removeLeafTile } from "../state";
import type {
  TilingExternalDropSubject,
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
} from "../types";
import type { DragMachineState, DragResolvedTarget, DragSubject } from "./types";

/**
 * The group a drag of `subject` on `sourceLeafId` moves as a whole, or `null`
 * when it moves the one pane.
 */
export function dragSubjectGroupId(
  layout: TilingLayoutNode,
  sourceLeafId: string,
  subject: DragSubject | undefined,
): string | null {
  return subject === "group" ? (findGroupContainingLeaf(layout, sourceLeafId)?.id ?? null) : null;
}

/**
 * The tree with the dragged subject taken out and the gap closed: the pane
 * (`removeLeafTile`) or its whole group (`removeGroupNode`).
 */
export function detachDragSubject(
  layout: TilingLayoutNode,
  sourceLeafId: string,
  subject?: DragSubject,
): TilingLayoutNode {
  const groupId: string | null = dragSubjectGroupId(layout, sourceLeafId, subject);
  return groupId == null ? removeLeafTile(layout, sourceLeafId) : removeGroupNode(layout, groupId);
}

/**
 * What a claim of the drag (a host `onExternalDrop`, a workspace-tab drop)
 * hands over: the whole group of a group drag, its members in tab order, or
 * the one pane.
 */
export function resolveExternalDropSubject(
  layout: TilingLayoutNode,
  sourceLeafId: string,
  subject: DragSubject | undefined,
): TilingExternalDropSubject {
  const group: TilingGroupNode | null =
    subject === "group" ? findGroupContainingLeaf(layout, sourceLeafId) : null;
  if (group != null) {
    return {
      kind: "group",
      groupId: group.id,
      members: group.members,
      activeLeafId: sourceLeafId,
    };
  }
  const leaf: TilingLeafNode | null = findLeafById(layout, sourceLeafId);
  return {
    kind: "pane",
    groupId: null,
    members: leaf == null ? [] : [leaf],
    activeLeafId: sourceLeafId,
  };
}

/**
 * The animation-frame scheduler the coalescer drives. Injectable so the
 * coalescing/teardown logic is unit-testable in a DOM-less environment with a
 * fake scheduler (the renderer passes the real `requestAnimationFrame` /
 * `cancelAnimationFrame`).
 */
export interface FrameScheduler {
  request: (callback: () => void) => number;
  cancel: (handle: number) => void;
}

/**
 * Coalesces a burst of payloads (raw `pointermove` coords) into AT MOST ONE
 * delivery per animation frame, always carrying the LATEST payload. This
 * decouples the input frame from the render frame: many `pointermove` events in
 * a single frame collapse to one target-resolution + candidate-tree recompute,
 * so mid-frame DOM mutation cannot race the event stream and reflow thrash is
 * bounded to one pass per frame.
 *
 * `schedule` records the latest payload and arms a single frame; `cancel` (the
 * teardown path) drops any pending frame AND the buffered payload, so a frame
 * can never fire after the drag has settled.
 */
export interface FrameCoalescer<TPayload> {
  schedule: (payload: TPayload) => void;
  cancel: () => void;
}

export function createFrameCoalescer<TPayload>(
  onFrame: (payload: TPayload) => void,
  scheduler: FrameScheduler,
): FrameCoalescer<TPayload> {
  let frameHandle: number | null = null;
  let pendingPayload: TPayload | null = null;
  let hasPending: boolean = false;

  const flush = (): void => {
    frameHandle = null;
    if (!hasPending) {
      return;
    }
    const payload: TPayload = pendingPayload as TPayload;
    hasPending = false;
    pendingPayload = null;
    onFrame(payload);
  };

  return {
    schedule: (payload: TPayload): void => {
      pendingPayload = payload;
      hasPending = true;
      if (frameHandle == null) {
        frameHandle = scheduler.request(flush);
      }
    },
    cancel: (): void => {
      if (frameHandle != null) {
        scheduler.cancel(frameHandle);
        frameHandle = null;
      }
      hasPending = false;
      pendingPayload = null;
    },
  };
}

/** The picked-up source leaf while a drag is materially in flight (dragging only). */
export function activeDragSourceLeafId(state: DragMachineState): string | null {
  return state.phase === "dragging" ? state.sourceLeafId : null;
}

/**
 * Whether the drag owns the frame: while a pane is held, and while a commit or a claim settles. Then no pane is drawn
 * maximized, so the frame draws the tree the drag targets with every pane of it shown. A cancel's settle does not own
 * it: a cancel may give back what the lift took (`liftGiveBack`: only where the drag leaves no pane it placed).
 *
 * The model: a lift belongs to the drag, a maximize to its workspace. While a pane is held over a workspace, that
 * workspace's whole tree is drawn. A drag changes a maximize only where it leaves a pane.
 */
export function dragOwnsFrame(state: DragMachineState): boolean {
  return state.phase === "dragging" || (state.phase === "settling" && state.outcome !== "cancel");
}

/**
 * Whether a held drag lifted the maximized pane: its source is that pane or a tab of its group (the panes a press
 * reaches while it is maximized). A pane carried into a maximized workspace by a spring-loaded tab is lifted by the
 * workspace step that carries it (`workspaceSwitchArrival` with `carried`), not here.
 */
export function dragLiftsMaximized(layout: TilingLayoutNode, state: DragMachineState, maximizedLeafId: string | null): boolean {
  if (state.phase !== "dragging" || maximizedLeafId == null) {
    return false;
  }
  if (state.sourceLeafId === maximizedLeafId) {
    return true;
  }
  const group: TilingGroupNode | null = findGroupContainingLeaf(layout, state.sourceLeafId);
  return group != null && group.members.some((member: TilingLeafNode): boolean => member.id === maximizedLeafId);
}

/** The resolved hover target while dragging (the renderer's `dropState`). */
export function activeResolvedTarget(state: DragMachineState): DragResolvedTarget | null {
  return state.phase === "dragging" ? state.resolvedTarget : null;
}

/**
 * Pickup-origin leaf for presentation gating. Extends through `settling` commit so
 * the drop's presentation does not flash off before the committed layout lands.
 */
export function presentationDragSourceLeafId(
  state: DragMachineState,
): string | null {
  if (state.phase === "dragging") {
    return state.sourceLeafId;
  }
  if (state.phase === "settling" && state.outcome === "commit") {
    return state.sourceLeafId;
  }
  return null;
}

/**
 * Resolved target for presentation gating. Mirrors `activeResolvedTarget` but
 * holds through `settling` commit, until the committed layout lands.
 */
export function presentationResolvedTarget(
  state: DragMachineState,
): DragResolvedTarget | null {
  if (state.phase === "dragging") {
    return state.resolvedTarget;
  }
  if (state.phase === "settling" && state.outcome === "commit") {
    return state.resolvedTarget;
  }
  return null;
}
