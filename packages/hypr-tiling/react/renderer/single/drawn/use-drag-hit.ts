import * as React from "react";
import {
  type DragMachinePoint,
  type DragSubject,
  isCommittableTarget,
  resolveDragLandingLeafId,
} from "../../../../engine/drag-machine";
import type { TilingDropIntentState as TilingDropState } from "../../../../engine/drop-intent-resolver";
import type { SplitFoldGeometry, TilingBasis, TilingDrag } from "@n-uf/placement/tiling";
import type { FrozenTileSizingMap } from "../../../../engine/least-size";
import {
  deriveDropPreviewTree,
  type TilingDragPartGeometry,
  type TilingDragTree,
  tilingStillTiles,
} from "../../../../engine/tiling-drag-tree";
import { findLeafById } from "../../../../engine/state";
import type { TilingLayoutNode, TilingLeafDropZone, TilingPaneFootprint } from "../../../types";
import type { ViewportClientFrame } from "../../../viewport-frame";
import { carriedArrivalFoldOrder, nextDragHitSession } from "../../drag-hit-session";
import type { DragHitHold, DragLift } from "../../drag-hit-hold";
import type { DragHitInputs, DragHitSession } from "../../drag-hit-types";
import { measureDragPartGeometry } from "../../drag-part-geometry";
import { drawnRailElementOf, railScrollOffsetOf } from "../../drag-spine-rail";
import { type MirroredRef, useMirroredState } from "../../../use-mirrored-state";
import type { InteractionState } from "../interaction/use-interaction-state";
import type { FoldFocus } from "./use-fold-focus";
import type { PaneTabs } from "./use-pane-tabs";

/** The drag's hit, built once at the lift, and what it holds now. */
export interface DragHit {
  readonly landingLeafId: string | null;
  readonly isLiveDragging: boolean;
  readonly dragSourceTileId: string | null;
  readonly committableDropState: TilingDropState | null;
  readonly dragHitBasis: TilingBasis;
  readonly dragHitInputs: DragHitInputs;
  readonly carriedArrivalRef: React.RefObject<{ readonly anchor: TilingPaneFootprint; readonly tiles: ReadonlyArray<string> } | null>;
  readonly dragHit: DragHitHold | null;
  readonly setDragHit: (next: DragHitHold | null) => void;
  readonly dragHitRef: MirroredRef<DragHitHold | null>;
  readonly ensureDragHit: (sourceLeafId: string, subject: DragSubject | undefined, anchor: TilingPaneFootprint | null) => DragHitSession | null;
  readonly readSpineAgain: () => void;
  readonly dragHitNow: DragHitSession | null;
  readonly drawnTileSizing: FrozenTileSizingMap | undefined;
  readonly dragLift: DragLift | null;
  readonly dragStill: (tile: string) => boolean;
  readonly projectedDropLayout: TilingLayoutNode | null;
  readonly dragHomeHeld: boolean;
  readonly liveDragHit: DragHitSession | null;
  readonly liveTilingDrag: TilingDrag<TilingDragTree, string> | null;
}

