import type { TilingEdgeZone } from "../drop-intent-resolver";
import type { TilingPaneFootprint } from "../types";
import {
  DEFAULT_TOUCH_SCROLL_AXIS,
  DRAG_PICKUP_THRESHOLD_PX,
  DRAG_TOUCH_SCROLL_ESCAPE_PX,
  type DragMachinePoint,
  type DragMachineState,
  type DragResolvedTarget,
  type DragScrollAxis,
  type DragSubject,
  type TouchArmedMoveResolution,
} from "./types";

/**
 * The phase gate of {@link DragRearmEvent}: `true` iff the machine is `idle`.
 * The set-mode wrapper consults it before dispatching `REARM` so a spring-load
 * whose settle has not finished (`settling`), or that races a fresh press
 * (`armed` / `dragging`), is dropped rather than queued.
 */
export function canRearmDrag(state: DragMachineState): boolean {
  return state.phase === "idle";
}

/**
 * The grab offset a re-armed drag uses when the host does not supply one. The
 * pointer is typically OUTSIDE the leaf's new seat at rearm time (it is still
 * over the workspace tab), so a raw `client − footprint.origin` offset would be
 * negative / oversized and the held pane would trail far from the
 * cursor. Inside the footprint the real offset is kept (the grab feels
 * continuous); outside, the pane is centred under the pointer.
 */
export function rearmPointerAnchorOffset(
  anchorFootprint: TilingPaneFootprint,
  client: DragMachinePoint,
): DragMachinePoint {
  const dx: number = client.x - anchorFootprint.left;
  const dy: number = client.y - anchorFootprint.top;
  const inside: boolean =
    dx >= 0 && dy >= 0 && dx <= anchorFootprint.width && dy <= anchorFootprint.height;
  if (inside) {
    return { x: dx, y: dy };
  }
  return { x: anchorFootprint.width / 2, y: anchorFootprint.height / 2 };
}

/** Euclidean travel from the pickup origin has reached the pickup threshold. */
export function hasCrossedPickupThreshold(
  origin: DragMachinePoint,
  client: DragMachinePoint,
  thresholdPx: number = DRAG_PICKUP_THRESHOLD_PX,
): boolean {
  const dx: number = client.x - origin.x;
  const dy: number = client.y - origin.y;
  return Math.hypot(dx, dy) >= thresholdPx;
}

/**
 * Pure touch pickup-vs-scroll disambiguator for an `armed` touch press. Touch
 * cannot pick up on raw travel the way a mouse does — a flick would steal a
 * scroll and a stationary tap would never become a click. The model (mirrors the
 * dnd-kit delay+tolerance touch sensor):
 *
 * - while the long-press has NOT elapsed (`longPressSatisfied: false`), travel
 *   predominantly along the scroll axis past `scrollEscapePx` is a scroll →
 *   `scroll-escape`; travel past the pickup threshold that is NOT scroll-dominant
 *   is a deliberate drag → `pickup`; anything smaller is finger jitter → `hold`;
 * - once the long-press has elapsed (`longPressSatisfied: true`, i.e. the held
 *   finger already crossed into a drag intent), any threshold-crossing travel is
 *   a `pickup` and scroll escape no longer applies;
 * - with `holdOnly` (the layout folds, and a sideways swipe turns the fold) only
 *   the long-press picks up: travel past the pickup threshold before it, whatever
 *   way it goes, is `scroll-escape`.
 *
 * The renderer's `LONG_PRESS` timer short-circuits a held finger straight to
 * `dragging`, so in practice the reducer only consults this with
 * `longPressSatisfied: false`; the parameter is retained so the classifier is
 * complete and unit-testable in isolation.
 */
