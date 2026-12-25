/**
 * @jest-environment jsdom
 *
 * Fit to content and the resets, on a mounted renderer. Nine properties, one `describe` each:
 *
 * - `fit-only-on-dispatch`: a fit runs for a `fit-to-content` command and for nothing else;
 * - `fit-held-first-paint`: the container is measured before the first paint, a fit asked for by then is in that
 *   paint, and an `assumedSize` never counts as a measure;
 * - `reset-and-fit-one-change`: a reset and a fit in one handler reach the host as one change, on every route a host
 *   resets by, and never bring the layout from before the reset back;
 * - `fit-canrun-no-measure`: asking `canRun` never asks a pane;
 * - `fit-short-480`: the worked board at 1400×480, mounted: its ratios, its one report and its words;
 * - `fit-short-once`: one report per fit that changed something, for the first short pane in reading order;
 * - `fit-then-divider`: a fit writes ordinary ratios; a divider drag and a window resize work on them as ever;
 * - `fit-noop-without-prop`: without `fitToContent` (or `defaultLayout`) the command does nothing;
 * - `fit-drag-isolated`: no pane is asked while a pane, a divider or a spring-loaded carry is held; the fit runs once
 *   after it, on the layout the host then holds.
 *
 * Then what a fit reads from the board (collapsed panes, groups, master splits, floors, one axis), and the development
 * warning for a reset overwritten by a stale closure.
 *
 * jsdom has no layout: the viewport's client size is `VIEWPORT`, a leaf wrapper reports the rect `layOut` gives it, and
 * `resizeTo` tells the renderer's `ResizeObserver`. Timers are fake, except where the first paint is the point.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { useTilingWorkspaceSetController } from "../react/use-tiling-workspace-set-controller";
import type { TilingWorkspaceSetCommitReason, TilingWorkspaceSetController } from "../react/use-tiling-workspace-set-controller";
import type { Split } from "@n-uf/placement/tiling";
import { fitLayoutToContent } from "../engine/fit-layout";
import { filterSolvedForAxes } from "../engine/fit-layout/helpers";
import { resolveLayoutGeometry } from "../engine/leaf-geometry";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import type {
  TilingClientPoint,
  TilingCommandHandle,
  TilingExternalDragHover,
  TilingFitToContent,
  TilingGroupNode,
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneShortEvent,
  TilingRenderTileProps,
  TilingRendererProps,
  TilingSplitNode,
  TilingTile,
} from "../react/types";

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const VIEWPORT: { width: number; height: number } = { width: 1000, height: 600 };
const GEOMETRY: Map<string, Box> = new Map<string, Box>();
const observers: Set<() => void> = new Set<() => void>();
const actFlag = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };

const boxOf = (element: Element): Box => {
  const id: string | null = element.closest("[data-hpt-leaf]")?.getAttribute("data-hpt-leaf") ?? null;
  return (id != null ? GEOMETRY.get(id) : undefined) ?? { x: 0, y: 0, ...VIEWPORT };
};

const STUBBED: ReadonlyArray<[string, (element: HTMLElement) => unknown]> = [
  ["offsetParent", (element): unknown => element.parentElement],
  ["offsetLeft", (element): unknown => (element.hasAttribute("data-hpt-leaf") ? boxOf(element).x : 0)],
  ["offsetTop", (element): unknown => (element.hasAttribute("data-hpt-leaf") ? boxOf(element).y : 0)],
  ["offsetWidth", (element): unknown => boxOf(element).width],
  ["offsetHeight", (element): unknown => boxOf(element).height],
  ["clientWidth", (): unknown => VIEWPORT.width],
  ["clientHeight", (): unknown => VIEWPORT.height],
];
const originals: Array<[object, string, PropertyDescriptor | undefined]> = [];

function stub(target: object, name: string, descriptor: PropertyDescriptor): void {
  originals.push([target, name, Object.getOwnPropertyDescriptor(target, name)]);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
}

beforeAll((): void => {
  for (const [name, read] of STUBBED) {
    stub(HTMLElement.prototype, name, {
      get(this: HTMLElement): unknown {
        return read(this);
      },
    });
  }
  stub(Element.prototype, "getBoundingClientRect", {
    value(this: Element): DOMRect {
      const { x, y, width, height } = boxOf(this);
      return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: (): void => undefined } as DOMRect;
    },
  });
  stub(globalThis, "ResizeObserver", {
    writable: true,
    value: class {
      constructor(private readonly tell: () => void) {}
      observe(): void {
        observers.add(this.tell);
      }
      unobserve(): void {}
      disconnect(): void {
        observers.delete(this.tell);
      }
    },
  });
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  if (typeof (globalThis as { PointerEvent?: unknown }).PointerEvent === "undefined") {
    class StubPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
        this.pointerType = init.pointerType ?? "mouse";
      }
    }
    (globalThis as { PointerEvent?: unknown }).PointerEvent = StubPointerEvent;
  }
});

afterAll((): void => {
  for (const [target, name, descriptor] of originals) {
    if (descriptor != null) Object.defineProperty(target, name, descriptor);
    else Reflect.deleteProperty(target, name);
  }
});

beforeEach((): void => {
  jest.useFakeTimers();
  VIEWPORT.width = 1000;
  VIEWPORT.height = 600;
});

afterEach((): void => {
  cleanup();
  GEOMETRY.clear();
  observers.clear();
  jest.restoreAllMocks();
  jest.useRealTimers();
  actFlag.IS_REACT_ACT_ENVIRONMENT = true;
});

// --- Boards ----------------------------------------------------------------

const leaf = (id: string, extra: Partial<TilingLeafNode> = {}): TilingLeafNode => ({ kind: "leaf", id: `l-${id}`, tileId: id, ...extra });
const split = (
  id: string,
  axis: "horizontal" | "vertical",
  first: TilingLayoutNode,
  second: TilingLayoutNode,
  ratio: number = 0.5,
): TilingSplitNode => ({ kind: "split", id, axis, ratio, first, second });
const minHeight = (heightPx: number): Partial<TilingLeafNode> => ({ minBBoxPx: { heightPx } });

/** The ratio of each split, by id. */
function ratios(node: TilingLayoutNode, out: Record<string, number> = {}): Record<string, number> {
  if (node.kind === "split") {
    out[node.id] = node.ratio;
    ratios(node.first, out);
    ratios(node.second, out);
  }
  return out;
}

const tilesIn = (node: TilingLayoutNode): string[] =>
  node.kind === "leaf"
    ? [node.tileId]
    : node.kind === "group"
      ? node.members.map((member): string => member.tileId)
      : [...tilesIn(node.first), ...tilesIn(node.second)];

const titled = (ids: ReadonlyArray<string>): TilingTile[] =>
  ids.map((id: string): TilingTile => ({ id, title: `${id.charAt(0).toUpperCase()}${id.slice(1)}` }));

const CONFIG: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 40 };
/** a over b, half and half; a over b, three to one: the fit of either gives a 200 of the 600. */
const COLUMN: TilingSplitNode = split("col", "vertical", leaf("a"), leaf("b"));
const EDITED: TilingSplitNode = { ...COLUMN, ratio: 0.75 };

interface Asked {
  readonly fit: TilingFitToContent;
  /** The tiles asked for their natural size, in order. */
  readonly natural: string[];
  readonly grows: string[];
}

/** A `fitToContent` with these natural heights that writes down every question. */
function asking(heights: Readonly<Record<string, number>>, growing: ReadonlyArray<string> = [], extra: Partial<TilingFitToContent> = {}): Asked {
  const natural: string[] = [];
  const grows: string[] = [];
  return {
    natural,
    grows,
    fit: {
      natural: (id: string) => {
        natural.push(id);
        return { width: 0, height: heights[id] ?? 0 };
      },
      grows: (id: string, dimension): boolean => {
        grows.push(id);
        return dimension === "height" && growing.includes(id);
      },
      ...extra,
    },
  };
}
const askingColumn = (): Asked => asking({ a: 200, b: 100 }, ["b"]);

const QUIET: TilingInteractionCapabilities = {
  dragRecovery: { enable: false },
  customCursor: false,
  paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
};

const drawTile = (args: TilingRenderTileProps): React.ReactNode => (
  <article data-leaf-id={args.leafId} tabIndex={-1}>
    <header onPointerDown={args.onHandlePointerDown}>{args.tile.title}</header>
  </article>
);

/** Each pane of `layout` at its rest rect, for the drags. */
function layOut(layout: TilingLayoutNode): void {
  GEOMETRY.clear();
  const laid = resolveLayoutGeometry(layout, { x: 0, y: 0, ...VIEWPORT }, CONFIG).leaves;
  const walk = (node: TilingLayoutNode): void => {
    if (node.kind === "split") {
      walk(node.first);
      walk(node.second);
    } else if (node.kind === "leaf") {
      const rect = laid.get(node.id);
      if (rect != null) GEOMETRY.set(node.tileId, { x: rect.x, y: rect.y, width: rect.width, height: rect.height });
    }
  };
  walk(layout);
}

