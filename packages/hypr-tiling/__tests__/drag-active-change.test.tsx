/**
 * @jest-environment jsdom
 *
 * `onDragActiveChange(active)` and the render arg `isDragActive`: one fact, from a pane's lift to the end of its drop.
 *
 * - D1, edges: seeded gestures (mouse, pen, touch; a press under the threshold; a lift ending in a drop that changes
 *   the tree, a release at home, Escape, a window blur, a pointer cancel, a hidden page, an unmount; a second pointer
 *   mid-drag). The callback is never called at mount, alternates starting with `true`, says `true` once per lift and
 *   `false` once per end, and a drop's `false` comes after its `onLayoutChange`. Floors: 30 per end kind (10 for the
 *   unmount), 20 presses under the threshold (no call), 10 second pointers. A spring-load carry is one drag: in
 *   `spring-load-maximized.test.tsx`.
 * - D2, one value: at every step of a drag every drawn pane's `isDragActive` equals the callback's last value. Floor:
 *   200 checks while a drag is active.
 * - D4, held across an equal tree: a host that hands back an equal tree as a new object mid-drag gets the drop it
 *   would have got without (swap, insert and join targets); a host that hands back another tree mid-drag gets the
 *   drop a drag started on that tree gives at the same point. A scroll or resize that only moves the viewport mid-drag
 *   keeps the drag. Floors: 20 equal-tree re-renders, 10 other-tree re-renders, 10 viewport moves.
 *
 * Red controls (`scripts/drag-active-mutants.mjs`): `false` at the start of settling, before `onLayoutChange` (D1);
 * `false`/`true` across a spring-load carry (the carry test); layouts compared by identity in the drag's hit session
 * (D4's dwell case, in `fold-drag-renderer.test.tsx`: a rebuilt hit gives the same places, so the drops here pass on
 * it; it loses a spine open's settle, which an equal tree handed back on every frame shows).
 */
import { describe, expect, it, jest } from "@jest/globals";
import { act } from "@testing-library/react";
import type { TilingInteractionCapabilities, TilingLayoutNode } from "../engine/types";
import { resolveLayoutGeometry } from "../engine/leaf-geometry";
import { seeded } from "./golden/cases";
import { pick, type Random } from "./multi-selection-fixture";
import { CONTAINER, GEOMETRY, installProbeDom, pointer, resizeContainer, wait } from "./helpers/probe-dom";
import { mountProbe, QUIET, type Probe } from "./helpers/probe-host";

installProbeDom();
// Real timers: each gesture waits for the renderer's frames.
jest.setTimeout(240_000);

const INTERACTION: TilingInteractionCapabilities = {
  ...QUIET,
  dragRecovery: { enable: true, maxDraggingIdleMs: 5000 },
  touchDrag: { longPressMs: 20 },
};

const leaf = (id: string, tileId: string) => ({ kind: "leaf" as const, id, tileId });
/** A | (B / C) */
const SCENE: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: leaf("A", "a"),
  second: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("B", "b"), second: leaf("C", "c") },
};

const CONFIG = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 40 };

/** Each pane of `layout` at its rest rect (tile id: the leaf id in lower case). */
function layOut(layout: TilingLayoutNode = SCENE): void {
  GEOMETRY.clear();
  for (const [id, rect] of resolveLayoutGeometry(layout, { x: 0, y: 0, ...CONTAINER }, CONFIG).leaves) {
    GEOMETRY.set(id.toLowerCase(), { x: rect.x, y: rect.y, width: rect.width, height: rect.height });
  }
}

function mount(layout: TilingLayoutNode = SCENE): Probe {
  layOut(layout);
  return mountProbe({
    layout,
    config: CONFIG,
    interaction: INTERACTION,
    focused: "A",
    props: { paneIdentity: "stable", dragPreview: "indicator", heldLook: "none" },
  });
}

function drags(probe: Probe): boolean[] {
  return probe.events().flatMap((event) => (event.kind === "drag" ? [event.active] : []));
}

