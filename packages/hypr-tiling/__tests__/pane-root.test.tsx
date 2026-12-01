/**
 * @jest-environment jsdom
 *
 * One function finds a leaf's pane root: the first element with its `data-leaf-id` under the leaf's wrapper (any tag;
 * never a transition snapshot, a fold-flip clone or the hidden pool). In development the renderer warns once for a
 * custom pane whose root it cannot find, in both pane identity modes, for panes added later too; production builds run
 * no check.
 */
import { afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { TilingPaneRoot } from "../react/tiling-pane-primitives";
import * as paneRoot from "../react/pane-root";
import { createDomMeasurementPort } from "../react/dom-measurement-port";
import { FOLD_FLIP_CLONE_ATTR, WORKSPACE_TRANSITION_LAYER_ATTR } from "../react/dom-view-capture";
import type {
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneIdentityMode,
  TilingRenderTileProps,
  TilingSplitNode,
  TilingTile,
} from "../engine/types";
import { seeded } from "./golden/cases";

beforeAll((): void => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof scope.ResizeObserver === "undefined") {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});

afterEach((): void => {
  cleanup();
  jest.restoreAllMocks();
});

function fragment(html: string): HTMLElement {
  const host: HTMLElement = document.createElement("div");
  host.innerHTML = html;
  document.body.appendChild(host);
  return host;
}

describe("the pane-root function", (): void => {
  it("takes the outermost element with the leaf's id, of any tag", (): void => {
    const host: HTMLElement = fragment(
      '<div data-hpt-leaf="t"><div data-leaf-id="a" id="outer"><header data-leaf-id="a" id="inner">title</header></div></div>',
    );
    const wrapper: Element = host.querySelector("[data-hpt-leaf]") as Element;
    expect(paneRoot.paneRootIn(wrapper, "a")?.id).toBe("outer");
    expect(paneRoot.findPaneRoot(host, "a")?.id).toBe("outer");
    expect(paneRoot.paneRootFromElement(host.querySelector("#inner") as Element, "a")?.id).toBe("outer");
    host.remove();
  });

  it("never takes a transition snapshot, a fold-flip clone or the hidden pool", (): void => {
    const host: HTMLElement = fragment(
      `<div ${WORKSPACE_TRANSITION_LAYER_ATTR}><div data-leaf-id="a" id="snapshot"></div></div>` +
        `<div ${FOLD_FLIP_CLONE_ATTR}><div data-leaf-id="a" id="clone"></div></div>` +
        '<div data-hpt-pane-pool><div data-leaf-id="a" id="parked"></div></div>' +
        '<div data-hpt-leaf="t"><article data-leaf-id="a" id="drawn"></article></div>',
    );
    expect(paneRoot.findPaneRoot(host, "a")?.id).toBe("drawn");
    host.remove();
  });

  it("escapes ids with quotes, colons and backslashes (jsdom has no CSS.escape)", (): void => {
    expect((globalThis as unknown as { CSS?: unknown }).CSS).toBeUndefined();
    for (const id of ['say "hi"', "leaf:b", "back\\slash", "tab\tbreak", "plain"]) {
      const host: HTMLElement = document.createElement("div");
      const wrapper: HTMLElement = document.createElement("div");
      wrapper.setAttribute("data-hpt-leaf", "t");
      const root: HTMLElement = document.createElement("div");
      root.setAttribute("data-leaf-id", id);
      wrapper.appendChild(root);
      host.appendChild(wrapper);
      expect(paneRoot.paneRootIn(wrapper, id)).toBe(root);
      expect(paneRoot.findPaneRoot(host, id)).toBe(root);
    }
  });

  it("skips a wrapper inside a clone when it reviews, and judges nothing there", (): void => {
    const host: HTMLElement = fragment(`<div ${FOLD_FLIP_CLONE_ATTR}><div data-hpt-leaf="t"><p>no root</p></div></div>`);
    const state: paneRoot.PaneRootCheckState = paneRoot.createPaneRootCheckState();
    paneRoot.reviewPaneRoots(state, new Map([["t", host.querySelector("[data-hpt-leaf]") as Element]]), new Map([["t", "a"]]));
    expect(state.pending.size).toBe(0);
    paneRoot.disposePaneRootCheck(state);
    host.remove();
  });
});

