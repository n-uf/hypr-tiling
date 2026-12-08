/**
 * @jest-environment jsdom
 *
 * A pane that comes up short says so, once: an expand that opens a pane under its least size, or is refused (the stored
 * layout gives the pane no more than its title bar and nothing can be spared), calls `onPaneShort` once per request,
 * for the one pane it names, on every expand path (the
 * title-bar control, a key, a `dispatch`, the divider between two collapsed panes), and the words show at that pane's
 * title bar in the one `role="status"` element. An expand that gets its least size reports nothing. `paneShortLabel`
 * replaces the words, or (returning null) shows none; the event fires either way. The drop's half is
 * pane-short-drop-renderer.test.tsx.
 *
 * jsdom has no layout: the viewport's size is `VIEWPORT`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TILING_PANE_SHORT_MESSAGE_MS } from "../engine/pane-short";
import { findLeafById, readLeafNodeIds, setLeafCollapsed } from "../engine/state";
import type {
  TilingCommandHandle,
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneShortEvent,
  TilingTile,
} from "../engine/types";
import { TilingRenderer } from "../react/tiling-renderer";

const VIEWPORT: { width: number; height: number } = { width: 400, height: 250 };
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
  originals.push(["getBoundingClientRect", Object.getOwnPropertyDescriptor(HTMLElement.prototype, "getBoundingClientRect")]);
  Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value: (): DOMRect => new DOMRect(0, 0, VIEWPORT.width, VIEWPORT.height),
  });
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown; PointerEvent?: unknown };
  if (typeof globalScope.PointerEvent === "undefined") {
    class StubPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      readonly isPrimary: boolean;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
        this.pointerType = init.pointerType ?? "mouse";
        this.isPrimary = init.isPrimary ?? true;
      }
    }
    globalScope.PointerEvent = StubPointerEvent;
  }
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
  jest.useRealTimers();
  VIEWPORT.width = 400;
  VIEWPORT.height = 250;
});

const BAR = 28;
const CONFIG: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 96, collapsedExtentPx: BAR };
const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const TILES: ReadonlyArray<TilingTile> = [
  { id: "A", title: "Logs", rows: ["A body"] },
  { id: "B", title: "Editor", rows: ["B body"] },
  { id: "C", title: "", rows: ["C body"] },
  { id: "X", title: "Left", rows: ["X body"] },
  { id: "Y", title: "Right", rows: ["Y body"] },
];

/** A (collapsed to its title bar) over B over C: at 250 px A opens cramped, at 210 it stays collapsed, at 600 it gets its least size. */
const STACK: TilingLayoutNode = setLeafCollapsed(
  { kind: "split", id: "s0", axis: "vertical", ratio: 1 / 3, first: leaf("A"), second: { kind: "split", id: "s1", axis: "vertical", ratio: 0.5, first: leaf("B"), second: leaf("C") } },
  "A",
  true,
  BAR,
);
/** C (untitled) collapsed instead of A. */
const STACK_C: TilingLayoutNode = setLeafCollapsed(
  { kind: "split", id: "s0", axis: "vertical", ratio: 2 / 3, first: { kind: "split", id: "s1", axis: "vertical", ratio: 0.5, first: leaf("A"), second: leaf("B") }, second: leaf("C") },
  "C",
  true,
  BAR,
);
/**
 * A (collapsed) over (B over C) with A's divider at 5 %: at 70 px the stored layout gives A 14, no more than its bar, and
 * B and C 28 each, owed what they have: nothing to spare, so the expand is refused and A stays collapsed.
 */
const STACK_TIGHT: TilingLayoutNode = setLeafCollapsed(
  { kind: "split", id: "s0", axis: "vertical", ratio: 0.05, first: leaf("A"), second: { kind: "split", id: "s1", axis: "vertical", ratio: 0.5, first: leaf("B"), second: leaf("C") } },
  "A",
  true,
  BAR,
);
/** The same with the untitled C collapsed at the end instead of A at the start. */
const STACK_C_TIGHT: TilingLayoutNode = setLeafCollapsed(
  { kind: "split", id: "s0", axis: "vertical", ratio: 0.95, first: { kind: "split", id: "s1", axis: "vertical", ratio: 0.5, first: leaf("A"), second: leaf("B") }, second: leaf("C") },
  "C",
  true,
  BAR,
);
/** B over (X beside Y), X and Y collapsed along the width. */
const VOID: TilingLayoutNode = setLeafCollapsed(
  setLeafCollapsed(
    { kind: "split", id: "root", axis: "vertical", ratio: 0.9, first: leaf("B"), second: { kind: "split", id: "pair", axis: "horizontal", ratio: 0.5, first: leaf("X"), second: leaf("Y") } },
    "X",
    true,
    BAR,
  ),
  "Y",
  true,
  BAR,
);

