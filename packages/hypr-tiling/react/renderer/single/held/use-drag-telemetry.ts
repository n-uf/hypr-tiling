import * as React from "react";
import { resolveProjectedLandingOverlays } from "../../../../engine/drag-landing";
import type { TilingDropIntentHitZoneDiagnostics } from "../../../../engine/drop-intent-resolver";
import type { TilingDrag, TilingHit } from "@n-uf/placement/tiling";
import {
  createLayoutTilingDrag,
  type TilingDragTree,
  tilingDragZoneRefusals,
  tilingHitPaneCenter,
} from "../../../../engine/tiling-drag-tree";
import type {
  TilingPaneFootprint,
  TilingPaneHitZoneCandidateDebugState,
  TilingPaneHitZoneOverlayDebugState,
  TilingProjectedLandingOverlay,
} from "../../../types";
import { debugHitZoneDiagnostics } from "../../drag-hit-read";
import { currentGeometryConfig, dragHitOptions } from "../../drag-hit-session";
import type { DragHitSession } from "../../drag-hit-types";
import { buildDraggingLiveHitLogState, toDropIntentDebugState } from "../../live-hit-log";
import type { DrawnLayout } from "../drawn/use-drawn-layout";

/** The projected landing overlays, the hit-zone debug state, and the reports of both. */
export interface DragTelemetry {
  readonly projectedLandingOverlays: ReadonlyArray<TilingProjectedLandingOverlay>;
  readonly paneHitZoneDebugByLeafId: ReadonlyMap<
      string,
      TilingPaneHitZoneOverlayDebugState
    >;
}

