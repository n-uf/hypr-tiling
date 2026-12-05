/**
 * @jest-environment ../../packages/hypr-tiling/node_modules/jest-environment-jsdom
 */
import { afterEach, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createWatchedRef, type WatchedRef } from "./watched-ref";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

afterEach((): void => {
  act((): void => root?.unmount());
  root = null;
});

describe("createWatchedRef", (): void => {
  it("tells each listener once per change, never for the value already held, and not after unsubscribing", (): void => {
    const ref: WatchedRef<number> = createWatchedRef<number>(1);
    const told: number[] = [];
    const stop = ref.watch((): void => {
      told.push(ref.current);
    });
    ref.current = 1;
    ref.current = 2;
    ref.current = 2;
    ref.current = 3;
    stop();
    ref.current = 4;
    expect(told).toEqual([2, 3]);
    expect(ref.current).toBe(4);
  });

  it("a listener that an earlier one took off during the same write is not told", (): void => {
    const ref: WatchedRef<number> = createWatchedRef<number>(0);
    const told: string[] = [];
    let stopSecond: () => void = (): void => undefined;
    ref.watch((): void => {
      told.push("first");
      stopSecond();
    });
    stopSecond = ref.watch((): void => {
      told.push("second");
    });
    ref.current = 1;
    expect(told).toEqual(["first"]);
  });

  it("follows what React writes through useImperativeHandle: the handle, a rebuilt one, then none", (): void => {
    interface Handle {
      readonly id: number;
    }
    const Owner = React.forwardRef<Handle, { id: number }>(function Owner({ id }, ref): React.ReactElement {
      React.useImperativeHandle(ref, (): Handle => ({ id }), [id]);
      return React.createElement("span");
    });
    const ref: WatchedRef<Handle | null> = createWatchedRef<Handle | null>(null);
    const seen: Array<number | null> = [];
    ref.watch((): void => {
      seen.push(ref.current?.id ?? null);
    });
    const host: HTMLDivElement = document.createElement("div");
    root = createRoot(host);
    act((): void => root!.render(React.createElement(Owner, { id: 1, ref })));
    act((): void => root!.render(React.createElement(Owner, { id: 2, ref })));
    act((): void => root!.render(null));
    // React clears a handle before it sets the rebuilt one.
    expect(seen).toEqual([1, null, 2, null]);
  });
});
