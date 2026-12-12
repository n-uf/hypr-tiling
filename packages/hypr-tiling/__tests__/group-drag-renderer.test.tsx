/**
 * @jest-environment jsdom
 *
 * Dragging a tab group (live mode): the active pane's title bar or the empty
 * part of the group's strip lifts the WHOLE group (it renders as a group while
 * held, the others close its gap) and drops it as the same group; a tab tears
 * off just that pane; a group dropped on another pane's title bar merges into
 * it; Escape or a release at home puts the group back exactly.
 *
 * jsdom has no layout: every leaf wrapper (`[data-hpt-leaf]`, keyed by tile id)
 * reports the rect in `GEOMETRY`; a group tab strip (and its tabs) reports
 * `GEOMETRY["strip"]` (nothing when unset); the viewport is 1000×600.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { resolveTileRect } from "../engine/drag-landing";
import { findGroupContainingLeaf, removeGroupNode, removeLeafTile } from "../engine/state";
import { installKeepingMove, type KeepingMoveRecorder } from "./helpers/keeping-move";
import type {
  TilingExternalDragHover,
  TilingGroupNode,
  TilingInteractionCapabilities,
  TilingLayoutNode,
  TilingLeafNode,
  TilingOnExternalDrop,
  TilingRenderTileProps,
  TilingTile,
} from "../engine/types";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const GEOMETRY: Map<string, Box> = new Map<string, Box>();
const CONTAINER: { width: number; height: number } = { width: 1000, height: 600 };
const STRIP_PX: number = 28;
const NONE: Box = { x: 0, y: 0, width: 0, height: 0 };

function boxOf(element: HTMLElement): Box | null {
  const id: string | null = element.getAttribute("data-hpt-leaf");
  return id == null ? null : (GEOMETRY.get(id) ?? null);
}

function enclosingBox(element: HTMLElement): Box | null {
  if (element.closest("[data-hpt-group-tab-placement]") != null) {
    return GEOMETRY.get("strip") ?? NONE;
  }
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

const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId });
const TILES: ReadonlyArray<TilingTile> = [
  { id: "a", title: "alpha" },
  { id: "b", title: "bravo" },
  { id: "c", title: "charlie" },
];
const CONFIG = { gapPx: 0, minPaneSizePx: 40, handleSizePx: 0 };
const GROUP: TilingGroupNode = { kind: "group", id: "g", members: [leaf("B", "b"), leaf("C", "c")], activeMemberId: "C" };
/** a | g[b, c*] */
const LAYOUT: TilingLayoutNode = { kind: "split", id: "root", axis: "horizontal", ratio: 0.5, first: leaf("A", "a"), second: GROUP };

/** At rest: a on the left, the group on the right (strip on top, c under it). */
function restGeometry(): void {
  GEOMETRY.set("a", { x: 0, y: 0, width: 500, height: 600 });
  GEOMETRY.set("c", { x: 500, y: STRIP_PX, width: 500, height: 600 - STRIP_PX });
  GEOMETRY.set("strip", { x: 500, y: 0, width: 500, height: STRIP_PX });
}

