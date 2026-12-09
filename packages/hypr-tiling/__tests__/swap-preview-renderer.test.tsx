/**
 * @jest-environment jsdom
 *
 * A held swap through placement's `tilingDrag`, in both drop previews. The indicator draws marks over the layout at
 * the lift for the whole drag: the pane's old place stays open and a wash marks it as where the partner goes (tinted,
 * ⇄ and the partner's name, no frame), above the held pane in every held look, the target in its own slot, nothing
 * drawn under the wash. Snap draws `after(swap)` as soon as the place is held: the partner landed in the old place,
 * with no wash (the wash marks a swap in the indicator only). The release commits `after(swap).tree` either way. Off
 * the swap the indicator's layout is still the lift's.
 *
 * jsdom has no layout: every leaf wrapper (`[data-hpt-leaf]`, keyed by tile id) reports the rect in `GEOMETRY`; the
 * viewport is 1000×600. Columns: 01 above 02 on the left, 03 on the right (the reported case, 02 held over 03).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer, TilingRendererWithObservability } from "../react/tiling-renderer";
import { findLeafById, swapLeafTiles } from "../engine/state";
import { createLayoutTilingDrag, deriveDropCommitTree } from "../engine/tiling-drag-tree";
import type { DragResolvedTarget } from "../engine/drag-machine";
import type { TilingDragPreview, TilingHeldLook, TilingLayoutNode, TilingLeafNode, TilingTile } from "../engine/types";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const GEOMETRY: Map<string, Box> = new Map<string, Box>();
const CONTAINER: { width: number; height: number } = { width: 1000, height: 600 };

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

const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId });
const TILES: ReadonlyArray<TilingTile> = [
  { id: "one", title: "hypr-tiling" },
  { id: "two", title: "Features" },
  { id: "three", title: "Install" },
];
const CONFIG = { gapPx: 0, minPaneSizePx: 40, handleSizePx: 0 };
/** 01 above 02 on the left, 03 on the right. */
const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("L1", "one"), second: leaf("L2", "two") },
  second: leaf("L3", "three"),
};
/** 02's place at the lift, where 03 lands. */
const OLD_PLACE: Box = { x: 0, y: 300, width: 500, height: 300 };
/** 03's place at the lift, where 02 lands. */
const PARTNER_PLACE: Box = { x: 500, y: 0, width: 500, height: 600 };

function restGeometry(): void {
  GEOMETRY.set("one", { x: 0, y: 0, width: 500, height: 300 });
  GEOMETRY.set("two", OLD_PLACE);
  GEOMETRY.set("three", PARTNER_PLACE);
}

