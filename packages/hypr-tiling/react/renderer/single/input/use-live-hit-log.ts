import * as React from "react";
import {
  type TilingDropIntentHitZoneDiagnostics,
  type TilingZoneGeometryConfig,
  toPaneLocalPoint,
} from "../../../../engine/drop-intent-resolver";
import { paneRegion, type TilingDrag } from "@n-uf/placement/tiling";
import {
  createLayoutTilingDrag,
  type TilingDragTree,
  tilingDragZoneRefusals,
  tilingHitPaneCenter,
  type TilingPaneCenterZone,
} from "../../../../engine/tiling-drag-tree";
import type { TilingDropIntentDebugState, TilingLiveHitLogState, TilingPaneFootprint } from "../../../types";
import { debugHitZoneDiagnostics } from "../../drag-hit-read";
import { currentGeometryConfig, dragHitOptions } from "../../drag-hit-session";
import { toDropIntentDebugState } from "../../live-hit-log";
import type { RendererCommands } from "../commands/use-renderer-commands";

/** The hit log of a pointer that hovers a pane. */
export interface LiveHitLog {
  readonly resolveLiveHitLogState: (event: React.SyntheticEvent<HTMLElement> & { clientX: number; clientY: number }, hoveredLeafId: string) => TilingLiveHitLogState | null;
}

