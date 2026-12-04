/**
 * @jest-environment jsdom
 *
 * A pane the layout holds but the frame does not show (another pane is maximized, it is a group's inactive tab) stays
 * mounted in stable mode, in its own place, hidden by display. It comes back as the same instance (hooks, state, DOM
 * node, scroll offsets), and hiding it moves nothing. A pane never shown is not mounted to be hidden, and a tile that
 * leaves the layout unmounts.
 *
 * Per tile the probe records mounts and unmounts (`useEffect([])`), a `useRef` instance token and a `useState` value
 * the test sets once the pane is first shown. The property runs seeded sequences (mulberry32) of maximize, restore, tab
 * switch, swap, insert, fold into a group, eject, ungroup, group move and tile removal, and checks every committed frame.
 */
import { afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render, type RenderResult } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import {
  insertGroupAdjacent,
  insertLeafAdjacent,
  mergeDraggedLeafIntoTarget,
  removeLeafTile,
  removeMemberFromGroup,
  swapLeafTiles,
  ungroupNode,
} from "../engine/state";
import type {
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMovePlacement,
  TilingRenderTileProps,
  TilingSplitNode,
  TilingTile,
} from "../engine/types";
import { installScrollBoxModel, type ScrollBoxModel } from "./helpers/scroll-box-model";
import { installKeepingMove, type KeepingMoveRecorder } from "./helpers/keeping-move";

beforeAll((): void => {
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof globalScope.ResizeObserver === "undefined") {
    class StubResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    globalScope.ResizeObserver = StubResizeObserver;
  }
});

afterEach((): void => {
  cleanup();
});

// ── Fixtures ────────────────────────────────────────────────────────────────

const TILE_IDS: ReadonlyArray<string> = ["a", "b", "c", "d", "e", "f"];
const TILES: ReadonlyArray<TilingTile> = TILE_IDS.map(
  (id: string): TilingTile => ({ id, title: id, accent: "amber" }),
);

function leaf(tileId: string): TilingLeafNode {
  return { kind: "leaf", id: `leaf-${tileId}`, tileId };
}

function split(
  id: string,
  axis: "horizontal" | "vertical",
  first: TilingLayoutNode,
  second: TilingLayoutNode,
  ratio: number = 0.5,
): TilingSplitNode {
  return { kind: "split", id, axis, ratio, first, second };
}

function group(id: string, tileIds: ReadonlyArray<string>, activeTileId: string): TilingGroupNode {
  return { kind: "group", id, members: tileIds.map(leaf), activeMemberId: `leaf-${activeTileId}` };
}

/** (a / f) | (b / [c d e]) */
function baseLayout(): TilingLayoutNode {
  return split(
    "root",
    "horizontal",
    split("left", "vertical", leaf("a"), leaf("f")),
    split("right", "vertical", leaf("b"), group("g", ["c", "d", "e"], "c")),
  );
}

function leavesOf(node: TilingLayoutNode): TilingLeafNode[] {
  if (node.kind === "leaf") return [node];
  if (node.kind === "group") return [...node.members];
  return [...leavesOf(node.first), ...leavesOf(node.second)];
}

function groupsOf(node: TilingLayoutNode): TilingGroupNode[] {
  if (node.kind === "leaf") return [];
  if (node.kind === "group") return [node];
  return [...groupsOf(node.first), ...groupsOf(node.second)];
}

function withActiveMember(node: TilingLayoutNode, groupId: string, memberId: string): TilingLayoutNode {
  if (node.kind === "leaf") return node;
  if (node.kind === "group") return node.id === groupId ? { ...node, activeMemberId: memberId } : node;
  return { ...node, first: withActiveMember(node.first, groupId, memberId), second: withActiveMember(node.second, groupId, memberId) };
}

function mulberry32(seed: number): () => number {
  let state: number = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t: number = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Probe ───────────────────────────────────────────────────────────────────

interface Probe {
  mounts: number;
  unmounts: number;
  token: object | null;
  counter: number;
  setCounter: ((next: number) => void) | null;
  /** `isHidden` as the pane's last render received it. */
  isHidden?: boolean;
  /** How many times the pane rendered. */
  renders?: number;
  /** `paneWidthPx` as the pane's last render received it. */
  width?: number;
}

function createProbes(ids: ReadonlyArray<string> = TILE_IDS): Map<string, Probe> {
  return new Map<string, Probe>(
    ids.map((id: string): [string, Probe] => [id, { mounts: 0, unmounts: 0, token: null, counter: 0, setCounter: null }]),
  );
}

function ObservedPane({ args, probes }: { args: TilingRenderTileProps; probes: Map<string, Probe> }): React.ReactElement {
  const [token] = React.useState<object>((): object => ({}));
  const [counter, setCounter] = React.useState<number>(0);
  const probe: Probe | undefined = probes.get(args.tile.id);
  // eslint-disable-next-line react-hooks/immutability -- test instrumentation: the probe counts mounts on a shared object
  React.useEffect((): (() => void) => {
    if (probe != null) probe.mounts += 1;
    return (): void => {
      if (probe != null) probe.unmounts += 1;
    };
  }, [probe]);
  if (probe != null) {
    // eslint-disable-next-line react-hooks/immutability -- test instrumentation
    probe.token = token;
    // eslint-disable-next-line react-hooks/immutability -- test instrumentation
    probe.counter = counter;
    // eslint-disable-next-line react-hooks/immutability -- test instrumentation
    probe.setCounter = setCounter;
    // eslint-disable-next-line react-hooks/immutability -- test instrumentation
    probe.isHidden = args.isHidden;
    // eslint-disable-next-line react-hooks/immutability -- test instrumentation
    probe.renders = (probe.renders ?? 0) + 1;
    // eslint-disable-next-line react-hooks/immutability -- test instrumentation
    probe.width = args.paneWidthPx;
  }
  return (
    <article data-leaf-id={args.leafId} data-tile-id={args.tile.id} data-surface="pane" tabIndex={0}>
      <div data-body="" style={{ overflow: "auto" }}>
        <div data-counter={counter}>{String(counter)}</div>
      </div>
    </article>
  );
}

function view(
  layout: TilingLayoutNode,
  maximizedLeafId: string | null,
  probes: Map<string, Probe>,
  tiles: ReadonlyArray<TilingTile> = TILES,
): React.ReactElement {
  return (
    <TilingRenderer
      layout={layout}
      tiles={tiles}
      config={{ gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 }}
      onLayoutChange={(): void => {}}
      paneIdentity="stable"
      maximizedLeafId={maximizedLeafId}
      onMaximizedLeafChange={(): void => {}}
      renderTile={(args: TilingRenderTileProps): React.ReactNode => (
        <ObservedPane key={args.tile.id} args={args} probes={probes} />
      )}
    />
  );
}

function article(container: HTMLElement, tileId: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`article[data-tile-id="${tileId}"]`);
}

