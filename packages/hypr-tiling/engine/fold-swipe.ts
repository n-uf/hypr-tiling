import { rubberBand } from "@n-uf/motion/gestures";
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

/**
 * Where the open side is drawn (px along the axis) while a swipe towards its rail has travelled `travelPx` (the paged
 * swipe's travel: positive towards `next`, a finger moving left). It follows towards the rail only. Up to the commit
 * point (`commitFraction` of `extentPx`, where the swipe's end turns the fold) it stays under the finger, as the
 * workspace swipe does. Past it, it gives ever more slowly (motion's rubber band) and stays under `extentPx`, as the
 * fold cannot draw the incoming pane yet; the flip's slide takes over from there.
 */
export function foldSwipeFollowPx(travelPx: number, extentPx: number, direction: 1 | -1, commitFraction: number): number {
  const extent: number = Number.isFinite(extentPx) ? Math.max(0, extentPx) : 0;
  const commitPx: number = Number.isFinite(commitFraction) ? extent * Math.min(1, Math.max(0, commitFraction)) : 0;
  const travel: number = Number.isFinite(travelPx) ? Math.max(0, direction * travelPx) : 0;
  const toward: number =
    travel <= commitPx ? travel : Math.min(extent, commitPx + rubberBand(travel - commitPx, extent - commitPx));
  return toward === 0 ? 0 : -direction * toward;
}
