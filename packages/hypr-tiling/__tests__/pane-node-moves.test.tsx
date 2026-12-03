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
 *
 * A maximize moves no pane at all: the maximized pane is drawn over the whole box from its own place (each split,
 * master-stack and group on its way gives it the whole box and hides the rest by display), and every other pane stays
 * hidden in its own. The seeded maximize cases go red on a renderer that draws the maximized pane in a container of
 * its own.
 */
import { afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render, type RenderResult } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { insertLeafAdjacent, mergeDraggedLeafIntoTarget, removeLeafTile, swapLeafTiles } from "../engine/state";
import type {
  TilingGroupNode,
  TilingLayoutConfig,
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
function master(slots: ReadonlyArray<Slot>, id: string = "m"): TilingLayoutNode {
  const stack = (rest: ReadonlyArray<Slot>, depth: number): TilingLayoutNode =>
    rest.length === 1
      ? slotNode(rest[0])
      : { kind: "split", id: `stack-${depth}`, axis: "vertical", ratio: 0.5, first: slotNode(rest[0]), second: stack(rest.slice(1), depth + 1) };
  if (slots.length === 1) return slotNode(slots[0]);
  return { kind: "split", id, axis: "horizontal", ratio: 0.6, layoutMode: "master", first: slotNode(slots[0]), second: stack(slots.slice(1), 0) };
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

const CONFIG: TilingLayoutConfig = { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 };

function view(
  layout: TilingLayoutNode,
  maximizedLeafId: string | null,
  probes: Map<string, Probe>,
  keepGroupTabStrip: boolean = true,
  config: TilingLayoutConfig = CONFIG,
): React.ReactElement {
  return (
    <TilingRenderer
      layout={layout}
      tiles={TILES}
      config={config}
      onLayoutChange={(): void => {}}
      paneIdentity="stable"
      maximizedLeafId={maximizedLeafId}
      onMaximizedLeafChange={(): void => {}}
      interaction={{ maximize: { keepGroupTabStrip } }}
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
  it.each([false, true])("master-stack edits (the master split's id changed with each: %s): no plain move, as few panes as can move, one instance, each pane in its own slot (seeded)", (renamed: boolean): void => {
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
          result.rerender(view(master(slots, renamed ? `m${step + 1}` : "m"), null, probes));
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
          const kind: number = Math.floor(random() * 7);
          let label: string;
          // A group of the layout, given a new id (members and active tab kept), when there is one.
          const renameAGroup = (node: TilingLayoutNode): TilingLayoutNode => {
            if (node.kind === "leaf") return node;
            if (node.kind === "group") return { ...node, id: `${node.id}-r${step}` };
            const first: TilingLayoutNode = renameAGroup(node.first);
            if (first !== node.first) return { ...node, first };
            const second: TilingLayoutNode = renameAGroup(node.second);
            return second !== node.second ? { ...node, second } : node;
          };
          if (kind === 6 && renameAGroup(layout) !== layout) {
            layout = renameAGroup(layout);
            label = "rename a group";
          } else if (kind === 0 && layout.kind === "split") {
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

/** The layout with group `groupId` showing `memberId`. */
function showing(layout: TilingLayoutNode, groupId: string, memberId: string): TilingLayoutNode {
  if (layout.kind === "leaf") return layout;
  if (layout.kind === "group") return layout.id === groupId ? { ...layout, activeMemberId: memberId } : layout;
  return { ...layout, first: showing(layout.first, groupId, memberId), second: showing(layout.second, groupId, memberId) };
}

const groupsOf = (node: TilingLayoutNode): TilingGroupNode[] =>
  node.kind === "leaf" ? [] : node.kind === "group" ? [node] : [...groupsOf(node.first), ...groupsOf(node.second)];

const articleOf = (container: HTMLElement, tileId: string): HTMLElement | null =>
  container.querySelector<HTMLElement>(`[data-hpt-pane="${tileId}"] article[data-tile-id="${tileId}"]`);

/** Renders `layout` and shows every group member once, so every pane is mounted; ends on `layout` as given. */
function renderAllMounted(
  layout: TilingLayoutNode,
  probes: Map<string, Probe>,
  keepGroupTabStrip: boolean,
  config: TilingLayoutConfig = CONFIG,
): RenderResult {
  const result: RenderResult = render(view(layout, null, probes, keepGroupTabStrip, config));
  for (const g of groupsOf(layout)) {
    for (const member of g.members) result.rerender(view(showing(layout, g.id, member.id), null, probes, keepGroupTabStrip, config));
  }
  result.rerender(view(layout, null, probes, keepGroupTabStrip, config));
  return result;
}

/**
 * Maximizes and restores `target`: no DOM op carries any pane (not its own node, not an element holding it), every
 * pane keeps its slot element, the maximized pane alone is shown, and its group (if any) shows it, with the strip
 * only where the strip is kept.
 */
function expectMaximizeMovesNothing(
  result: RenderResult,
  layout: TilingLayoutNode,
  target: TilingLeafNode,
  probes: Map<string, Probe>,
  keepGroupTabStrip: boolean,
  where: string,
  config: TilingLayoutConfig = CONFIG,
): void {
  const restSeats: Map<string, Element | null> = seats(result.container);
  const shownAtRest: string[] = leavesOf(layout)
    .map((l: TilingLeafNode): string => l.tileId)
    .filter((tileId: string): boolean => isDisplayed(articleOf(result.container, tileId) as HTMLElement));
  const onMaximize = opsOn(result.container, (): void => {
    result.rerender(view(layout, target.id, probes, keepGroupTabStrip, config));
  });
  expect({ where, onMaximize }).toEqual({ where, onMaximize: [] });
  expect({ where, seats: [...seats(result.container)] }).toEqual({ where, seats: [...restSeats] });
  const shown: string[] = leavesOf(layout)
    .map((l: TilingLeafNode): string => l.tileId)
    .filter((tileId: string): boolean => isDisplayed(articleOf(result.container, tileId) as HTMLElement));
  expect({ where, shown }).toEqual({ where, shown: [target.tileId] });
  const ownGroup: TilingGroupNode | undefined = groupsOf(layout).find((g: TilingGroupNode): boolean =>
    g.members.some((m: TilingLeafNode): boolean => m.id === target.id),
  );
  if (ownGroup != null) {
    const strips: HTMLElement[] = Array.from(
      result.container.querySelectorAll<HTMLElement>(`[data-group-id="${ownGroup.id}"] [data-hpt-group-tab-placement]`),
    ).filter(isDisplayed);
    expect({ where, strip: strips.length }).toEqual({ where, strip: keepGroupTabStrip ? 1 : 0 });
  }
  const onRestore = opsOn(result.container, (): void => {
    result.rerender(view(layout, null, probes, keepGroupTabStrip, config));
  });
  expect({ where, onRestore }).toEqual({ where, onRestore: [] });
  const shownAfter: string[] = leavesOf(layout)
    .map((l: TilingLeafNode): string => l.tileId)
    .filter((tileId: string): boolean => isDisplayed(articleOf(result.container, tileId) as HTMLElement));
  expect({ where, shownAfter }).toEqual({ where, shownAfter: shownAtRest });
}

describe("a master-stack keeps its slot elements across a switch of pane identity and a change of its id", (): void => {
  const identityView = (layout: TilingLayoutNode, paneIdentity: "slot" | "stable", probes: Map<string, Probe>): React.ReactElement => (
    <TilingRenderer
      layout={layout}
      tiles={TILES}
      config={CONFIG}
      onLayoutChange={(): void => {}}
      paneIdentity={paneIdentity}
      renderTile={(args: TilingRenderTileProps): React.ReactNode => <Pane key={args.tile.id} args={args} probes={probes} />}
    />
  );
  /** The root master-stack's slot elements, in document order. */
  const slotElements = (container: HTMLElement): Element[] =>
    Array.from(container.querySelector("[data-hpt-tree] > section")?.children ?? []);
  /** Runs `step` and returns each slot element that was there before and that the DOM moved (React's own moves). */
  function slotMoves(container: HTMLElement, step: () => void): string[] {
    const before: Element[] = slotElements(container);
    const moved: string[] = [];
    /* eslint-disable @typescript-eslint/unbound-method -- the originals, called back with their own `this` */
    const insertBefore = Node.prototype.insertBefore;
    const appendChild = Node.prototype.appendChild;
    /* eslint-enable @typescript-eslint/unbound-method */
    const note = (node: Node): void => {
      const at: number = before.indexOf(node as Element);
      if (at >= 0 && node.isConnected) moved.push(`slot ${at}`);
    };
    Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, child: Node | null): T {
      note(node);
      return insertBefore.call(this, node, child) as T;
    };
    Node.prototype.appendChild = function <T extends Node>(this: Node, node: T): T {
      note(node);
      return appendChild.call(this, node) as T;
    };
    try {
      step();
    } finally {
      Node.prototype.insertBefore = insertBefore;
      Node.prototype.appendChild = appendChild;
    }
    return moved;
  }

  it("the switch from slot to stable identity keeps every slot element", (): void => {
    const probes: Map<string, Probe> = probesFor();
    const layout: TilingLayoutNode = master(["a", "b", "c", group("g", ["d", "e"], "d")]);
    const result: RenderResult = render(identityView(layout, "slot", probes));
    const before: Element[] = slotElements(result.container);
    expect(before).toHaveLength(4);
    result.rerender(identityView(layout, "stable", probes));
    const after: Element[] = slotElements(result.container);
    expect(after.map((element: Element): boolean => before.includes(element))).toEqual([true, true, true, true]);
  });

  it("the switch with a reorder in the same update: React moves no slot element, and the run still in order keeps its elements", (): void => {
    const probes: Map<string, Probe> = probesFor();
    const result: RenderResult = render(identityView(master(["a", "b", "c", "d"]), "slot", probes));
    const before: Element[] = slotElements(result.container);
    const moves: string[] = slotMoves(result.container, (): void => {
      result.rerender(identityView(master(["c", "a", "b", "d"]), "stable", probes));
    });
    expect(moves).toEqual([]);
    const after: Element[] = slotElements(result.container);
    // a, b and d stay in their old order: their elements are the ones they had.
    expect([after[1], after[2], after[3]]).toEqual([before[0], before[1], before[3]]);
  });

  it("a master split whose id changes keeps every slot element, after a reorder gave some slots new keys, and no pane moves", (): void => {
    const recorder: KeepingMoveRecorder = installKeepingMove();
    try {
      const probes: Map<string, Probe> = probesFor();
      const result: RenderResult = render(view(master(["a", "b", "c", "d"]), null, probes));
      result.rerender(view(master(["b", "a", "c", "d"]), null, probes));
      const before: Element[] = slotElements(result.container);
      recorder.watch(wrappers(result.container));
      const plainBefore: number = recorder.plain.length;
      const keptBefore: number = recorder.kept.length;
      const moves: string[] = slotMoves(result.container, (): void => {
        result.rerender(view(master(["b", "a", "c", "d"], "m2"), null, probes));
      });
      expect(moves).toEqual([]);
      expect(slotElements(result.container)).toEqual(before);
      expect(recorder.plain.slice(plainBefore).map((entry) => `${entry.op} ${tileOf(entry.node)}`)).toEqual([]);
      expect(recorder.kept.slice(keptBefore).map(tileOf)).toEqual([]);
    } finally {
      recorder.uninstall();
    }
  });
});

describe("a maximize moves no pane", (): void => {
  const layouts: ReadonlyArray<[string, TilingLayoutNode]> = [
    [
      "dwindle with a group",
      {
        kind: "split",
        id: "root",
        axis: "horizontal",
        ratio: 0.5,
        first: { kind: "split", id: "left", axis: "vertical", ratio: 0.5, first: leaf("a"), second: leaf("f") },
        second: { kind: "split", id: "right", axis: "vertical", ratio: 0.5, first: leaf("b"), second: group("g", ["c", "d", "e"], "c") },
      },
    ],
    ["master-stack with a group", master(["a", "b", group("g", ["c", "d"], "c"), "e"])],
    [
      "a master-stack inside a split",
      { kind: "split", id: "outer", axis: "vertical", ratio: 0.3, first: leaf("f"), second: master(["a", group("g", ["b", "c"], "b"), "d", "e"]) },
    ],
  ];
  for (const [name, layout] of layouts) {
    for (const keepGroupTabStrip of [true, false]) {
      it(`${name}, group strip ${keepGroupTabStrip ? "kept" : "not kept"}: maximize and restore any pane, a hidden tab too (seeded)`, (): void => {
        for (let run = 0; run < 12; run += 1) {
          const random: () => number = mulberry32(0x3a00 + run);
          const probes: Map<string, Probe> = probesFor();
          const result: RenderResult = renderAllMounted(layout, probes, keepGroupTabStrip);
          const leaves: TilingLeafNode[] = leavesOf(layout);
          for (let step = 0; step < 6; step += 1) {
            const target: TilingLeafNode = leaves[Math.floor(random() * leaves.length)];
            expectMaximizeMovesNothing(result, layout, target, probes, keepGroupTabStrip, `run ${run} step ${step}: maximize ${target.id}`);
          }
          for (const [tileId, probe] of probes) {
            if (probe.mounts > 0) expect({ tileId, ...probe }).toEqual({ tileId, mounts: 1, unmounts: 0 });
          }
          cleanup();
        }
      });
    }
  }

  describe("widths: the maximized pane gets the whole viewport; a pane it covers keeps its width at rest", (): void => {
    const folding: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: { width: 220, height: 200 } } };
    interface WidthCase {
      readonly name: string;
      readonly layout: TilingLayoutNode;
      readonly viewport?: readonly [number, number];
      readonly config?: TilingLayoutConfig;
      readonly keepGroupTabStrip?: boolean;
    }
    const cases: ReadonlyArray<WidthCase> = [
      {
        name: "dwindle",
        layout: { kind: "split", id: "root", axis: "horizontal", ratio: 0.3, first: leaf("a"), second: { kind: "split", id: "right", axis: "horizontal", ratio: 0.4, first: leaf("b"), second: leaf("c") } },
      },
      { name: "master-stack inside a split", layout: { kind: "split", id: "outer", axis: "horizontal", ratio: 0.25, first: leaf("f"), second: master(["a", "b", "c"]) } },
      {
        // A split across, on the way: what it covers keeps the width across it has at rest.
        name: "a split across inside a split along",
        layout: {
          kind: "split",
          id: "root",
          axis: "horizontal",
          ratio: 0.25,
          first: leaf("f"),
          second: { kind: "split", id: "across", axis: "vertical", ratio: 0.5, first: leaf("a"), second: { kind: "split", id: "low", axis: "horizontal", ratio: 0.4, first: leaf("b"), second: leaf("c") } },
        },
      },
      // A group in a master-stack slot: the tab the maximized one covers keeps the slot's width at rest.
      { name: "a group in a master-stack slot", layout: master([group("g", ["a", "b"], "a"), "c", "d"]) },
      ...[true, false].map((keepGroupTabStrip: boolean): WidthCase => ({
        name: `a group, strip ${keepGroupTabStrip ? "kept" : "not kept"}`,
        layout: { kind: "split", id: "root", axis: "horizontal", ratio: 0.3, first: leaf("a"), second: { kind: "split", id: "right", axis: "horizontal", ratio: 0.5, first: group("g", ["b", "c"], "b"), second: leaf("d") } },
        keepGroupTabStrip,
      })),
      {
        // A phone: the fold plan folds; a folded pane keeps the box it opens to, the open one its open box.
        name: "a folded layout",
        viewport: [390, 844],
        config: folding,
        layout: {
          kind: "split",
          id: "root",
          axis: "horizontal",
          ratio: 0.3,
          first: { kind: "split", id: "left", axis: "vertical", ratio: 0.6, first: leaf("a"), second: leaf("c") },
          second: { kind: "split", id: "right", axis: "horizontal", ratio: 0.4, first: leaf("d"), second: { kind: "split", id: "far", axis: "horizontal", ratio: 0.5, first: leaf("e"), second: leaf("f") } },
        },
      },
    ];
    for (const { name, layout, viewport = [1000, 600], config = CONFIG, keepGroupTabStrip = true } of cases) {
      it(name, (): void => {
        // jsdom lays nothing out: a measured viewport, so the panes get real widths.
        const stubbed: Array<[string, PropertyDescriptor | undefined]> = [];
        for (const [prop, value] of [["clientWidth", viewport[0]], ["clientHeight", viewport[1]]] as const) {
          stubbed.push([prop, Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop)]);
          Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, get: (): number => value });
        }
        try {
          const widths: Map<string, number> = new Map<string, number>();
          const widthView = (shown: TilingLayoutNode, maximized: string | null): React.ReactElement => (
            <TilingRenderer
              layout={shown}
              tiles={TILES}
              config={config}
              onLayoutChange={(): void => {}}
              paneIdentity="stable"
              maximizedLeafId={maximized}
              onMaximizedLeafChange={(): void => {}}
              interaction={{ maximize: { keepGroupTabStrip } }}
              renderTile={(args: TilingRenderTileProps): React.ReactNode => {
                widths.set(args.tile.id, args.paneWidthPx);
                return <article key={args.tile.id} data-tile-id={args.tile.id} />;
              }}
            />
          );
          const result: RenderResult = render(widthView(layout, null));
          // Every tab once, so a hidden tab is mounted and has a width at rest too.
          for (const g of groupsOf(layout)) {
            for (const member of g.members) result.rerender(widthView(showing(layout, g.id, member.id), null));
          }
          result.rerender(widthView(layout, null));
          result.rerender(widthView(layout, null));
          const atRest: Map<string, number> = new Map(widths);
          const leaves: TilingLeafNode[] = leavesOf(layout);
          expect({ name, mounted: leaves.every((other: TilingLeafNode): boolean => (atRest.get(other.tileId) ?? 0) > 0) }).toEqual({ name, mounted: true });
          // Some pane narrower than the viewport at rest, so the whole width is a change.
          expect({ name, narrower: [...atRest.values()].some((width: number): boolean => width < viewport[0]) }).toEqual({ name, narrower: true });
          for (const target of leaves) {
            result.rerender(widthView(layout, target.id));
            const where = `${name}: maximize ${target.id}`;
            expect({ where, width: widths.get(target.tileId) }).toEqual({ where, width: viewport[0] });
            for (const other of leaves) {
              if (other.id === target.id) continue;
              expect({ where, tile: other.tileId, width: widths.get(other.tileId) }).toEqual({ where, tile: other.tileId, width: atRest.get(other.tileId) });
            }
            result.rerender(widthView(layout, null));
            expect({ where, restored: widths.get(target.tileId) }).toEqual({ where, restored: atRest.get(target.tileId) });
          }
          cleanup();
        } finally {
          for (const [prop, descriptor] of stubbed) {
            if (descriptor == null) Reflect.deleteProperty(HTMLElement.prototype, prop);
            else Object.defineProperty(HTMLElement.prototype, prop, descriptor);
          }
        }
      });
    }
  });

  it("slot mode: the maximized pane keeps its instance too; what it covered is not drawn, and mounts again on restore", (): void => {
    const probes: Map<string, Probe> = probesFor();
    const layout: TilingLayoutNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: leaf("a"),
      second: { kind: "split", id: "right", axis: "vertical", ratio: 0.5, first: leaf("b"), second: group("g", ["c", "d"], "c") },
    };
    const slotView = (maximized: string | null): React.ReactElement => (
      <TilingRenderer
        layout={layout}
        tiles={TILES}
        config={CONFIG}
        onLayoutChange={(): void => {}}
        paneIdentity="slot"
        maximizedLeafId={maximized}
        onMaximizedLeafChange={(): void => {}}
        renderTile={(args: TilingRenderTileProps): React.ReactNode => <Pane key={args.tile.id} args={args} probes={probes} />}
      />
    );
    const paneOf = (container: HTMLElement, tileId: string): HTMLElement | null =>
      container.querySelector<HTMLElement>(`article[data-tile-id="${tileId}"]`);
    const result: RenderResult = render(slotView(null));
    const nodeB: HTMLElement | null = paneOf(result.container, "b");
    expect(nodeB).not.toBeNull();
    result.rerender(slotView("leaf-b"));
    expect(paneOf(result.container, "b")).toBe(nodeB);
    for (const tileId of ["a", "c", "d"]) expect({ tileId, drawn: paneOf(result.container, tileId) != null }).toEqual({ tileId, drawn: false });
    result.rerender(slotView(null));
    expect(paneOf(result.container, "b")).toBe(nodeB);
    expect(probes.get("b")).toEqual({ mounts: 1, unmounts: 0 });
    expect(probes.get("a")).toEqual({ mounts: 2, unmounts: 1 });
  });

  it("a folded layout: maximize and restore any pane, on the open side or a folded one; the folds come back as they were, and no folded split drawn open for the maximize is reported missing from the plan", (): void => {
    // jsdom lays nothing out: a phone-sized viewport, so the fold plan folds.
    const stubbed: Array<[string, PropertyDescriptor | undefined]> = [];
    const reportedMissing: string[] = [];
    const originalError = console.error;
    const errors = jest.spyOn(console, "error").mockImplementation((...args: unknown[]): void => {
      if (typeof args[0] === "string" && args[0].includes("drawn without the fold plan's entry")) reportedMissing.push(args[0]);
      else originalError(...args);
    });
    for (const [name, value] of [["clientWidth", 390], ["clientHeight", 844]] as const) {
      stubbed.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
      Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: (): number => value });
    }
    try {
      const folding: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: { width: 220, height: 200 } } };
      const layout: TilingLayoutNode = {
        kind: "split",
        // Split ids of this test's own: the missing-entry report fires once per id.
        id: "max-root",
        axis: "horizontal",
        ratio: 0.3,
        first: { kind: "split", id: "max-left", axis: "vertical", ratio: 0.6, first: group("g", ["a", "b"], "a"), second: leaf("c") },
        second: { kind: "split", id: "max-right", axis: "horizontal", ratio: 0.4, first: leaf("d"), second: { kind: "split", id: "max-far", axis: "horizontal", ratio: 0.5, first: leaf("e"), second: leaf("f") } },
      };
      for (const keepGroupTabStrip of [true, false]) {
        const probes: Map<string, Probe> = probesFor();
        const result: RenderResult = renderAllMounted(layout, probes, keepGroupTabStrip, folding);
        const foldsAtRest: number = result.container.querySelectorAll("[data-hpt-folded]").length;
        expect(foldsAtRest).toBeGreaterThan(0);
        for (const target of leavesOf(layout)) {
          const where = `strip ${keepGroupTabStrip ? "kept" : "not kept"}: maximize ${target.id}`;
          expectMaximizeMovesNothing(result, layout, target, probes, keepGroupTabStrip, where, folding);
          expect({ where, folds: result.container.querySelectorAll("[data-hpt-folded]").length }).toEqual({ where, folds: foldsAtRest });
        }
        for (const [tileId, probe] of probes) {
          expect({ tileId, ...probe }).toEqual({ tileId, mounts: 1, unmounts: 0 });
        }
        cleanup();
      }
    } finally {
      errors.mockRestore();
      for (const [name, descriptor] of stubbed) {
        if (descriptor == null) Reflect.deleteProperty(HTMLElement.prototype, name);
        else Object.defineProperty(HTMLElement.prototype, name, descriptor);
      }
    }
    expect(reportedMissing).toEqual([]);
  });
});
