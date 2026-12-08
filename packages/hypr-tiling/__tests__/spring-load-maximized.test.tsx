/**
 * @jest-environment jsdom
 *
 * A pane carried into a maximized workspace on a spring-loaded tab. A lift belongs to the drag, a maximize to its
 * workspace: while a pane is held over a workspace, that workspace's whole tree is drawn, from its first frame there.
 * A drag changes a maximize only where it leaves a pane: a workspace where the drag leaves a pane it placed (a drop,
 * or a carry that landed) has no maximize afterwards; every other workspace has the maximize it had, where that pane
 * is still in its tree and nothing newer replaced it. A carried arrival and its lift are one step, so only the net
 * change is reported.
 *
 * jsdom has no layout: every leaf wrapper (`[data-hpt-leaf]`, keyed by tile id) reports the rect the test puts in
 * `GEOMETRY`; the renderer's box is 1000×600 at the origin. The workspace tabs are a band above it (y < 0). Fake
 * timers drive the dwell and jsdom's frames.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { resolveLayoutGeometry } from "../engine/leaf-geometry";
import { liftEndOf, liftGiveBack, type TilingLiftEnd } from "../engine/maximize-lift";
import { findLeafById, readLeafNodeIds } from "../engine/state";
import { queryWorkspaceSet, removeTile, type TilingWorkspaceSet } from "../engine/workspace-set";
import { seeded } from "./golden/cases";
import type {
  TilingClientPoint,
  TilingCommandHandle,
  TilingControlledChangeReason,
  TilingExternalDragHover,
  TilingLayoutNode,
  TilingLeafNode,
  TilingRenderTileProps,
  TilingTile,
  TilingWorkspaceSwitchEvent,
} from "../engine/types";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const CONTAINER: { width: number; height: number } = { width: 1000, height: 600 };
const FULL: Box = { x: 0, y: 0, ...CONTAINER };
const CONFIG = { gapPx: 0, minPaneSizePx: 40, handleSizePx: 0 };
const GEOMETRY: Map<string, Box> = new Map<string, Box>();
const DWELL_MS: number = 300;

function boxOf(element: HTMLElement): Box | null {
  const id: string | null = element.getAttribute("data-hpt-leaf");
  return id == null ? null : (GEOMETRY.get(id) ?? null);
}

function enclosingBox(element: HTMLElement): Box | null {
  const leafElement: HTMLElement | null = element.closest<HTMLElement>("[data-hpt-leaf]");
  return leafElement == null ? null : boxOf(leafElement);
}

const STUBBED: ReadonlyArray<[keyof HTMLElement, (element: HTMLElement) => unknown]> = [
  ["offsetParent", (element: HTMLElement): unknown => element.parentElement],
  ["offsetLeft", (element: HTMLElement): unknown => boxOf(element)?.x ?? 0],
  ["offsetTop", (element: HTMLElement): unknown => boxOf(element)?.y ?? 0],
  ["offsetWidth", (element: HTMLElement): unknown => enclosingBox(element)?.width ?? CONTAINER.width],
  ["offsetHeight", (element: HTMLElement): unknown => enclosingBox(element)?.height ?? CONTAINER.height],
  ["clientWidth", (): unknown => CONTAINER.width],
  ["clientHeight", (): unknown => CONTAINER.height],
];
const originals: Array<[keyof HTMLElement, PropertyDescriptor | undefined]> = [];
let originalRect: PropertyDescriptor | undefined;

beforeAll((): void => {
  originalRect = Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect");
  Object.defineProperty(Element.prototype, "getBoundingClientRect", {
    configurable: true,
    value(this: Element): DOMRect {
      const box: Box | null = this instanceof HTMLElement ? enclosingBox(this) : null;
      const { x, y, width, height } = box ?? FULL;
      return { x, y, left: x, top: y, width, height, right: x + width, bottom: y + height, toJSON: (): void => undefined } as DOMRect;
    },
  });
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown; PointerEvent?: typeof PointerEvent };
  if (typeof globalScope.ResizeObserver === "undefined") {
    class StubResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    globalScope.ResizeObserver = StubResizeObserver;
  }
  if (typeof globalScope.PointerEvent === "undefined") {
    class StubPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
        this.pointerType = init.pointerType ?? "mouse";
      }
    }
    globalScope.PointerEvent = StubPointerEvent as unknown as typeof PointerEvent;
  }
  for (const [name, read] of STUBBED) {
    originals.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get(this: HTMLElement): unknown {
        return read(this);
      },
    });
  }
});

afterAll((): void => {
  if (originalRect != null) {
    Object.defineProperty(Element.prototype, "getBoundingClientRect", originalRect);
  }
  for (const [name, descriptor] of originals) {
    if (descriptor != null) {
      Object.defineProperty(HTMLElement.prototype, name, descriptor);
    }
  }
});

beforeEach((): void => {
  jest.useFakeTimers();
});

afterEach((): void => {
  cleanup();
  GEOMETRY.clear();
  jest.useRealTimers();
});

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const pair = (id: string, first: string, second: string): TilingLayoutNode => ({
  kind: "split",
  id,
  axis: "horizontal",
  ratio: 0.5,
  first: leaf(first),
  second: leaf(second),
});

const WORKSPACES: ReadonlyArray<string> = ["w1", "w2", "w3"];

// w1: a | b   w2: c | d   w3: e | f
function initialSet(): TilingWorkspaceSet {
  return {
    workspaces: [
      { id: "w1", name: "One", layout: pair("r1", "a", "b") },
      { id: "w2", name: "Two", layout: pair("r2", "c", "d") },
      { id: "w3", name: "Three", layout: pair("r3", "e", "f") },
    ],
    activeId: "w1",
  };
}

/** The tab of each workspace, in the band above the renderer. */
const TAB: Readonly<Record<string, TilingClientPoint>> = {
  w1: { x: 100, y: -12 },
  w2: { x: 400, y: -12 },
  w3: { x: 800, y: -12 },
};
/** Below the renderer: an outside target the host declines. */
const OUTSIDE: TilingClientPoint = { x: 500, y: 650 };