/** D2: every drawn pane's arg equals the callback's last value. */
function agree(probe: Probe): number {
  const values: boolean[] = drags(probe);
  const last: boolean = values.length > 0 ? values[values.length - 1] : false;
  let checks = 0;
  for (const leafId of probe.drawn()) {
    const args = probe.args(leafId);
    if (args == null) continue;
    expect({ leafId, isDragActive: args.isDragActive }).toEqual({ leafId, isDragActive: last });
    if (last) checks += 1;
  }
  return checks;
}

async function step(run: () => unknown, ms: number = 30): Promise<void> {
  await act(async (): Promise<void> => {
    run();
    await wait(ms);
  });
}

/** Press A's title bar and move past the threshold (a touch holds still first, until it has picked the pane up). */
async function lift(probe: Probe, pointerType: string): Promise<void> {
  await step((): void => pointer(probe.header("A"), "pointerdown", 100, 10, { pointerType }), 10);
  // The hold is timed from when the press is drawn, which takes as long as the machine is busy: waited for, not timed.
  for (let waited = 0; pointerType === "touch" && drags(probe).length === 0 && waited < 5000; waited += 10) {
    await step((): void => undefined, 10);
  }
  await step((): void => pointer(window, "pointermove", 120, 40, { pointerType }));
  await step((): void => pointer(window, "pointermove", 150, 80, { pointerType }));
}

type End = "drop" | "home" | "escape" | "blur" | "cancel" | "hidden" | "unmount";
const ENDS: ReadonlyArray<End> = ["drop", "home", "escape", "blur", "cancel", "hidden", "unmount"];

