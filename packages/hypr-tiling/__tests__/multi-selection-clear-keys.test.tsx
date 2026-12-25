/**
 * @jest-environment jsdom
 *
 * The `clear-multi-selection` command, the set's own keys, and the rule for which keys the layout leaves to the page.
 *
 * - K1, clear: for seeded sets, `canRun(clear)` is "the set has an entry" (and multi-selection is on); dispatching it
 *   empties the set, keeps the layout object, calls no `onLayoutChange`, and tells `subscribe` once exactly when the
 *   set had an entry. Floors: 40 runs with an entry (10 holding a group), 20 with an empty set, 10 with multi-selection
 *   off.
 * - K2, one path: Escape, `onClearMultiSelection()` and `dispatch(clear)`, interleaved with picks, give the same state
 *   sequence, and each goes through the command router once. Floor: 20 clears per path.
 * - K3, the rule: (target: in the layout, on the page, in another layout, a text field, an editable region, a divider)
 *   × (engaged by: focus, pointer, maximize, move mode, nothing) × (key: Alt+L, Alt+G, Escape, a bare arrow) ×
 *   `defaultPrevented` × `isComposing` × (set empty, set with entries): a key the rule leaves to the page changes
 *   nothing; a key the rule takes does exactly what the same key does with focus and pointer in the layout. The rule:
 *   a prevented, composing, text-field, editable or divider key is the page's; otherwise the layout takes a key when
 *   engaged, and, while the set has an entry, Escape and the group chord from anywhere. Floors: 15 per row, the set's
 *   row split: from outside, Escape and Alt+G act, an arrow and Alt+L do not.
 * - K4, the host's case: two panes picked, the pointer over a page header, focus on the body: Escape clears, Alt+G
 *   groups; with an empty set Alt+L from the header does nothing. Floor: 10 per branch.
 * - The drag row: while a pane drag is in flight no key changes anything, and one Escape cancels the drag and leaves
 *   the set as it was. Floor: 10 per key. The drag's Escape yields to a key a handler already prevented and to a
 *   composition: the drag stays in flight, and a plain Escape after it cancels. Floor: 10 each.
 *
 * Red controls (`scripts/clear-keys-mutants.mjs`): the yield rule without its `defaultPrevented` check (K3); clear
 * tells on an empty set (K1); Escape's clear bypasses the command (K2); a bare arrow taken from outside while only the
 * set engages (K3); one Escape clears the set and cancels the drag (the drag row); the drag's Escape cancels a
 * prevented or composing key (the drag row's yield case).
 */
import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";
import { act } from "@testing-library/react";
import * as router from "../engine/command-router/router";
import type { TilingCommand, TilingInteractionCapabilities, TilingLayoutNode } from "../engine/types";
import { seeded } from "./golden/cases";
import { allLeafIds, pick, randomLayout, slotEntries, type Random } from "./multi-selection-fixture";
import { GEOMETRY, installProbeDom, pointer, wait } from "./helpers/probe-dom";
import { mountProbe, QUIET, type Probe } from "./helpers/probe-host";

installProbeDom();

const ON: TilingInteractionCapabilities = { ...QUIET, maximize: { enable: true }, masterLayout: true };
const OFF: TilingInteractionCapabilities = { ...ON, paneSwitching: { ...QUIET.paneSwitching, multiSelectGrouping: false } };

const leaf = (id: string, tileId: string) => ({ kind: "leaf" as const, id, tileId });
/** A | (B / C) | D: every pane has a neighbour, a split to cycle, panes to group. */
const SCENE: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.3,
  first: leaf("A", "a"),
  second: {
    kind: "split",
    id: "rest",
    axis: "horizontal",
    ratio: 0.5,
    first: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("B", "b"), second: leaf("C", "c") },
    second: leaf("D", "d"),
  },
};

function pick2(probe: Probe, ids: ReadonlyArray<string>): void {
  for (const id of ids) act((): void => probe.args(id)?.onToggleMultiSelect());
}