// --- Hosts -----------------------------------------------------------------

interface Single {
  readonly handle: () => TilingCommandHandle;
  /** Every layout the renderer reported, in order. */
  readonly reports: TilingLayoutNode[];
  readonly shorts: TilingPaneShortEvent[];
  readonly held: () => TilingLayoutNode;
  readonly setLayout: (next: TilingLayoutNode) => void;
  readonly setProps: (next: SingleProps) => void;
  readonly container: HTMLElement;
}

type SingleProps = Partial<Omit<TilingRendererProps, "layout" | "onLayoutChange" | "onPaneShort">>;

interface SingleOptions {
  /** How the host answers a report: at once, this many ms later, or never. */
  readonly answer?: "now" | "never" | number;
  readonly onReport?: (next: TilingLayoutNode) => void;
  readonly reactStrictMode?: boolean;
}

/** A controlled single-layout host. */
function mountSingle(start: TilingLayoutNode, props: SingleProps, { answer = "now", onReport, reactStrictMode }: SingleOptions = {}): Single {
  const ref = React.createRef<TilingCommandHandle>();
  const reports: TilingLayoutNode[] = [];
  const shorts: TilingPaneShortEvent[] = [];
  const tiles: TilingTile[] = titled(tilesIn(start));
  let held: TilingLayoutNode = start;
  let write: (next: TilingLayoutNode) => void = (): void => undefined;
  let writeProps: (next: SingleProps) => void = (): void => undefined;
  function Host(): React.ReactElement {
    const [layout, setLayout] = React.useState<TilingLayoutNode>(start);
    const [live, setLive] = React.useState<SingleProps>(props);
    React.useLayoutEffect((): void => {
      held = layout;
      write = setLayout;
      writeProps = setLive;
    }, [layout]);
    layOut(layout);
    return (
      <TilingRenderer
        config={CONFIG}
        interaction={QUIET}
        tiles={tiles}
        renderTile={drawTile}
        {...live}
        ref={ref}
        layout={layout}
        onLayoutChange={(next: TilingLayoutNode): void => {
          reports.push(next);
          onReport?.(next);
          if (answer === "now") setLayout(next);
          else if (answer !== "never") setTimeout((): void => act((): void => setLayout(next)), answer);
        }}
        onPaneShort={(event: TilingPaneShortEvent): void => void shorts.push(event)}
      />
    );
  }
  const { container } = render(<Host />, { reactStrictMode });
  return {
    handle: (): TilingCommandHandle => ref.current!,
    reports,
    shorts,
    held: (): TilingLayoutNode => held,
    setLayout: (next: TilingLayoutNode): void => write(next),
    setProps: (next: SingleProps): void => act((): void => writeProps(next)),
    container,
  };
}

function advance(ms: number): void {
  act((): void => {
    jest.advanceTimersByTime(ms);
  });
}

function resizeTo(width: number, height: number): void {
  VIEWPORT.width = width;
  VIEWPORT.height = height;
  act((): void => observers.forEach((tell): void => tell()));
}

const fitNow = (host: { readonly handle: () => TilingCommandHandle }): void =>
  act((): void => host.handle().dispatch({ kind: "fit-to-content" }));

/** What the engine makes of `layout` with `fit`: the expected answer comes from there, not from a report. */
const fitted = (layout: TilingLayoutNode, fit: TilingFitToContent, config: TilingLayoutConfig = CONFIG): TilingLayoutNode =>
  fitLayoutToContent(layout, VIEWPORT, config, fit).layout;

function pointer(target: EventTarget, type: string, point: TilingClientPoint): void {
  act((): void => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        clientX: point.x,
        clientY: point.y,
      }),
    );
  });
  advance(40);
}

/** Press a pane's header and carry it past the threshold. */
function lift(id: string): void {
  const header: HTMLElement | null = document.querySelector<HTMLElement>(`[data-hpt-leaf="${id}"] header`);
  if (header == null) throw new Error(`no header for ${id}`);
  const box: Box = GEOMETRY.get(id)!;
  const press: TilingClientPoint = { x: box.x + box.width / 2, y: box.y + 10 };
  pointer(header, "pointerdown", press);
  pointer(window, "pointermove", { x: press.x + 30, y: press.y + 40 });
  pointer(window, "pointermove", { x: press.x + 40, y: press.y + 60 });
}

const divider = (container: HTMLElement, splitId: string): HTMLElement =>
  container.querySelector<HTMLElement>(`[role="separator"][aria-label*="split ${splitId}"]`)!;

/** Drag a vertical split's divider from `from` to `to` (client y), running `during` before the release. */
function dragDivider(container: HTMLElement, splitId: string, from: number, to: number, during: () => void = (): void => undefined): void {
  fireEvent.pointerDown(divider(container, splitId), { pointerId: 1, pointerType: "mouse", button: 0, clientX: 500, clientY: from });
  pointer(window, "pointermove", { x: 500, y: to });
  during();
  pointer(window, "pointerup", { x: 500, y: to });
}

// --- The nine properties ----------------------------------------------------

