/**
 * @jest-environment jsdom
 *
 * The latest value of a prop or state, read later by handlers and effects, is published when its render commits,
 * before any effect of that commit; a render React throws away publishes nothing.
 *
 * The discarded renders here are certain: a transition whose render reaches a child that suspends on a promise that
 * never settles, so it never commits. Each test first sees that render run (a render log), then sends the event.
 * Those roots run outside `act`, which would otherwise hold the transition back or flush it differently.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { useLatestRef } from "../react/use-latest-ref";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingLayoutConfig, TilingLayoutNode, TilingRenderTileProps, TilingTile } from "../engine/types";

const actFlag = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const savedActFlag: boolean | undefined = actFlag.IS_REACT_ACT_ENVIRONMENT;
const VIEWPORT: { width: number; height: number } = { width: 1000, height: 600 };
const originals: Array<[string, PropertyDescriptor | undefined]> = [];

beforeAll((): void => {
  actFlag.IS_REACT_ACT_ENVIRONMENT = false;
  for (const [name, read] of [
    ["clientWidth", (): number => VIEWPORT.width],
    ["clientHeight", (): number => VIEWPORT.height],
  ] as const) {
    originals.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: read });
  }
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
    addListener: (): void => undefined,
    removeListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof globalScope.ResizeObserver === "undefined") {
    globalScope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});

afterAll((): void => {
  actFlag.IS_REACT_ACT_ENVIRONMENT = savedActFlag;
  for (const [name, descriptor] of originals) {
    if (descriptor != null) Object.defineProperty(HTMLElement.prototype, name, descriptor);
  }
});

const mounted: Array<{ root: Root; container: HTMLElement }> = [];

afterEach((): void => {
  for (const { root, container } of mounted.splice(0)) {
    flushSync((): void => root.unmount());
    container.remove();
  }
});

/** Commits `element` at once; `inTransition` renders the next element in a transition and does not wait for it. */
function mount(element: React.ReactElement): {
  readonly container: HTMLElement;
  readonly inTransition: (next: React.ReactElement) => void;
} {
  const container: HTMLElement = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  mounted.push({ root, container });
  flushSync((): void => root.render(element));
  return {
    container,
    inTransition: (next: React.ReactElement): void => React.startTransition((): void => root.render(next)),
  };
}

/** One macrotask: the scheduler runs the pending transition's render in it. */
const tick = (): Promise<void> => new Promise<void>((resolve: () => void): void => void setTimeout(resolve, 0));

/** Waits, a few macrotasks at most, until `done` holds; fails the test if it never does. */
async function until(done: () => boolean, what: string): Promise<void> {
  for (let step: number = 0; step < 20 && !done(); step += 1) await tick();
  if (!done()) throw new Error(`never happened: ${what}`);
}

const NEVER: Promise<never> = new Promise<never>((): void => undefined);

/** Suspends for good while `on`: the transition that renders it never commits. */
function Suspender({ on }: { readonly on: boolean }): null {
  if (on) React.use(NEVER);
  return null;
}

describe("useLatestRef", (): void => {
  it("a render React throws away publishes nothing: a handler reads the last committed value", async (): Promise<void> => {
    const renders: string[] = [];
    const reads: string[] = [];
    function Probe({ value }: { readonly value: string }): React.ReactElement {
      const valueRef = useLatestRef<string>(value);
      renders.push(value);
      return (
        <button type="button" onClick={(): void => void reads.push(valueRef.current)}>
          read
        </button>
      );
    }
    function App({ value }: { readonly value: string }): React.ReactElement {
      return (
        <React.Suspense fallback={null}>
          <Probe value={value} />
          <Suspender on={value === "B"} />
        </React.Suspense>
      );
    }
    const { container, inTransition } = mount(<App value="A" />);
    expect(renders).toEqual(["A"]);

    inTransition(<App value="B" />);
    await tick();
    await until((): boolean => renders.includes("B"), "the transition's render of B");
    container.querySelector("button")!.click();

    expect(reads).toEqual(["A"]);
    expect(container.querySelector("button")).not.toBeNull();
  });

  it("a commit publishes before layout effects: a child's layout effect sees this commit's value", (): void => {
    const seen: string[] = [];
    function Child({ read }: { readonly read: () => string }): null {
      React.useLayoutEffect((): void => {
        seen.push(read());
      });
      return null;
    }
    function Parent({ value }: { readonly value: string }): React.ReactElement {
      const valueRef = useLatestRef<string>(value);
      return <Child read={(): string => valueRef.current} />;
    }
    const container: HTMLElement = document.createElement("div");
    const root: Root = createRoot(container);
    mounted.push({ root, container });
    flushSync((): void => root.render(<Parent value="A" />));
    flushSync((): void => root.render(<Parent value="B" />));
    flushSync((): void => root.render(<Parent value="C" />));
    expect(seen).toEqual(["A", "B", "C"]);
  });

  it("renders on the server, holding the first value", (): void => {
    const seen: number[] = [];
    function Probe({ value }: { readonly value: number }): React.ReactElement {
      const valueRef = useLatestRef<number>(value);
      // eslint-disable-next-line react-hooks/refs -- a deliberate probe: the server render reads what the ref holds
      seen.push(valueRef.current);
      return <span>{value}</span>;
    }
    expect(renderToString(<Probe value={7} />)).toBe("<span>7</span>");
    expect(seen).toEqual([7]);
  });
});

const CONFIG: TilingLayoutConfig = { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 };
const TILES: TilingTile[] = [
  { id: "a", title: "a" },
  { id: "b", title: "b" },
];
const PAIR: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "leaf", id: "leaf:a", tileId: "a" },
  second: { kind: "leaf", id: "leaf:b", tileId: "b" },
};

describe("the renderer's layout callback", (): void => {
  it("a key that changes the layout calls the committed callback, not one of a render React threw away", async (): Promise<void> => {
    const calls: string[] = [];
    const renders: string[] = [];
    const callbacks: Record<string, (next: TilingLayoutNode) => void> = {
      A: (): void => void calls.push("A"),
      B: (): void => void calls.push("B"),
    };
    const renderTile = ({ tile, leafId }: TilingRenderTileProps): React.ReactNode => (
      <article data-leaf-id={leafId} tabIndex={-1}>
        {tile.id}
      </article>
    );
    // The renderer is rendered before the suspending sibling, so the discarded render reaches it.
    function Tracked({ which }: { readonly which: string }): React.ReactElement {
      renders.push(which);
      return <TilingRenderer tiles={TILES} config={CONFIG} layout={PAIR} onLayoutChange={callbacks[which]} renderTile={renderTile} />;
    }
    function Host({ which }: { readonly which: string }): React.ReactElement {
      return (
        <React.Suspense fallback={null}>
          <Tracked which={which} />
          <Suspender on={which === "B"} />
        </React.Suspense>
      );
    }
    const { container, inTransition } = mount(<Host which="A" />);
    await tick();
    container.querySelector<HTMLElement>("[data-leaf-id]")!.focus();
    expect(container.contains(document.activeElement)).toBe(true);

    inTransition(<Host which="B" />);
    await tick();
    await until((): boolean => renders.includes("B"), "the transition's render with callback B");
    // Alt+L: the layout mode cycles, a layout change.
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", { code: "KeyL", key: "l", altKey: true, bubbles: true, cancelable: true }),
    );

    expect(calls).toEqual(["A"]);
  });
});