function hoverAt(point: TilingClientPoint): TilingExternalDragHover | null {
  if (point.y >= 0 && point.y <= CONTAINER.height) {
    return null;
  }
  if (point.y > CONTAINER.height) {
    return { targetId: "outside", point };
  }
  const workspaceId: string = point.x < 300 ? "w1" : point.x < 600 ? "w2" : "w3";
  return { kind: "workspace-tab", targetId: `tab:${workspaceId}`, workspaceId, point };
}

/** Each pane of the layout on screen at its rest rect. */
function layOut(layout: TilingLayoutNode | null, maximized: string | null): void {
  GEOMETRY.clear();
  if (layout == null) return;
  const laid = resolveLayoutGeometry(layout, { x: 0, y: 0, ...CONTAINER }, CONFIG).leaves;
  for (const id of readLeafNodeIds(layout)) {
    const rect = laid.get(id);
    if (rect != null) GEOMETRY.set(id, id === maximized ? { ...FULL } : { ...rect });
  }
}

/** The centre of a pane of `layout` at rest. */
function centreOf(layout: TilingLayoutNode, leafId: string): TilingClientPoint {
  const rect = resolveLayoutGeometry(layout, { x: 0, y: 0, ...CONTAINER }, CONFIG).leaves.get(leafId);
  if (rect == null) throw new Error(`no rect for ${leafId}`);
  return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) };
}

type HostMode = "echo" | "uncontrolled" | "hold";

interface Run {
  readonly log: string[];
  /** Every `renderTile` call, in order. */
  readonly renders: Array<{ readonly leafId: string; readonly isMaximized: boolean; readonly isHidden: boolean }>;
  readonly latest: Map<string, TilingRenderTileProps>;
  readonly host: {
    set: TilingWorkspaceSet;
    maximized: string | null;
    edit: ((next: (set: TilingWorkspaceSet) => TilingWorkspaceSet) => void) | null;
    /** The next set that switches is applied without its move: the carried pane stays where it was. */
    refuseNextCarry: boolean;
    /** The host applies each set this much later (0: in the report). */
    lateMs: number;
    /** A release below the stage is the host's own target: it claims the held pane and removes it 60 ms later. */
    claimOutside: boolean;
  };
  readonly handle: React.RefObject<TilingCommandHandle | null>;
  /** Each `onDragActiveChange` value, with how many `log` lines came before it. */
  readonly drags: Array<{ readonly active: boolean; readonly after: number }>;
}

function newRun(set: TilingWorkspaceSet = initialSet()): Run {
  return {
    drags: [],
    log: [],
    renders: [],
    latest: new Map(),
    host: { set, maximized: null, edit: null, refuseNextCarry: false, lateMs: 0, claimOutside: false },
    handle: React.createRef<TilingCommandHandle | null>(),
  };
}

function tilesOf(set: TilingWorkspaceSet): TilingTile[] {
  const ids: Set<string> = new Set<string>();
  for (const workspace of set.workspaces) {
    for (const id of queryWorkspaceSet(set).tileIds(workspace.id)) ids.add(id);
  }
  return [...ids].sort().map((id: string): TilingTile => ({ id, title: id }));
}

/** The set with `leafId` put back into `workspaceId`'s tree as its second pane (a host that refuses a carry). */
function putBack(set: TilingWorkspaceSet, original: TilingWorkspaceSet, leafId: string): TilingWorkspaceSet {
  const from: string | undefined = queryWorkspaceSet(original).workspacesOfLeaf(leafId)[0];
  return {
    ...set,
    workspaces: set.workspaces.map((workspace) => {
      if (workspace.id === from) {
        return original.workspaces.find((candidate) => candidate.id === from)!;
      }
      if (workspace.layout != null && findLeafById(workspace.layout, leafId) != null) {
        return original.workspaces.find((candidate) => candidate.id === workspace.id)!;
      }
      return workspace;
    }),
  };
}

