/**
 * @jest-environment jsdom
 *
 * Properties of the pane scroll memory (`createPaneScrollMemory`), on a DOM-only commit harness that does what a
 * React commit of the stable pane pool does to a pane's node, in the same order:
 *   1. before the commit's DOM work: `capture()` (React's `getSnapshotBeforeUpdate`);
 *   2. the DOM work: the pool moves the pane (path 1), React deletes the container that holds it and the pool seats
 *      it again (path 2), or React moves a keyed ancestor (path 3); or parks it in the `display: none` pool;
 *   3. the panes' own layout effects (a pane may scroll itself here);
 *   4. `restore(capture, mayHaveMoved)`.
 * Offsets follow the scroll box model (helpers/scroll-box-model.ts), which does what Chromium does.
 *
 * The mutant arm runs every property against stand-ins, each a plausible wrong design; every stand-in must fail at
 * least one property, so the properties can tell a right memory from a wrong one.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import { installScrollBoxModel, type ScrollBoxModel } from "./helpers/scroll-box-model";
import {
  createPaneScrollMemory,
  readScrollOffset,
  writeScrollOffset,
  type PaneScrollCapture,
  type PaneScrollMemory,
  type ScrollOffset,
} from "../react/scroll-offsets";

let model: ScrollBoxModel;
beforeAll((): void => {
  model = installScrollBoxModel();
});
afterAll((): void => {
  model.uninstall();
});

const isParked = (element: Element): boolean => element.closest("[data-pool]") != null;

type MemoryFactory = () => PaneScrollMemory;

const REAL: MemoryFactory = (): PaneScrollMemory => createPaneScrollMemory({ isParked });

// ── Stand-ins (wrong designs) ──────────────────────────────────────────────

/** Writes back every captured offset whenever a move may have happened: no reset check. */
const COUNT_ONLY: MemoryFactory = (): PaneScrollMemory => {
  const known: Set<Element> = new Set<Element>();
  return {
    noteScroll: (element: Element): void => void known.add(element),
    capture: (): PaneScrollCapture =>
      [...known].map((element: Element): readonly [Element, ScrollOffset] => [element, readScrollOffset(element)]),
    restore(capture: PaneScrollCapture, mayHaveMoved: (element: Element) => boolean): number {
      let written: number = 0;
      for (const [element, offset] of capture) {
        if (isParked(element) || !mayHaveMoved(element)) continue;
        writeScrollOffset(element, offset);
        written += 1;
      }
      return written;
    },
    size: () => ({ scrollers: known.size, pending: 0 }),
  };
};

/** Reads the offsets at move time (after the DOM work) instead of before it. */
const READ_AT_MOVE: MemoryFactory = (): PaneScrollMemory => {
  const inner: PaneScrollMemory = REAL();
  return {
    noteScroll: inner.noteScroll,
    capture: (): PaneScrollCapture => [],
    restore: (_capture: PaneScrollCapture, mayHaveMoved: (element: Element) => boolean): number =>
      inner.restore(inner.capture(), mayHaveMoved),
    size: inner.size,
  };
};

/** Writes to a parked pane like to any other (the write is lost, nothing is kept for its return). */
const RESTORE_WHILE_PARKED: MemoryFactory = (): PaneScrollMemory =>
  createPaneScrollMemory({ isParked: (): boolean => false });

/** Writes with plain assignment (`scrollTop =`), which a `scroll-behavior: smooth` scroller animates. */
const PLAIN_ASSIGNMENT: MemoryFactory = (): PaneScrollMemory => {
  const inner: PaneScrollMemory = REAL();
  return {
    noteScroll: inner.noteScroll,
    capture: inner.capture,
    restore(capture: PaneScrollCapture, mayHaveMoved: (element: Element) => boolean): number {
      const scrollTo: PropertyDescriptor = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTo")!;
      // Hide scrollTo so the shared write falls back to assignment.
      Object.defineProperty(Element.prototype, "scrollTo", { configurable: true, writable: true, value: undefined });
      try {
        return inner.restore(capture, mayHaveMoved);
      } finally {
        Object.defineProperty(Element.prototype, "scrollTo", scrollTo);
      }
    },
    size: inner.size,
  };
};

const isReset = (before: ScrollOffset, live: ScrollOffset): boolean =>
  (before.top >= 1 && live.top < 1) || (before.left >= 1 && live.left < 1);

