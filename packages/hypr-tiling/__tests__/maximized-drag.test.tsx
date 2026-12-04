/**
 * @jest-environment jsdom
 *
 * A drag over a maximized pane. Lifting a pane restores the maximize, in the lift's own frame: while the pane is held,
 * and while a commit or a claim settles, no pane is drawn maximized, so the drag is drawn over the tree it targets with
 * every pane of it shown. The lift reports `onMaximizedLeafChange(null, "input")` once. A cancel changes nothing, as
 * every cancel does: from its first settling frame the same pane is maximized again, reported `(<id>, "input")`. A
 * commit or a claim keeps the tree restored. A cancel gives the maximize back only to a pane still in the layout: when
 * the host removes the maximized pane while it is held (or the pane whose tab is held), the lift's report is the only one.
 *
 * jsdom has no layout: every leaf wrapper (`[data-hpt-leaf]`, keyed by tile id) reports the rect the test puts in
 * `GEOMETRY`; the viewport is 1000×600 at the origin.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { resolveLayoutGeometry } from "../engine/leaf-geometry";
import { collectGroups, findGroupContainingLeaf, findLeafById, readLeafNodeIds, removeLeafTile } from "../engine/state";
import { collectStaticGatedLeafIds } from "../engine/tiling-drag-tree";
import type {
  TilingControlledChangeReason,
  TilingDragMode,
  TilingExternalDragHover,
  TilingLayoutNode,
  TilingLeafNode,
  TilingRenderTileProps,
  TilingTile,
} from "../engine/types";
import { randomTree, seeded, tilesOf } from "./golden/cases";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const GEOMETRY: Map<string, Box> = new Map<string, Box>();
const CONTAINER: { width: number; height: number } = { width: 1000, height: 600 };
const CONFIG = { gapPx: 0, minPaneSizePx: 40, handleSizePx: 0 };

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
      const x: number = box?.x ?? 0;
      const y: number = box?.y ?? 0;
      const width: number = box?.width ?? CONTAINER.width;
      const height: number = box?.height ?? CONTAINER.height;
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
  if (typeof window.requestAnimationFrame !== "function") {
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      window.setTimeout((): void => callback(Date.now()), 0) as unknown as number;
    window.cancelAnimationFrame = (handle: number): void => window.clearTimeout(handle);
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

afterEach((): void => {
  cleanup();
  GEOMETRY.clear();
});

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** What one run saw: every pane render, the reports and the committed layouts. */
interface Run {
  /** Every `renderTile` call, in order. */
  readonly renders: Array<{ readonly leafId: string; readonly isMaximized: boolean; readonly isHidden: boolean }>;
  /** Each pane's latest props: what is drawn now. */
  readonly latest: Map<string, TilingRenderTileProps>;
  readonly maximize: Array<[string | null, TilingControlledChangeReason]>;
  readonly focus: Array<[string | null, TilingControlledChangeReason]>;
  readonly changes: TilingLayoutNode[];
  /** The host's values and layout now. */
  readonly host: {
    maximized: string | null;
    focused: string | null;
    layout: TilingLayoutNode;
    /** The host's own layout setter: a test lands a layout edit the way a host does. */
    setLayout: ((next: TilingLayoutNode) => void) | null;
  };
}

function newRun(layout: TilingLayoutNode, maximized: string, focused: string): Run {
  return { renders: [], latest: new Map(), maximize: [], focus: [], changes: [], host: { maximized, focused, layout, setLayout: null } };
}

const HOVER: TilingExternalDragHover = { targetId: "ws:other", point: { x: 640, y: 300 } };

function tilesOfTree(tree: TilingLayoutNode): TilingTile[] {
  const tiles: TilingTile[] = [];
  const walk = (node: TilingLayoutNode): void => {
    if (node.kind === "leaf") tiles.push({ id: node.tileId, title: node.tileId });
    else if (node.kind === "group") node.members.forEach(walk);
    else {
      walk(node.first);
      walk(node.second);
    }
  };
  walk(tree);
  return tiles;
}