function Host({
  run,
  handle,
  mode,
  maximizeOff = false,
  follow = false,
}: {
  run: Run;
  handle: Run["handle"];
  mode: HostMode;
  maximizeOff?: boolean;
  /** `followMovedLeaf`: a tab drop switches to the workspace the pane moved to. */
  follow?: boolean;
}): React.ReactElement {
  const [set, setSet] = React.useState<TilingWorkspaceSet>(run.host.set);
  const [maximized, setMaximized] = React.useState<string | null>(run.host.maximized);
  // The run's host record, written only in effects and handlers (the test reads it between steps).
  const hostRef = React.useRef(run.host);
  React.useLayoutEffect((): void => {
    hostRef.current.set = set;
    hostRef.current.maximized = maximized;
    hostRef.current.edit = (next): void => setSet(next);
  }, [set, maximized]);
  const active: TilingLayoutNode | null = set.workspaces.find((workspace) => workspace.id === set.activeId)?.layout ?? null;
  layOut(active, null);
  return (
    <TilingRenderer
      ref={handle}
      workspaces={set}
      tiles={tilesOf(set)}
      config={CONFIG}
      onWorkspacesChange={(next: TilingWorkspaceSet): void => {
        run.log.push(`set ${next.activeId}`);
        const host = hostRef.current;
        if (host.refuseNextCarry && next.activeId !== set.activeId) {
          host.refuseNextCarry = false;
          const moved: string[] = readLeafNodeIds(next.workspaces.find((w) => w.id === next.activeId)!.layout!).filter(
            (id: string): boolean => findLeafById(active!, id) != null,
          );
          setSet(moved.reduce((current, id) => putBack(current, set, id), next));
          return;
        }
        if (host.lateMs > 0) {
          setTimeout((): void => setSet(next), host.lateMs);
          return;
        }
        setSet(next);
      }}
      onMoveLeaf={(leafId: string, from: string, to: string): void => {
        run.log.push(`move ${leafId} ${from}->${to}`);
      }}
      onWorkspaceSwitch={(event: TilingWorkspaceSwitchEvent): void => {
        run.log.push(`switch ${event.from}->${event.to} ${event.via}`);
      }}
      maximizedLeafId={mode === "uncontrolled" ? undefined : maximized}
      onMaximizedLeafChange={(leafId: string | null, reason: TilingControlledChangeReason): void => {
        run.log.push(`maximize ${leafId} ${reason}`);
        if (mode === "echo") setMaximized(leafId);
      }}
      resolveExternalDragHover={hoverAt}
      onDragActiveChange={(active: boolean): void => {
        run.drags.push({ active, after: run.log.length });
      }}
      onExternalDrop={(leafId: string): boolean => {
        if (!hostRef.current.claimOutside) return false;
        run.log.push(`claim ${leafId}`);
        setTimeout((): void => setSet((current) => removeTile(current, leafId)), 60);
        return true;
      }}
      interaction={{
        dragRecovery: { enable: false },
        customCursor: false,
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
        workspaces: { springLoad: { dwellMs: DWELL_MS }, ...(follow ? { followMovedLeaf: true } : {}) },
        ...(maximizeOff ? { maximize: { enable: false } } : {}),
      }}
      renderTile={(args: TilingRenderTileProps): React.ReactNode => {
        run.latest.set(args.leafId, args);
        run.renders.push({ leafId: args.leafId, isMaximized: args.isMaximized, isHidden: args.isHidden === true });
        return (
          <article data-leaf-id={args.leafId} tabIndex={-1}>
            <header onPointerDown={args.onHandlePointerDown}>{args.tile.title}</header>
          </article>
        );
      }}
    />
  );
}

function pointer(target: EventTarget, type: string, point: TilingClientPoint): void {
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
}

function advance(ms: number): void {
  act((): void => {
    jest.advanceTimersByTime(ms);
  });
}

function moveTo(point: TilingClientPoint): void {
  act((): void => pointer(window, "pointermove", point));
  advance(40);
}

function command(run: Run, run_: (handle: TilingCommandHandle) => void): void {
  act((): void => run_(run.handle.current!));
  advance(400);
}

function activeLayout(run: Run): TilingLayoutNode {
  return run.host.set.workspaces.find((workspace) => workspace.id === run.host.set.activeId)!.layout!;
}

/** The pane drawn maximized on screen, or `null`. */
function drawnMaximize(run: Run): string | null {
  const mounted: string[] = [...document.querySelectorAll<HTMLElement>("[data-hpt-leaf]")]
    .filter((element: HTMLElement): boolean => element.closest("[data-hpt-lifted]") == null)
    .map((element: HTMLElement): string => element.getAttribute("data-hpt-leaf") ?? "");
  const maximized: string[] = mounted.filter((id: string): boolean => run.latest.get(id)?.isMaximized === true);
  return maximized[0] ?? null;
}

