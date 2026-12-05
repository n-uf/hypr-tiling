/**
 * Parking a held pane on a spine opens it. While a pane is dragged in a folded layout, holding it on a spine segment
 * drawn on screen for `fold.springLoad.dwellMs` (default 500 ms) opens that segment's pane, as a click on the segment
 * would: the drag is rebuilt on the same tree with that pane at the front of its fold order
 * ({@link spineOpenOrder}, the click's {@link foldOrderToFront}). The pane stays open for the rest of the drag; a drop
 * then lands with the held pane first and the opened pane second (placement's change order does that by itself).
 *
 * The dwell is motion's (`dwellReducer`, `dwellDeadline`), keyed by the pane the read names under the pointer
 * (placement's `read(state).folded.pane`), never by the rail: another segment restarts it, a gap, the rail's end, off
 * every rail, an end zone that still has room to move the rail, and the held pane's own segment stop it.
 *
 * How the drag ends after an open:
 * - a drop stores the order its preview was laid out with (placement's `after.order`), as any drop;
 * - a release that places nothing (home, a refused place, nothing held) stores {@link parkEndOrder} on the lift after
 *   the last open: what was drawn stays drawn;
 * - Escape undoes every open: nothing is stored (the order at pick-up stands), or for a pane carried in, its end order
 *   on the lift it arrived with, before any open.
 *
 * Pure: no timers, no DOM. The renderer owns the timer and the rebuild.
 * @internal
 */
import { DWELL_IDLE, dwellDeadline, dwellReducer, type DwellState } from "@n-uf/motion/gestures";
import { carriedEndOrder, foldOrderToFront } from "./fold-order";
import type { TilingFoldConfig } from "./types";
import { resolveSpringLoadConfig, type TilingSpringLoadConfig } from "./workspace-spring-load";

/** The dwell's state: the pane key it parks on. */
export type SpineDwellState = DwellState<string, never>;

/** The idle dwell. */
export const SPINE_DWELL_IDLE: SpineDwellState = DWELL_IDLE;

/**
 * The spine open's switch, from the layout's fold config: `null` without a fold, or with `springLoad` `false` or
 * `null` (off); else the dwell, `{ dwellMs: 500 }` by default (nullish fields keep 500, a negative `dwellMs` reads 0).
 */
export function resolveFoldSpringLoad(fold: false | TilingFoldConfig | undefined): TilingSpringLoadConfig | null {
  if (!fold) return null;
  const capability = fold.springLoad;
  if (capability === false || capability === null) return null;
  return resolveSpringLoadConfig(capability ?? {});
}

/**
 * The pane a read parks on: the pane of the spine segment under the pointer, unless it is one the drag holds, or the
 * pointer is in an end zone of a rail that still has room to move; else `null` (the dwell stops).
 */
export function spineParkKey(folded: string | null, held: ReadonlySet<string>, inEdgeZoneWithRoom: boolean): string | null {
  if (folded == null || inEdgeZoneWithRoom || held.has(folded)) return null;
  return folded;
}

/** The dwell after a read naming `key` (null: none) at time `t`: the same key keeps its start, another restarts it. */
export function spineDwellHover(state: SpineDwellState, key: string | null, t: number, config: TilingSpringLoadConfig): SpineDwellState {
  return dwellReducer<string, never>(state, { type: "hover", t, key }, { dwell: config.dwellMs });
}

/** The dwell after its timer at time `t`: `fired` once `dwellMs` have passed on one key. */
export function spineDwellTick(state: SpineDwellState, t: number, config: TilingSpringLoadConfig): SpineDwellState {
  return dwellReducer<string, never>(state, { type: "tick", t }, { dwell: config.dwellMs });
}

/** When the dwell fires (clock ms), or `null` when it is not dwelling. */
export function spineDwellFireAt(state: SpineDwellState, config: TilingSpringLoadConfig): number | null {
  return dwellDeadline<string, never>(state, { dwell: config.dwellMs })?.at ?? null;
}

/** The fold order an open lays the drag out with: the pane moved to the front of the lift's order, as a click does. */
export function spineOpenOrder(liftOrder: ReadonlyArray<string>, pane: string): ReadonlyArray<string> {
  return foldOrderToFront(liftOrder, pane);
}

/**
 * The order a drag ends with when its release places nothing after an open (or after a carry): the held pane first,
 * then the panes the lift draws open in the lift's order, then the rest of the lift's order. What was drawn stays
 * drawn, with the held pane open. The same order a cancelled carry ends with.
 */
export function parkEndOrder(subject: string, lift: { readonly order: ReadonlyArray<string>; readonly open: ReadonlySet<string> }): ReadonlyArray<string> {
  return carriedEndOrder(subject, lift);
}
