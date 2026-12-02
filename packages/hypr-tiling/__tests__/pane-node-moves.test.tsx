/**
 * @jest-environment jsdom
 *
 * Who moves a stable pane's node: one function, the renderer's (`react/move-pane-node.ts`), for every move. React
 * never moves an element that holds a pane: the master-stack slots, the one keyed list a layout edit reorders, take
 * keys that never make React move an existing slot (`react/keep-order-keys.ts`). A slot whose order changed gets a
 * new element, and its pane goes there through the move function, which keeps it where the browser has `moveBefore`.
 *
 * The keeping move is the jsdom stand-in (`installKeepingMove`): it records every plain DOM op that carried a pane
 * outside it, which in a browser reloads the pane's iframes and drops focus.
 *
 * Stand-ins, each run once by hand: key the master slots by `slot.id` again → "no plain move" and "the whole renderer"
 * go red; key them by position → "as few panes as can move" goes red on an insert; first-appearance order → "reading
 * order" goes red.
 */
import { afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render, type RenderResult } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { insertLeafAdjacent, mergeDraggedLeafIntoTarget, removeLeafTile, swapLeafTiles } from "../engine/state";
import type {
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMovePlacement,
  TilingRenderTileProps,
  TilingTile,
} from "../engine/types";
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

const TILE_IDS: ReadonlyArray<string> = ["a", "b", "c", "d", "e", "f"];
const TILES: ReadonlyArray<TilingTile> = TILE_IDS.map((id: string): TilingTile => ({ id, title: id, accent: "amber" }));

const leaf = (tileId: string): TilingLeafNode => ({ kind: "leaf", id: `leaf-${tileId}`, tileId });
const group = (id: string, tileIds: ReadonlyArray<string>, active: string): TilingGroupNode => ({
  kind: "group",
  id,
  members: tileIds.map(leaf),
  activeMemberId: `leaf-${active}`,
});

type Slot = string | TilingGroupNode;
const slotNode = (slot: Slot): TilingLayoutNode => (typeof slot === "string" ? leaf(slot) : slot);
const slotId = (slot: Slot): string => (typeof slot === "string" ? `leaf-${slot}` : slot.id);

