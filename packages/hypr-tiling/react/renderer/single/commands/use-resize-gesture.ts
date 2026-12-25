import * as React from "react";
import { normalizeLayout } from "../../../../engine/layout-normalize";
import { updateSplitRatio } from "../../../../engine/state";
import { layoutsEqual } from "../../../../engine/workspace-set";
import type { TilingLayoutNode } from "../../../types";
import { dividerRatio } from "../../split-divider";
import type { HeldAndMoving } from "../held/use-held-and-moving";
import type { IdleSettle } from "./use-idle-settle";

/** The pointer side of a divider resize in flight. */
export function useResizeGesture(stage: HeldAndMoving & {
  readonly settle: IdleSettle;
}): void {
  const {
    requests: { frameLoop, readLayout },
    host: { commitLayoutChange },
    size: { activeTileSizingRef },
    resize: {
      resizeState, setResizeState, configRef, expectedTileIdsRef, viewportSizeRef, pendingResizeRatioRef,
      resizeRafHandleRef,
    },
    settle: { cancelLayoutIdleSettle, armLayoutIdleSettle },
  } = stage;
  React.useEffect((): (() => void) | void => {
    if (resizeState == null) {
      return;
    }

    // The last ratio this gesture reported: its end builds on it even where
    // the host has not committed that frame yet. And the tree it reported
    // with it: the end reports no tree the gesture has already told the host.
    let reportedRatio: number | null = null;
    let reportedTree: TilingLayoutNode | null = null;

    const takePendingResizeTree = (): TilingLayoutNode => {
      if (resizeRafHandleRef.current != null) {
        frameLoop.cancelFrame(resizeRafHandleRef.current);
        resizeRafHandleRef.current = null;
      }
      const pendingRatio: number | null = pendingResizeRatioRef.current;
      pendingResizeRatioRef.current = null;
      const ratio: number | null = pendingRatio ?? reportedRatio;
      if (ratio == null) {
        return readLayout();
      }
      // Apply locally so commit-time normalize sees the gesture's ratio (a
      // flushed one included) before the host renders it.
      return updateSplitRatio(readLayout(), resizeState.splitId, ratio);
    };

    const scheduleResizeRatio = (nextRatio: number): void => {
      pendingResizeRatioRef.current = nextRatio;
      if (resizeRafHandleRef.current != null) {
        return;
      }
      resizeRafHandleRef.current = frameLoop.requestFrame(
        (): void => {
          resizeRafHandleRef.current = null;
          const pendingRatio: number | null = pendingResizeRatioRef.current;
          pendingResizeRatioRef.current = null;
          if (pendingRatio == null) {
            return;
          }
          reportedRatio = pendingRatio;
          const frameTree: TilingLayoutNode = updateSplitRatio(
            readLayout(),
            resizeState.splitId,
            pendingRatio,
          );
          reportedTree = frameTree;
          commitLayoutChange(frameTree);
          armLayoutIdleSettle();
        },
      );
    };

    // A press that never moves stores nothing: the drawn ratio (which may be
    // a boundary the fold plan moved) must not replace the one the user set.
    let moved: boolean = false;

    const handlePointerMove = (event: PointerEvent): void => {
      const deltaPx: number =
        resizeState.axis === "horizontal"
          ? event.clientX - resizeState.startPointerPx
          : event.clientY - resizeState.startPointerPx;
      if (deltaPx === 0 && !moved) {
        return;
      }
      moved = true;
      const nextRatio: number = dividerRatio(
        resizeState.startRatio + deltaPx / resizeState.containerSizePx,
        resizeState.containerSizePx,
        resizeState.gapPx,
        resizeState.first,
        resizeState.second,
      );
      scheduleResizeRatio(nextRatio);
    };

    const endResize = (): void => {
      if (!moved) {
        setResizeState(null);
        return;
      }
      const flushedTree: TilingLayoutNode = takePendingResizeTree();
      // Commit-time reconciliation is mandatory on every resize end edge that
      // moved. It reports the reconciled tree unless the gesture has reported
      // that very tree: a flushed mid-frame ratio and a reconcile that changed
      // something are news; the last frame again is not (a host that clamped
      // or snapped it keeps its value, and one that applies it gets no copy).
      const normalized: TilingLayoutNode = normalizeLayout(flushedTree, {
        containerWidthPx: viewportSizeRef.current.width,
        containerHeightPx: viewportSizeRef.current.height,
        config: configRef.current,
        expectedTileIds: expectedTileIdsRef.current,
        tiles: activeTileSizingRef.current,
      });
      if (reportedTree == null || !layoutsEqual(normalized, reportedTree)) {
        commitLayoutChange(normalized);
      }
      armLayoutIdleSettle();
      setResizeState(null);
    };

    // Belt and braces next to the divider's `touch-action: none`: while the
    // resize is live a touch move never scrolls the page or a pane. Must be
    // non-passive to be allowed to cancel.
    const handleTouchMove = (event: TouchEvent): void => {
      if (event.cancelable) {
        event.preventDefault();
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("pointerup", endResize);
    window.addEventListener("pointercancel", endResize);
    window.addEventListener("lostpointercapture", endResize);

    return (): void => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("pointerup", endResize);
      window.removeEventListener("pointercancel", endResize);
      window.removeEventListener("lostpointercapture", endResize);
      // Effect cleanup must NOT end the gesture (layout identity changes no
      // longer rebind this effect). Cancel only a stray coalesced frame so a
      // torn-down subscription cannot leak a rAF into the next gesture.
      if (resizeRafHandleRef.current != null) {
        frameLoop.cancelFrame(resizeRafHandleRef.current);
        resizeRafHandleRef.current = null;
      }
    };
  }, [
    activeTileSizingRef,
    armLayoutIdleSettle,
    commitLayoutChange,
    configRef,
    expectedTileIdsRef,
    frameLoop,
    readLayout,
    resizeState,
    viewportSizeRef,
    pendingResizeRatioRef,
    resizeRafHandleRef,
    setResizeState,
  ]);

  React.useEffect((): (() => void) => {
    return (): void => {
      cancelLayoutIdleSettle();
      if (resizeRafHandleRef.current != null) {
        frameLoop.cancelFrame(resizeRafHandleRef.current);
        resizeRafHandleRef.current = null;
      }
    };
  }, [cancelLayoutIdleSettle, frameLoop, resizeRafHandleRef]);
}
