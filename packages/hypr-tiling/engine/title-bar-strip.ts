/** A rect (any px space; the frame and the strip in the same one). */
export interface TitleBarRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** How far below the top edge (of a frame, or of the pane in it) a title bar may start, px. */
export const TITLE_BAR_TOP_SLACK_PX: number = 4;

/** The least share of the frame's width a title bar spans. */
export const TITLE_BAR_MIN_WIDTH_SHARE: number = 0.6;

/**
 * The one definition of "a title bar": a strip across the top of a frame. It starts within
 * {@link TITLE_BAR_TOP_SLACK_PX} of the frame's top edge (or of `leafTop`, the pane's top edge inside a frame whose
 * top is a group's tab strip) and spans at least {@link TITLE_BAR_MIN_WIDTH_SHARE} of the frame's width. A small
 * grip, a strip that starts lower and a strip under 60 % of the width are not one.
 *
 * Two readers use it and add nothing to the test but their own clause: the held look (`measureHeldTitleBar`:
 * the title bar also ends above the frame's middle) and the group drop target's head row (`measureDragPartGeometry`:
 * no further clause).
 */
export function isTitleBarStrip(frame: TitleBarRect, strip: TitleBarRect, leafTop: number = 0): boolean {
  if (frame.height <= 0 || frame.width <= 0 || strip.height <= 0 || strip.width <= 0) {
    return false;
  }
  const top: number = strip.y - frame.y;
  const bottom: number = top + strip.height;
  const startsAtTop: boolean =
    (top >= -0.5 && top <= TITLE_BAR_TOP_SLACK_PX) ||
    (top >= leafTop - 0.5 && top <= leafTop + TITLE_BAR_TOP_SLACK_PX);
  if (!startsAtTop || bottom <= 0) {
    return false;
  }
  return strip.width >= frame.width * TITLE_BAR_MIN_WIDTH_SHARE;
}