/** What the host holds after each of its commits. */
function recordHost(
  run: Run,
  layout: TilingLayoutNode,
  maximized: string | null,
  focused: string | null,
  setLayout: (next: TilingLayoutNode) => void,
): void {
  run.host.setLayout = setLayout;
  run.host.layout = layout;
  run.host.maximized = maximized;
  run.host.focused = focused;
}

/**
 * The host: holds layout, maximize and focus. `echo` applies the maximize reports (focus reports always); a claim is
 * taken, and the host's layout without what the drag moved lands `claimAfterMs` later.
 */
function Host({
  initial,
  run,
  echo,
  hover = null,
  claimAfterMs = 60,
  dragMode = "live",
  controlled = true,
}: {
  initial: TilingLayoutNode;
  run: Run;
  echo: boolean;
  hover?: TilingExternalDragHover | null;
  claimAfterMs?: number;
  dragMode?: TilingDragMode;
  /** False: the host passes no `maximizedLeafId`, so the renderer holds the maximize itself. */
  controlled?: boolean;
}): React.ReactElement {
  const [layout, setLayout] = React.useState<TilingLayoutNode>(initial);
  const [maximized, setMaximized] = React.useState<string | null>(run.host.maximized);
  const [focused, setFocused] = React.useState<string | null>(run.host.focused);
  React.useLayoutEffect((): void => recordHost(run, layout, maximized, focused, setLayout), [run, layout, maximized, focused, setLayout]);
  return (
    <TilingRenderer
      layout={layout}
      // A claimed pane leaves the tiles with the layout.
      tiles={tilesOfTree(layout)}
      config={CONFIG}
      dragPreview="indicator"
      heldLook="none"
      externalDragHover={hover}
      onExternalDrop={(leafId, _target, _point, _hover, subject): boolean => {
        const ids: string[] = subject.members.length > 0 ? subject.members.map((member) => member.id) : [leafId];
        const without = (current: TilingLayoutNode): TilingLayoutNode => ids.reduce((tree, id) => removeLeafTile(tree, id), current);
        // 0: in the claim itself, as a host that handles the drop does; else that much later.
        if (claimAfterMs === 0) setLayout(without);
        else setTimeout((): void => setLayout(without), claimAfterMs);
        return true;
      }}
      interaction={{
        dragMode,
        dragRecovery: { enable: false },
        customCursor: false,
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
      }}
      maximizedLeafId={controlled ? maximized : undefined}
      onMaximizedLeafChange={(leafId, reason): void => {
        run.maximize.push([leafId, reason]);
        if (echo) setMaximized(leafId);
      }}
      focusedLeafId={focused}
      onFocusedLeafChange={(leafId, reason): void => {
        run.focus.push([leafId, reason]);
        setFocused(leafId);
      }}
      onLayoutChange={(next: TilingLayoutNode): void => {
        run.changes.push(next);
        setLayout(next);
      }}
      renderTile={(args: TilingRenderTileProps): React.ReactNode => {
        run.latest.set(args.leafId, args);
        run.renders.push({ leafId: args.leafId, isMaximized: args.isMaximized, isHidden: args.isHidden === true });
        return (
          <article data-leaf-id={args.leafId} tabIndex={-1} onFocus={args.onFocus}>
            <header onPointerDown={args.onHandlePointerDown}>{args.tile.title}</header>
          </article>
        );
      }}
    />
  );
}

/** Each pane's rect at rest (a group's members take the group's rect). */
function restGeometry(tree: TilingLayoutNode): void {
  const laid = resolveLayoutGeometry(tree, { x: 0, y: 0, ...CONTAINER }, CONFIG).leaves;
  const place = (leaf: TilingLeafNode, rect: Box | undefined): void => {
    if (rect != null) GEOMETRY.set(leaf.tileId, { ...rect });
  };
  for (const id of readLeafNodeIds(tree)) {
    const group = findGroupContainingLeaf(tree, id);
    const rect = laid.get(id);
    if (group != null) group.members.forEach((member) => place(member, rect));
    else place(findLeafById(tree, id)!, rect);
  }
}

function pointer(target: EventTarget, type: string, x: number, y: number): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: x,
      clientY: y,
    }),
  );
}

