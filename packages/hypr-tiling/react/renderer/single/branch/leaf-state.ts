import { resolveDragPresentation, resolvePaneBodyRenderMode } from "../../../../engine/drag-presentation";
import type {
  TilingLeafDropZone,
  TilingLeafNode,
  TilingMovePlacement,
  TilingPaneBodyRenderMode,
  TilingTile,
} from "../../../types";
import { resolveTile } from "../../tile-lookup";
import type { BranchInputs, BranchPlace } from "./branch-types";

/** What a leaf's wrapper and its tile both read of the pane's role in the frame. */
export interface LeafState {
  readonly tileForDisplay: TilingTile;
  readonly isMoveSource: boolean;
  readonly moveTargetPlacement: TilingMovePlacement | null;
  readonly isDragSourceSlot: boolean;
  readonly isMaximizedLeaf: boolean;
  readonly paneBodyRenderMode: TilingPaneBodyRenderMode;
  readonly isDropTargetLeaf: boolean;
  readonly effectiveDropZone: TilingLeafDropZone | null;
}

/** The role of the pane `node` holds in the frame: moved, dragged, targeted or maximized. */
export function leafStateOf(
  {
    tiles, config, liveDragModeEnabled, isPaneContentVisible, dragState, dropState, presentationSourceLeafId,
    moveModeState, activeMaximizedLeafId, dragSourceTileId, heldSlotLeafId,
  }: BranchInputs,
  { isLiftedPane }: BranchPlace,
  node: TilingLeafNode,
): LeafState {
  const tile: TilingTile | undefined = resolveTile(tiles, node.tileId);
  const tileForDisplay: TilingTile = tile ?? {
    id: `missing-${node.tileId}`,
    title: `missing tile ${node.tileId}`,
    description: "no tile matched this leaf id",
    accent: "pink",
    rows: ["tile map does not contain this tile id"],
  };

  const isMoveSource: boolean = moveModeState?.sourceLeafId === node.id;
  const moveTargetPlacement: TilingMovePlacement | null =
    moveModeState != null && moveModeState.targetLeafId === node.id
      ? moveModeState.placement
      : null;
  // Drag presentation is CONTENT-AGNOSTIC: the resolver decides the
  // held-slot reservation + role flags purely from drag mechanics, with
  // no reference to the CONTENT toggle. Live mode: the held slot is the
  // empty place kept for the pane the pointer holds elsewhere.
  const leafPresentation = resolveDragPresentation({
    liveDragModeEnabled,
    dragPhase: dragState.phase,
    leafId: node.id,
    pickupOriginLeafId: presentationSourceLeafId,
    heldSlotLeafId: isLiftedPane ? null : heldSlotLeafId,
    dropAction:
      dropState?.leafId === node.id ? (dropState.action ?? null) : null,
    dropZone:
      dropState?.leafId === node.id ? (dropState.zone ?? null) : null,
    dropDominantEdge:
      dropState?.leafId === node.id
        ? (dropState.dominantEdge ?? null)
        : null,
  });
  // Live mode: the pane being dragged (held, or snapped into a slot).
  // Preview mode: the picked-up pane, still in its own slot.
  const isDragSourceSlot: boolean = liveDragModeEnabled
    ? dragState.phase === "dragging" &&
      node.tileId === dragSourceTileId &&
      !leafPresentation.isHeldSlotLeaf
    : leafPresentation.isPickupOriginLeaf &&
      dragState.phase === "dragging";
  const isMaximizedLeaf: boolean = activeMaximizedLeafId === node.id;
  // The uniform pane-body rule: a held-slot reservation is a content-less
  // place (drag mechanic); every other slot honors the CONTENT toggle
  // identically to a resting pane. Maximizing a collapsed leaf suspends
  // the collapse-empty gate (collapse + maximize) so it shows full
  // content instead of a titlebar strip in a full-screen void.
  const paneBodyRenderMode: TilingPaneBodyRenderMode =
    resolvePaneBodyRenderMode(
      leafPresentation.isHeldSlotReservation,
      isPaneContentVisible,
      node.collapsed === true,
      isMaximizedLeaf,
      config.collapseBodyMode,
    );
  const isDropTargetLeaf: boolean =
    dropState?.leafId === node.id && dropState.action !== "none";
  // The drop-target chrome zone (edge-insert-vs-center already resolved in
  // the presentation SSOT — no caller-side ternary).
  const effectiveDropZone: TilingLeafDropZone | null =
    leafPresentation.dropChromeZone;
  return {
    tileForDisplay,
    isMoveSource,
    moveTargetPlacement,
    isDragSourceSlot,
    isMaximizedLeaf,
    paneBodyRenderMode,
    isDropTargetLeaf,
    effectiveDropZone,
  };
}