/** VOID with leaf ids that are not their tile ids (lx shows X, ly shows Y), so an event names the leaf, found by tile. */
const VOID_IDS: TilingLayoutNode = setLeafCollapsed(
  setLeafCollapsed(
    {
      kind: "split",
      id: "root",
      axis: "vertical",
      ratio: 0.9,
      first: leaf("B"),
      second: { kind: "split", id: "pair", axis: "horizontal", ratio: 0.5, first: { kind: "leaf", id: "lx", tileId: "X" }, second: { kind: "leaf", id: "ly", tileId: "Y" } },
    },
    "lx",
    true,
    BAR,
  ),
  "ly",
  true,
  BAR,
);

const EXPAND_CHORD = { code: "KeyE", alt: true };
const INTERACTION: TilingInteractionCapabilities = {
  dragRecovery: { enable: false },
  customCursor: false,
  paneTitleBarControls: { collapse: true },
  paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
  keyBindings: { bindings: [{ chord: EXPAND_CHORD, command: { kind: "set-collapsed", leafId: "A", collapsed: false } }] },
};

interface Mounted {
  readonly container: HTMLElement;
  readonly events: TilingPaneShortEvent[];
  readonly committed: TilingLayoutNode[];
  readonly handle: () => TilingCommandHandle;
}

function mount(
  layout: TilingLayoutNode,
  props: { paneShortLabel?: (event: TilingPaneShortEvent, title: string | null) => string | null } = {},
): Mounted {
  const events: TilingPaneShortEvent[] = [];
  const committed: TilingLayoutNode[] = [];
  const ref = React.createRef<TilingCommandHandle>();
  // Only the layout's own tiles: the renderer seats every tile it is given.
  const own: ReadonlySet<string> = new Set(readLeafNodeIds(layout).map((id: string): string => findLeafById(layout, id)!.tileId));
  const { container } = render(
    <TilingRenderer
      ref={ref}
      layout={layout}
      tiles={TILES.filter((tile: TilingTile): boolean => own.has(tile.id))}
      config={CONFIG}
      interaction={INTERACTION}
      onLayoutChange={(next: TilingLayoutNode): void => {
        committed.push(next);
      }}
      onPaneShort={(event: TilingPaneShortEvent): void => {
        events.push(event);
      }}
      {...props}
    />,
  );
  return { container, events, committed, handle: (): TilingCommandHandle => ref.current! };
}

const status = (root: HTMLElement): HTMLElement => {
  const elements: HTMLElement[] = Array.from(root.querySelectorAll<HTMLElement>('[role="status"]'));
  expect(elements).toHaveLength(1);
  // The live region itself is never hidden, or a reader would miss the words put in it; only its card comes and goes.
  expect([elements[0]!.style.visibility, elements[0]!.style.display]).toEqual(["", ""]);
  return elements[0]!;
};
/** The words shown, or null where the status element holds no card. */
const shown = (root: HTMLElement): string | null => {
  const element: HTMLElement = status(root);
  return element.childNodes.length === 0 ? null : element.textContent;
};
const pressExpand = (root: HTMLElement, leafId: string): void => {
  const button: HTMLElement | null = root.querySelector<HTMLElement>(`[aria-label="expand pane ${leafId}"]`);
  if (button == null) throw new Error(`no expand control for ${leafId}`);
  act((): void => {
    fireEvent.pointerDown(button, { pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0 });
    fireEvent.click(button);
  });
};
const pressKey = (root: HTMLElement): void => {
  const pane: HTMLElement | null = root.querySelector<HTMLElement>("[data-hpt-leaf] article") ?? root.querySelector<HTMLElement>("[tabindex]");
  act((): void => {
    pane?.focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { code: EXPAND_CHORD.code, key: "e", altKey: true });
  });
};
const separator = (root: HTMLElement, splitId: string): HTMLElement => {
  const element: HTMLElement | null = root.querySelector<HTMLElement>(`[role="separator"][aria-label*="split ${splitId}"]`);
  if (element == null) throw new Error(`no resize separator for ${splitId}`);
  return element;
};