/** Keeps the offsets the `scroll` events reported instead of reading them before the commit. */
const STORED_VALUES: MemoryFactory = (): PaneScrollMemory => {
  const stored: Map<Element, ScrollOffset> = new Map<Element, ScrollOffset>();
  return {
    noteScroll: (element: Element): void => void stored.set(element, readScrollOffset(element)),
    capture: (): PaneScrollCapture => [...stored],
    restore(capture: PaneScrollCapture, mayHaveMoved: (element: Element) => boolean): number {
      let written: number = 0;
      for (const [element, before] of capture) {
        if (!element.isConnected || isParked(element) || !mayHaveMoved(element)) continue;
        if (!isReset(before, readScrollOffset(element))) continue;
        writeScrollOffset(element, before);
        written += 1;
      }
      return written;
    },
    size: () => ({ scrollers: stored.size, pending: 0 }),
  };
};

/** Reads before the commit and writes back resets, keeps parked offsets, but forgets the target of a short write. */
const NO_PENDING: MemoryFactory = (): PaneScrollMemory => {
  const known: Set<Element> = new Set<Element>();
  const parked: Map<Element, ScrollOffset> = new Map<Element, ScrollOffset>();
  return {
    noteScroll: (element: Element): void => void known.add(element),
    capture: (): PaneScrollCapture =>
      [...known].map((element: Element): readonly [Element, ScrollOffset] => [
        element,
        isParked(element) ? (parked.get(element) ?? readScrollOffset(element)) : readScrollOffset(element),
      ]),
    restore(capture: PaneScrollCapture, mayHaveMoved: (element: Element) => boolean): number {
      let written: number = 0;
      for (const [element, before] of capture) {
        if (isParked(element)) {
          parked.set(element, before);
          continue;
        }
        parked.delete(element);
        if (!mayHaveMoved(element) || !isReset(before, readScrollOffset(element))) continue;
        writeScrollOffset(element, before);
        written += 1;
      }
      return written;
    },
    size: () => ({ scrollers: known.size, pending: parked.size }),
  };
};

/** Does nothing: the code before this change. */
const NOTHING: MemoryFactory = (): PaneScrollMemory => ({
  noteScroll: (): void => undefined,
  capture: (): PaneScrollCapture => [],
  restore: (): number => 0,
  size: () => ({ scrollers: 0, pending: 0 }),
});

// ── Harness ────────────────────────────────────────────────────────────────

interface Scene {
  readonly slots: HTMLElement[];
  readonly pool: HTMLElement;
  /** The pane wrapper, its root scroller and a nested scroller. */
  readonly pane: HTMLElement;
  readonly root: HTMLElement;
  readonly nested: HTMLElement;
  readonly memory: PaneScrollMemory;
  /** Whether the last commit's DOM work left the root scroller at 0 (the browser's reset, before any write-back). */
  resetSeen: boolean;
}

function scene(factory: MemoryFactory): Scene {
  document.body.innerHTML = "";
  const stage: HTMLElement = document.createElement("div");
  const slots: HTMLElement[] = [0, 1, 2].map((index: number): HTMLElement => {
    const slot: HTMLElement = document.createElement("div");
    slot.dataset.slot = String(index);
    stage.appendChild(slot);
    return slot;
  });
  const pool: HTMLElement = document.createElement("div");
  pool.dataset.pool = "";
  pool.style.display = "none";
  document.body.append(stage, pool);
  const pane: HTMLElement = document.createElement("div");
  const root: HTMLElement = document.createElement("article");
  const nested: HTMLElement = document.createElement("pre");
  root.appendChild(nested);
  pane.appendChild(root);
  slots[0]!.appendChild(pane);
  return { slots, pool, pane, root, nested, memory: factory(), resetSeen: false };
}

function scroll(s: Scene, element: HTMLElement, top: number, left: number = 0): void {
  model.userScroll(element, top, left);
  s.memory.noteScroll(element);
}

type Move = "relocate" | "container-deleted" | "keyed-ancestor" | "park" | "unpark" | "none";