describe("fit-only-on-dispatch", (): void => {
  it("no render, resize, edit or time asks a pane; the command does, once, and reports one layout", (): void => {
    const asked: Asked = askingColumn();
    const host: Single = mountSingle(COLUMN, { fitToContent: asked.fit });
    host.setProps({ fitToContent: asked.fit, className: "again" });
    resizeTo(900, 500);
    resizeTo(1000, 600);
    act((): void => host.handle().dispatch({ kind: "set-split-ratio", splitId: "col", ratio: 0.6 }));
    advance(2_000);
    expect([asked.natural, asked.grows]).toEqual([[], []]);
    expect(host.reports).toHaveLength(1);

    fitNow(host);
    expect(host.reports).toHaveLength(2);
    expect(ratios(host.held()).col).toBeCloseTo(200 / 600, 6);
    expect([...asked.natural].sort()).toEqual(["a", "b"]);
    advance(2_000);
    expect(host.reports).toHaveLength(2);
    expect(asked.natural).toHaveLength(2);
  });

  it("a fit that changes nothing is silent, and repeated asks in one handler are one fit", (): void => {
    const asked: Asked = askingColumn();
    const host: Single = mountSingle(COLUMN, { fitToContent: asked.fit });
    act((): void => {
      host.handle().dispatch({ kind: "fit-to-content" });
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    expect(host.reports).toHaveLength(1);
    expect(asked.natural).toHaveLength(2);
    fitNow(host);
    expect(host.reports).toHaveLength(1);
    expect(host.shorts).toEqual([]);
  });
});

describe("fit-held-first-paint", (): void => {
  /** Mounts without `act`, as a page does, and reads `probe` once the mount's task has run its commits: the first paint. */
  async function firstPaint<T>(element: React.ReactElement, probe: () => T): Promise<T> {
    jest.useRealTimers();
    actFlag.IS_REACT_ACT_ENVIRONMENT = false;
    const container: HTMLDivElement = document.body.appendChild(document.createElement("div"));
    const root: Root = createRoot(container);
    let seen: T | undefined;
    // The host's first layout effect runs inside the commit; a microtask after it runs after the sync renders that
    // commit asked for, and before the next task (the paint, the passive effects of a commit that asked for none).
    function Page(): React.ReactElement {
      React.useLayoutEffect((): void => {
        queueMicrotask((): void => {
          seen = probe();
        });
      }, []);
      return element;
    }
    root.render(<Page />);
    await new Promise((resolve): void => void setTimeout(resolve, 60));
    root.unmount();
    container.remove();
    return seen as T;
  }

  it("draws the container's measured size in the first paint", async (): Promise<void> => {
    // 1000 px has no room for two panes of 600: the layout folds, and a folded layout refuses a move. Before the
    // measure nothing folds, so the answer tells whether the first paint was measured.
    const ref = React.createRef<TilingCommandHandle>();
    const element = (config: TilingLayoutConfig): React.ReactElement => (
      <TilingRenderer
        ref={ref}
        layout={split("row", "horizontal", leaf("a"), leaf("b"))}
        tiles={titled(["a", "b"])}
        config={config}
        interaction={QUIET}
        paneIdentity="slot"
        onLayoutChange={(): void => undefined}
      />
    );
    const canSwap = (): boolean => ref.current!.canRun({ kind: "swap-panes", sourceLeafId: "l-a", targetLeafId: "l-b" });
    expect(await firstPaint(element(CONFIG), canSwap)).toBe(true);
    expect(await firstPaint(element({ ...CONFIG, fold: { minPanePx: 600 } }), canSwap)).toBe(false);
  });

  it("a fit asked for as the page mounts is in the first paint, and its panes are on the page when asked", async (): Promise<void> => {
    const ref = React.createRef<TilingCommandHandle>();
    const reports: TilingLayoutNode[] = [];
    const drawn: number[] = [];
    let held: TilingLayoutNode = COLUMN;
    const onPage: boolean[] = [];
    const { fit } = askingColumn();
    function Board(): React.ReactElement {
      const [layout, setLayout] = React.useState<TilingLayoutNode>(COLUMN);
      React.useLayoutEffect((): void => {
        held = layout;
        drawn.push(ratios(layout).col!);
      }, [layout]);
      React.useLayoutEffect((): void => ref.current!.dispatch({ kind: "fit-to-content" }), []);
      return (
        <TilingRenderer
          ref={ref}
          layout={layout}
          tiles={titled(["a", "b"])}
          config={CONFIG}
          interaction={QUIET}
          onLayoutChange={(next: TilingLayoutNode): void => {
            reports.push(next);
            setLayout(next);
          }}
          fitToContent={{
            ...fit,
            natural: (id: string) => {
              onPage.push(document.querySelector(`[data-hpt-leaf="${id}"] article`) != null);
              return fit.natural(id);
            },
          }}
        />
      );
    }
    const atPaint = await firstPaint(<Board />, (): { reports: number; ratio: number } => ({
      reports: reports.length,
      ratio: ratios(held).col!,
    }));
    expect(atPaint.reports).toBe(1);
    expect(atPaint.ratio).toBeCloseTo(200 / 600, 6);
    expect(drawn).toHaveLength(2);
    expect(onPage).toEqual([true, true]);
  });

  it("an assumedSize never lets a fit run: it waits for a real size with room in both directions, then runs once at it", (): void => {
    const asked: Asked = askingColumn();
    VIEWPORT.width = 0;
    VIEWPORT.height = 0;
    const host: Single = mountSingle(COLUMN, { fitToContent: asked.fit, assumedSize: { width: 1000, height: 600 } });
    fitNow(host);
    advance(5_000);
    resizeTo(1000, 0);
    expect(asked.natural).toEqual([]);
    expect(host.reports).toEqual([]);
    resizeTo(1000, 800);
    expect(host.reports).toHaveLength(1);
    expect(ratios(host.held()).col).toBeCloseTo(200 / 800, 6);
    resizeTo(1000, 600);
    expect(host.reports).toHaveLength(1);
  });

  it("a real size equal to the assumed one opens the gate too, under StrictMode's second run of the effects as well", (): void => {
    for (const reactStrictMode of [false, true]) {
      const asked: Asked = askingColumn();
      const host: Single = mountSingle(COLUMN, { fitToContent: asked.fit, assumedSize: { width: 1000, height: 600 } }, { reactStrictMode });
      fitNow(host);
      expect(host.reports).toHaveLength(1);
      expect(asked.natural).toHaveLength(2);
      cleanup();
    }
  });
});

// --- Workspace sets ---------------------------------------------------------

const other = (ratio: number): TilingSplitNode => split("other", "vertical", leaf("c"), leaf("d"), ratio);
const SEED: TilingWorkspaceSet = {
  activeId: "w1",
  workspaces: [
    { id: "w1", name: "One", layout: COLUMN },
    { id: "w2", name: "Two", layout: other(0.5) },
  ],
};
const EDITED_SET: TilingWorkspaceSet = {
  activeId: "w1",
  workspaces: [
    { id: "w1", name: "One, edited", layout: EDITED },
    { id: "w2", name: "Two", layout: other(0.7) },
  ],
};
const askingSet = (): Asked => asking({ a: 200, b: 100, c: 150, d: 100 }, ["b", "d"]);
const layoutIn = (set: TilingWorkspaceSet, id: string): TilingLayoutNode => set.workspaces.find((workspace) => workspace.id === id)!.layout!;

interface SetHost {
  readonly handle: () => TilingCommandHandle;
  readonly reports: TilingWorkspaceSet[];
  readonly log: string[];
  readonly held: () => TilingWorkspaceSet;
  readonly setSet: (next: TilingWorkspaceSet) => void;
}

/** The tab of w2, above the renderer: parking on it carries a held pane there. */
const TAB: TilingClientPoint = { x: 400, y: -12 };
const DWELL_MS: number = 200;

function mountSet(
  start: TilingWorkspaceSet,
  fit: TilingFitToContent | undefined,
  options: {
    readonly lateMs?: number;
    /** The host takes a switch and refuses every new layout. */
    readonly keepsLayouts?: boolean;
    readonly onSwitch?: (handle: TilingCommandHandle) => void;
  } = {},
): SetHost {
  const ref = React.createRef<TilingCommandHandle>();
  const reports: TilingWorkspaceSet[] = [];
  const log: string[] = [];
  let held: TilingWorkspaceSet = start;
  let write: (next: TilingWorkspaceSet) => void = (): void => undefined;
  const hover = (point: TilingClientPoint): TilingExternalDragHover | null =>
    point.y < 0 ? { kind: "workspace-tab", targetId: "tab:w2", workspaceId: "w2", point } : null;
  function Host(): React.ReactElement {
    const [set, setSet] = React.useState<TilingWorkspaceSet>(start);
    React.useLayoutEffect((): void => {
      held = set;
      write = setSet;
    }, [set]);
    const layout: TilingLayoutNode | null = set.workspaces.find((workspace) => workspace.id === set.activeId)?.layout ?? null;
    if (layout != null) layOut(layout);
    return (
      <TilingRenderer
        ref={ref}
        workspaces={set}
        workspaceDefaults={SEED}
        onWorkspacesChange={(next: TilingWorkspaceSet): void => {
          reports.push(next);
          log.push("set");
          if (options.lateMs != null) setTimeout((): void => act((): void => setSet(next)), options.lateMs);
          else if (options.keepsLayouts === true) setSet((now) => (now.activeId === next.activeId ? now : { ...now, activeId: next.activeId }));
          else setSet(next);
        }}
        onWorkspaceSwitch={({ to }): void => {
          log.push(`switch ${to}`);
          options.onSwitch?.(ref.current!);
        }}
        onFocusedLeafChange={(leafId: string): void => void log.push(`focus ${leafId}`)}
        tiles={titled(["a", "b", "c", "d"])}
        config={CONFIG}
        interaction={{ ...QUIET, workspaces: { springLoad: { dwellMs: DWELL_MS }, switch: { transition: "none" } } }}
        resolveExternalDragHover={hover}
        renderTile={drawTile}
        fitToContent={fit}
      />
    );
  }
  render(<Host />);
  log.length = 0;
  return {
    handle: (): TilingCommandHandle => ref.current!,
    reports,
    log,
    held: (): TilingWorkspaceSet => held,
    setSet: (next: TilingWorkspaceSet): void => write(next),
  };
}

describe("reset-and-fit-one-change", (): void => {
  it("reset-layout alone reports the default layout, once, with or without a fitToContent", (): void => {
    for (const fitToContent of [undefined, askingColumn().fit]) {
      const host: Single = mountSingle(EDITED, { fitToContent, defaultLayout: COLUMN });
      expect(host.handle().canRun({ kind: "reset-layout" })).toBe(true);
      act((): void => host.handle().dispatch({ kind: "reset-layout" }));
      expect(host.reports).toEqual([COLUMN]);
      expect(host.handle().canRun({ kind: "reset-layout" })).toBe(false);
      act((): void => host.handle().dispatch({ kind: "reset-layout" }));
      expect(host.reports).toHaveLength(1);
      cleanup();
    }
  });

  it("reset-layout and fit-to-content in one handler are one report: the default layout, fitted", (): void => {
    // The default's row is no height split, so the fit leaves its ratio: it tells the default from the edited layout.
    const row = (ratio: number, col: number): TilingLayoutNode =>
      split("row", "horizontal", split("col", "vertical", leaf("a"), leaf("b"), col), leaf("c"), ratio);
    const asked: Asked = asking({ a: 200, b: 100 }, ["b"], { axes: "vertical" });
    const host: Single = mountSingle(row(0.8, 0.75), { fitToContent: asked.fit, defaultLayout: row(0.4, 0.5) });
    act((): void => {
      host.handle().dispatch({ kind: "reset-layout" });
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    expect(host.reports).toEqual([fitted(row(0.4, 0.5), asked.fit)]);
    expect(ratios(host.held()).row).toBe(0.4);
    expect(ratios(host.held()).col).toBeCloseTo(200 / 600, 6);
  });

  it("a host that puts its own layout back in the handler gets that layout fitted, not the one before it", (): void => {
    const row = (ratio: number): TilingLayoutNode => split("row", "horizontal", COLUMN, leaf("c"), ratio);
    const asked: Asked = asking({ a: 200, b: 100 }, ["b"], { axes: "vertical" });
    const host: Single = mountSingle(row(0.8), { fitToContent: asked.fit });
    act((): void => {
      host.setLayout(row(0.4));
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    expect(host.reports).toEqual([fitted(row(0.4), asked.fit)]);
    expect(ratios(host.held()).row).toBe(0.4);
  });

  it.each(["reset-workspace", "reset-workspaces"] as const)("%s and fit-to-content are one set, the seed's names with it", (kind): void => {
    const asked: Asked = askingSet();
    const host: SetHost = mountSet(EDITED_SET, asked.fit);
    act((): void => {
      host.handle().dispatch({ kind });
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    expect(host.reports).toHaveLength(1);
    const [set] = host.reports;
    expect(set!.workspaces[0]!.name).toBe("One");
    expect(layoutIn(set!, "w1")).toEqual(fitted(COLUMN, asked.fit));
    expect(ratios(layoutIn(set!, "w2")).other).toBe(kind === "reset-workspaces" ? 0.5 : 0.7);
    expect(asked.natural).not.toContain("c");
  });

  it("a reset of another workspace and a fit of this one are one set too", (): void => {
    const asked: Asked = askingSet();
    const host: SetHost = mountSet(EDITED_SET, asked.fit);
    act((): void => {
      host.handle().dispatch({ kind: "reset-workspace", workspaceId: "w2" });
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    expect(host.reports).toHaveLength(1);
    expect(ratios(layoutIn(host.held(), "w2")).other).toBe(0.5);
    expect(ratios(layoutIn(host.held(), "w1")).col).toBeCloseTo(200 / 600, 6);
  });

  it("a reset before any other command is reported before it, and the command reads it", (): void => {
    const host: Single = mountSingle(EDITED, { fitToContent: askingColumn().fit, defaultLayout: COLUMN });
    act((): void => {
      host.handle().dispatch({ kind: "reset-layout" });
      expect(host.handle().canRun({ kind: "reset-layout" })).toBe(false);
      host.handle().dispatch({ kind: "swap-panes", sourceLeafId: "l-a", targetLeafId: "l-b" });
    });
    expect(host.reports).toHaveLength(2);
    expect(host.reports[0]).toEqual(COLUMN);
    expect(tilesIn(host.held())).toEqual(["b", "a"]);
    expect(ratios(host.held()).col).toBe(0.5);

    const set: SetHost = mountSet(EDITED_SET, askingSet().fit);
    act((): void => {
      set.handle().dispatch({ kind: "reset-workspace" });
      set.handle().dispatch({ kind: "switch-workspace", workspaceId: "w2" });
    });
    expect(set.log.slice(0, 3)).toEqual(["set", "set", "switch w2"]);
    expect(layoutIn(set.held(), "w1")).toEqual(COLUMN);
    expect(set.held().activeId).toBe("w2");
  });

  it("while a divider is held both wait, and land as one report after it; a reset alone does not wait", (): void => {
    const asked: Asked = askingColumn();
    const host: Single = mountSingle(EDITED, { fitToContent: asked.fit, defaultLayout: COLUMN });
    let frames: number = 0;
    dragDivider(host.container, "col", 450, 300, (): void => {
      act((): void => {
        host.handle().dispatch({ kind: "reset-layout" });
        host.handle().dispatch({ kind: "fit-to-content" });
      });
      frames = host.reports.length;
      expect(asked.natural).toEqual([]);
    });
    expect(host.reports).toHaveLength(frames + 1);
    expect(host.held()).toEqual(fitted(COLUMN, asked.fit));

    act((): void => host.setLayout(EDITED));
    dragDivider(host.container, "col", 450, 320, (): void => {
      act((): void => host.handle().dispatch({ kind: "reset-layout" }));
      expect(host.held()).toEqual(COLUMN);
    });
  });

  interface Controlled {
    readonly ctl: () => TilingWorkspaceSetController;
    readonly handle: () => TilingCommandHandle;
    readonly commits: Array<{ readonly next: TilingWorkspaceSet; readonly reason: TilingWorkspaceSetCommitReason }>;
    readonly unmount: () => void;
  }
  function mountControlled(
    fit: TilingFitToContent,
    { start = EDITED_SET, lateMs }: { readonly start?: TilingWorkspaceSet; readonly lateMs?: number } = {},
  ): Controlled {
    const ref = React.createRef<TilingCommandHandle>();
    const commits: Controlled["commits"] = [];
    let latest: TilingWorkspaceSetController | null = null;
    function Host(): React.ReactElement {
      const [value, setValue] = React.useState<TilingWorkspaceSet>(start);
      const ctl: TilingWorkspaceSetController = useTilingWorkspaceSetController({
        value,
        defaults: SEED,
        nextWorkspaceName: (): string => "New",
        onCommit: (next, reason): void => {
          commits.push({ next, reason });
          if (lateMs != null) setTimeout((): void => act((): void => setValue(next)), lateMs);
          else setValue(next);
        },
      });
      React.useLayoutEffect((): void => {
        latest = ctl;
      });
      return (
        <TilingRenderer
          ref={ref}
          workspaces={ctl.set}
          onWorkspacesChange={ctl.onWorkspacesChange}
          tiles={titled(["a", "b", "c", "d"])}
          config={CONFIG}
          interaction={QUIET}
          fitToContent={fit}
        />
      );
    }
    const { unmount } = render(<Host />);
    return { ctl: (): TilingWorkspaceSetController => latest!, handle: (): TilingCommandHandle => ref.current!, commits, unmount };
  }

  it.each(["workspace", "all"] as const)("the set controller's reset(%s) and fit-to-content are one commit", (scope): void => {
    const asked: Asked = askingSet();
    const host: Controlled = mountControlled(asked.fit);
    act((): void => {
      expect(host.ctl().reset(scope)).toBe(true);
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    advance(1_000);
    expect(host.commits.map((commit) => commit.reason)).toEqual(["lifecycle"]);
    const { next } = host.commits[0]!;
    expect(layoutIn(next, "w1")).toEqual(fitted(COLUMN, asked.fit));
    expect(next.workspaces[0]!.name).toBe("One");
    expect(ratios(layoutIn(next, "w2")).other).toBe(scope === "all" ? 0.5 : 0.7);
    expect(host.ctl().set).toEqual(next);
    expect(host.ctl().pending).toBe(false);
  });

  it("the set controller's reset alone is one commit, also with another change after it or the board leaving the page", (): void => {
    const alone: Controlled = mountControlled(askingSet().fit);
    act((): void => void alone.ctl().reset("all"));
    expect(alone.commits).toEqual([{ next: { ...SEED, activeId: "w1" }, reason: "lifecycle" }]);
    cleanup();

    const renamed: Controlled = mountControlled(askingSet().fit);
    act((): void => {
      renamed.ctl().reset("workspace");
      renamed.ctl().rename("w1", "Mine");
    });
    expect(renamed.commits.map(({ next }) => next.workspaces[0]!.name)).toEqual(["One", "Mine"]);
    expect(layoutIn(renamed.commits[1]!.next, "w1")).toEqual(COLUMN);
    cleanup();

    const leaving: Controlled = mountControlled(askingSet().fit);
    act((): void => {
      leaving.ctl().reset("workspace");
      leaving.unmount();
    });
    expect(leaving.commits).toHaveLength(1);
    expect(layoutIn(leaving.commits[0]!.next, "w1")).toEqual(COLUMN);
  });

  /** b over a: an edit a fit does not undo. */
  const SWAPPED: TilingSplitNode = split("col", "vertical", leaf("b"), leaf("a"), 0.75);
  const editTree = (host: Controlled): void => {
    const { set } = host.ctl();
    host.ctl().onWorkspacesChange({
      ...set,
      workspaces: set.workspaces.map((workspace) => (workspace.id === "w1" ? { ...workspace, layout: SWAPPED } : workspace)),
    });
  };

  it.each(["drawn", "in the same handler"] as const)(
    "a tree edit still waiting to be saved (%s) is gone with the set controller's reset, and the reset tree is fitted",
    (when): void => {
      const warned = jest.spyOn(console, "warn").mockImplementation((): void => undefined);
      for (const start of [EDITED_SET, SEED]) {
        const asked: Asked = askingSet();
        const host: Controlled = mountControlled(asked.fit, { start });
        if (when === "drawn") {
          act((): void => editTree(host));
          expect(layoutIn(host.ctl().set, "w1")).toBe(SWAPPED);
          expect(host.ctl().pending).toBe(true);
          expect(host.commits).toEqual([]);
        }
        act((): void => {
          if (when !== "drawn") editTree(host);
          expect(host.ctl().reset("workspace")).toBe(true);
          host.handle().dispatch({ kind: "fit-to-content" });
        });
        advance(2_000);
        expect(host.commits.map((commit) => commit.reason)).toEqual(["lifecycle"]);
        expect(layoutIn(host.commits[0]!.next, "w1")).toEqual(fitted(COLUMN, asked.fit));
        expect(tilesIn(layoutIn(host.ctl().set, "w1"))).toEqual(["a", "b"]);
        expect(host.ctl().set).toEqual(host.commits[0]!.next);
        cleanup();
      }
      expect(warned).not.toHaveBeenCalled();
    },
  );

  it.each(["drawn", "in the same handler"] as const)(
    "a tree edit still waiting to be saved (%s) is gone with the set controller's reset alone: the seed shows at once",
    (when): void => {
      const host: Controlled = mountControlled(askingSet().fit, { start: SEED, lateMs: 300 });
      if (when === "drawn") {
        act((): void => editTree(host));
        expect(host.ctl().atDefaults).toBe(false);
      }
      act((): void => {
        if (when !== "drawn") editTree(host);
        host.ctl().reset("workspace");
      });
      expect(layoutIn(host.ctl().set, "w1")).toBe(COLUMN);
      expect(host.commits.map(({ next, reason }) => [layoutIn(next, "w1"), reason])).toEqual([[COLUMN, "lifecycle"]]);
      advance(2_000);
      expect(layoutIn(host.ctl().set, "w1")).toBe(COLUMN);
      expect(host.ctl().atDefaults).toBe(true);
      expect(host.ctl().pending).toBe(false);
      expect(host.commits).toHaveLength(1);
    },
  );
});

describe("fit-canrun-no-measure", (): void => {
  it("canRun is true wherever there is a fitToContent, before the measure and where nothing would change, and asks no pane", (): void => {
    const asked: Asked = askingColumn();
    VIEWPORT.width = 0;
    VIEWPORT.height = 0;
    const host: Single = mountSingle(COLUMN, { fitToContent: asked.fit });
    expect(host.handle().canRun({ kind: "fit-to-content" })).toBe(true);
    resizeTo(1000, 600);
    expect(host.handle().canRun({ kind: "fit-to-content" })).toBe(true);
    expect([asked.natural, asked.grows]).toEqual([[], []]);
    fitNow(host);
    const count: number = asked.natural.length;
    expect(host.handle().canRun({ kind: "fit-to-content" })).toBe(true);
    expect(asked.natural).toHaveLength(count);
    const set: SetHost = mountSet(EDITED_SET, asked.fit);
    expect(set.handle().canRun({ kind: "fit-to-content" })).toBe(true);
    expect(asked.natural).toHaveLength(count);
  });
});

/** A dashboard column at 1400×480, its floors as tall as each pane's body: two panes over a row of two columns, one under. */
function board480(): TilingLayoutNode {
  const left: TilingLayoutNode = split("s-left", "vertical", leaf("list-a", minHeight(84)), leaf("list-b", minHeight(84)));
  const right: TilingLayoutNode = split("s-right", "vertical", leaf("chart", minHeight(150)), leaf("next", minHeight(70)));
  const lower: TilingLayoutNode = split("s-b", "vertical", split("s-mid", "horizontal", left, right, 0.5495), leaf("tail", minHeight(70)));
  return split("s-root", "vertical", leaf("top", minHeight(40)), split("s-a", "vertical", leaf("summary", minHeight(150)), lower));
}
const CONFIG_480: TilingLayoutConfig = { gapPx: 8, handleSizePx: 0, minPaneSizePx: 60, resizeFloor: "body" };
const HEIGHTS_480: Readonly<Record<string, number>> = { top: 46, summary: 155, "list-a": 142, "list-b": 94, next: 70, tail: 70, chart: 0 };

describe("fit-short-480", (): void => {
  it("commits the board's ratios, once, and says once which pane has not enough height", (): void => {
    VIEWPORT.width = 1400;
    VIEWPORT.height = 480;
    const warned = jest.spyOn(console, "warn").mockImplementation((): void => undefined);
    const { fit } = asking(HEIGHTS_480, ["chart", "list-b"]);
    const host: Single = mountSingle(board480(), { fitToContent: fit, config: CONFIG_480 });
    fitNow(host);
    // The settles that reconcile a layout leave a fitted one as it is.
    advance(1_000);
    expect(host.reports).toHaveLength(1);
    const got: Record<string, number> = ratios(host.held());
    for (const [id, ratio] of Object.entries({
      "s-root": 0.086376,
      "s-a": 0.332096,
      "s-b": 0.757691,
      "s-left": 0.561137,
      "s-right": 0.674985,
    })) {
      expect(got[id]).toBeCloseTo(ratio, 5);
    }
    expect(got["s-mid"]).toBe(0.5495);

    expect(host.shorts).toHaveLength(1);
    const [event] = host.shorts;
    expect(event).toMatchObject({
      cause: "fit-to-content",
      applied: true,
      leafId: "l-top",
      short: { code: "fit", pane: "top", dimension: "height", needs: 40 },
    });
    expect(event!.short.gets).toBeCloseTo(37.46, 2);
    const status: HTMLElement = host.container.querySelector<HTMLElement>('[role="status"]')!;
    expect(status.textContent).toBe("Not enough height for Top.");
    expect(status.getAttribute("data-hpt-pane-short")).toBe("top");
    expect(warned).not.toHaveBeenCalled();
  });
});

describe("fit-short-once", (): void => {
  it("reports the first short pane in reading order, once per fit that changed something, and nothing for a fit that did not", (): void => {
    const cramped: TilingLayoutNode = split("col", "vertical", leaf("a", minHeight(400)), leaf("b", minHeight(400)), 0.8);
    const host: Single = mountSingle(cramped, { fitToContent: asking({ a: 400, b: 400 }).fit });
    fitNow(host);
    expect(host.reports).toHaveLength(1);
    expect(host.shorts).toHaveLength(1);
    expect(host.shorts[0]).toMatchObject({ leafId: "l-a", applied: true, short: { pane: "a", dimension: "height", needs: 400 } });
    fitNow(host);
    expect(host.reports).toHaveLength(1);
    expect(host.shorts).toHaveLength(1);
  });

  it("the report follows the layout's, names the dimension, and says `this pane` where there is no title", (): void => {
    const order: string[] = [];
    const host: Single = mountSingle(
      split("row", "horizontal", leaf("a", { minBBoxPx: { widthPx: 700 } }), leaf("b", { minBBoxPx: { widthPx: 700 } }), 0.8),
      {
        tiles: [{ id: "a", title: " " }, { id: "b", title: "B" }],
        fitToContent: { natural: () => ({ width: 700, height: 0 }) },
        paneShortLabel: undefined,
      },
      { onReport: (): void => void order.push(`layout, ${host.shorts.length} short`) },
    );
    fitNow(host);
    expect(order).toEqual(["layout, 0 short"]);
    expect(host.shorts[0]).toMatchObject({ leafId: "l-a", short: { pane: "a", dimension: "width" } });
    expect(host.container.querySelector('[role="status"]')!.textContent).toBe("Not enough width for this pane.");
  });
});

describe("fit-then-divider", (): void => {
  it("a divider drag moves a fitted boundary, a window resize keeps it, and a later fit sets it again", (): void => {
    const asked: Asked = askingColumn();
    const host: Single = mountSingle(COLUMN, { fitToContent: asked.fit });
    fitNow(host);
    const count: number = asked.natural.length;
    dragDivider(host.container, "col", 200, 420);
    advance(1_000);
    expect(ratios(host.held()).col).toBeCloseTo(420 / 600, 3);
    const dragged: TilingLayoutNode = host.held();
    const reports: number = host.reports.length;
    resizeTo(1000, 900);
    advance(1_000);
    expect(host.held()).toBe(dragged);
    expect(host.reports).toHaveLength(reports);
    expect(asked.natural).toHaveLength(count);
    fitNow(host);
    expect(ratios(host.held()).col).toBeCloseTo(200 / 900, 6);
  });
});

describe("fit-noop-without-prop", (): void => {
  it("without the props both commands are refused and change nothing", (): void => {
    const host: Single = mountSingle(EDITED, {});
    const set: SetHost = mountSet(EDITED_SET, undefined);
    for (const mounted of [host, set]) {
      for (const kind of ["fit-to-content", "reset-layout"] as const) {
        expect(mounted.handle().canRun({ kind })).toBe(false);
        act((): void => mounted.handle().dispatch({ kind }));
      }
    }
    advance(2_000);
    expect([host.reports, set.reports]).toEqual([[], []]);
  });

  it("a fit held when the prop goes is dropped, and a reset held with it is reported", (): void => {
    const asked: Asked = askingColumn();
    VIEWPORT.width = 0;
    VIEWPORT.height = 0;
    const host: Single = mountSingle(EDITED, { fitToContent: asked.fit, defaultLayout: COLUMN });
    act((): void => {
      host.handle().dispatch({ kind: "reset-layout" });
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    expect(host.reports).toEqual([]);
    host.setProps({ defaultLayout: COLUMN });
    expect(host.reports).toEqual([COLUMN]);
    host.setProps({ fitToContent: asked.fit, defaultLayout: COLUMN });
    resizeTo(1000, 600);
    expect(host.reports).toHaveLength(1);
    expect(asked.natural).toEqual([]);
  });

  it("reset-layout refuses a malformed default, and the notice tells of a new default by value", (): void => {
    const broken: TilingLayoutNode = { ...COLUMN, ratio: Number.NaN };
    const host: Single = mountSingle(EDITED, { defaultLayout: broken });
    expect(host.handle().canRun({ kind: "reset-layout" })).toBe(false);
    act((): void => host.handle().dispatch({ kind: "reset-layout" }));
    expect(host.reports).toEqual([]);
    host.setProps({ defaultLayout: COLUMN });
    const version: number = host.handle().version();
    host.setProps({ defaultLayout: { ...COLUMN } });
    expect(host.handle().version()).toBe(version);
    host.setProps({ defaultLayout: { ...COLUMN, ratio: 0.3 } });
    expect(host.handle().version()).toBeGreaterThan(version);
  });
});

describe("fit-drag-isolated", (): void => {
  it("a held pane: no pane is asked, and the fit runs once after the drop, on the dropped layout", (): void => {
    const asked: Asked = askingColumn();
    const host: Single = mountSingle(COLUMN, { fitToContent: asked.fit });
    lift("a");
    fitNow(host);
    pointer(window, "pointermove", { x: 500, y: 450 });
    fitNow(host);
    pointer(window, "pointermove", { x: 500, y: 460 });
    expect(asked.natural).toEqual([]);
    expect(host.reports).toEqual([]);
    pointer(window, "pointerup", { x: 500, y: 460 });
    advance(1_000);
    expect(host.reports).toHaveLength(2);
    const [dropped, fit] = host.reports;
    expect(dropped).not.toEqual(COLUMN);
    expect(fit).toEqual(fitted(dropped!, asked.fit));
    expect(asked.natural.length).toBeGreaterThan(0);
  });

  it("a host that commits the drop later: the fit waits for that commit, and fits the dropped layout", (): void => {
    const asked: Asked = askingColumn();
    const host: Single = mountSingle(COLUMN, { fitToContent: asked.fit }, { answer: 400 });
    lift("a");
    fitNow(host);
    pointer(window, "pointermove", { x: 500, y: 450 });
    pointer(window, "pointermove", { x: 500, y: 460 });
    pointer(window, "pointerup", { x: 500, y: 460 });
    advance(200);
    expect(host.reports).toHaveLength(1);
    expect(asked.natural).toEqual([]);
    advance(600);
    expect(host.reports).toHaveLength(2);
    expect(host.reports[1]).toEqual(fitted(host.reports[0]!, asked.fit));
  });

  it("a host that refuses a report still gets a fit asked for with it, of the layout it kept", (): void => {
    const asked: Asked = askingColumn();
    const host: Single = mountSingle(EDITED, { fitToContent: asked.fit }, { answer: "never" });
    act((): void => {
      host.handle().dispatch({ kind: "swap-panes", sourceLeafId: "l-a", targetLeafId: "l-b" });
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    advance(500);
    expect(host.reports).toHaveLength(1);
    advance(600);
    expect(host.reports).toHaveLength(2);
    expect(host.reports[1]).toEqual(fitted(EDITED, asked.fit));
    advance(5_000);
    expect(host.reports).toHaveLength(2);
  });

  it("a held divider: no pane is asked, and the fit runs once after the release", (): void => {
    const asked: Asked = askingColumn();
    const host: Single = mountSingle(COLUMN, { fitToContent: asked.fit });
    dragDivider(host.container, "col", 300, 450, (): void => {
      fitNow(host);
      pointer(window, "pointermove", { x: 500, y: 480 });
      expect(asked.natural).toEqual([]);
      expect(ratios(host.held()).col).toBeCloseTo(480 / 600, 3);
    });
    advance(1_000);
    expect(asked.natural).toHaveLength(2);
    expect(ratios(host.held()).col).toBeCloseTo(200 / 600, 6);
  });

  it("a spring-loaded carry is one drag: a fit asked for as it switches waits out the rearm and the rest of the drag", (): void => {
    const asked: Asked = askingSet();
    const host: SetHost = mountSet(SEED, asked.fit, { onSwitch: (handle): void => handle.dispatch({ kind: "fit-to-content" }) });
    lift("a");
    pointer(window, "pointermove", TAB);
    advance(DWELL_MS + 100);
    expect(host.held().activeId).toBe("w2");
    pointer(window, "pointermove", { x: 500, y: 300 });
    expect(asked.natural).toEqual([]);
    pointer(window, "pointerup", { x: 500, y: 300 });
    advance(1_000);
    expect(asked.natural).toContain("c");
    expect(asked.natural.filter((id) => id === "c")).toHaveLength(1);
    expect(layoutIn(host.held(), "w2")).toEqual(fitted(layoutIn(host.held(), "w2"), askingSet().fit));
  });

  it("between a carry and its rearm (the host commits the switch later) no pane is asked, and the fit goes with its workspace", (): void => {
    const asked: Asked = askingSet();
    const host: SetHost = mountSet(SEED, asked.fit, { lateMs: 300 });
    lift("a");
    pointer(window, "pointermove", TAB);
    advance(DWELL_MS + 20);
    expect(host.log).toContain("switch w2");
    expect(host.held().activeId).toBe("w1");
    act((): void => host.handle().dispatch({ kind: "fit-to-content" }));
    expect(asked.natural).toEqual([]);
    advance(400);
    expect(host.held().activeId).toBe("w2");
    pointer(window, "pointerup", { x: 500, y: 300 });
    advance(2_000);
    expect(asked.natural).toEqual([]);
  });
});

// --- The wait for the host's answer -------------------------------------------

interface FitTimers {
  /** The delay of each timer armed for a host's answer, in order. */
  readonly armed: number[];
  /** The delays of those that fired. */
  readonly fired: number[];
  /** How many are armed now. */
  readonly live: () => number;
}

/** Watches the timers a waiting fit arms: of the renderer's timers in these tests only they run for 500 to 1000 ms. */
function watchFitTimers(): FitTimers {
  const armed: number[] = [];
  const fired: number[] = [];
  const live: Set<unknown> = new Set<unknown>();
  const { setTimeout: set, clearTimeout: clear } = globalThis;
  jest.spyOn(globalThis, "setTimeout").mockImplementation(((callback: () => void, ms: number = 0): unknown => {
    if (ms < 500 || ms > 1_000) return set(callback, ms);
    const handle: unknown = set((): void => {
      live.delete(handle);
      fired.push(ms);
      callback();
    }, ms);
    live.add(handle);
    armed.push(ms);
    return handle;
  }) as unknown as typeof setTimeout);
  jest.spyOn(globalThis, "clearTimeout").mockImplementation(((handle: Parameters<typeof clearTimeout>[0]): void => {
    live.delete(handle);
    clear(handle);
  }) as typeof clearTimeout);
  return { armed, fired, live: (): number => live.size };
}

describe("a fit waiting for the host's answer", (): void => {
  const swapAndFit = (host: { readonly handle: () => TilingCommandHandle }, sourceLeafId: string, targetLeafId: string): void =>
    act((): void => {
      host.handle().dispatch({ kind: "swap-panes", sourceLeafId, targetLeafId });
      host.handle().dispatch({ kind: "fit-to-content" });
    });

  it("a switch ends the wait: its timer never fires on the workspace arrived at, where a new wait has its whole second", (): void => {
    const asked: Asked = askingSet();
    const host: SetHost = mountSet(EDITED_SET, asked.fit, { keepsLayouts: true });
    const timers: FitTimers = watchFitTimers();
    swapAndFit(host, "l-a", "l-b");
    expect(timers.armed).toEqual([1_000]);
    advance(400);
    act((): void => host.handle().dispatch({ kind: "switch-workspace", workspaceId: "w2" }));
    expect(host.held().activeId).toBe("w2");
    expect(timers.live()).toBe(0);

    swapAndFit(host, "l-c", "l-d");
    expect(timers.armed).toEqual([1_000, 1_000]);
    const reports: number = host.reports.length;
    advance(900);
    expect(timers.fired).toEqual([]);
    expect(asked.natural).toEqual([]);
    advance(200);
    expect(timers.fired).toEqual([1_000]);
    expect(host.reports).toHaveLength(reports + 1);
    expect(layoutIn(host.reports.at(-1)!, "w2")).toEqual(fitted(layoutIn(EDITED_SET, "w2"), askingSet().fit));
    expect([...asked.natural].sort()).toEqual(["c", "d"]);
  });

  it("the timer goes as soon as nothing waits for it: the host answers early, or the prop goes", (): void => {
    const asked: Asked = askingColumn();
    const late: Single = mountSingle(EDITED, { fitToContent: asked.fit }, { answer: 300 });
    const timers: FitTimers = watchFitTimers();
    swapAndFit(late, "l-a", "l-b");
    expect(timers.live()).toBe(1);
    advance(300);
    expect(late.reports).toHaveLength(2);
    expect(timers.live()).toBe(0);
    cleanup();

    const dropped: Single = mountSingle(EDITED, { fitToContent: asked.fit }, { answer: "never" });
    swapAndFit(dropped, "l-a", "l-b");
    expect(timers.live()).toBe(1);
    dropped.setProps({});
    expect(timers.live()).toBe(0);
    advance(2_000);
    expect(timers.fired).toEqual([]);
    expect(dropped.reports).toHaveLength(1);
  });

  it("a wait that starts in the handler of the report has its whole second", (): void => {
    const host: Single = mountSingle(EDITED, { fitToContent: askingColumn().fit, defaultLayout: COLUMN }, { answer: "never" });
    advance(5_000);
    const timers: FitTimers = watchFitTimers();
    act((): void => {
      host.handle().dispatch({ kind: "swap-panes", sourceLeafId: "l-a", targetLeafId: "l-b" });
      host.handle().dispatch({ kind: "reset-layout" });
      host.handle().dispatch({ kind: "fit-to-content" });
      // Any other command asks the slot to run at once, before a commit has noted the report.
      host.handle().dispatch({ kind: "set-split-ratio", splitId: "col", ratio: 0.6 });
      expect(timers.armed).toEqual([1_000]);
    });
    expect(timers.armed).toEqual([1_000]);
  });

  it("a switch leaves no report of the workspace left to wait for, also where both hold the same layout", (): void => {
    const asked: Asked = askingColumn();
    const twins: TilingWorkspaceSet = {
      activeId: "w1",
      workspaces: [
        { id: "w1", name: "One", layout: EDITED },
        { id: "w2", name: "Two", layout: EDITED },
      ],
    };
    const host: SetHost = mountSet(twins, asked.fit, { keepsLayouts: true });
    swapAndFit(host, "l-a", "l-b");
    act((): void => host.setSet({ ...twins, activeId: "w2" }));
    expect(asked.natural).toEqual([]);
    fitNow(host);
    expect(layoutIn(host.reports.at(-1)!, "w2")).toEqual(fitted(EDITED, askingColumn().fit));
    expect(layoutIn(host.reports.at(-1)!, "w1")).toBe(EDITED);
  });
});

// --- What a fit reads, and where it lands ------------------------------------

describe("a fit belongs to the workspace it was asked for", (): void => {
  it("a switch drops a fit and a reset still held; one asked after the switch runs on the workspace arrived at", (): void => {
    const asked: Asked = askingSet();
    VIEWPORT.width = 0;
    VIEWPORT.height = 0;
    const host: SetHost = mountSet(EDITED_SET, asked.fit);
    act((): void => {
      host.handle().dispatch({ kind: "reset-workspace" });
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    act((): void => host.handle().dispatch({ kind: "switch-workspace", workspaceId: "w2" }));
    expect(host.reports).toHaveLength(1);
    resizeTo(1000, 600);
    act((): void => host.handle().dispatch({ kind: "switch-workspace", workspaceId: "w1" }));
    expect(asked.natural).toEqual([]);
    expect(layoutIn(host.held(), "w1")).toEqual(EDITED);

    act((): void => {
      host.handle().dispatch({ kind: "switch-workspace", workspaceId: "w2" });
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    expect([...asked.natural].sort()).toEqual(["c", "d"]);
    expect(ratios(layoutIn(host.held(), "w2")).other).toBeCloseTo(150 / 600, 6);
    expect(layoutIn(host.held(), "w1")).toEqual(EDITED);
  });

  it("a switch, a reset and a fit in one handler reset and fit the workspace arrived at", (): void => {
    const asked: Asked = askingSet();
    const host: SetHost = mountSet(EDITED_SET, asked.fit);
    act((): void => {
      host.handle().dispatch({ kind: "switch-workspace", workspaceId: "w2" });
      host.handle().dispatch({ kind: "reset-workspace" });
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    expect(host.held().activeId).toBe("w2");
    expect(layoutIn(host.held(), "w2")).toEqual(fitted(other(0.5), asked.fit));
    expect(layoutIn(host.held(), "w1")).toEqual(EDITED);
  });

  it("a workspace filled by a reset in the handler is fitted once it is drawn", (): void => {
    const asked: Asked = askingSet();
    const empty: TilingWorkspaceSet = { ...EDITED_SET, workspaces: [{ id: "w1", name: "One", layout: null }, EDITED_SET.workspaces[1]!] };
    const host: SetHost = mountSet(empty, asked.fit);
    expect(host.handle().canRun({ kind: "fit-to-content" })).toBe(false);
    act((): void => {
      host.handle().dispatch({ kind: "reset-workspace" });
      expect(host.handle().canRun({ kind: "fit-to-content" })).toBe(true);
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    expect(layoutIn(host.held(), "w1")).toEqual(fitted(COLUMN, asked.fit));
  });
});

describe("what a fit reads from the board", (): void => {
  it("a collapsed pane keeps its title bar and is not asked", (): void => {
    const collapsed: TilingLeafNode = leaf("a", {
      collapsed: true,
      collapsedDimension: "height",
      sizing: { height: "static", heightPx: 40 },
    });
    const asked: Asked = asking({ a: 500, b: 150, c: 100 }, ["c"]);
    const host: Single = mountSingle(split("top", "vertical", collapsed, split("rest", "vertical", leaf("b"), leaf("c"))), {
      fitToContent: asked.fit,
    });
    fitNow(host);
    expect(asked.natural).not.toContain("a");
    expect(asked.grows).not.toContain("a");
    expect(ratios(host.held()).rest).toBeCloseTo(150 / 560, 3);
  });

  it("a group asks for its tallest member's height whichever tab is active", (): void => {
    const group = (activeMemberId: string): TilingGroupNode => ({
      kind: "group",
      id: "g",
      activeMemberId,
      members: [leaf("a"), leaf("b")],
    });
    for (const active of ["l-a", "l-b"]) {
      const asked: Asked = asking({ a: 120, b: 240, c: 50 }, ["c"]);
      const host: Single = mountSingle(split("col", "vertical", group(active), leaf("c")), { fitToContent: asked.fit });
      fitNow(host);
      expect(ratios(host.held()).col).toBeCloseTo(240 / 600, 6);
      expect([...asked.natural].sort()).toEqual(["a", "b", "c"]);
      cleanup();
    }
  });

  it("a master split keeps its ratio and its shape", (): void => {
    const master: TilingSplitNode = { ...split("m", "horizontal", leaf("a"), leaf("b"), 0.62), layoutMode: "master" };
    const host: Single = mountSingle(split("col", "vertical", master, leaf("c"), 0.9), {
      fitToContent: asking({ a: 180, b: 100, c: 100 }, ["c"]).fit,
    });
    fitNow(host);
    const next = host.held() as TilingSplitNode;
    expect(next.first).toBe(master);
    expect(next.ratio).not.toBe(0.9);
  });

  it("a pane is never fitted under its least size where there is room: its own, the tile's, or the board's", (): void => {
    const asked: Asked = asking({ a: 10, b: 10, c: 10 }, ["c"]);
    const host: Single = mountSingle(split("top", "vertical", leaf("a", minHeight(90)), split("rest", "vertical", leaf("b"), leaf("c"))), {
      fitToContent: asked.fit,
      tiles: [{ id: "a", title: "A" }, { id: "b", title: "B", minBBoxPx: { heightPx: 120 } }, { id: "c", title: "C" }],
    });
    fitNow(host);
    expect(ratios(host.held()).top).toBeCloseTo(90 / 600, 6);
    expect(ratios(host.held()).rest).toBeCloseTo(120 / 510, 6);
    expect(host.shorts).toEqual([]);
  });

  it("one axis keeps the solved ratios of the asked axis only", (): void => {
    const row: Split<string> = { axis: "x", a: { pane: "a" }, b: { pane: "b" } };
    const column: Split<string> = { axis: "y", a: row, b: { pane: "c" } };
    const solved = new Map<Split<string>, number>([[row, 0.3], [column, 0.6]]);
    expect([...filterSolvedForAxes(solved, "vertical")]).toEqual([[column, 0.6]]);
    expect([...filterSolvedForAxes(solved, "horizontal")]).toEqual([[row, 0.3]]);
    expect(filterSolvedForAxes(solved, "both")).toBe(solved);
  });

  it("a heights-only console (`axes: \"vertical\"`) starts at its content's heights and keeps the user's columns", (): void => {
    VIEWPORT.width = 1200;
    VIEWPORT.height = 900;
    // Filters over a row: a table beside details over a log. The host gives widths too; they are not read.
    const board = (columns: number): TilingLayoutNode =>
      split(
        "page",
        "vertical",
        leaf("filters"),
        split("columns", "horizontal", leaf("table"), split("side", "vertical", leaf("details"), leaf("log")), columns),
      );
    const heights: Readonly<Record<string, number>> = { filters: 90, table: 400, details: 270, log: 100 };
    const fitToContent: TilingFitToContent = {
      axes: "vertical",
      natural: (id: string) => ({ width: id === "table" ? 1_100 : 90, height: heights[id]! }),
      grows: (id: string): boolean => id === "table" || id === "log",
    };
    const host: Single = mountSingle(board(0.5), { fitToContent, defaultLayout: board(0.5) });
    fitNow(host);
    expect(ratios(host.held())).toEqual({ page: expect.closeTo(90 / 900, 6), columns: 0.5, side: expect.closeTo(270 / 810, 6) });

    // The user widens the table, then resets the page and fits it again: the default's columns, one report.
    act((): void => host.handle().dispatch({ kind: "set-split-ratio", splitId: "columns", ratio: 0.7 }));
    fitNow(host);
    expect(ratios(host.held()).columns).toBe(0.7);
    const before: number = host.reports.length;
    act((): void => {
      host.handle().dispatch({ kind: "reset-layout" });
      host.handle().dispatch({ kind: "fit-to-content" });
    });
    expect(host.reports).toHaveLength(before + 1);
    expect(ratios(host.held())).toEqual({ page: expect.closeTo(0.1, 6), columns: 0.5, side: expect.closeTo(270 / 810, 6) });
    expect(host.shorts).toEqual([]);
  });
});

describe("a reset overwritten by a stale closure", (): void => {
  it("warns when the host puts back the layout from before the reset at once, not for an undo later", (): void => {
    const warned = jest.spyOn(console, "warn").mockImplementation((): void => undefined);
    const host: Single = mountSingle(EDITED, { fitToContent: askingColumn().fit, defaultLayout: COLUMN });
    act((): void => host.handle().dispatch({ kind: "reset-layout" }));
    act((): void => host.setLayout({ ...EDITED }));
    expect(warned).toHaveBeenCalledTimes(1);
    expect(String(warned.mock.calls[0]![0])).toMatch(/reset was overwritten/);

    act((): void => host.handle().dispatch({ kind: "reset-layout" }));
    advance(2_000);
    act((): void => host.setLayout({ ...EDITED }));
    expect(warned).toHaveBeenCalledTimes(1);
  });

  it("a switch after a reset is no overwrite, also to a workspace with the layout from before the reset", (): void => {
    const warned = jest.spyOn(console, "warn").mockImplementation((): void => undefined);
    const alike: TilingWorkspaceSet = {
      activeId: "w1",
      workspaces: [EDITED_SET.workspaces[0]!, { id: "w2", name: "Two", layout: { ...EDITED } }],
    };
    const host: SetHost = mountSet(alike, askingSet().fit);
    act((): void => host.handle().dispatch({ kind: "reset-workspace" }));
    expect(layoutIn(host.held(), "w1")).toEqual(COLUMN);
    act((): void => host.handle().dispatch({ kind: "switch-workspace", workspaceId: "w2" }));
    expect(layoutIn(host.held(), "w2")).toEqual(EDITED);
    expect(warned).not.toHaveBeenCalled();
  });

  it.each([false, true])("the set controller warns when a report made from the set before its reset replaces the reset tree (edited first: %s)", (editedFirst): void => {
    const warned = jest.spyOn(console, "warn").mockImplementation((): void => undefined);
    let latest: TilingWorkspaceSetController | null = null;
    function Host(): null {
      const [value, setValue] = React.useState<TilingWorkspaceSet>(EDITED_SET);
      const ctl = useTilingWorkspaceSetController({ value, defaults: SEED, nextWorkspaceName: (): string => "New", onCommit: setValue });
      React.useLayoutEffect((): void => {
        latest = ctl;
      });
      return null;
    }
    render(<Host />);
    const stale: TilingWorkspaceSet = latest!.set;
    const report = (ratio: number): void =>
      latest!.onWorkspacesChange({
        ...stale,
        workspaces: stale.workspaces.map((workspace) => (workspace.id === "w1" ? { ...workspace, layout: { ...EDITED, ratio } } : workspace)),
      });
    act((): void => {
      if (editedFirst) report(0.6);
      latest!.reset("workspace");
      latest!.reset("workspace", "w2");
      report(0.9);
    });
    expect(warned).toHaveBeenCalledTimes(1);
    expect(String(warned.mock.calls[0]![0])).toMatch(/reset of workspace "w1" was overwritten/);
  });

  /** `set` with the split of w1 at `ratio`. */
  const atRatio = (set: TilingWorkspaceSet, ratio: number): TilingWorkspaceSet => ({
    ...set,
    workspaces: set.workspaces.map((workspace) => (workspace.id === "w1" ? { ...workspace, layout: { ...COLUMN, ratio } } : workspace)),
  });
  const CRAMPED: TilingSplitNode = split("col", "vertical", leaf("a", minHeight(400)), leaf("b", minHeight(400)), 0.8);
  const CRAMPED_SEED: TilingWorkspaceSet = { ...SEED, workspaces: [{ ...SEED.workspaces[0]!, layout: CRAMPED }, SEED.workspaces[1]!] };

  /** A set controller under a renderer; what `inEffect` does runs in a child's layout effect, before the reset goes to the host. */
  function mountEditing({
    onShort,
    inEffect,
  }: {
    readonly onShort?: (ctl: TilingWorkspaceSetController) => void;
    readonly inEffect?: (ctl: TilingWorkspaceSetController) => void;
  } = {}): { readonly ctl: () => TilingWorkspaceSetController; readonly handle: () => TilingCommandHandle; readonly commits: Array<[TilingLayoutNode, string]> } {
    const ref = React.createRef<TilingCommandHandle>();
    const commits: Array<[TilingLayoutNode, string]> = [];
    const asked: Asked = askingSet();
    let latest: TilingWorkspaceSetController | null = null;
    function Effect({ ctl }: { readonly ctl: TilingWorkspaceSetController }): null {
      React.useLayoutEffect((): void => inEffect?.(ctl));
      return null;
    }
    function Host(): React.ReactElement {
      const [value, setValue] = React.useState<TilingWorkspaceSet>(EDITED_SET);
      const ctl: TilingWorkspaceSetController = useTilingWorkspaceSetController({
        value,
        defaults: CRAMPED_SEED,
        nextWorkspaceName: (): string => "New",
        onCommit: (next, reason): void => {
          commits.push([layoutIn(next, "w1"), reason]);
          setValue(next);
        },
      });
      React.useLayoutEffect((): void => {
        latest = ctl;
      });
      return (
        <>
          <TilingRenderer
            ref={ref}
            workspaces={ctl.set}
            onWorkspacesChange={ctl.onWorkspacesChange}
            onPaneShort={(): void => onShort?.(ctl)}
            tiles={titled(["a", "b", "c", "d"])}
            config={CONFIG}
            interaction={QUIET}
            fitToContent={asked.fit}
          />
          <Effect ctl={ctl} />
        </>
      );
    }
    render(<Host />);
    return { ctl: (): TilingWorkspaceSetController => latest!, handle: (): TilingCommandHandle => ref.current!, commits };
  }

  it.each(["onPaneShort, after the fit", "a child's layout effect, twice"] as const)(
    "two edits of the drawn reset before it goes to the host are no overwrite (%s)",
    (where): void => {
      const warned = jest.spyOn(console, "warn").mockImplementation((): void => undefined);
      const calls: TilingLayoutNode[] = [];
      let armed: boolean = false;
      const inShort: boolean = where === "onPaneShort, after the fit";
      const edit = (ctl: TilingWorkspaceSetController, ...ratiosAsked: ReadonlyArray<number>): void => {
        if (!armed) return;
        armed = false;
        calls.push(layoutIn(ctl.set, "w1"));
        for (const ratio of ratiosAsked) ctl.onWorkspacesChange(atRatio(ctl.set, ratio));
      };
      const host = mountEditing(inShort ? { onShort: (ctl): void => edit(ctl, 0.3) } : { inEffect: (ctl): void => edit(ctl, 0.6, 0.3) });
      act((): void => {
        armed = true;
        host.ctl().reset("workspace");
        if (inShort) host.handle().dispatch({ kind: "fit-to-content" });
      });
      // The edits were made from the reset, drawn and not handed over yet: they and the reset are one commit.
      expect(calls).toEqual([CRAMPED]);
      expect(host.commits).toEqual([[{ ...COLUMN, ratio: 0.3 }, "lifecycle"]]);
      expect(warned).not.toHaveBeenCalled();
    },
  );

  it("an edit, a reset and a report made from before the reset, in one handler under a renderer, warn once", (): void => {
    const warned = jest.spyOn(console, "warn").mockImplementation((): void => undefined);
    const host = mountEditing();
    const stale: TilingWorkspaceSet = host.ctl().set;
    act((): void => {
      host.ctl().onWorkspacesChange(atRatio(stale, 0.6));
      host.ctl().reset("workspace");
      host.ctl().onWorkspacesChange(atRatio(stale, 0.9));
    });
    expect(warned).toHaveBeenCalledTimes(1);
    expect(String(warned.mock.calls[0]![0])).toMatch(/reset of workspace "w1" was overwritten/);
    expect(host.commits).toEqual([[{ ...COLUMN, ratio: 0.9 }, "lifecycle"]]);
  });
});
