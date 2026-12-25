import * as React from "react";
import { type DragLandingGroupStrip, findLeafByTileId } from "../../../../engine/drag-landing";
import type { DragMachinePoint } from "../../../../engine/drag-machine";
import { measureHeldTitleBar } from "../../../../engine/held-look";
import type { TilingRect } from "../../../../engine/leaf-geometry";
import type { ResolvedTilingGroupTabStripOptions } from "../../../types";
import { tabStripRenderedHeight } from "../../../group-tab-strip";
import { clientToViewportLength, clientToViewportPoint, type ViewportClientFrame } from "../../../viewport-frame";
import type { TilingClientRectLike } from "../../drag-pointer";
import { type LatestRef, useLatestRef } from "../../../use-latest-ref";
import type { InteractionState } from "../interaction/use-interaction-state";
import type { DragHit } from "./use-drag-hit";
import type { LiveDragDisplay } from "./use-live-drag-display";

/** Where the held pane was lifted from, and the marks of where it lands. */
export interface LiftGeometry {
  readonly heldSlotLeafId: string | null;
  readonly dragLandingGroupStrip: DragLandingGroupStrip;
  readonly dropIndicatorRect: TilingRect | null;
  readonly liftGeometry: {
      readonly tileId: string;
      readonly layoutRect: TilingRect;
      readonly leafRect: TilingRect;
      readonly grab: DragMachinePoint;
      /** Where the held frame's title bar ends (layout px from its top), or `null`: no title bar. */
      readonly titleBottom: number | null;
    } | null;
  readonly liftGeometryRef: LatestRef<{ readonly tileId: string; readonly layoutRect: TilingRect; readonly leafRect: TilingRect; readonly grab: DragMachinePoint; readonly titleBottom: number | null } | null>;
  readonly isPaneHeldRef: LatestRef<boolean>;
}

