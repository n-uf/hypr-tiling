import * as React from "react";
import {
  LAYOUT_FILL_SLACK_TOLERANCE_PX,
  LAYOUT_RECONCILE_IDLE_MS,
  layoutCoversExpectedTiles,
  measureLayoutFillSlackPx,
  normalizeLayout,
} from "../../../../engine/layout-normalize";
import { layoutsEqual } from "../../../../engine/workspace-set";
import type { TilingLayoutNode } from "../../../types";
import type { HeldAndMoving } from "../held/use-held-and-moving";

/** Reconciles the layout with its container once edits go idle. */
export interface IdleSettle {
  readonly cancelLayoutIdleSettle: () => void;
  readonly armLayoutIdleSettle: () => void;
}

export function useIdleSettle(stage: HeldAndMoving): IdleSettle {
  const {
    props: { layout, config },
    requests: { frameLoop, requested, committedLayoutRef },
    host: { commitLayoutChange },
    size: { viewportSize, activeTileSizingRef },
    resize: {
      resizeState, configRef, expectedTileIds, expectedTileIdsRef, viewportSizeRef, pendingResizeRatioRef,
      resizeRafHandleRef, layoutIdleSettleHandleRef, isLayoutIdleSettleOwedRef, resizeStateRef,
    },
    machine: { dragState },
  } = stage;
  const cancelLayoutIdleSettle = React.useCallback((): void => {
    isLayoutIdleSettleOwedRef.current = false;
    if (layoutIdleSettleHandleRef.current != null) {
      frameLoop.clearTimer(layoutIdleSettleHandleRef.current);
      layoutIdleSettleHandleRef.current = null;
    }
  }, [frameLoop, isLayoutIdleSettleOwedRef, layoutIdleSettleHandleRef]);

  /**
   * Commit-time layout reconciliation — demote unfit pins, clamp ratios, ensure
   * panes+gutters fill the viewport. Emits through `commitLayoutChange` only
   * when the tree actually changes (idempotent when already reconciled) so a
   * normalize-time collapse flip still surfaces via `onPaneCollapsedChange`.
   */
  const commitNormalizedLayout = React.useCallback(
    (tree: TilingLayoutNode): TilingLayoutNode => {
      const normalized: TilingLayoutNode = normalizeLayout(tree, {
        containerWidthPx: viewportSizeRef.current.width,
        containerHeightPx: viewportSizeRef.current.height,
        config: configRef.current,
        expectedTileIds: expectedTileIdsRef.current,
        tiles: activeTileSizingRef.current,
      });
      if (normalized !== tree) {
        commitLayoutChange(normalized);
      }
      return normalized;
    },
    [activeTileSizingRef, commitLayoutChange, configRef, expectedTileIdsRef, viewportSizeRef],
  );

  const armLayoutIdleSettle = React.useCallback((): void => {
    cancelLayoutIdleSettle();
    layoutIdleSettleHandleRef.current = frameLoop.setTimer(
      (): void => {
        layoutIdleSettleHandleRef.current = null;
        // Skip while a resize gesture is live — commit-time normalize on pointerup
        // is authoritative; idle settle is the belt-and-suspenders path.
        if (
          resizeStateRef.current != null ||
          resizeRafHandleRef.current != null ||
          pendingResizeRatioRef.current != null
        ) {
          return;
        }
        // The layout the host holds, not one a handler asked for: a layout the
        // host ignored is not sent again. And only once the host holds what was
        // last reported: a host that has not applied it yet (it commits later
        // than the idle time) holds an older layout, and a normalize of that
        // would be reported over the newer edit. The settle is then owed: the
        // effect below arms it again when the host holds the report.
        const lastReported: TilingLayoutNode | null = requested.lastReportedLayout();
        if (lastReported != null && !layoutsEqual(lastReported, committedLayoutRef.current)) {
          isLayoutIdleSettleOwedRef.current = true;
          return;
        }
        commitNormalizedLayout(committedLayoutRef.current);
      },
      LAYOUT_RECONCILE_IDLE_MS,
    );
  }, [
    cancelLayoutIdleSettle,
    commitNormalizedLayout,
    committedLayoutRef,
    frameLoop,
    requested,
    resizeStateRef,
    isLayoutIdleSettleOwedRef,
    layoutIdleSettleHandleRef,
    pendingResizeRatioRef,
    resizeRafHandleRef,
  ]);

  // A host that held the last report only after the idle time (a busy page is
  // enough): its settle was skipped, and is armed again now. A host that never
  // holds it is sent nothing more.
  React.useEffect((): void => {
    if (!isLayoutIdleSettleOwedRef.current) {
      return;
    }
    const lastReported: TilingLayoutNode | null = requested.lastReportedLayout();
    if (lastReported == null || layoutsEqual(lastReported, layout)) {
      armLayoutIdleSettle();
    }
  }, [armLayoutIdleSettle, layout, requested, isLayoutIdleSettleOwedRef]);

  // Integrity settle: heal missing/duplicate host tiles and (in dev) fill-slack
  // voids so a poison controlled tree cannot stick after load or a missed commit.
  React.useEffect((): void => {
    if (viewportSize.width <= 1 || viewportSize.height <= 1) {
      return;
    }
    // Avoid fighting an in-flight resize or rearrange gesture.
    if (resizeState != null || dragState.phase !== "idle") {
      return;
    }
    const tileCoverageBroken: boolean =
      expectedTileIds.length > 0 &&
      !layoutCoversExpectedTiles(layout, expectedTileIds);
    const isDev: boolean =
      typeof process !== "undefined" &&
      process.env != null &&
      process.env.NODE_ENV !== "production";
    let fillSlackBroken: boolean = false;
    if (isDev) {
      const slackPx: number = measureLayoutFillSlackPx(layout, {
        containerWidthPx: viewportSize.width,
        containerHeightPx: viewportSize.height,
        config,
        tiles: activeTileSizingRef.current,
      });
      fillSlackBroken = slackPx >= LAYOUT_FILL_SLACK_TOLERANCE_PX;
      if (fillSlackBroken) {
        // eslint-disable-next-line no-console -- a development warning when the layout leaves slack it should fill
        console.warn(
          `[hypr-tiling] layout fill invariant violated (slack=${slackPx.toFixed(2)}px); forcing normalizeLayout`,
        );
      }
    }
    if (!tileCoverageBroken && !fillSlackBroken) {
      return;
    }
    if (tileCoverageBroken && isDev) {
      // eslint-disable-next-line no-console -- a development warning when the layout drops a host tile
      console.warn(
        "[hypr-tiling] layout tile coverage broken vs host tiles; forcing normalizeLayout",
      );
    }
    commitNormalizedLayout(layout);
  }, [
    activeTileSizingRef,
    commitNormalizedLayout,
    config,
    dragState.phase,
    expectedTileIds,
    layout,
    resizeState,
    viewportSize.height,
    viewportSize.width,
  ]);
  return { cancelLayoutIdleSettle, armLayoutIdleSettle };
}
