/**
 * @jest-environment jsdom
 *
 * The number you read is the pane you get. Over seeded states (split trees with groups, any shown tab, any
 * maximize including a group's hidden member, window sizes that fold and ones that don't, any focus), for every
 * numbered thing (each pane tab, each switcher card, each entry of `readNumberedPaneIds`, each `Alt+N`):
 *
 * 1. `focus-jump` with the number a tab, a card or a key shows focuses the pane it shows (and maximizes it while a
 *    pane is maximized); the tab, the card, the public list and `resolveJumpedPaneId` name the same pane for it;
 * 2. the numbers are 1 to k in reading order, k the count of slots (a group counts once, written here as its own
 *    walk), the same at every window size and with or without a maximize: only which member stands for the
 *    maximized pane's group can change;
 * 3. the pane on screen (the maximized one, else the focused one) has exactly one number, and a jump to it, focused,
 *    changes nothing and reports nothing;
 * 4. `focus-cycle` forward k times visits every number once and comes back to the number it started on.
 *
 * jsdom has no layout: the viewport's client size is `VIEWPORT`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { readNumberedPaneIds, resolveJumpedPaneId } from "../engine/pane-switching";
import type {
  TilingCommandHandle,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingTile,
} from "../engine/types";
import { seeded } from "./golden/cases";

const VIEWPORT: { width: number; height: number } = { width: 1280, height: 800 };
const SIZES: ReadonlyArray<{ readonly width: number; readonly height: number }> = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
  { width: 320, height: 240 },
];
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
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown };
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
    if (descriptor != null) {
      Object.defineProperty(HTMLElement.prototype, name, descriptor);
    }
  }
});

afterEach((): void => {
  cleanup();
});

const CONFIG: TilingLayoutConfig = {
  gapPx: 0,
  handleSizePx: 0,
  minPaneSizePx: 40,
  fold: { minPanePx: { width: 220, height: 200 } },
};

// ─── Generated states ─────────────────────────────────────────────────────────────────────────────────────────────

interface Case {
  readonly layout: TilingLayoutNode;
  readonly focused: string | null;
  readonly maximized: string | null;
  readonly size: { readonly width: number; readonly height: number };
  /** Another window size, for "the same at every size". */
  readonly otherSize: { readonly width: number; readonly height: number };
}

function randomTree(random: () => number, slots: number, next: { n: number }): TilingLayoutNode {
  if (slots === 1) {
    if (random() < 0.4) {
      const count: number = 2 + Math.floor(random() * 2);
      const members: TilingLeafNode[] = Array.from({ length: count }, (): TilingLeafNode => {
        const id: string = `p${next.n++}`;
        return { kind: "leaf", id, tileId: id };
      });
      const group: TilingGroupNode = {
        kind: "group",
        id: `g${next.n++}`,
        members,
        activeMemberId: members[Math.floor(random() * count)].id,
      };
      return group;
    }
    const id: string = `p${next.n++}`;
    return { kind: "leaf", id, tileId: id };
  }
  const firstSlots: number = 1 + Math.floor(random() * (slots - 1));
  return {
    kind: "split",
    id: `s${next.n++}`,
    axis: random() < 0.5 ? "horizontal" : "vertical",
    ratio: [0.3, 0.5, 0.6][Math.floor(random() * 3)],
    first: randomTree(random, firstSlots, next),
    second: randomTree(random, slots - firstSlots, next),
  };
}

function allLeaves(node: TilingLayoutNode): ReadonlyArray<TilingLeafNode> {
  if (node.kind === "leaf") {
    return [node];
  }
  if (node.kind === "group") {
    return node.members;
  }
  return [...allLeaves(node.first), ...allLeaves(node.second)];
}

/** The oracle: the slots in reading order, each with the ids that can stand for it. */
function slotsOf(node: TilingLayoutNode): ReadonlyArray<ReadonlyArray<string>> {
  if (node.kind === "leaf") {
    return [[node.id]];
  }
  if (node.kind === "group") {
    return [node.members.map((member: TilingLeafNode): string => member.id)];
  }
  return [...slotsOf(node.first), ...slotsOf(node.second)];
}

/** The oracle's pane for each slot: the maximized member when the maximize is in the slot, else the shown one. */
function shownOf(node: TilingLayoutNode, maximized: string | null): ReadonlyArray<string> {
  if (node.kind === "leaf") {
    return [node.id];
  }
  if (node.kind === "group") {
    return [maximized != null && node.members.some((m) => m.id === maximized) ? maximized : node.activeMemberId];
  }
  return [...shownOf(node.first, maximized), ...shownOf(node.second, maximized)];
}

