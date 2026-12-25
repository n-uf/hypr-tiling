import * as React from "react";
import type { DragMachinePoint } from "../../../../engine/drag-machine";
import { prefersReducedMotion as readPrefersReducedMotion } from "@n-uf/motion/browser";
import {
  createLeafMotion,
  type LeafMotion,
  type LeafMotionFrame,
  type LeafMotionTick,
} from "../../../../engine/leaf-motion";
import type { TilingRect } from "../../../../engine/leaf-geometry";
import type { TilingLeafNode } from "../../../types";
import { WORKSPACE_TRANSITION_LAYER_ATTR } from "../../../dom-view-capture";
import { isDevelopment } from "../../../development";
import { reviewPaneRoots } from "../../../pane-root";
import {
  clearLeafMotion,
  type LeafFrameChange,
  leafFrameChange,
  type LeafFrameGeometry,
  leafMotionFrameLoop,
  measureLeafFrame,
  measureLeafLayoutRect,
  reportLeafMotionProbe,
  writeGroupStripMotion,
  writeLeafMotionFrame,
} from "../../../leaf-motion-dom";
import { LEAF_MOTION_ACTIVE_ATTR } from "../../chrome-interaction-css";
import { leavesOfNode } from "../../layout-places";
import { UNDRAWN_PLACE_ATTRIBUTE } from "../../pane-visibility";
import type { DrawnLayout } from "../drawn/use-drawn-layout";
import type { HeldLookLayer } from "./use-held-look";
import type { HeldPane } from "./use-held-pane";