/** The pane a live drag holds: the lifted pane, or (a pane lifted at its full maximized size) the drag's source. */
function held(run: Run): string | null {
  const lifted: string | null =
    document.querySelector("[data-hpt-lifted] [data-hpt-leaf]")?.getAttribute("data-hpt-leaf") ?? null;
  if (lifted != null) return lifted;
  const source: string | undefined = [...document.querySelectorAll<HTMLElement>("[data-hpt-leaf]")]
    .map((element: HTMLElement): string => element.getAttribute("data-hpt-leaf") ?? "")
    .find((id: string): boolean => run.latest.get(id)?.isDragSource === true);
  return source ?? null;
}

/** Mounts the set; maximizes the given panes, each by a visit to its workspace; ends on `start`. */
function mount(
  run: Run,
  props: { mode: HostMode; strict?: boolean; maximizeOff?: boolean; follow?: boolean },
  maximized: Readonly<Record<string, string | null>>,
  start: string,
): void {
  const host: React.ReactElement = (
    <Host run={run} handle={run.handle} mode={props.mode} maximizeOff={props.maximizeOff} follow={props.follow} />
  );
  render(props.strict === true ? <React.StrictMode>{host}</React.StrictMode> : host);
  advance(40);
  for (const workspaceId of WORKSPACES) {
    const pane: string | null = maximized[workspaceId] ?? null;
    if (pane == null) continue;
    if (run.host.set.activeId !== workspaceId) command(run, (handle) => handle.dispatch({ kind: "switch-workspace", workspaceId }));
    command(run, (handle) => handle.dispatch({ kind: "maximize", leafId: pane }));
  }
  if (run.host.set.activeId !== start) command(run, (handle) => handle.dispatch({ kind: "switch-workspace", workspaceId: start }));
  advance(400);
  run.log.length = 0;
}

/** Press `leafId`'s title bar (the maximized pane is drawn over the whole stage) and drag past the threshold. */
function lift(run: Run, leafId: string): number {
  const layout: TilingLayoutNode = activeLayout(run);
  const maximized: string | null = drawnMaximize(run);
  if (maximized != null) GEOMETRY.set(maximized, { ...FULL });
  const header: HTMLElement | null = document.querySelector<HTMLElement>(`[data-hpt-leaf="${leafId}"] header`);
  if (header == null) throw new Error(`no header for ${leafId}`);
  const press: TilingClientPoint = maximized === leafId ? { x: 500, y: 10 } : { ...centreOf(layout, leafId), y: 10 };
  act((): void => pointer(header, "pointerdown", press));
  advance(20);
  layOut(layout, null);
  const from: number = run.renders.length;
  moveTo({ x: press.x + 30, y: press.y + 60 });
  moveTo({ x: press.x + 40, y: press.y + 90 });
  if (held(run) !== leafId) throw new Error(`${leafId} was not lifted`);
  return from;
}

/** Park on `workspaceId`'s tab past the dwell: the held pane is carried there. */
function carry(workspaceId: string): void {
  moveTo(TAB[workspaceId]!);
  advance(DWELL_MS + 60);
  advance(60);
}

function release(point: TilingClientPoint): void {
  moveTo(point);
  act((): void => pointer(window, "pointerup", point));
  advance(600);
}

function escape(): void {
  act((): void => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  advance(600);
}

/** A release right on the tab after the dwell fired, before the drag is re-armed there (the host applies sets late). */
function releaseBeforeRearm(run: Run, workspaceId: string): void {
  run.host.lateMs = 200;
  moveTo(TAB[workspaceId]!);
  advance(DWELL_MS + 20);
  act((): void => pointer(window, "pointerup", TAB[workspaceId]!));
  advance(600);
  run.host.lateMs = 0;
}

/** What every workspace has now: drawn on screen, remembered elsewhere (read by a visit). */
function maximizeByWorkspace(run: Run): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  const start: string = run.host.set.activeId;
  out[start] = drawnMaximize(run);
  for (const workspaceId of WORKSPACES) {
    if (workspaceId === start) continue;
    command(run, (handle) => handle.dispatch({ kind: "switch-workspace", workspaceId }));
    out[workspaceId] = drawnMaximize(run);
  }
  return out;
}

function maximizedRendersSince(run: Run, from: number): string[] {
  return run.renders.slice(from).filter((entry) => entry.isMaximized).map((entry) => entry.leafId);
}

