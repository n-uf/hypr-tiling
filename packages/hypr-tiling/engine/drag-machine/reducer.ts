import {
  hasCrossedPickupThreshold,
  heldFootprintAt,
  isCommittableTarget,
  rearmPointerAnchorOffset,
  resolveTouchArmedMove,
} from "./targets";
import type {
  DragMachineEvent,
  DragMachinePoint,
  DragMachineState,
  DragSettleOutcome,
  TouchArmedMoveResolution,
} from "./types";

/** True when an event targets a pointer the machine is NOT currently tracking. */
function isForeignPointer(state: DragMachineState, eventPointerId: number | undefined): boolean {
  if (eventPointerId == null) {
    return false;
  }
  if (state.phase === "armed" || state.phase === "dragging") {
    return eventPointerId !== state.pointerId;
  }
  return false;
}

function settleFrom(state: Extract<DragMachineState, { phase: "dragging" }>, outcome: DragSettleOutcome): DragMachineState {
  return {
    phase: "settling",
    outcome,
    sourceLeafId: state.sourceLeafId,
    ...(state.subject != null ? { subject: state.subject } : {}),
    resolvedTarget: outcome === "commit" ? state.resolvedTarget : null,
  };
}

/** The `armed` state a `POINTER_DOWN` opens. */
function armedFrom(event: Extract<DragMachineEvent, { type: "POINTER_DOWN" }>): DragMachineState {
  return {
    phase: "armed",
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    touchDrag: event.pointerType === "touch",
    ...(event.holdOnly === true ? { holdOnly: true } : {}),
    sourceLeafId: event.sourceLeafId,
    ...(event.subject != null ? { subject: event.subject } : {}),
    anchorFootprint: event.anchorFootprint,
    pointerAnchorOffset: event.pointerAnchorOffset,
    originClient: event.originClient,
  };
}

/** The dragging state after the pointer moved to `client`: held there. Home is the drag hit's (`TARGET_RESOLVED`). */
function movedTo(
  state: Extract<DragMachineState, { phase: "dragging" }>,
  client: DragMachinePoint,
): DragMachineState {
  return {
    ...state,
    heldFootprint: heldFootprintAt(state.anchorFootprint, state.pointerAnchorOffset, client),
  };
}

/**
 * Pure drag-lifecycle reducer. No side effects (no `setPointerCapture`, no
 * `onLayoutChange`) — those are run by the renderer in response to the resulting
 * phase. Every `(state, event)` pair has a defined transition; unmatched pairs
 * return the state unchanged, so the machine can never wedge.
 */