/** Creates the leaf motion and hands it every leaf's layout rect after each commit. */
export function useLeafMotionSync(stage: DrawnLayout & {
  readonly held: HeldPane;
  readonly layer: HeldLookLayer;
}): void {
  const {
    props: { renderTile, workspaceArrival },
    requests: { unpaintedArrival, seenArrivalRef },
    gates: { leafMotionOmega },
    root: { rootRef },
    elements: { viewportRef },
    resize: { resizeState },
    machine: { controller },
    gesture: { raisedTileIdRef, setRaisedTileId, lastDragClientPointRef },
    motion: { leafWrappersRef, leafMotionRef, leafMotionFrameRef, layoutTileIdsRef, leafMotionSnapRef },
    maximize: { drawnLeafOfTile, paneRootCheckRef },
    live: { displayLayout },
    lift: { liftGeometryRef },
    held: { heldLookHandoverRef, placeHeldPane },
    layer: { placeLiftedLayer },
  } = stage;
  // Leaf motion lifecycle: one motion per renderer on the shared frame loop
  // (created in the browser only; a server render never gets here).
  React.useLayoutEffect((): (() => void) => {
    const readReducedMotion: () => boolean = readPrefersReducedMotion();
    const motion: LeafMotion = createLeafMotion({
      loop: leafMotionFrameLoop(),
      omega: leafMotionOmega,
      reducedMotion: (): boolean =>
        leafMotionSnapRef.current || readReducedMotion(),
      onWrite: (
        frames: ReadonlyArray<LeafMotionFrame>,
        tick: LeafMotionTick,
      ): void => {
        for (const frame of frames) {
          const wrapper: HTMLElement | undefined =
            leafWrappersRef.current.get(frame.id);
          if (wrapper != null) {
            writeLeafMotionFrame(wrapper, frame);
            writeGroupStripMotion(wrapper, frame);
          }
          // The dropped pane comes down once its drop settle has ended.
          if (
            !frame.moving &&
            frame.id === raisedTileIdRef.current &&
            controller.getState().drag.phase === "idle"
          ) {
            setRaisedTileId(null);
          }
        }
        reportLeafMotionProbe(tick, motion.omega);
      },
      onActiveChange: (active: boolean): void => {
        const viewport: HTMLDivElement | null = viewportRef.current;
        if (viewport == null) {
          return;
        }
        if (active) {
          viewport.setAttribute(LEAF_MOTION_ACTIVE_ATTR, "");
        } else {
          viewport.removeAttribute(LEAF_MOTION_ACTIVE_ATTR);
        }
      },
    });
    leafMotionRef.current = motion;
    return (): void => {
      motion.dispose();
      if (leafMotionRef.current === motion) {
        leafMotionRef.current = null;
      }
      for (const wrapper of leafWrappersRef.current.values()) {
        clearLeafMotion(wrapper);
      }
      leafWrappersRef.current = new Map<string, HTMLElement>();
      leafMotionFrameRef.current = null;
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the viewport node is read at unmount on purpose: the mark comes off the node shown then
      viewportRef.current?.removeAttribute(LEAF_MOTION_ACTIVE_ATTR);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Every layout change glides. After EVERY commit (layout effect, before
  // paint) each shown leaf's LAYOUT rect — from offset geometry, so a glide in
  // flight never leaks into it — becomes its target: a known leaf launches from
  // where it is drawn, a new one appears there (popping in when it opened into
  // an existing layout), a leaf under an active divider drag is held 1:1, a
  // lifted pane is held where the pointer is, and a renderer the host resized
  // snaps everything. A container that moved within the root (the renderer's
  // own tab strip shown or hidden) first carries every leaf into the new frame,
  // so each stays where it is on screen and glides on from there. `flush()`
  // draws the leaves before this paint, so the new layout never shows for a
  // frame before the glide starts. It runs after every commit on purpose; its
  // state update is guarded.
  React.useLayoutEffect((): void => {
    const motion: LeafMotion | null = leafMotionRef.current;
    const container: HTMLDivElement | null = viewportRef.current;
    if (motion == null || container == null) {
      return;
    }
    motion.configure({ omega: leafMotionOmega });
    // The arrival commit opens the unpainted window (it runs every commit).
    if (workspaceArrival != null && workspaceArrival !== seenArrivalRef.current) {
      seenArrivalRef.current = workspaceArrival;
      unpaintedArrival.begin();
    }
    const previousFrame: LeafFrameGeometry | null = leafMotionFrameRef.current;
    const frame: LeafFrameGeometry = measureLeafFrame(container, rootRef.current);
    const change: LeafFrameChange = leafFrameChange(
      previousFrame,
      frame,
      unpaintedArrival.isOpen(),
    );
    leafMotionFrameRef.current = frame;
    const resized: boolean = change.snap;
    // The frame moves first: every rect given below is in the new frame. The
    // handover was captured in the old one (the lifted pane is placed below,
    // in the new one).
    if (change.moveX !== 0 || change.moveY !== 0) {
      motion.rebase(change.moveX, change.moveY);
      const handover = heldLookHandoverRef.current;
      if (handover.tileId != null) {
        handover.rect.x -= change.moveX;
        handover.rect.y -= change.moveY;
      }
    }
    const held: boolean = resizeState != null;
    const previousWrappers: Map<string, HTMLElement> = leafWrappersRef.current;
    const wrappers: Map<string, HTMLElement> = new Map<string, HTMLElement>();
    for (const element of Array.from(
      container.querySelectorAll<HTMLElement>("[data-hpt-leaf]"),
    )) {
      // A workspace-transition snapshot (a clone of the old view inside the
      // viewport) is a picture, not panes.
      if (element.closest(`[${WORKSPACE_TRANSITION_LAYER_ATTR}]`) != null) {
        continue;
      }
      // A place the frame does not draw (behind a maximized pane, an inactive
      // tab) is not a leaf the motion moves: it shows up as new when drawn.
      if (element.closest(`[${UNDRAWN_PLACE_ATTRIBUTE}]`) != null) {
        continue;
      }
      const leafId: string | null = element.getAttribute("data-hpt-leaf");
      if (leafId != null && !wrappers.has(leafId)) {
        wrappers.set(leafId, element);
      }
    }
    // Development only: a custom pane whose root the renderer can't find
    // warns once (see `reviewPaneRoots`). The same walk, no second query.
    if (renderTile != null && isDevelopment()) {
      reviewPaneRoots(paneRootCheckRef.current, wrappers, drawnLeafOfTile);
    }
    // A wrapper element now showing another leaf (or gone) drops what was
    // drawn on it for the previous one.
    for (const [leafId, element] of previousWrappers) {
      if (wrappers.get(leafId) !== element) {
        clearLeafMotion(element);
      }
    }
    leafWrappersRef.current = wrappers;
    const firstSync: boolean = previousFrame == null;
    let anyKnownStays: boolean = false;
    for (const leafId of wrappers.keys()) {
      if (motion.has(leafId)) {
        anyKnownStays = true;
        break;
      }
    }
    const layoutHeldBefore: ReadonlySet<string> = layoutTileIdsRef.current.ids;
    if (layoutTileIdsRef.current.layout !== displayLayout) {
      layoutTileIdsRef.current = {
        layout: displayLayout,
        ids: new Set<string>(
          leavesOfNode(displayLayout).map((node: TilingLeafNode): string => node.tileId),
        ),
      };
    }
    const seen: Set<string> = new Set<string>();
    for (const [leafId, element] of wrappers) {
      // The lifted pane's fixed layer is laid out at its lift rect; offset
      // geometry cannot see through `position: fixed`, so that rect is read
      // from the lift, not measured.
      const liftedRect: TilingRect | null =
        element.closest("[data-hpt-lifted]") != null
          ? (liftGeometryRef.current?.leafRect ?? null)
          : null;
      if (liftedRect != null) {
        placeLiftedLayer();
      }
      const rect = liftedRect ?? measureLeafLayoutRect(element, container);
      if (rect == null) {
        continue;
      }
      seen.add(leafId);
      const known: boolean = motion.has(leafId);
      if (liftedRect != null) {
        // The lifted pane: laid out where it was picked up, drawn where the
        // pointer holds it (or settling toward it in the snap preview).
        if (!known) {
          motion.jump(leafId, rect);
        }
        const pointer: DragMachinePoint | null = lastDragClientPointRef.current;
        if (pointer != null) {
          placeHeldPane(pointer, false);
        }
      } else if (held) {
        motion.hold(leafId, rect);
      } else if (!known || firstSync || resized) {
        // A first mount, a resize and a new pane jump. A pane jumped and not
        // yet seen on a frame (a workspace arrival included) jumps again on
        // its next target: the leaf motion never glides from a rect no frame
        // showed.
        motion.jump(leafId, rect);
        // A leaf that opens into a layout that stays pops in; a whole new set
        // (first mount, a workspace switch) just appears, a pane moved in with
        // the switch included: before the arrival's first paint nothing pops in.
        // A pane the layout already held and did not draw (behind a maximized
        // pane, an inactive tab) did not open: it comes back at its place and
        // size at once, so a restore never draws a pane under its floor.
        if (
          !known &&
          !firstSync &&
          anyKnownStays &&
          !unpaintedArrival.isOpen() &&
          !layoutHeldBefore.has(leafId)
        ) {
          motion.open(leafId);
        }
      } else {
        // A pane that leaves the lifted wrapper (a drop, a cancel, a snap into
        // a slot) lands from its look: drawn where it was seen, at the look's
        // scale and opacity, which settle back to full and solid together
        // with its glide into place. (A fold is already in its drawn rect.)
        const handover = heldLookHandoverRef.current;
        if (handover.tileId === leafId) {
          handover.tileId = null;
          if (handover.scale !== 1 || handover.opacity !== 1) {
            motion.handover(leafId, handover.rect, {
              scale: handover.scale,
              opacity: handover.opacity,
            });
          }
        }
        motion.target(leafId, rect);
      }
    }
    // Nothing is lifted any more: a handover not taken above (the pane left the
    // tree another way, a claimed external drop, or came back by a jump) must
    // not wait for a later layout change of the same id.
    if (liftGeometryRef.current == null) {
      heldLookHandoverRef.current.tileId = null;
    }
    motion.retain(seen);
    motion.flush();
    // A drop that needed no settle (already in place, or snapping under
    // reduced motion) brings the raised pane down right away.
    const raised: string | null = raisedTileIdRef.current;
    if (
      raised != null &&
      controller.getState().drag.phase === "idle" &&
      motion.frame(raised)?.moving !== true
    ) {
      setRaisedTileId(null);
    }
  });
}
