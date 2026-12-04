/**
 * @jest-environment jsdom
 *
 * The end of a divider resize reports only a tree its gesture has not reported: the frames already told the host the
 * ratio, so a release sends no second copy of it, whatever the host did with the frames:
 *
 * - a host that clamps or snaps the ratio keeps its own value (the end does not put the dragged ratio back);
 * - a host that applies the ratio at once gets no duplicate;
 * - a host that commits later than the release still ends on the last frame, and the end never builds on its older
 *   commit (several frames behind, it ends on the last one);
 * - a press, a move and a release within one frame reports once: the flushed frame;
 * - a release that reconciles something else in the tree (a sibling's ratio the viewport cannot honour) reports it.
 *
 * jsdom has no layout: the viewport's client size is `VIEWPORT`. A host that answers later than the release commits in
 * a real timer, outside `act` (inside it, a state update waits for the end of the act, so every host would answer
 * late).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingLayoutNode, TilingLeafNode, TilingSplitNode, TilingTile } from "../engine/types";

const VIEWPORT: { width: number; height: number } = { width: 390, height: 844 };
const originals: Array<[string, PropertyDescriptor | undefined]> = [];
const actFlag = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };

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
  actFlag.IS_REACT_ACT_ENVIRONMENT = true;
});

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c"].map((id): TilingTile => ({ id, title: id, rows: [id] }));
/** Two panes, one above the other. */
const STACK: TilingSplitNode = { kind: "split", id: "stack", axis: "vertical", ratio: 0.5, first: leaf("a"), second: leaf("b") };
/** A beside a column whose own ratio (0.99) the viewport cannot honour: only a reconcile fixes it. */
const SIDE: TilingSplitNode = {
  kind: "split",
  id: "side",
  axis: "horizontal",
  ratio: 0.5,
  first: leaf("a"),
  second: { kind: "split", id: "col", axis: "vertical", ratio: 0.99, first: leaf("b"), second: leaf("c") },
};
const CONFIG = { gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 };

const ratioOf = (node: TilingLayoutNode, id: string): number => {
  if (node.kind !== "split") return Number.NaN;
  if (node.id === id) return node.ratio;
  return Number.isNaN(ratioOf(node.first, id)) ? ratioOf(node.second, id) : ratioOf(node.first, id);
};
const sleep = (ms: number): Promise<void> => new Promise((resolve): void => void setTimeout(resolve, ms));

type HostKind = "echo" | "clamp" | "late";

interface Mounted {
  /** The report log: the ratio of the tracked split (the dragged one by default), 3 decimals. */
  readonly reports: string[];
  /** What the host holds now. */
  readonly held: () => TilingLayoutNode;
  readonly press: (at: number) => void;
  readonly move: (to: number) => void;
  readonly release: () => void;
}

/** A controlled host: it answers each report at once (`echo`), clamps the dragged ratio to 0.6 (`clamp`), or commits it 300 ms later, in order (`late`). */
function mount(kind: HostKind, start: TilingLayoutNode, splitId: string, axis: "x" | "y", track: string = splitId): Mounted {
  const reports: string[] = [];
  let held: TilingLayoutNode = start;
  function Host(): React.ReactElement {
    const [layout, setLayout] = React.useState<TilingLayoutNode>(start);
    held = layout;
    return (
      <TilingRenderer
        layout={layout}
        tiles={start === SIDE ? TILES : TILES.slice(0, 2)}
        config={CONFIG}
        interaction={{ dragRecovery: { enable: false }, customCursor: false }}
        onLayoutChange={(next: TilingLayoutNode): void => {
          reports.push(ratioOf(next, track).toFixed(3));
          const applied: TilingLayoutNode =
            kind === "clamp" && next.kind === "split" && next.id === splitId ? { ...next, ratio: Math.min(next.ratio, 0.6) } : next;
          if (kind === "late") {
            setTimeout((): void => setLayout(applied), 300);
          } else {
            setLayout(applied);
          }
        }}
      />
    );
  }
  actFlag.IS_REACT_ACT_ENVIRONMENT = false;
  const { container } = render(<Host />);
  const divider = (): HTMLElement => {
    const element: HTMLElement | null = container.querySelector<HTMLElement>(`[role="separator"][aria-label*="split ${splitId}"]`);
    if (element == null) throw new Error(`no resize separator for ${splitId}`);
    return element;
  };
  const point = (at: number): { clientX: number; clientY: number } =>
    axis === "x" ? { clientX: at, clientY: 400 } : { clientX: 195, clientY: at };
  return {
    reports,
    held: (): TilingLayoutNode => held,
    press: (at: number): void => {
      fireEvent.pointerDown(divider(), { pointerId: 7, pointerType: "mouse", isPrimary: true, button: 0, ...point(at) });
    },
    move: (to: number): void => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 7, pointerType: "mouse", ...point(to) }));
    },
    release: (): void => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 7, pointerType: "mouse" }));
    },
  };
}