describe("D1 and D2: the callback's edges, and one value with the render arg", (): void => {
  it("over seeded gestures", async (): Promise<void> => {
    const perEnd = new Map<string, number>();
    let underThreshold = 0;
    let secondPointers = 0;
    let checks = 0;
    const random: Random = seeded(77);
    for (let n = 0; n < 236; n += 1) {
      const pointerType: string = pick(random, ["mouse", "pen", "touch"]);
      const probe: Probe = mount();
      expect(drags(probe)).toEqual([]);
      if (n % 12 === 11) {
        // A press that never passes the threshold: no call.
        await step((): void => pointer(probe.header("A"), "pointerdown", 100, 10, { pointerType: "mouse" }));
        await step((): void => pointer(window, "pointermove", 102, 11, { pointerType: "mouse" }));
        await step((): void => pointer(window, "pointerup", 102, 11, { pointerType: "mouse" }));
        expect({ n, values: drags(probe) }).toEqual({ n, values: [] });
        underThreshold += 1;
        probe.unmount();
        continue;
      }
      const end: End = ENDS[n % ENDS.length];
      await lift(probe, pointerType);
      expect({ n, pointerType, values: drags(probe) }).toEqual({ n, pointerType, values: [true] });
      checks += agree(probe);
      for (let frame = 0; frame < 4; frame += 1) {
        await step((): void => pointer(window, "pointermove", 100 + Math.floor(random() * 800), 20 + Math.floor(random() * 560), { pointerType }), 5);
        checks += agree(probe);
      }
      if (n % 7 === 3 && pointerType !== "touch") {
        // A second pointer during a mouse's or pen's drag starts nothing and ends nothing (a finger's: the next test).
        await step((): void => pointer(probe.header("B"), "pointerdown", 600, 10, { pointerType: "touch", pointerId: 2 }));
        await step((): void => pointer(window, "pointerup", 600, 10, { pointerType: "touch", pointerId: 2, buttons: 0 }));
        expect({ n, values: drags(probe) }).toEqual({ n, values: [true] });
        secondPointers += 1;
      }
      const layoutsBefore: number = probe.events().filter((event) => event.kind === "layout").length;
      if (end === "drop") {
        await step((): void => pointer(window, "pointermove", 750, 150, { pointerType }));
        await step((): void => pointer(window, "pointerup", 750, 150, { pointerType }), 60);
      } else if (end === "home") {
        await step((): void => pointer(window, "pointermove", 150, 80, { pointerType }));
        await step((): void => pointer(window, "pointerup", 150, 80, { pointerType }), 60);
      } else if (end === "escape") {
        await step(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true })), 60);
      } else if (end === "blur") {
        await step((): void => pointer(window, "pointermove", 150, 80, { pointerType }));
        await step(() => window.dispatchEvent(new Event("blur")), 60);
      } else if (end === "cancel") {
        await step((): void => pointer(window, "pointercancel", 150, 80, { pointerType, buttons: 0 }), 60);
      } else if (end === "hidden") {
        await step((): void => pointer(window, "pointermove", 150, 80, { pointerType }));
        Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
        Object.defineProperty(document, "hidden", { configurable: true, value: true });
        await step(() => document.dispatchEvent(new Event("visibilitychange")), 60);
        delete (document as unknown as Record<string, unknown>).visibilityState;
        delete (document as unknown as Record<string, unknown>).hidden;
      } else {
        act((): void => probe.unmount());
      }
      const values: boolean[] = drags(probe);
      expect({ n, end, pointerType, values }).toEqual({ n, end, pointerType, values: [true, false] });
      if (end !== "unmount") checks += agree(probe);
      const events = probe.events();
      const falseAt: number = events.findIndex((event) => event.kind === "drag" && !event.active);
      const layoutAt: number[] = events.flatMap((event, index) => (event.kind === "layout" ? [index] : []));
      if (end === "drop") {
        expect({ n, dropped: layoutAt.length > layoutsBefore }).toEqual({ n, dropped: true });
      }
      for (const at of layoutAt) expect({ n, end, layoutBeforeFalse: at < falseAt }).toEqual({ n, end, layoutBeforeFalse: true });
      perEnd.set(end, (perEnd.get(end) ?? 0) + 1);
      if (end !== "unmount") probe.unmount();
    }
    console.log(`D1 ends: ${JSON.stringify(Object.fromEntries(perEnd))}; under threshold ${underThreshold}; second pointers ${secondPointers}; D2 checks ${checks}`);
    for (const end of ENDS) expect({ end, enough: (perEnd.get(end) ?? 0) >= 30 }).toEqual({ end, enough: true });
    expect(underThreshold).toBeGreaterThanOrEqual(19);
    expect(secondPointers).toBeGreaterThanOrEqual(10);
    expect(checks).toBeGreaterThanOrEqual(200);
  });

  it("a second finger ends a finger's drag, once, and drops nothing", async (): Promise<void> => {
    const probe: Probe = mount();
    await lift(probe, "touch");
    await step((): void => pointer(window, "pointermove", 750, 150, { pointerType: "touch" }));
    expect(drags(probe)).toEqual([true]);
    await step((): void => pointer(probe.header("B"), "pointerdown", 600, 10, { pointerType: "touch", pointerId: 2 }), 60);
    expect(drags(probe)).toEqual([true, false]);
    agree(probe);
    await step((): void => pointer(window, "pointerup", 600, 10, { pointerType: "touch", pointerId: 2 }));
    await step((): void => pointer(window, "pointermove", 750, 160, { pointerType: "touch" }));
    await step((): void => pointer(window, "pointerup", 750, 160, { pointerType: "touch" }), 60);
    expect(drags(probe)).toEqual([true, false]);
    expect(probe.events().filter((event) => event.kind === "layout")).toEqual([]);
  });
});

/** Swap (a pane's centre), insert (a pane's edge) and join (a pane's title bar) points on B and C. */
const TARGETS: ReadonlyArray<{ name: string; x: number; y: number }> = [
  { name: "swap B", x: 750, y: 150 },
  { name: "insert B left", x: 520, y: 150 },
  { name: "insert C bottom", x: 750, y: 590 },
  { name: "join B", x: 750, y: 10 },
  { name: "join C", x: 750, y: 310 },
];

/** A drag to (x, y); `midDrag` (a host re-render) runs before every frame after the first, and before the release. */
async function dragTo(probe: Probe, x: number, y: number, midDrag?: () => void): Promise<string | null> {
  const rerender = (): void => {
    if (midDrag != null) {
      midDrag();
      layOut(probe.layout());
    }
  };
  await lift(probe, "mouse");
  await step((): void => pointer(window, "pointermove", x - 5, y));
  rerender();
  await step((): void => pointer(window, "pointermove", x, y));
  rerender();
  await step((): void => pointer(window, "pointermove", x, y));
  rerender();
  const seat: string | null = probe.container.querySelector("[data-hpt-drag-held]")?.getAttribute("data-hpt-drag-held") ?? null;
  await step((): void => pointer(window, "pointerup", x, y), 60);
  return seat;
}

