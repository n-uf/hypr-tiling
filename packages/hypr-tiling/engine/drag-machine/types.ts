import type { TilingDropIntentState } from "../drop-intent-resolver";
import type { TilingPaneFootprint } from "../types";

/**
 * Pickup threshold in CSS px — the pointer must travel this far from the
 * pickup origin before a press becomes a drag. As the drag hit's 6 px edge
 * measure and the Hyprland `binds:drag_threshold` analog, so a
 * tap/click on the title bar is never stolen by the drag layer.
 */
export const DRAG_PICKUP_THRESHOLD_PX: number = 6;

/**
 * Default touch long-press delay (ms) a held finger must remain down before the
 * press becomes a drag pickup. Distinguishes a deliberate drag from a tap or a
 * scroll/swipe on touch — mouse/pen skip this entirely (immediate threshold
 * pickup). Configurable per-consumer via `TilingTouchDragCapability.longPressMs`;
 * the FSM itself only reacts to the `LONG_PRESS` event the renderer's timer
 * dispatches, so the reducer stays pure and timer-free.
 */
export const DEFAULT_TOUCH_LONG_PRESS_MS: number = 220;

/** The page-scroll axis a pre-long-press touch may escape along (release to the page). */
export type DragScrollAxis = "vertical" | "horizontal";

/**
 * Default scroll axis a pre-long-press touch may escape along. Vertical mirrors
 * the conventional page-scroll axis: a finger that travels predominantly
 * vertically before the long-press elapses is a scroll, not a drag.
 */
export const DEFAULT_TOUCH_SCROLL_AXIS: DragScrollAxis = "vertical";

/**
 * Movement (CSS px) predominantly along the scroll axis, BEFORE the long-press
 * elapses, that classifies a touch gesture as a scroll → release to the page.
 * Smaller than a deliberate-drag intent so a flick scroll escapes promptly; the
 * drag handle still carries `touch-action: pinch-zoom` so the browser does not also
 * scroll, but the escape lets a mistargeted flick fall through as a no-op.
 */
export const DRAG_TOUCH_SCROLL_ESCAPE_PX: number = 10;

/** The pointer device classes the FSM distinguishes (mouse/pen vs touch). */
export type DragPointerType = "mouse" | "pen" | "touch";

/** A window-client point (CSS px) as the drag FSM tracks it. */
export interface DragMachinePoint {
  /** Horizontal window-client coordinate. */
  x: number;
  /** Vertical window-client coordinate. */
  y: number;
}

/**
 * The resolved hover target the FSM tracks. Structurally a `TilingDropIntentState`
 * (the resolver output the renderer already produces), so the renderer can store
 * the full resolved intent verbatim and the commit reads the SAME object (its
 * held `place`) the preview render reads — no second resolution path.
 */
export type DragResolvedTarget = TilingDropIntentState;

export type DragSettleOutcome = "commit" | "cancel" | "claimed";

/**
 * What a drag moves. `"pane"`: the one pane on `sourceLeafId` (a tab torn off
 * its group, or an ungrouped pane). `"group"`: the whole tab group
 * `sourceLeafId` is the active member of — grabbed by its title bar or the
 * empty part of its tab strip — moved as one unit (same members, order and
 * active tab). Absent on a state means `"pane"`; a group subject whose source
 * is not in a group is treated as `"pane"`.
 */
export type DragSubject = "pane" | "group";

/**
 * The single discriminated-union drag-lifecycle state. One `useReducer` in the
 * renderer owns this; every non-idle phase has at least one enumerated edge back
 * to `idle`, so "stuck/parked" is structurally impossible (every terminal pointer
 * event routes `dragging → settling → idle`).
 *
 * - `idle` — no drag in flight.
 * - `armed` — pointer is down on a drag handle but the pickup threshold has not
 *   been crossed; a sub-threshold release is a click, not a drag.
 * - `dragging` — threshold crossed; pointer is captured; the lifted pane is held
 *   under the pointer, `resolvedTarget` tracks the hovered destination and
 *   `atHome` whether the pane's own place (its home) is the target now.
 * - `settling` — a terminal event fired; `outcome` says whether the renderer
 *   commits (`onLayoutChange`), cancels (the untouched layout comes back and
 *   every pane settles home), or was `claimed` by the host (`onExternalDrop` —
 *   no in-tree commit). Always transitions to `idle` on `SETTLE_DONE`.
 *
 * `idle` has a second entry edge into `dragging`: {@link DragRearmEvent}
 * (`REARM`), the spring-loaded tab drop's continuation drag on the leaf's new
 * seat under the still-held pointer. It is the only edge that skips `armed`.
 */
