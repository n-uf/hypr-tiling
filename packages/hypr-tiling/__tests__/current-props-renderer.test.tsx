/**
 * @jest-environment jsdom
 *
 * Every pane render reads the current props. A host changes one prop and nothing else; the next render's pane
 * args (and the hover diagnostics) carry the new value, not the one of the render the tree was first built in.
 *
 * jsdom has no layout: the viewport's client size is `VIEWPORT`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer, TilingRendererWithObservability } from "../react/tiling-renderer";
import type {
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLiveHitLogState,
  TilingRenderTileProps,
  TilingTile,
} from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";

const VIEWPORT: { width: number; height: number } = { width: 1000, height: 600 };
const originals: Array<[string, PropertyDescriptor | undefined]> = [];

beforeAll((): void => {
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
  for (const [name, descriptor] of originals) {
    if (descriptor != null) Object.defineProperty(HTMLElement.prototype, name, descriptor);
  }
});

afterEach((): void => {
  cleanup();
});

const CONFIG: TilingLayoutConfig = { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 };
const TILES: TilingTile[] = [
  { id: "a", title: "a" },
  { id: "b", title: "b" },
  { id: "c", title: "c" },
];
const PAIR: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "leaf", id: "leaf:a", tileId: "a" },
  second: { kind: "leaf", id: "leaf:b", tileId: "b" },
};
/** The tiles `PAIR` draws, so the renderer draws the tree as given (no tile added by its coverage repair). */
const PAIR_TILES: TilingTile[] = TILES.slice(0, 2);
const NO_RECOVERY: TilingInteractionCapabilities = { dragRecovery: { enable: false } };

/** The last args each tile was rendered with. */
function recorder(): { last: Map<string, TilingRenderTileProps>; renderTile: (args: TilingRenderTileProps) => React.ReactNode } {
  const last: Map<string, TilingRenderTileProps> = new Map<string, TilingRenderTileProps>();
  return {
    last,
    renderTile: (args: TilingRenderTileProps): React.ReactNode => {
      last.set(args.tile.id, args);
      return <div>{args.tile.id}</div>;
    },
  };
}

describe("every pane render reads the current props", () => {
  it("a tile seated in another workspace too reports its new seat count, with the active layout unchanged", () => {
    const { last, renderTile } = recorder();
    const other = (layout: TilingLayoutNode): TilingWorkspaceSet => ({
      workspaces: [
        { id: "m", name: "m", layout: PAIR },
        { id: "o", name: "o", layout },
      ],
      activeId: "m",
    });
    const view = (set: TilingWorkspaceSet): React.ReactElement => (
      <TilingRenderer tiles={TILES} config={CONFIG} workspaces={set} onWorkspacesChange={(): void => undefined} interaction={NO_RECOVERY} renderTile={renderTile} />
    );
    const { rerender } = render(view(other({ kind: "leaf", id: "leaf:c", tileId: "c" })));
    expect(last.get("a")?.seatCount).toBe(1);
    act((): void => {
      rerender(view(other({ kind: "leaf", id: "leaf:a2", tileId: "a" })));
    });
    expect(last.get("a")?.seatCount).toBe(2);
  });

  // A guard: a switch also hands the tree a new seat-count map, so this one already held before the fix.
  it("a switch to a workspace drawing the same tree reports the new workspace id", () => {
    const { last, renderTile } = recorder();
    const view = (activeId: string): React.ReactElement => (
      <TilingRenderer
        tiles={PAIR_TILES}
        config={CONFIG}
        workspaces={{ workspaces: [{ id: "m", name: "m", layout: PAIR }, { id: "o", name: "o", layout: PAIR }], activeId }}
        onWorkspacesChange={(): void => undefined}
        interaction={NO_RECOVERY}
        renderTile={renderTile}
      />
    );
    const { rerender } = render(view("m"));
    expect(last.get("a")?.workspaceId).toBe("m");
    act((): void => {
      rerender(view("o"));
    });
    expect(last.get("a")?.workspaceId).toBe("o");
  });

  // A guard: the fold lookup already follows `config`, so this one already held before the fix.
  it("a collapsed pane's body follows config.collapseBodyMode", () => {
    const { last, renderTile } = recorder();
    const layout: TilingLayoutNode = { ...PAIR, first: { kind: "leaf", id: "leaf:a", tileId: "a", collapsed: true } } as TilingLayoutNode;
    const view = (config: TilingLayoutConfig): React.ReactElement => (
      <TilingRenderer
        tiles={PAIR_TILES}
        config={config}
        layout={layout}
        onLayoutChange={(): void => undefined}
        interaction={{ ...NO_RECOVERY, paneTitleBarControls: { collapse: true } }}
        renderTile={renderTile}
      />
    );
    const { rerender } = render(view({ ...CONFIG, collapseBodyMode: "keep-mounted" }));
    const before = last.get("a")?.paneBodyRenderMode;
    act((): void => {
      rerender(view({ ...CONFIG, collapseBodyMode: "unmount" }));
    });
    const after = last.get("a")?.paneBodyRenderMode;
    expect(after).not.toBe(before);
    // The same config again from the start draws what the change drew.
    cleanup();
    render(view({ ...CONFIG, collapseBodyMode: "unmount" }));
    expect(last.get("a")?.paneBodyRenderMode).toBe(after);
  });

  it("the hover diagnostics report the drop hit-zone geometry in effect at the pointer move", () => {
    const { last, renderTile } = recorder();
    const seen: Array<TilingLiveHitLogState | null> = [];
    const view = (centerRatio: number): React.ReactElement => (
      <TilingRendererWithObservability
        tiles={PAIR_TILES}
        config={CONFIG}
        layout={PAIR}
        onLayoutChange={(): void => undefined}
        interaction={{ ...NO_RECOVERY, dropHitZoneGeometry: { centerRatio } }}
        onLiveHitLogChange={(state: TilingLiveHitLogState | null): void => {
          seen.push(state);
        }}
        renderTile={renderTile}
      />
    );
    const hover = (): TilingLiveHitLogState | null => {
      const target: HTMLDivElement = document.createElement("div");
      const event = { clientX: 100, clientY: 100, currentTarget: target, target } as unknown as React.PointerEvent<HTMLElement>;
      seen.length = 0;
      act((): void => {
        last.get("a")?.onPointerMove(event);
      });
      return seen.at(-1) ?? null;
    };
    const { rerender } = render(view(0.5));
    expect(hover()?.centerRatio).toBeCloseTo(0.5);
    act((): void => {
      rerender(view(0.8));
    });
    expect(hover()?.centerRatio).toBeCloseTo(0.8);
  });
});
