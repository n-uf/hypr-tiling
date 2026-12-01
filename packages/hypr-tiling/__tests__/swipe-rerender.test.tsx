/**
 * @jest-environment jsdom
 *
 * A host re-renders on every workspace change, and its `interaction` is resolved anew each time. The swipe must stay
 * the same swipe through that: a trackpad's momentum right after a commit is swallowed by the lockout, with the
 * default numbers and with a custom `interaction.swipe` alike.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingLayoutNode, TilingSwipeConfig, TilingTile } from "../index";
import type { TilingWorkspaceSet } from "../engine/workspace-set";

beforeAll((): void => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (scope.ResizeObserver === undefined) {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});
beforeEach((): void => {
  jest.useFakeTimers();
});
afterEach((): void => {
  cleanup();
  jest.useRealTimers();
});

const leaf = (id: string): TilingLayoutNode => ({ kind: "leaf", id: `leaf:${id}`, tileId: id });
const TILES: TilingTile[] = ["a", "b", "c", "d"].map((id: string): TilingTile => ({ id, title: id }));
const SET: TilingWorkspaceSet = { workspaces: ["m", "o", "p", "q"].map((id: string, index: number) => ({ id, name: id, layout: leaf(TILES[index].id) })), activeId: "m" };

/** Two wheel bursts, the second right after the first's commit (its momentum): the workspaces each one switched to. */
function twoBursts(swipe: Partial<TilingSwipeConfig> | null): string[] {
  const seen: string[] = [];
  function Host(): React.ReactElement {
    const [set, setSet] = React.useState<TilingWorkspaceSet>(SET);
    return (
      <TilingRenderer
        tiles={TILES}
        config={{ gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 }}
        workspaces={set}
        onWorkspacesChange={(next: TilingWorkspaceSet): void => {
          seen.push(next.activeId);
          setSet(next);
        }}
        interaction={{ dragRecovery: { enable: false }, workspaces: { switch: { wheelSwipe: true } }, ...(swipe == null ? {} : { swipe }) }}
        renderTile={(args): React.ReactNode => <div data-leaf-id={args.leafId}>{args.tile.id}</div>}
      />
    );
  }
  const { container } = render(<Host />);
  const host = container.querySelector(".hpt-root") as HTMLElement;
  const wheel = (dx: number): void => {
    act((): void => {
      host.dispatchEvent(new WheelEvent("wheel", { deltaX: dx, bubbles: true, cancelable: true, metaKey: swipe?.modifier === "meta" }));
    });
  };
  const burst = (): void => {
    for (let i = 0; i < 12; i += 1) {
      wheel(40);
      act((): void => {
        jest.advanceTimersByTime(8);
      });
    }
    act((): void => {
      jest.advanceTimersByTime(130);
    });
  };
  burst();
  burst();
  return seen;
}

describe("a swipe through a re-rendering host", () => {
  it("with the default numbers, momentum after a commit is swallowed", () => {
    expect(twoBursts(null)).toEqual(["o"]);
  });

  it("with a custom interaction.swipe, the same", () => {
    expect(twoBursts({ modifier: "meta" })).toEqual(["o"]);
    expect(twoBursts({ commitFraction: 0.3, lockoutMs: 400 })).toEqual(["o"]);
  });
});