export function useLiftGeometry(stage: InteractionState & {
  readonly hit: DragHit;
  readonly live: LiveDragDisplay;
}): LiftGeometry {
  const {
    gates: { interactionCapabilities },
    machine: { dragState },
    activity: { dragSourceLeafId, dragSubjectGroup },
    hit: { isLiveDragging, dragSourceTileId, committableDropState, dragLift, liveTilingDrag },
    live: { shownBasis, shownSnap, heldPlace, isPaneHeld, displayLayout },
  } = stage;
  // While the pane is held, a leaf of the display tree that carries it (the
  // slot the others made room around, or a root leaf with nothing to close
  // over) is its kept place: painted empty, so the pane shows only once.
  const heldSlotLeafId: string | null =
    isPaneHeld && dragSourceTileId != null
      ? (findLeafByTileId(displayLayout, dragSourceTileId)?.id ?? null)
      : null;
  const groupTabStripOptions: ResolvedTilingGroupTabStripOptions =
    interactionCapabilities.grouping.groupTabStrip;
  const dragLandingGroupStrip: DragLandingGroupStrip = React.useMemo(
    (): DragLandingGroupStrip => ({
      visible: interactionCapabilities.grouping.showGroupTabStrip,
      heightPx: tabStripRenderedHeight(groupTabStripOptions.height, false),
      placement: groupTabStripOptions.placement,
    }),
    [
      interactionCapabilities.grouping.showGroupTabStrip,
      groupTabStripOptions.height,
      groupTabStripOptions.placement,
    ],
  );
  // The indicator: the mark, a region of the lift layout (the target's half
  // for a side, its outline for a swap or a join), never a landed rect; with
  // `dragPreviewMakesRoom` (the base drawn landed) the landing itself.
  const dropIndicatorRect: TilingRect | null = !isPaneHeld || shownSnap || dragSourceLeafId == null
    ? null
    : shownBasis === "lift"
      ? (committableDropState?.mark?.rect ?? null)
      : heldPlace != null && heldPlace.kind !== "home" && liveTilingDrag != null
        ? liveTilingDrag.after(heldPlace).landing
        : null;
  // Where the lifted wrapper is laid out (viewport layout px): the pane's
  // place at the lift, at its lift size; and the grab offset the pointer holds
  // it by (layout px). The footprint and the offset are client px measured at
  // the press, so they are converted through the viewport's frame then.
  // A dragged group is held as its frame (strip and active pane): `layoutRect`
  // is the frame, `leafRect` the active pane inside it (beside the strip).
  const liftedGroupStripPx: number =
    dragSubjectGroup != null &&
    dragLandingGroupStrip.visible &&
    dragSubjectGroup.members.length >= 2
      ? dragLandingGroupStrip.heightPx
      : 0;
  const liftGeometry: {
    readonly tileId: string;
    readonly layoutRect: TilingRect;
    readonly leafRect: TilingRect;
    readonly grab: DragMachinePoint;
    /** Where the held frame's title bar ends (layout px from its top), or `null`: no title bar. */
    readonly titleBottom: number | null;
  } | null = React.useMemo(() => {
    if (!isLiveDragging || dragState.phase !== "dragging" || dragSourceTileId == null || dragLift == null) {
      return null;
    }
    // The viewport's frame as the lift measured it.
    const frame: ViewportClientFrame = dragLift.frame;
    const topLeft: DragMachinePoint = clientToViewportPoint(frame, {
      x: dragState.anchorFootprint.left,
      y: dragState.anchorFootprint.top,
    });
    const layoutRect: TilingRect = {
      x: topLeft.x,
      y: topLeft.y,
      width: clientToViewportLength(frame, dragState.anchorFootprint.width),
      height: clientToViewportLength(frame, dragState.anchorFootprint.height),
    };
    const stripPx: number = Math.min(liftedGroupStripPx, layoutRect.height);
    const leafRect: TilingRect =
      stripPx <= 0
        ? layoutRect
        : {
            x: layoutRect.x,
            y: dragLandingGroupStrip.placement === "top" ? layoutRect.y + stripPx : layoutRect.y,
            width: layoutRect.width,
            height: layoutRect.height - stripPx,
          };
    // The handle the press picked it up by, against what is held, both in
    // client px as measured at the press (or the rearm); the pane's top in
    // the frame (under a group's strip) in client px too.
    const handle: TilingClientRectLike | null = dragLift.handle;
    const clientPerLayoutPx: number =
      layoutRect.height > 0 ? dragState.anchorFootprint.height / layoutRect.height : 1;
    const titleBottomClient: number | null =
      handle == null
        ? null
        : measureHeldTitleBar(
            {
              x: dragState.anchorFootprint.left,
              y: dragState.anchorFootprint.top,
              width: dragState.anchorFootprint.width,
              height: dragState.anchorFootprint.height,
            },
            { x: handle.left, y: handle.top, width: handle.width, height: handle.height },
            (leafRect.y - layoutRect.y) * clientPerLayoutPx,
          );
    return {
      tileId: dragSourceTileId,
      layoutRect,
      leafRect,
      grab: {
        x: clientToViewportLength(frame, dragState.pointerAnchorOffset.x),
        y: clientToViewportLength(frame, dragState.pointerAnchorOffset.y),
      },
      titleBottom:
        titleBottomClient == null ? null : clientToViewportLength(frame, titleBottomClient),
    };
    // Fixed for one lift: keyed on what identifies it (the lift record, new at a
    // lift or a rearm and kept through a rebuild), not on every move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isLiveDragging,
    dragSourceTileId,
    liftedGroupStripPx,
    dragLift,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the lift's anchor only while dragging, as the comment above says
    dragState.phase === "dragging" ? dragState.anchorFootprint : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
    dragState.phase === "dragging" ? dragState.pointerAnchorOffset : null,
  ]);
  const liftGeometryRef = useLatestRef(liftGeometry);
  const isPaneHeldRef = useLatestRef<boolean>(isPaneHeld);
  return { heldSlotLeafId, dragLandingGroupStrip, dropIndicatorRect, liftGeometry, liftGeometryRef, isPaneHeldRef };
}