export type DragMachineState =
  | { phase: "idle" }
  | {
      phase: "armed";
      pointerId: number;
      pointerType: DragPointerType;
      /**
       * TRUE iff this pickup came from a touch pointer. Drives the touch-specific
       * choreography (long-press disambiguation + scroll escape) in `armed`; a
       * mouse/pen press leaves it `false` and uses the immediate threshold pickup.
       */
      touchDrag: boolean;
      /** TRUE iff only the long-press picks this touch up (see `resolveTouchArmedMove`). */
      holdOnly?: boolean;
      sourceLeafId: string;
      /** What the drag moves (absent: the one pane). */
      subject?: DragSubject;
      anchorFootprint: TilingPaneFootprint;
      pointerAnchorOffset: DragMachinePoint;
      originClient: DragMachinePoint;
    }
  | {
      phase: "dragging";
      pointerId: number;
      pointerType: DragPointerType;
      /** Carried through from `armed` so the dragging layer can read the device class. */
      touchDrag: boolean;
      sourceLeafId: string;
      /** What the drag moves (absent: the one pane). */
      subject?: DragSubject;
      anchorFootprint: TilingPaneFootprint;
      pointerAnchorOffset: DragMachinePoint;
      /** Where the pointer holds the pane: pointer minus grab offset, at its lift size. */
      heldFootprint: TilingPaneFootprint;
      resolvedTarget: DragResolvedTarget | null;
      /**
       * Whether the drag hit holds home now (its last `TARGET_RESOLVED`): the
       * pane's place at the lift, or a place whose release gives the lift back,
       * held by the hit's one hold rule. While it is, the layout is the one at
       * the lift and a release there is a cancel (that layout comes back).
       */
      atHome: boolean;
      /**
       * Whether the drag hit has let go of home at least once since the lift.
       * It decides nothing; `atHome` does.
       */
      leftHome: boolean;
    }
  | {
      phase: "settling";
      outcome: DragSettleOutcome;
      sourceLeafId: string;
      /** What the drag moved (absent: the one pane). */
      subject?: DragSubject;
      resolvedTarget: DragResolvedTarget | null;
    };

export type DragMachineEvent =
  | {
      type: "POINTER_DOWN";
      pointerId: number;
      pointerType: DragPointerType;
      /** A touch that only the long-press picks up: travel before it releases the press (the layout folds). */
      holdOnly?: boolean;
      sourceLeafId: string;
      /** What the press picks up: the pane (default) or its whole tab group. */
      subject?: DragSubject;
      anchorFootprint: TilingPaneFootprint;
      pointerAnchorOffset: DragMachinePoint;
      originClient: DragMachinePoint;
    }
  | { type: "POINTER_MOVE"; pointerId: number; client: DragMachinePoint }
  | { type: "LONG_PRESS"; pointerId: number }
  | {
      type: "TARGET_RESOLVED";
      pointerId: number;
      resolvedTarget: DragResolvedTarget | null;
      /** Whether the drag hit holds home at this sample (absent: unchanged). */
      atHome?: boolean;
    }
  | { type: "POINTER_UP"; pointerId: number; claimed?: boolean }
  | { type: "POINTER_CANCEL"; pointerId?: number }
  | { type: "ESCAPE" }
  | { type: "BLUR" }
  | { type: "VISIBILITY_HIDDEN" }
  | { type: "SETTLE_DONE" }
  | DragRearmEvent;

/**
 * `REARM` — start a NEW drag on `sourceLeafId` at the CURRENT pointer position
 * without a fresh `pointerdown`. The spring-loaded workspace-tab drop
 * (`engine/workspace-spring-load.ts`) ends the running drag as a
 * `claimed` external commit (`moveLeafToWorkspace`), the set switches to the
 * destination workspace, and the still-held pointer must keep dragging the
 * leaf from its NEW seat — so the machine needs an edge from `idle` straight
 * into `dragging` that carries the pointer identity of the button that is
 * still down.
 *
 * Accepted ONLY in `idle` (see {@link canRearmDrag}); ignored in every other
 * phase, so a `REARM` can never fork a live drag or skip a pending settle
 * teardown (the settle effect must have run `SETTLE_DONE` first — that is
 * where the renderer releases the old seat / latch cluster and strips the old
 * tree's transient styles). The event carries a footprint measured on
 * the NEW tree: nothing from the previous drag's `anchorFootprint`,
 * `resolvedTarget` or `heldFootprint` survives into the re-armed state, so a
 * cancel after a rearm settles the leaf on its new seat, never in the old
 * workspace.
 *
 * `tileId` is informational for the host bridge; the reducer itself is
 * leaf-keyed and ignores it.
 */
export interface DragRearmEvent {
  /** Discriminant. */
  type: "REARM";
  /** The pointer that is still held down (the pointer the claimed drag ran on). */
  pointerId: number;
  /** Its device class; `touchDrag` is derived from it exactly as on `POINTER_DOWN`. */
  pointerType: DragPointerType;
  /** The leaf to drag from its seat in the NEW tree. */
  sourceLeafId: string;
  /**
   * What the re-armed drag moves (absent: the one pane). A group subject's
   * `anchorFootprint` is the group's frame, strip and pane together.
   */
  subject?: DragSubject;
  /** The tile the leaf carries — informational; unused by the reducer. */
  tileId?: string;
  /** The leaf's footprint measured on the NEW tree (its seat after the move). */
  anchorFootprint: TilingPaneFootprint;
  /**
   * Grab offset inside `anchorFootprint`. Omitted → {@link rearmPointerAnchorOffset}
   * (the pointer's own offset when it is inside the footprint, else its centre).
   */
  pointerAnchorOffset?: DragMachinePoint;
  /** The pointer's CURRENT window-client position — the re-armed drag's first sample. */
  client: DragMachinePoint;
}

export const DRAG_MACHINE_INITIAL_STATE: DragMachineState = { phase: "idle" };

/**
 * The verdict on a pre-pickup touch `POINTER_MOVE` while `armed`:
 * - `hold` — below the pickup threshold (finger jitter); stay armed, no drag.
 * - `pickup` — promote to `dragging` (deliberate non-scroll travel past the
 *   pickup threshold, OR any threshold travel once the long-press has elapsed).
 * - `scroll-escape` — predominant scroll-axis travel past the escape distance
 *   BEFORE the long-press; release the gesture to the page (FSM → idle).
 */
export type TouchArmedMoveResolution = "hold" | "pickup" | "scroll-escape";
