import * as React from "react";
import { resolveDragCommitFocusLeafId } from "../../../../engine/drag-machine";
import type { TilingAfter } from "@n-uf/placement/tiling";
import { layoutCoversExpectedTiles, normalizeLayout } from "../../../../engine/layout-normalize";
import type { FrozenTileSizingMap } from "../../../../engine/least-size";
import { foldOrderOf } from "../../../../engine/fold-order";
import { deriveDropCommit, type TilingDragTree } from "../../../../engine/tiling-drag-tree";
import { findGroupContainingLeaf, isStructurallyValidLayout } from "../../../../engine/state";
import type { TilingLayoutNode } from "../../../types";
import { cancelledEndOrderOf } from "../../drag-hit-session";
import type { TilingSpringLoadRearmRequest } from "../../drag-identity";
import { markDragSpine } from "../../drag-spine-rail";
import type { RendererCommands } from "../commands/use-renderer-commands";
import type { DragHost } from "./use-drag-host";
import type { SpineDwell } from "./use-spine-dwell";

/** Commits or cancels a drag that settles, then returns the machine to idle. */
export function useDragSettle(stage: RendererCommands & {
  readonly spine: SpineDwell;
  readonly driver: DragHost;
}): void {
  const {
    props: { layout, onLiveHitLogChange },
    host: { resolvedExternalDragHoverRef, onExternalDragHoverChangeRef, commitLayoutChange },
    gates: { interactionCapabilities },
    size: { activeTileSizingRef },
    elements: { viewportRef },
    resize: { configRef, expectedTileIdsRef, viewportSizeRef },
    machine: { controller, dragState, dispatchDrag, snappedRef, setSnappedTarget },
    gesture: { capturedPointerIdRef, pendingSpringLoadRearmRef, pointerCapturePort },
    folds: { drawnFoldOrder },
    hit: { dragHitRef, dragStill },
    settle: { armLayoutIdleSettle },
    focus: { setFocusedLeaf },
    spine: { stopSpineDwell },
    driver: { inputDriver },
  } = stage;
  // The single teardown path. On `settling` the renderer runs the commit OR the
  // cancel side effect (NEVER both), releases pointer capture, then advances the
  // FSM to `idle`. Commit applies the SAME reducer with the SAME args as the last
  // candidate derivation (no release-time jump). Cancel never calls
  // `onLayoutChange`, so `displayLayout` falls straight back to the untouched
  // prop `layout` — the dragged pane is restored to its EXACT original position
  // and settles back there from where it is drawn.
  React.useEffect((): void => {
    if (dragState.phase !== "settling") {
      return;
    }
    // Release pointer capture on the stable root (only when it actually holds
    // capture for this pointer — the port guards on `hasPointerCapture`).
    // N3: NOT while a spring-load rearm is pending — the pointer is still
    // held and the continuation drag re-uses the capture; the rearm effect
    // (or the drop path) owns the release then.
    const owningPointerId: number | null = capturedPointerIdRef.current;
    const rearmPending: TilingSpringLoadRearmRequest | null = pendingSpringLoadRearmRef.current;
    if (owningPointerId != null && (rearmPending == null || rearmPending.pointerId !== owningPointerId)) {
      pointerCapturePort.release(owningPointerId);
      capturedPointerIdRef.current = null;
    }
    // The survivors need no teardown here: they glide on the leaf motion, which
    // carries on from where each leaf is drawn into whatever layout the settle
    // commits (or back into the untouched layout on a cancel).
    // A swap commits `tilingDrag`'s `after(swap).tree`, the tree its frame drew.
    const commitTileSizing: FrozenTileSizingMap | undefined =
      dragHitRef.current != null ? dragHitRef.current.session.tiles : activeTileSizingRef.current;
    const committed: TilingAfter<TilingDragTree, string> | null =
      dragState.outcome === "commit" && dragState.resolvedTarget != null
        ? deriveDropCommit({
            layout,
            sourceLeafId: dragState.sourceLeafId,
            target: dragState.resolvedTarget,
            subject: dragState.subject,
            container: viewportSizeRef.current,
            config: configRef.current,
            tiles: commitTileSizing,
            drag: dragHitRef.current?.session.drag ?? null,
            still: dragStill,
            foldOrder: drawnFoldOrder,
            groupOnDrop: interactionCapabilities.grouping.groupOnDrop,
          })
        : null;
    const committedTree: TilingLayoutNode | null = committed?.tree.layout ?? null;
    // Commit-time tree verification: a corrupt candidate (duplicated/orphaned
    // leaf, NaN ratio, missing split child) is REFUSED — the drag falls back to
    // the untouched layout instead of persisting a broken one. Structurally
    // sound candidates commit through the SAME reducer args as the drop
    // preview (no release-time jump).
    // A release with no held place, or on a refused one, has no tree (null):
    // it commits nothing. A tree that drops a host tile is refused too.
    const expectedTileIds: ReadonlyArray<string> = expectedTileIdsRef.current;
    const coversHostTiles: boolean =
      committedTree != null &&
      (expectedTileIds.length === 0 ||
        layoutCoversExpectedTiles(committedTree, expectedTileIds));
    if (
      committedTree != null &&
      isStructurallyValidLayout(committedTree) &&
      coversHostTiles
    ) {
      // Rearrange commit-time reconciliation (same normalizeLayout as resize
      // pointerup) so unfit pins / ratios / tile-slot breaks cannot persist.
      const reconciledTree: TilingLayoutNode = normalizeLayout(committedTree, {
        containerWidthPx: viewportSizeRef.current.width,
        containerHeightPx: viewportSizeRef.current.height,
        config: configRef.current,
        expectedTileIds,
        tiles: commitTileSizing,
      });
      commitLayoutChange(reconciledTree);
      armLayoutIdleSettle();
      // Focus follows the dragged pane through the drop: focus the leaf the
      // dragged content now occupies (the resolved target for a swap, the source
      // leaf for an edge-insert / group-merge). The dragged pane therefore ends
      // the gesture as the focused pane.
      const committedFocusLeafId: string | null = resolveDragCommitFocusLeafId(
        dragState.sourceLeafId,
        dragState.resolvedTarget,
        findGroupContainingLeaf(layout, dragState.sourceLeafId) != null
          ? dragState.subject
          : undefined,
      );
      if (committedFocusLeafId != null) {
        setFocusedLeaf(committedFocusLeafId);
      }
      // The fold order the preview was laid out with, stored with the tree in
      // this same step: the frame after the drop draws what the preview showed.
      if (configRef.current.fold && committed != null) {
        controller.setFoldOrder(foldOrderOf(committed.order));
      }
    }
    // A carry that is cancelled ends with the carried pane open and the layout
    // folded once around it, and a release that places nothing after a park
    // opened a spine keeps what was drawn (the order its settling frame drew
    // with); Escape undoes every open.
    const carriedEnd: ReadonlyArray<string> | null =
      dragState.outcome === "cancel" ? cancelledEndOrderOf(dragHitRef.current) : null;
    if (carriedEnd != null) {
      controller.setFoldOrder(carriedEnd);
    }
    // The drag is over: no dwell or rail step outlives it.
    stopSpineDwell();
    // A cancel (Escape, pointercancel, a release over the pane's own place, a
    // refused candidate) commits nothing: the display falls back to the
    // untouched `layout`, the layout as it was at the lift, and every pane —
    // the dropped one included — settles back from where it is drawn. A host
    // claim (`onExternalDrop`) took the pane off this tree.
    snappedRef.current = null;
    setSnappedTarget(null);
    // Reset the seat/latch cluster (seat anchor, committable seat, decaying
    // fallback, latched release commit) so the next drag starts clean.
    inputDriver.reset();
    onLiveHitLogChange?.(null);
    markDragSpine(viewportRef.current, null);
    if (resolvedExternalDragHoverRef.current != null) {
      resolvedExternalDragHoverRef.current = null;
      onExternalDragHoverChangeRef.current?.(null);
    }
    dispatchDrag({ type: "SETTLE_DONE" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dispatchDrag, inputDriver and pointerCapturePort are stable; dragStill is derived from layout, which is listed
  }, [
    armLayoutIdleSettle,
    dragState,
    layout,
    commitLayoutChange,
    onLiveHitLogChange,
    setFocusedLeaf,
  ]);
}
