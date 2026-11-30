import type { TilingFoldEdge } from "./fold-plan";

/**
 * Swipe to open a folded pane: the marks and the drawing (DOM-free). The renderer marks each sideways fold's open
 * side with the way its rail lies ({@link foldFlipToken}) and its split; `useFoldSwipe` runs a paged swipe there whose
 * one page is the rail's side, so a swipe that way opens the folded pane and any other swipe goes on to the workspace.
 * The swipe's rules and numbers are the paged swipe's (`interaction.swipe`); only how the open side follows the
 * finger is the fold's own drawing ({@link foldSwipeFollowPx}).
 */

/** The data attribute on a fold's open side naming the way it turns (see {@link foldFlipToken}). */
export const FOLD_FLIP_ATTRIBUTE: string = "data-hpt-fold-flip";
/** The data attribute on a fold's open side naming its split (read back when a swipe turns it). */
export const FOLD_SPLIT_ATTRIBUTE: string = "data-hpt-fold-split";

/**
 * The way a fold with its rail on `edge` turns: the axis and the scroll direction a swipe that brings the rail's
 * content in has (a finger moving left brings in what is on the right: `x+`).
 */
export function foldFlipToken(edge: TilingFoldEdge): string {
  switch (edge) {
    case "right":
      return "x+";
    case "left":
      return "x-";
    case "bottom":
      return "y+";
    default:
      return "y-";
  }
}

/** The open side follows the finger at this share of its travel, up to {@link FOLD_SWIPE_MAX_FOLLOW_FRACTION} of its extent. */
const FOLD_SWIPE_FOLLOW: number = 0.6;
const FOLD_SWIPE_MAX_FOLLOW_FRACTION: number = 0.4;

/**
 * Where the open side is drawn (px along the axis) while a swipe towards its rail has travelled `travelPx` (the paged
 * swipe's travel: positive towards `next`, a finger moving left): it follows towards the rail only, damped, as the
 * fold cannot draw the incoming pane yet; the flip's slide takes over from there.
 */
export function foldSwipeFollowPx(travelPx: number, extentPx: number, direction: 1 | -1): number {
  const limit: number = Math.max(0, extentPx) * FOLD_SWIPE_MAX_FOLLOW_FRACTION;
  const toward: number = Math.max(0, Math.min(limit, direction * travelPx * FOLD_SWIPE_FOLLOW));
  return toward === 0 ? 0 : -direction * toward;
}
