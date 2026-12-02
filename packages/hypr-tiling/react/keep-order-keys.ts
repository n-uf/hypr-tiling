/**
 * Keys for a keyed list whose elements React must never move: the list of places that hold panes (the master-stack
 * slots). React moves an existing keyed element when its key comes earlier in the new list than its order before
 * (`insertBefore` of its own), and a moved node reloads its iframes and drops focus in every browser. Keys from this
 * function never do that: the survivors of an edit that keep their keys appear in the order they had, so React only
 * inserts new elements and removes gone ones.
 *
 * - The longest run of survivors that are still in their old relative order keeps its keys: an insert, a remove, or
 *   a reorder that leaves them in order moves nothing.
 * - Every other survivor gets a fresh key: its old element is deleted and a new one is placed where it now goes; the
 *   renderer takes its pane out of the old element and seats it in the new one through its one move function (which
 *   keeps the pane where the browser has `moveBefore`). That is as few panes as can change element while the document
 *   order stays the drawn order, and never more than React's own reorder would move.
 * - A new item gets a fresh key.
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
 * a key no element of the list has had.
 */
export function keepOrderKeys(
  previous: ReadonlyArray<KeptOrderKey>,
  ids: ReadonlyArray<string>,
  freshKey: () => string,
): ReadonlyArray<KeptOrderKey> {
  const oldIndex: Map<string, number> = new Map<string, number>();
  previous.forEach((entry: KeptOrderKey, index: number): void => {
    oldIndex.set(entry.id, index);
  });
  // The survivors' old places, in the new order; the longest increasing run of them keeps its keys.
  const survivors: number[] = [];
  const survivorAt: number[] = [];
  ids.forEach((id: string, at: number): void => {
    const index: number | undefined = oldIndex.get(id);
    if (index != null) {
      survivors.push(index);
      survivorAt.push(at);
    }
  });
  const kept: Set<number> = new Set<number>();
  for (const position of longestIncreasingRun(survivors)) {
    kept.add(survivorAt[position]);
  }
  return ids.map((id: string, at: number): KeptOrderKey => {
    if (kept.has(at)) {
      return previous[oldIndex.get(id) as number];
    }
    return { id, key: freshKey() };
  });
}

/** Positions in `values` of one longest strictly increasing subsequence (patience sorting, O(n log n)). */
export function longestIncreasingRun(values: ReadonlyArray<number>): number[] {
  // tails[k]: the position of the smallest last value of an increasing run of length k + 1.
  const tails: number[] = [];
  const before: number[] = new Array<number>(values.length).fill(-1);
  values.forEach((value: number, position: number): void => {
    let low: number = 0;
    let high: number = tails.length;
    while (low < high) {
      const middle: number = (low + high) >> 1;
      if (values[tails[middle]] < value) low = middle + 1;
      else high = middle;
    }
    if (low > 0) before[position] = tails[low - 1];
    tails[low] = position;
  });
  const run: number[] = [];
  for (let at: number = tails.length > 0 ? tails[tails.length - 1] : -1; at >= 0; at = before[at]) {
    run.push(at);
  }
  return run.reverse();
}