/** 02 lifted: 01 grew into its place. */
function liftedGeometry(): void {
  GEOMETRY.set("one", { x: 0, y: 0, width: 500, height: 600 });
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function Host({
  onLayoutReported,
  preview,
  heldLook,
  dragMode = "live",
}: {
  onLayoutReported: (next: TilingLayoutNode) => void;
  preview: TilingDragPreview;
  heldLook: TilingHeldLook;
  dragMode?: "live" | "preview";
}): React.ReactElement {
  const [layout, setLayout] = React.useState<TilingLayoutNode>(LAYOUT);
  return (
    <TilingRenderer
      layout={layout}
      tiles={TILES}
      config={CONFIG}
      dragPreview={preview}
      heldLook={heldLook}
      interaction={{
        dragMode,
        dragRecovery: { enable: false },
        customCursor: false,
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
      }}
      onLayoutChange={(next: TilingLayoutNode): void => {
        onLayoutReported(next);
        setLayout(next);
      }}
    />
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

/** The tree as drawn, in document order: each pane's tile, and `slot:<leaf>` for the held pane's kept place. */
function drawnOrder(container: HTMLElement): string[] {
  const viewport: Element = container;
  return [...viewport.querySelectorAll<HTMLElement>("[data-hpt-leaf], [data-drag-held-slot-leaf]")]
    .filter((element) => element.closest("[data-hpt-lifted]") == null)
    .map((element) => element.getAttribute("data-hpt-leaf") ?? `slot:${element.getAttribute("data-drag-held-slot-leaf")}`);
}

const washOf = (container: HTMLElement): HTMLElement | null => container.querySelector<HTMLElement>("[data-hpt-swap-wash]");

/** Press 02's title bar, lift it, and hold it over the middle of 03. */
async function holdTwoOverThree(args: { preview: TilingDragPreview; heldLook: TilingHeldLook; changes: TilingLayoutNode[]; dragMode?: "live" | "preview" }) {
  restGeometry();
  const view = render(<Host preview={args.preview} heldLook={args.heldLook} dragMode={args.dragMode} onLayoutReported={(next): void => void args.changes.push(next)} />);
  const grip: Element | null = view.container.querySelector('[data-hpt-leaf="two"] article header');
  expect(grip).not.toBeNull();
  await act(async (): Promise<void> => {
    pointer(grip!, "pointerdown", 100, 320);
    await wait(5);
  });
  liftedGeometry();
  await moveTo(300, 400);
  await moveTo(750, 300);
  return view;
}

const PREVIEWS: ReadonlyArray<TilingDragPreview> = ["indicator", "snap"];
const HELD_LOOKS: ReadonlyArray<TilingHeldLook> = ["title-bar", "thumbnail", "fade", "none"];

describe("a held swap reopens the old place, marks where the partner lands, and commits what it drew", (): void => {
  for (const preview of PREVIEWS) {
    it(`${preview}: 02 over 03 — ${preview === "indicator" ? "01 gives the room back, the wash marks 02's old place for 03" : "the swap is drawn landed, with no wash"}`, async (): Promise<void> => {
      const changes: TilingLayoutNode[] = [];
      const { container } = await holdTwoOverThree({ preview, heldLook: "title-bar", changes });
      const order: string[] = drawnOrder(container);
      if (preview === "indicator") {
        // Room only: the layout at the lift. 01 back in its own slot, 02's slot kept empty (the reopened place), and
        // 03 still in its own slot: nothing moves before the release.
        expect(order).toEqual(["one", "slot:L2", "three"]);
      } else {
        // Snap: the swap drawn landed. 03 in 02's old place, 02 settled into 03's.
        expect(order).toEqual(["one", "three", "two"]);
      }
      const wash: HTMLElement | null = washOf(container);
      if (preview === "snap") {
        // Snap draws the swap landed (03 in 02's old place): the wash marks a swap in Indicator only.
        expect(wash).toBeNull();
        await act(async (): Promise<void> => {
          pointer(window, "pointerup", 750, 300);
          await wait(20);
        });
        expect(changes).toHaveLength(1);
        expect(changes[0]).toEqual(swapLeafTiles(LAYOUT, "L2", "L3"));
        return;
      }
      // The wash is only the mark: no pane content inside it.
      expect(wash?.querySelector("[data-hpt-leaf], article, header") ?? null).toBeNull();
      expect(wash).not.toBeNull();
      expect(wash!.getAttribute("data-hpt-swap-partner")).toBe("three");
      expect(wash!.textContent).toBe("⇄Install");
      // The mark and its label take the host's swap colour, with a default.
      expect(wash!.style.color).toBe("var(--hpt-swap-color, rgb(251 146 60))");
      expect({ x: parseFloat(wash!.style.left), y: parseFloat(wash!.style.top), width: parseFloat(wash!.style.width), height: parseFloat(wash!.style.height) }).toEqual(OLD_PLACE);
      // A tinted wash, no frame: no border, no outline, no shadow.
      const style: CSSStyleDeclaration = window.getComputedStyle(wash!);
      expect(["", "none"]).toContain(style.borderTopStyle);
      expect(["", "0px"]).toContain(style.borderTopWidth);
      expect(["", "none"]).toContain(style.outlineStyle);
      expect(["", "none"]).toContain(style.boxShadow);
      expect(wash!.style.background).toContain("color-mix");
      if (preview === "indicator") {
        // The drop indicator marks 02's landing on the target, which keeps its own rect: 03's place at the lift.
        const indicator: HTMLElement | null = container.querySelector<HTMLElement>("[data-hpt-drop-indicator]");
        expect({ x: parseFloat(indicator!.style.left), y: parseFloat(indicator!.style.top), width: parseFloat(indicator!.style.width), height: parseFloat(indicator!.style.height) }).toEqual(PARTNER_PLACE);
        // Nothing under the wash but the empty kept slot: 03's pane is not in 02's old place.
        const kept: Element | null = container.querySelector('[data-drag-held-slot-leaf="L2"]');
        expect(kept).not.toBeNull();
        expect(kept!.querySelector("[data-hpt-leaf]")).toBeNull();
      }
      // The release commits exactly the tree the frame drew: 02 and 03 trade places.
      await act(async (): Promise<void> => {
        pointer(window, "pointerup", 750, 300);
        await wait(20);
      });
      expect(changes).toHaveLength(1);
      expect(changes[0]).toEqual(swapLeafTiles(LAYOUT, "L2", "L3"));
      expect(washOf(container)).toBeNull();
    });
  }

  for (const heldLook of HELD_LOOKS) {
    it(`the wash stays above the held pane (heldLook "${heldLook}")`, async (): Promise<void> => {
      const { container } = await holdTwoOverThree({ preview: "indicator", heldLook, changes: [] });
      const lifted: HTMLElement | null = container.querySelector<HTMLElement>("[data-hpt-lifted]");
      const wash: HTMLElement | null = washOf(container);
      expect(lifted).not.toBeNull();
      expect(wash).not.toBeNull();
      // The held look is kept (jsdom measures no title bar, so "title-bar" falls back to the thumbnail there).
      expect(lifted!.querySelector("[data-hpt-held-look]")!.getAttribute("data-hpt-held-look")).toBe(heldLook === "title-bar" ? "thumbnail" : heldLook);
      expect(Number(wash!.style.zIndex)).toBeGreaterThan(Number(lifted!.style.zIndex));
      // The wash is the viewport's, beside the lifted layer (one stacking context), never inside it.
      expect(wash!.parentElement).toBe(lifted!.parentElement);
    });
  }

  it("a preview switched to snap mid-drag changes nothing until the release: the mark and the wash stay the indicator's", async (): Promise<void> => {
    const changes: TilingLayoutNode[] = [];
    const view = await holdTwoOverThree({ preview: "indicator", heldLook: "title-bar", changes });
    expect(washOf(view.container)).not.toBeNull();
    await act(async (): Promise<void> => {
      view.rerender(<Host preview="snap" heldLook="title-bar" onLayoutReported={(next): void => void changes.push(next)} />);
      await wait(20);
    });
    await moveTo(752, 302);
    const wash: HTMLElement | null = washOf(view.container);
    expect(wash?.getAttribute("data-hpt-swap-partner") ?? null).toBe("three");
    const indicator: HTMLElement | null = view.container.querySelector<HTMLElement>("[data-hpt-drop-indicator]");
    expect(indicator).not.toBeNull();
    expect({ x: parseFloat(indicator!.style.left), y: parseFloat(indicator!.style.top), width: parseFloat(indicator!.style.width), height: parseFloat(indicator!.style.height) }).toEqual(PARTNER_PLACE);
    expect(drawnOrder(view.container)).toEqual(["one", "slot:L2", "three"]);
    expect(view.container.querySelector("[data-hpt-lifted]")).not.toBeNull();
    await act(async (): Promise<void> => {
      pointer(window, "pointerup", 752, 302);
      await wait(20);
    });
    expect(changes).toHaveLength(1);
    expect(changes[0]).toEqual(swapLeafTiles(LAYOUT, "L2", "L3"));
  });

  it("off the swap target the gap closes again and the wash goes", async (): Promise<void> => {
    const { container } = await holdTwoOverThree({ preview: "indicator", heldLook: "title-bar", changes: [] });
    expect(washOf(container)).not.toBeNull();
    // Over 01's band facing 02 (just above 02's old place, its home): home, so no wash (placement's facing band).
    await moveTo(250, 260);
    expect(washOf(container)).toBeNull();
    // Over the middle of 01: a swap with 01, which lands in 02's old place.
    await moveTo(250, 150);
    expect(washOf(container)?.getAttribute("data-hpt-swap-partner") ?? null).toBe("one");
    expect(parseFloat(washOf(container)!.style.top)).toBe(OLD_PLACE.y);
    // Over 03's right edge: a side drop, no swap. The indicator marks over the layout at the lift: 01 in its own
    // slot, 02's slot kept open, 03 where it was; nothing is drawn under a wash.
    await moveTo(985, 300);
    expect(washOf(container)).toBeNull();
    expect(drawnOrder(container)).toEqual(["one", "slot:L2", "three"]);
  });
});

describe("the pane hit-zone debug overlay draws the hit's zones", (): void => {
  it("for 02 as the source: 01, its run neighbor, has its swap across the run's 56 %, no strip along it and its facing quarter home; 03 keeps the configured center", (): void => {
    restGeometry();
    const { container } = render(
      <TilingRendererWithObservability
        layout={LAYOUT}
        tiles={TILES}
        config={CONFIG}
        onLayoutChange={(): void => undefined}
        showPaneHitZones
        paneHitZoneSourceLeafId="L2"
        interaction={{ dragRecovery: { enable: false }, customCursor: false, paneSwitching: { showTabStrip: false, showSwitcherOverlay: false } }}
      />,
    );
    const inset = (leafId: string): Record<"left" | "right" | "top" | "bottom", number> => {
      const center: HTMLElement | null = container.querySelector<HTMLElement>(`[data-hpt-hit-zone-center="${leafId}"]`);
      expect(center).not.toBeNull();
      return { left: parseFloat(center!.style.left), right: parseFloat(center!.style.right), top: parseFloat(center!.style.top), bottom: parseFloat(center!.style.bottom) };
    };
    const one = inset("L1");
    // 01 above 02 in one column: no top or bottom strip; across, the middle 56 % is the swap. Along the run the swap
    // reaches 01's top edge, and its bottom quarter, facing 02, is home (placement's facing band), not the swap.
    expect(one.top).toBe(0);
    expect(one.bottom).toBeCloseTo(25, 0);
    expect(one.left).toBeCloseTo(22, 0);
    expect(one.right).toBeCloseTo(22, 0);
    const three = inset("L3");
    // 03 is no run neighbor: the configured 34 % center, about 33 % in from each side.
    expect(three.left).toBeCloseTo(33, 0);
    expect(three.top).toBeCloseTo(33, 0);
  });
});

describe('dragMode "preview": the overlays draw after(held).layout, the layout a release commits', (): void => {
  it("02 over 03: each projected overlay is where after(swap) lays its leaf out, and the release commits that tree", async (): Promise<void> => {
    const changes: TilingLayoutNode[] = [];
    const { container } = await holdTwoOverThree({ preview: "indicator", heldLook: "title-bar", changes, dragMode: "preview" });
    const after = createLayoutTilingDrag({ layout: LAYOUT, sourceLeafId: "L2", container: CONTAINER, config: CONFIG })!.after({ kind: "swap", at: "three" });
    const overlays: HTMLElement[] = [...container.querySelectorAll<HTMLElement>("[data-hpt-projected-leaf]")];
    expect(overlays.length).toBeGreaterThan(0);
    for (const overlay of overlays) {
      const leafId: string = overlay.getAttribute("data-hpt-projected-leaf")!;
      const tile: string = (findLeafById(after.tree.layout!, leafId) as TilingLeafNode).tileId;
      const expected = after.layout.get(tile)!;
      expect(parseFloat(overlay.style.left)).toBeCloseTo(expected.x, 3);
      expect(parseFloat(overlay.style.top)).toBeCloseTo(expected.y, 3);
      expect(parseFloat(overlay.style.width)).toBeCloseTo(expected.width, 3);
      expect(parseFloat(overlay.style.height)).toBeCloseTo(expected.height, 3);
    }
    await act(async (): Promise<void> => {
      pointer(window, "pointerup", 750, 300);
      await wait(20);
    });
    expect(changes).toEqual([after.tree.layout]);
  });
});

describe("the commit tree", (): void => {
  const swap ={ leafId: "L3", action: "swap", zone: "center", place: { kind: "swap", at: "three" } } as unknown as DragResolvedTarget;

  it("a swap commits tilingDrag's after(swap).tree, the swap reducer's tree", (): void => {
    const committed = deriveDropCommitTree({ layout: LAYOUT, sourceLeafId: "L2", target: swap, container: CONTAINER, config: CONFIG });
    expect(committed).toEqual(swapLeafTiles(LAYOUT, "L2", "L3"));
  });
});