function randomCase(random: () => number): Case {
  const layout: TilingLayoutNode = randomTree(random, 2 + Math.floor(random() * 4), { n: 1 });
  const shown: ReadonlyArray<string> = shownOf(layout, null);
  const hidden: ReadonlyArray<string> = allLeaves(layout)
    .map((leaf: TilingLeafNode): string => leaf.id)
    .filter((id: string): boolean => !shown.includes(id));
  const roll: number = random();
  const maximized: string | null =
    roll < 0.3 ? null : roll < 0.7 && hidden.length > 0 ? hidden[Math.floor(random() * hidden.length)] : shown[Math.floor(random() * shown.length)];
  const numbered: ReadonlyArray<string> = shownOf(layout, maximized);
  const focusRoll: number = random();
  const focused: string | null =
    focusRoll < 0.15 ? null : focusRoll < 0.45 && maximized != null ? maximized : numbered[Math.floor(random() * numbered.length)];
  const size = SIZES[Math.floor(random() * SIZES.length)];
  const otherSize = SIZES[(SIZES.indexOf(size) + 1 + Math.floor(random() * (SIZES.length - 1))) % SIZES.length];
  return { layout, focused, maximized, size, otherSize };
}

// ─── The host ─────────────────────────────────────────────────────────────────────────────────────────────────────

interface Host {
  readonly handle: () => TilingCommandHandle;
  readonly log: string[];
  readonly container: HTMLElement;
  readonly state: { layout: TilingLayoutNode; focused: string | null; maximized: string | null };
}

function mount(c: Case, size: { readonly width: number; readonly height: number } = c.size, focused: string | null = c.focused): Host {
  VIEWPORT.width = size.width;
  VIEWPORT.height = size.height;
  const ref = React.createRef<TilingCommandHandle>();
  const log: string[] = [];
  const state = { layout: c.layout, focused, maximized: c.maximized };
  const tiles: ReadonlyArray<TilingTile> = allLeaves(c.layout).map((leaf): TilingTile => ({ id: leaf.tileId, title: leaf.id }));
  function HostComponent(): React.ReactElement {
    const [layout, setLayout] = React.useState<TilingLayoutNode>(c.layout);
    const [focusedLeafId, setFocused] = React.useState<string | null>(focused);
    const [maximizedLeafId, setMaximized] = React.useState<string | null>(c.maximized);
    state.layout = layout;
    state.focused = focusedLeafId;
    state.maximized = maximizedLeafId;
    return (
      <TilingRenderer
        ref={ref}
        tiles={tiles}
        config={CONFIG}
        interaction={{
          customCursor: false,
          dragRecovery: { enable: false },
          paneSwitching: { showTabStrip: true, showSwitcherOverlay: true },
        }}
        layout={layout}
        onLayoutChange={(next: TilingLayoutNode): void => {
          log.push("layout");
          setLayout(next);
        }}
        focusedLeafId={focusedLeafId}
        onFocusedLeafChange={(id: string): void => {
          log.push(`focus ${id}`);
          setFocused(id);
        }}
        maximizedLeafId={maximizedLeafId}
        onMaximizedLeafChange={(id: string | null): void => {
          log.push(`max ${id}`);
          setMaximized(id);
        }}
        renderTile={(args) => (
          <article data-leaf-id={args.leafId} tabIndex={-1}>
            {args.tile.title}
          </article>
        )}
      />
    );
  }
  const { container } = render(<HostComponent />);
  return { handle: (): TilingCommandHandle => ref.current!, log, container, state };
}

function tabs(host: Host): HTMLElement[] {
  return Array.from(host.container.querySelectorAll<HTMLElement>('.hpt-pane-tab-strip [role="tab"]'));
}

function cards(host: Host): HTMLElement[] {
  return Array.from(host.container.querySelectorAll<HTMLElement>('[aria-label="pane switcher"] button'));
}

function isFolded(host: Host): boolean {
  return host.container.querySelector("[data-hpt-fold-spine]") != null;
}

function openSwitcher(host: Host): void {
  const inside: HTMLElement = tabs(host)[0];
  act((): void => {
    inside.focus();
  });
  act((): void => {
    fireEvent.keyDown(inside, { code: "BracketRight", key: "]", altKey: true });
  });
}

type Way = "dispatch" | "key" | "tab" | "card";
const WAYS: ReadonlyArray<Way> = ["dispatch", "key", "tab", "card"];

/** A jump to `paneNumber` the way a person or a host makes it. */
function jump(host: Host, paneNumber: number, way: Way): void {
  if (way === "dispatch" || (way === "key" && paneNumber > 9)) {
    act((): void => {
      host.handle().dispatch({ kind: "focus-jump", paneNumber });
    });
    return;
  }
  if (way === "key") {
    const inside: HTMLElement = tabs(host)[0];
    act((): void => {
      inside.focus();
    });
    act((): void => {
      fireEvent.keyDown(inside, { code: `Digit${paneNumber}`, altKey: true });
    });
    return;
  }
  if (way === "tab") {
    act((): void => {
      fireEvent.click(tabs(host)[paneNumber - 1]);
    });
    return;
  }
  openSwitcher(host);
  act((): void => {
    fireEvent.click(cards(host)[paneNumber - 1]);
  });
}

// ─── The property ─────────────────────────────────────────────────────────────────────────────────────────────────

const RUNS = 24;