/** Shown: no ancestor (inline styles, as the renderer writes them) is `display: none`. */
function isDisplayed(element: Element): boolean {
  for (let at: Element | null = element; at != null; at = at.parentElement) {
    if (at instanceof HTMLElement && at.style.display === "none") return false;
  }
  return true;
}

function wrapperOf(container: HTMLElement, tileId: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`[data-hpt-pane="${tileId}"]`);
}

/**
 * Runs `step` and returns the tiles whose pane wrapper a DOM op moved (inserted, appended or removed, itself or an
 * element holding it): a moved node reloads its iframes and drops focus, even when it lands back where it was.
 */
function panesMovedBy(container: HTMLElement, step: () => void): string[] {
  const moved: Set<string> = new Set<string>();
  const wrappers: HTMLElement[] = Array.from(container.querySelectorAll<HTMLElement>("[data-hpt-pane]"));
  const note = (node: Node): void => {
    for (const wrapper of wrappers) {
      if (node === wrapper || node.contains(wrapper)) moved.add(wrapper.getAttribute("data-hpt-pane") ?? "");
    }
  };
  // The originals, called back with their own `this` below.
  /* eslint-disable @typescript-eslint/unbound-method */
  const insertBefore = Node.prototype.insertBefore;
  const appendChild = Node.prototype.appendChild;
  const removeChild = Node.prototype.removeChild;
  /* eslint-enable @typescript-eslint/unbound-method */
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, child: Node | null): T {
    note(node);
    return insertBefore.call(this, node, child) as T;
  };
  Node.prototype.appendChild = function <T extends Node>(this: Node, node: T): T {
    note(node);
    return appendChild.call(this, node) as T;
  };
  Node.prototype.removeChild = function <T extends Node>(this: Node, node: T): T {
    note(node);
    return removeChild.call(this, node) as T;
  };
  try {
    step();
  } finally {
    Node.prototype.insertBefore = insertBefore;
    Node.prototype.appendChild = appendChild;
    Node.prototype.removeChild = removeChild;
  }
  return [...moved].sort();
}

function withMembers(node: TilingLayoutNode, groupId: string, order: ReadonlyArray<string>): TilingLayoutNode {
  if (node.kind === "leaf") return node;
  if (node.kind === "group") {
    if (node.id !== groupId) return node;
    const byId = new Map(node.members.map((member: TilingLeafNode): [string, TilingLeafNode] => [member.id, member]));
    return { ...node, members: order.map((id: string): TilingLeafNode => byId.get(id) as TilingLeafNode) };
  }
  return { ...node, first: withMembers(node.first, groupId, order), second: withMembers(node.second, groupId, order) };
}

/** The layout with group `groupId` given the id `nextId` (members and active tab kept). */
function withGroupId(node: TilingLayoutNode, groupId: string, nextId: string): TilingLayoutNode {
  if (node.kind === "leaf") return node;
  if (node.kind === "group") return node.id === groupId ? { ...node, id: nextId } : node;
  return { ...node, first: withGroupId(node.first, groupId, nextId), second: withGroupId(node.second, groupId, nextId) };
}

/** A group's member place elements, in document order. */
function memberPlaces(container: HTMLElement, groupId: string): Element[] {
  return Array.from(container.querySelectorAll(`[data-group-id="${groupId}"] [data-hpt-group-member]`));
}

// ── Cases ───────────────────────────────────────────────────────────────────