function selection(probe: Probe): string {
  return JSON.stringify(probe.handle().multiSelection().entries);
}

interface KeySpec {
  readonly name: string;
  readonly init: KeyboardEventInit;
}

const KEYS: ReadonlyArray<KeySpec> = [
  { name: "Alt+L", init: { code: "KeyL", key: "l", altKey: true } },
  { name: "Alt+G", init: { code: "KeyG", key: "g", altKey: true } },
  { name: "Escape", init: { code: "Escape", key: "Escape" } },
  { name: "ArrowRight", init: { code: "ArrowRight", key: "ArrowRight" } },
];

/** Fire a key at `target` as a browser would: on the element, bubbling to the document. */
function press(target: EventTarget, spec: KeySpec, options: { prevented?: boolean; composing?: boolean } = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...spec.init, isComposing: options.composing === true });
  if (options.prevented === true) {
    target.addEventListener("keydown", (e: Event): void => e.preventDefault(), { once: true });
  }
  act((): void => {
    target.dispatchEvent(event);
  });
  return event;
}

/** What a key can change: the tree, focus, maximize, the set, move mode. */
function state(probe: Probe): Record<string, string> {
  const move: string[] = allLeafIds(probe.layout()).map((id: string): string => {
    const args = probe.args(id);
    return `${id}:${String(args?.isMoveSource)}:${String(args?.moveTargetPlacement)}`;
  });
  return {
    layout: JSON.stringify(probe.layout()),
    focus: String(probe.focused()),
    maximize: String(probe.maximized()),
    selection: selection(probe),
    move: move.join(","),
  };
}

function delta(before: Record<string, string>, after: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(after)) if (before[key] !== after[key]) out[key] = after[key];
  return out;
}

describe("K1, clear", (): void => {
  it("canRun is 'the set has an entry'; a clear empties it, keeps the tree and tells once only when it had one", (): void => {
    const runs = { withEntry: 0, withGroup: 0, empty: 0, off: 0 };
    for (let seed = 1; seed <= 90; seed += 1) {
      const random: Random = seeded(seed * 2654435761);
      const layout: TilingLayoutNode = randomLayout(random, 6, 0.4);
      const off: boolean = seed % 9 === 0;
      const probe: Probe = mountProbe({ layout, interaction: off ? OFF : ON, focused: allLeafIds(layout)[0] });
      const slots = slotEntries(layout);
      const count: number = seed % 3 === 0 ? 0 : 1 + Math.floor(random() * slots.length);
      for (const entry of slots.slice(0, count)) {
        // A group is picked through its active tab's toggle: the set holds the group.
        const id: string = entry.kind === "pane" ? entry.id : (layoutGroupActive(layout, entry.id) ?? entry.id);
        act((): void => probe.args(id)?.onToggleMultiSelect());
      }
      const entries = probe.handle().multiSelection().entries;
      const hasEntry: boolean = entries.length > 0;
      expect({ seed, canRun: probe.handle().canRun({ kind: "clear-multi-selection" }) }).toEqual({ seed, canRun: hasEntry });
      const layoutBefore: TilingLayoutNode = probe.layout();
      const tellsBefore: number = probe.tells().length;
      const layoutEvents: number = probe.events().filter((event) => event.kind === "layout").length;
      probe.dispatch({ kind: "clear-multi-selection" });
      expect(probe.handle().multiSelection().entries).toEqual([]);
      expect(probe.layout()).toBe(layoutBefore);
      expect(probe.events().filter((event) => event.kind === "layout").length).toBe(layoutEvents);
      expect({ seed, told: probe.tells().length - tellsBefore }).toEqual({ seed, told: hasEntry ? 1 : 0 });
      if (off) runs.off += 1;
      else if (hasEntry) {
        runs.withEntry += 1;
        if (entries.some((entry) => entry.kind === "group")) runs.withGroup += 1;
      } else runs.empty += 1;
      probe.unmount();
    }
    expect(runs.withEntry).toBeGreaterThanOrEqual(40);
    expect(runs.withGroup).toBeGreaterThanOrEqual(10);
    expect(runs.empty).toBeGreaterThanOrEqual(20);
    expect(runs.off).toBeGreaterThanOrEqual(10);
  });
});