export function useDragTelemetry(stage: DrawnLayout): DragTelemetry {
  const {
    props: {
      layout, config, onProjectedOverlayCountChange, showPaneHitZones, paneHitZoneSourceLeafId,
      onDropIntentChange, onLiveHitLogChange,
    },
    gates: { interactionCapabilities },
    size: { viewportSize },
    switches: { isRearrangeEnabled, rearrangeGatedLeafIds },
    elements: { viewportRef },
    machine: { dragState },
    activity: { dragSourceLeafId, dragSubject, dropState },
    slices: { leafIds },
    maximize: { activeFocusedLeafId },
    tabs: { leafFootprintsById },
    hit: { landingLeafId, dragHitNow, drawnTileSizing, projectedDropLayout },
  } = stage;
  const projectedLandingOverlays: ReadonlyArray<TilingProjectedLandingOverlay> =
    React.useMemo(
      (): ReadonlyArray<TilingProjectedLandingOverlay> =>
        resolveProjectedLandingOverlays(
          layout,
          projectedDropLayout,
          dragSourceLeafId,
          dropState,
          viewportSize.width,
          viewportSize.height,
          config,
          drawnTileSizing,
        ),
      [
        config,
        dragSourceLeafId,
        drawnTileSizing,
        dropState,
        layout,
        projectedDropLayout,
        viewportSize.height,
        viewportSize.width,
      ],
    );
  const paneHitZoneDebugByLeafId: ReadonlyMap<
    string,
    TilingPaneHitZoneOverlayDebugState
  > = React.useMemo((): ReadonlyMap<
    string,
    TilingPaneHitZoneOverlayDebugState
  > => {
    if (!showPaneHitZones || !isRearrangeEnabled) {
      return new Map<string, TilingPaneHitZoneOverlayDebugState>();
    }
    const hitZoneSourceLeafId: string | null =
      dragSourceLeafId ??
      paneHitZoneSourceLeafId ??
      activeFocusedLeafId ??
      null;
    const hitZoneByLeafId: Map<string, TilingPaneHitZoneOverlayDebugState> =
      new Map<string, TilingPaneHitZoneOverlayDebugState>();
    // Which places take a drop is the drag's own rule (`after(place).refusal`).
    const debugDrag: TilingDrag<TilingDragTree, string> | null =
      hitZoneSourceLeafId == null
        ? null
        : createLayoutTilingDrag({
            layout,
            sourceLeafId: hitZoneSourceLeafId,
            subject: dragSubject,
            container: viewportSize,
            config,
            tiles: drawnTileSizing,
          });
    // The zones are the hit's, on the layout drawn here (the lift): the drag's own while it marks on it, else one
    // built for this source.
    const session: DragHitSession | null = dragHitNow;
    const debugHit: TilingHit<TilingDragTree, string> | null =
      session != null && session.sourceLeafId === hitZoneSourceLeafId && session.basis === "lift" && session.layout === layout
        ? session.hit
        : (debugDrag?.hit("lift", dragHitOptions(interactionCapabilities.dropHitZoneGeometry)) ?? null);
    for (const leafId of leafIds) {
      // A statically-gated leaf is not a drop participant — no hit zones for it.
      if (rearrangeGatedLeafIds.has(leafId)) {
        continue;
      }
      const targetFootprint: TilingPaneFootprint | undefined =
        leafFootprintsById.get(leafId);
      if (targetFootprint == null) {
        continue;
      }
      const hitZoneDiagnostics: TilingDropIntentHitZoneDiagnostics =
        debugHitZoneDiagnostics(
          { width: targetFootprint.width, height: targetFootprint.height },
          currentGeometryConfig(interactionCapabilities.dropHitZoneGeometry),
          tilingDragZoneRefusals(debugDrag, leafId),
          debugHit == null ? null : tilingHitPaneCenter(debugHit, { x: targetFootprint.left, y: targetFootprint.top, width: targetFootprint.width, height: targetFootprint.height }),
        );
      const inset = hitZoneDiagnostics.geometry;
      const edgeCandidates: ReadonlyArray<TilingPaneHitZoneCandidateDebugState> =
        hitZoneDiagnostics.edgeZones.map(
          (edgeZoneDiagnostic): TilingPaneHitZoneCandidateDebugState => ({
            zone: edgeZoneDiagnostic.zone,
            isValid: edgeZoneDiagnostic.isValid,
            rejectionReason: edgeZoneDiagnostic.rejectionReason,
          }),
        );
      const centerIsValid: boolean =
        hitZoneSourceLeafId == null || hitZoneSourceLeafId !== leafId;
      hitZoneByLeafId.set(leafId, {
        leafId,
        dragSourceLeafId: hitZoneSourceLeafId,
        centerRatio: hitZoneDiagnostics.centerRatio,
        centerRatioX: hitZoneDiagnostics.centerRatioX,
        centerRatioY: hitZoneDiagnostics.centerRatioY,
        centerRectWidthPx: hitZoneDiagnostics.centerRectWidthPx,
        centerRectHeightPx: hitZoneDiagnostics.centerRectHeightPx,
        ...(inset.width > 0 && inset.height > 0
          ? {
              centerInsetPercent: {
                left: (inset.centerLeftPx / inset.width) * 100,
                top: (inset.centerTopPx / inset.height) * 100,
                right: ((inset.width - inset.centerRightPx) / inset.width) * 100,
                bottom: ((inset.height - inset.centerBottomPx) / inset.height) * 100,
              },
            }
          : {}),
        centerIsValid,
        centerBlockedReason: centerIsValid
          ? null
          : `center swap blocked: same source and target leaf (${hitZoneSourceLeafId})`,
        edgeCandidates,
      });
    }
    return hitZoneByLeafId;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- viewportSize is passed whole but changes only with its width and height, which are listed
  }, [
    activeFocusedLeafId,
    config,
    dragHitNow,
    dragSourceLeafId,
    dragSubject,
    drawnTileSizing,
    interactionCapabilities.dropHitZoneGeometry,
    isRearrangeEnabled,
    layout,
    leafFootprintsById,
    leafIds,
    paneHitZoneSourceLeafId,
    rearrangeGatedLeafIds,
    showPaneHitZones,
    viewportSize.height,
    viewportSize.width,
  ]);
  React.useEffect((): void => {
    onProjectedOverlayCountChange?.(projectedLandingOverlays.length);
  }, [onProjectedOverlayCountChange, projectedLandingOverlays.length]);
  React.useEffect((): void => {
    if (dragSourceLeafId == null || dropState == null) {
      onDropIntentChange?.(null);
      return;
    }
    onDropIntentChange?.(toDropIntentDebugState(dropState));
  }, [dragSourceLeafId, dropState, onDropIntentChange]);

  React.useEffect((): void => {
    if (dragState.phase !== "dragging" || dragSourceLeafId == null) {
      return;
    }
    onLiveHitLogChange?.(
      buildDraggingLiveHitLogState({
        dragState,
        dropState,
        dragSourceLeafId,
        landingLeafId,
        leafFootprintsById,
        viewportElement: viewportRef.current,
      }),
    );
  }, [
    dragSourceLeafId,
    landingLeafId,
    dragState,
    dropState,
    leafFootprintsById,
    onLiveHitLogChange,
    viewportRef,
  ]);

  React.useEffect((): (() => void) => {
    return (): void => {
      onLiveHitLogChange?.(null);
    };
  }, [onLiveHitLogChange]);
  return { projectedLandingOverlays, paneHitZoneDebugByLeafId };
}
