/**
 * Keys a keyed list of places gets so that React never moves an existing element (`react/keep-order-keys.ts`).
 * Seeded property: for random edits (reorders, inserts, removals), the survivors that keep their keys keep their old
 * relative order (so React's reconciler moves none), the rest get keys no element had, and the count of survivors
 * that change element is the fewest possible (the survivors minus their longest run still in order), never more than
 * React's own reorder of id keys moves.
 */
import { describe, expect, it } from "@jest/globals";
import { keepOrderKeys, longestIncreasingRun, type KeptOrderKey } from "../react/keep-order-keys";

function mulberry32(seed: number): () => number {
  let state: number = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t: number = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How many existing elements React's keyed reconciliation moves (its `lastPlacedIndex` rule) for these keys. */
function reactMoves(before: ReadonlyArray<string>, after: ReadonlyArray<string>): number {
  const oldIndex: Map<string, number> = new Map(before.map((key: string, index: number): [string, number] => [key, index]));
  let lastPlaced: number = 0;
  let moves: number = 0;
  for (const key of after) {
    const index: number | undefined = oldIndex.get(key);
    if (index == null) continue;
    if (index < lastPlaced) moves += 1;
    else lastPlaced = index;
  }
  return moves;
}

/** The longest increasing subsequence's length, by the plain O(n²) recurrence (an independent oracle). */
function lisLength(values: ReadonlyArray<number>): number {
  const best: number[] = values.map((): number => 1);
  for (let i = 0; i < values.length; i += 1) {
    for (let j = 0; j < i; j += 1) {
      if (values[j] < values[i]) best[i] = Math.max(best[i], best[j] + 1);
    }
  }
  return values.length === 0 ? 0 : Math.max(...best);
}

describe("keepOrderKeys", (): void => {
  it("an insert, a removal and an unchanged order keep every survivor's key", (): void => {
    let next: number = 0;
    const fresh = (): string => `k${(next += 1)}`;
    const start: ReadonlyArray<KeptOrderKey> = keepOrderKeys([], ["a", "b", "c", "g"], fresh);
    const inserted = keepOrderKeys(start, ["a", "f", "b", "c", "g"], fresh);
    expect(inserted.filter((entry) => entry.id !== "f")).toEqual(start);
    const removed = keepOrderKeys(inserted, ["a", "c", "g"], fresh);
    expect(removed).toEqual(start.filter((entry) => entry.id !== "b"));
    expect(keepOrderKeys(removed, ["a", "c", "g"], fresh)).toEqual(removed);
  });

  it("a rotate gives one survivor a fresh key, React's own reorder moves one too; a reversal keeps one of three", (): void => {
    let next: number = 0;
    const fresh = (): string => `k${(next += 1)}`;
    const start = keepOrderKeys([], ["a", "b", "c"], fresh);
    const rotated = keepOrderKeys(start, ["b", "c", "a"], fresh);
    expect(rotated.filter((entry) => entry.key !== start.find((s) => s.id === entry.id)?.key).map((e) => e.id)).toEqual(["a"]);
    const reversed = keepOrderKeys(start, ["c", "b", "a"], fresh);
    expect(reversed.filter((entry) => start.some((s) => s.key === entry.key)).length).toBe(1);
  });

  it("longestIncreasingRun returns increasing positions of increasing values, of the longest length", (): void => {
    const random = mulberry32(7);
    for (let run = 0; run < 300; run += 1) {
      const values: number[] = Array.from({ length: Math.floor(random() * 12) }, (): number => Math.floor(random() * 20));
      const positions: number[] = longestIncreasingRun(values);
      for (let i = 1; i < positions.length; i += 1) {
        expect(positions[i]).toBeGreaterThan(positions[i - 1]);
        expect(values[positions[i]]).toBeGreaterThan(values[positions[i - 1]]);
      }
      expect(positions.length).toBe(lisLength(values));
    }
  });

  it("seeded edits: React moves no kept element, keys stay unique and fresh, and the fewest survivors change element", (): void => {
    const pool: string[] = Array.from({ length: 9 }, (_: unknown, index: number): string => `s${index}`);
    for (let run = 0; run < 200; run += 1) {
      const random = mulberry32(run + 1);
      let next: number = 0;
      const everKeys: Set<string> = new Set<string>();
      const fresh = (): string => {
        next += 1;
        const key: string = `k${next}`;
        everKeys.add(key);
        return key;
      };
      let ids: string[] = pool.slice(0, 2 + Math.floor(random() * 5));
      let keys: ReadonlyArray<KeptOrderKey> = keepOrderKeys([], ids, fresh);
      for (let step = 0; step < 12; step += 1) {
        const pick: number = random();
        let nextIds: string[] = [...ids];
        if (pick < 0.4) {
          for (let i = nextIds.length - 1; i > 0; i -= 1) {
            const j: number = Math.floor(random() * (i + 1));
            [nextIds[i], nextIds[j]] = [nextIds[j], nextIds[i]];
          }
        } else if (pick < 0.6 && nextIds.length > 1) {
          nextIds.splice(Math.floor(random() * nextIds.length), 1);
        } else if (pick < 0.8) {
          const absent: string[] = pool.filter((id: string): boolean => !nextIds.includes(id));
          if (absent.length > 0) nextIds.splice(Math.floor(random() * (nextIds.length + 1)), 0, absent[0]);
        } else {
          nextIds = [...nextIds.slice(1), nextIds[0]];
        }
        const before: ReadonlyArray<KeptOrderKey> = keys;
        const usedBefore: Set<string> = new Set(everKeys);
        keys = keepOrderKeys(before, nextIds, fresh);
        const where = `run ${run} step ${step}: ${before.map((e) => e.id).join("")} -> ${nextIds.join("")}`;
        expect({ where, ids: keys.map((entry) => entry.id) }).toEqual({ where, ids: nextIds });
        expect({ where, unique: new Set(keys.map((entry) => entry.key)).size }).toEqual({ where, unique: keys.length });
        // React moves none of the elements: in the key order React sees, it moves nothing.
        expect({ where, reactMoves: reactMoves(before.map((e) => e.key), keys.map((e) => e.key)) }).toEqual({ where, reactMoves: 0 });
        const oldKeyOf: Map<string, string> = new Map(before.map((entry): [string, string] => [entry.id, entry.key]));
        const survivors: string[] = nextIds.filter((id: string): boolean => oldKeyOf.has(id));
        const changed: string[] = survivors.filter((id: string): boolean => keys.find((entry) => entry.id === id)?.key !== oldKeyOf.get(id));
        // A changed key is one no element had (it is a new element, not another's).
        for (const id of changed) {
          expect({ where, id, reused: usedBefore.has(keys.find((entry) => entry.id === id)?.key ?? "") }).toEqual({ where, id, reused: false });
        }
        const oldIndex: Map<string, number> = new Map(before.map((entry, index): [string, number] => [entry.id, index]));
        const fewest: number = survivors.length - lisLength(survivors.map((id: string): number => oldIndex.get(id) as number));
        expect({ where, changed: changed.length }).toEqual({ where, changed: fewest });
        // Never more panes change element than React's own reorder of id keys moves.
        expect(changed.length).toBeLessThanOrEqual(reactMoves(before.map((e) => e.id), nextIds));
        ids = nextIds;
      }
    }
  });
});
