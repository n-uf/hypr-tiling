/**
 * @jest-environment jsdom
 *
 * `mountTiling` (`dom/mount-tiling.ts`): a whole tiling on plain elements, with no React anywhere in what it loads. It
 * draws, focuses, resizes, drags, fits, resets and changes its theme with the same element per pane throughout, and
 * `dispose()` leaves nothing on the page, on the window or in the clock.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { createFakeClock, type FakeClock } from "@n-uf/motion/clock";
import { mountTiling, STYLE_ID_ATTRIBUTE, type RenderPane, type TilingMount, type TilingMountOptions } from "../dom";
import type { TilingLayoutNode, TilingLeafNode, TilingSplitNode, TilingThemeId } from "../engine/types";

const VIEWPORT = { left: 10, top: 10, width: 1000, height: 600 };

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: `tile-${id}` });
const split = (id: string, axis: "horizontal" | "vertical", first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis,
  ratio: 0.5,
  first,
  second,
});
/** a | (b over c) */
const LAYOUT: TilingSplitNode = split("root", "horizontal", leaf("a"), split("right", "vertical", leaf("b"), leaf("c")));
const TILES = ["a", "b", "c"].map((id) => ({ id: `tile-${id}`, title: `Pane ${id}` }));

class FakeResizeObserver {
  static readonly live: Set<FakeResizeObserver> = new Set<FakeResizeObserver>();
  constructor(private readonly callback: (entries: ReadonlyArray<unknown>) => void) {}
  observe(): void {
    FakeResizeObserver.live.add(this);
  }
  unobserve(): void {}
  disconnect(): void {
    FakeResizeObserver.live.delete(this);
  }
  fire(): void {
    this.callback([]);
  }
}

let size: { width: number; height: number };
let clock: FakeClock;
let container: HTMLElement;
let captured: Map<number, Element>;
/** Listeners added to the page's targets and not removed, by target and type. */
let listening: string[];
let mounts: TilingMount[];

const nameOf = (target: EventTarget): string => (target === document ? "document" : "element");

beforeEach(() => {
  size = { width: VIEWPORT.width, height: VIEWPORT.height };
  clock = createFakeClock({ now: 1000 });
  captured = new Map<number, Element>();
  listening = [];
  mounts = [];
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = FakeResizeObserver;
  // jsdom lays nothing out: the viewport is where these say, and the panes are where their styles say.
  jest.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => {
    const { left, top } = VIEWPORT;
    return { x: left, y: top, left, top, right: left + size.width, bottom: top + size.height, ...size, toJSON: () => null };
  });
  Object.assign(Element.prototype, {
    setPointerCapture(this: Element, id: number): void {
      captured.set(id, this);
    },
    releasePointerCapture: (id: number): void => void captured.delete(id),
    hasPointerCapture(this: Element, id: number): boolean {
      return captured.get(id) === this;
    },
  });
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with the spy's own `this` below
  const { addEventListener: add, removeEventListener: remove } = EventTarget.prototype;
  jest.spyOn(EventTarget.prototype, "addEventListener").mockImplementation(function (this: EventTarget, type, listener, options) {
    listening.push(`${nameOf(this)}:${type}`);
    add.call(this, type, listener, options);
  });
  jest.spyOn(EventTarget.prototype, "removeEventListener").mockImplementation(function (this: EventTarget, type, listener, options) {
    const at = listening.indexOf(`${nameOf(this)}:${type}`);
    if (at >= 0) listening.splice(at, 1);
    remove.call(this, type, listener, options);
  });
  // The test environment gives the window methods of its own.
  const [addToWindow, removeFromWindow] = [window.addEventListener.bind(window), window.removeEventListener.bind(window)];
  jest.spyOn(window, "addEventListener").mockImplementation((type: string, listener: unknown, options: unknown): void => {
    listening.push(`window:${type}`);
    addToWindow(type, listener as EventListener, options as AddEventListenerOptions);
  });
  jest.spyOn(window, "removeEventListener").mockImplementation((type: string, listener: unknown, options: unknown): void => {
    const at = listening.indexOf(`window:${type}`);
    if (at >= 0) listening.splice(at, 1);
    removeFromWindow(type, listener as EventListener, options as EventListenerOptions);
  });
  container = document.body.appendChild(document.createElement("div"));
});