/** One commit: capture, the DOM work, the pane's own layout effect, restore. Returns how many were written. */
function commit(s: Scene, move: Move, options: { to?: number; ownLayoutEffect?: () => void; flagged?: boolean } = {}): number {
  const capture: PaneScrollCapture = s.memory.capture();
  const to: HTMLElement = s.slots[options.to ?? 1]!;
  switch (move) {
    case "relocate":
    case "unpark":
      to.insertBefore(s.pane, to.firstChild);
      break;
    case "container-deleted": {
      // React removes the slot holding the pane (mutation phase); the pool seats it again in a layout effect.
      const holder: HTMLElement = s.pane.parentElement!;
      const parent: HTMLElement = holder.parentElement!;
      const next: ChildNode | null = holder.nextSibling;
      holder.remove();
      to.insertBefore(s.pane, to.firstChild);
      parent.insertBefore(holder, next);
      break;
    }
    case "keyed-ancestor": {
      // React moves the pane's own keyed slot after its sibling; the pool sees no change of parent.
      const holder: HTMLElement = s.pane.parentElement!;
      holder.parentElement!.appendChild(holder);
      break;
    }
    case "park":
      s.pool.appendChild(s.pane);
      break;
    case "none":
      break;
  }
  s.resetSeen = at(s.root).top === 0;
  options.ownLayoutEffect?.();
  const moved: boolean = move !== "none" || options.flagged === true;
  return s.memory.restore(capture, (): boolean => moved);
}

const at = (element: Element): ScrollOffset => model.read(element);

// ── Properties ─────────────────────────────────────────────────────────────

/** Each returns normally when it holds and throws (an `expect`) when it fails. */
const PROPERTIES: ReadonlyArray<readonly [string, (factory: MemoryFactory) => void]> = [
  [
    "P1: every move path keeps every scroller's offset, both axes",
    (factory: MemoryFactory): void => {
      for (const move of ["relocate", "container-deleted", "keyed-ancestor"] as const) {
        const s: Scene = scene(factory);
        scroll(s, s.root, 400, 0);
        scroll(s, s.nested, 300, 200);
        commit(s, move);
        // The path really resets (in the model as in Chromium), so a do-nothing memory can't pass.
        expect([move, s.resetSeen]).toEqual([move, true]);
        expect([move, at(s.root)]).toEqual([move, { top: 400, left: 0 }]);
        expect([move, at(s.nested)]).toEqual([move, { top: 300, left: 200 }]);
        // And again, back: a second move keeps it too.
        commit(s, "relocate", { to: 2 });
        expect([move, at(s.nested)]).toEqual([move, { top: 300, left: 200 }]);
      }
    },
  ],
  [
    "P2: a commit that resets nothing writes nothing (a pane's own scroll in a flagged commit stays)",
    (factory: MemoryFactory): void => {
      const s: Scene = scene(factory);
      scroll(s, s.root, 400);
      const before: number = model.writes.length;
      expect(commit(s, "none", { flagged: true })).toBe(0);
      // A pane following its bottom in its own layout effect, in a commit that may move panes.
      commit(s, "none", { flagged: true, ownLayoutEffect: (): void => void (s.root.scrollTop = 900) });
      expect(at(s.root).top).toBe(900);
      expect(model.writes.length - before).toBe(1);
    },
  ],
  [
    "P3: the latest scroll wins",
    (factory: MemoryFactory): void => {
      const s: Scene = scene(factory);
      scroll(s, s.root, 400);
      commit(s, "relocate");
      scroll(s, s.root, 120);
      commit(s, "relocate", { to: 2 });
      expect(at(s.root).top).toBe(120);
    },
  ],
  [
    "P4: a parked pane gets its offsets back when it is shown again",
    (factory: MemoryFactory): void => {
      const s: Scene = scene(factory);
      scroll(s, s.root, 400);
      scroll(s, s.nested, 300, 200);
      const before: number = model.writes.length;
      commit(s, "park");
      commit(s, "none", { flagged: true });
      // Nothing is written while it has no box (the write would be dropped).
      expect(model.writes.length).toBe(before);
      commit(s, "unpark", { to: 2 });
      expect(at(s.root).top).toBe(400);
      expect(at(s.nested)).toEqual({ top: 300, left: 200 });
    },
  ],
  [
    "P5: a write that lands short is completed at the next move, unless the visitor scrolls first",
    (factory: MemoryFactory): void => {
      const s: Scene = scene(factory);
      scroll(s, s.root, 400);
      model.setScrollRange(s.root, { top: 150, left: 0 });
      commit(s, "relocate");
      expect(at(s.root).top).toBe(150);
      // The echo of the short write changes nothing.
      s.memory.noteScroll(s.root);
      model.setScrollRange(s.root, { top: 10_000, left: 0 });
      commit(s, "relocate", { to: 2 });
      expect(at(s.root).top).toBe(400);
      // Short again, then the visitor scrolls: their offset is the one kept.
      model.setScrollRange(s.root, { top: 150, left: 0 });
      commit(s, "relocate", { to: 0 });
      scroll(s, s.root, 60);
      model.setScrollRange(s.root, { top: 10_000, left: 0 });
      commit(s, "relocate", { to: 1 });
      expect(at(s.root).top).toBe(60);
      model.setScrollRange(s.root, { top: 10_000, left: 10_000 });
    },
  ],
  [
    "P6: every write is instant (a smooth scroller would animate after paint)",
    (factory: MemoryFactory): void => {
      const s: Scene = scene(factory);
      scroll(s, s.root, 400);
      const before: number = model.writes.length;
      commit(s, "relocate");
      const writes = model.writes.slice(before);
      expect(writes.length).toBeGreaterThan(0);
      for (const write of writes) expect(write.via).toBe("instant");
    },
  ],
  [
    "P7: scrollers that leave the document are forgotten; a scroller the pane re-inserts itself is not written",
    (factory: MemoryFactory): void => {
      const s: Scene = scene(factory);
      scroll(s, s.root, 400);
      scroll(s, s.nested, 300);
      // The pane re-inserts its own nested scroller (a keyed move inside the pane): it reads 0, and stays 0.
      s.root.appendChild(s.nested);
      commit(s, "relocate");
      expect(at(s.nested).top).toBe(0);
      expect(at(s.root).top).toBe(400);
      s.nested.remove();
      commit(s, "relocate", { to: 2 });
      expect(s.memory.size().scrollers).toBeLessThanOrEqual(1);
    },
  ],
  [
    "P8: 1 px is the line: under it is no offset (nothing written), from it on an offset is kept",
    (factory: MemoryFactory): void => {
      const s: Scene = scene(factory);
      scroll(s, s.root, 0.6);
      scroll(s, s.nested, 1);
      const before: number = model.writes.length;
      commit(s, "relocate");
      // 0.6 px is no offset: not written back. 1 px is: written back.
      expect(at(s.root).top).toBe(0);
      expect(at(s.nested).top).toBe(1);
      expect(model.writes.slice(before).map((write) => write.element)).toEqual([s.nested]);
      // A fractional offset, kept, and a flagged commit with nothing reset: no rewrite.
      scroll(s, s.root, 400.4);
      commit(s, "relocate", { to: 2 });
      expect(Math.abs(at(s.root).top - 400.4)).toBeLessThan(1);
      const settled: number = model.writes.length;
      commit(s, "none", { flagged: true });
      expect(model.writes.length).toBe(settled);
    },
  ],
  [
    "P9 (the documented edge): a pane that scrolls itself to 0 in a layout effect of a moving commit gets its offset back",
    (factory: MemoryFactory): void => {
      const s: Scene = scene(factory);
      scroll(s, s.root, 400);
      commit(s, "none", { flagged: true, ownLayoutEffect: (): void => void (s.root.scrollTop = 0) });
      expect(at(s.root).top).toBe(400);
      // In a commit that can't have moved it, its own 0 stays.
      commit(s, "none", { ownLayoutEffect: (): void => void (s.root.scrollTop = 0) });
      expect(at(s.root).top).toBe(0);
    },
  ],
];