function layoutGroupActive(node: TilingLayoutNode, groupId: string): string | null {
  if (node.kind === "group") return node.id === groupId ? node.activeMemberId : null;
  if (node.kind === "leaf") return null;
  return layoutGroupActive(node.first, groupId) ?? layoutGroupActive(node.second, groupId);
}

describe("K2, one path", (): void => {
  it("Escape, onClearMultiSelection() and dispatch(clear) give the same states, each through the router once", (): void => {
    const spy = jest.spyOn(router, "routeTilingCommandVerdict");
    const perPath = { escape: 0, arg: 0, dispatch: 0 };
    try {
      for (let seed = 1; seed <= 12; seed += 1) {
        const random: Random = seeded(seed * 40503);
        const runs: string[][] = [];
        for (const path of ["escape", "arg", "dispatch"] as const) {
          const replay: Random = seeded(seed * 40503);
          const probe: Probe = mountProbe({ layout: SCENE, interaction: ON, focused: "A" });
          probe.pointerIn();
          const states: string[] = [];
          for (let step = 0; step < 8; step += 1) {
            pick2(probe, [pick(replay, ["A", "B", "C", "D"])]);
            if (replay() < 0.5) pick2(probe, [pick(replay, ["A", "B", "C", "D"])]);
            spy.mockClear();
            const tells: number = probe.tells().length;
            if (path === "escape") press(document.body, KEYS[2]);
            else if (path === "arg") act((): void => probe.args("A")?.onClearMultiSelection());
            else probe.dispatch({ kind: "clear-multi-selection" });
            const routed: number = spy.mock.calls.filter(([, command]) => (command as TilingCommand).kind === "clear-multi-selection").length;
            expect({ seed, path, step, routed }).toEqual({ seed, path, step, routed: 1 });
            states.push(`${JSON.stringify(state(probe))}|${probe.tells().length - tells}`);
            perPath[path] += 1;
          }
          runs.push(states);
          probe.unmount();
        }
        void random;
        expect(runs[1]).toEqual(runs[0]);
        expect(runs[2]).toEqual(runs[0]);
      }
    } finally {
      spy.mockRestore();
    }
    expect(Math.min(perPath.escape, perPath.arg, perPath.dispatch)).toBeGreaterThanOrEqual(20);
  });
});

type Target = "layout" | "page" | "other" | "input" | "editable" | "divider";
type Engaged = "focus" | "pointer" | "maximize" | "move" | "none";
const TARGETS: ReadonlyArray<Target> = ["layout", "page", "other", "input", "editable", "divider"];
const ENGAGED: ReadonlyArray<Engaged> = ["focus", "pointer", "maximize", "move", "none"];

interface Case {
  readonly target: Target;
  readonly engaged: Engaged;
  readonly key: KeySpec;
  readonly prevented: boolean;
  readonly composing: boolean;
  readonly set: boolean;
}

/** The row of the rule a case falls in, and whether the layout takes the key. */
function rule(c: Case): { row: string; taken: boolean } {
  // A divider's key is the divider's own (its keyboard resize), whatever else holds.
  if (c.target === "divider") return { row: "D3 divider", taken: false };
  if (c.prevented) return { row: "D1 prevented", taken: false };
  if (c.composing) return { row: "D2 composing", taken: false };
  if (c.target === "input") return { row: "D3 input", taken: false };
  if (c.target === "editable") return { row: "D4 editable", taken: false };
  // The key goes to the focused element: a key at a target in the layout has focus there.
  const by: Engaged | null =
    c.engaged === "pointer" || c.engaged === "maximize" || c.engaged === "move" ? c.engaged : c.target === "layout" ? "focus" : null;
  if (by != null) return { row: `engaged ${by}`, taken: true };
  if (c.set) {
    if (c.target === "other") return { row: "set, in other layout", taken: false };
    const setKey: boolean = c.key.name === "Escape" || c.key.name === "Alt+G";
    return { row: `set, outside: ${c.key.name}`, taken: setKey };
  }
  return { row: "not engaged", taken: false };
}

