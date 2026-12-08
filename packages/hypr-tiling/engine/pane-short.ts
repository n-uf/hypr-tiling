/**
 * The words for a pane that comes up short of its least size (`onPaneShort`), and how long they stay. See README,
 * "Expanding a collapsed pane".
 */
import type { TilingPaneShortEvent } from "./types";

/** How long the words for a pane that comes up short stay shown, ms, unless the next action clears them first. @internal */
export const TILING_PANE_SHORT_MESSAGE_MS = 4000;

/**
 * The default words for a pane that comes up short: what the renderer shows
 * and announces where `paneShortLabel` is omitted. `title` is the pane's
 * title, or `null`; a `null` or blank title reads as "this pane". No pixel
 * numbers.
 * - an expand that left the pane collapsed: "Not enough height to open Logs."
 * - an expand that opened it under its least size: "Logs opened smaller than it needs."
 * - a drop refused for room: "Not enough width for Logs here."
 *
 * @example
 * ```ts
 * // Your words for one case, the default for the rest.
 * const paneShortLabel = (event: TilingPaneShortEvent, title: string | null): string =>
 *   event.cause === "drop" ? "No room here." : defaultPaneShortLabel(event, title);
 * ```
 */
export function defaultPaneShortLabel(event: TilingPaneShortEvent, title: string | null): string {
  const name: string = title != null && title.trim() !== "" ? title : "this pane";
  const dimension: string = event.short.dimension;
  if (event.cause === "drop") return `Not enough ${dimension} for ${name} here.`;
  return event.applied ? `${name} opened smaller than it needs.` : `Not enough ${dimension} to open ${name}.`;
}