export function resolveTouchArmedMove(params: {
  origin: DragMachinePoint;
  client: DragMachinePoint;
  longPressSatisfied: boolean;
  holdOnly?: boolean;
  pickupThresholdPx?: number;
  scrollEscapePx?: number;
  scrollAxis?: DragScrollAxis;
}): TouchArmedMoveResolution {
  const pickupThresholdPx: number = params.pickupThresholdPx ?? DRAG_PICKUP_THRESHOLD_PX;
  const scrollEscapePx: number = params.scrollEscapePx ?? DRAG_TOUCH_SCROLL_ESCAPE_PX;
  const scrollAxis: DragScrollAxis = params.scrollAxis ?? DEFAULT_TOUCH_SCROLL_AXIS;
  const crossedThreshold: boolean = hasCrossedPickupThreshold(params.origin, params.client, pickupThresholdPx);
  if (params.longPressSatisfied) {
    return crossedThreshold ? "pickup" : "hold";
  }
  if (params.holdOnly === true) {
    return crossedThreshold ? "scroll-escape" : "hold";
  }
  const dx: number = params.client.x - params.origin.x;
  const dy: number = params.client.y - params.origin.y;
  const alongScroll: number = scrollAxis === "vertical" ? dy : dx;
  const acrossScroll: number = scrollAxis === "vertical" ? dx : dy;
  if (Math.abs(alongScroll) >= scrollEscapePx && Math.abs(alongScroll) > Math.abs(acrossScroll)) {
    return "scroll-escape";
  }
  return crossedThreshold ? "pickup" : "hold";
}

/** Where the pointer holds the lifted pane: pointer minus the grab offset, at its lift size. */
export function heldFootprintAt(
  anchorFootprint: TilingPaneFootprint,
  pointerAnchorOffset: DragMachinePoint,
  client: DragMachinePoint,
): TilingPaneFootprint {
  return {
    left: client.x - pointerAnchorOffset.x,
    top: client.y - pointerAnchorOffset.y,
    width: anchorFootprint.width,
    height: anchorFootprint.height,
  };
}

/**
 * The single edge zone a commit / candidate-edge-insert uses for a target —
 * matches the legacy `handleLeafDrop` precedence (`finalEdge ?? selectedSplitZone`).
 */
export function resolveCommitEdgeZone(target: DragResolvedTarget): TilingEdgeZone | null {
  return target.finalEdge ?? target.selectedSplitZone;
}

/**
 * Whether a `POINTER_UP` over this target commits (vs cancels). Mirrors
 * `handleLeafDrop`: a `swap` always commits; an `edge-insert` commits only when a
 * concrete edge zone resolved; anything else (`none` / null / self-target) cancels.
 */
export function isCommittableTarget(
  target: DragResolvedTarget | null,
  sourceLeafId: string,
): boolean {
  if (target == null || target.leafId === sourceLeafId) {
    return false;
  }
  if (target.action === "swap") {
    return true;
  }
  if (target.action === "group-merge") {
    return true;
  }
  if (target.action === "edge-insert") {
    return resolveCommitEdgeZone(target) != null;
  }
  return false;
}

/**
 * The leaf whose SLOT the dragged pane lands in once the drop commits
 * (`after(place).tree`) — the slot the drop indicator marks, the snap preview
 * settles the pane into, and the others make room around. It differs by action:
 *
 * - `swap` (`swapLeafTiles` trades the two leaves whole) → the dragged pane
 *   moves into the RESOLVED TARGET leaf's slot, named here by the leaf in it
 *   now (after the commit the dragged pane's own leaf is there, and the
 *   target's leaf is in the source's old slot). So the landing slot is the
 *   TARGET leaf's.
 * - `group-merge` → the target's slot (the group the pane joins, active).
 * - `edge-insert` (`insertLeafAdjacent` moves the source leaf, still carrying the
 *   source pane, next to the target) → the SOURCE leaf.
 * - no / self / non-committable target (`removeLeafTile` gap-closes the source
 *   out of the tree) → `null`: there is no landing slot.
 *
 * A whole group (`subject: "group"`) moves as its node, keyed by its active
 * member, which stays active in every action — the landing slot is the
 * SOURCE leaf's for any committable target.
 */
export function resolveDragLandingLeafId(
  sourceLeafId: string | null,
  resolvedTarget: DragResolvedTarget | null,
  subject?: DragSubject,
): string | null {
  if (sourceLeafId == null) {
    return null;
  }
  if (resolvedTarget == null || resolvedTarget.leafId === sourceLeafId) {
    return null;
  }
  if (subject === "group") {
    return isCommittableTarget(resolvedTarget, sourceLeafId) ? sourceLeafId : null;
  }
  if (resolvedTarget.action === "swap") {
    return resolvedTarget.leafId;
  }
  if (resolvedTarget.action === "group-merge") {
    return resolvedTarget.leafId;
  }
  if (resolvedTarget.action === "edge-insert") {
    return resolveCommitEdgeZone(resolvedTarget) == null ? null : sourceLeafId;
  }
  return null;
}