/** Mount the case's scene: the set, the engagement, and a page button and another layout beside it. */
function scene(c: Case, fullyEngaged: boolean): { probe: Probe; other: Probe; page: HTMLButtonElement; target: HTMLElement } {
  const page: HTMLButtonElement = document.createElement("button");
  page.textContent = "page";
  document.body.appendChild(page);
  const other: Probe = mountProbe({ layout: leaf("Z", "z"), interaction: ON });
  const probe: Probe = mountProbe({
    layout: SCENE,
    interaction: ON,
    focused: "A",
    fields: true,
    maximized: c.engaged === "maximize" ? "B" : null,
  });
  if (c.set) pick2(probe, ["B", "C"]);
  if (c.engaged === "move") probe.dispatch({ kind: "enter-move-mode", leafId: "A" });
  if (c.engaged === "pointer" || fullyEngaged) probe.pointerIn();
  const article: HTMLElement = probe.container.querySelector<HTMLElement>(`[data-leaf-id="${c.engaged === "maximize" ? "B" : "A"}"]`)!;
  let target: HTMLElement;
  if (fullyEngaged) target = article;
  else if (c.target === "layout") target = article;
  else if (c.target === "page") target = page;
  else if (c.target === "other") target = other.container.querySelector<HTMLElement>("[data-leaf-id]")!;
  else if (c.target === "input") target = article.querySelector<HTMLElement>('[data-probe="input"]')!;
  else if (c.target === "editable") target = article.querySelector<HTMLElement>('[data-probe="editable"]')!;
  else {
    const divider: HTMLElement | null = probe.container.querySelector<HTMLElement>('[role="separator"]');
    if (divider == null) throw new Error("no divider drawn");
    target = divider;
  }
  act((): void => target.focus());
  return { probe, other, page, target };
}

function runCase(c: Case, fullyEngaged: boolean): { delta: Record<string, string>; prevented: boolean } {
  const { probe, other, page, target } = scene(c, fullyEngaged);
  const before = state(probe);
  const event: KeyboardEvent = press(target, c.key, fullyEngaged ? {} : { prevented: c.prevented, composing: c.composing });
  const out = { delta: delta(before, state(probe)), prevented: event.defaultPrevented };
  probe.unmount();
  other.unmount();
  page.remove();
  return out;
}

