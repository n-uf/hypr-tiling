import * as React from "react";
import { detachDragSubject } from "../../../../engine/drag-machine";
import type { TilingAfter, TilingBasis, TilingHeld } from "@n-uf/placement/tiling";
import {
  deriveDropCommit,
  resolveTilingSwapPreview,
  type TilingDragTree,
  type TilingSwapPreview,
} from "../../../../engine/tiling-drag-tree";
import type { TilingLayoutNode } from "../../../types";
import { cancelledEndOrderOf } from "../../drag-hit-session";
import { dropTargetKey } from "../../drag-pointer";
import type { InteractionState } from "../interaction/use-interaction-state";
import type { DragHit } from "./use-drag-hit";
import type { FoldFocus } from "./use-fold-focus";

/** The layout as drawn while a drag runs or settles. */
export interface LiveDragDisplay {
  readonly shownBasis: TilingBasis;
  readonly shownSnap: boolean;
  readonly heldPlace: TilingHeld<string> | null;
  readonly dragHeldLabel: string | undefined;
  readonly swapPreview: TilingSwapPreview | null;
  readonly isPaneHeld: boolean;
  readonly displayLayout: TilingLayoutNode;
  readonly displayFoldOrder: ReadonlyArray<string> | null;
}

export function useLiveDragDisplay(stage: InteractionState & {
  readonly folds: FoldFocus;
  readonly hit: DragHit;
}): LiveDragDisplay {
  const {
    props: { layout, config, dragPreview },
    gates: { interactionCapabilities },
    size: { viewportSize },
    switches: { rearrangeGatedLeafIds, liveDragModeEnabled },
    machine: { dragState, snappedTarget },
    activity: { dragSourceLeafId, dropState },
    folds: { drawnFoldOrder },
    hit: {
      isLiveDragging, dragSourceTileId, committableDropState, dragHitBasis, dragHit, dragHitNow, drawnTileSizing,
      dragStill, dragHomeHeld, liveDragHit, liveTilingDrag,
    },
  } = stage;
  // What the frame draws follows the basis the hit was built on at the lift, not a preview switched mid-drag.
  const shownBasis: TilingBasis = liveDragHit?.basis ?? dragHitBasis;
  // So does the preview: the pane settled in a slot, the indicator's mark and the swap wash are the lift's preview's.
  const shownSnap: boolean = (liveDragHit?.preview ?? dragPreview) === "snap";
  // The held place: home, the committable drop's, or none.
  const heldPlace: TilingHeld<string> | null = !isLiveDragging
    ? null
    : dragHomeHeld
      ? { kind: "home" }
      : (committableDropState?.place ?? null);
  const heldPlaceKey: string = dragHomeHeld ? "home" : dropTargetKey(committableDropState);
  const dragHeldLabel: string | undefined =
    dragState.phase !== "dragging"
      ? undefined
      : dragState.atHome
        ? "home"
        : committableDropState?.place != null && committableDropState.place.kind !== "home"
          ? `${committableDropState.place.kind}:${committableDropState.place.at}${committableDropState.place.kind === "beside" ? `:${committableDropState.place.side}` : committableDropState.place.kind === "join" && committableDropState.place.index !== undefined ? `:${committableDropState.place.index}` : ""}`
          : dropState?.blockedReason != null
            ? `refused:${dropState.blockedReason}`
            : "none";
  // A held swap, as `tilingDrag` lays it out: the pane's old place reopened
  // with the partner landed there. Snap draws it landed; the indicator keeps
  // the lift and draws the wash where the partner will go.
  const swapPreview: TilingSwapPreview | null = React.useMemo(
    (): TilingSwapPreview | null =>
      committableDropState != null && committableDropState.action === "swap" && !dragHomeHeld
        ? resolveTilingSwapPreview(liveTilingDrag, committableDropState.leafId)
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [liveTilingDrag, heldPlaceKey, dragHomeHeld],
  );
  // What a frame draws: the indicator, the lift for the whole drag; snap to
  // slot (and `dragPreviewMakesRoom`), `after(held)` from the first frame a
  // place is held, the lift at home, the base with nothing held. Each with the
  // fold order placement laid it out with, so what is drawn is what is hit.
  const liveDragDisplay: { readonly layout: TilingLayoutNode; readonly order: ReadonlyArray<string> | null } = React.useMemo(
    (): { readonly layout: TilingLayoutNode; readonly order: ReadonlyArray<string> | null } => {
      if (liveTilingDrag == null) {
        return { layout, order: null };
      }
      if (shownBasis === "lift" || heldPlace?.kind === "home") {
        return { layout, order: liveTilingDrag.lift.order };
      }
      const after: TilingAfter<TilingDragTree, string> | null = heldPlace == null ? null : liveTilingDrag.after(heldPlace);
      if (after != null && after.refusal == null && after.tree.layout != null) {
        return { layout: after.tree.layout, order: after.order };
      }
      return liveTilingDrag.base.tree.layout == null
        ? { layout, order: liveTilingDrag.lift.order }
        : { layout: liveTilingDrag.base.tree.layout, order: liveTilingDrag.base.order };
    },
    // `heldPlace` identity changes on every pointer move, so key on what
    // decides the tree instead — identical resolves are free.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout, liveTilingDrag, shownBasis, heldPlaceKey],
  );
  // The pane is held (drawn in its lifted wrapper) for the whole drag except
  // while the snap preview has it settled into a slot in the tree.
  const isPaneHeld: boolean =
    isLiveDragging &&
    dragSourceTileId != null &&
    !(shownSnap && snappedTarget != null);
  // On a COMMIT settle the FSM has already left `dragging` (so `dragSourceLeafId`
  // is null), but `onLayoutChange(after(place).tree)` has not landed yet.
  // Hold the committed candidate for that frame so the display does NOT briefly
  // revert to the original (pre-drag) layout before the commit prop arrives —
  // that revert would otherwise make the survivors snap back then forward (a
  // release-time jump). Keeping the seated candidate means the committed tree
  // equals the last dragging frame: survivors are already in place, so the
  // commit shows zero survivor motion (correct — they glided when the slot
  // opened). A CANCEL settle deliberately does NOT take this branch, so the
  // display falls back to the original `layout` and the survivors glide back to
  // re-accommodate the restored source.
  const settlingCommitCandidate: TilingAfter<TilingDragTree, string> | null =
    React.useMemo((): TilingAfter<TilingDragTree, string> | null => {
      if (
        !liveDragModeEnabled ||
        dragState.phase !== "settling" ||
        dragState.outcome !== "commit" ||
        dragState.resolvedTarget == null
      ) {
        return null;
      }
      return deriveDropCommit({
        layout,
        sourceLeafId: dragState.sourceLeafId,
        target: dragState.resolvedTarget,
        subject: dragState.subject,
        container: viewportSize,
        config,
        tiles: drawnTileSizing,
        // The drag the frame drew the held place with (kept until idle).
        drag: dragHitNow?.drag ?? null,
        still: dragStill,
        foldOrder: drawnFoldOrder,
        groupOnDrop: interactionCapabilities.grouping.groupOnDrop,
      });
      // `dragStill` follows `layout` and the gated leaves.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dragState, layout, liveDragModeEnabled, viewportSize, config, drawnTileSizing, rearrangeGatedLeafIds, dragHitNow, interactionCapabilities.grouping.groupOnDrop]);
  // How a drag that commits no tree ends under a fold: a carry that is
  // cancelled opens the carried pane, and a release that places nothing after
  // a park opened a spine keeps what was drawn; Escape undoes every open. From
  // the settling frame on (the settle step stores the same order).
  const settlingCarriedEndOrder: ReadonlyArray<string> | null = React.useMemo(
    (): ReadonlyArray<string> | null =>
      liveDragModeEnabled && dragState.phase === "settling" && dragState.outcome === "cancel"
        ? cancelledEndOrderOf(dragHit)
        : null,
    [dragHit, dragState, liveDragModeEnabled],
  );
  // Claimed settle: hold the gap-closed tree (source already detached) so the
  // leaf does not flash back while the host's synchronous `onExternalDrop`
  // layout update lands. A no-op if the host already removed it in the same
  // tick.
  const settlingClaimedHold: TilingLayoutNode | null =
    liveDragModeEnabled &&
    dragState.phase === "settling" &&
    dragState.outcome === "claimed"
      ? // A claim takes what the drag moved: the pane, or its whole group.
        detachDragSubject(layout, dragState.sourceLeafId, dragState.subject)
      : null;
  const displayLayout: TilingLayoutNode =
    isLiveDragging && dragSourceLeafId != null
      ? liveDragDisplay.layout
      : (settlingCommitCandidate?.tree.layout ?? settlingClaimedHold ?? layout);
  // The fold order the drawn layout is laid out with: the live drag's layout's
  // own, a committing settle's `after.order`, a cancelled carry's end order;
  // else (null) the fold order the layout is drawn with at rest.
  const displayFoldOrder: ReadonlyArray<string> | null =
    isLiveDragging && dragSourceLeafId != null
      ? liveDragDisplay.order
      : settlingCommitCandidate != null
        ? settlingCommitCandidate.order
        : settlingClaimedHold == null
          ? settlingCarriedEndOrder
          : null;
  return { shownBasis, shownSnap, heldPlace, dragHeldLabel, swapPreview, isPaneHeld, displayLayout, displayFoldOrder };
}
