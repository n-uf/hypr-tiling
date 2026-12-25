/**
 * The words for a pane that comes up short of its least size (`onPaneShort`), and how long they stay. See README,
 * "Expanding a collapsed pane".
 */
import type { TilingPaneShortEvent } from "./types";

/** How long the words for a pane that comes up short stay shown, ms, unless the next action clears them first. @internal */
export const TILING_PANE_SHORT_MESSAGE_MS = 4000;

/** What can leave a pane short: the causes of a {@link TilingPaneShortEvent}. */
export type PaneShortCause = TilingPaneShortEvent["cause"];

/** Minimal event shape required to format a pane-short sentence. */
export interface PaneShortLabelEvent {
  readonly cause: PaneShortCause;
  readonly applied: boolean;
  readonly short: Pick<TilingPaneShortEvent["short"], "dimension">;
}

function assertNeverCause(cause: never): never {
  throw new Error(`Unhandled pane-short cause: ${String(cause)}`);
}

/**
 * Exhaustive sentence formatter covering `"expand"`, `"drop"`, and
 * `"fit-to-content"`. A `null` or blank title reads as `"this pane"`.
 * No pixel numbers.
 */
export function formatPaneShortLabel(event: PaneShortLabelEvent, title: string | null): string {
  const name: string = title != null && title.trim() !== "" ? title : "this pane";
  const dimension: string = event.short.dimension;
  switch (event.cause) {
    case "drop":
      return `Not enough ${dimension} for ${name} here.`;
    case "fit-to-content":
      return `Not enough ${dimension} for ${name}.`;
    case "expand":
      return event.applied ? `${name} opened smaller than it needs.` : `Not enough ${dimension} to open ${name}.`;
    default:
      return assertNeverCause(event.cause);
  }
}

/**
 * The default words for a pane that comes up short: what the renderer shows
 * and announces where `paneShortLabel` is omitted. `title` is the pane's
 * title, or `null`; a `null` or blank title reads as "this pane". No pixel
 * numbers.
 * - an expand that left the pane collapsed: "Not enough height to open Logs."
 * - an expand that opened it under its least size: "Logs opened smaller than it needs."
 * - a drop refused for room: "Not enough width for Logs here."
 * - a fit to content that left it under its least size: "Not enough height for Logs."
 *
 * @example
 * ```ts
 * // Your words for one case, the default for the rest.
 * const paneShortLabel = (event: TilingPaneShortEvent, title: string | null): string =>
 *   event.cause === "drop" ? "No room here." : defaultPaneShortLabel(event, title);
 * ```
 */
export function defaultPaneShortLabel(event: TilingPaneShortEvent, title: string | null): string {
  return formatPaneShortLabel(event, title);
}
