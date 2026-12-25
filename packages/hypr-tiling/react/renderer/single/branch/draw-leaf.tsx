"use client";

import * as React from "react";
import type { TilingDefaultTileProps, TilingLeafNode, TilingRenderTileProps } from "../../../types";
import { cn } from "../../../cn";
import { themeJoin } from "../../../theme";
import { LEAF_MOTION_OVERFLOW_CLASS } from "../../chrome-interaction-css";
import { DefaultTilingTile } from "../../default-tile";
import { HeldSlotReservation } from "../../held-slot-reservation";
import { MovePaneAffordance } from "../../move-pane-affordance";
import { isUndrawnPlace } from "../../pane-visibility";
import { RAISED_PANE_Z_INDEX } from "../../stacking";
import type { BranchInputs, BranchPlace } from "./branch-types";
import { type LeafState, leafStateOf } from "./leaf-state";
import { leafDefaultTileArgs, leafTileArgs } from "./leaf-tile-args";

/** Draws a leaf: its wrapper, the pane's slot in stable identity or the tile itself, and its move affordance. */
export function drawLeaf(
  inputs: BranchInputs,
  place: BranchPlace,
  node: TilingLeafNode,
): React.ReactElement {
  const {
    renderTile, observabilityColors, observabilityColorEnables, theme, dragChrome, paneIdentityMode, mountedPoolTilesRef,
    registerStablePaneSlot, liveDragModeEnabled, raisedTileId, isLiveDragging, dragSourceTileId,
    isLeafMotionOverflowWindow,
  } = inputs;
  const { paneEntries, hidden } = place;
  // A place the frame does not draw keeps a pane only in stable mode and
  // only one that is mounted already: a pane never shown is not mounted
  // to be hidden.
  if (
    isUndrawnPlace(hidden) &&
    (paneIdentityMode !== "stable" || !mountedPoolTilesRef.current.has(node.tileId))
  ) {
    return <div data-hpt-undrawn-leaf={node.id} />;
  }
  const state: LeafState = leafStateOf(inputs, place, node);
  const { isMoveSource, moveTargetPlacement, isDragSourceSlot, isDropTargetLeaf } = state;
  const tileArgs: TilingRenderTileProps = leafTileArgs(inputs, place, node, state);
  const defaultTileArgs: TilingDefaultTileProps = leafDefaultTileArgs(inputs, node, tileArgs);

  // A pane fills the box the layout gives it, in both dimensions: a pin
  // (along a split or across one) is the layout's to decide (placement's
  // `decideSplit` and its cut across), and the split draws it on the
  // pane's side box, so the leaf never sizes itself by its own pin.
  const leafWrapperStyle: React.CSSProperties = {};
  const leafHeightClass: string = "h-full max-h-full min-h-0";
  const leafWidthClass: string = "w-full min-w-0";
  const showMoveAffordance: boolean =
    isMoveSource || moveTargetPlacement != null;
  // Single-instance gate: while the pointer holds the dragged pane
  // elsewhere, a leaf of the tree carrying it is only its kept place — an
  // empty, unpainted slot the others made room around. Renderer-agnostic
  // on purpose: it overrides any custom `renderTile` too, so the pane is
  // never painted twice.
  const renderReservedDragSlot: boolean =
    tileArgs.paneBodyRenderMode === "render-reservation";
  // Whole-pane drag dimming (preview drag mode: the picked-up source stays
  // in its slot) + the optional drop-target highlight are applied HERE, on
  // the leaf wrapper, so they cover a custom `renderTile` and the default
  // tile identically — one opacity over title AND content, never a
  // per-part dim. The live drag never dims: the pane is lifted.
  const isDimmedDragSource: boolean =
    !liveDragModeEnabled && isDragSourceSlot && !renderReservedDragSlot;
  // The dragged pane stays above every other pane (and the drop
  // indicator), with the theme's lifted look, from the lift until its
  // drop settle ends (raised in the very render that lifts it).
  const isRaisedPane: boolean =
    !renderReservedDragSlot &&
    (node.tileId === raisedTileId ||
      (isLiveDragging && node.tileId === dragSourceTileId));
  if (isRaisedPane) {
    leafWrapperStyle.zIndex = RAISED_PANE_Z_INDEX;
  }
  // Stable pane identity: the pane is rendered ONCE in the tile-keyed pool
  // (see `StablePanePool`) and its DOM node relocates into this wrapper,
  // which registers itself as the tile's slot. A held-slot reservation
  // registers nothing (the lifted wrapper does). The entry is collected
  // for the pool render pass that follows the tree pass.
  const isStablePaneSlot: boolean = paneIdentityMode === "stable";
  if (
    isStablePaneSlot &&
    !renderReservedDragSlot &&
    !paneEntries.has(node.tileId)
  ) {
    paneEntries.set(node.tileId, {
      tileId: node.tileId,
      tileArgs,
      defaultTileArgs,
      undrawn: isUndrawnPlace(hidden),
    });
  }
  const registerSlot: React.RefCallback<HTMLDivElement> | undefined =
    isStablePaneSlot && !renderReservedDragSlot
      ? registerStablePaneSlot(node.tileId)
      : undefined;
  if (renderReservedDragSlot) {
    // Not a pane: no `data-hpt-leaf` (the lifted wrapper is the pane's
    // one wrapper), no stable slot, nothing painted.
    return (
      <div
        className={cn(leafHeightClass, leafWidthClass)}
        style={leafWrapperStyle}
        data-drag-held-slot-leaf={node.id}
      >
        <HeldSlotReservation
          observabilityColors={observabilityColors}
          observabilityColorEnables={observabilityColorEnables}
        />
      </div>
    );
  }
  return (
    <div
      ref={registerSlot}
      {...(isStablePaneSlot ? { "data-hpt-pane-slot": node.tileId } : {})}
      {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
      className={themeJoin(theme)(
        // The box again as a class: a clone of the view keeps no `data-hpt-leaf` to lay it out by.
        "hpt-leaf",
        isLeafMotionOverflowWindow
          ? "overflow-visible"
          : LEAF_MOTION_OVERFLOW_CLASS,
        leafHeightClass,
        leafWidthClass,
        showMoveAffordance || isRaisedPane ? "relative" : "",
        isDimmedDragSource ? dragChrome.sourcePane : "",
        isDropTargetLeaf ? dragChrome.dropTarget : "",
        isRaisedPane ? dragChrome.liftedPane : "",
      )}
      style={leafWrapperStyle}
      {...(isDimmedDragSource ? { "data-drag-source-pane": "" } : {})}
      {...(isDropTargetLeaf ? { "data-drop-target-pane": "" } : {})}
      {...(isRaisedPane ? { "data-hpt-leaf-raised": "" } : {})}
      // Leaf motion: the wrapper is the window the motion moves (its
      // layout rect is the target), keyed by TILE id so a swap (which
      // trades tiles between leaves) moves the windows; the frame layer
      // draws the tile's chrome at the drawn size while it glides and is
      // hidden at rest (see leaf-motion-dom.ts).
      data-hpt-leaf={node.tileId}
    >
      <div data-hpt-leaf-frame="" aria-hidden style={{ display: "none" }} />
      {isStablePaneSlot ? null : renderTile == null ? (
        <DefaultTilingTile {...defaultTileArgs} />
      ) : (
        renderTile(tileArgs)
      )}
      {showMoveAffordance ? (
        <MovePaneAffordance
          isMoveSource={isMoveSource}
          moveTargetPlacement={moveTargetPlacement}
        />
      ) : null}
    </div>
  );
}
