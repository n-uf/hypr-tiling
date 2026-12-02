/**
 * @jest-environment jsdom
 *
 * The per-place record of kept-order keys (`react/use-kept-order-keys.ts`): render reads what the last commit left
 * and writes a draft of its own; the commit makes the draft the record, so it holds exactly the places drawn, and a
 * render never changes it. A place with no record starts from the ids as keys (the slot-mode pass records them), and a
 * fresh key is never an id or a key already there.
 */
import { afterEach, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { cleanup, render } from "@testing-library/react";
import type { KeptOrderKey } from "../react/keep-order-keys";
import { useKeptOrderKeys, type KeptOrderKeys } from "../react/use-kept-order-keys";

afterEach((): void => {
  cleanup();
});

interface Drawn {
  readonly place: string;
  readonly ids: ReadonlyArray<string>;
  /** Drawn keyed by the ids themselves (the slot-mode pass). */
  readonly byId?: boolean;
}

interface Seen {
  record: KeptOrderKeys | null;
  /** The committed places as each render read them, after drawing. */
  readInRender: Array<ReadonlyArray<string>>;
  keys: Map<string, ReadonlyArray<KeptOrderKey>>;
}

function Lists({ drawn, seen, suspend }: { drawn: ReadonlyArray<Drawn>; seen: Seen; suspend?: Promise<void> }): React.ReactElement {
  const record: KeptOrderKeys = useKeptOrderKeys("k");
  // eslint-disable-next-line react-hooks/immutability -- the test records what each render saw
  seen.record = record;
  for (const list of drawn) {
    if (list.byId === true) record.recordIds(list.place, list.ids);
    else seen.keys.set(list.place, record.keysFor(list.place, list.ids));
  }
  seen.readInRender.push(record.committedPlaces());
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- Suspense's contract: a render throws what it waits on
  if (suspend != null) throw suspend;
  return <div />;
}

const seenFor = (): Seen => ({ record: null, readInRender: [], keys: new Map() });
const keysOf = (keys: ReadonlyArray<KeptOrderKey> | undefined): string[] => (keys ?? []).map((entry: KeptOrderKey): string => entry.key);

describe("useKeptOrderKeys", (): void => {
  it("after a commit, the record holds only the places that commit drew", (): void => {
    const seen: Seen = seenFor();
    const result = render(<Lists drawn={[{ place: "p1", ids: ["a", "b"] }, { place: "p2", ids: ["c"] }]} seen={seen} />);
    expect([...(seen.record as KeptOrderKeys).committedPlaces()].sort()).toEqual(["p1", "p2"]);
    result.rerender(<Lists drawn={[{ place: "p1", ids: ["a", "b"] }]} seen={seen} />);
    expect((seen.record as KeptOrderKeys).committedPlaces()).toEqual(["p1"]);
    result.rerender(<Lists drawn={[]} seen={seen} />);
    expect((seen.record as KeptOrderKeys).committedPlaces()).toEqual([]);
  });

  it("a render never changes the record: it reads what the last commit left, and a render that never commits leaves nothing", (): void => {
    const seen: Seen = seenFor();
    const never: Promise<void> = new Promise<void>((): void => {});
    // One Suspense around every render, so the list keeps its state through the suspended update.
    const result = render(
      <React.Suspense fallback={null}>
        <Lists drawn={[{ place: "p1", ids: ["a"] }]} seen={seen} />
      </React.Suspense>,
    );
    result.rerender(
      <React.Suspense fallback={null}>
        <Lists drawn={[{ place: "p2", ids: ["b"] }]} seen={seen} />
      </React.Suspense>,
    );
    expect(seen.readInRender).toEqual([[], ["p1"]]);
    expect((seen.record as KeptOrderKeys).committedPlaces()).toEqual(["p2"]);
    // An update that draws p3 and then suspends: React throws that render away.
    result.rerender(
      <React.Suspense fallback={null}>
        <Lists drawn={[{ place: "p3", ids: ["c"] }]} seen={seen} suspend={never} />
      </React.Suspense>,
    );
    const suspendedAt: number = seen.readInRender.length;
    result.rerender(
      <React.Suspense fallback={null}>
        <Lists drawn={[{ place: "p4", ids: ["d"] }]} seen={seen} />
      </React.Suspense>,
    );
    // Every render after the thrown-away one reads the last commit's record, never p3's.
    expect(seen.readInRender.slice(suspendedAt).some((places: ReadonlyArray<string>): boolean => places.includes("p3"))).toBe(false);
    expect((seen.record as KeptOrderKeys).committedPlaces()).toEqual(["p4"]);
  });

  it("a place with no record keys its items by their ids; a place drawn keyed by ids keeps those keys", (): void => {
    const seen: Seen = seenFor();
    const result = render(<Lists drawn={[{ place: "p", ids: ["a", "b", "c"] }]} seen={seen} />);
    expect(keysOf(seen.keys.get("p"))).toEqual(["a", "b", "c"]);
    // The slot-mode pass, then the first keyed pass, in the order drawn: every key kept.
    result.rerender(<Lists drawn={[{ place: "q", ids: ["c", "a", "b"], byId: true }]} seen={seen} />);
    result.rerender(<Lists drawn={[{ place: "q", ids: ["c", "a", "b"] }]} seen={seen} />);
    expect(keysOf(seen.keys.get("q"))).toEqual(["c", "a", "b"]);
    // Reordered as it switches: the kept keys stay in their drawn order (React moves none); the rest are fresh.
    result.rerender(<Lists drawn={[{ place: "r", ids: ["a", "b", "c"], byId: true }]} seen={seen} />);
    result.rerender(<Lists drawn={[{ place: "r", ids: ["c", "a", "b"] }]} seen={seen} />);
    const keys: string[] = keysOf(seen.keys.get("r"));
    expect(keys.slice(1)).toEqual(["a", "b"]);
    expect(["a", "b", "c"]).not.toContain(keys[0]);
  });

  it("a fresh key is never one of the ids nor a key already at the place", (): void => {
    const seen: Seen = seenFor();
    const ids: string[] = ["k1", "k2", "k3", "k4"];
    const result = render(<Lists drawn={[{ place: "p", ids }]} seen={seen} />);
    for (let step = 0; step < 6; step += 1) {
      const rotated: string[] = [...ids.slice(step % ids.length), ...ids.slice(0, step % ids.length)].reverse();
      const before: Set<string> = new Set(keysOf(seen.keys.get("p")));
      result.rerender(<Lists drawn={[{ place: "p", ids: rotated }]} seen={seen} />);
      const after: ReadonlyArray<KeptOrderKey> = seen.keys.get("p") ?? [];
      expect(new Set(after.map((entry: KeptOrderKey): string => entry.key)).size).toBe(after.length);
      // Each key the list did not have is fresh: not one of its ids.
      const fresh: string[] = after.map((entry: KeptOrderKey): string => entry.key).filter((key: string): boolean => !before.has(key));
      expect({ step, idsAmongFresh: fresh.filter((key: string): boolean => ids.includes(key)) }).toEqual({ step, idsAmongFresh: [] });
    }
  });
});
