/**
 * @jest-environment jsdom
 *
 * `useWorkspaceSwipeDriver` runs the paged swipe on its element and publishes what a tab strip reads: a wheel run
 * holding the configured modifier swipes, one without it doesn't.
 */
import { afterEach, describe, expect, it } from "@jest/globals";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { SchedulerPort } from "../engine/scheduler-port";
import { resolveSwipeConfig, type TilingWorkspaceSwipeSnapshot } from "../engine/swipe-config";
import { createWorkspaceSwipeStore, useWorkspaceSwipeDriver, type TilingWorkspaceSwipeStore } from "../react/use-workspace-swipe";

afterEach((): void => {
  cleanup();
});

describe("useWorkspaceSwipeDriver: the wheel's modifier", (): void => {
  it("a wheel run with the configured modifier swipes; one without it doesn't", (): void => {
    let now = 1000;
    const scheduler: SchedulerPort = {
      now: (): number => now,
      setTimer: (): number => 0,
      clearTimer: (): void => {},
      requestFrame: (): number => 0,
      cancelFrame: (): void => {},
    };
    const store: TilingWorkspaceSwipeStore = createWorkspaceSwipeStore();
    const seen: TilingWorkspaceSwipeSnapshot[] = [];
    store.subscribe((): void => {
      seen.push(store.getSnapshot());
    });
    const element: HTMLElement = document.createElement("div");
    document.body.appendChild(element);
    const config = resolveSwipeConfig({ modifier: "meta" });
    renderHook((): void => {
      useWorkspaceSwipeDriver({ store, element, wheel: true, touch: false, config, hasPrev: true, hasNext: true, dragActive: false, dispatch: (): void => {}, scheduler });
    });
    const wheel = (meta: boolean): void => {
      act((): void => {
        now += 16;
        element.dispatchEvent(new WheelEvent("wheel", { deltaX: 30, deltaY: 0, metaKey: meta, bubbles: true, cancelable: true }));
      });
    };

    wheel(false);
    wheel(false);
    expect(seen.some((s: TilingWorkspaceSwipeSnapshot): boolean => s.phase === "tracking")).toBe(false);

    // A fresh run, after the wheel rested, holding Meta tracks towards next.
    now += 1000;
    wheel(true);
    wheel(true);
    expect(seen.some((s: TilingWorkspaceSwipeSnapshot): boolean => s.phase === "tracking" && s.target === "next")).toBe(true);
    element.remove();
  });
});
