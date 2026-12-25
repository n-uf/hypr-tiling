/**
 * @jest-environment jsdom
 *
 * `interaction.maximize.titleBarDoubleClick`: two presses on one pane's title bar maximize it, and two more restore it,
 * by mouse and by finger. A single press is not held back, and a press that becomes something else counts for nothing.
 */
import { afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingDragHandle } from "../react/tiling-pane-primitives";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingLayoutNode, TilingRenderTileProps, TilingTile } from "../react/types";

beforeAll((): void => {
  for (const [name, value] of [["clientWidth", 1200], ["clientHeight", 700]] as const) {
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: (): number => value });
  }
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
    addListener: (): void => undefined,
    removeListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  const scope = globalThis as unknown as { ResizeObserver?: unknown; PointerEvent?: unknown };
  scope.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  scope.PointerEvent ??= class extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "mouse";
    }
  };
});

afterEach(cleanup);

const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "leaf", id: "a", tileId: "a" },
  second: { kind: "leaf", id: "b", tileId: "b" },
};
const TILES: TilingTile[] = [
  { id: "a", title: "A", rows: ["a"] },
  { id: "b", title: "B", rows: ["b"], titleBarContent: <button type="button">find</button> },
];
/** `interaction.touchDrag.longPressMs` here: a finger held this long picks the pane up. */
const HOLD_MS: number = 60;

interface Probe {
  maximized: () => string | null;
  changes: string[];
}

function mount(props: { on?: boolean; maximize?: boolean; renderTile?: (args: TilingRenderTileProps) => React.ReactNode } = {}): Probe {
  const changes: string[] = [];
  let current: string | null = null;
  function Host(): React.ReactElement {
    const [maximized, setMaximized] = React.useState<string | null>(null);
    const [focused, setFocused] = React.useState<string | null>("b");
    React.useEffect((): void => {
      current = maximized;
    }, [maximized]);
    return (
      <TilingRenderer
        layout={LAYOUT}
        tiles={TILES}
        config={{ gapPx: 8, minPaneSizePx: 120, handleSizePx: 8 }}
        onLayoutChange={(): void => undefined}
        focusedLeafId={focused}
        onFocusedLeafChange={(id): void => {
          changes.push(`focus ${String(id)}`);
          setFocused(id);
        }}
        maximizedLeafId={maximized}
        onMaximizedLeafChange={(id): void => {
          changes.push(`maximize ${String(id)}`);
          setMaximized(id);
        }}
        renderTile={props.renderTile}
        interaction={{
          dragRecovery: { enable: false },
          customCursor: false,
          touchDrag: { longPressMs: HOLD_MS },
          maximize: { enable: props.maximize ?? true, ...(props.on === false ? {} : { titleBarDoubleClick: true }) },
        }}
      />
    );
  }
  render(<Host />);
  return { maximized: (): string | null => current, changes };
}

const titleBar = (id: string): HTMLElement => document.querySelector<HTMLElement>(`[data-leaf-id="${id}"] [data-hpt-tile-header]`)!;

let time: number = 0;
function send(target: EventTarget, type: string, at: { x: number; y: number }, init: { id?: number; kind?: string } = {}): void {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: init.id ?? 1,
    pointerType: init.kind ?? "mouse",
    button: 0,
    buttons: type === "pointerup" ? 0 : 1,
    clientX: at.x,
    clientY: at.y,
  });
  Object.defineProperty(event, "timeStamp", { value: time });
  Object.defineProperty(event, "isPrimary", { value: (init.id ?? 1) === 1 });
  act((): void => void target.dispatchEvent(event));
}

/** A press and release on `target`, starting `after` ms past the last one. */
function press(target: HTMLElement, options: { x?: number; after?: number; kind?: string; moveTo?: number } = {}): void {
  time += options.after ?? 150;
  const at = { x: options.x ?? 100, y: 10 };
  send(target, "pointerdown", at, { kind: options.kind });
  time += 40;
  const end = { x: options.moveTo ?? at.x, y: 10 };
  if (options.moveTo != null) send(window, "pointermove", end, { kind: options.kind });
  send(window, "pointerup", end, { kind: options.kind });
}

