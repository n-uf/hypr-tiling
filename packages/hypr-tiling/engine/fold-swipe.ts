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
 * swipe's travel: positive towards `next`, a finger moving left). It follows towards the rail only, and stays under the
 * finger all the way, there and back, as the workspace swipe does: 1 px per px up to `endPx`, where the turn ends
 * ({@link foldStripEndPx}), and never past it.
 */
export function foldSwipeFollowPx(travelPx: number, direction: 1 | -1, endPx: number): number {
  const end: number = Number.isFinite(endPx) ? Math.max(0, endPx) : 0;
  const travel: number = Number.isFinite(travelPx) ? Math.max(0, direction * travelPx) : 0;
  const toward: number = Math.min(end, travel);
  return toward === 0 ? 0 : -direction * toward;
}

/**
 * A fold's turn drawn as one strip: the pane that was open and the pane coming in, moved together by one offset `d`
 * (px along the axis, as {@link foldSwipeFollowPx} gives it). `sign` is +1 when the second side opens (it comes in
 * from the right or bottom) and −1 when the first does; `incomingPx` is the incoming pane's open length. Each pane is
 * translated from its own resting place: the outgoing one from where it stood open, the incoming one from where it
 * stands once open. At `d = 0` this is the turn's first frame; the swipe, the flip's slide and the settle all draw
 * from it, so the two panes keep the distance the folded split gives them (its spine and gap) at every frame.
 */
export function foldStripOffsets(d: number, sign: 1 | -1, incomingPx: number): { outgoingPx: number; incomingPx: number } {
  return { outgoingPx: d, incomingPx: d + sign * incomingPx };
}

/** The offset at which a turn ends: the incoming pane at its resting place (`−sign · incomingPx`). */
export function foldStripEndPx(sign: 1 | -1, incomingPx: number): number {
  return -sign * incomingPx;
}