/** One frame of the gesture's rAF coalescing, and a little more. */
const FRAME_MS = 40;

/** Waits until the host has heard `count` reports, so a slow runner cannot skip a frame. */
async function untilReports(host: { reports: string[] }, count: number): Promise<void> {
  for (let waited = 0; host.reports.length < count && waited < 2000; waited += 10) {
    await sleep(10);
  }
}

describe("the end of a divider resize reports only what the gesture has not reported", () => {
  it("a host that clamps the ratio keeps its value: the end does not report the dragged ratio again", async () => {
    const host = mount("clamp", STACK, "stack", "y");
    host.press(422);
    host.move(700);
    await sleep(FRAME_MS);
    host.release();
    await sleep(100);
    expect(host.reports).toEqual(["0.829"]);
    expect(ratioOf(host.held(), "stack")).toBe(0.6);
  });

  it("a host that applies the ratio at once gets no duplicate", async () => {
    const host = mount("echo", STACK, "stack", "y");
    host.press(422);
    host.move(700);
    await sleep(FRAME_MS);
    host.release();
    await sleep(100);
    expect(host.reports).toEqual(["0.829"]);
    expect(ratioOf(host.held(), "stack")).toBeCloseTo(0.829, 3);
  });

  it("a host that commits later than the release ends on the last frame; the end builds on it, not on the older commit", async () => {
    const host = mount("late", STACK, "stack", "y");
    host.press(422);
    host.move(700);
    await sleep(FRAME_MS);
    host.release();
    await sleep(450);
    expect(host.reports).toEqual(["0.829"]);
    expect(ratioOf(host.held(), "stack")).toBeCloseTo(0.829, 3);
  });

  it("a host several frames behind ends on the last frame", async () => {
    const host = mount("late", STACK, "stack", "y");
    host.press(422);
    host.move(700);
    await untilReports(host, 1);
    host.move(422);
    await untilReports(host, 2);
    host.release();
    await sleep(500);
    expect(host.reports).toEqual(["0.829", "0.500"]);
    expect(ratioOf(host.held(), "stack")).toBeCloseTo(0.5, 3);
  });

  it("a press, a move and a release within one frame report once: the flushed frame", async () => {
    const host = mount("echo", STACK, "stack", "y");
    host.press(422);
    host.move(700);
    host.release();
    await sleep(100);
    expect(host.reports).toEqual(["0.829"]);
    expect(ratioOf(host.held(), "stack")).toBeCloseTo(0.829, 3);
  });

  it("a release that reconciles another ratio of the tree reports it, once", async () => {
    // The column's 0.99 is more than 390x844 can honour; the frame leaves it, the end's reconcile clamps it.
    const host = mount("echo", SIDE, "side", "x", "col");
    host.press(195);
    host.move(255);
    await sleep(FRAME_MS);
    host.release();
    await sleep(100);
    expect(host.reports).toHaveLength(2);
    expect(Number(host.reports[0])).toBeCloseTo(0.99, 3);
    expect(Number(host.reports[1])).toBeLessThan(0.99);
    expect(ratioOf(host.held(), "col")).toBeLessThan(0.99);
  });
});