const leaf = (id: string, tileId: string = id): TilingLeafNode => ({ kind: "leaf", id, tileId });
const split = (id: string, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis: "horizontal",
  ratio: 0.5,
  first,
  second,
});

function randomLayout(r: () => number, tileIds: ReadonlyArray<string>): TilingLayoutNode {
  let seq: number = 0;
  const build = (ids: ReadonlyArray<string>): TilingLayoutNode => {
    if (ids.length === 1) return leaf(`L-${ids[0]!}`, ids[0]!);
    if (ids.length === 2 && r() < 0.3) {
      return { kind: "group", id: `g${seq++}`, activeMemberId: `L-${ids[0]!}`, members: [leaf(`L-${ids[0]!}`, ids[0]!), leaf(`L-${ids[1]!}`, ids[1]!)] };
    }
    const cut: number = 1 + Math.floor(r() * (ids.length - 1));
    return split(`s${seq++}`, build(ids.slice(0, cut)), build(ids.slice(cut)));
  };
  return build(tileIds);
}

/** Shown leaves: a group gives its active member. */
function shownLeaves(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.id];
  if (node.kind === "group") return [node.activeMemberId];
  return [...shownLeaves(node.first), ...shownLeaves(node.second)];
}

/** A pane that roots on `data-leaf-id`, unless its tile is in `bad`. */
function paneFor(bad: ReadonlySet<string>): (args: TilingRenderTileProps) => React.ReactNode {
  return (args: TilingRenderTileProps): React.ReactNode =>
    bad.has(args.tile.id) ? (
      <section className="wrong-root">
        <header onPointerDown={args.onHandlePointerDown}>{args.tile.title}</header>
      </section>
    ) : (
      <TilingPaneRoot pane={args}>
        <header onPointerDown={args.onHandlePointerDown}>{args.tile.title}</header>
      </TilingPaneRoot>
    );
}

function tilesFor(ids: ReadonlyArray<string>): TilingTile[] {
  return ids.map((id: string): TilingTile => ({ id, title: `title ${id}` }));
}

async function frames(): Promise<void> {
  await act(async (): Promise<void> => {
    await new Promise<void>((done: () => void): void => {
      setTimeout(done, 60);
    });
  });
}

function rootWarnings(spy: jest.SpiedFunction<typeof console.warn>): string[] {
  return spy.mock.calls.map((call: unknown[]): string => String(call[0])).filter((text: string): boolean => text.includes("data-leaf-id"));
}