/** A master-stack layout: the first slot is the master, the rest stack in nested vertical splits. */
function master(slots: ReadonlyArray<Slot>): TilingLayoutNode {
  const stack = (rest: ReadonlyArray<Slot>, depth: number): TilingLayoutNode =>
    rest.length === 1
      ? slotNode(rest[0])
      : { kind: "split", id: `stack-${depth}`, axis: "vertical", ratio: 0.5, first: slotNode(rest[0]), second: stack(rest.slice(1), depth + 1) };
  if (slots.length === 1) return slotNode(slots[0]);
  return { kind: "split", id: "m", axis: "horizontal", ratio: 0.6, layoutMode: "master", first: slotNode(slots[0]), second: stack(slots.slice(1), 0) };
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

function shuffle<T>(items: ReadonlyArray<T>, random: () => number): T[] {
  const out: T[] = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j: number = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The largest total weight of a strictly increasing subsequence, by trying every subset (independent of the code under test). */
function heaviestRunWeight(values: ReadonlyArray<number>, weights: ReadonlyArray<number>): number {
  let best: number = 0;
  for (let mask = 0; mask < 1 << values.length; mask += 1) {
    let last: number = -Infinity;
    let total: number = 0;
    let increasing: boolean = true;
    for (let i = 0; i < values.length && increasing; i += 1) {
      if (((mask >> i) & 1) === 0) continue;
      increasing = values[i] > last;
      last = values[i];
      total += weights[i];
    }
    if (increasing) best = Math.max(best, total);
  }
  return best;
}

interface Probe {
  mounts: number;
  unmounts: number;
}

function Pane({ args, probes }: { args: TilingRenderTileProps; probes: Map<string, Probe> }): React.ReactElement {
  React.useEffect((): (() => void) => {
    const probe: Probe | undefined = probes.get(args.tile.id);
    if (probe != null) probe.mounts += 1;
    return (): void => {
      if (probe != null) probe.unmounts += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- counts this instance's mount once
  }, []);
  return (
    <article data-tile-id={args.tile.id} tabIndex={0}>
      <input data-input={args.tile.id} />
    </article>
  );
}

function view(layout: TilingLayoutNode, maximizedLeafId: string | null, probes: Map<string, Probe>): React.ReactElement {
  return (
    <TilingRenderer
      layout={layout}
      tiles={TILES}
      config={{ gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 }}
      onLayoutChange={(): void => {}}
      paneIdentity="stable"
      maximizedLeafId={maximizedLeafId}
      onMaximizedLeafChange={(): void => {}}
      renderTile={(args: TilingRenderTileProps): React.ReactNode => <Pane key={args.tile.id} args={args} probes={probes} />}
    />
  );
}

const probesFor = (): Map<string, Probe> =>
  new Map<string, Probe>(TILE_IDS.map((id: string): [string, Probe] => [id, { mounts: 0, unmounts: 0 }]));

const wrappers = (container: HTMLElement): HTMLElement[] => Array.from(container.querySelectorAll<HTMLElement>("[data-hpt-pane]"));
const tileOf = (node: Node): string => (node instanceof Element ? (node.getAttribute("data-hpt-pane") ?? "") : "");

/** Every pane wrapper and the slot element it sits in. */
function seats(container: HTMLElement): Map<string, Element | null> {
  return new Map(
    wrappers(container).map((wrapper: HTMLElement): [string, Element | null] => [tileOf(wrapper), wrapper.closest("[data-hpt-pane-slot]")]),
  );
}

const leavesOf = (node: TilingLayoutNode): TilingLeafNode[] =>
  node.kind === "leaf" ? [node] : node.kind === "group" ? [...node.members] : [...leavesOf(node.first), ...leavesOf(node.second)];

/** Shown: no ancestor (inline styles, as the renderer writes them) is `display: none`. */
function isDisplayed(element: Element): boolean {
  for (let at: Element | null = element; at != null; at = at.parentElement) {
    if (at instanceof HTMLElement && at.style.display === "none") return false;
  }
  return true;
}

/**
 * Runs `step` with the plain DOM ops watched (no keeping move): returns each op that carried a pane, as the pane's
 * tile and whether the op took the pane's own wrapper (the renderer's move function) or an element holding it (React).
 */
function opsOn(container: HTMLElement, step: () => void): Array<{ tile: string; own: boolean }> {
  const ops: Array<{ tile: string; own: boolean }> = [];
  const watched: HTMLElement[] = wrappers(container);
  const note = (node: Node): void => {
    for (const wrapper of watched) {
      if (node === wrapper || node.contains(wrapper)) ops.push({ tile: tileOf(wrapper), own: node === wrapper });
    }
  };
  /* eslint-disable @typescript-eslint/unbound-method -- the originals, called back with their own `this` */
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
  return ops;
}

/** One seeded master-stack edit: a reorder, a rotate, a swap of two slots, an insert or a removal of `f`. */
function masterEdit(slots: ReadonlyArray<Slot>, random: () => number): { slots: Slot[]; label: string } {
  const pick: number = random();
  if (pick < 0.35) return { slots: shuffle(slots, random), label: "reorder" };
  if (pick < 0.5) return { slots: [...slots.slice(1), slots[0]], label: "rotate" };
  if (pick < 0.65) {
    const out: Slot[] = [...slots];
    const i: number = Math.floor(random() * out.length);
    const j: number = Math.floor(random() * out.length);
    [out[i], out[j]] = [out[j], out[i]];
    return { slots: out, label: `swap ${i} ${j}` };
  }
  if (slots.includes("f")) return { slots: slots.filter((slot: Slot): boolean => slot !== "f"), label: "remove f" };
  const at: number = Math.floor(random() * (slots.length + 1));
  return { slots: [...slots.slice(0, at), "f", ...slots.slice(at)], label: `insert f at ${at}` };
}

describe("React never moves an element that holds a pane", (): void => {
  it("master-stack edits: no plain move, as few panes as can move, one instance, each pane in its own slot (seeded)", (): void => {
    const recorder: KeepingMoveRecorder = installKeepingMove();
    try {
      for (let run = 0; run < 40; run += 1) {
        const random: () => number = mulberry32(run + 1);
        const probes: Map<string, Probe> = probesFor();
        let slots: Slot[] = ["a", "b", "c", group("g", ["d", "e"], "d")];
        const result: RenderResult = render(view(master(slots), null, probes));
        for (let step = 0; step < 10; step += 1) {
          recorder.watch(wrappers(result.container));
          const before: Slot[] = slots;
          const edit = masterEdit(slots, random);
          slots = edit.slots;
          const plainBefore: number = recorder.plain.length;
          const keptBefore: number = recorder.kept.length;
          const mountedBefore: Set<string> = new Set(wrappers(result.container).map(tileOf));
          result.rerender(view(master(slots), null, probes));
          const where = `run ${run} step ${step} (${edit.label}: ${before.map(slotId).join(" ")} -> ${slots.map(slotId).join(" ")})`;
          const slotOfTile: Map<string, string> = new Map();
          for (const slot of slots) for (const l of leavesOf(slotNode(slot))) slotOfTile.set(l.tileId, slotId(slot));
          // (A tile that left the layout unmounts: React removes its pane, which is no move.)
          const plain: string[] = recorder.plain
            .slice(plainBefore)
            .filter((entry) => slotOfTile.has(tileOf(entry.node)))
            .map((entry) => `${entry.op} ${tileOf(entry.node)}`);
          expect({ where, plain }).toEqual({ where, plain: [] });
          // The panes that moved: the survivors' mounted panes minus the heaviest run of slots still in their old
          // order (a slot weighs the panes it held mounted), never more.
          // (A removed tile's pane goes back to the pool as it unmounts: not a slot's move.)
          const movedPanes: Set<string> = new Set(
            recorder.kept
              .slice(keptBefore)
              .map((node: Node): string => tileOf(node))
              .filter((tileId: string): boolean => slotOfTile.has(tileId)),
          );
          const oldIndex: Map<string, number> = new Map(before.map((slot: Slot, index: number): [string, number] => [slotId(slot), index]));
          const survivorSlots: Slot[] = slots.filter((slot: Slot): boolean => oldIndex.has(slotId(slot)));
          const survivors: number[] = survivorSlots.map((slot: Slot): number => oldIndex.get(slotId(slot)) as number);
          const weights: number[] = survivorSlots.map(
            (slot: Slot): number => leavesOf(slotNode(slot)).filter((l: TilingLeafNode): boolean => mountedBefore.has(l.tileId)).length,
          );
          const totalWeight: number = weights.reduce((sum: number, w: number): number => sum + w, 0);
          expect({ where, movedPanes: movedPanes.size }).toEqual({ where, movedPanes: totalWeight - heaviestRunWeight(survivors, weights) });
          const held: Set<string> = new Set(leavesOf(master(slots)).map((l: TilingLeafNode): string => l.tileId));
          for (const [tileId, slot] of seats(result.container)) {
            if (!held.has(tileId)) continue;
            expect({ where, tileId, slot: slot?.getAttribute("data-hpt-pane-slot") ?? null }).toEqual({ where, tileId, slot: tileId });
          }
          for (const tileId of held) {
            const probe: Probe = probes.get(tileId) as Probe;
            // One live instance (a tile removed and added again mounts again, as it should).
            if (probe.mounts > 0) expect({ where, tileId, live: probe.mounts - probe.unmounts }).toEqual({ where, tileId, live: 1 });
          }
        }
        cleanup();
      }
    } finally {
      recorder.uninstall();
    }
  });

  it("reading order: the shown panes of a master-stack are in the document in slot order, master first (seeded)", (): void => {
    for (let run = 0; run < 30; run += 1) {
      const random: () => number = mulberry32(500 + run);
      const probes: Map<string, Probe> = probesFor();
      let slots: Slot[] = ["a", "b", "c", group("g", ["d", "e"], "d")];
      const result: RenderResult = render(view(master(slots), null, probes));
      for (let step = 0; step < 10; step += 1) {
        slots = masterEdit(slots, random).slots;
        result.rerender(view(master(slots), null, probes));
        const expected: string[] = slots.map((slot: Slot): string =>
          typeof slot === "string" ? slot : (slot.members.find((m) => m.id === slot.activeMemberId)?.tileId ?? ""),
        );
        const drawn: string[] = wrappers(result.container)
          .filter((wrapper: HTMLElement): boolean => isDisplayed(wrapper) && wrapper.closest("[data-hpt-pane-pool]") == null)
          .map(tileOf);
        expect({ where: `run ${run} step ${step}`, drawn }).toEqual({ where: `run ${run} step ${step}`, drawn: expected });
      }
      cleanup();
    }
  });

  it("without the keeping move: every op that carries a pane takes the pane's own node (the move function), never an element holding it; focus stays on the moved input", (): void => {
    for (let run = 0; run < 30; run += 1) {
      const random: () => number = mulberry32(900 + run);
      const probes: Map<string, Probe> = probesFor();
      let slots: Slot[] = ["a", "b", "c", group("g", ["d", "e"], "d")];
      const result: RenderResult = render(view(master(slots), null, probes));
      for (let step = 0; step < 8; step += 1) {
        const focusTile: string = ["a", "b", "c"][Math.floor(random() * 3)];
        const input: HTMLInputElement | null = result.container.querySelector<HTMLInputElement>(`[data-input="${focusTile}"]`);
        act((): void => input?.focus());
        const edit = masterEdit(slots, random);
        slots = edit.slots;
        const ops = opsOn(result.container, (): void => {
          result.rerender(view(master(slots), null, probes));
        });
        const where = `run ${run} step ${step} (${edit.label})`;
        expect({ where, byReact: ops.filter((op) => !op.own).map((op) => op.tile) }).toEqual({ where, byReact: [] });
        if (input != null && input.isConnected) {
          expect({ where, focused: document.activeElement === input }).toEqual({ where, focused: true });
        }
      }
      cleanup();
    }
  });

  it("the whole renderer: no plain move across master and dwindle edits, swaps, inserts, folds, removals and maximize (seeded)", (): void => {
    const recorder: KeepingMoveRecorder = installKeepingMove();
    try {
      for (let run = 0; run < 60; run += 1) {
        const random: () => number = mulberry32(0x6d00 + run);
        const pickOf = <T,>(items: ReadonlyArray<T>): T => items[Math.floor(random() * items.length)];
        const probes: Map<string, Probe> = probesFor();
        let layout: TilingLayoutNode = master(["a", "b", group("g", ["c", "d"], "c"), "e", "f"]);
        let maximized: string | null = null;
        const result: RenderResult = render(view(layout, maximized, probes));
        for (let step = 0; step < 12; step += 1) {
          recorder.watch(wrappers(result.container));
          const leaves: TilingLeafNode[] = leavesOf(layout);
          const kind: number = Math.floor(random() * 6);
          let label: string;
          if (kind === 0 && layout.kind === "split") {
            layout = { ...layout, layoutMode: layout.layoutMode === "master" ? undefined : "master" };
            label = `layout mode ${layout.layoutMode ?? "dwindle"}`;
          } else if (kind === 1 && leaves.length >= 2) {
            const [x, y] = [pickOf(leaves), pickOf(leaves)];
            layout = swapLeafTiles(layout, x.id, y.id);
            label = `swap ${x.id} ${y.id}`;
          } else if (kind === 2 && leaves.length >= 2) {
            const [x, y] = [pickOf(leaves), pickOf(leaves)];
            const placement: TilingMovePlacement = pickOf(["left", "right", "top", "bottom"] as const);
            layout = insertLeafAdjacent(layout, x.id, y.id, placement);
            label = `insert ${x.id} ${placement} of ${y.id}`;
          } else if (kind === 3 && leaves.length >= 2) {
            const [x, y] = [pickOf(leaves), pickOf(leaves)];
            layout = mergeDraggedLeafIntoTarget(layout, x.id, y.id);
            label = `fold ${x.id} into ${y.id}`;
          } else if (kind === 4 && leaves.length > 3) {
            const gone: TilingLeafNode = pickOf(leaves);
            layout = removeLeafTile(layout, gone.id);
            label = `remove ${gone.id}`;
          } else {
            maximized = maximized == null ? pickOf(leaves).id : null;
            label = `maximize ${maximized}`;
          }
          if (maximized != null && !leavesOf(layout).some((l: TilingLeafNode): boolean => l.id === maximized)) maximized = null;
          const plainBefore: number = recorder.plain.length;
          result.rerender(view(layout, maximized, probes));
          const where = `run ${run} step ${step} (${label})`;
          // (A tile that left the layout unmounts: React removes its pane, which is no move.)
          const held: Set<string> = new Set(leavesOf(layout).map((l: TilingLeafNode): string => l.tileId));
          const plain: string[] = recorder.plain
            .slice(plainBefore)
            .filter((entry) => held.has(tileOf(entry.node)))
            .map((entry) => `${entry.op} ${tileOf(entry.node)}`);
          expect({ where, plain }).toEqual({ where, plain: [] });
          for (const l of leavesOf(layout)) {
            const probe: Probe = probes.get(l.tileId) as Probe;
            if (probe.mounts > 0) expect({ where, tile: l.tileId, live: probe.mounts - probe.unmounts }).toEqual({ where, tile: l.tileId, live: 1 });
          }
        }
        cleanup();
      }
    } finally {
      recorder.uninstall();
    }
  });
});
