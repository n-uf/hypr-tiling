/**
 * The fold order: the panes a folding layout keeps open first, by tile id, keep-open first. hypr keeps it apart from
 * the focus history (which drives "focus the last pane"):
 *
 * - every focus moves the focused pane to its front ({@link foldOrderToFront}) and never drops the rest, so the panes
 *   open behind the new focus stay open and no fold outside the focus's own chain turns;
 * - a drop sets it to the order the drop's preview was laid out with (placement's `after.order`), in the same step
 *   that commits the tree, so the frame after the drop is the preview;
 * - the end of a carry that is cancelled sets it to {@link carriedEndOrder}: the carried pane first, then the panes
 *   the lift drew open.
 *
 * Pure. The renderer lays its layout out with `[focus, ...order]` (`resolveFoldLayoutInOrder`).
 * @internal
 */

/** At most this many tiles are kept (the oldest drop off the end). */
export const FOLD_ORDER_LIMIT: number = 256;

/** The empty fold order. */
export const EMPTY_FOLD_ORDER: ReadonlyArray<string> = [];

/** `order` with each tile once (the first time it comes), at most {@link FOLD_ORDER_LIMIT}. */
export function foldOrderOf(order: Iterable<string>): ReadonlyArray<string> {
  const out: string[] = [];
  const seen: Set<string> = new Set<string>();
  for (const tile of order) {
    if (seen.has(tile)) continue;
    seen.add(tile);
    out.push(tile);
    if (out.length >= FOLD_ORDER_LIMIT) break;
  }
  return out;
}

/** `order` with `tile` at its front; `order` itself when it is there already. */
export function foldOrderToFront(order: ReadonlyArray<string>, tile: string): ReadonlyArray<string> {
  if (order[0] === tile) return order;
  return foldOrderOf([tile, ...order]);
}

/**
 * The order a carry ends with when it is cancelled (Escape, a release on its own place): the carried pane first, then
 * the panes the lift drew open in the lift's order, then the rest of the lift's order. The carried pane is drawn open,
 * and the layout folds once around it.
 */
export function carriedEndOrder(carried: string, lift: { readonly order: ReadonlyArray<string>; readonly open: ReadonlySet<string> }): ReadonlyArray<string> {
  return foldOrderOf([carried, ...lift.order.filter((tile: string): boolean => lift.open.has(tile)), ...lift.open, ...lift.order]);
}