describe("A pane that comes up short says so, once", () => {
  it("the title-bar control: a pane that opens cramped reports once (applied), and the words sit on that pane", () => {
    const { container, events, committed } = mount(STACK);
    pressExpand(container, "A");
    expect(findLeafById(committed[committed.length - 1]!, "A")?.collapsed).not.toBe(true);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ cause: "expand", leafId: "A", applied: true, short: { code: "fit", pane: "A", dimension: "height", needs: 96 } });
    expect(events[0]!.short.gets).toBeLessThan(96);
    expect(shown(container)).toBe("Logs opened smaller than it needs.");
    expect(status(container).getAttribute("data-hpt-pane-short")).toBe("A");
  });

  it("the title-bar control: a pane the expand is refused for stays collapsed, still live, and reports once (not applied)", () => {
    VIEWPORT.height = 70;
    const { container, events, committed } = mount(STACK_TIGHT);
    const button: HTMLElement | null = container.querySelector<HTMLElement>('[aria-label="expand pane A"]');
    expect(button?.hasAttribute("disabled")).toBe(false);
    pressExpand(container, "A");
    expect(committed).toHaveLength(0);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ cause: "expand", leafId: "A", applied: false, short: { pane: "A", dimension: "height", needs: 96, gets: 14 } });
    expect(shown(container)).toBe("Not enough height to open Logs.");
  });

  it("a key bound to the expand reports once too", () => {
    const { container, events } = mount(STACK);
    pressKey(container);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ cause: "expand", leafId: "A", applied: true });
    expect(shown(container)).toBe("Logs opened smaller than it needs.");
  });

  it("a key bound to an expand with no room reports once and is not consumed", () => {
    VIEWPORT.height = 70;
    const { container, events } = mount(STACK_TIGHT);
    const pane: HTMLElement | null = container.querySelector<HTMLElement>("[data-hpt-leaf] article") ?? container.querySelector<HTMLElement>("[tabindex]");
    let kept = false;
    act((): void => {
      pane?.focus();
      kept = fireEvent.keyDown(document.activeElement ?? document.body, { code: EXPAND_CHORD.code, key: "e", altKey: true });
    });
    expect(events).toHaveLength(1);
    expect(events[0]!.applied).toBe(false);
    expect(kept).toBe(true);
  });

  it("an imperative dispatch reports once too, the cramped and the collapsed alike", () => {
    const cramped = mount(STACK);
    act((): void => {
      cramped.handle().dispatch({ kind: "toggle-collapse", leafId: "A" });
    });
    expect(cramped.events).toHaveLength(1);
    expect(cramped.events[0]!.applied).toBe(true);
    cleanup();
    VIEWPORT.height = 70;
    const shut = mount(STACK_TIGHT);
    act((): void => {
      shut.handle().dispatch({ kind: "set-collapsed", leafId: "A", collapsed: false });
    });
    expect(shut.events).toHaveLength(1);
    expect(shut.events[0]!.applied).toBe(false);
  });

  it("the divider between two collapsed panes opens both as stored and reports the first one under its least size, in the one request", () => {
    // X and Y are collapsed along the width: 150 px holds both open only under their 96 px least width (75 each).
    VIEWPORT.width = 150;
    VIEWPORT.height = 844;
    const { container, events } = mount(VOID);
    act((): void => {
      fireEvent.pointerDown(separator(container, "pair"), { pointerId: 3, pointerType: "mouse", isPrimary: true, clientX: 75, clientY: 800, button: 0 });
    });
    expect(events.map((event) => [event.cause, event.leafId, event.short.pane, event.applied])).toEqual([["expand", "X", "X", true]]);
    expect(shown(container)).toBe("Left opened smaller than it needs.");
  });

  it("the divider between two collapsed panes with no room for either: both stay collapsed, the pane refused is reported by its leaf", () => {
    // 56 px holds the two title bars and nothing more: the expand is refused for X, neither opens, and nothing is committed.
    VIEWPORT.width = 2 * BAR;
    VIEWPORT.height = 844;
    const { container, events, committed } = mount(VOID_IDS);
    act((): void => {
      fireEvent.pointerDown(separator(container, "pair"), { pointerId: 3, pointerType: "mouse", isPrimary: true, clientX: BAR, clientY: 800, button: 0 });
    });
    expect(committed).toHaveLength(0);
    expect(events.map((event) => [event.cause, event.leafId, event.short.pane, event.applied])).toEqual([["expand", "lx", "X", false]]);
    expect(shown(container)).toBe("Not enough width to open Left.");
  });

  it("an expand that gets its least size reports nothing and shows nothing", () => {
    VIEWPORT.height = 600;
    const { container, events, committed } = mount(STACK);
    pressExpand(container, "A");
    expect(findLeafById(committed[committed.length - 1]!, "A")?.collapsed).not.toBe(true);
    expect(events).toHaveLength(0);
    expect(shown(container)).toBeNull();
  });

  it("a pane with no title is \"this pane\"", () => {
    VIEWPORT.height = 70;
    const { container, events } = mount(STACK_C_TIGHT);
    pressExpand(container, "C");
    expect(events).toHaveLength(1);
    expect(shown(container)).toBe("Not enough height to open this pane.");
  });

  it("the words go on the next action, or after the library's time", () => {
    jest.useFakeTimers();
    const { container } = mount(STACK);
    pressExpand(container, "A");
    expect(shown(container)).not.toBeNull();
    act((): void => {
      fireEvent.pointerDown(document.body, { pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0 });
    });
    expect(shown(container)).toBeNull();
    cleanup();
    const again = mount(STACK);
    pressExpand(again.container, "A");
    expect(shown(again.container)).not.toBeNull();
    act((): void => {
      jest.advanceTimersByTime(TILING_PANE_SHORT_MESSAGE_MS - 1);
    });
    expect(shown(again.container)).not.toBeNull();
    act((): void => {
      jest.advanceTimersByTime(1);
    });
    expect(shown(again.container)).toBeNull();
  });

  it("the status element is polite and never takes focus or a press", () => {
    const { container } = mount(STACK);
    pressExpand(container, "A");
    const element: HTMLElement = status(container);
    expect(element.getAttribute("aria-live")).not.toBe("assertive");
    expect(element.hasAttribute("tabindex")).toBe(false);
    expect(element.style.pointerEvents).toBe("none");
    expect(document.activeElement === element || element.contains(document.activeElement)).toBe(false);
  });
});

