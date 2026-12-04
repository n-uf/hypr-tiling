/**
 * @jest-environment jsdom
 *
 * `useMirroredState`: state plus a mirror that holds the newest value asked for.
 *
 * - The setter writes the mirror at once, before any render.
 * - A sync render that lacks a pending transition update does not put an older value back in the mirror.
 * - The setter keeps one identity; a lazy initial value is computed once.
 *
 * The roots run outside `act`, which would flush the transition at once.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { useMirroredState, type MirroredRef } from "../react/use-mirrored-state";

const actFlag = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const savedActFlag: boolean | undefined = actFlag.IS_REACT_ACT_ENVIRONMENT;

beforeAll((): void => {
  actFlag.IS_REACT_ACT_ENVIRONMENT = false;
});

afterAll((): void => {
  actFlag.IS_REACT_ACT_ENVIRONMENT = savedActFlag;
});

const mounted: Root[] = [];

afterEach((): void => {
  for (const root of mounted.splice(0)) {
    flushSync((): void => root.unmount());
  }
});

/** A root that commits each element at once. */
function syncRoot(): (element: React.ReactElement) => void {
  const root: Root = createRoot(document.createElement("div"));
  mounted.push(root);
  return (element: React.ReactElement): void => flushSync((): void => root.render(element));
}

interface Seen {
  readonly values: number[];
  readonly setters: Array<(next: number) => void>;
  mirror: MirroredRef<number> | null;
}

function probe(seen: Seen, initial: number | (() => number)): (props: { readonly tick: number }) => React.ReactElement {
  return function Probe({ tick }: { readonly tick: number }): React.ReactElement {
    const [value, set, mirror] = useMirroredState<number>(initial);
    seen.values.push(value);
    seen.setters.push(set);
    seen.mirror = mirror;
    return <span data-tick={tick}>{value}</span>;
  };
}

describe("useMirroredState", (): void => {
  it("the setter writes the mirror at once; the state follows at the next render", (): void => {
    const seen: Seen = { values: [], setters: [], mirror: null };
    const Probe = probe(seen, 1);
    const render = syncRoot();
    render(<Probe tick={0} />);
    expect(seen.mirror!.current).toBe(1);

    seen.setters[0]!(2);
    expect(seen.mirror!.current).toBe(2);
    render(<Probe tick={1} />);
    expect(seen.values[seen.values.length - 1]).toBe(2);
    expect(seen.mirror!.current).toBe(2);
  });

  it("a sync render that lacks a pending transition update keeps the newest value in the mirror", (): void => {
    const seen: Seen = { values: [], setters: [], mirror: null };
    const Probe = probe(seen, 1);
    const render = syncRoot();
    render(<Probe tick={0} />);

    React.startTransition((): void => seen.setters[0]!(2));
    render(<Probe tick={1} />);
    // The sync render drew the old state; the mirror still holds what was asked for.
    expect(seen.values[seen.values.length - 1]).toBe(1);
    expect(seen.mirror!.current).toBe(2);
  });

  it("keeps one setter and one mirror across renders, and computes a lazy initial value once", (): void => {
    let initialCalls: number = 0;
    const seen: Seen = { values: [], setters: [], mirror: null };
    const Probe = probe(seen, (): number => {
      initialCalls += 1;
      return 7;
    });
    const render = syncRoot();
    render(<Probe tick={0} />);
    const firstMirror: MirroredRef<number> | null = seen.mirror;
    render(<Probe tick={1} />);
    seen.setters[0]!(8);
    render(<Probe tick={2} />);
    expect(initialCalls).toBe(1);
    expect(seen.values).toEqual([7, 7, 8]);
    expect(new Set(seen.setters).size).toBe(1);
    expect(seen.mirror).toBe(firstMirror);
  });

  it("stores a value that is itself a function, not calls it", (): void => {
    const seenFns: Array<() => string> = [];
    let setFn: ((next: () => string) => void) | null = null;
    function FnProbe({ tick }: { readonly tick: number }): React.ReactElement {
      const [fn, set] = useMirroredState<() => string>((): (() => string) => (): string => "first");
      seenFns.push(fn);
      setFn = set;
      return <span data-tick={tick}>{fn()}</span>;
    }
    const render = syncRoot();
    render(<FnProbe tick={0} />);
    const second = (): string => "second";
    setFn!(second);
    render(<FnProbe tick={1} />);
    expect(seenFns[seenFns.length - 1]).toBe(second);
  });
});