describe("a pane the layout holds keeps its place, hidden", (): void => {
  it("maximize hides every other pane in its own place; restore shows the same node and state", (): void => {
    const probes: Map<string, Probe> = createProbes();
    const layout: TilingLayoutNode = split("root", "horizontal", leaf("a"), leaf("b"));
    const result: RenderResult = render(view(layout, null, probes));
    const nodeB: HTMLElement | null = article(result.container, "b");
    const parentB: Node | null = wrapperOf(result.container, "b")?.parentNode ?? null;
    act((): void => probes.get("b")?.setCounter?.(7));

    result.rerender(view(layout, "leaf-a", probes));
    expect(article(result.container, "b")).toBe(nodeB);
    expect(wrapperOf(result.container, "b")?.parentNode).toBe(parentB);
    expect(isDisplayed(nodeB!)).toBe(false);
    expect(isDisplayed(article(result.container, "a")!)).toBe(true);

    result.rerender(view(layout, null, probes));
    expect(article(result.container, "b")).toBe(nodeB);
    expect(isDisplayed(nodeB!)).toBe(true);
    expect(probes.get("b")).toMatchObject({ mounts: 1, unmounts: 0, counter: 7 });
  });

  it("a group's inactive tab stays in its own place across a tab switch", (): void => {
    const probes: Map<string, Probe> = createProbes();
    const result: RenderResult = render(view(baseLayout(), null, probes));
    const nodeC: HTMLElement | null = article(result.container, "c");
    const parentC: Node | null = wrapperOf(result.container, "c")?.parentNode ?? null;
    act((): void => probes.get("c")?.setCounter?.(3));

    result.rerender(view(withActiveMember(baseLayout(), "g", "leaf-d"), null, probes));
    expect(wrapperOf(result.container, "c")?.parentNode).toBe(parentC);
    expect(isDisplayed(nodeC!)).toBe(false);

    result.rerender(view(baseLayout(), null, probes));
    expect(article(result.container, "c")).toBe(nodeC);
    expect(probes.get("c")).toMatchObject({ mounts: 1, unmounts: 0, counter: 3 });
  });

  it("a maximized group keeps every tab in its place (the strip kept), the maximized one too", (): void => {
    const probes: Map<string, Probe> = createProbes();
    const layout: TilingLayoutNode = baseLayout();
    const result: RenderResult = render(view(layout, null, probes));
    // Show d once so it is mounted, then come back to c.
    result.rerender(view(withActiveMember(layout, "g", "leaf-d"), null, probes));
    result.rerender(view(layout, null, probes));
    const parentD: Node | null = wrapperOf(result.container, "d")?.parentNode ?? null;
    const parentC: Node | null = wrapperOf(result.container, "c")?.parentNode ?? null;
    const nodeD: HTMLElement | null = article(result.container, "d");

    result.rerender(view(layout, "leaf-c", probes));
    expect(article(result.container, "d")).toBe(nodeD);
    expect(wrapperOf(result.container, "d")?.parentNode).toBe(parentD);
    expect(wrapperOf(result.container, "c")?.parentNode).toBe(parentC);
    expect(isDisplayed(article(result.container, "c")!)).toBe(true);
    expect(isDisplayed(nodeD!)).toBe(false);
    expect(probes.get("d")).toMatchObject({ mounts: 1, unmounts: 0 });
  });

  it("folding a pane into a group keeps both instances: the target too, though it becomes an inactive tab", (): void => {
    const probes: Map<string, Probe> = createProbes();
    const layout: TilingLayoutNode = split("root", "horizontal", leaf("a"), leaf("b"));
    const result: RenderResult = render(view(layout, null, probes));
    const tokens = new Map<string, object | null>(["a", "b"].map((id: string) => [id, probes.get(id)?.token ?? null]));
    act((): void => probes.get("b")?.setCounter?.(5));

    result.rerender(view(mergeDraggedLeafIntoTarget(layout, "leaf-a", "leaf-b"), null, probes));
    for (const id of ["a", "b"]) {
      expect(probes.get(id)).toMatchObject({ mounts: 1, unmounts: 0 });
      expect(probes.get(id)?.token).toBe(tokens.get(id));
    }
    expect(probes.get("b")?.counter).toBe(5);
  });

  it("a pane scrolled before it is hidden reads the same offset when shown again", (): void => {
    const model: ScrollBoxModel = installScrollBoxModel();
    try {
      const probes: Map<string, Probe> = createProbes();
      const layout: TilingLayoutNode = split("root", "horizontal", leaf("a"), leaf("b"));
      const result: RenderResult = render(view(layout, null, probes));
      const bodyB = (): Element => article(result.container, "b")!.querySelector("[data-body]")!;
      const bodyA = (): Element => article(result.container, "a")!.querySelector("[data-body]")!;
      act((): void => model.userScroll(bodyB(), 400));
      result.rerender(view(layout, "leaf-a", probes));
      // The visible neighbour scrolls while b is hidden; unrelated commits follow.
      act((): void => model.userScroll(bodyA(), 120));
      result.rerender(view(layout, "leaf-a", probes));
      result.rerender(view(layout, null, probes));
      expect(model.read(bodyB()).top).toBe(400);
      expect(model.read(bodyA()).top).toBe(120);
    } finally {
      model.uninstall();
    }
  });

  it("a move keeps focus: without the keeping move (Safari) the renderer puts it back; with it, it never left", (): void => {
    for (const keeping of [false, true]) {
      const recorder: KeepingMoveRecorder | null = keeping ? installKeepingMove() : null;
      try {
        const probes: Map<string, Probe> = createProbes();
        const layout: TilingLayoutNode = baseLayout();
        const result: RenderResult = render(view(layout, null, probes));
        const nodeA: HTMLElement = article(result.container, "a") as HTMLElement;
        act((): void => nodeA.focus());
        // A leaf moved to another branch: React deletes its old slot with the pane in it. Without the keeping move the
        // node is removed and inserted, which drops focus to the body (jsdom does too); the renderer puts it back.
        result.rerender(view(insertLeafAdjacent(layout, "leaf-a", "leaf-b", "bottom"), null, probes));
        expect({ keeping, focused: document.activeElement === nodeA }).toEqual({ keeping, focused: true });
        if (recorder != null) {
          expect(recorder.plain).toEqual([]);
        }
        cleanup();
      } finally {
        recorder?.uninstall();
      }
    }
  });

  it("a pane that blurs itself in a commit that moves nothing stays blurred: only a move gets focus put back", (): void => {
    function BlurringPane({ args }: { args: TilingRenderTileProps }): React.ReactElement {
      const ref = React.useRef<HTMLElement | null>(null);
      React.useLayoutEffect((): void => {
        if (args.tile.title === "blur") ref.current?.blur();
      }, [args.tile.title]);
      return <article ref={ref} data-leaf-id={args.leafId} data-tile-id={args.tile.id} tabIndex={0} />;
    }
    const layout: TilingLayoutNode = split("root", "horizontal", leaf("a"), leaf("b"));
    const blurView = (tiles: ReadonlyArray<TilingTile>): React.ReactElement => (
      <TilingRenderer
        layout={layout}
        tiles={tiles}
        config={{ gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 }}
        onLayoutChange={(): void => {}}
        paneIdentity="stable"
        renderTile={(args: TilingRenderTileProps): React.ReactNode => <BlurringPane key={args.tile.id} args={args} />}
      />
    );
    const result: RenderResult = render(blurView(TILES));
    const nodeA: HTMLElement = article(result.container, "a") as HTMLElement;
    act((): void => nodeA.focus());
    result.rerender(blurView(TILES.map((tile: TilingTile): TilingTile => (tile.id === "a" ? { ...tile, title: "blur" } : tile))));
    expect(document.activeElement).not.toBe(nodeA);
  });

  it("a pane that blurs itself while a tile is inserted right after its slot stays blurred: a new neighbour is not a move", (): void => {
    function BlurringPane({ args }: { args: TilingRenderTileProps }): React.ReactElement {
      const ref = React.useRef<HTMLElement | null>(null);
      React.useLayoutEffect((): void => {
        if (args.tile.title === "blur") ref.current?.blur();
      }, [args.tile.title]);
      return <article ref={ref} data-leaf-id={args.leafId} data-tile-id={args.tile.id} tabIndex={0} />;
    }
    const master = (order: ReadonlyArray<string>): TilingLayoutNode => ({
      kind: "split",
      id: "m",
      axis: "horizontal",
      ratio: 0.6,
      layoutMode: "master",
      first: leaf(order[0]),
      second: order.length === 2 ? leaf(order[1]) : split("stack", "vertical", leaf(order[1]), leaf(order[2])),
    });
    const blurView = (layout: TilingLayoutNode, tiles: ReadonlyArray<TilingTile>): React.ReactElement => (
      <TilingRenderer
        layout={layout}
        tiles={tiles}
        config={{ gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 }}
        onLayoutChange={(): void => {}}
        paneIdentity="stable"
        renderTile={(args: TilingRenderTileProps): React.ReactNode => <BlurringPane key={args.tile.id} args={args} />}
      />
    );
    const result: RenderResult = render(blurView(master(["a", "b"]), TILES));
    const nodeA: HTMLElement = article(result.container, "a") as HTMLElement;
    const slotA: Element | null = nodeA.closest("[data-hpt-pane-slot]");
    act((): void => nodeA.focus());
    const blurred: ReadonlyArray<TilingTile> = TILES.map((tile: TilingTile): TilingTile => (tile.id === "a" ? { ...tile, title: "blur" } : tile));
    const nextBefore: Node | null = slotA?.parentElement?.nextSibling ?? null;
    result.rerender(blurView(master(["a", "c", "b"]), blurred));
    // The pane was not moved (same slot, same parents); only the next sibling of an element holding it changed.
    expect(nodeA.closest("[data-hpt-pane-slot]")).toBe(slotA);
    expect(slotA?.parentElement?.nextSibling).not.toBe(nextBefore);
    expect(document.activeElement).not.toBe(nodeA);
  });

  it("with the browser's keeping move, a swap (each slot changes tile) moves both panes kept", (): void => {
    const recorder: KeepingMoveRecorder = installKeepingMove();
    try {
      const probes: Map<string, Probe> = createProbes();
      const layout: TilingLayoutNode = split("root", "horizontal", leaf("a"), leaf("b"));
      const result: RenderResult = render(view(layout, null, probes));
      recorder.watch(Array.from(result.container.querySelectorAll("[data-hpt-pane]")));
      result.rerender(view(swapLeafTiles(layout, "leaf-a", "leaf-b"), null, probes));
      expect(recorder.plain).toEqual([]);
      expect(recorder.kept.length).toBeGreaterThanOrEqual(2);
      expect(probes.get("a")).toMatchObject({ mounts: 1, unmounts: 0 });
      expect(probes.get("b")).toMatchObject({ mounts: 1, unmounts: 0 });
    } finally {
      recorder.uninstall();
    }
  });

  // React never moves the slot that holds a pane: a pane whose slot changes order gets a new slot element, and the
  // renderer's move function takes it there. So it is the renderer, not React, that keeps (or puts back) its focus.
  it("a master-stack reorder that moves a focused pane: a new slot element, the pane moved there by the renderer, focus on the same element, with and without the keeping move", (): void => {
    for (const keeping of [false, true]) {
      const recorder: KeepingMoveRecorder | null = keeping ? installKeepingMove() : null;
      try {
        const probes: Map<string, Probe> = createProbes();
        const master = (order: ReadonlyArray<string>): TilingLayoutNode => ({
          kind: "split",
          id: "m",
          axis: "horizontal",
          ratio: 0.6,
          layoutMode: "master",
          first: leaf(order[0]),
          second: split("stack", "vertical", leaf(order[1]), leaf(order[2])),
        });
        const result: RenderResult = render(view(master(["a", "b", "c"]), null, probes));
        const nodeA: HTMLElement = article(result.container, "a") as HTMLElement;
        act((): void => nodeA.focus());
        const slotA: Element | null = nodeA.closest("[data-hpt-pane-slot]");
        // b and c keep their order, so only a changes place: its slot element is new, b's and c's are not.
        const slotB: Element | null = article(result.container, "b")?.closest("[data-hpt-pane-slot]") ?? null;
        result.rerender(view(master(["b", "c", "a"]), null, probes));
        expect({
          keeping,
          newSlot: nodeA.closest("[data-hpt-pane-slot]") !== slotA,
          oldSlotGone: slotA?.isConnected === false,
          inItsSlot: nodeA.closest("[data-hpt-pane-slot]")?.getAttribute("data-hpt-pane-slot"),
          bSlotKept: article(result.container, "b")?.closest("[data-hpt-pane-slot]") === slotB,
        }).toEqual({ keeping, newSlot: true, oldSlotGone: true, inItsSlot: "a", bSlotKept: true });
        expect({ keeping, focused: document.activeElement === nodeA }).toEqual({ keeping, focused: true });
        cleanup();
      } finally {
        recorder?.uninstall();
      }
    }
  });

  it("a master-stack reorder: React moves no slot that holds a pane; each pane that changes place moves by the keeping move", (): void => {
    const recorder: KeepingMoveRecorder = installKeepingMove();
    try {
      const probes: Map<string, Probe> = createProbes();
      const master = (order: ReadonlyArray<string>): TilingLayoutNode => ({
        kind: "split",
        id: "m",
        axis: "horizontal",
        ratio: 0.6,
        layoutMode: "master",
        first: leaf(order[0]),
        second: split("stack", "vertical", leaf(order[1]), leaf(order[2])),
      });
      const result: RenderResult = render(view(master(["a", "b", "c"]), null, probes));
      recorder.watch(Array.from(result.container.querySelectorAll("[data-hpt-pane]")));
      result.rerender(view(master(["b", "c", "a"]), null, probes));
      // No plain op carried a pane: React placed no slot that holds one.
      expect(recorder.plain).toEqual([]);
      // Only a changed place (b and c keep their order; a goes last): out of its old slot and into its new one.
      expect(new Set(recorder.kept.map((node: Node): string | null => (node as Element).getAttribute("data-hpt-pane")))).toEqual(new Set(["a"]));
      for (const id of ["a", "b", "c"]) {
        expect(probes.get(id)).toMatchObject({ mounts: 1, unmounts: 0 });
      }
    } finally {
      recorder.uninstall();
    }
  });

  it("a renderer nested in a pane: moving the outer pane carries the inner panes whole; the outer rescue never takes them", (): void => {
    const recorder: KeepingMoveRecorder = installKeepingMove();
    try {
      const probes: Map<string, Probe> = createProbes();
      const inner: Map<string, Probe> = createProbes(["x", "y"]);
      const innerTiles: TilingTile[] = ["x", "y"].map((id: string): TilingTile => ({ id, title: id, accent: "amber" }));
      const nestedView = (layout: TilingLayoutNode): React.ReactElement => (
        <TilingRenderer
          layout={layout}
          tiles={TILES}
          config={{ gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 }}
          onLayoutChange={(): void => {}}
          paneIdentity="stable"
          renderTile={(args: TilingRenderTileProps): React.ReactNode =>
            args.tile.id === "a" ? (
              <div key="a" data-leaf-id={args.leafId} data-tile-id="a">
                <TilingRenderer
                  layout={split("inner", "horizontal", leaf("x"), leaf("y"))}
                  tiles={innerTiles}
                  config={{ gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 }}
                  onLayoutChange={(): void => {}}
                  paneIdentity="stable"
                  renderTile={(innerArgs: TilingRenderTileProps): React.ReactNode => (
                    <ObservedPane key={innerArgs.tile.id} args={innerArgs} probes={inner} />
                  )}
                />
              </div>
            ) : (
              <ObservedPane key={args.tile.id} args={args} probes={probes} />
            )
          }
        />
      );
      const layout: TilingLayoutNode = baseLayout();
      const result: RenderResult = render(nestedView(layout));
      const outerA: HTMLElement = result.container.querySelector('[data-hpt-pane="a"]') as HTMLElement;
      const innerWrappers: HTMLElement[] = Array.from(outerA.querySelectorAll<HTMLElement>("[data-hpt-pane]"));
      expect(innerWrappers.map((w: HTMLElement): string => w.getAttribute("data-hpt-pane") ?? "")).toEqual(["x", "y"]);
      const innerParents: Array<Node | null> = innerWrappers.map((w: HTMLElement): Node | null => w.parentNode);
      recorder.watch([outerA, ...innerWrappers]);
      result.rerender(nestedView(insertLeafAdjacent(layout, "leaf-a", "leaf-b", "bottom")));
      expect(recorder.plain).toEqual([]);
      // The inner panes stayed in their own slots, inside the outer pane, which moved whole.
      expect(innerWrappers.map((w: HTMLElement): Node | null => w.parentNode)).toEqual(innerParents);
      expect(innerWrappers.every((w: HTMLElement): boolean => outerA.contains(w))).toBe(true);
      for (const id of ["x", "y"]) {
        expect(inner.get(id)).toMatchObject({ mounts: 1, unmounts: 0 });
      }
    } finally {
      recorder.uninstall();
    }
  });

  it("StrictMode: a layout edit that deletes a pane's slot, and a maximize, keep every pane, each back in its slot", (): void => {
    const recorder: KeepingMoveRecorder = installKeepingMove();
    try {
      const probes: Map<string, Probe> = createProbes();
      const strict = (layout: TilingLayoutNode, maximized: string | null): React.ReactElement => (
        <React.StrictMode>{view(layout, maximized, probes)}</React.StrictMode>
      );
      let layout: TilingLayoutNode = baseLayout();
      const result: RenderResult = render(strict(layout, null));
      recorder.watch(Array.from(result.container.querySelectorAll("[data-hpt-pane]")));
      layout = insertLeafAdjacent(layout, "leaf-a", "leaf-b", "bottom");
      result.rerender(strict(layout, null));
      result.rerender(strict(layout, "leaf-b"));
      result.rerender(strict(layout, null));
      expect(recorder.plain).toEqual([]);
      for (const id of ["a", "b", "c", "f"]) {
        const wrapper: HTMLElement | null = result.container.querySelector(`[data-hpt-pane="${id}"]`);
        expect({ id, inSlot: wrapper?.parentElement?.getAttribute("data-hpt-pane-slot") }).toEqual({ id, inSlot: id });
      }
    } finally {
      recorder.uninstall();
    }
  });

  it("with the browser's keeping move, a layout edit that deletes a pane's slot takes the pane out first: kept", (): void => {
    const recorder: KeepingMoveRecorder = installKeepingMove();
    try {
      const probes: Map<string, Probe> = createProbes();
      let layout: TilingLayoutNode = baseLayout();
      const result: RenderResult = render(view(layout, null, probes));
      recorder.watch(Array.from(result.container.querySelectorAll("[data-hpt-pane]")));
      // A leaf moved to another branch (its old slot goes), a fold into a group, an ungroup, a maximize and back.
      for (const next of [
        (l: TilingLayoutNode): TilingLayoutNode => insertLeafAdjacent(l, "leaf-a", "leaf-b", "bottom"),
        (l: TilingLayoutNode): TilingLayoutNode => mergeDraggedLeafIntoTarget(l, "leaf-f", "leaf-b"),
        (l: TilingLayoutNode): TilingLayoutNode => ungroupNode(l, groupsOf(l)[0]?.id ?? "none"),
      ]) {
        layout = next(layout);
        result.rerender(view(layout, null, probes));
      }
      result.rerender(view(layout, "leaf-b", probes));
      result.rerender(view(layout, null, probes));
      expect(recorder.plain).toEqual([]);
      expect(recorder.kept.length).toBeGreaterThan(0);
      for (const id of ["a", "b", "f"]) {
        expect(probes.get(id)).toMatchObject({ mounts: 1, unmounts: 0 });
      }
    } finally {
      recorder.uninstall();
    }
  });

  it("no leak: a tile removed while hidden unmounts in that commit; a pane never shown is not mounted", (): void => {
    const probes: Map<string, Probe> = createProbes();
    const both: TilingLayoutNode = split("root", "horizontal", leaf("a"), leaf("b"));
    const result: RenderResult = render(view(both, null, probes));
    result.rerender(view(both, "leaf-a", probes));
    result.rerender(view(leaf("a"), "leaf-a", probes));
    expect(article(result.container, "b")).toBeNull();
    expect(probes.get("b")?.unmounts).toBe(1);
    cleanup();

    const lazy: Map<string, Probe> = createProbes();
    const lazyView: RenderResult = render(view(baseLayout(), "leaf-a", lazy));
    for (const id of ["b", "c", "d", "e", "f"]) {
      expect(lazy.get(id)?.mounts).toBe(0);
    }
    // d and e: never the active tab, so never mounted, even once the group is shown.
    lazyView.rerender(view(baseLayout(), null, lazy));
    expect(lazy.get("d")?.mounts).toBe(0);
    expect(lazy.get("c")?.mounts).toBe(1);
  });

  it("uncapped, measured: a 20-tab group with every tab visited holds 20 mounted panes; removing 10 leaves 10", (): void => {
    const ids: string[] = Array.from({ length: 20 }, (_: unknown, index: number): string => `t${index}`);
    const tiles: TilingTile[] = ids.map((id: string): TilingTile => ({ id, title: id, accent: "amber" }));
    const probes: Map<string, Probe> = createProbes(ids);
    const tabs = (active: string, members: ReadonlyArray<string> = ids): TilingLayoutNode =>
      split("root", "horizontal", group("g", members, active), group("h", ["x"], "x"));
    tiles.push({ id: "x", title: "x", accent: "amber" });
    probes.set("x", { mounts: 0, unmounts: 0, token: null, counter: 0, setCounter: null });
    const result: RenderResult = render(view(tabs("t0"), null, probes, tiles));
    for (const id of ids) {
      result.rerender(view(tabs(id), null, probes, tiles));
    }
    const mounted = (): number => ids.filter((id: string): boolean => {
      const probe: Probe | undefined = probes.get(id);
      return probe != null && probe.mounts - probe.unmounts === 1;
    }).length;
    expect(mounted()).toBe(20);
    expect(result.container.querySelectorAll("article").length).toBe(21);
    result.rerender(view(tabs("t0", ids.slice(0, 10)), null, probes, tiles));
    expect(mounted()).toBe(10);
  });

  it("set mode with keep-mounted: a pane hidden by a maximize keeps its instance through a workspace round trip", (): void => {
    const probes: Map<string, Probe> = createProbes();
    const set = (activeId: string) => ({
      workspaces: [
        { id: "one", name: "One", layout: split("one-root", "horizontal", leaf("a"), leaf("b")) },
        { id: "two", name: "Two", layout: split("two-root", "horizontal", leaf("a"), leaf("c")) },
      ],
      activeId,
    });
    const setView = (activeId: string, maximized: string | null): React.ReactElement => (
      <TilingRenderer
        workspaces={set(activeId)}
        onWorkspacesChange={(): void => {}}
        inactiveWorkspaces="keep-mounted"
        tiles={TILES}
        config={{ gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 }}
        paneIdentity="stable"
        maximizedLeafId={maximized}
        onMaximizedLeafChange={(): void => {}}
        renderTile={(args: TilingRenderTileProps): React.ReactNode => (
          <ObservedPane key={args.tile.id} args={args} probes={probes} />
        )}
      />
    );
    const result: RenderResult = render(setView("one", null));
    act((): void => probes.get("b")?.setCounter?.(9));
    const tokenA: object | null = probes.get("a")?.token ?? null;
    result.rerender(setView("one", "leaf-a"));
    result.rerender(setView("two", null));
    result.rerender(setView("one", "leaf-a"));
    result.rerender(setView("one", null));
    expect(probes.get("b")).toMatchObject({ mounts: 1, unmounts: 0, counter: 9 });
    // The tile seated in both workspaces keeps one instance through the switches.
    expect(probes.get("a")).toMatchObject({ mounts: 1, unmounts: 0 });
    expect(probes.get("a")?.token).toBe(tokenA);
  });

  it("StrictMode: maximize and restore keep one instance and its state", (): void => {
    const probes: Map<string, Probe> = createProbes();
    const layout: TilingLayoutNode = split("root", "horizontal", leaf("a"), leaf("b"));
    const strict = (maximized: string | null): React.ReactElement => (
      <React.StrictMode>{view(layout, maximized, probes)}</React.StrictMode>
    );
    const result: RenderResult = render(strict(null));
    const nodeB: HTMLElement | null = article(result.container, "b");
    const before: Probe = { ...probes.get("b")! };
    act((): void => probes.get("b")?.setCounter?.(4));
    result.rerender(strict("leaf-a"));
    result.rerender(strict(null));
    expect(article(result.container, "b")).toBe(nodeB);
    expect(probes.get("b")).toMatchObject({ mounts: before.mounts, unmounts: before.unmounts, counter: 4 });
  });

  it("isHidden is false for a shown pane and true for one hidden by a maximize or a tab, and it is optional in the props", (): void => {
    const probes: Map<string, Probe> = createProbes();
    const result: RenderResult = render(view(baseLayout(), null, probes));
    result.rerender(view(withActiveMember(baseLayout(), "g", "leaf-d"), null, probes));
    expect(probes.get("c")?.isHidden).toBe(true);
    expect(probes.get("d")?.isHidden).toBe(false);
    result.rerender(view(withActiveMember(baseLayout(), "g", "leaf-d"), "leaf-a", probes));
    expect(probes.get("a")?.isHidden).toBe(false);
    for (const id of ["b", "c", "d", "f"]) {
      expect(probes.get(id)?.isHidden).toBe(true);
    }
    // A host that builds the props itself may leave the field out.
    const built: Omit<TilingRenderTileProps, "isHidden"> = {} as TilingRenderTileProps;
    const accepted: TilingRenderTileProps = built as TilingRenderTileProps;
    expect(accepted.isHidden).toBeUndefined();
  });

  it("a hidden pane is not rendered again while what it shows is unchanged: not by a live resize, nor a new renderTile", (): void => {
    // jsdom lays nothing out: give the viewport a size, so a divider move changes the panes' widths.
    const stubbed: Array<[string, PropertyDescriptor | undefined]> = [];
    for (const [name, value] of [["clientWidth", 1000], ["clientHeight", 600]] as const) {
      stubbed.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
      Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: (): number => value });
    }
    try {
      const probes: Map<string, Probe> = createProbes();
      // a | [b c]: b is shown once, then hidden behind c.
      const at = (ratio: number, active: string): TilingLayoutNode =>
        split("root", "horizontal", leaf("a"), group("g", ["b", "c"], active), ratio);
      const result: RenderResult = render(view(at(0.5, "b"), null, probes));
      result.rerender(view(at(0.5, "c"), null, probes));
      const rendersHidden: number = probes.get("b")?.renders ?? 0;
      // A divider dragged: the shown tab's width changes every frame; `view` also hands a new renderTile each time.
      const shownWidths: Set<number | undefined> = new Set();
      for (let frame: number = 0; frame < 20; frame += 1) {
        result.rerender(view(at(0.3 + frame * 0.02, "c"), null, probes));
        shownWidths.add(probes.get("c")?.width);
      }
      expect(shownWidths.size).toBeGreaterThan(10);
      expect(probes.get("b")?.renders).toBe(rendersHidden);
      // A tile payload update reaches it.
      const retitled: TilingTile[] = TILES.map((tile: TilingTile): TilingTile => (tile.id === "b" ? { ...tile, title: "B!" } : tile));
      result.rerender(view(at(0.7, "c"), null, probes, retitled));
      expect(probes.get("b")?.renders).toBe(rendersHidden + 1);
      // Shown again: rendered with what is current, its width included.
      result.rerender(view(at(0.7, "b"), null, probes, retitled));
      expect(probes.get("b")?.isHidden).toBe(false);
      expect(probes.get("b")?.width).toBe(probes.get("c")?.width);
    } finally {
      for (const [name, descriptor] of stubbed) {
        if (descriptor == null) Reflect.deleteProperty(HTMLElement.prototype, name);
        else Object.defineProperty(HTMLElement.prototype, name, descriptor);
      }
    }
  });

  it("reordering a group's tabs moves no pane: neither the shown tab nor the hidden ones", (): void => {
    const probes: Map<string, Probe> = createProbes();
    const result: RenderResult = render(view(baseLayout(), null, probes));
    // Show d and e once, then come back to c: three mounted tabs.
    result.rerender(view(withActiveMember(baseLayout(), "g", "leaf-d"), null, probes));
    result.rerender(view(withActiveMember(baseLayout(), "g", "leaf-e"), null, probes));
    result.rerender(view(baseLayout(), null, probes));
    for (const order of [["leaf-e", "leaf-c", "leaf-d"], ["leaf-d", "leaf-e", "leaf-c"], ["leaf-c", "leaf-d", "leaf-e"]]) {
      const moved: string[] = panesMovedBy(result.container, (): void => {
        result.rerender(view(withMembers(baseLayout(), "g", order), null, probes));
      });
      expect({ order, moved }).toEqual({ order, moved: [] });
    }
    for (const id of ["c", "d", "e"]) {
      expect(probes.get(id)).toMatchObject({ mounts: 1, unmounts: 0 });
    }
  });

  it.each([false, true])(
    "a group whose id changes keeps its member places, after its tabs were reordered: no pane moves, every member place is the element it was (StrictMode: %s)",
    (strictMode: boolean): void => {
      const probes: Map<string, Probe> = createProbes();
      const draw = (layout: TilingLayoutNode): React.ReactElement =>
        strictMode ? <React.StrictMode>{view(layout, null, probes)}</React.StrictMode> : view(layout, null, probes);
      const result: RenderResult = render(draw(baseLayout()));
      result.rerender(draw(withActiveMember(baseLayout(), "g", "leaf-d")));
      result.rerender(draw(withActiveMember(baseLayout(), "g", "leaf-e")));
      result.rerender(draw(baseLayout()));
      // The places were first drawn c, d, e; the tabs now read e, c, d.
      const reordered: TilingLayoutNode = withMembers(baseLayout(), "g", ["leaf-e", "leaf-c", "leaf-d"]);
      result.rerender(draw(reordered));
      const places: Element[] = memberPlaces(result.container, "g");
      expect(places.map((place: Element): string | null => place.getAttribute("data-hpt-group-member"))).toEqual(["leaf-c", "leaf-d", "leaf-e"]);
      const renamed: string[] = panesMovedBy(result.container, (): void => {
        result.rerender(draw(withGroupId(reordered, "g", "g2")));
      });
      expect(renamed).toEqual([]);
      expect(memberPlaces(result.container, "g2")).toEqual(places);
      // A new id and a reorder in the same update.
      const both: string[] = panesMovedBy(result.container, (): void => {
        result.rerender(draw(withGroupId(withMembers(reordered, "g", ["leaf-d", "leaf-e", "leaf-c"]), "g", "g3")));
      });
      expect(both).toEqual([]);
      expect(memberPlaces(result.container, "g3")).toEqual(places);
      for (const id of ["c", "d", "e"]) {
        const probe: Probe | undefined = probes.get(id);
        expect({ id, live: (probe?.mounts ?? 0) - (probe?.unmounts ?? 0) }).toEqual({ id, live: 1 });
      }
    },
  );

  it("two groups in one master-stack: reordering both groups' tabs moves no pane", (): void => {
    const probes: Map<string, Probe> = createProbes();
    const masterOf = (g1: TilingGroupNode, g2: TilingGroupNode): TilingLayoutNode => ({
      ...split("m", "horizontal", g1, split("stack", "vertical", g2, leaf("e"))),
      layoutMode: "master",
    });
    const tabs = (g1: ReadonlyArray<string>, g2: ReadonlyArray<string>, a1: string = "a", a2: string = "c"): TilingLayoutNode =>
      masterOf(group("g1", g1, a1), group("g2", g2, a2));
    const result: RenderResult = render(view(tabs(["a", "b"], ["c", "d"]), null, probes));
    // Every tab shown once: four mounted panes in the groups.
    result.rerender(view(tabs(["a", "b"], ["c", "d"], "b", "d"), null, probes));
    result.rerender(view(tabs(["a", "b"], ["c", "d"]), null, probes));
    for (const [g1, g2] of [
      [["b", "a"], ["d", "c"]],
      [["a", "b"], ["d", "c"]],
      [["b", "a"], ["c", "d"]],
    ] as const) {
      const moved: string[] = panesMovedBy(result.container, (): void => {
        result.rerender(view(tabs(g1, g2), null, probes));
      });
      expect({ g1, g2, moved }).toEqual({ g1, g2, moved: [] });
    }
    for (const id of ["a", "b", "c", "d"]) {
      expect(probes.get(id)).toMatchObject({ mounts: 1, unmounts: 0 });
    }
  });

  it("focus is never left in a hidden pane: a maximize moves it to the maximized pane", (): void => {
    const probes: Map<string, Probe> = createProbes();
    const layout: TilingLayoutNode = split("root", "horizontal", leaf("a"), leaf("b"));
    const result: RenderResult = render(view(layout, null, probes));
    act((): void => article(result.container, "b")!.focus());
    expect(document.activeElement).toBe(article(result.container, "b"));
    result.rerender(view(layout, "leaf-a", probes));
    expect(document.activeElement).toBe(article(result.container, "a"));
  });

  it("focus is never left in a hidden pane: a tab switch moves it to the tab shown in its place", (): void => {
    const probes: Map<string, Probe> = createProbes();
    const result: RenderResult = render(view(baseLayout(), null, probes));
    act((): void => article(result.container, "c")!.focus());
    result.rerender(view(withActiveMember(baseLayout(), "g", "leaf-d"), null, probes));
    expect(document.activeElement).toBe(article(result.container, "d"));
  });

  it("property: one instance while in the layout, and hiding moves nothing (200 seeded runs × 12 steps)", (): void => {
    for (let run: number = 0; run < 200; run += 1) {
      const random: () => number = mulberry32(0x5eed + run);
      const pick = <T,>(items: ReadonlyArray<T>): T => items[Math.floor(random() * items.length)];
      const probes: Map<string, Probe> = createProbes();
      let layout: TilingLayoutNode = baseLayout();
      let maximized: string | null = null;
      const result: RenderResult = render(view(layout, maximized, probes));
      // Tiles first shown in this run, with what was recorded then.
      const seen: Map<string, { node: HTMLElement; token: object | null; counter: number }> = new Map();
      const removed: Set<string> = new Set<string>();
      const record = (): void => {
        for (const leafNode of leavesOf(layout)) {
          const node: HTMLElement | null = article(result.container, leafNode.tileId);
          if (node != null && !seen.has(leafNode.tileId) && isDisplayed(node)) {
            const value: number = 1 + Math.floor(random() * 50);
            act((): void => probes.get(leafNode.tileId)?.setCounter?.(value));
            seen.set(leafNode.tileId, { node, token: probes.get(leafNode.tileId)?.token ?? null, counter: value });
          }
        }
      };
      record();
      for (let step: number = 0; step < 12; step += 1) {
        const leaves: TilingLeafNode[] = leavesOf(layout);
        const groups: TilingGroupNode[] = groupsOf(layout);
        const kind: number = Math.floor(random() * 12);
        let hideOnly: boolean = false;
        let label: string = "";
        if (kind <= 2) {
          maximized = maximized == null ? pick(leaves).id : random() < 0.5 ? null : pick(leaves).id;
          hideOnly = true;
          label = `maximize ${maximized}`;
        } else if (kind === 3 && groups.length > 0) {
          const target: TilingGroupNode = pick(groups);
          layout = withActiveMember(layout, target.id, pick(target.members).id);
          hideOnly = true;
          label = `tab ${target.id}`;
        } else if (kind === 4 && leaves.length >= 2) {
          const [x, y] = [pick(leaves), pick(leaves)];
          layout = swapLeafTiles(layout, x.id, y.id);
          label = `swap ${x.id} ${y.id}`;
        } else if (kind === 5 && leaves.length >= 2) {
          const [x, y] = [pick(leaves), pick(leaves)];
          const placement: TilingMovePlacement = pick(["left", "right", "top", "bottom"] as const);
          layout = insertLeafAdjacent(layout, x.id, y.id, placement);
          label = `insert ${x.id} ${placement} of ${y.id}`;
        } else if (kind === 6 && leaves.length >= 2) {
          const [x, y] = [pick(leaves), pick(leaves)];
          layout = mergeDraggedLeafIntoTarget(layout, x.id, y.id);
          label = `fold ${x.id} into ${y.id}`;
        } else if (kind === 7 && groups.length > 0) {
          const target: TilingGroupNode = pick(groups);
          layout = random() < 0.5 ? removeMemberFromGroup(layout, target.id, pick(target.members).id) : ungroupNode(layout, target.id);
          label = `eject/ungroup ${target.id}`;
        } else if (kind === 8 && groups.length > 0) {
          const target: TilingGroupNode = pick(groups);
          const outside: TilingLeafNode[] = leaves.filter((l: TilingLeafNode): boolean => !target.members.some((m) => m.id === l.id));
          if (outside.length > 0) {
            layout = insertGroupAdjacent(layout, target.id, pick(outside).id, pick(["left", "right", "top", "bottom"] as const));
          }
          label = `move group ${target.id}`;
        } else if (kind === 9 && leaves.length > 3) {
          const gone: TilingLeafNode = pick(leaves);
          layout = removeLeafTile(layout, gone.id);
          removed.add(gone.tileId);
          seen.delete(gone.tileId);
          label = `remove ${gone.id}`;
        } else if (kind === 10 && groups.length > 0) {
          const target: TilingGroupNode = pick(groups);
          const order: string[] = target.members.map((m: TilingLeafNode): string => m.id);
          for (let i: number = order.length - 1; i > 0; i -= 1) {
            const j: number = Math.floor(random() * (i + 1));
            [order[i], order[j]] = [order[j], order[i]];
          }
          layout = withMembers(layout, target.id, order);
          hideOnly = true;
          label = `reorder ${target.id} ${order.join(",")}`;
        } else if (kind === 11 && groups.length > 0) {
          // A new id for a group, its tabs shuffled in the same update half the time: its member places stay.
          const target: TilingGroupNode = pick(groups);
          const order: string[] = target.members.map((m: TilingLeafNode): string => m.id);
          if (random() < 0.5) {
            for (let i: number = order.length - 1; i > 0; i -= 1) {
              const j: number = Math.floor(random() * (i + 1));
              [order[i], order[j]] = [order[j], order[i]];
            }
          }
          const nextId: string = `${target.id}-r${step}`;
          layout = withGroupId(withMembers(layout, target.id, order), target.id, nextId);
          hideOnly = true;
          label = `rename ${target.id} -> ${nextId}, tabs ${order.join(",")}`;
        }
        if (maximized != null && !leavesOf(layout).some((l: TilingLeafNode): boolean => l.id === maximized)) {
          maximized = null;
        }
        const moved: string[] = panesMovedBy(result.container, (): void => {
          result.rerender(view(layout, maximized, probes));
        });
        const where = `run ${run} step ${step} (${label})`;
        for (const [tileId, before] of seen) {
          const probe: Probe | undefined = probes.get(tileId);
          expect({ where, tileId, live: (probe?.mounts ?? 0) - (probe?.unmounts ?? 0), token: probe?.token === before.token, counter: probe?.counter })
            .toEqual({ where, tileId, live: 1, token: true, counter: before.counter });
          expect({ where, tileId, same: article(result.container, tileId) === before.node }).toEqual({ where, tileId, same: true });
          if (hideOnly) {
            // Hiding, showing, maximizing or reordering tabs moves no pane, the maximized one included: no DOM op
            // took its node, not even back in place.
            expect({ where, tileId, moved: moved.includes(tileId) }).toEqual({ where, tileId, moved: false });
          }
          // The prop is the fact, in every committed frame.
          expect({ where, tileId, isHidden: probe?.isHidden === true })
            .toEqual({ where, tileId, isHidden: !isDisplayed(before.node) });
        }
        for (const tileId of removed) {
          const probe: Probe | undefined = probes.get(tileId);
          expect({ where, tileId, live: (probe?.mounts ?? 0) - (probe?.unmounts ?? 0) }).toEqual({ where, tileId, live: 0 });
        }
        record();
        // Never shown, never mounted.
        for (const id of TILE_IDS) {
          if (!seen.has(id) && !removed.has(id)) {
            expect({ where, id, mounts: probes.get(id)?.mounts }).toEqual({ where, id, mounts: 0 });
          }
        }
      }
      cleanup();
    }
  });
});