describe.each(["mouse", "touch"])("a double press on a title bar (%s)", (kind: string): void => {
  it("maximizes the pane as the second press is released, and another restores it", (): void => {
    const probe = mount();
    time += 5000;
    press(titleBar("a"), { kind });
    expect(probe.maximized()).toBeNull();
    press(titleBar("a"), { kind });
    expect(probe.maximized()).toBe("a");
    // A third press starts a new pair.
    press(titleBar("a"), { kind });
    expect(probe.maximized()).toBe("a");
    press(titleBar("a"), { kind });
    expect(probe.maximized()).toBeNull();
  });

  it("two presses too far apart in time, on two panes, or with a move between count for nothing", (): void => {
    const probe = mount();
    time += 5000;
    press(titleBar("a"), { kind });
    press(titleBar("a"), { kind, after: 700 });
    // At the same point, so only the pane tells them apart.
    press(titleBar("b"), { kind });
    time += 5000;
    press(titleBar("a"), { kind });
    press(titleBar("a"), { kind, moveTo: 103 + 40 });
    press(titleBar("a"), { kind });
    expect(probe.changes.filter((change: string): boolean => change.startsWith("maximize"))).toEqual([]);
  });

  it("a finger's second tap keeps its own mouse events and click from the page, and nobody else's", (): void => {
    mount();
    time += 5000;
    const seen: string[] = [];
    const note = (event: Event): void => void seen.push(`${event.type} ${(event as MouseEvent).detail}`);
    const types = ["mousedown", "mouseup", "click", "dblclick"] as const;
    for (const type of types) document.body.addEventListener(type, note);
    const fire = (type: string, detail: number): void =>
      act((): void => void titleBar("b").dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail })));
    press(titleBar("a"), { kind });
    press(titleBar("a"), { kind });
    // From code or the keyboard: not the tap's.
    fire("click", 0);
    for (const type of types) fire(type, 1);
    // The next press ends it.
    press(titleBar("b"), { kind, after: 10 });
    fire("click", 1);
    for (const type of types) document.body.removeEventListener(type, note);
    expect(seen).toEqual(["click 0", ...(kind === "touch" ? [] : types.map((type) => `${type} 1`)), "click 1"]);
  });

  it("is off by default and where maximize is off", (): void => {
    for (const props of [{ on: false }, { maximize: false }]) {
      const probe = mount(props);
      time += 5000;
      press(titleBar("a"), { kind });
      press(titleBar("a"), { kind });
      expect(probe.maximized()).toBeNull();
      cleanup();
    }
  });

  it("a press on a control in the title bar counts for nothing", (): void => {
    const probe = mount();
    time += 5000;
    const control: HTMLElement = titleBar("b").querySelector("button")!;
    press(control, { kind });
    press(control, { kind });
    press(titleBar("b"), { kind });
    expect(probe.maximized()).toBeNull();
  });
});

describe("a finger's double tap", (): void => {
  it("may land a fingertip apart; a mouse's may not", (): void => {
    const probe = mount();
    time += 5000;
    press(titleBar("a"), { x: 100 });
    press(titleBar("a"), { x: 115 });
    expect(probe.maximized()).toBeNull();
    time += 5000;
    press(titleBar("a"), { x: 100, kind: "touch" });
    press(titleBar("a"), { x: 115, kind: "touch" });
    expect(probe.maximized()).toBe("a");
  });

  it("a second finger, or a scroll the browser took, counts for nothing", (): void => {
    const probe = mount();
    for (const end of ["second finger", "second finger on the same title bar", "scroll"]) {
      time += 5000;
      press(titleBar("a"), { kind: "touch" });
      time += 150;
      const at = { x: 100, y: 10 };
      send(titleBar("a"), "pointerdown", at, { kind: "touch" });
      if (end === "scroll") send(window, "pointercancel", at, { kind: "touch" });
      else send(end === "second finger" ? document.body : titleBar("a"), "pointerdown", { x: 105, y: 10 }, { kind: "touch", id: 2 });
      if (end !== "scroll") send(window, "pointerup", { x: 105, y: 10 }, { kind: "touch", id: 2 });
      send(window, "pointerup", at, { kind: "touch" });
      expect(probe.maximized()).toBeNull();
      // Nor is it the first of a pair.
      press(titleBar("a"), { kind: "touch" });
      expect({ end, maximized: probe.maximized() }).toEqual({ end, maximized: null });
    }
  });

  it("a tap and then a hold picks the pane up and maximizes nothing", (): void => {
    jest.useFakeTimers();
    try {
      const probe = mount();
      time += 5000;
      press(titleBar("a"), { kind: "touch" });
      time += 150;
      const at = { x: 100, y: 10 };
      send(titleBar("a"), "pointerdown", at, { kind: "touch" });
      act((): void => void jest.advanceTimersByTime(HOLD_MS + 20));
      expect(document.querySelector("[data-hpt-lifted]")).not.toBeNull();
      time += HOLD_MS + 20;
      send(window, "pointerup", at, { kind: "touch" });
      act((): void => void jest.advanceTimersByTime(1000));
      expect(probe.maximized()).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("a custom tile", (): void => {
  it("needs only its handle, and is told the option is on", (): void => {
    const told: Array<boolean | undefined> = [];
    const probe = mount({
      renderTile: (args: TilingRenderTileProps): React.ReactNode => {
        told.push(args.isTitleBarDoubleClickEnabled);
        return (
          <div data-leaf-id={args.leafId}>
            <TilingDragHandle pane={args} data-hpt-tile-header="">
              {args.tile.title}
            </TilingDragHandle>
          </div>
        );
      },
    });
    time += 5000;
    press(titleBar("a"));
    press(titleBar("a"));
    expect([probe.maximized(), new Set(told)]).toEqual(["a", new Set([true])]);
  });

  it("its handle keeps the browser's double-tap zoom off where no touch picks the pane up", (): void => {
    const styleFor = (isTouchRearrangeEnabled: boolean, isTitleBarDoubleClickEnabled: boolean): string | undefined => {
      const view = render(
        <TilingDragHandle
          pane={{ onHandlePointerDown: (): void => undefined, isMultiSelectGroupingEnabled: false, onToggleMultiSelect: (): void => undefined, isTouchRearrangeEnabled, isTitleBarDoubleClickEnabled }}
        />,
      );
      const touchAction: string = (view.container.firstElementChild as HTMLElement).style.touchAction;
      view.unmount();
      return touchAction || undefined;
    };
    expect([styleFor(true, true), styleFor(false, true), styleFor(false, false)]).toEqual(["pinch-zoom", "manipulation", undefined]);
  });
});