describe("onDragActiveChange across a spring-load carry: one drag", (): void => {
  it("true once at the lift, false once after the drop's set change or the cancel, however many carries", (): void => {
    let carries = 0;
    for (let n = 0; n < 12; n += 1) {
      const run: Run = newRun();
      mount(run, { mode: "echo" }, {}, "w1");
      run.drags.length = 0;
      lift(run, "a");
      carry("w2");
      carries += 1;
      if (n % 3 === 1) {
        carry("w3");
        carries += 1;
      }
      expect({ n, mid: run.drags.map((d) => d.active) }).toEqual({ n, mid: [true] });
      const end: "drop" | "escape" = n % 2 === 0 ? "drop" : "escape";
      if (end === "drop") release(centreOf(activeLayout(run), run.host.set.activeId === "w2" ? "c" : "e"));
      else escape();
      expect({ n, end, values: run.drags.map((d) => d.active) }).toEqual({ n, end, values: [true, false] });
      // The false comes after every set change the drag made.
      const lastSet: number = run.log.reduce((at: number, line: string, index: number): number => (line.startsWith("set") ? index + 1 : at), 0);
      expect(run.drags[1]!.after).toBeGreaterThanOrEqual(lastSet);
      cleanup();
      GEOMETRY.clear();
    }
    expect(carries).toBeGreaterThanOrEqual(10);
  });
});