export function useDragHit(stage: InteractionState & {
  readonly folds: FoldFocus;
  readonly tabs: PaneTabs;
}): DragHit {
  const {
    props: { layout, config, dragPreview, dragPreviewMakesRoom },
    gates: { interactionCapabilities },
    size: { viewportSize, activeTileSizing },
    switches: { rearrangeGatedLeafIds, liveDragModeEnabled, isGroupingEnabled },
    elements: { viewportRef, measurementPort },
    machine: { controller, dragState, viewportClientFrame },
    gesture: { lastDragClientPointRef, pressHandleRef },
    activity: { dragSourceLeafId, dragSubject, dropState, presentationSourceLeafId, presentationDropState },
    folds: { drawnFoldOrder },
    tabs: { leafFootprintsById },
  } = stage;
  // TRUE live reflow: in live mode the rendered tree IS the derived candidate
  // tree (the destination physically reorganizes to the post-drop result), NOT a
  // frozen tree with a projected shadow. Recomputed only when the resolved
  // (target leaf, zone, action) triple changes — always from the ORIGINAL prop
  // `layout`, so zone jitter cannot accumulate and the committed tree equals the
  // last candidate (no release-time jump). Preview mode keeps the prop layout and
  // paints the projected overlays on top (System A/B). See drag-machine.ts.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- removing it changes the built output; it goes with its comment in its own change
  const resolvedTargetLeafId: string | null =
    presentationDropState?.leafId ?? null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- as above
  const resolvedTargetZone: TilingLeafDropZone | null =
    presentationDropState?.zone ?? null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- as above
  const resolvedTargetAction: TilingDropState["action"] | null =
    presentationDropState?.action ?? null;
  // The leaf whose slot the dragged pane lands in for the resolved target (the
  // target leaf for a swap / group-merge, the source leaf for an edge-insert).
  const landingLeafId: string | null = resolveDragLandingLeafId(
    presentationSourceLeafId,
    presentationDropState,
    dragSubject,
  );
  // ── The held drag (live mode) ────────────────────────────────────────────
  // Past the pickup threshold the REAL pane is lifted and drawn where the
  // pointer holds it, in a wrapper of its own laid out where it was picked up.
  // While the pointer is over its home (its place at the lift), its place is
  // open and every other pane is where it was; elsewhere the others close the
  // gap (the tree without it), and give the room back whenever the pointer
  // comes back home. The drop preview decides what else moves:
  // - "indicator": a drop indicator marks the exact rect the pane will land
  //   in; with `dragPreviewMakesRoom` the others also make room there (the
  //   tree with the pane in that slot, its place kept empty).
  // - "snap": once the pointer is well inside a landing slot the pane itself
  //   settles into it and the others make room; it stays there while the
  //   pointer is in that slot and the drop under it is the same.
  const isLiveDragging: boolean =
    liveDragModeEnabled && dragState.phase === "dragging";
  const dragSourceTileId: string | null =
    dragSourceLeafId == null
      ? null
      : (findLeafById(layout, dragSourceLeafId)?.tileId ?? null);
  const committableDropState: TilingDropState | null =
    dropState != null &&
    dragSourceLeafId != null &&
    isCommittableTarget(dropState, dragSourceLeafId)
      ? dropState
      : null;
  const isSnapPreview: boolean = dragPreview === "snap";
  // ── The drag's hit (`@n-uf/placement/tiling`'s `tilingDrag(...).hit`) ──────
  // Built ONCE at the lift, on one layout fixed for the whole drag: the lift
  // for the indicator (it marks places over the layout as it was, the pane's
  // place open), the base for snap to slot and `dragPreviewMakesRoom` (they
  // draw the held place landed). Its parts (group tab strips, host drop
  // elements) are declared geometry, measured once here from the DOM as it
  // stands at the lift; nothing is measured again during the drag. Each
  // pointer sample goes through motion's drag intent with the hit's own
  // options, and the hit reads the frame back: the held place (home
  // included), the refused one, and the indicator's mark.
  const dragHitBasis: TilingBasis =
    liveDragModeEnabled && (isSnapPreview || dragPreviewMakesRoom) ? "base" : "lift";
  // Each rail's scroll offset as drawn now (0 where it does not scroll): the
  // drag's hit reads it at every read, for the rails of the frame drawn for the
  // hold (the lift, the base or `after(held)`), keyed by the fold's `id`, so a
  // point over a scrolled rail names the pane drawn there.
  const readRailOffset = React.useCallback(
    (rail: SplitFoldGeometry<string>): number => {
      const element: HTMLElement | null = rail.id == null ? null : drawnRailElementOf(viewportRef.current, rail.id);
      return element == null ? 0 : railScrollOffsetOf(element, rail.axis);
    },
    [viewportRef],
  );
  // This render's inputs: the render checks the hit against them, and a pointer
  // event's `ensureDragHit` (the committed render's, through
  // `controllerHostRef`) builds it from them.
  const dragHitInputs: DragHitInputs = React.useMemo(
    (): DragHitInputs => ({
      layout,
      config,
      tiles: activeTileSizing,
      width: viewportSize.width,
      height: viewportSize.height,
      basis: dragHitBasis,
      preview: dragPreview,
      geometry: interactionCapabilities.dropHitZoneGeometry,
      gated: rearrangeGatedLeafIds,
      grouping: isGroupingEnabled,
      groupOnDrop: interactionCapabilities.grouping.groupOnDrop,
      footprints: leafFootprintsById,
      foldOrder: drawnFoldOrder,
    }),
    [
      activeTileSizing,
      interactionCapabilities.grouping.groupOnDrop,
      layout,
      config,
      viewportSize.width,
      viewportSize.height,
      dragHitBasis,
      dragPreview,
      interactionCapabilities.dropHitZoneGeometry,
      rearrangeGatedLeafIds,
      isGroupingEnabled,
      leafFootprintsById,
      drawnFoldOrder,
    ],
  );
  // A pane carried in on a spring-loaded tab: the lift its rearm started (its
  // anchor) and the tiles it carries. That lift is laid out Open first.
  const carriedArrivalRef = React.useRef<{ readonly anchor: TilingPaneFootprint; readonly tiles: ReadonlyArray<string> } | null>(null);
  // The drag's hit session with its lift: state the render draws from, and a
  // mirror the pointer handlers build on. A handler sets it only when another
  // session comes (a lift, a rearm, a rebuild on a new tree, size or config),
  // never per pointer sample: a sample is read by the session in place.
  const [dragHit, setDragHit, dragHitRef] = useMirroredState<DragHitHold | null>(null);
  // The machine's anchor of the lift running now (`null` with none): a session
  // built at another lift (an earlier drag, or this one before a rearm) is not
  // this lift's.
  const dragAnchor: TilingPaneFootprint | null = dragState.phase === "dragging" ? dragState.anchorFootprint : null;
  const ensureDragHit = (
    sourceLeafId: string,
    subject: DragSubject | undefined,
    anchor: TilingPaneFootprint | null,
  ): DragHitSession | null => {
    // A pickup lifts the layout as drawn; a pane carried in lifts Open first.
    // The hit reads each rail's offset as drawn, at every read.
    const carried = carriedArrivalRef.current;
    const arrival: boolean = carried != null && anchor != null && carried.anchor === anchor;
    const inputs: DragHitInputs = {
      ...dragHitInputs,
      railOffset: readRailOffset,
      ...(arrival && carried != null
        ? {
            carried: carried.tiles,
            ...(config.fold ? { foldOrder: carriedArrivalFoldOrder(dragHitInputs, sourceLeafId, subject, carried.tiles) } : {}),
          }
        : {}),
    };
    const mirrored: DragHitHold | null = dragHitRef.current;
    const known: DragHitHold | null = anchor == null || mirrored?.lift.anchor === anchor ? mirrored : null;
    let lift: DragLift | null = known?.lift ?? null;
    const session: DragHitSession | null = nextDragHitSession(
      known?.session ?? null,
      inputs,
      sourceLeafId,
      subject,
      (): TilingDragPartGeometry => {
        // A new lift: measured now, with its parts, and kept for the whole lift.
        const frame: ViewportClientFrame = viewportClientFrame();
        lift = { anchor, frame, handle: pressHandleRef.current?.rect ?? null };
        return inputs.grouping ? measureDragPartGeometry(measurementPort, inputs, frame) : {};
      },
    );
    if (session !== (known?.session ?? null)) {
      setDragHit(session == null || lift == null ? null : { session, lift });
    }
    return session;
  };
  // The drag's hit and its lift as this render draws them: the lift's session,
  // checked against this render's inputs (rebuilt on a new tree, size or
  // config, from the lift's part measures: nothing is measured here). While a
  // drop settles, the session it was drawn with, kept until idle.
  const dragHitShown: DragHitHold | null = React.useMemo((): DragHitHold | null => {
    if (dragState.phase === "settling") {
      return dragHit;
    }
    if (dragAnchor == null || dragSourceLeafId == null || dragHit == null || dragHit.lift.anchor !== dragAnchor) {
      return null;
    }
    const unbuilt: { another: boolean } = { another: false };
    const session: DragHitSession | null = nextDragHitSession(
      dragHit.session,
      dragHitInputs,
      dragSourceLeafId,
      dragSubject,
      (): TilingDragPartGeometry => {
        // Another source or subject: not this session's drag, built by the layout effect below.
        unbuilt.another = true;
        return dragHit.session.parts;
      },
    );
    if (unbuilt.another || session == null) {
      return null;
    }
    return session === dragHit.session ? dragHit : { session, lift: dragHit.lift };
  }, [dragAnchor, dragHit, dragHitInputs, dragSourceLeafId, dragState.phase, dragSubject]);
  /** One more read at the pointer where it is now (after an open, a rebuild or a rail step). */
  const readSpineAgain = (): void => {
    const client: DragMachinePoint | null = lastDragClientPointRef.current;
    if (client != null) {
      controller.input.processPointerSample(client);
    }
  };
  // What the render drew becomes the drag's: a session it rebuilt is set once
  // (the next sample builds on it, not again on the old one) and read at once
  // at the last pointer point, as an open is, so the frame painted is the one
  // of its first read, not the old session's hold; a lift no handler built a
  // session for (one that resolves no target) gets one here, measured before
  // paint.
  React.useLayoutEffect((): void => {
    if (dragAnchor == null || dragSourceLeafId == null) {
      return;
    }
    if (dragHitShown == null) {
      ensureDragHit(dragSourceLeafId, dragSubject, dragAnchor);
    } else if (dragHitShown !== dragHit && dragHitRef.current === dragHit) {
      setDragHit(dragHitShown);
      readSpineAgain();
    }
  });
  const dragHitNow: DragHitSession | null = dragHitShown?.session ?? null;
  // While a drag is in flight (or settling its commit), drawn geometry uses
  // the session's lift-frozen tile sizing snapshot so shown always equals
  // landed; at rest it immediately reads the latest active-layout live sizing.
  const drawnTileSizing: FrozenTileSizingMap | undefined =
    dragHitNow != null ? dragHitNow.tiles : activeTileSizing;
  // The lift the hit was built at: where the lifted wrapper is laid out and whether it draws a title bar.
  const dragLift: DragLift | null = dragHitShown?.lift ?? null;
  // The still panes, for a commit tree made without the drag's own drag.
  const dragStill: (tile: string) => boolean = tilingStillTiles(layout, rearrangeGatedLeafIds);
  // The preview overlays draw the tree a release commits: for a held place, the
  // hit's `after(place).tree` from the very drag the commit takes it from.
  const projectedDropLayout: TilingLayoutNode | null = React.useMemo(
    (): TilingLayoutNode | null =>
      deriveDropPreviewTree({
        layout,
        sourceLeafId: dragSourceLeafId,
        target: dropState,
        subject: dragSubject,
        container: viewportSize,
        config,
        tiles: drawnTileSizing,
        drag: dragHitNow?.drag ?? null,
        still: dragStill,
      }),
    // `dragStill` follows `layout` and the gated leaves, which key it here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dragSourceLeafId, dragSubject, dropState, layout, viewportSize, config, drawnTileSizing, dragHitNow, rearrangeGatedLeafIds],
  );
  // While the hit holds home (the pane's place at the lift, or a place whose
  // release gives the lift back), the layout is the one at the lift.
  const dragHomeHeld: boolean =
    isLiveDragging && dragState.phase === "dragging" && dragState.atHome;
  // The drag as placement's `tilingDrag` lays it out, over hypr-tiling's own
  // tree adapter: the hit's, fixed for the drag.
  const liveDragHit: DragHitSession | null = isLiveDragging && dragSourceLeafId != null ? dragHitNow : null;
  const liveTilingDrag: TilingDrag<TilingDragTree, string> | null = liveDragHit?.drag ?? null;
  return {
    landingLeafId, isLiveDragging, dragSourceTileId, committableDropState, dragHitBasis, dragHitInputs,
    carriedArrivalRef, dragHit, setDragHit, dragHitRef, ensureDragHit, readSpineAgain, dragHitNow,
    drawnTileSizing, dragLift, dragStill, projectedDropLayout, dragHomeHeld, liveDragHit, liveTilingDrag,
  };
}