export function useLiveHitLog(stage: RendererCommands): LiveHitLog {
  const {
    props: { layout, config, paneHitZoneSourceLeafId },
    gates: { interactionCapabilities },
    size: { viewportSize },
    elements: { measurementPort },
    activity: { dragSourceLeafId, dragSubject, dropState },
    maximize: { activeFocusedLeafId },
    tabs: { leafFootprintsById },
    hit: { drawnTileSizing },
  } = stage;
  const resolveLiveHitLogState = React.useCallback(
    (
      event: React.SyntheticEvent<HTMLElement> & {
        clientX: number;
        clientY: number;
      },
      hoveredLeafId: string,
    ): TilingLiveHitLogState | null => {
      const pointerX: number = event.clientX;
      const pointerY: number = event.clientY;
      const targetFootprint: TilingPaneFootprint | undefined =
        leafFootprintsById.get(hoveredLeafId);
      if (targetFootprint == null) {
        return null;
      }
      const paneRect: DOMRect = event.currentTarget.getBoundingClientRect();
      const paneLocalPoint = toPaneLocalPoint(
        { x: pointerX, y: pointerY },
        { left: paneRect.left, top: paneRect.top },
      );
      const paneSize = { width: paneRect.width, height: paneRect.height };
      const geometryConfig: TilingZoneGeometryConfig = currentGeometryConfig(
        interactionCapabilities.dropHitZoneGeometry,
      );
      const viewportRect: DOMRect | null =
        measurementPort.measureViewportRect();
      const cursorViewport = {
        x: viewportRect == null ? pointerX : pointerX - viewportRect.left,
        y: viewportRect == null ? pointerY : pointerY - viewportRect.top,
      };
      const resolverSourceLeafId: string | null =
        dragSourceLeafId ??
        paneHitZoneSourceLeafId ??
        activeFocusedLeafId ??
        null;
      const dragSourcePaneFootprint: TilingPaneFootprint | null =
        dragSourceLeafId == null
          ? null
          : (leafFootprintsById.get(dragSourceLeafId) ?? null);
      // Which regions take a drop is the drag's own rule (`after(place).refusal`).
      const resolverDrag: TilingDrag<TilingDragTree, string> | null =
        resolverSourceLeafId == null
          ? null
          : createLayoutTilingDrag({
              layout,
              sourceLeafId: resolverSourceLeafId,
              subject: dragSourceLeafId != null ? dragSubject : undefined,
              container: viewportSize,
              config,
              tiles: drawnTileSizing,
            });
      // The center as the hit has it (layout px), scaled to the pane as measured.
      const hitCenter: TilingPaneCenterZone | null =
        resolverDrag == null
          ? null
          : tilingHitPaneCenter(resolverDrag.hit("lift", dragHitOptions(interactionCapabilities.dropHitZoneGeometry)), {
              x: targetFootprint.left,
              y: targetFootprint.top,
              width: targetFootprint.width,
              height: targetFootprint.height,
            });
      const [sx, sy] = [paneSize.width / Math.max(1, targetFootprint.width), paneSize.height / Math.max(1, targetFootprint.height)];
      const hitZoneDiagnostics: TilingDropIntentHitZoneDiagnostics =
        debugHitZoneDiagnostics(
          paneSize,
          geometryConfig,
          tilingDragZoneRefusals(resolverDrag, hoveredLeafId),
          hitCenter == null
            ? null
            : { left: hitCenter.left * sx, top: hitCenter.top * sy, right: hitCenter.right * sx, bottom: hitCenter.bottom * sy },
        );
      const edgeDiagnostics: TilingLiveHitLogState["edgeDiagnostics"] =
        hitZoneDiagnostics.edgeZones.map((edgeZoneDiagnostic) => ({
          zone: edgeZoneDiagnostic.zone,
          isValid: edgeZoneDiagnostic.isValid,
          rejectionReason: edgeZoneDiagnostic.rejectionReason,
        }));
      const centerIsValid: boolean =
        resolverSourceLeafId == null || resolverSourceLeafId !== hoveredLeafId;
      const centerBlockedReason: string | null = centerIsValid
        ? null
        : `center swap blocked: same source and target leaf (${hoveredLeafId})`;

      if (
        resolverSourceLeafId == null ||
        resolverSourceLeafId === hoveredLeafId
      ) {
        return {
          hoveredLeafId,
          sourceLeafId: hoveredLeafId,
          dragSourceLeafId,
          cursorViewport,
          sourcePaneFootprint: targetFootprint,
          dragSourcePaneFootprint,
          isDragging: dragSourceLeafId != null,
          resolverZone: "none",
          centerRatio: hitZoneDiagnostics.centerRatio,
          edgeThresholdRatio: hitZoneDiagnostics.edgeThresholdRatio,
          centerRectWidthPx: hitZoneDiagnostics.centerRectWidthPx,
          centerRectHeightPx: hitZoneDiagnostics.centerRectHeightPx,
          centerIsValid,
          centerBlockedReason,
          edgeDiagnostics,
          intent: null,
        };
      }

      // The drop the drag's hit holds on this pane, when it holds one; else the
      // region under the pointer (placement's `paneRegion`, no hold).
      const region = paneRegion(
        { x: 0, y: 0, width: paneSize.width, height: paneSize.height },
        paneLocalPoint,
        null,
        { paneCenter: { width: paneSize.width, height: paneSize.height, left: hitZoneDiagnostics.geometry.centerLeftPx, top: hitZoneDiagnostics.geometry.centerTopPx, right: hitZoneDiagnostics.geometry.centerRightPx, bottom: hitZoneDiagnostics.geometry.centerBottomPx } },
      );
      const intent: TilingDropIntentDebugState | null =
        dropState != null && dropState.leafId === hoveredLeafId ? toDropIntentDebugState(dropState) : null;

      return {
        hoveredLeafId,
        sourceLeafId: hoveredLeafId,
        dragSourceLeafId,
        cursorViewport,
        sourcePaneFootprint: targetFootprint,
        dragSourcePaneFootprint,
        isDragging: dragSourceLeafId != null,
        resolverZone: intent?.zone ?? region,
        centerRatio: hitZoneDiagnostics.centerRatio,
        edgeThresholdRatio: hitZoneDiagnostics.edgeThresholdRatio,
        centerRectWidthPx: hitZoneDiagnostics.centerRectWidthPx,
        centerRectHeightPx: hitZoneDiagnostics.centerRectHeightPx,
        centerIsValid,
        centerBlockedReason,
        edgeDiagnostics,
        intent,
      };
    },
    [
      activeFocusedLeafId,
      config,
      dragSourceLeafId,
      dragSubject,
      drawnTileSizing,
      dropState,
      layout,
      leafFootprintsById,
      paneHitZoneSourceLeafId,
      viewportSize,
      measurementPort,
      interactionCapabilities.dropHitZoneGeometry,
    ],
  );
  return { resolveLiveHitLogState };
}