describe("a pane carried into a maximized workspace", (): void => {
  it("the target's whole tree is drawn from its first frame there, and the carry reports no maximize", (): void => {
    for (const mode of ["echo", "uncontrolled"] as const) {
      const run: Run = newRun();
      mount(run, { mode }, { w2: "d" }, "w1");
      const from: number = lift(run, "a");
      carry("w2");
      expect(run.log).toEqual(["set w2", "move a w1->w2", "switch w1->w2 spring-load"]);
      expect(held(run)).toBe("a");
      expect(maximizedRendersSince(run, from)).toEqual([]);
      expect(run.latest.get("c")?.isHidden).toBe(false);
      expect(run.latest.get("d")?.isHidden).toBe(false);
      cleanup();
    }
  });

  it("a drop there leaves the tree open", (): void => {
    const run: Run = newRun();
    mount(run, { mode: "echo" }, { w2: "d" }, "w1");
    lift(run, "a");
    carry("w2");
    release(centreOf(activeLayout(run), "c"));
    expect(run.log.filter((line) => line.startsWith("maximize"))).toEqual([]);
    expect(drawnMaximize(run)).toBeNull();
    expect(maximizeByWorkspace(run)).toEqual({ w2: null, w1: null, w3: null });
  });

  it("Escape after a carry that landed leaves the tree open, with the carried pane in sight", (): void => {
    for (const mode of ["echo", "uncontrolled"] as const) {
      const run: Run = newRun();
      mount(run, { mode }, { w2: "d" }, "w1");
      lift(run, "a");
      carry("w2");
      escape();
      expect(run.log.filter((line) => line.startsWith("maximize"))).toEqual([]);
      expect(drawnMaximize(run)).toBeNull();
      expect(run.latest.get("a")?.isHidden).toBe(false);
      cleanup();
    }
  });

  it("a release on the tab before the rearm leaves the tree open too", (): void => {
    const run: Run = newRun();
    mount(run, { mode: "echo" }, { w2: "d" }, "w1");
    lift(run, "a");
    releaseBeforeRearm(run, "w2");
    expect(run.host.set.activeId).toBe("w2");
    expect(drawnMaximize(run)).toBeNull();
    expect(run.log.filter((line) => line.startsWith("maximize"))).toEqual([]);
  });

  it("a carry the host refuses moves no pane: the target's maximize comes back", (): void => {
    const run: Run = newRun();
    mount(run, { mode: "echo" }, { w2: "d" }, "w1");
    lift(run, "a");
    run.host.refuseNextCarry = true;
    carry("w2");
    expect(run.host.set.activeId).toBe("w2");
    expect(held(run)).toBeNull();
    expect(drawnMaximize(run)).toBe("d");
    expect(run.log.filter((line) => line.startsWith("maximize"))).toEqual(["maximize d input"]);
  });

  it("a workspace the pane only passed through keeps its maximize; the one it lands in has none", (): void => {
    const run: Run = newRun();
    mount(run, { mode: "echo" }, { w2: "d", w3: "e" }, "w1");
    const from: number = lift(run, "a");
    carry("w2");
    carry("w3");
    expect(maximizedRendersSince(run, from)).toEqual([]);
    escape();
    expect(run.log.filter((line) => line.startsWith("maximize"))).toEqual([]);
    expect(maximizeByWorkspace(run)).toEqual({ w3: null, w1: null, w2: "d" });
  });

  it("a maximize made while a pane is held is not lifted by that drag: it is drawn once the drag ends", (): void => {
    for (const mode of ["echo", "uncontrolled"] as const) {
      const run: Run = newRun();
      mount(run, { mode }, {}, "w1");
      lift(run, "a");
      act((): void => run.handle.current!.dispatch({ kind: "maximize", leafId: "b" }));
      advance(40);
      expect(drawnMaximize(run)).toBeNull();
      escape();
      expect(run.log.filter((line) => line.startsWith("maximize null"))).toEqual([]);
      expect(drawnMaximize(run)).toBe("b");
      cleanup();
    }
  });

  it("the origin keeps its maximize where its maximized pane stays, and loses it to a carry that lands back there", (): void => {
    // The maximized pane itself is carried out: the origin has nothing to keep.
    const out: Run = newRun();
    mount(out, { mode: "echo" }, { w1: "a", w2: "d" }, "w1");
    lift(out, "a");
    expect(out.log).toEqual(["maximize null input"]);
    carry("w2");
    escape();
    expect(maximizeByWorkspace(out)).toEqual({ w2: null, w1: null, w3: null });
    cleanup();

    // A carry back that lands in the origin: the origin has none afterwards.
    const back: Run = newRun();
    mount(back, { mode: "echo" }, { w1: "a", w2: "d" }, "w1");
    lift(back, "a");
    carry("w2");
    carry("w1");
    escape();
    expect(maximizeByWorkspace(back)).toEqual({ w1: null, w2: "d", w3: null });
    cleanup();

    // w1: [m*, g] | b with m maximized: g's tab is carried out, m stays, so the origin keeps it.
    const grouped: TilingWorkspaceSet = initialSet();
    const stays: Run = newRun({
      ...grouped,
      workspaces: grouped.workspaces.map((workspace) =>
        workspace.id === "w1"
          ? {
              ...workspace,
              layout: {
                kind: "split",
                id: "r1",
                axis: "horizontal",
                ratio: 0.5,
                first: { kind: "group", id: "G", members: [leaf("m"), leaf("g")], activeMemberId: "m" },
                second: leaf("b"),
              },
            }
          : workspace,
      ),
    });
    mount(stays, { mode: "echo" }, { w1: "m" }, "w1");
    GEOMETRY.set("m", { ...FULL });
    GEOMETRY.set("g", { ...FULL });
    const tab: HTMLElement | null = document.querySelector<HTMLElement>('[data-group-id="G"] [data-member-index="1"]');
    if (tab == null) throw new Error("no tab for g");
    act((): void => pointer(tab, "pointerdown", { x: 30, y: 10 }));
    advance(20);
    layOut(activeLayout(stays), null);
    moveTo({ x: 400, y: 300 });
    expect(held(stays)).toBe("g");
    expect(stays.log).toEqual(["maximize null input"]);
    carry("w2");
    escape();
    expect(maximizeByWorkspace(stays)).toEqual({ w2: null, w1: "m", w3: null });
  });

  it("a host that holds the target's maximize sees the whole tree in every frame while the pane is held", (): void => {
    const run: Run = newRun();
    run.host.maximized = "d";
    mount(run, { mode: "hold" }, {}, "w1");
    const from: number = lift(run, "a");
    carry("w2");
    expect(run.host.maximized).toBe("d");
    expect(maximizedRendersSince(run, from)).toEqual([]);
    moveTo(centreOf(activeLayout(run), "c"));
    expect(maximizedRendersSince(run, from)).toEqual([]);
  });

  it("StrictMode: the same reports and the same tree", (): void => {
    const run: Run = newRun();
    mount(run, { mode: "echo", strict: true }, { w2: "d" }, "w1");
    const from: number = lift(run, "a");
    carry("w2");
    expect(run.log).toEqual(["set w2", "move a w1->w2", "switch w1->w2 spring-load"]);
    expect(maximizedRendersSince(run, from)).toEqual([]);
    escape();
    expect(drawnMaximize(run)).toBeNull();
  });

  it("with maximize off a carry reports and draws no maximize", (): void => {
    const run: Run = newRun();
    mount(run, { mode: "echo", maximizeOff: true }, {}, "w1");
    run.host.maximized = null;
    lift(run, "a");
    carry("w2");
    escape();
    expect(run.log.filter((line) => line.startsWith("maximize"))).toEqual([]);
  });

  // A release while the carry's own claim settles (its rearm dropped) is not reachable here: the claim settles in the
  // commit that lands the pane. The decision is checked as the pure rule the renderer calls.
  it("a release while the carry's claim settles leaves the carried pane in sight (the end decision)", (): void => {
    const layout: TilingLayoutNode = initialSet().workspaces.find((w) => w.id === "w2")!.layout!;
    const landed: TilingLayoutNode = { kind: "split", id: "landed", axis: "horizontal", ratio: 0.5, first: layout, second: leaf("a") };
    const end: TilingLiftEnd | null = liftEndOf({ settling: true, outcome: "claimed", rearmPending: false, carryClaimHere: true });
    expect(end).toBe("cancel");
    const giveBack = (at: TilingLiftEnd): string | null =>
      liftGiveBack({
        end: at,
        lifted: "d",
        held: null,
        layout: landed,
        carriedLeafIds: ["a"],
        heldLeafIds: ["a"],
        maximizeEnabled: true,
      });
    expect(giveBack(end!)).toBeNull();
    // A host's claim of the carried pane takes it away: nothing placed, the maximize comes back.
    expect(liftEndOf({ settling: true, outcome: "claimed", rearmPending: false, carryClaimHere: false })).toBe("claim");
    expect(giveBack("claim")).toBe("d");
    expect(liftEndOf({ settling: true, outcome: "claimed", rearmPending: true, carryClaimHere: true })).toBeNull();
  });

  it("a host that applies each carry late: no maximize is drawn while the pane is held, and each workspace keeps what it had", (): void => {
    const run: Run = newRun();
    mount(run, { mode: "echo" }, { w2: "d", w3: "f" }, "w1");
    run.host.lateMs = 200;
    const from: number = lift(run, "a");
    carry("w2");
    advance(300);
    carry("w3");
    advance(300);
    expect(maximizedRendersSince(run, from)).toEqual([]);
    run.host.lateMs = 0;
    escape();
    expect(maximizeByWorkspace(run)).toEqual({ w3: null, w1: null, w2: "d" });
  });
});