describe("K3, the rule: which keys the layout takes", (): void => {
  it("a key the rule leaves to the page changes nothing; a key it takes does what it does fully engaged", (): void => {
    const perRow = new Map<string, number>();
    const random: Random = seeded(9001);
    // Cases are drawn at random; a case whose row already has 20 is skipped, until every row has its floor.
    for (let n = 0; n < 4000 && [...perRow.values()].filter((count: number): boolean => count >= 15).length < 15; n += 1) {
      const target: Target = pick(random, TARGETS);
      const engaged: Engaged = pick(random, ENGAGED);
      const c: Case = {
        target,
        // A maximized pane covers the layout: no divider is drawn to press a key on.
        engaged: target === "divider" && engaged === "maximize" ? "pointer" : engaged,
        key: pick(random, KEYS),
        prevented: random() < 0.1,
        composing: random() < 0.1,
        set: random() < 0.5,
      };
      const { row, taken } = rule(c);
      if ((perRow.get(row) ?? 0) >= 20) continue;
      const seen = runCase(c, false);
      if (row === "D3 divider") {
        // The divider's own key handler may resize with an arrow; the layout's key path adds nothing.
        const own: Record<string, string> = c.key.name === "ArrowRight" ? { layout: seen.delta.layout ?? "" } : {};
        const allowed: Record<string, string> = seen.delta.layout === undefined ? {} : own;
        expect({ case: c, row, delta: seen.delta }).toEqual({ case: c, row, delta: allowed });
      } else if (!taken) {
        expect({ case: c, row, delta: seen.delta }).toEqual({ case: c, row, delta: {} });
        if (!c.prevented) expect({ case: c, row, prevented: seen.prevented }).toEqual({ case: c, row, prevented: false });
      } else {
        const reference = runCase(c, true);
        expect({ case: c, row, delta: seen.delta, prevented: seen.prevented }).toEqual({
          case: c,
          row,
          delta: reference.delta,
          prevented: reference.prevented,
        });
      }
      perRow.set(row, (perRow.get(row) ?? 0) + 1);
    }
    console.log(`K3 cases per row: ${JSON.stringify(Object.fromEntries(perRow))}`);
    for (const row of [
      "D1 prevented",
      "D2 composing",
      "D3 input",
      "D3 divider",
      "D4 editable",
      "engaged focus",
      "engaged pointer",
      "engaged maximize",
      "engaged move",
      "not engaged",
      "set, outside: Escape",
      "set, outside: Alt+G",
      "set, outside: ArrowRight",
      "set, outside: Alt+L",
      "set, in other layout",
    ]) {
      expect({ row, enough: (perRow.get(row) ?? 0) >= 15 }).toEqual({ row, enough: true });
    }
  });
});

describe("K4, the host's case", (): void => {
  it("two panes picked, pointer over a page header, focus on the body: Escape clears, Alt+G groups; Alt+L with no set does nothing", (): void => {
    for (let n = 0; n < 10; n += 1) {
      const header: HTMLElement = document.createElement("header");
      document.body.appendChild(header);
      const ids: string[] = [["A", "B"], ["B", "C"], ["C", "D"], ["A", "D"]][n % 4];
      for (const branch of ["escape", "group", "empty"] as const) {
        const probe: Probe = mountProbe({ layout: SCENE, interaction: ON, focused: "A" });
        probe.pointerOut();
        act((): void => (document.activeElement as HTMLElement | null)?.blur());
        act((): void => {
          pointer(header, "pointermove", 10, 10, { buttons: 0 });
        });
        if (branch !== "empty") pick2(probe, ids);
        const before = state(probe);
        if (branch === "escape") {
          press(document.body, KEYS[2]);
          expect(probe.handle().multiSelection().entries).toEqual([]);
          expect(probe.layout()).toEqual(JSON.parse(before.layout));
        } else if (branch === "group") {
          press(document.body, KEYS[1]);
          const grouped: boolean = JSON.stringify(probe.layout()).includes('"kind":"group"');
          expect({ n, grouped }).toEqual({ n, grouped: true });
        } else {
          press(header, KEYS[0]);
          expect(delta(before, state(probe))).toEqual({});
        }
        probe.unmount();
      }
      header.remove();
    }
  });
});