export function dragMachineReducer(state: DragMachineState, event: DragMachineEvent): DragMachineState {
  // Multi-touch / hijack guard: a foreign pointer cannot fork or steal the drag.
  if (isForeignPointer(state, "pointerId" in event ? event.pointerId : undefined)) {
    return state;
  }

  switch (state.phase) {
    case "idle": {
      if (event.type === "POINTER_DOWN") {
        return armedFrom(event);
      }
      if (event.type === "REARM") {
        // Spring-load continuation: the previous drag settled `claimed` and
        // reached `idle` (settle teardown done); the pointer is still held.
        // Enter `dragging` directly on the leaf's NEW seat — every footprint is
        // from the event (the new tree), `resolvedTarget` starts null, so no
        // state of the old tree's drag survives.
        const pointerAnchorOffset: DragMachinePoint =
          event.pointerAnchorOffset ?? rearmPointerAnchorOffset(event.anchorFootprint, event.client);
        return {
          phase: "dragging",
          pointerId: event.pointerId,
          pointerType: event.pointerType,
          touchDrag: event.pointerType === "touch",
          sourceLeafId: event.sourceLeafId,
          ...(event.subject != null ? { subject: event.subject } : {}),
          anchorFootprint: event.anchorFootprint,
          pointerAnchorOffset,
          heldFootprint: heldFootprintAt(event.anchorFootprint, pointerAnchorOffset, event.client),
          resolvedTarget: null,
          // The drag hit says where home is from its first sample (`TARGET_RESOLVED`).
          atHome: true,
          leftHome: false,
        };
      }
      return state;
    }

    case "armed": {
      switch (event.type) {
        case "POINTER_MOVE": {
          // Touch must disambiguate a drag from a tap/scroll: a pre-long-press
          // scroll-axis flick releases to the page (→ idle); a non-scroll
          // threshold-crossing travel is a deliberate pickup. Mouse/pen keep the
          // immediate geometric threshold pickup (no long-press, no scroll axis).
          if (state.touchDrag) {
            const resolution: TouchArmedMoveResolution = resolveTouchArmedMove({
              origin: state.originClient,
              client: event.client,
              longPressSatisfied: false,
              holdOnly: state.holdOnly,
            });
            if (resolution === "scroll-escape") {
              return { phase: "idle" };
            }
            if (resolution === "hold") {
              return state;
            }
          } else if (!hasCrossedPickupThreshold(state.originClient, event.client)) {
            return state;
          }
          return {
            phase: "dragging",
            pointerId: state.pointerId,
            pointerType: state.pointerType,
            touchDrag: state.touchDrag,
            sourceLeafId: state.sourceLeafId,
            ...(state.subject != null ? { subject: state.subject } : {}),
            anchorFootprint: state.anchorFootprint,
            pointerAnchorOffset: state.pointerAnchorOffset,
            heldFootprint: heldFootprintAt(state.anchorFootprint, state.pointerAnchorOffset, event.client),
            resolvedTarget: null,
            // The drag hit says where home is from its first sample (`TARGET_RESOLVED`).
            atHome: true,
            leftHome: false,
          };
        }
        // Touch long-press elapsed while the finger is held within tolerance →
        // begin the drag in place. The pane lifts at the anchor (the finger is at
        // ~origin); the next POINTER_MOVE tracks it. Mouse/pen never receive this
        // event (the renderer arms the timer only for touch).
        case "LONG_PRESS": {
          if (!state.touchDrag) {
            return state;
          }
          return {
            phase: "dragging",
            pointerId: state.pointerId,
            pointerType: state.pointerType,
            touchDrag: state.touchDrag,
            sourceLeafId: state.sourceLeafId,
            ...(state.subject != null ? { subject: state.subject } : {}),
            anchorFootprint: state.anchorFootprint,
            pointerAnchorOffset: state.pointerAnchorOffset,
            heldFootprint: heldFootprintAt(state.anchorFootprint, state.pointerAnchorOffset, state.originClient),
            resolvedTarget: null,
            atHome: true,
            leftHome: false,
          };
        }
        // Sub-threshold release / cancel / interruption: it was a click/tap,
        // nothing was ever mounted — return straight to idle.
        case "POINTER_UP":
        case "POINTER_CANCEL":
        case "ESCAPE":
        case "BLUR":
        case "VISIBILITY_HIDDEN":
          return { phase: "idle" };
        case "POINTER_DOWN":
          // Re-arm on a fresh primary press (the prior press is abandoned).
          return armedFrom(event);
        default:
          return state;
      }
    }

    case "dragging": {
      switch (event.type) {
        case "POINTER_MOVE":
          return movedTo(state, event.client);
        case "TARGET_RESOLVED":
          if (event.atHome == null) {
            return { ...state, resolvedTarget: event.resolvedTarget };
          }
          return {
            ...state,
            resolvedTarget: event.resolvedTarget,
            atHome: event.atHome,
            leftHome: state.leftHome || !event.atHome,
          };
        case "POINTER_UP":
          if (event.claimed === true) {
            return settleFrom(state, "claimed");
          }
          // Home: a release over the pane's own place (whether or not the
          // pointer left it meanwhile) puts the layout back as it was at the
          // lift, whatever is under it now.
          return settleFrom(
            state,
            !state.atHome && isCommittableTarget(state.resolvedTarget, state.sourceLeafId) ? "commit" : "cancel",
          );
        // Every interruption is an enumerated cancel edge → settling(cancel) →
        // idle. This is the structural elimination of "stuck on drag".
        case "POINTER_CANCEL":
        case "ESCAPE":
        case "BLUR":
        case "VISIBILITY_HIDDEN":
          return settleFrom(state, "cancel");
        default:
          return state;
      }
    }

    case "settling": {
      switch (event.type) {
        case "SETTLE_DONE":
          return { phase: "idle" };
        case "POINTER_DOWN":
          // Preempt a residual settle with a new pickup.
          return armedFrom(event);
        default:
          return state;
      }
    }

    default:
      return state;
  }
}