describe("how a drag ends where no spring load carried it", (): void => {
  it("a tab drop that follows its pane into a maximized workspace draws that maximize from its first frame there", (): void => {
    const run: Run = newRun();
    mount(run, { mode: "echo", follow: true }, { w2: "d" }, "w1");
    lift(run, "a");
    const from: number = run.renders.length;
    release(TAB.w2!);
    expect(run.host.set.activeId).toBe("w2");
    // Every frame that draws d after the release draws it maximized: the tree is never drawn open first.
    const dFrames = run.renders.slice(from).filter((entry) => entry.leafId === "d");
    expect(dFrames.length).toBeGreaterThan(0);
    expect(dFrames.filter((entry) => !entry.isMaximized)).toEqual([]);
    expect(drawnMaximize(run)).toBe("d");
  });

  it("a host that claims the held maximized pane gets no maximize back", (): void => {
    for (const mode of ["echo", "uncontrolled"] as const) {
      const run: Run = newRun();
      mount(run, { mode }, { w1: "a" }, "w1");
      run.host.claimOutside = true;
      lift(run, "a");
      release(OUTSIDE);
      expect(run.log).toEqual(["maximize null input", "claim a"]);
      expect(drawnMaximize(run)).toBeNull();
      cleanup();
    }
  });

  it("a pane carried out of its maximized origin and moved back by a command: the origin has no maximize", (): void => {
    const run: Run = newRun();
    mount(run, { mode: "echo" }, { w1: "a" }, "w1");
    lift(run, "a");
    carry("w2");
    escape();
    command(run, (handle) => handle.dispatch({ kind: "move-leaf-to-workspace", leafId: "a", workspaceId: "w1", follow: true }));
    expect(run.host.set.activeId).toBe("w1");
    expect(drawnMaximize(run)).toBeNull();
  });
});

/** How a story's drag ends: a drop on a pane, Escape, a release at home, a declined claim, or the host's claim. */
type StoryEnd = "drop" | "escape" | "home" | "declined" | "claimed";

interface Story {
  readonly maximized: Readonly<Record<string, string | null>>;
  readonly start: string;
  readonly carries: ReadonlyArray<string>;
  /** Before any carry, a command maximizes the start's other pane while the pane is held. */
  readonly newer: boolean;
  /** After the first carry, the host removes the pane that workspace had maximized. */
  readonly remove: boolean;
  /** The host refuses the last carry: it moves no pane, and the drag ends there. */
  readonly refuse: boolean;
  readonly end: StoryEnd;
}

const PANES: Readonly<Record<string, readonly [string, string]>> = { w1: ["a", "b"], w2: ["c", "d"], w3: ["e", "f"] };

function storyOf(seed: number): Story {
  const random: () => number = seeded(seed);
  const pick = <T,>(items: ReadonlyArray<T>): T => items[Math.floor(random() * items.length)]!;
  const maximized: Record<string, string | null> = {};
  for (const workspaceId of WORKSPACES) {
    maximized[workspaceId] = random() < 0.6 ? pick(PANES[workspaceId]!) : null;
  }
  const start: string = pick(WORKSPACES);
  const carries: string[] = [];
  const count: number = Math.floor(random() * 3);
  let at: string = start;
  for (let index = 0; index < count; index += 1) {
    at = pick(WORKSPACES.filter((workspaceId: string): boolean => workspaceId !== at));
    carries.push(at);
  }
  const end: StoryEnd = pick(["drop", "escape", "home", "declined", "claimed"] as const);
  return {
    maximized,
    start,
    carries,
    // Carried on: the start's newer maximize (over its lift, if it had one) is what it comes back with. Ended where it
    // began without a drop: the newer maximize, not the lifted one, is what stays. A newer maximize and then a drop onto
    // it where the drag began is the one case left out: the dropped pane is placed under that maximize (clause 3 does
    // not cover it; the README says so).
    newer: count > 0 ? random() < 0.3 : end !== "drop" && random() < 0.5,
    remove: count > 0 && maximized[carries[0]!] != null && random() < 0.3,
    refuse: count > 0 && random() < 0.15,
    end,
  };
}