describe("paneShortLabel", () => {
  it("omitted: the default words", () => {
    VIEWPORT.height = 70;
    const { container } = mount(STACK_TIGHT);
    pressExpand(container, "A");
    expect(shown(container)).toBe("Not enough height to open Logs.");
  });

  it("a string: those words, from the event and the title", () => {
    VIEWPORT.height = 70;
    const label = jest.fn((event: TilingPaneShortEvent, title: string | null): string => `${title ?? "?"}: ${event.applied ? "small" : "no room"} (${event.short.dimension})`);
    const { container, events } = mount(STACK_TIGHT, { paneShortLabel: label });
    pressExpand(container, "A");
    expect(label).toHaveBeenCalledTimes(1);
    expect(label.mock.calls[0]![0]).toBe(events[0]);
    expect(label.mock.calls[0]![1]).toBe("Logs");
    expect(shown(container)).toBe("Logs: no room (height)");
  });

  it("a pane with a blank title: the label is told null", () => {
    VIEWPORT.height = 70;
    const label = jest.fn((_event: TilingPaneShortEvent, title: string | null): string => (title === null ? "untitled" : `titled "${title}"`));
    const { container } = mount(STACK_C_TIGHT, { paneShortLabel: label });
    pressExpand(container, "C");
    expect(label).toHaveBeenCalledTimes(1);
    expect(label.mock.calls[0]![1]).toBeNull();
    expect(shown(container)).toBe("untitled");
  });

  it("null: nothing shown or announced, and onPaneShort still fires", () => {
    VIEWPORT.height = 70;
    const { container, events } = mount(STACK_TIGHT, { paneShortLabel: (): null => null });
    pressExpand(container, "A");
    expect(events).toHaveLength(1);
    expect(shown(container)).toBeNull();
    expect(status(container).textContent).toBe("");
  });
});