async function step(ms: number, effect: () => void = (): void => undefined): Promise<void> {
  await act(async (): Promise<void> => {
    effect();
    await wait(ms);
  });
}

/** Press the maximized pane's title bar (drawn over the whole stage) and drag past the threshold: it is lifted. */
async function lift(container: HTMLElement, tree: TilingLayoutNode, leafId: string): Promise<number> {
  const tile: string = findLeafById(tree, leafId)!.tileId;
  GEOMETRY.set(tile, { x: 0, y: 0, ...CONTAINER });
  const header: HTMLElement | null = container.querySelector<HTMLElement>(`[data-hpt-leaf="${tile}"] header`);
  if (header == null) throw new Error(`no header for ${tile}`);
  await step(5, (): void => pointer(header, "pointerdown", 500, 20));
  restGeometry(tree);
  return await liftFrom(500, 20);
}

/** The pointer moves past the threshold; returns the render index the lift starts at. */
async function liftFrom(x: number, y: number): Promise<number> {
  const before: number = currentRun!.renders.length;
  await step(20, (): void => pointer(window, "pointermove", x + 30, y + 40));
  return before;
}

let currentRun: Run | null = null;

function escape(): void {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
}

/** The drawn panes (each group's shown tab) that are not hidden now, and those that are. */
function hiddenDrawn(run: Run, layout: TilingLayoutNode, shown: (groupId: string) => string | null): string[] {
  const hidden: string[] = [];
  for (const id of readLeafNodeIds(layout)) {
    const group = findGroupContainingLeaf(layout, id);
    const drawn: string = (group != null ? shown(group.id) : null) ?? id;
    // A pane never shown is not mounted: it has no props yet, and counts as hidden.
    if (run.latest.get(drawn)?.isHidden !== false) hidden.push(drawn);
  }
  return hidden;
}

/** The pane each group of `layout` shows: the maximized member while one is, else its active member. */
const shownBy =
  (layout: TilingLayoutNode, held: string | null) =>
  (groupId: string): string | null => {
    const group = collectGroups(layout).find((candidate) => candidate.id === groupId);
    if (group == null) return null;
    return held != null && group.members.some((member) => member.id === held) ? held : group.activeMemberId;
  };

/** Seeded trees, plain and with every node feature (groups among them), and a pane of each to maximize. */
function cases(): Array<{ readonly tree: TilingLayoutNode; readonly maximized: string; readonly inactiveTab: boolean }> {
  const out: Array<{ tree: TilingLayoutNode; maximized: string; inactiveTab: boolean }> = [];
  for (let i = 0; out.length < 12 && i < 200; i++) {
    const r = seeded(52_000 + i);
    const tree: TilingLayoutNode = randomTree(r, tilesOf(3 + Math.floor(r() * 4)), i % 2 === 1, `x${i}`);
    const still: ReadonlySet<string> = collectStaticGatedLeafIds(tree);
    const members: string[] = collectGroups(tree).flatMap((group) => group.members.map((member) => member.id));
    const candidates: string[] = [...new Set([...readLeafNodeIds(tree), ...members])].filter(
      (id) => !still.has(id) && findLeafById(tree, id)?.collapsed !== true,
    );
    if (candidates.length === 0) continue;
    // The first three trees with one maximize a tab its group does not show, and every third case after them.
    const inactive: string[] = candidates.filter((id) => {
      const group = findGroupContainingLeaf(tree, id);
      return group != null && group.activeMemberId !== id;
    });
    const tabsSoFar: number = out.filter((c) => c.inactiveTab).length;
    const pickInactive: boolean = inactive.length > 0 && (tabsSoFar < 3 || out.length % 3 === 0);
    const pool: string[] = pickInactive ? inactive : candidates;
    out.push({ tree, maximized: pool[Math.floor(r() * pool.length)]!, inactiveTab: pickInactive });
  }
  return out;
}

const CASES = cases();

