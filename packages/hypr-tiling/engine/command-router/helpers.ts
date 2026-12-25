import { expandLeafToFit } from "../expand";
import { layoutCoversExpectedTiles, normalizeLayout } from "../layout-normalize";
import { directionToPlacement } from "../pane-switching";
import {
  findGroupContainingLeaf,
  findLeafByDirection,
  findLeafById,
  isStructurallyValidLayout,
  setLeafCollapsed,
} from "../state";
import { resolveTilingMove, type TilingKeyboardMove } from "../tiling-drag-tree";
import type { TilingFocusDirection, TilingLayoutNode, TilingMovePlacement } from "../types";
import type { Candidate, TilingCommandSize, TilingCommandState } from "./types";

/**
 * `layout` with the leaf `id` collapsed or expanded. An expand on a measured stage draws the stored layout with the
 * pane open (`expandLeafToFit`, placement's `layOutExpand`): nothing is taken or written, except where the stored
 * layout gives the pane no more than its title bar; there it opens at its least size as far as the others can spare,
 * or, with nothing to spare, stays collapsed (`layout` comes back as it was: nothing changes). Where it opens under its
 * least size or stays collapsed, the candidate carries the report for `onPaneShort`.
 */
export function collapsedChange(
  state: TilingCommandState,
  layout: TilingLayoutNode,
  id: string,
  collapsed: boolean,
): Candidate | null {
  // A tab-group member cannot collapse or expand independently: refuse before touching the tree.
  if (findGroupContainingLeaf(layout, id) != null) {
    return null;
  }
  const stage: TilingCommandSize = state.measure.viewport() ?? state.stage;
  if (collapsed || findLeafById(layout, id)?.collapsed !== true || !(stage.width > 0 && stage.height > 0)) {
    return { layout: setLeafCollapsed(layout, id, collapsed, state.collapsedExtentPx) };
  }
  const { layout: next, short } = expandLeafToFit(
    layout,
    id,
    { x: 0, y: 0, width: stage.width, height: stage.height },
    state.config,
    state.collapsedExtentPx,
    state.tiles,
  );
  if (short == null) {
    return { layout: next };
  }
  return { layout: next, paneShort: { cause: "expand", leafId: id, applied: findLeafById(next, id)?.collapsed !== true, short } };
}

/**
 * The one move rule: the tree a drag of the same subject to the same place commits, reconciled as a drop's commit is,
 * or `null` where that drag is refused (under the minimum, a still pane, no room) or the tree would be broken.
 */
export function commitMoveLayout(state: TilingCommandState, move: TilingKeyboardMove): TilingLayoutNode | null {
  const moved: TilingLayoutNode | null = resolveTilingMove({
    layout: state.layout,
    move,
    container: state.stage,
    config: state.config,
    ...(state.tiles != null ? { tiles: state.tiles } : {}),
  }).layout;
  const expectedTileIds: ReadonlyArray<string> = state.expectedTileIds;
  if (
    moved == null ||
    !isStructurallyValidLayout(moved) ||
    (expectedTileIds.length > 0 && !layoutCoversExpectedTiles(moved, expectedTileIds))
  ) {
    return null;
  }
  return normalizeLayout(moved, {
    containerWidthPx: state.stage.width,
    containerHeightPx: state.stage.height,
    config: state.config,
    expectedTileIds,
    ...(state.tiles != null ? { tiles: state.tiles } : {}),
  });
}

/** Whether the move rule accepts moving `sourceLeafId` toward `direction` (move mode's aim). */
export function aimFor(
  state: TilingCommandState,
  sourceLeafId: string,
  direction: TilingFocusDirection,
): { readonly targetLeafId: string; readonly placement: TilingMovePlacement } | null {
  const targetLeafId: string | null = findLeafByDirection(state.layout, sourceLeafId, direction);
  if (targetLeafId == null) {
    return null;
  }
  const placement: TilingMovePlacement = directionToPlacement(direction);
  const verdict = resolveTilingMove({
    layout: state.layout,
    move: { kind: "move-mode", sourceLeafId, targetLeafId, placement },
    container: state.stage,
    config: state.config,
    ...(state.tiles != null ? { tiles: state.tiles } : {}),
  });
  return verdict.refusal != null ? null : { targetLeafId, placement };
}