describe("two mounted layouts on one page: keys targeting layout B never act on layout A's multi-selection", (): void => {
  const OTHER_SCENE: TilingLayoutNode = {
    kind: "split",
    id: "other-root",
    axis: "horizontal",
    ratio: 0.5,
    first: leaf("X", "x"),
    second: leaf("Y", "y"),
  };

  function mountPair(order: "A-first" | "B-first"): { layoutA: Probe; layoutB: Probe; targetInB: HTMLElement } {
    const mountA = (): Probe => mountProbe({ layout: SCENE, interaction: ON, focused: "A" });
    const mountB = (): Probe => mountProbe({ layout: OTHER_SCENE, interaction: ON, focused: "X" });
    const layoutA: Probe = order === "A-first" ? mountA() : mountB();
    const layoutB: Probe = order === "A-first" ? mountB() : mountA();
    const a: Probe = order === "A-first" ? layoutA : layoutB;
    const b: Probe = order === "A-first" ? layoutB : layoutA;
    a.pointerOut();
    b.pointerOut();
    const targetInB: HTMLElement = b.container.querySelector<HTMLElement>('[data-leaf-id="X"]')!;
    act((): void => targetInB.focus());
    return { layoutA: a, layoutB: b, targetInB };
  }

  it.each(["A-first", "B-first"] as const)(
    "mount order %s: Escape and Alt+G targeting layout B leave layout A's multi-selection intact",
    (order): void => {
      for (const key of [KEYS[2], KEYS[1]]) {
        const { layoutA, layoutB, targetInB } = mountPair(order);
        pick2(layoutA, ["B", "C"]);
        const beforeA = state(layoutA);
        press(targetInB, key);
        expect(delta(beforeA, state(layoutA))).toEqual({});
        expect(layoutA.handle().multiSelection().entries).toEqual([
          { kind: "pane", id: "B" },
          { kind: "pane", id: "C" },
        ]);
        layoutA.unmount();
        layoutB.unmount();
      }
    },
  );

  it.each(["A-first", "B-first"] as const)(
    "mount order %s: when both layouts have multi-selections, Escape and Alt+G in B act only on B",
    (order): void => {
      // Escape inside B clears B's selection without touching A's.
      {
        const { layoutA, layoutB, targetInB } = mountPair(order);
        pick2(layoutA, ["B", "C"]);
        pick2(layoutB, ["X", "Y"]);
        const beforeA = state(layoutA);
        press(targetInB, KEYS[2]);
        expect(delta(beforeA, state(layoutA))).toEqual({});
        expect(layoutB.handle().multiSelection().entries).toEqual([]);
        layoutA.unmount();
        layoutB.unmount();
      }
      // Alt+G inside B groups B's selection without touching A's.
      {
        const { layoutA, layoutB, targetInB } = mountPair(order);
        pick2(layoutA, ["B", "C"]);
        pick2(layoutB, ["X", "Y"]);
        const beforeA = state(layoutA);
        press(targetInB, KEYS[1]);
        expect(delta(beforeA, state(layoutA))).toEqual({});
        expect(JSON.stringify(layoutB.layout())).toContain('"kind":"group"');
        expect(layoutB.handle().multiSelection().entries).toEqual([]);
        layoutA.unmount();
        layoutB.unmount();
      }
    },
  );

  it("keys targeting outside any layout (document.body) still act on layout A's multi-selection", (): void => {
    const { layoutA, layoutB } = mountPair("A-first");
    pick2(layoutA, ["B", "C"]);
    act((): void => (document.activeElement as HTMLElement | null)?.blur());
    press(document.body, KEYS[2]);
    expect(layoutA.handle().multiSelection().entries).toEqual([]);
    pick2(layoutA, ["B", "C"]);
    press(document.body, KEYS[1]);
    expect(JSON.stringify(layoutA.layout())).toContain('"kind":"group"');
    layoutA.unmount();
    layoutB.unmount();
  });
});