describe("the number you read is the pane you get", (): void => {
  const counts = { hiddenMaximized: 0, folded: 0, otherSizeFolded: 0, ways: new Set<Way>() };

  it.each(Array.from({ length: RUNS }, (_, i: number) => ({ seed: 7100 + i })))("seed $seed", ({ seed }): void => {
    const random = seeded(seed);
    const c: Case = randomCase(random);
    const numbered: ReadonlyArray<string> = readNumberedPaneIds(c.layout, c.maximized);
    const k: number = slotsOf(c.layout).length;
    const label: string = JSON.stringify({ seed, maximized: c.maximized, focused: c.focused, size: c.size });
    if (c.maximized != null && !shownOf(c.layout, null).includes(c.maximized)) {
      counts.hiddenMaximized += 1;
    }

    // 2. One number per slot, 1…k in reading order; the maximize only changes which member stands for its slot.
    expect([label, numbered]).toEqual([label, shownOf(c.layout, c.maximized)]);
    expect(numbered.length).toBe(k);
    const atRest: ReadonlyArray<string> = readNumberedPaneIds(c.layout, null);
    expect(atRest.length).toBe(k);
    for (const [index, slot] of slotsOf(c.layout).entries()) {
      expect(slot).toContain(numbered[index]);
      expect(slot).toContain(atRest[index]);
    }

    // 1. The tab, the card, the public list and resolveJumpedPaneId name the same pane for each number.
    const host: Host = mount(c);
    if (isFolded(host)) {
      counts.folded += 1;
    }
    expect([label, tabs(host).map((tab: HTMLElement): string => tab.title)]).toEqual([label, numbered]);
    openSwitcher(host);
    expect([label, cards(host).map((card: HTMLElement): string | null => card.textContent)]).toEqual([
      label,
      numbered.map((id: string, index: number): string => `${index + 1}${id}`),
    ]);
    for (const [index, id] of numbered.entries()) {
      expect(resolveJumpedPaneId(c.layout, c.maximized, index + 1)).toBe(id);
    }
    expect(resolveJumpedPaneId(c.layout, c.maximized, k + 1)).toBeNull();
    cleanup();

    // 2. The same tabs at another window size (folded or not).
    const resized: Host = mount(c, c.otherSize);
    if (isFolded(resized)) {
      counts.otherSizeFolded += 1;
    }
    expect([label, c.otherSize, tabs(resized).map((tab: HTMLElement): string => tab.title)]).toEqual([
      label,
      c.otherSize,
      numbered,
    ]);
    cleanup();

    // 1. A jump to each number, by a dispatch, a key, a tab or a card, lands on the pane that number shows.
    for (let paneNumber = 1; paneNumber <= k; paneNumber += 1) {
      const way: Way = WAYS[(paneNumber + seed) % WAYS.length];
      counts.ways.add(way);
      const jumped: Host = mount(c);
      jumped.log.length = 0;
      jump(jumped, paneNumber, way);
      const target: string = numbered[paneNumber - 1];
      expect([label, way, paneNumber, jumped.state.focused, jumped.state.maximized]).toEqual([
        label,
        way,
        paneNumber,
        target,
        c.maximized != null ? target : null,
      ]);
      cleanup();
    }

    // 3. The pane on screen has exactly one number; a jump to it, focused, changes nothing and reports nothing.
    const onScreen: string | null = c.maximized ?? c.focused;
    if (onScreen != null) {
      expect(numbered.filter((id: string): boolean => id === onScreen)).toEqual([onScreen]);
      const ownNumber: number = numbered.indexOf(onScreen) + 1;
      for (const way of WAYS) {
        const still: Host = mount(c, c.size, onScreen);
        still.log.length = 0;
        jump(still, ownNumber, way);
        expect([label, way, still.log]).toEqual([label, way, []]);
        cleanup();
      }
    }

    // 4. focus-cycle forward k times visits every number once and comes back.
    const start: string = c.focused ?? numbered[0];
    const cycled: Host = mount(c, c.size, start);
    const visited: number[] = [];
    for (let step = 0; step < k; step += 1) {
      act((): void => {
        cycled.handle().dispatch({ kind: "focus-cycle", direction: "next" });
      });
      const now: ReadonlyArray<string> = readNumberedPaneIds(cycled.state.layout, cycled.state.maximized);
      visited.push(now.indexOf(cycled.state.focused ?? "") + 1);
    }
    const startNumber: number = numbered.indexOf(start) + 1;
    expect([label, [...visited].sort((a, b) => a - b)]).toEqual([label, Array.from({ length: k }, (_, i) => i + 1)]);
    expect([label, visited[k - 1]]).toEqual([label, startNumber]);
  });

  it("the generated states cover a hidden member maximized, folded window sizes and every way to jump", (): void => {
    expect(counts.hiddenMaximized).toBeGreaterThanOrEqual(4);
    expect(counts.folded + counts.otherSizeFolded).toBeGreaterThanOrEqual(4);
    expect([...counts.ways].sort()).toEqual(["card", "dispatch", "key", "tab"]);
  });
});