/**
 * The leaf id the dragged pane's CONTENT occupies AFTER a commit — the leaf the
 * renderer focuses so focus follows the dragged pane through the drop (the
 * dragged pane ends the gesture already focused). This differs from the
 * landing leaf for `group-merge`, so it is a distinct resolver:
 *
 * - `swap` (`swapLeafTiles` trades the two leaves whole, each pane keeping its
 *   leaf id) → the dragged pane lands in the target's slot as its own leaf.
 *   Focus the SOURCE leaf.
 * - `edge-insert` (`insertLeafAdjacent` moves the source leaf, still carrying its
 *   content) → focus the SOURCE leaf (committable edge only; a non-committable
 *   edge gap-closes, so there is nothing to focus → null).
 * - `group-merge` (`mergeDraggedLeafIntoTarget` moves the source leaf into the
 *   group — appending, or creating one around a loose target — keeping its id
 *   + content, source active) → focus the SOURCE leaf (NOT the target seat).
 * - no / self / non-committable target (`removeLeafTile` gap-closes the source)
 *   → `null`: there is no committed slot, so focus is left untouched.
 *
 * A whole group keeps its active member (the source) in every action: focus
 * the SOURCE leaf.
 */
export function resolveDragCommitFocusLeafId(
  sourceLeafId: string | null,
  resolvedTarget: DragResolvedTarget | null,
  subject?: DragSubject,
): string | null {
  if (sourceLeafId == null) {
    return null;
  }
  if (resolvedTarget == null || resolvedTarget.leafId === sourceLeafId) {
    return null;
  }
  if (subject === "group") {
    return isCommittableTarget(resolvedTarget, sourceLeafId) ? sourceLeafId : null;
  }
  if (resolvedTarget.action === "swap") {
    return sourceLeafId;
  }
  if (resolvedTarget.action === "group-merge") {
    return sourceLeafId;
  }
  if (resolvedTarget.action === "edge-insert") {
    return resolveCommitEdgeZone(resolvedTarget) == null ? null : sourceLeafId;
  }
  return null;
}

/**
 * The single authoritative committable seat captured from a sample during `dragging`: the drop the drag hit holds now
 * (`TilingDropIntentState.place`), verbatim iff it is a committable drop for `sourceLeafId`, else `null`. A release
 * commits exactly this, what the last frame showed: there is no fallback to an earlier seat (a release with nothing
 * held puts the layout back).
 *
 * Pairs with `isCommittableTarget` (the commit predicate `dragMachineReducer`
 * applies at `POINTER_UP`): `deriveCommittableSeat` is the capture rule, the
 * latter is the settle predicate, and both read the same `DragResolvedTarget`.
 */
export function deriveCommittableSeat(
  resolvedTarget: DragResolvedTarget | null,
  sourceLeafId: string,
): DragResolvedTarget | null {
  return isCommittableTarget(resolvedTarget, sourceLeafId) ? resolvedTarget : null;
}

/**
 * Whether a COMPETING cancel source must be suppressed because a commit is in
 * flight. The M3 watchdog's self-heal `onExpire`, `lostpointercapture`, `blur`,
 * and `visibilitychange` all dispatch a cancel with no commit awareness; under
 * frame starvation any of them can reach `dragging` before the release commit
 * and revert a deliberately-seated drop (first-terminal-event-wins). The cancel
 * is suppressed iff a release commit has been LATCHED (`releaseCommitLatched`)
 * OR a committable seat currently exists for the pointer (`committableSeat`) —
 * the watchdog's self-heal cancel survives ONLY the genuinely-stuck case (no
 * latch AND no committable seat), exactly where reverting to `idle` is correct.
 */
export function shouldSuppressCompetingCancel(
  releaseCommitLatched: DragResolvedTarget | null,
  committableSeat: DragResolvedTarget | null,
): boolean {
  return releaseCommitLatched != null || committableSeat != null;
}