/** The group lifted: a alone fills the viewport. */
function groupLiftedGeometry(): void {
  GEOMETRY.set("a", { x: 0, y: 0, width: 1000, height: 600 });
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A custom tile whose header is a group drop target (as the homepage's). */
function HostTile({ leafId, groupDropTargetRef, onHandlePointerDown, tile }: TilingRenderTileProps): React.ReactElement {
  return (
    <article data-leaf-id={leafId}>
      <header ref={groupDropTargetRef} onPointerDown={onHandlePointerDown}>
        {tile.title}
      </header>
    </article>
  );
}

/**
 * `externalDragHover` + `onClaim`: a host target the pointer is over; the host
 * claims what is handed over and takes it out of its layout (the group whole
 * when the claim hands over a group, `takeGroup`; else just the pane).
 */
function Host({
  onLayoutReported,
  hostTiles = false,
  capabilities,
  externalDragHover,
  onClaim,
  takeGroup = true,
  deferClaim,
  onCommit,
}: {
  onLayoutReported: (next: TilingLayoutNode) => void;
  hostTiles?: boolean;
  capabilities?: TilingInteractionCapabilities;
  externalDragHover?: TilingExternalDragHover | null;
  onClaim?: TilingOnExternalDrop;
  takeGroup?: boolean;
  /** An async host: the claim returns at once and the layout lands only when this is called with its `apply`. */
  deferClaim?: (apply: () => void) => void;
  /** Called after every commit of the renderer (the DOM is as it is then painted). */
  onCommit?: () => void;
}): React.ReactElement {
  const [layout, setLayout] = React.useState<TilingLayoutNode>(LAYOUT);
  // The tiles the host has claimed leave its pool with them.
  const [claimedTileIds, setClaimedTileIds] = React.useState<ReadonlyArray<string>>([]);
  return (
    <React.Profiler id="renderer" onRender={(): void => onCommit?.()}>
    <TilingRenderer
      layout={layout}
      tiles={TILES.filter((tile: TilingTile): boolean => !claimedTileIds.includes(tile.id))}
      config={CONFIG}
      paneIdentity="stable"
      dragPreview="indicator"
      externalDragHover={externalDragHover}
      onExternalDrop={
        onClaim == null
          ? undefined
          : (leafId, targetId, point, hover, subject): void => {
              onClaim(leafId, targetId, point, hover, subject);
              const taken: ReadonlyArray<TilingLeafNode> = takeGroup
                ? subject.members
                : subject.members.filter((member: TilingLeafNode): boolean => member.id === leafId);
              const apply = (): void => {
                setClaimedTileIds((ids) => [...ids, ...taken.map((member: TilingLeafNode): string => member.tileId)]);
                setLayout((current: TilingLayoutNode): TilingLayoutNode =>
                  takeGroup && subject.kind === "group" ? removeGroupNode(current, subject.groupId) : removeLeafTile(current, leafId),
                );
              };
              if (deferClaim != null) {
                deferClaim(apply);
              } else {
                apply();
              }
            }
      }
      interaction={{
        dragRecovery: { enable: false },
        customCursor: false,
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
        ...capabilities,
      }}
      renderTile={hostTiles ? (args: TilingRenderTileProps): React.ReactNode => <HostTile {...args} /> : undefined}
      onLayoutChange={(next: TilingLayoutNode): void => {
        onLayoutReported(next);
        setLayout(next);
      }}
    />
    </React.Profiler>
  );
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

async function moveTo(x: number, y: number): Promise<void> {
  await act(async (): Promise<void> => {
    pointer(window, "pointermove", x, y);
    await wait(20);
  });
}

async function pressOn(element: Element | null, x: number, y: number): Promise<void> {
  if (element == null) {
    throw new Error("nothing to press");
  }
  await act(async (): Promise<void> => {
    pointer(element, "pointerdown", x, y);
    await wait(5);
  });
}

async function release(x: number, y: number): Promise<void> {
  await act(async (): Promise<void> => {
    pointer(window, "pointerup", x, y);
    await wait(20);
  });
}

const header = (container: HTMLElement, tileId: string): Element | null =>
  container.querySelector(`[data-hpt-leaf="${tileId}"] article header`);
const strip = (container: HTMLElement): Element | null =>
  container.querySelector('[data-group-id="g"] [data-hpt-group-tab-placement]');
const tab = (container: HTMLElement, index: number): Element | null =>
  container.querySelector(`[data-group-id="g"] [data-member-index="${index}"]`);
const lifted = (container: HTMLElement): HTMLElement | null => container.querySelector<HTMLElement>("[data-hpt-lifted]");

function indicatorRect(container: HTMLElement): Box | null {
  const indicator: HTMLElement | null = container.querySelector<HTMLElement>("[data-hpt-drop-indicator]");
  if (indicator == null) {
    return null;
  }
  return {
    x: parseFloat(indicator.style.left),
    y: parseFloat(indicator.style.top),
    width: parseFloat(indicator.style.width),
    height: parseFloat(indicator.style.height),
  };
}

function groupOf(node: TilingLayoutNode, groupId: string): TilingGroupNode | null {
  if (node.kind === "group") return node.id === groupId ? node : null;
  if (node.kind === "leaf") return null;
  return groupOf(node.first, groupId) ?? groupOf(node.second, groupId);
}

/** Every leaf's tile id in the tree, in order (a group contributes its members). */
function tileIdsOf(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.tileId];
  if (node.kind === "group") return node.members.map((member: TilingLeafNode): string => member.tileId);
  return [...tileIdsOf(node.first), ...tileIdsOf(node.second)];
}

/** Whether some split has the leaves of tiles `first` and `second` as its two children, in that order. */
function hasSiblings(node: TilingLayoutNode, first: string, second: string): boolean {
  if (node.kind !== "split") return false;
  const isLeafOf = (child: TilingLayoutNode, tileId: string): boolean => child.kind === "leaf" && child.tileId === tileId;
  return (
    (isLeafOf(node.first, first) && isLeafOf(node.second, second)) ||
    hasSiblings(node.first, first, second) ||
    hasSiblings(node.second, first, second)
  );
}

function expectGroupIntact(layout: TilingLayoutNode): void {
  const group: TilingGroupNode | null = groupOf(layout, "g");
  expect(group?.members.map((m: TilingLeafNode): string => m.id)).toEqual(["B", "C"]);
  expect(group?.activeMemberId).toBe("C");
}

describe("group drag — the title bar of a grouped pane moves the whole group", (): void => {
  it("lifts the group (as a group), the others close its gap, and a swap lands it as the same group where the indicator was", async (): Promise<void> => {
    restGeometry();
    const changes: TilingLayoutNode[] = [];
    const { container } = render(<Host onLayoutReported={(next): void => void changes.push(next)} />);
    await pressOn(header(container, "c"), 600, STRIP_PX + 10);
    groupLiftedGeometry();
    await moveTo(640, STRIP_PX + 40);
    const holder: HTMLElement | null = lifted(container);
    expect(holder).not.toBeNull();
    // Held as a group: its strip and its active pane, in the lifted layer.
    expect(holder!.querySelector('[data-group-id="g"] [data-hpt-group-tab-placement]')).not.toBeNull();
    expect(holder!.querySelector('[data-hpt-leaf="c"]')).not.toBeNull();
    expect(holder!.style.width).toBe("500px");
    expect(holder!.style.height).toBe("600px");
    // The tree keeps no copy of it.
    expect(container.querySelectorAll('[data-group-id="g"]')).toHaveLength(1);
    // Over a's centre as laid out at the lift (left of the group's home, off a's band facing the group, which is
    // home): a swap; the indicator marks the whole slot the group lands in.
    await moveTo(250, 300);
    const indicator: Box | null = indicatorRect(container);
    expect(indicator).toEqual({ x: 0, y: 0, width: 500, height: 600 });
    GEOMETRY.set("a", { x: 500, y: 0, width: 500, height: 600 });
    GEOMETRY.set("c", { x: 0, y: STRIP_PX, width: 500, height: 600 - STRIP_PX });
    await release(250, 300);
    expect(changes).toHaveLength(1);
    const next: TilingLayoutNode = changes[0]!;
    expectGroupIntact(next);
    expect(next.kind === "split" && next.first.kind === "group" && next.first.id).toBe("g");
    // Indicator == the slot the group was laid out at.
    expect(resolveTileRect(next, "c", CONTAINER, CONFIG)).toEqual(indicator);
    expect(lifted(container)).toBeNull();
  });

  it("an ungrouped pane still drags alone", async (): Promise<void> => {
    restGeometry();
    const { container } = render(<Host onLayoutReported={(): void => undefined} />);
    await pressOn(header(container, "a"), 100, 20);
    GEOMETRY.set("c", { x: 0, y: STRIP_PX, width: 1000, height: 600 - STRIP_PX });
    await moveTo(140, 60);
    const holder: HTMLElement | null = lifted(container);
    expect(holder).not.toBeNull();
    expect(holder!.querySelector("[data-group-id]")).toBeNull();
    expect(holder!.querySelector('[data-hpt-leaf="a"]')).not.toBeNull();
    await release(140, 60);
  });
});

describe("group drag — with the browser's keeping move", (): void => {
  it("a whole group lifted and swapped: no pane of it (the shown tab or a hidden one) is removed", async (): Promise<void> => {
    const recorder: KeepingMoveRecorder = installKeepingMove();
    try {
      restGeometry();
      const changes: TilingLayoutNode[] = [];
      const { container } = render(<Host onLayoutReported={(next): void => void changes.push(next)} />);
      recorder.watch(Array.from(container.querySelectorAll("[data-hpt-pane]")));
      expect(container.querySelectorAll("[data-hpt-pane]").length).toBeGreaterThan(1);
      await pressOn(header(container, "c"), 600, STRIP_PX + 10);
      groupLiftedGeometry();
      await moveTo(640, STRIP_PX + 40);
      expect(lifted(container)).not.toBeNull();
      // a's centre at the lift: a swap (a's band facing the group is home).
      await moveTo(250, 300);
      GEOMETRY.set("a", { x: 500, y: 0, width: 500, height: 600 });
      GEOMETRY.set("c", { x: 0, y: STRIP_PX, width: 500, height: 600 - STRIP_PX });
      await release(250, 300);
      expect(changes).toHaveLength(1);
      expect(recorder.plain).toEqual([]);
      expect(recorder.kept.length).toBeGreaterThan(0);
    } finally {
      recorder.uninstall();
    }
  });
});

describe("group drag — the empty part of the tab strip", (): void => {
  it("lifts the whole group; a release at home puts it back exactly", async (): Promise<void> => {
    restGeometry();
    const changes: TilingLayoutNode[] = [];
    const { container } = render(<Host onLayoutReported={(next): void => void changes.push(next)} />);
    await pressOn(strip(container), 900, 10);
    groupLiftedGeometry();
    await moveTo(910, 40);
    expect(lifted(container)?.querySelector('[data-group-id="g"]')).not.toBeNull();
    await release(910, 40);
    expect(changes).toHaveLength(0);
    expect(lifted(container)).toBeNull();
    expect(container.querySelector('[data-group-id="g"] [data-member-index="1"]')).not.toBeNull();
  });

  it("Escape from anywhere puts the group back exactly", async (): Promise<void> => {
    restGeometry();
    const changes: TilingLayoutNode[] = [];
    const { container } = render(<Host onLayoutReported={(next): void => void changes.push(next)} />);
    await pressOn(strip(container), 900, 10);
    groupLiftedGeometry();
    await moveTo(300, 300);
    expect(lifted(container)).not.toBeNull();
    await act(async (): Promise<void> => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      await wait(20);
    });
    await release(300, 300);
    expect(changes).toHaveLength(0);
    expect(lifted(container)).toBeNull();
    expect(container.querySelectorAll('[data-group-id="g"] [role="tab"]')).toHaveLength(2);
  });
});

describe("group drag — a tab tears off one pane", (): void => {
  it("a click on a tab only switches tabs", async (): Promise<void> => {
    restGeometry();
    const changes: TilingLayoutNode[] = [];
    const { container } = render(<Host onLayoutReported={(next): void => void changes.push(next)} />);
    await pressOn(tab(container, 0), 530, 10);
    await moveTo(532, 11);
    expect(lifted(container)).toBeNull();
    await release(532, 11);
    await act(async (): Promise<void> => {
      (tab(container, 0) as HTMLElement).click();
      await wait(10);
    });
    expect(changes.at(-1) != null && groupOf(changes.at(-1)!, "g")?.activeMemberId).toBe("B");
    expect(changes.at(-1) != null && groupOf(changes.at(-1)!, "g")?.members).toHaveLength(2);
  });

  it("dragging a tab detaches just that pane; with one pane left the group becomes that pane", async (): Promise<void> => {
    restGeometry();
    const changes: TilingLayoutNode[] = [];
    const { container } = render(<Host onLayoutReported={(next): void => void changes.push(next)} />);
    await pressOn(tab(container, 0), 530, 10);
    // b out: the group is c alone (a bare leaf, the library's rule for a group of one).
    GEOMETRY.set("c", { x: 500, y: 0, width: 500, height: 600 });
    await moveTo(400, 300);
    const holder: HTMLElement | null = lifted(container);
    expect(holder).not.toBeNull();
    expect(holder!.querySelector("[data-group-id]")).toBeNull();
    expect(holder!.querySelector('[data-hpt-leaf="b"]')).not.toBeNull();
    // Onto a's left edge: b goes beside a.
    await moveTo(20, 300);
    await release(20, 300);
    expect(changes).toHaveLength(1);
    const next: TilingLayoutNode = changes[0]!;
    expect(groupOf(next, "g")).toBeNull();
    expect(findGroupContainingLeaf(next, "B")).toBeNull();
    expect(findGroupContainingLeaf(next, "C")).toBeNull();
    // No pane lost or duplicated, and b sits beside a, on its left.
    expect([...tileIdsOf(next)].sort()).toEqual(["a", "b", "c"]);
    expect(hasSiblings(next, "b", "a")).toBe(true);
  });
});

describe("group drag — a group dropped on another pane's title bar merges", (): void => {
  it("all its panes join as tabs; its active tab becomes the active tab", async (): Promise<void> => {
    restGeometry();
    const changes: TilingLayoutNode[] = [];
    const { container } = render(<Host onLayoutReported={(next): void => void changes.push(next)} hostTiles />);
    await pressOn(header(container, "c"), 600, STRIP_PX + 10);
    groupLiftedGeometry();
    await moveTo(300, 200);
    await release(300, 200);
    expect(changes).toHaveLength(1);
    const merged: TilingGroupNode | null = findGroupContainingLeaf(changes[0]!, "A");
    expect(merged?.members.map((m: TilingLeafNode): string => m.id)).toEqual(["A", "B", "C"]);
    expect(merged?.activeMemberId).toBe("C");
  });
});

describe("group drag — the strip only claims presses it can use", (): void => {
  /** A press with the given device and button on `element`; returns what an ancestor (the body) saw. */
  async function press(element: Element | null, pointerType: "mouse" | "touch", button: number): Promise<number> {
    if (element == null) {
      throw new Error("nothing to press");
    }
    let seen: number = 0;
    const spy = (): void => {
      seen += 1;
    };
    document.body.addEventListener("pointerdown", spy);
    await act(async (): Promise<void> => {
      element.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType,
          button,
          buttons: 1,
          clientX: 530,
          clientY: 10,
        }),
      );
      await wait(5);
    });
    document.body.removeEventListener("pointerdown", spy);
    // Put any armed press away.
    await release(530, 10);
    return seen;
  }

  // jsdom leaves a property it does not know unset (undefined) rather than "".
  const touchAction = (container: HTMLElement): string => (strip(container) as HTMLElement).style.touchAction ?? "";

  it("rearrange off: the strip keeps the page's touch scrolling and lets every press reach its ancestors", async (): Promise<void> => {
    restGeometry();
    const { container } = render(
      <Host onLayoutReported={(): void => undefined} capabilities={{ rearrange: false }} />,
    );
    expect(touchAction(container)).toBe("");
    expect(await press(tab(container, 0), "mouse", 0)).toBe(1);
    expect(await press(strip(container), "touch", 0)).toBe(1);
    expect(lifted(container)).toBeNull();
  });

  it("touch drag off: no touch-action on the strip and a touch on a tab reaches ancestors; a mouse press still tears off", async (): Promise<void> => {
    restGeometry();
    const { container } = render(
      <Host onLayoutReported={(): void => undefined} capabilities={{ touchDrag: { enable: false } }} />,
    );
    expect(touchAction(container)).toBe("");
    expect(await press(tab(container, 0), "touch", 0)).toBe(1);
    // The mouse path is untouched: its press on a tab begins the drag and stops there.
    expect(await press(tab(container, 0), "mouse", 0)).toBe(0);
  });

  it("drag on: the strip blocks touch panning, a primary press on a tab stays with the strip, another button travels on", async (): Promise<void> => {
    restGeometry();
    const { container } = render(<Host onLayoutReported={(): void => undefined} />);
    expect(touchAction(container)).toBe("pinch-zoom");
    expect(await press(tab(container, 0), "mouse", 0)).toBe(0);
    expect(await press(tab(container, 0), "mouse", 2)).toBe(1);
    expect(lifted(container)).toBeNull();
  });
});