describe("the drag row: while a pane drag is in flight", (): void => {
  it("no key changes anything, and one Escape cancels the drag and leaves the set", async (): Promise<void> => {
    const perKey = new Map<string, number>();
    for (let n = 0; n < 40; n += 1) {
      const key: KeySpec = KEYS[n % KEYS.length];
      const probe: Probe = mountProbe({
        layout: SCENE,
        interaction: ON,
        focused: "A",
        props: { paneIdentity: "stable", dragPreview: "indicator", heldLook: "none" },
      });
      probe.pointerIn();
      GEOMETRY.set("a", { x: 0, y: 0, width: 300, height: 600 });
      GEOMETRY.set("b", { x: 300, y: 0, width: 350, height: 300 });
      GEOMETRY.set("c", { x: 300, y: 300, width: 350, height: 300 });
      GEOMETRY.set("d", { x: 650, y: 0, width: 350, height: 600 });
      pick2(probe, ["B", "C"]);
      await act(async (): Promise<void> => {
        pointer(probe.header("A"), "pointerdown", 100, 20);
        await wait(5);
      });
      for (const [x, y] of [
        [130, 60],
        [160, 80],
      ]) {
        await act(async (): Promise<void> => {
          pointer(window, "pointermove", x, y);
          await wait(30);
        });
      }
      expect(probe.events().filter((event) => event.kind === "drag").map((event) => (event as { active: boolean }).active)).toEqual([true]);
      const before = state(probe);
      press(document.activeElement ?? document.body, key);
      await act(async (): Promise<void> => {
        await wait(20);
      });
      const drags: boolean[] = probe.events().filter((event) => event.kind === "drag").map((event) => (event as { active: boolean }).active);
      expect({ n, key: key.name, delta: delta(before, state(probe)) }).toEqual({ n, key: key.name, delta: {} });
      expect({ n, key: key.name, drags }).toEqual({ n, key: key.name, drags: key.name === "Escape" ? [true, false] : [true] });
      await act(async (): Promise<void> => {
        pointer(window, "pointerup", 160, 80);
        await wait(20);
      });
      perKey.set(key.name, (perKey.get(key.name) ?? 0) + 1);
      probe.unmount();
    }
    for (const spec of KEYS) expect(perKey.get(spec.name) ?? 0).toBeGreaterThanOrEqual(10);
    // 40 drags in real time: close to jest's 10 s on a busy machine.
  }, 60_000);

  it("the drag's Escape yields to a key a handler already prevented and to a composition: the drag stays in flight", async (): Promise<void> => {
    const perCase = new Map<string, number>();
    const escape: KeySpec = KEYS.find((spec) => spec.name === "Escape")!;
    for (let n = 0; n < 20; n += 1) {
      const yielded: "prevented" | "composing" = n % 2 === 0 ? "prevented" : "composing";
      const probe: Probe = mountProbe({
        layout: SCENE,
        interaction: ON,
        focused: "A",
        props: { paneIdentity: "stable", dragPreview: "indicator", heldLook: "none" },
      });
      probe.pointerIn();
      GEOMETRY.set("a", { x: 0, y: 0, width: 300, height: 600 });
      GEOMETRY.set("b", { x: 300, y: 0, width: 350, height: 300 });
      GEOMETRY.set("c", { x: 300, y: 300, width: 350, height: 300 });
      GEOMETRY.set("d", { x: 650, y: 0, width: 350, height: 600 });
      await act(async (): Promise<void> => {
        pointer(probe.header("A"), "pointerdown", 100, 20);
        await wait(5);
      });
      for (const [x, y] of [
        [130, 60],
        [160, 80],
      ]) {
        await act(async (): Promise<void> => {
          pointer(window, "pointermove", x, y);
          await wait(30);
        });
      }
      const drags = (): boolean[] =>
        probe.events().filter((event) => event.kind === "drag").map((event) => (event as { active: boolean }).active);
      expect(drags()).toEqual([true]);
      const before = state(probe);
      press(document.activeElement ?? document.body, escape, { [yielded]: true });
      await act(async (): Promise<void> => {
        await wait(20);
      });
      expect({ n, yielded, delta: delta(before, state(probe)), drags: drags() }).toEqual({ n, yielded, delta: {}, drags: [true] });
      // Still in flight: a plain Escape now cancels it.
      press(document.activeElement ?? document.body, escape);
      await act(async (): Promise<void> => {
        await wait(20);
      });
      expect({ n, yielded, drags: drags() }).toEqual({ n, yielded, drags: [true, false] });
      await act(async (): Promise<void> => {
        pointer(window, "pointerup", 160, 80);
        await wait(20);
      });
      perCase.set(yielded, (perCase.get(yielded) ?? 0) + 1);
      probe.unmount();
    }
    expect(perCase.get("prevented") ?? 0).toBeGreaterThanOrEqual(10);
    expect(perCase.get("composing") ?? 0).toBeGreaterThanOrEqual(10);
  }, 60_000);
});

afterAll((): void => {
  jest.restoreAllMocks();
});
beforeAll((): void => undefined);