function committed(probe: Probe): string {
  return JSON.stringify(probe.layout());
}

describe("D4, a drag held across a host re-render", (): void => {
  it("an equal tree as a new object mid-drag gives the drop without it, over swap, insert and join targets", async (): Promise<void> => {
    let runs = 0;
    const names = new Set<string>();
    for (let n = 0; n < 20; n += 1) {
      const target = TARGETS[n % TARGETS.length];
      const plain: Probe = mount();
      const expectedSeat: string | null = await dragTo(plain, target.x, target.y);
      const expected: string = committed(plain);
      plain.unmount();
      const probe: Probe = mount();
      const seat: string | null = await dragTo(probe, target.x, target.y, (): void =>
        probe.setProps({ layout: JSON.parse(JSON.stringify(probe.layout())) as TilingLayoutNode }),
      );
      expect({ n, target: target.name, seat }).toEqual({ n, target: target.name, seat: expectedSeat });
      expect({ n, target: target.name, layout: committed(probe) }).toEqual({ n, target: target.name, layout: expected });
      expect({ n, changed: expected !== JSON.stringify(SCENE) }).toEqual({ n, changed: true });
      names.add(target.name);
      probe.unmount();
      runs += 1;
    }
    expect(runs).toBeGreaterThanOrEqual(20);
    expect(names.size).toBe(TARGETS.length);
  });

  it("an equal tree as a new object mid-drag keeps a release over the lifted pane at home", async (): Promise<void> => {
    const HOME: ReadonlyArray<{ x: number; y: number }> = [
      { x: 150, y: 80 },
      { x: 250, y: 300 },
      { x: 60, y: 520 },
    ];
    for (let n = 0; n < 10; n += 1) {
      const point = HOME[n % HOME.length];
      const plain: Probe = mount();
      const expectedSeat: string | null = await dragTo(plain, point.x, point.y);
      const expected: string = committed(plain);
      plain.unmount();
      const probe: Probe = mount();
      const seat: string | null = await dragTo(probe, point.x, point.y, (): void =>
        probe.setProps({ layout: JSON.parse(JSON.stringify(probe.layout())) as TilingLayoutNode }),
      );
      expect({ n, point, seat, layout: committed(probe) }).toEqual({ n, point, seat: expectedSeat, layout: expected });
      probe.unmount();
    }
  });

  it("another tree mid-drag gives the drop a drag on that tree gives at the same point", async (): Promise<void> => {
    const OTHER: TilingLayoutNode = { ...SCENE, ratio: 0.4, second: { ...(SCENE as { second: TilingLayoutNode }).second, axis: "horizontal" } as TilingLayoutNode };
    for (let n = 0; n < 10; n += 1) {
      const target = TARGETS[n % TARGETS.length];
      const reference: Probe = mount(OTHER);
      await dragTo(reference, target.x, target.y);
      const expected: string = committed(reference);
      reference.unmount();
      const probe: Probe = mount();
      await dragTo(probe, target.x, target.y, (): void => probe.setProps({ layout: OTHER }));
      expect({ n, target: target.name, layout: committed(probe) }).toEqual({ n, target: target.name, layout: expected });
      probe.unmount();
    }
  });

  it("a resize or scroll that only moves the viewport mid-drag keeps the drag", async (): Promise<void> => {
    for (let n = 0; n < 10; n += 1) {
      const probe: Probe = mount();
      await lift(probe, "mouse");
      if (n % 2 === 0) {
        resizeContainer(CONTAINER.width + 1 + n, CONTAINER.height);
      } else {
        await step(() => window.dispatchEvent(new Event("scroll")));
      }
      await step((): void => pointer(window, "pointermove", 160, 90));
      expect({ n, values: drags(probe) }).toEqual({ n, values: [true] });
      expect(probe.container.querySelector("[data-hpt-lifted]")).not.toBeNull();
      await step((): void => pointer(window, "pointerup", 160, 90), 60);
      expect({ n, values: drags(probe) }).toEqual({ n, values: [true, false] });
      probe.unmount();
    }
  });
});