describe("group drag — a host claim hands over the whole group", (): void => {
  const HOVER: TilingExternalDragHover = { targetId: "chat", point: { x: 320, y: 24 } };

  it("passes every member, in tab order, and the group leaves the layout with the claim", async (): Promise<void> => {
    restGeometry();
    const changes: TilingLayoutNode[] = [];
    const claimed = jest.fn<TilingOnExternalDrop>();
    const { container } = render(
      <Host onLayoutReported={(next): void => void changes.push(next)} externalDragHover={HOVER} onClaim={claimed} />,
    );
    await pressOn(header(container, "c"), 600, STRIP_PX + 10);
    groupLiftedGeometry();
    await moveTo(320, 24);
    await release(320, 24);
    expect(claimed).toHaveBeenCalledTimes(1);
    const [leafId, targetId, point, hover, subject] = claimed.mock.calls[0]!;
    // The existing arguments are as before: the active pane's leaf, the target, the point and the hover.
    expect([leafId, targetId, point, hover]).toEqual(["C", "chat", { x: 320, y: 24 }, HOVER]);
    expect(subject.kind).toBe("group");
    expect(subject.groupId).toBe("g");
    expect(subject.activeLeafId).toBe("C");
    expect(subject.members.map((member: TilingLeafNode): string => member.id)).toEqual(["B", "C"]);
    expect(subject.members.map((member: TilingLeafNode): string => member.tileId)).toEqual(["b", "c"]);
    // The host took the group; the renderer reported no layout of its own and no pane of the group is left.
    expect(changes).toHaveLength(0);
    expect(lifted(container)).toBeNull();
    await act(async (): Promise<void> => {
      await wait(50);
    });
    expect(container.querySelector('[data-group-id="g"]')).toBeNull();
    expect(container.querySelector('[data-hpt-leaf="b"]')).toBeNull();
    expect(container.querySelector('[data-hpt-leaf="c"]')).toBeNull();
    expect(container.querySelector('[data-hpt-leaf="a"]')).not.toBeNull();
  });

  it("while an async host's claim settles (its layout not landed yet) the whole group is shown gone, not just its active pane", async (): Promise<void> => {
    restGeometry();
    let apply: (() => void) | null = null;
    const claimed = jest.fn<TilingOnExternalDrop>();
    // What each commit paints of the group's members (b, c) and of alpha.
    const trace: string[] = [];
    const paint = (): string =>
      ["b", "c", "a"].map((id: string): string => (document.querySelector(`[data-hpt-leaf="${id}"]`) == null ? "-" : id)).join("");
    const { container } = render(
      <Host
        onLayoutReported={(): void => undefined}
        externalDragHover={HOVER}
        onClaim={claimed}
        deferClaim={(next): void => {
          apply = next;
        }}
        onCommit={(): void => void trace.push(paint())}
      />,
    );
    await pressOn(header(container, "c"), 600, STRIP_PX + 10);
    groupLiftedGeometry();
    await moveTo(320, 24);
    trace.length = 0;
    // Release without letting any timer run: the claim has been made, the host's layout has not landed.
    await act(async (): Promise<void> => {
      pointer(window, "pointerup", 320, 24);
    });
    expect(claimed).toHaveBeenCalledTimes(1);
    expect(apply).not.toBeNull();
    expect(lifted(container)).toBeNull();
    // The commit that settles the claim shows the whole group gone: neither the claimed pane
    // nor its mate is in the display; the others stay.
    expect(trace[0]).toBe("--a");
    // Once the host's layout lands nothing of the group is left either.
    await act(async (): Promise<void> => {
      apply!();
      await wait(50);
    });
    expect(trace.at(-1)).toBe("--a");
    expect(container.querySelector('[data-group-id="g"]')).toBeNull();
    expect(container.querySelector('[data-hpt-leaf="b"]')).toBeNull();
    expect(container.querySelector('[data-hpt-leaf="c"]')).toBeNull();
  });

  it("a torn-off tab hands over just that pane", async (): Promise<void> => {
    restGeometry();
    const claimed = jest.fn<TilingOnExternalDrop>();
    const { container } = render(
      <Host onLayoutReported={(): void => undefined} externalDragHover={HOVER} onClaim={claimed} takeGroup={false} />,
    );
    await pressOn(tab(container, 0), 530, 10);
    GEOMETRY.set("c", { x: 500, y: 0, width: 500, height: 600 });
    await moveTo(320, 24);
    await release(320, 24);
    expect(claimed).toHaveBeenCalledTimes(1);
    const [leafId, , , , subject] = claimed.mock.calls[0]!;
    expect(leafId).toBe("B");
    expect(subject.kind).toBe("pane");
    expect(subject.groupId).toBeNull();
    expect(subject.members.map((member: TilingLeafNode): string => member.id)).toEqual(["B"]);
    // The group keeps its other pane.
    await act(async (): Promise<void> => {
      await wait(50);
    });
    expect(container.querySelector('[data-hpt-leaf="c"]')).not.toBeNull();
    expect(container.querySelector('[data-hpt-leaf="b"]')).toBeNull();
  });

  it("a host that declines leaves the group where it was", async (): Promise<void> => {
    restGeometry();
    const changes: TilingLayoutNode[] = [];
    const { container } = render(
      <TilingRenderer
        layout={LAYOUT}
        tiles={TILES}
        config={CONFIG}
        paneIdentity="stable"
        dragPreview="indicator"
        externalDragHover={HOVER}
        onExternalDrop={(): boolean => false}
        interaction={{
          dragRecovery: { enable: false },
          customCursor: false,
          paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
        }}
        onLayoutChange={(next: TilingLayoutNode): void => void changes.push(next)}
      />,
    );
    await pressOn(header(container, "c"), 600, STRIP_PX + 10);
    groupLiftedGeometry();
    // Lifted, but never out of its own place: the declined release cancels.
    await moveTo(610, 60);
    await release(610, 60);
    expect(changes).toHaveLength(0);
    expect(lifted(container)).toBeNull();
    expect(container.querySelectorAll('[data-group-id="g"] [role="tab"]')).toHaveLength(2);
  });
});
