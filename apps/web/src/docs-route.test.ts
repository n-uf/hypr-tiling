import { describe, expect, it } from "@jest/globals";
import * as React from "react";
import { preloadableRoute, type RouteProps } from "./docs-route";

const Page = (): React.ReactElement => React.createElement("main");

/** Render the route as React does: call it, and return what it throws. */
function thrownBy(render: () => unknown): unknown {
  try {
    render();
  } catch (thrown: unknown) {
    return thrown;
  }
  return undefined;
}

/** A loader whose first call rejects with `error` and later calls resolve to the page. */
function failingOnce(
  error: Error,
  onCall: () => void,
): () => Promise<{ default: React.ComponentType<RouteProps> }> {
  let failed = false;
  return (): Promise<{ default: React.ComponentType<RouteProps> }> => {
    onCall();
    if (!failed) {
      failed = true;
      return Promise.reject(error);
    }
    return Promise.resolve({ default: Page });
  };
}

describe("a preloadable route after a failed load", (): void => {
  it("rejects with the load's error, then loads again on the next preload", async (): Promise<void> => {
    const error = new Error("chunk gone");
    let calls = 0;
    const route = preloadableRoute(failingOnce(error, (): void => {
      calls += 1;
    }));
    await expect(route.preload()).rejects.toBe(error);
    expect(route.isLoaded()).toBe(false);
    await route.preload();
    expect(calls).toBe(2);
    expect(route.isLoaded()).toBe(true);
  });

  it("a render throws the error once, for an error boundary; the render after it retries", async (): Promise<void> => {
    const error = new Error("offline");
    let calls = 0;
    const route = preloadableRoute(failingOnce(error, (): void => {
      calls += 1;
    }));
    const waiting: unknown = thrownBy((): unknown => route({}));
    expect(waiting).toBeInstanceOf(Promise);
    await expect(waiting).rejects.toBe(error);
    expect(thrownBy((): unknown => route({}))).toBe(error);
    const retry: unknown = thrownBy((): unknown => route({}));
    expect(retry).toBeInstanceOf(Promise);
    await retry;
    expect(calls).toBe(2);
    expect(thrownBy((): unknown => route({}))).toBeUndefined();
  });
});