describe("every reader takes the same, outer pane root", (): void => {
  // The root and its header both carry the leaf id; a `<div>` root works as an `<article>` would.
  function twoAttributePane(args: TilingRenderTileProps): React.ReactNode {
    return (
      <div data-leaf-id={args.leafId} data-outer="" tabIndex={-1} onFocus={args.onFocus}>
        <header data-leaf-id={args.leafId} onPointerDown={args.onHandlePointerDown}>
          {args.tile.title}
        </header>
      </div>
    );
  }

  it("the drag source is the outer root, found through the one function", async (): Promise<void> => {
    const scope = globalThis as unknown as { PointerEvent?: unknown };
    if (typeof scope.PointerEvent === "undefined") {
      scope.PointerEvent = class extends MouseEvent {
        readonly pointerId: number;
        readonly pointerType: string;
        readonly isPrimary: boolean;
        constructor(type: string, init: PointerEventInit = {}) {
          super(type, init);
          this.pointerId = init.pointerId ?? 1;
          this.pointerType = init.pointerType ?? "mouse";
          this.isPrimary = init.isPrimary ?? true;
        }
      };
    }
    const fromElement = jest.spyOn(paneRoot, "paneRootFromElement");
    const view = render(
      <TilingRenderer
        layout={split("root", leaf("a"), leaf("b"))}
        tiles={tilesFor(["a", "b"])}
        config={{ gapPx: 8, minPaneSizePx: 60, handleSizePx: 6 }}
        onLayoutChange={(): void => {}}
        renderTile={twoAttributePane}
      />,
    );
    await frames();
    const header: HTMLElement = view.container.querySelector('header[data-leaf-id="b"]') as HTMLElement;
    await act(async (): Promise<void> => {
      header.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 5, clientY: 5, pointerId: 1 }));
    });
    expect(fromElement).toHaveBeenCalled();
    const outer: Element | null = view.container.querySelector('[data-outer][data-leaf-id="b"]');
    expect(fromElement.mock.results.map((result) => result.value)).toContain(outer);
    expect(fromElement.mock.results.map((result) => result.value)).not.toContain(header);
    await act(async (): Promise<void> => {
      header.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, clientX: 5, clientY: 5, pointerId: 1 }));
    });
  });

  it("the maximize focus goes to the outer root", async (): Promise<void> => {
    const props = {
      layout: split("root", leaf("a"), leaf("b")),
      tiles: tilesFor(["a", "b"]),
      config: { gapPx: 8, minPaneSizePx: 60, handleSizePx: 6 },
      onLayoutChange: (): void => {},
      renderTile: twoAttributePane,
    };
    const view = render(<TilingRenderer {...props} maximizedLeafId={null} />);
    await frames();
    view.rerender(<TilingRenderer {...props} maximizedLeafId="b" />);
    await frames();
    expect(document.activeElement).toBe(view.container.querySelector('[data-outer][data-leaf-id="b"]'));
  });

  it("the measurement port measures the outer root", (): void => {
    const host: HTMLDivElement = document.createElement("div");
    host.innerHTML =
      '<div data-hpt-leaf="b"><div data-leaf-id="b" id="outer"><header data-leaf-id="b" id="inner"></header></div></div>';
    document.body.appendChild(host);
    const outer: HTMLElement = host.querySelector("#outer") as HTMLElement;
    const inner: HTMLElement = host.querySelector("#inner") as HTMLElement;
    outer.getBoundingClientRect = (): DOMRect => ({ x: 0, y: 0, width: 300, height: 200, top: 0, left: 0, right: 300, bottom: 200, toJSON: () => ({}) }) as DOMRect;
    inner.getBoundingClientRect = (): DOMRect => ({ x: 0, y: 0, width: 300, height: 20, top: 0, left: 0, right: 300, bottom: 20, toJSON: () => ({}) }) as DOMRect;
    const port = createDomMeasurementPort({
      rootRef: { current: host },
      viewportRef: { current: host },
      groupTabStripRefs: { current: new Map() },
      groupDropTargetRefs: { current: new Map() },
    });
    expect(port.measureLeafRect("b")?.height).toBe(200);
    host.remove();
  });
});

