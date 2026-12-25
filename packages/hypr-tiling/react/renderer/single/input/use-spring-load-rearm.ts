import * as React from "react";
import { canRearmDrag } from "../../../../engine/drag-machine";
import { findGroupContainingLeaf, findLeafById } from "../../../../engine/state";
import type { TilingGroupNode, TilingLeafNode, TilingPaneFootprint } from "../../../types";
import { findPaneRoot } from "../../../pane-root";
import { measureViewportClientFrame } from "../../../viewport-frame";
import type { TilingSpringLoadRearmRequest } from "../../drag-identity";
import { resolveRearmHandle, type TilingClientRectLike } from "../../drag-pointer";
import type { RendererCommands } from "../commands/use-renderer-commands";
import type { DragHost } from "./use-drag-host";

/** Picks the drag up again in the workspace a spring-loaded tab opened. */
export interface SpringLoadRearm {
  readonly groupFrameClientRect: (paneRect: TilingClientRectLike) => TilingClientRectLike;
}

export function useSpringLoadRearm(stage: RendererCommands & {
  readonly driver: DragHost;
}): SpringLoadRearm {
  const {
    props: { layout, workspaceId: paneWorkspaceId },
    stable: { stablePaneSlotRegistryRef },
    elements: { viewportRef },
    machine: { dragState, dispatchDrag },
    gesture: {
      capturedPointerIdRef, lastDragClientPointRef, pressHandleRef, pendingSpringLoadRearm,
      setPendingSpringLoadRearm, pendingSpringLoadRearmRef, pointerCapturePort,
    },
    slices: { drawnClientRectOf },
    hit: { carriedArrivalRef },
    lift: { dragLandingGroupStrip },
    driver: { inputDriver },
  } = stage;
  /**
   * A group's frame (strip and active pane, client px) from its active pane's
   * rect: the strip's rendered height (scaled like the pane) added on its side.
   */
  const groupFrameClientRect = React.useCallback(
    (paneRect: TilingClientRectLike): TilingClientRectLike => {
      if (!dragLandingGroupStrip.visible) {
        return paneRect;
      }
      const strip: number =
        dragLandingGroupStrip.heightPx *
        measureViewportClientFrame(viewportRef.current).scale;
      return {
        left: paneRect.left,
        top: dragLandingGroupStrip.placement === "top" ? paneRect.top - strip : paneRect.top,
        width: paneRect.width,
        height: paneRect.height + strip,
      };
    },
    [dragLandingGroupStrip, viewportRef],
  );

  // N3 step 4 — spring-load REARM. Runs after every commit while a rearm is
  // queued; acts once (i) the drag machine is `idle` again (the claimed
  // settle above has run its teardown and `SETTLE_DONE`, so nothing of the
  // old tree's drag survives — `canRearmDrag`) and (ii) the destination
  // workspace's tree is the one rendered. Measures the leaf's NEW seat
  // (where it is drawn), dispatches `REARM`, then runs
  // the same pickup tail a threshold / long-press promotion runs (root
  // pointer capture + `captureInitialTarget`), so the input layer
  // re-subscribes on the held pointer and the first target / external hover
  // of the NEW tree resolve at the parked point. A layout effect so the
  // pane is lifted again before the browser paints the destination tree.
  //
  // Drop (never queue) the rearm when the host rendered a THIRD workspace or
  // a destination tree without the leaf (it rewrote the set): pointer capture
  // is released and the pointer's eventual release does nothing (idle). While
  // the source workspace is still the one rendered the host has simply not
  // applied the emitted set yet — wait.
  React.useLayoutEffect((): void => {
    const request: TilingSpringLoadRearmRequest | null = pendingSpringLoadRearm;
    if (
      request == null ||
      pendingSpringLoadRearmRef.current !== request ||
      !canRearmDrag(dragState)
    ) {
      return;
    }
    const dropRearm = (): void => {
      pendingSpringLoadRearmRef.current = null;
      setPendingSpringLoadRearm(null);
      if (capturedPointerIdRef.current === request.pointerId) {
        pointerCapturePort.release(request.pointerId);
        capturedPointerIdRef.current = null;
      }
    };
    if (paneWorkspaceId !== request.workspaceId) {
      if (paneWorkspaceId !== request.fromWorkspaceId) {
        dropRearm();
      }
      return;
    }
    const leaf: TilingLeafNode | null = findLeafById(layout, request.leafId);
    if (leaf == null) {
      dropRearm();
      return;
    }
    // The seat: the pane article in the live tree, or — stable pane identity,
    // where a pane that changed workspace is re-hosted and its article only
    // mounts one commit after its slot registered — the registered slot
    // wrapper itself (`display: contents` host, so the two boxes coincide).
    const seatElement: HTMLElement | null =
      findPaneRoot(viewportRef.current, request.leafId) ??
      stablePaneSlotRegistryRef.current.get(leaf.tileId) ??
      null;
    if (seatElement == null) {
      dropRearm();
      return;
    }
    // Where the pane is drawn (mid-glide its box is translated), else its box.
    const seatRect: TilingClientRectLike =
      drawnClientRectOf(leaf.tileId) ?? seatElement.getBoundingClientRect();
    if (pointerCapturePort.capture(request.pointerId)) {
      capturedPointerIdRef.current = request.pointerId;
    }
    lastDragClientPointRef.current = request.client;
    pendingSpringLoadRearmRef.current = null;
    setPendingSpringLoadRearm(null);
    // The dragged group again, if it is still that group: a placement that
    // merged it into another group left that group's id on the leaf, and the
    // continued drag then carries just the pane. A group is lifted as its
    // frame, strip and pane together.
    const rearmGroup: TilingGroupNode | null =
      request.groupId != null
        ? (findGroupContainingLeaf(layout, request.leafId)?.id === request.groupId
            ? findGroupContainingLeaf(layout, request.leafId)
            : null)
        : null;
    const rearmFrame: TilingClientRectLike =
      rearmGroup != null && rearmGroup.members.length >= 2
        ? groupFrameClientRect(seatRect)
        : seatRect;
    // The handle the drag was picked up by, measured again on the new seat
    // (the same element under stable pane identity), so the continued drag's
    // look is decided from the pane held now; a handle that is gone (the pane
    // was mounted afresh) leaves no title bar to go by.
    pressHandleRef.current = resolveRearmHandle(pressHandleRef.current, seatElement);
    const rearmAnchor: TilingPaneFootprint = {
      left: rearmFrame.left,
      top: rearmFrame.top,
      width: rearmFrame.width,
      height: rearmFrame.height,
    };
    // This lift is a pane carried in: laid out Open first while held.
    carriedArrivalRef.current = {
      anchor: rearmAnchor,
      tiles: rearmGroup != null ? rearmGroup.members.map((member: TilingLeafNode): string => member.tileId) : [leaf.tileId],
    };
    dispatchDrag({
      type: "REARM",
      pointerId: request.pointerId,
      pointerType: request.pointerType,
      sourceLeafId: request.leafId,
      ...(rearmGroup != null ? { subject: "group" as const } : {}),
      tileId: leaf.tileId,
      anchorFootprint: rearmAnchor,
      client: request.client,
    });
    // The continued drag is a new lift (the REARM's anchor): its first sample
    // builds its hit and its lift (the frame, the handle just measured) afresh.
    inputDriver.captureInitialTarget(request.leafId, request.client, request.pointerId);
  }, [
    pendingSpringLoadRearm,
    dragState,
    layout,
    paneWorkspaceId,
    dispatchDrag,
    drawnClientRectOf,
    groupFrameClientRect,
    inputDriver,
    pointerCapturePort,
    capturedPointerIdRef,
    carriedArrivalRef,
    lastDragClientPointRef,
    pendingSpringLoadRearmRef,
    pressHandleRef,
    setPendingSpringLoadRearm,
    stablePaneSlotRegistryRef,
    viewportRef,
  ]);
  // While a rearm is queued no drag is live, so the input layer above is
  // unsubscribed: a release / cancel of the held pointer in that window (the
  // host applies the set a frame late and the user lets go meanwhile) must
  // still drop the rearm and release capture, or the next render would start
  // a drag under a pointer that is already up.
  React.useEffect((): (() => void) | void => {
    const request: TilingSpringLoadRearmRequest | null = pendingSpringLoadRearm;
    if (request == null) {
      return;
    }
    const dropOnRelease = (event: PointerEvent): void => {
      if (event.pointerId !== request.pointerId) {
        return;
      }
      if (pendingSpringLoadRearmRef.current !== request) {
        return;
      }
      pendingSpringLoadRearmRef.current = null;
      setPendingSpringLoadRearm(null);
      if (capturedPointerIdRef.current === request.pointerId) {
        pointerCapturePort.release(request.pointerId);
        capturedPointerIdRef.current = null;
      }
    };
    window.addEventListener("pointerup", dropOnRelease);
    window.addEventListener("pointercancel", dropOnRelease);
    return (): void => {
      window.removeEventListener("pointerup", dropOnRelease);
      window.removeEventListener("pointercancel", dropOnRelease);
    };
  }, [pendingSpringLoadRearm, pointerCapturePort, capturedPointerIdRef, pendingSpringLoadRearmRef, setPendingSpringLoadRearm]);
  return { groupFrameClientRect };
}
