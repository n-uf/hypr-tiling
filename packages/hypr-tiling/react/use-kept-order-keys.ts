/**
 * The keys of keyed lists whose elements React must never move (`keep-order-keys.ts`), recorded per place: the place
 * is where the list's parent element sits in the tree as drawn, so the record at a place holds the keys of the element
 * React reuses there, in document order.
 *
 * - Render reads the record the last commit left and writes a draft of its own, begun again at each render; the
 *   commit (a layout effect) makes the draft the record. After a commit the record holds exactly the places that
 *   commit drew, and a render React throws away leaves nothing behind.
 * - A place with no record starts from the ids themselves as keys, in the order given. A pass that keys its list by
 *   the ids (slot mode) records the order it drew with `recordIds`, so the next keyed pass starts from that order: a
 *   reorder in the same update moves no element.
 * - A fresh key is never a key of the record at that place nor one of the list's ids.
 * - A list whose document order need not follow the drawn order keeps the order its ids were first drawn in
 *   (`firstDrawnOrder`), recorded keyed by the ids.
 *
 * Internal: no entry exports this module.
 */
import * as React from "react";
import { keepOrderKeys, resolveStablePanePoolOrder, type KeptOrderKey } from "./keep-order-keys";

/** The keys for one list, and what the list's renderer records when it keys by id. */
export interface KeptOrderKeys {
  /** The keys for `ids` drawn at `place` (see `keepOrderKeys`; `weightOf` is what a new element for an item costs). */
  readonly keysFor: (place: string, ids: ReadonlyArray<string>, weightOf?: (id: string) => number) => ReadonlyArray<KeptOrderKey>;
  /** Records that `ids` are drawn at `place` keyed by themselves (a pass that does not use `keysFor`'s keys). */
  readonly recordIds: (place: string, ids: ReadonlyArray<string>) => void;
  /**
   * `ids` in the order they were first drawn at `place`: the record's survivors in its order, then the new ids in the
   * order given (`resolveStablePanePoolOrder`). Recorded keyed by themselves, so a list drawn in this order never makes
   * React move an element, whatever order `ids` come in. For a list whose document order need not follow the drawn
   * order (a group's member places, the pane pool).
   */
  readonly firstDrawnOrder: (place: string, ids: ReadonlyArray<string>) => ReadonlyArray<string>;
  /** The places the last commit drew (for tests). */
  readonly committedPlaces: () => ReadonlyArray<string>;
}

const byId = (ids: ReadonlyArray<string>): ReadonlyArray<KeptOrderKey> =>
  ids.map((id: string): KeptOrderKey => ({ id, key: id }));

/** One record per renderer; `prefix` starts each fresh key. */
export function useKeptOrderKeys(prefix: string): KeptOrderKeys {
  const committedRef = React.useRef<ReadonlyMap<string, ReadonlyArray<KeptOrderKey>>>(new Map());
  const draftRef = React.useRef<Map<string, ReadonlyArray<KeptOrderKey>>>(new Map());
  const counterRef = React.useRef<number>(0);
  // What this render draws; its own commit makes it the record (a render that
  // never commits leaves nothing).
  const draft: Map<string, ReadonlyArray<KeptOrderKey>> = new Map<string, ReadonlyArray<KeptOrderKey>>();
  // eslint-disable-next-line react-hooks/refs -- an on-purpose render write: `keysFor`, `recordIds` and `firstDrawnOrder` read and fill it in the same render
  draftRef.current = draft;
  React.useLayoutEffect((): void => {
    committedRef.current = draft;
  });
  return React.useMemo((): KeptOrderKeys => {
    const previousAt = (place: string, ids: ReadonlyArray<string>): ReadonlyArray<KeptOrderKey> =>
      draftRef.current.get(place) ?? committedRef.current.get(place) ?? byId(ids);
    return {
      keysFor: (place: string, ids: ReadonlyArray<string>, weightOf?: (id: string) => number): ReadonlyArray<KeptOrderKey> => {
        const previous: ReadonlyArray<KeptOrderKey> = previousAt(place, ids);
        const taken: Set<string> = new Set<string>(ids);
        for (const entry of previous) taken.add(entry.key);
        const keys: ReadonlyArray<KeptOrderKey> = keepOrderKeys(
          previous,
          ids,
          (): string => {
            let key: string;
            do {
              counterRef.current += 1;
              key = `${prefix}${counterRef.current}`;
            } while (taken.has(key));
            return key;
          },
          weightOf,
        );
        draftRef.current.set(place, keys);
        return keys;
      },
      recordIds: (place: string, ids: ReadonlyArray<string>): void => {
        draftRef.current.set(place, byId(ids));
      },
      firstDrawnOrder: (place: string, ids: ReadonlyArray<string>): ReadonlyArray<string> => {
        const order: ReadonlyArray<string> = resolveStablePanePoolOrder(
          previousAt(place, ids).map((entry: KeptOrderKey): string => entry.id),
          new Set<string>(ids),
        );
        draftRef.current.set(place, byId(order));
        return order;
      },
      committedPlaces: (): ReadonlyArray<string> => [...committedRef.current.keys()],
    };
  }, [prefix]);
}