describe("the development warning for a pane root the renderer can't find", (): void => {
  for (const paneIdentity of ["stable", "slot"] as const) {
    it(`warns once per pane without a root, and never for a correct one (${paneIdentity})`, async (): Promise<void> => {
      const r: () => number = seeded(paneIdentity === "stable" ? 91 : 92);
      for (let round: number = 0; round < 6; round += 1) {
        const warn = jest.spyOn(console, "warn").mockImplementation((): void => {});
        const tileIds: string[] = Array.from({ length: 2 + Math.floor(r() * 4) }, (_: unknown, i: number): string => `t${i}`);
        const layout: TilingLayoutNode = randomLayout(r, tileIds);
        const shown: string[] = shownLeaves(layout);
        const bad: Set<string> = new Set(
          shown.filter((): boolean => r() < 0.4).map((leafId: string): string => leafId.slice(2)),
        );
        const view = render(
          <TilingRenderer
            layout={layout}
            tiles={tilesFor(tileIds)}
            config={{ gapPx: 8, minPaneSizePx: 60, handleSizePx: 6 }}
            onLayoutChange={(): void => {}}
            paneIdentity={paneIdentity as TilingPaneIdentityMode}
            renderTile={paneFor(bad)}
          />,
        );
        await frames();
        await frames();
        const warnings: string[] = rootWarnings(warn);
        expect(warnings).toHaveLength(bad.size);
        for (const tileId of bad) {
          expect(warnings.some((text: string): boolean => text.includes(`pane "L-${tileId}"`) && text.includes("TilingPaneRoot"))).toBe(true);
        }
        view.unmount();
        warn.mockRestore();
      }
    });
  }

  it("warns for a pane with a wrong root added after mount, once", async (): Promise<void> => {
    const warn = jest.spyOn(console, "warn").mockImplementation((): void => {});
    const bad: Set<string> = new Set(["late"]);
    const tiles: TilingTile[] = tilesFor(["a", "b", "late"]);
    const props = { tiles, config: { gapPx: 8, minPaneSizePx: 60, handleSizePx: 6 }, onLayoutChange: (): void => {}, renderTile: paneFor(bad) };
    const view = render(<TilingRenderer {...props} layout={split("root", leaf("a"), leaf("b"))} />);
    await frames();
    expect(rootWarnings(warn)).toEqual([]);
    const withLate: TilingLayoutNode = split("root", leaf("a"), split("right", leaf("b"), leaf("late")));
    // No further render after the one that adds it: the frame after that commit judges the new pane (stable mode
    // mounts its children in a commit of the pane's own).
    view.rerender(<TilingRenderer {...props} layout={withLate} />);
    await frames();
    expect(rootWarnings(warn)).toHaveLength(1);
    expect(rootWarnings(warn)[0]).toContain('pane "late"');
  });

  it("says nothing for a pane behind a resolved Suspense boundary inside TilingPaneRoot", async (): Promise<void> => {
    const warn = jest.spyOn(console, "warn").mockImplementation((): void => {});
    render(
      <TilingRenderer
        layout={split("root", leaf("a"), leaf("b"))}
        tiles={tilesFor(["a", "b"])}
        config={{ gapPx: 8, minPaneSizePx: 60, handleSizePx: 6 }}
        onLayoutChange={(): void => {}}
        renderTile={(args: TilingRenderTileProps): React.ReactNode => (
          <TilingPaneRoot pane={args}>
            <React.Suspense fallback={<p>loading</p>}>
              <p>{args.tile.title}</p>
            </React.Suspense>
          </TilingPaneRoot>
        )}
      />,
    );
    await frames();
    expect(rootWarnings(warn)).toEqual([]);
  });

  it("runs no check in a production build", async (): Promise<void> => {
    const warn = jest.spyOn(console, "warn").mockImplementation((): void => {});
    const review = jest.spyOn(paneRoot, "reviewPaneRoots");
    const env: string | undefined = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      render(
        <TilingRenderer
          layout={split("root", leaf("a"), leaf("b"))}
          tiles={tilesFor(["a", "b"])}
          config={{ gapPx: 8, minPaneSizePx: 60, handleSizePx: 6 }}
          onLayoutChange={(): void => {}}
          renderTile={paneFor(new Set(["a", "b"]))}
        />,
      );
      await frames();
    } finally {
      process.env.NODE_ENV = env;
    }
    expect(review).not.toHaveBeenCalled();
    expect(rootWarnings(warn)).toEqual([]);
  });

  it("runs no check for the library's own pane (no renderTile)", async (): Promise<void> => {
    const review = jest.spyOn(paneRoot, "reviewPaneRoots");
    render(
      <TilingRenderer
        layout={split("root", leaf("a"), leaf("b"))}
        tiles={tilesFor(["a", "b"])}
        config={{ gapPx: 8, minPaneSizePx: 60, handleSizePx: 6 }}
        onLayoutChange={(): void => {}}
      />,
    );
    await frames();
    expect(review).not.toHaveBeenCalled();
  });

  it("runs the check in development (the spy above is load-bearing)", async (): Promise<void> => {
    const review = jest.spyOn(paneRoot, "reviewPaneRoots");
    render(
      <TilingRenderer
        layout={split("root", leaf("a"), leaf("b"))}
        tiles={tilesFor(["a", "b"])}
        config={{ gapPx: 8, minPaneSizePx: 60, handleSizePx: 6 }}
        onLayoutChange={(): void => {}}
        renderTile={paneFor(new Set())}
      />,
    );
    await frames();
    expect(review).toHaveBeenCalled();
  });
});
