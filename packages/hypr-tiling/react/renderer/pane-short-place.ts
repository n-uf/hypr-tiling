/** Where the words for a pane that came up short sit, and their caret. */
import type * as React from "react";
import type { Rect } from "@n-uf/placement/tiling";

/** The words for a pane that came up short (`onPaneShort`) and the tile they are about: a new object per request. */
export interface PaneShortNote {
  readonly text: string;
  readonly tile: string;
  /** The report's number in this renderer: the key of the element that holds the words. */
  readonly report: number;
}

/**
 * Where a note sits in the viewport, px: `top` from its top edge, or `bottom` from its bottom edge; and which way its
 * caret points at the short pane (`up` from under it, `down` from over it, `left` from beside a spine), or `none`
 * where the words sit inside the pane's own body.
 */
export interface PaneShortPlace {
  readonly note: PaneShortNote;
  readonly left: number;
  readonly top: number | null;
  readonly bottom: number | null;
  readonly maxWidth: number;
  readonly caret: "none" | "up" | "down" | "left";
  /** The card's least height, px: the title band of the pane below that it lies on, so no line of it peeks out. */
  readonly minHeight: number | null;
}

/** Gap between the words and the pane's edge or title bar, px. */
export const PANE_SHORT_INSET_PX = 6;
/** A pane narrower than this is a spine: the words sit beside it, not on it, px. */
const PANE_SHORT_MIN_ROOM_PX = 120;
/** The height the words take on one line (padding, line, border), px: what must fit under the title bar. */
export const PANE_SHORT_LINE_PX = 28;

/**
 * Where the words for a pane sit, so they never cover its title or its controls and cover another pane's title bar
 * only as a last resort. In a viewport of `viewport`, for the pane's layout rect `rect` with a title bar `barPx` high,
 * inset from the pane's left edge, the first that fits:
 * 1. inside the pane's own body, under its title bar;
 * 2. just over the pane, on the body of the pane above it (no title bar there), the caret pointing down at it;
 * 3. just under its title bar, the caret pointing up at it (a collapsed bar or a cramped pane at the top).
 * A spine (a pane too narrow to hold them) has them beside it, level with its top, on the side with more room.
 */
export function paneShortPlace(
  rect: Rect,
  barPx: number,
  viewport: { width: number; height: number },
  below: { readonly top: number; readonly band: number } | null,
): Omit<PaneShortPlace, "note"> {
  if (rect.width < PANE_SHORT_MIN_ROOM_PX) {
    const right: number = viewport.width - (rect.x + rect.width);
    const top: number = rect.y + PANE_SHORT_INSET_PX;
    return right >= rect.x
      ? { left: rect.x + rect.width + PANE_SHORT_INSET_PX, top, bottom: null, maxWidth: Math.max(0, right - 2 * PANE_SHORT_INSET_PX), caret: "left", minHeight: null }
      : { left: PANE_SHORT_INSET_PX, top, bottom: null, maxWidth: Math.max(0, rect.x - 2 * PANE_SHORT_INSET_PX), caret: "left", minHeight: null };
  }
  const left: number = rect.x + PANE_SHORT_INSET_PX;
  const maxWidth: number = rect.width - 2 * PANE_SHORT_INSET_PX;
  const under: number = rect.y + Math.min(barPx, rect.height) + PANE_SHORT_INSET_PX;
  const room: number = PANE_SHORT_LINE_PX + PANE_SHORT_INSET_PX;
  if (under + room <= rect.y + rect.height) {
    return { left, top: under, bottom: null, maxWidth, caret: "none", minHeight: null };
  }
  if (rect.y >= room) {
    return { left, top: null, bottom: viewport.height - rect.y + PANE_SHORT_INSET_PX, maxWidth, caret: "down", minHeight: null };
  }
  // Under its bar the words lie on the title band of the pane below: they cover that band whole, top to bottom, so
  // no clipped line of it shows at their edges.
  if (below != null && below.band > 0) {
    return { left, top: below.top, bottom: null, maxWidth, caret: "up", minHeight: below.band };
  }
  return { left, top: under, bottom: null, maxWidth, caret: "up", minHeight: null };
}

/** The caret's size (a square turned a quarter, half of it shown), px. */
const PANE_SHORT_CARET_PX = 10;

/**
 * The caret of the words, pointing at the short pane: a square of the card's own surface turned 45°, clipped to the
 * half outside the card, at the card's edge facing the pane.
 */
export function paneShortCaretStyle(caret: "up" | "down" | "left"): React.CSSProperties {
  const half: number = PANE_SHORT_CARET_PX / 2;
  const base: React.CSSProperties = {
    position: "absolute",
    width: PANE_SHORT_CARET_PX,
    height: PANE_SHORT_CARET_PX,
    padding: 0,
    borderRadius: 1,
    maxWidth: "none",
    boxShadow: "none",
    transform: "rotate(45deg)",
    pointerEvents: "none",
  };
  // Clear of the card's rounded corner (up to 16 px in the built-in themes).
  if (caret === "up") return { ...base, top: -half, left: 20, clipPath: "polygon(0 0, 100% 0, 0 100%)" };
  if (caret === "down") return { ...base, bottom: -half, left: 20, clipPath: "polygon(100% 0, 100% 100%, 0 100%)" };
  return { ...base, left: -half, top: 9, clipPath: "polygon(0 0, 0 100%, 100% 100%)" };
}