beforeEach((): void => {
  model.setScrollRange(document.documentElement, { top: 10_000, left: 10_000 });
});

describe("pane scroll memory: properties", (): void => {
  for (const [name, property] of PROPERTIES) {
    it(name, (): void => {
      property(REAL);
    });
  }
});

describe("the mutant arm: every stand-in fails the property that names its fault", (): void => {
  /** Stand-in, and the property (by its "Pn" prefix) it must fail. */
  const STAND_INS: ReadonlyArray<readonly [string, MemoryFactory, string]> = [
    ["does nothing (the code before)", NOTHING, "P1"],
    ["writes on the move count alone, no reset check", COUNT_ONLY, "P2"],
    ["reads the offsets at move time, not before the commit", READ_AT_MOVE, "P1"],
    ["writes to parked panes like to any other", RESTORE_WHILE_PARKED, "P4"],
    ["writes with plain assignment", PLAIN_ASSIGNMENT, "P6"],
    ["keeps the offsets the scroll events reported", STORED_VALUES, "P7"],
    ["forgets the target of a short write", NO_PENDING, "P5"],
  ];
  for (const [name, factory, target] of STAND_INS) {
    it(`${name}: fails ${target}`, (): void => {
      const failed: string[] = [];
      for (const [property, check] of PROPERTIES) {
        try {
          check(factory);
        } catch {
          failed.push(property.slice(0, property.indexOf(":")));
        }
      }
      expect(failed).toContain(target);
    });
  }
});