/** Runs a story; returns what each workspace has after it, what it should have, and the clauses' findings. */
function runStory(story: Story, mode: HostMode): {
  readonly actual: Record<string, string | null>;
  readonly expected: Record<string, string | null>;
  readonly maximizedWhileHeld: string[];
  readonly placedHidden: boolean;
} {
  const run: Run = newRun();
  mount(run, { mode }, story.maximized, story.start);
  const before: Record<string, string | null> = { ...story.maximized };
  const startMaximize: string | null = drawnMaximize(run);
  const heldPane: string = startMaximize ?? PANES[story.start]![0];
  const from: number = lift(run, heldPane);
  const newer: Record<string, string | null> = {};
  const removed: Set<string> = new Set<string>();
  if (story.newer) {
    const other: string = PANES[story.start]!.find((id: string): boolean => id !== heldPane)!;
    act((): void => run.handle.current!.dispatch({ kind: "maximize", leafId: other }));
    advance(40);
    newer[story.start] = other;
  }
  let until: number = Number.POSITIVE_INFINITY;
  story.carries.forEach((workspaceId: string, index: number): void => {
    const last: boolean = index === story.carries.length - 1;
    if (last && story.refuse) {
      run.host.refuseNextCarry = true;
      until = run.renders.length;
    }
    carry(workspaceId);
    if (index === 0 && story.remove && !(last && story.refuse)) {
      const pane: string = before[workspaceId]!;
      act((): void => run.host.edit!((set) => removeTile(set, pane)));
      advance(40);
      removed.add(workspaceId);
    }
  });
  const sets: number = run.log.filter((line) => line.startsWith("set")).length;
  if (!story.refuse) {
    until = run.renders.length;
    const layout: TilingLayoutNode = activeLayout(run);
    if (story.end === "drop") {
      const target: string = readLeafNodeIds(layout).find((id: string): boolean => id !== heldPane)!;
      release(centreOf(layout, target));
    } else if (story.end === "home") {
      release(centreOf(layout, heldPane));
    } else if (story.end === "declined") {
      release(OUTSIDE);
    } else if (story.end === "claimed") {
      run.host.claimOutside = true;
      release(OUTSIDE);
    } else {
      escape();
    }
  }
  const dropped: boolean = run.log.filter((line) => line.startsWith("set")).length > sets;
  const screen: string = run.host.set.activeId;
  // A claim takes the held pane away: the drag places nothing.
  const landed: boolean = story.carries.length > 0 && !story.refuse && story.end !== "claimed";
  const placedIn: string | null = dropped || landed ? screen : null;
  const placedHidden: boolean =
    placedIn != null && (drawnMaximize(run) != null || run.latest.get(heldPane)?.isHidden === true);
  const maximizedWhileHeld: string[] = run.renders
    .slice(from, until)
    .filter((entry): boolean => entry.isMaximized)
    .map((entry): string => entry.leafId);
  const finalSet: TilingWorkspaceSet = run.host.set;
  const expected: Record<string, string | null> = {};
  for (const workspaceId of WORKSPACES) {
    const tree: TilingLayoutNode | null = finalSet.workspaces.find((w) => w.id === workspaceId)?.layout ?? null;
    const had: string | null = before[workspaceId] ?? null;
    expected[workspaceId] =
      workspaceId === placedIn
        ? null
        : (newer[workspaceId] ??
          (had != null && !removed.has(workspaceId) && tree != null && findLeafById(tree, had) != null ? had : null));
  }
  const actual: Record<string, string | null> = maximizeByWorkspace(run);
  cleanup();
  GEOMETRY.clear();
  return { actual, expected, maximizedWhileHeld, placedHidden };
}

describe("a drag changes a maximize only where it leaves a pane (seeded drag stories)", (): void => {
  const STORIES: number = 60;
  it.each([["a host that holds the maximize", "echo"], ["a host that passes no maximize", "uncontrolled"]] as const)(
    "%s: no maximize drawn while a pane is held; afterwards only the workspace the drag left a pane in lost its maximize",
    (_name, mode): void => {
      const tally: Record<string, number> = {};
      for (let seed = 1; seed <= STORIES; seed += 1) {
        const story: Story = storyOf(seed);
        const key: string = `${story.carries.length} carries, ${story.refuse ? "refused" : story.end}`;
        tally[key] = (tally[key] ?? 0) + 1;
        const result = runStory(story, mode);
        expect([seed, story, result.maximizedWhileHeld]).toEqual([seed, story, []]);
        expect([seed, story, result.actual]).toEqual([seed, story, result.expected]);
        expect([seed, story, result.placedHidden]).toEqual([seed, story, false]);
      }
      // Every shape of story is reached.
      expect(Object.keys(tally).length).toBeGreaterThanOrEqual(10);
    },
  );
});
