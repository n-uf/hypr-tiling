/**
 * Keys for a keyed list whose elements React must never move: the list of places that hold panes (the master-stack
 * slots). React moves an existing keyed element when its key comes earlier in the new list than its order before
 * (`insertBefore` of its own), and a moved node reloads its iframes and drops focus in every browser. Keys from this
 * function never do that: the survivors of an edit that keep their keys appear in the order they had, so React only
 * inserts new elements and removes gone ones.
 *
 * - The heaviest run of survivors that are still in their old relative order keeps its keys (an item's weight is what
 *   a new element for it costs: the panes it holds now; an empty place weighs nothing). An insert, a remove, or a
 *   reorder that leaves them in order moves nothing.
 * - Every other survivor gets a fresh key: its old element is deleted and a new one is placed where it now goes; the
 *   renderer takes its panes out of the old element and seats them in the new one through its one move function
 *   (which keeps them where the browser has `moveBefore`). That moves as few panes as can change element while the
 *   document order stays the drawn order, and never more than React's own reorder would move.
 * - A new item gets a fresh key.
 *
 * A list whose document order need not follow the drawn order takes the append-only order instead
 * (`resolveStablePanePoolOrder`), keyed by its ids.
 *
 * Internal: no entry exports this module.
 */

/** An item's id and the key its element has. */
export interface KeptOrderKey {
  readonly id: string;
  readonly key: string;
}

/**
 * The keys for `ids` (the list's new order), given the keys it had (`previous`, in their old order). `freshKey` makes
 * a key no element of the list has had. `weightOf` is what giving an item a new element costs (default 1 each).
 */
export function keepOrderKeys(
  previous: ReadonlyArray<KeptOrderKey>,
  ids: ReadonlyArray<string>,
  freshKey: () => string,
  weightOf: (id: string) => number = (): number => 1,
): ReadonlyArray<KeptOrderKey> {
  const oldIndex: Map<string, number> = new Map<string, number>();
  previous.forEach((entry: KeptOrderKey, index: number): void => {
    oldIndex.set(entry.id, index);
  });
  // The survivors' old places, in the new order; the heaviest increasing run of them keeps its keys.
  const survivors: number[] = [];
  const weights: number[] = [];
  const survivorAt: number[] = [];
  ids.forEach((id: string, at: number): void => {
    const index: number | undefined = oldIndex.get(id);
    if (index != null) {
      survivors.push(index);
      weights.push(weightOf(id));
      survivorAt.push(at);
    }
  });
  const kept: Set<number> = new Set<number>();
  for (const position of heaviestIncreasingRun(survivors, weights)) {
    kept.add(survivorAt[position]);
  }
  return ids.map((id: string, at: number): KeptOrderKey => {
    if (kept.has(at)) {
      return previous[oldIndex.get(id) as number];
    }
    return { id, key: freshKey() };
  });
}

/**
 * Positions in `values` of a strictly increasing subsequence with the largest total weight, and among those the most
 * items. The lists are a layout's slots, so the plain O(n²) recurrence is enough.
 */
export function heaviestIncreasingRun(values: ReadonlyArray<number>, weights: ReadonlyArray<number>): number[] {
  const n: number = values.length;
  const weight: number[] = new Array<number>(n).fill(0);
  const count: number[] = new Array<number>(n).fill(0);
  const before: number[] = new Array<number>(n).fill(-1);
  let best: number = -1;
  for (let i: number = 0; i < n; i += 1) {
    weight[i] = weights[i];
    count[i] = 1;
    for (let j: number = 0; j < i; j += 1) {
      if (values[j] >= values[i]) continue;
      const w: number = weight[j] + weights[i];
      const c: number = count[j] + 1;
      if (w > weight[i] || (w === weight[i] && c > count[i])) {
        weight[i] = w;
        count[i] = c;
        before[i] = j;
      }
    }
    if (best < 0 || weight[i] > weight[best] || (weight[i] === weight[best] && count[i] > count[best])) {
      best = i;
    }
  }
  const run: number[] = [];
  for (let at: number = best; at >= 0; at = before[at]) {
    run.push(at);
  }
  return run.reverse();
}

/**
 * Append-only order, for a keyed list whose document order need not follow the drawn order (the pane pool; a group's
 * member places, the hidden ones `display: none`): the previous order minus the ids gone, then the ids seen for the
 * first time, in the order given. Keyed by the ids themselves, such a list never makes React move an element.
 */
export function resolveStablePanePoolOrder(
  previousOrder: ReadonlyArray<string>,
  presentTileIds: ReadonlySet<string>,
): ReadonlyArray<string> {
  const order: string[] = previousOrder.filter((tileId: string): boolean =>
    presentTileIds.has(tileId),
  );
  const seen: Set<string> = new Set<string>(order);
  for (const tileId of presentTileIds) {
    if (!seen.has(tileId)) {
      seen.add(tileId);
      order.push(tileId);
    }
  }
  return order;
}