afterEach(() => {
  for (const mount of mounts) mount.dispose();
  container.remove();
  jest.restoreAllMocks();
  delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
  for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"]) {
    Reflect.deleteProperty(Element.prototype, name);
  }
});

const renderText: RenderPane = (node, slot) => {
  const input = document.createElement("input");
  input.value = `typed in ${node.id}`;
  slot.append(input);
};

function mount(options: Partial<TilingMountOptions> = {}): TilingMount {
  const made = mountTiling(container, { layout: LAYOUT, tiles: TILES, renderPane: renderText, clock, ...options });
  mounts.push(made);
  return made;
}

const pane = (id: string): HTMLElement => container.querySelector<HTMLElement>(`[data-leaf-id="${id}"]`)!;
const panes = (): Record<string, HTMLElement> =>
  Object.fromEntries([...container.querySelectorAll<HTMLElement>("[data-leaf-id]")].map((element) => [element.dataset.leafId, element]));
const grip = (id: string): HTMLElement => pane(id).querySelector<HTMLElement>("[data-hpt-drag-handle]")!;
const bar = (id: string): HTMLElement => container.querySelector<HTMLElement>(`[data-split-id="${id}"]`)!;
const markOpacity = (): string => container.querySelector<HTMLElement>(".hpt-drop-indicator")!.style.opacity;

/** Where an element is drawn once everything has come to rest. */
function boxOf(element: HTMLElement): { x: number; y: number; width: number; height: number } {
  clock.runUntilIdle();
  expect(element.style.transform).toBe("");
  const [x, y, width, height] = [element.style.left, element.style.top, element.style.width, element.style.height].map((value) => Math.round(parseFloat(value)));
  return { x, y, width, height };
}

/** The middle of an element's box, on the page. */
function middleOf(element: HTMLElement): { x: number; y: number } {
  const { x, y, width, height } = boxOf(element);
  return { x: VIEWPORT.left + x + width / 2, y: VIEWPORT.top + y + height / 2 };
}

function pointer(target: EventTarget, type: string, { x, y }: { x: number; y: number }, pointerType = "mouse"): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: pointerType } });
  target.dispatchEvent(event);
}

function press(target: EventTarget, code: string, modifiers: KeyboardEventInit = {}): boolean {
  return !target.dispatchEvent(new KeyboardEvent("keydown", { code, key: code, bubbles: true, cancelable: true, composed: true, ...modifiers }));
}

/** Carry a pane by its title bar over a point, one frame per move, and leave it held there. */
function carry(id: string, to: { x: number; y: number }): void {
  const from = middleOf(pane(id));
  pointer(grip(id), "pointerdown", from);
  pointer(window, "pointermove", { x: from.x + 20, y: from.y });
  clock.frame();
  pointer(window, "pointermove", to);
  clock.frame();
}

