/**
 * @jest-environment jsdom
 *
 * The site's latest ref is published when its render commits; a render React throws away publishes nothing.
 * The discarded render is a transition that reaches a child suspended on a promise that never settles.
 * The roots run outside `act`, which would otherwise hold the transition back.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { useLatestRef } from "./use-latest-ref";

const actFlag = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const savedActFlag: boolean | undefined = actFlag.IS_REACT_ACT_ENVIRONMENT;
const mounted: Root[] = [];
const NEVER: Promise<never> = new Promise<never>((): void => undefined);

beforeAll((): void => {
  actFlag.IS_REACT_ACT_ENVIRONMENT = false;
});
afterAll((): void => {
  actFlag.IS_REACT_ACT_ENVIRONMENT = savedActFlag;
});
afterEach((): void => {
  for (const root of mounted.splice(0)) flushSync((): void => root.unmount());
});

function mount(element: React.ReactElement): { container: HTMLElement; root: Root } {
  const container: HTMLElement = document.createElement("div");
  const root: Root = createRoot(container);
  mounted.push(root);
  flushSync((): void => root.render(element));
  return { container, root };
}

async function until(done: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 100; i += 1) {
    if (done()) return;
    await new Promise<void>((resolve): void => {
      setTimeout(resolve, 0);
    });
  }
  throw new Error(`timed out waiting for ${what}`);
}

/** Suspends for good while `on`: the transition that renders it never commits. */
function Suspender({ on }: { readonly on: boolean }): null {
  if (on) React.use(NEVER);
  return null;
}

describe("useLatestRef (site)", (): void => {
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
    const { container, root } = mount(<App value="A" />);
    React.startTransition((): void => root.render(<App value="B" />));
    await until((): boolean => renders.includes("B"), "the transition's render of B");
    container.querySelector("button")!.click();
    expect(reads).toEqual(["A"]);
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
    const { root } = mount(<Parent value="A" />);
    flushSync((): void => root.render(<Parent value="B" />));
    expect(seen).toEqual(["A", "B"]);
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