describe("a drag over a maximized pane", (): void => {
  it("the seeded cases include a maximized tab its group does not show", (): void => {
    expect(CASES.length).toBe(12);
    expect(CASES.filter((c) => c.inactiveTab).length).toBeGreaterThanOrEqual(2);
  });

  it.each(CASES.map((c, index) => [index, c] as const))(
    "P1 case %i: from the lift through a claimed drop, no frame draws a maximize and every pane of the drawn tree is shown",
    async (_index, { tree, maximized }): Promise<void> => {
      const run: Run = newRun(tree, maximized, maximized);
      currentRun = run;
      restGeometry(tree);
      // The host lands its layout without the claimed pane right after the claim, as a host that handles it does.
      const { container } = render(<Host initial={tree} run={run} echo hover={HOVER} claimAfterMs={0} />);
      await step(20);
      expect(run.latest.get(maximized)?.isMaximized).toBe(true);
      const focusBefore: number = run.focus.length;
      const from: number = await lift(container, tree, maximized);
      // The lift's frame and every one after it: nothing maximized, every pane of the tree drawn.
      expect(run.renders.slice(from).filter((entry) => entry.isMaximized)).toEqual([]);
      expect(run.maximize).toEqual([[null, "input"]]);
      expect(hiddenDrawn(run, tree, shownBy(tree, maximized)).filter((id) => id !== maximized)).toEqual([]);
      await step(20, (): void => pointer(window, "pointermove", HOVER.point.x, HOVER.point.y));
      // Focus is never stale while the pane is held: the tab the maximize showed stays its group's shown tab.
      expect(run.focus.slice(focusBefore).filter(([, reason]) => reason === "stale")).toEqual([]);
      await step(20, (): void => pointer(window, "pointerup", HOVER.point.x, HOVER.point.y));
      // Settling the claim, before the host's layout: every pane left is shown, nothing maximized.
      expect(run.changes).toEqual([]);
      expect(hiddenDrawn(run, tree, shownBy(tree, null)).filter((id) => findLeafById(tree, id) != null && id !== maximized && !sameGroup(tree, id, maximized))).toEqual([]);
      await step(400);
      expect(run.renders.slice(from).filter((entry) => entry.isMaximized)).toEqual([]);
      // The restore was reported once; the claimed pane's focus is stale once its layout lands, and only then.
      expect(run.maximize).toEqual([[null, "input"]]);
      expect(run.focus.slice(focusBefore).filter(([, reason]) => reason === "stale").length).toBe(1);
      expect(hiddenDrawn(run, run.host.layout, shownBy(run.host.layout, null))).toEqual([]);
    },
  );

  it.each(CASES.map((c, index) => [index, c] as const))(
    "P2c case %i: lift then Escape gives back an equal state: the same tree, the same maximized pane, the same focus",
    async (_index, { tree, maximized }): Promise<void> => {
      const run: Run = newRun(tree, maximized, maximized);
      currentRun = run;
      restGeometry(tree);
      const { container } = render(<Host initial={tree} run={run} echo />);
      await step(20);
      const focusBefore: number = run.focus.length;
      const focusedBefore: string | null = run.host.focused;
      const from: number = await lift(container, tree, maximized);
      expect(run.renders.slice(from).filter((entry) => entry.isMaximized)).toEqual([]);
      const cancelAt: number = run.renders.length;
      await step(20, escape);
      // From the cancel's first settling frame the pane is maximized again.
      expect(run.renders.slice(cancelAt).filter((entry) => entry.leafId === maximized && !entry.isMaximized)).toEqual([]);
      expect(run.latest.get(maximized)?.isMaximized).toBe(true);
      await step(400);
      expect(run.changes).toEqual([]);
      expect(run.host.layout).toBe(tree);
      expect(run.host.maximized).toBe(maximized);
      expect(run.maximize).toEqual([
        [null, "input"],
        [maximized, "input"],
      ]);
      expect(run.host.focused).toBe(focusedBefore);
      expect(run.focus.slice(focusBefore).filter(([, reason]) => reason === "stale")).toEqual([]);
      expect(run.latest.get(maximized)?.isMaximized).toBe(true);
    },
  );
});

/** Whether `a` and `b` are tabs of one group of `tree`. */
function sameGroup(tree: TilingLayoutNode, a: string, b: string): boolean {
  const group = findGroupContainingLeaf(tree, a);
  return group != null && group.members.some((member) => member.id === b);
}