describe("mountTiling", () => {
  it("draws the layout: a slot per leaf, filled once, and a bar per divider", () => {
    const filled = jest.fn(renderText);
    const tiling = mount({ renderPane: filled });
    expect(tiling.element.parentElement).toBe(container);
    expect(Object.keys(panes())).toEqual(["a", "b", "c"]);
    expect(filled.mock.calls.map(([node]) => node.id)).toEqual(["a", "b", "c"]);
    expect(pane("a").contains(filled.mock.calls[0][1])).toBe(true);
    expect(pane("a").getAttribute("aria-label")).toBe("Pane a");
    expect(boxOf(pane("a"))).toEqual({ x: 0, y: 0, width: 495, height: 600 });
    expect(boxOf(pane("c"))).toEqual({ x: 505, y: 305, width: 495, height: 295 });
    expect(boxOf(bar("root"))).toEqual({ x: 495, y: 0, width: 10, height: 600 });
    expect(bar("root").getAttribute("role")).toBe("separator");
    expect(bar("root").getAttribute("aria-valuenow")).toBe("50");
  });

  it("paneIdentity stable: the same elements, never moved or filled again, through every change", () => {
    const filled = jest.fn(renderText);
    const tiling = mount({
      renderPane: filled,
      defaultLayout: LAYOUT,
      interaction: { paneTitleBarControls: { collapse: true } },
      fitToContent: { natural: (id) => ({ width: id === "tile-c" ? 200 : 700, height: 100 }) },
    });
    const before = panes();
    const order = [...before.a.parentElement!.children];
    const input = before.a.querySelector("input")!;
    input.value = "still here";
    const steps: ReadonlyArray<() => void> = [
      () => tiling.dispatch({ kind: "focus-pane", leafId: "a" }),
      () => tiling.dispatch({ kind: "focus-direction", direction: "right" }),
      () => tiling.dispatch({ kind: "swap-panes", sourceLeafId: "a", targetLeafId: "b" }),
      () => tiling.dispatch({ kind: "insert-adjacent", sourceLeafId: "a", targetLeafId: "c", placement: "left" }),
      () => tiling.dispatch({ kind: "toggle-split-axis", splitId: tiling.getSnapshot().handles[0].id }),
      () => tiling.dispatch({ kind: "set-collapsed", leafId: "c", collapsed: true }),
      () => tiling.dispatch({ kind: "set-collapsed", leafId: "c", collapsed: false }),
      () => tiling.dispatch({ kind: "group-leaves", leafIds: ["a", "b"] }),
      () => tiling.dispatch({ kind: "group-tab-cycle", groupId: undefined, direction: "next" }),
      () => tiling.dispatch({ kind: "maximize", leafId: "a" }),
      () => tiling.dispatch({ kind: "restore" }),
      () => tiling.dispatch({ kind: "fit-to-content" }),
      () => tiling.dispatch({ kind: "reset-layout" }),
      () => tiling.update({ layout: split("other", "vertical", leaf("c"), split("inner", "horizontal", leaf("b"), leaf("a"))) }),
    ];
    for (const [i, step] of steps.entries()) {
      const { revision } = tiling.getSnapshot();
      step();
      expect([i, tiling.getSnapshot().revision > revision]).toEqual([i, true]);
      clock.runUntilIdle();
      const now = panes();
      for (const id of ["a", "b", "c"]) expect(now[id]).toBe(before[id]);
    }
    expect([...before.a.parentElement!.children].filter((element) => order.includes(element) && element.hasAttribute("data-leaf-id"))).toEqual(
      order.filter((element) => element.hasAttribute("data-leaf-id")),
    );
    expect(before.a.querySelector("input")).toBe(input);
    expect(input.value).toBe("still here");
    expect(filled).toHaveBeenCalledTimes(3);
  });

  it("glides to a new place and comes to rest with no transform and no frame waiting", () => {
    const tiling = mount();
    clock.runUntilIdle();
    tiling.dispatch({ kind: "swap-panes", sourceLeafId: "a", targetLeafId: "b" });
    // Laid out at its new place, still drawn at the old one.
    expect(pane("a").style.left).toBe("505px");
    expect(pane("a").style.transform).toBe("translate(-505px, 0px)");
    expect(clock.runUntilIdle()).toBeGreaterThan(1);
    expect(boxOf(pane("a"))).toEqual({ x: 505, y: 0, width: 495, height: 295 });
    expect(clock.pendingFrames).toBe(0);
  });

  it("goes straight there for a reader who asked for less motion", () => {
    (window as { matchMedia?: unknown }).matchMedia = (query: string) => ({ matches: query.includes("reduce") });
    try {
      const tiling = mount();
      clock.runUntilIdle();
      tiling.dispatch({ kind: "swap-panes", sourceLeafId: "a", targetLeafId: "b" });
      expect(pane("a").style.left).toBe("505px");
      expect(pane("a").style.transform).toBe("");
      expect(pane("a").style.transition).toBe("none");
    } finally {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  });

  it("draws a change the host makes while it fills a pane, and stops where the host takes the tiling down", () => {
    const tiling = mount({
      renderPane: (node) => {
        if (node.id === "d") tiling.dispatch({ kind: "maximize", leafId: "d" });
        if (node.id === "e") tiling.dispose();
      },
    });
    const withPane = (id: string): Partial<TilingMountOptions> => ({ layout: split("top", "vertical", leaf(id), LAYOUT), tiles: [...TILES, { id: `tile-${id}`, title: id }] });
    tiling.update(withPane("d"));
    expect(boxOf(pane("d"))).toEqual({ x: 0, y: 0, width: 1000, height: 600 });
    expect(pane("a").style.visibility).toBe("hidden");
    tiling.update(withPane("e"));
    expect(container.childNodes).toHaveLength(0);
    expect(clock.pendingFrames + clock.pendingTimers).toBe(0);
  });

  it("draws nothing after the host takes the tiling down in the last pane it fills, and clears that pane too", () => {
    const cleared: string[] = [];
    const filled: string[] = [];
    const down = (tileId: string): TilingMount => {
      const tiling = mount({
        renderPane: (node, slot) => {
          filled.push(node.tileId);
          slot.textContent = node.tileId;
          if (node.tileId === tileId) tiling.dispose();
          return () => void cleared.push(node.tileId);
        },
      });
      return tiling;
    };
    const tiles = [...TILES, { id: "tile-e", title: "Pane e" }];

    // A pane that comes, last in reading order, with a divider of its own.
    const coming = down("tile-e");
    coming.update({ layout: split("top", "vertical", LAYOUT, leaf("e")), tiles });
    expect(cleared.sort()).toEqual(["tile-a", "tile-b", "tile-c", "tile-e"]);
    expect(coming.element.querySelector('[data-split-id="root"]')).not.toBeNull();
    expect(coming.element.querySelector('[data-split-id="top"]')).toBeNull();
    expect(coming.element.querySelector('[data-leaf-id="e"]')!.hasAttribute("aria-label")).toBe(false);
    expect(coming.element.textContent).not.toContain("tile-e");

    // A pane that takes another tile.
    cleared.length = 0;
    const refilled = down("tile-e");
    refilled.update({
      layout: split("root", "horizontal", leaf("a"), split("right", "vertical", leaf("b"), { ...leaf("c"), tileId: "tile-e" })),
      tiles: tiles.filter(({ id }) => id !== "tile-c"),
    });
    expect(cleared.sort()).toEqual(["tile-a", "tile-b", "tile-c", "tile-e"]);
    expect(refilled.element.querySelector('[data-leaf-id="c"]')!.getAttribute("aria-label")).toBe("Pane c");
    expect(filled).toHaveLength(8);
    expect(clock.pendingFrames + clock.pendingTimers).toBe(0);
  });

  it("leaves focus on a control inside a pane it focuses, in a shadow root as on the page", () => {
    const shadow = container.attachShadow({ mode: "open" });
    for (const root of [document, shadow]) {
      const within = (root === document ? document.body : shadow).appendChild(document.createElement("div"));
      const tiling = mountTiling(within, { layout: LAYOUT, tiles: TILES, renderPane: renderText, clock });
      mounts.push(tiling);
      const input = within.querySelector<HTMLElement>('[data-leaf-id="b"] input')!;
      // The host picks its own control as soon as it hears of the change, before the pane would take focus.
      tiling.subscribe(() => {
        if (tiling.getSnapshot().focusedLeafId === "b") input.focus();
      });
      tiling.dispatch({ kind: "focus-pane", leafId: "a" });
      expect(root.activeElement).toBe(within.querySelector('[data-leaf-id="a"]'));
      tiling.dispatch({ kind: "focus-pane", leafId: "b" });
      expect(root.activeElement).toBe(input);
      tiling.dispose();
      within.remove();
    }
  });

  it("focuses by press, by key and by document focus", () => {
    const focused: Array<string | null> = [];
    const tiling = mount({ onFocusedLeafChange: (id) => focused.push(id) });
    pointer(pane("a").querySelector("input")!, "pointerdown", { x: 20, y: 60 });
    expect(pane("a").dataset.hptFocused).toBe("true");
    pane("a").focus();
    expect(press(pane("a"), "ArrowRight")).toBe(true);
    expect(document.activeElement).toBe(pane("b"));
    pane("c").querySelector("input")!.focus();
    expect(tiling.getSnapshot().focusedLeafId).toBe("c");
    expect(focused).toEqual(["a", "b", "c"]);
    // With focus nowhere, the keys of a maximized tiling still reach it, and no others.
    (document.activeElement as HTMLElement).blur();
    expect(press(document.body, "ArrowLeft")).toBe(false);
    tiling.dispatch({ kind: "maximize", leafId: "c" });
    expect(press(document.body, "Escape")).toBe(true);
    expect(tiling.getSnapshot().maximizedLeafId).toBeNull();
    // A field keeps its own keys.
    expect(press(pane("c").querySelector("input")!, "ArrowLeft")).toBe(false);
    expect(tiling.getSnapshot().focusedLeafId).toBe("c");
  });

  it("resizes by a divider, under the pointer and by key", () => {
    const layouts: TilingLayoutNode[] = [];
    mount({ onLayoutChange: (next) => layouts.push(next) });
    const at = middleOf(bar("root"));
    pointer(bar("root"), "pointerdown", at);
    expect(captured.get(1)?.hasAttribute("data-hpt-viewport")).toBe(true);
    pointer(window, "pointermove", { x: at.x + 100, y: at.y });
    clock.frame();
    // Held to the pointer: no glide behind it.
    expect(pane("a").style.width).toBe("595px");
    expect(pane("a").style.transform).toBe("");
    pointer(window, "pointerup", { x: at.x + 100, y: at.y });
    expect(captured.size).toBe(0);
    expect(boxOf(pane("b"))).toEqual({ x: 605, y: 0, width: 395, height: 295 });
    expect(layouts).toHaveLength(1);

    expect(press(bar("root"), "ArrowLeft")).toBe(true);
    expect(bar("root").getAttribute("aria-valuenow")).toBe("58");
    expect(press(bar("root"), "ArrowUp")).toBe(false);
    expect(press(bar("root"), "Home")).toBe(true);
    expect(bar("root").getAttribute("aria-valuenow")).toBe(bar("root").getAttribute("aria-valuemin"));
  });

  it("swaps a pane dragged onto another's middle, and splits at its side", () => {
    mount();
    carry("a", middleOf(pane("b")));
    expect(markOpacity()).toBe("1");
    expect(pane("a").classList.contains("hpt-lifted-pane")).toBe(true);
    expect(pane("a").style.transform).not.toBe("");
    pointer(window, "pointerup", { x: 0, y: 0 });
    expect(boxOf(pane("a"))).toEqual({ x: 505, y: 0, width: 495, height: 295 });
    expect(boxOf(pane("b"))).toEqual({ x: 0, y: 0, width: 495, height: 600 });
    expect(markOpacity()).toBe("0");
    expect(captured.size).toBe(0);

    const target = middleOf(pane("b"));
    carry("c", { x: VIEWPORT.left + 12, y: target.y });
    pointer(window, "pointerup", { x: 0, y: 0 });
    expect(boxOf(pane("c")).x).toBe(0);
    expect(boxOf(pane("b")).x).toBeGreaterThan(200);
    expect(boxOf(pane("a")).height).toBe(600);
  });

  it.each<[string, () => void]>([
    ["Escape on the page", () => void press(document.body, "Escape")],
    ["a pointercancel", () => pointer(window, "pointercancel", { x: 0, y: 0 })],
    ["the viewport's lost capture", () => pointer(container.querySelector("[data-hpt-viewport]")!, "lostpointercapture", { x: 0, y: 0 })],
    ["the window's blur", () => void window.dispatchEvent(new Event("blur"))],
    [
      "a hidden page",
      () => {
        jest.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
        document.dispatchEvent(new Event("visibilitychange"));
      },
    ],
  ])("ends a drag at %s and puts the pane back", (_name, end) => {
    const layouts: TilingLayoutNode[] = [];
    const tiling = mount({ onLayoutChange: (next) => layouts.push(next) });
    carry("a", middleOf(pane("b")));
    // A control in a pane that loses its own capture ends nothing.
    pointer(pane("b").querySelector("input")!, "lostpointercapture", { x: 0, y: 0 });
    expect(tiling.getSnapshot().drag).not.toBeNull();
    end();
    expect(tiling.getSnapshot().drag).toBeNull();
    expect(captured.size).toBe(0);
    expect(boxOf(pane("a"))).toEqual({ x: 0, y: 0, width: 495, height: 600 });
    expect(layouts).toEqual([]);
    expect(clock.pendingFrames + clock.pendingTimers).toBe(0);
  });

  it("lifts by the host's own grip with no title bar, and never by a control on it", () => {
    const tiling = mount({
      paneHeader: false,
      renderPane: (_node, slot) => {
        slot.innerHTML = `<div data-hpt-drag-handle><button type="button">x</button><b>title</b></div>`;
      },
    });
    expect(container.querySelector(".hpt-pane-header")).toBeNull();
    const from = middleOf(pane("a"));
    for (const [selector, lifts] of [["button", false], ["b", true]] as const) {
      pointer(pane("a").querySelector(selector)!, "pointerdown", from);
      pointer(window, "pointermove", { x: from.x + 30, y: from.y });
      clock.frame();
      expect(tiling.getSnapshot().drag != null).toBe(lifts);
    }
  });

  it("fits to content and resets", () => {
    const tiling = mount({ defaultLayout: LAYOUT, fitToContent: { natural: (id) => ({ width: id === "tile-a" ? 200 : 700, height: 100 }) } });
    expect(tiling.canRun({ kind: "reset-layout" })).toBe(false);
    tiling.dispatch({ kind: "fit-to-content" });
    expect(boxOf(pane("a")).width).toBeLessThan(300);
    expect(tiling.canRun({ kind: "reset-layout" })).toBe(true);
    tiling.dispatch({ kind: "reset-layout" });
    expect(boxOf(pane("a")).width).toBe(495);
    tiling.update({ fitToContent: undefined });
    expect(tiling.canRun({ kind: "fit-to-content" })).toBe(false);
  });

  it("changes theme, accent, titles and gaps on the same elements", () => {
    const tiling = mount();
    const before = panes();
    expect(tiling.element.dataset.hptTheme).toBe("neon-terminal");
    for (const theme of ["clean-flat", "mosaic", "neon-terminal"] satisfies TilingThemeId[]) {
      tiling.update({ theme, accent: "rose" });
      expect(tiling.element.dataset.hptTheme).toBe(theme);
      expect(tiling.element.dataset.hptAccent).toBe("rose");
    }
    tiling.update({ accent: undefined, config: { gapPx: 16 }, tiles: TILES.map((tile) => ({ ...tile, title: `${tile.title}!`, accent: "amber" })) });
    expect(tiling.element.hasAttribute("data-hpt-accent")).toBe(false);
    expect(pane("a").dataset.hptAccent).toBe("amber");
    expect(pane("a").querySelector(".hpt-pane-title")!.textContent).toBe("Pane a!");
    expect(boxOf(pane("a")).width).toBe(490);
    expect(panes()).toEqual(before);
  });

  it("follows the container's size at once, and draws nothing until it has one", () => {
    size = { width: 0, height: 0 };
    mount();
    expect(pane("a").style.visibility).toBe("hidden");
    size = { width: 500, height: 300 };
    for (const observer of FakeResizeObserver.live) observer.fire();
    expect(pane("a").style.visibility).toBe("visible");
    expect(pane("a").style.width).toBe("245px");
    size = { width: 700, height: 300 };
    for (const observer of FakeResizeObserver.live) observer.fire();
    expect(pane("a").style.width).toBe("345px");
    expect(pane("a").style.transform).toBe("");
  });

  it("opens a folded pane from its spine", () => {
    size = { width: 420, height: 900 };
    const tiling = mount({ focusedLeafId: "a", config: { fold: { minPanePx: 300 } } });
    expect(pane("b").inert).toBe(true);
    container.querySelector<HTMLElement>('[data-hpt-spine="b"]')!.click();
    expect(tiling.getSnapshot().focusedLeafId).toBe("b");
    expect(pane("b").style.visibility).toBe("visible");
    expect(pane("a").style.visibility).toBe("hidden");
  });

  it("takes panes in and out, and refills one whose tile changed", () => {
    const cleared: string[] = [];
    const tiling = mount({
      renderPane: (node, slot) => {
        slot.textContent = node.tileId;
        return () => void cleared.push(node.tileId);
      },
    });
    const a = pane("a");
    tiling.update({
      layout: split("root", "horizontal", { ...leaf("a"), tileId: "tile-d" }, leaf("b")),
      tiles: [TILES[1], { id: "tile-d", title: "Pane d" }],
    });
    expect(cleared.sort()).toEqual(["tile-a", "tile-c"]);
    expect(Object.keys(panes())).toEqual(["a", "b"]);
    expect(pane("a")).toBe(a);
    expect(a.querySelector(".hpt-pane-body")!.textContent).toBe("tile-d");
    tiling.dispose();
    expect(cleared.sort()).toEqual(["tile-a", "tile-b", "tile-c", "tile-d"]);
  });
});

describe("dispose()", () => {
  const styles = (): number => document.querySelectorAll(`style[${STYLE_ID_ATTRIBUTE}]`).length;

  it("leaves no element, listener, observer, style, capture, frame or timer, even mid-drag, and may run twice", () => {
    const layouts: TilingLayoutNode[] = [];
    listening.length = 0;
    const tiling = mount({ onLayoutChange: (next) => layouts.push(next) });
    expect(listening).toEqual(expect.arrayContaining(["window:pointermove", "document:visibilitychange", "element:pointerdown"]));
    expect(styles()).toBe(1);
    expect(FakeResizeObserver.live.size).toBe(1);
    carry("a", middleOf(pane("b")));
    pointer(window, "pointermove", middleOf(pane("c")));
    expect(captured.size).toBe(1);

    tiling.dispose();
    tiling.dispose();
    expect(container.childNodes).toHaveLength(0);
    expect(listening).toEqual([]);
    expect(FakeResizeObserver.live.size).toBe(0);
    expect(styles()).toBe(0);
    expect(captured.size).toBe(0);
    expect(clock.pendingFrames + clock.pendingTimers).toBe(0);
    expect(layouts).toEqual([]);

    const drawn = tiling.getSnapshot();
    expect(drawn.drag).toBeNull();
    tiling.dispatch({ kind: "maximize", leafId: "a" });
    tiling.update({ theme: "mosaic", layout: leaf("a") });
    expect(tiling.canRun({ kind: "maximize", leafId: "a" })).toBe(false);
    expect(tiling.getSnapshot()).toBe(drawn);
    expect(tiling.element.dataset.hptTheme).toBe("neon-terminal");
  });

  it("keeps the sheet while another tiling uses it, puts it in a shadow root of its own, and none where the host has one", () => {
    const first = mount();
    const second = mount();
    first.dispose();
    expect(styles()).toBe(1);
    second.dispose();
    expect(styles()).toBe(0);

    const plain = mount({ injectStyles: false });
    expect(styles()).toBe(0);
    plain.dispose();

    const shadow = container.attachShadow({ mode: "open" });
    const inner = shadow.appendChild(document.createElement("div"));
    const shaded = mountTiling(inner, { layout: LAYOUT, tiles: TILES, renderPane: renderText, clock });
    expect(styles()).toBe(0);
    expect(shadow.querySelectorAll("style")).toHaveLength(1);
    shaded.dispose();
    expect(shadow.querySelectorAll("style")).toHaveLength(0);
  });
});

describe("no React under dom/", () => {
  const SPECIFIER = /(?:from\s*|import\s*\(\s*|import\s+|require\(\s*)["']([^"']+)["']/g;

  it("every module dom/ reaches, type imports included, is the engine's, dom/'s own, or a library with no React in it", () => {
    const root = resolve(__dirname, "..");
    const queue: string[] = readdirSync(join(root, "dom"), { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".ts"))
      .map((name) => join(root, "dom", name));
    const seen: Set<string> = new Set<string>(queue);
    const libraries: Set<string> = new Set<string>();
    for (let file = queue.pop(); file != null; file = queue.pop()) {
      const source = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [, name] of source.matchAll(SPECIFIER)) {
        if (!name.startsWith(".")) {
          libraries.add(name);
          continue;
        }
        const base = resolve(dirname(file), name);
        const found = [`${base}.ts`, join(base, "index.ts")].find((path) => existsSync(path));
        expect(found).toBeDefined();
        if (found == null || seen.has(found)) continue;
        seen.add(found);
        queue.push(found);
      }
    }
    const reached = [...seen].map((path) => relative(root, path));
    expect(reached).toContain("engine/headless/controller.ts");
    expect(reached.filter((path) => !/^(dom|engine)\//.test(path))).toEqual([]);
    expect([...libraries].filter((name) => !/^@n-uf\/(motion|placement)(\/|$)/.test(name))).toEqual([]);
  });

  it("loads no React when a tiling is mounted", () => {
    jest.isolateModules(() => {
      const load = (name: string) => () => {
        throw new Error(`${name} was loaded`);
      };
      jest.doMock("react", load("react"));
      jest.doMock("react-dom", load("react-dom"));
      const { mountTiling: mountAlone } = jest.requireActual<typeof import("../dom")>("../dom");
      const tiling = mountAlone(container, { layout: LAYOUT, tiles: TILES, renderPane: renderText, clock });
      expect(Object.keys(panes())).toHaveLength(3);
      tiling.dispose();
      jest.dontMock("react");
      jest.dontMock("react-dom");
    });
  });
});
