/** Whether a pane's place is seen, and the marks and constants of the ones that are not. */
import type * as React from "react";

/**
 * Whether a subtree the renderer draws is seen.
 * - `"shown"`: drawn, visible.
 * - `"folded"`: a fold's folded side, drawn under `display: none`.
 * - `"undrawn"`: a place the frame does not draw, under `display: none` (a
 *   group's inactive tab, what a maximized pane covers).
 */
export type PaneHiddenMode = "shown" | "folded" | "undrawn";

/** A place the frame does not draw: it keeps an already mounted pane, hidden, or stays empty. */
export function isUndrawnPlace(hidden: PaneHiddenMode): boolean {
  return hidden === "undrawn";
}

/** Whether a pane in a subtree drawn as `hidden` is visible. */
export function isShownMode(hidden: PaneHiddenMode): boolean {
  return hidden === "shown";
}

/**
 * Marks an element whose subtree the frame does not draw (what a maximized
 * pane covers, a group's inactive tab). Nothing under it is a drawn pane: the
 * leaf motion, the pane-root lookups and the focus rule skip it.
 */
export const UNDRAWN_PLACE_ATTRIBUTE: string = "data-hpt-undrawn";

/** A side or slot that holds the maximized pane: the whole box it is in. */
export const MAXIMIZE_PATH_FILL_STYLE: React.CSSProperties = { flexGrow: 1, flexShrink: 1, flexBasis: 0 };

export const EMPTY_IDS: ReadonlySet<string> = new Set<string>();
export const EMPTY_LEAF_IDS: ReadonlyArray<string> = [];