// a | b, a maximized.
const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId });
const AB: TilingLayoutNode = { kind: "split", id: "root", axis: "horizontal", ratio: 0.5, first: leaf("A", "a"), second: leaf("B", "b") };

describe("a drag over a maximized pane: outcomes", (): void => {
  it("P2: a commit (a swap) draws no maximize while held or settling, and keeps the tree restored", async (): Promise<void> => {
    const run: Run = newRun(AB, "A", "A");
    currentRun = run;
    restGeometry(AB);
    const { container } = render(<Host initial={AB} run={run} echo />);
    await step(20);
    const from: number = await lift(container, AB, "A");
    await step(20, (): void => pointer(window, "pointermove", 960, 300));
    await step(20, (): void => pointer(window, "pointerup", 960, 300));
    expect(run.changes).toHaveLength(1);
    await step(500);
    expect(run.renders.slice(from).filter((entry) => entry.isMaximized)).toEqual([]);
    expect(run.maximize).toEqual([[null, "input"]]);
    expect(run.host.maximized).toBeNull();
  });

  it("P2: a release over the pane's own place is a cancel: the maximize comes back", async (): Promise<void> => {
    const run: Run = newRun(AB, "A", "A");
    currentRun = run;
    restGeometry(AB);
    const { container } = render(<Host initial={AB} run={run} echo />);
    await step(20);
    await lift(container, AB, "A");
    await step(20, (): void => pointer(window, "pointermove", 200, 300));
    await step(20, (): void => pointer(window, "pointerup", 200, 300));
    await step(400);
    expect(run.changes).toEqual([]);
    expect(run.maximize).toEqual([
      [null, "input"],
      ["A", "input"],
    ]);
    expect(run.latest.get("A")?.isMaximized).toBe(true);
  });

  it('P2: in "preview" drag mode a held pane draws no maximize, and Escape gives it back', async (): Promise<void> => {
    const run: Run = newRun(AB, "A", "A");
    currentRun = run;
    restGeometry(AB);
    const { container } = render(<Host initial={AB} run={run} echo dragMode="preview" />);
    await step(20);
    const from: number = await lift(container, AB, "A");
    expect(run.renders.slice(from).filter((entry) => entry.isMaximized)).toEqual([]);
    expect(run.latest.get("B")?.isHidden).toBe(false);
    await step(20, escape);
    await step(400);
    expect(run.changes).toEqual([]);
    expect(run.maximize).toEqual([
      [null, "input"],
      ["A", "input"],
    ]);
    expect(run.latest.get("A")?.isMaximized).toBe(true);
  });

  it("P3: a host that ignores the restore sees the restored tree while the pane is held and its own maximize after", async (): Promise<void> => {
    // Commit: held and settling restored; once idle the host's value is drawn again.
    const run: Run = newRun(AB, "A", "A");
    currentRun = run;
    restGeometry(AB);
    const view = render(<Host initial={AB} run={run} echo={false} />);
    await step(20);
    await lift(view.container, AB, "A");
    expect(run.latest.get("A")?.isMaximized).toBe(false);
    expect(run.latest.get("B")?.isHidden).toBe(false);
    await step(20, (): void => pointer(window, "pointermove", 960, 300));
    expect(run.latest.get("A")?.isMaximized).toBe(false);
    await step(5, (): void => pointer(window, "pointerup", 960, 300));
    expect(run.changes).toHaveLength(1);
    await step(700);
    expect(run.latest.get("A")?.isMaximized).toBe(true);
    expect(run.maximize).toEqual([[null, "input"]]);
    view.unmount();

    // Cancel: the value it kept is drawn from the settle; nothing more is reported.
    const cancel: Run = newRun(AB, "A", "A");
    currentRun = cancel;
    restGeometry(AB);
    const second = render(<Host initial={AB} run={cancel} echo={false} />);
    await step(20);
    await lift(second.container, AB, "A");
    expect(cancel.latest.get("A")?.isMaximized).toBe(false);
    await step(20, escape);
    expect(cancel.latest.get("A")?.isMaximized).toBe(true);
    await step(400);
    expect(cancel.maximize).toEqual([[null, "input"]]);
    second.unmount();

    // Claim: the host's maximize names a pane that left; the existing stale report follows once its layout lands.
    const claim: Run = newRun(AB, "A", "A");
    currentRun = claim;
    restGeometry(AB);
    const third = render(<Host initial={AB} run={claim} echo={false} hover={HOVER} claimAfterMs={0} />);
    await step(20);
    await lift(third.container, AB, "A");
    await step(20, (): void => pointer(window, "pointermove", HOVER.point.x, HOVER.point.y));
    await step(20, (): void => pointer(window, "pointerup", HOVER.point.x, HOVER.point.y));
    expect(claim.latest.get("B")?.isHidden).toBe(false);
    await step(400);
    expect(claim.maximize).toEqual([
      [null, "input"],
      [null, "stale"],
    ]);
    expect(claim.latest.get("B")?.isHidden).toBe(false);
  });

  it("P4: a press that never passes the threshold keeps the maximize and reports nothing", async (): Promise<void> => {
    const run: Run = newRun(AB, "A", "A");
    currentRun = run;
    GEOMETRY.set("a", { x: 0, y: 0, ...CONTAINER });
    const { container } = render(<Host initial={AB} run={run} echo />);
    await step(20);
    const header: HTMLElement = container.querySelector<HTMLElement>('[data-hpt-leaf="a"] header')!;
    await step(5, (): void => pointer(header, "pointerdown", 500, 20));
    await step(20, (): void => pointer(window, "pointerup", 500, 20));
    await step(100);
    expect(run.maximize).toEqual([]);
    expect(run.latest.get("A")?.isMaximized).toBe(true);
    // B was never shown, so it was never mounted.
    expect(run.latest.get("B")?.isHidden ?? true).toBe(true);
  });
});

/** Mounts `AB` with `A` maximized; an uncontrolled host maximizes it by the pane's own toggle. Returns the render. */
async function mountAB(run: Run, props: { controlled: boolean; strict: boolean; echo?: boolean; dragMode?: TilingDragMode }): Promise<HTMLElement> {
  currentRun = run;
  restGeometry(AB);
  const host: React.ReactElement = <Host initial={AB} run={run} echo={props.echo ?? true} controlled={props.controlled} dragMode={props.dragMode} />;
  const { container } = render(props.strict ? <React.StrictMode>{host}</React.StrictMode> : host);
  await step(20);
  if (!props.controlled) {
    await step(20, (): void => run.latest.get("A")!.onToggleMaximize());
    expect(run.maximize).toEqual([["A", "input"]]);
    run.maximize.length = 0;
  }
  expect(run.latest.get("A")?.isMaximized).toBe(true);
  return container;
}

/** The host lands a layout edit now, as a host does between two frames. */
async function hostEdits(run: Run, edit: (tree: TilingLayoutNode) => TilingLayoutNode): Promise<void> {
  await step(20, (): void => run.host.setLayout!(edit(run.host.layout)));
}

describe("a drag over a maximized pane: the maximized pane is removed while held", (): void => {
  it.each([
    ["a host that holds the maximize", true],
    ["a host that passes no maximize (the renderer holds it)", false],
  ] as const)("V1: %s sees the lift's restore only; the cancel gives back a pane that is gone to nobody", async (_name, controlled): Promise<void> => {
    const run: Run = newRun(AB, "A", "A");
    const container: HTMLElement = await mountAB(run, { controlled, strict: false });
    await lift(container, AB, "A");
    expect(run.maximize).toEqual([[null, "input"]]);
    await hostEdits(run, (tree) => removeLeafTile(tree, "A"));
    await step(400);
    expect(run.maximize).toEqual([[null, "input"]]);
    expect(run.host.maximized).toBeNull();
    expect(run.latest.get("B")?.isHidden).toBe(false);
  });

  it('V3: in "preview" drag mode too', async (): Promise<void> => {
    const run: Run = newRun(AB, "A", "A");
    const container: HTMLElement = await mountAB(run, { controlled: true, strict: false, dragMode: "preview" });
    await lift(container, AB, "A");
    await hostEdits(run, (tree) => removeLeafTile(tree, "A"));
    await step(400);
    expect(run.maximize).toEqual([[null, "input"]]);
  });

  it("V4: a group's maximized tab removed while another tab of the group is held", async (): Promise<void> => {
    // g[M*, S] | B, M maximized: the group's strip stays over a maximized member, and S's tab is pressed.
    const group: TilingLayoutNode = { kind: "group", id: "G", members: [leaf("M", "m"), leaf("S", "s")], activeMemberId: "M" };
    const tree: TilingLayoutNode = { kind: "split", id: "root", axis: "horizontal", ratio: 0.5, first: group, second: leaf("B", "b") };
    const run: Run = newRun(tree, "M", "M");
    currentRun = run;
    restGeometry(tree);
    GEOMETRY.set("m", { x: 0, y: 0, ...CONTAINER });
    GEOMETRY.set("s", { x: 0, y: 0, ...CONTAINER });
    const { container } = render(<Host initial={tree} run={run} echo />);
    await step(20);
    expect(run.latest.get("M")?.isMaximized).toBe(true);
    const tab: HTMLElement | null = container.querySelector<HTMLElement>('[data-group-id="G"] [data-member-index="1"]');
    if (tab == null) throw new Error("no tab for S");
    await step(5, (): void => pointer(tab, "pointerdown", 30, 10));
    restGeometry(tree);
    await step(20, (): void => pointer(window, "pointermove", 400, 300));
    expect(container.querySelector("[data-hpt-lifted]")).not.toBeNull();
    // The held tab lifted the group's maximize.
    expect(run.maximize).toEqual([[null, "input"]]);
    await hostEdits(run, (current) => removeLeafTile(current, "M"));
    await step(20, escape);
    await step(400);
    expect(run.maximize).toEqual([[null, "input"]]);
    expect(run.host.maximized).toBeNull();
  });

  it("G1: StrictMode: a plain cancel gives the maximize back once and reports it once", async (): Promise<void> => {
    for (const controlled of [true, false]) {
      const run: Run = newRun(AB, "A", "A");
      const container: HTMLElement = await mountAB(run, { controlled, strict: true });
      await lift(container, AB, "A");
      await step(20, escape);
      await step(400);
      expect(run.maximize).toEqual([
        [null, "input"],
        ["A", "input"],
      ]);
      expect(run.latest.get("A")?.isMaximized).toBe(true);
      cleanup();
      GEOMETRY.clear();
    }
  });

  it("G2: a host that ignores the restore sees the lift's report and one stale report", async (): Promise<void> => {
    const run: Run = newRun(AB, "A", "A");
    const container: HTMLElement = await mountAB(run, { controlled: true, strict: false, echo: false });
    await lift(container, AB, "A");
    await hostEdits(run, (tree) => removeLeafTile(tree, "A"));
    await step(400);
    expect(run.maximize).toEqual([
      [null, "input"],
      [null, "stale"],
    ]);
  });

  it("G3: a pane removed after the cancel finished was given back, and is reported stale once", async (): Promise<void> => {
    const run: Run = newRun(AB, "A", "A");
    const container: HTMLElement = await mountAB(run, { controlled: true, strict: false });
    await lift(container, AB, "A");
    await step(20, escape);
    await step(400);
    expect(run.maximize).toEqual([
      [null, "input"],
      ["A", "input"],
    ]);
    await hostEdits(run, (tree) => removeLeafTile(tree, "A"));
    await step(100);
    expect(run.maximize).toEqual([
      [null, "input"],
      ["A", "input"],
      [null, "stale"],
    ]);
  });

  it("G4: another pane removed while the maximized one is held: the cancel still gives the maximize back", async (): Promise<void> => {
    const run: Run = newRun(AB, "A", "A");
    const container: HTMLElement = await mountAB(run, { controlled: true, strict: false });
    await lift(container, AB, "A");
    await hostEdits(run, (tree) => removeLeafTile(tree, "B"));
    await step(20, escape);
    await step(400);
    expect(run.maximize).toEqual([
      [null, "input"],
      ["A", "input"],
    ]);
    expect(run.latest.get("A")?.isMaximized).toBe(true);
  });
});
