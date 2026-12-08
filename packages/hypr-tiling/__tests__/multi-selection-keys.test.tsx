/**
 * @jest-environment jsdom
 *
 * The multi-selection in the renderer, over seeded layouts and every focused pane:
 *
 * - P3 (Alt+G): with no entry Alt+G is `toggle-group` (the same tree as the command dispatched); with one entry it
 *   changes nothing and keeps the set; with two or more it is `group-multi-selection`; with multi-selection off it is
 *   `toggle-group` whatever was toggled; `toggle-group` dispatched never reads the set. A floor on each.
 * - P6 in the renderer: a member's toggle enters its group, never the member; Alt+click on a group's strip selects
 *   the group; the set drops what the tree lost.
 * - P7 (the set on the handle): a set change tells `subscribe` once, changes `version`, leaves the tree as it was and
 *   calls no `onLayoutChange` (no undo step for a host that keeps one); `multiSelection()` is the same object until
 *   the set or its action changes; `canRun({ kind: "group-multi-selection" })` is true exactly when the action is
 *   "group" or "add-to-group". A floor on each.
 *
 * Red controls (`scripts/multi-selection-mutants.mjs`): Alt+G falls back to `toggle-group` with one entry; a member
 * enters the set; the set change not told to subscribers.
 */
import { afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { multiSelectionAction } from "../engine/multi-selection";
import { collectGroups, findGroupContainingLeaf } from "../engine/state";
import type {
  TilingCommand,
  TilingCommandHandle,
  TilingInteractionCapabilities,
  TilingLayoutNode,
  TilingMultiSelection,
  TilingRenderTileProps,
  TilingTile,
} from "../engine/types";
import { seeded } from "./golden/cases";
import { allLeafIds, pick, randomLayout, type Random } from "./multi-selection-fixture";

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
  if (typeof window.requestAnimationFrame !== "function") {
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      window.setTimeout((): void => callback(Date.now()), 0) as unknown as number;
    window.cancelAnimationFrame = (handle: number): void => window.clearTimeout(handle);
  }
});

afterEach((): void => {
  cleanup();
});

const QUIET: TilingInteractionCapabilities = {
  customCursor: false,
  dragRecovery: { enable: false },
  paneSwitching: { showContentToggle: false, showSwitcherOverlay: false },
};

interface Mounted {
  readonly container: HTMLElement;
  readonly handle: () => TilingCommandHandle;
  readonly layout: () => TilingLayoutNode;
  /** How many times the host was told of a new layout. */
  readonly layoutChanges: () => number;
  /** A pane's own toggle (its header control). */
  readonly toggle: (leafId: string) => void;
  readonly args: (leafId: string) => TilingRenderTileProps | undefined;
  readonly altG: () => void;
  readonly dispatch: (command: TilingCommand) => void;
  /** Re-render the host with nothing changed but a counter. */
  readonly rerender: () => void;
}

function mount(initial: TilingLayoutNode, focused: string | null, interaction: TilingInteractionCapabilities = QUIET): Mounted {
  const ref = React.createRef<TilingCommandHandle>();
  const args = new Map<string, TilingRenderTileProps>();
  let current: TilingLayoutNode = initial;
  let changes = 0;
  let bump: () => void = (): void => undefined;
  const tiles: TilingTile[] = allLeafIds(initial).map((id: string): TilingTile => ({ id: `t${id.slice(1)}`, title: id, accent: "amber" }));

  function Host(): React.ReactElement {
    const [layout, setLayout] = React.useState<TilingLayoutNode>(initial);
    const [focus, setFocus] = React.useState<string | null>(focused);
    const [, setTick] = React.useState(0);
    bump = (): void => setTick((n: number): number => n + 1);
    current = layout;
    return (
      <TilingRenderer
        ref={ref}
        layout={layout}
        tiles={tiles}
        config={{ gapPx: 8, minPaneSizePx: 40, handleSizePx: 6 }}
        interaction={interaction}
        focusedLeafId={focus}
        onFocusedLeafChange={setFocus}
        onLayoutChange={(next: TilingLayoutNode): void => {
          changes += 1;
          setLayout(next);
        }}
        renderTile={(a: TilingRenderTileProps): React.ReactNode => {
          args.set(a.leafId, a);
          return (
            <article data-leaf-id={a.leafId}>
              <header data-testid={`header-${a.leafId}`}>{a.tile.title}</header>
            </article>
          );
        }}
      />
    );
  }

  const { container } = render(<Host />);
  act((): void => {
    fireEvent.pointerEnter(container.firstElementChild as HTMLElement);
  });
  return {
    container,
    handle: (): TilingCommandHandle => ref.current!,
    layout: (): TilingLayoutNode => current,
    layoutChanges: (): number => changes,
    toggle: (leafId: string): void => {
      act((): void => args.get(leafId)?.onToggleMultiSelect());
    },
    args: (leafId: string): TilingRenderTileProps | undefined => args.get(leafId),
    altG: (): void => {
      act((): void => {
        fireEvent.keyDown(document, { code: "KeyG", key: "g", altKey: true });
      });
    },
    dispatch: (command: TilingCommand): void => {
      act((): void => {
        ref.current!.dispatch(command);
      });
    },
    rerender: (): void => {
      act((): void => bump());
    },
  };
}

/** Seeded layouts of two to five slots with groups, and one leaf of each slot to select by. */
function cases(seed: number, count: number): Array<{ layout: TilingLayoutNode; random: Random }> {
  const random: Random = seeded(seed);
  const out: Array<{ layout: TilingLayoutNode; random: Random }> = [];
  while (out.length < count) {
    const layout: TilingLayoutNode = randomLayout(random, 5, 0.4);
    if (allLeafIds(layout).length >= 2) out.push({ layout, random });
  }
  return out;
}

/** One leaf per slot: a loose pane, or a group's active member. */
function slotLeaves(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.id];
  if (node.kind === "group") return [node.activeMemberId];
  return [...slotLeaves(node.first), ...slotLeaves(node.second)];
}

const json = (layout: TilingLayoutNode): string => JSON.stringify(layout);

describe("P3: Alt+G acts on the set while it has an entry, else it is toggle-group", (): void => {
  it("P3: no entry = toggle-group; one entry = nothing; two or more = group-multi-selection; off = toggle-group", (): void => {
    const seen = { empty: 0, emptyChanged: 0, one: 0, many: 0, manyChanged: 0, off: 0, dispatchedIgnoresSet: 0 };
    const failures: string[] = [];
    for (const { layout, random } of cases(3153, 24)) {
      const focused: string = pick(random, allLeafIds(layout));
      const slots: string[] = slotLeaves(layout);

      // No entry: Alt+G is the toggle-group command.
      const keyed: Mounted = mount(layout, focused);
      keyed.altG();
      const commanded: Mounted = mount(layout, focused);
      commanded.dispatch({ kind: "toggle-group" });
      seen.empty += 1;
      if (json(keyed.layout()) !== json(commanded.layout())) failures.push(`empty: Alt+G is not toggle-group on ${json(layout)}`);
      if (json(keyed.layout()) !== json(layout)) seen.emptyChanged += 1;
      cleanup();

      // One entry: nothing changes and the set stays.
      const one: Mounted = mount(layout, focused);
      one.toggle(pick(random, slots));
      const before: TilingMultiSelection = one.handle().multiSelection();
      one.altG();
      seen.one += 1;
      if (one.layoutChanges() !== 0 || json(one.layout()) !== json(layout)) failures.push(`one: Alt+G changed the tree of ${json(layout)}`);
      if (one.handle().multiSelection().entries.length !== 1 || one.handle().multiSelection() !== before) failures.push("one: the set changed");
      cleanup();

      if (slots.length >= 2) {
        // Two or more: the set's command.
        const picked: string[] = slots.filter((): boolean => random() < 0.7);
        if (picked.length < 2) picked.splice(0, picked.length, slots[0], slots[1]);
        const many: Mounted = mount(layout, focused);
        for (const leafId of picked) many.toggle(leafId);
        const twin: Mounted = mount(layout, focused);
        for (const leafId of picked) twin.toggle(leafId);
        many.altG();
        twin.dispatch({ kind: "group-multi-selection" });
        seen.many += 1;
        if (json(many.layout()) !== json(twin.layout())) failures.push(`many: Alt+G is not group-multi-selection on ${json(layout)}`);
        if (json(many.layout()) !== json(layout)) {
          seen.manyChanged += 1;
          if (many.handle().multiSelection().entries.length !== 0) failures.push("many: the set is kept after a group");
        }
        cleanup();

        // toggle-group dispatched does not read the set.
        const withSet: Mounted = mount(layout, focused);
        for (const leafId of picked) withSet.toggle(leafId);
        withSet.dispatch({ kind: "toggle-group" });
        const without: Mounted = mount(layout, focused);
        without.dispatch({ kind: "toggle-group" });
        seen.dispatchedIgnoresSet += 1;
        if (json(withSet.layout()) !== json(without.layout())) failures.push(`toggle-group read the set on ${json(layout)}`);
        cleanup();

        // Multi-selection off: toggles do nothing and Alt+G is toggle-group.
        const offCaps: TilingInteractionCapabilities = { ...QUIET, paneSwitching: { ...QUIET.paneSwitching, multiSelectGrouping: false } };
        const off: Mounted = mount(layout, focused, offCaps);
        for (const leafId of picked) off.toggle(leafId);
        off.altG();
        const offTwin: Mounted = mount(layout, focused, offCaps);
        offTwin.dispatch({ kind: "toggle-group" });
        seen.off += 1;
        if (json(off.layout()) !== json(offTwin.layout())) failures.push(`off: Alt+G is not toggle-group on ${json(layout)}`);
        cleanup();
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(seen.empty).toBeGreaterThanOrEqual(20);
    expect(seen.emptyChanged).toBeGreaterThanOrEqual(8);
    expect(seen.one).toBeGreaterThanOrEqual(20);
    expect(seen.many).toBeGreaterThanOrEqual(10);
    expect(seen.manyChanged).toBeGreaterThanOrEqual(8);
    expect(seen.off).toBeGreaterThanOrEqual(10);
    expect(seen.dispatchedIgnoresSet).toBeGreaterThanOrEqual(10);
  });
});

describe("P6 in the renderer: the set holds loose panes and whole groups", (): void => {
  it("P6: a member's toggle enters its group; the member's args read the group's entry", (): void => {
    let members = 0;
    const failures: string[] = [];
    for (const { layout, random } of cases(6253, 20)) {
      const m: Mounted = mount(layout, null);
      for (let i = 0; i < 6; i += 1) {
        // A drawn pane: a loose one, or a group's active member (its hidden members draw nothing).
        const leafId: string = pick(random, slotLeaves(m.layout()));
        const group = findGroupContainingLeaf(m.layout(), leafId);
        const had: boolean = m.handle().multiSelection().entries.some((e) => e.id === (group?.id ?? leafId));
        m.toggle(leafId);
        const entries = m.handle().multiSelection().entries;
        if (group != null) {
          members += 1;
          if (entries.some((e) => e.kind === "pane" && e.id === leafId)) failures.push(`the member ${leafId} entered the set`);
          if (entries.some((e) => e.kind === "group" && e.id === group.id) === had) failures.push(`the toggle of ${leafId} did not toggle ${group.id}`);
          const a = m.args(group.activeMemberId);
          if (a == null || a.isMultiSelected !== !had) failures.push(`${group.activeMemberId} reads isMultiSelected ${a?.isMultiSelected}`);
        }
      }
      cleanup();
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(members).toBeGreaterThanOrEqual(30);
  });

  it("P6: Alt+click on a group's strip selects the group, and the set drops a group the tree lost", (): void => {
    const layout: TilingLayoutNode = {
      kind: "split",
      id: "S0",
      axis: "horizontal",
      ratio: 0.5,
      first: { kind: "group", id: "G0", members: [{ kind: "leaf", id: "L0", tileId: "t0" }, { kind: "leaf", id: "L1", tileId: "t1" }], activeMemberId: "L0" },
      second: { kind: "leaf", id: "L2", tileId: "t2" },
    };
    const m: Mounted = mount(layout, null);
    const strip = m.container.querySelector<HTMLElement>(".hpt-group-tab-strip");
    expect(strip).not.toBeNull();
    act((): void => {
      fireEvent.click(strip!.querySelector('[role="tab"]') ?? strip!, { altKey: true });
    });
    expect(m.handle().multiSelection().entries).toEqual([{ kind: "group", id: "G0" }]);
    expect(m.layoutChanges()).toBe(0);
    m.dispatch({ kind: "ungroup", groupId: "G0" });
    expect(collectGroups(m.layout())).toHaveLength(0);
    expect(m.handle().multiSelection().entries).toEqual([]);
  });
});

describe("P7: the set on the handle", (): void => {
  it("P7: a set change tells subscribe once, changes version, keeps the tree; the read is stable; canRun agrees", (): void => {
    const seen = { changes: 0, stable: 0, canRunTrue: 0, canRunFalse: 0 };
    const failures: string[] = [];
    for (const { layout, random } of cases(7153, 16)) {
      const m: Mounted = mount(layout, pick(random, allLeafIds(layout)));
      let told = 0;
      const unsubscribe = m.handle().subscribe((): void => {
        told += 1;
      });
      for (let i = 0; i < 8; i += 1) {
        // A re-render with nothing changed: the same read, nobody told.
        const read: TilingMultiSelection = m.handle().multiSelection();
        const version: number = m.handle().version();
        told = 0;
        m.rerender();
        if (m.handle().multiSelection() !== read || m.handle().version() !== version || told !== 0) {
          failures.push("a re-render changed the read or told subscribers");
        } else {
          seen.stable += 1;
        }

        const tree: string = json(m.layout());
        const changesBefore: number = m.layoutChanges();
        told = 0;
        m.toggle(pick(random, slotLeaves(m.layout())));
        const after: TilingMultiSelection = m.handle().multiSelection();
        seen.changes += 1;
        if (told !== 1) failures.push(`a set change told subscribers ${told} times`);
        if (m.handle().version() === version) failures.push("a set change kept version");
        if (after === read) failures.push("a set change kept the read");
        if (json(m.layout()) !== tree || m.layoutChanges() !== changesBefore) failures.push("a set change touched the tree");
        if (JSON.stringify(after.action) !== JSON.stringify(multiSelectionAction(m.layout(), after.entries))) {
          failures.push(`the read's action ${JSON.stringify(after.action)} is not the set's`);
        }
        const runs: boolean = m.handle().canRun({ kind: "group-multi-selection" });
        const says: boolean = after.action?.kind === "group" || after.action?.kind === "add-to-group";
        if (runs !== says) failures.push(`canRun ${runs} with the action ${JSON.stringify(after.action)}`);
        seen[runs ? "canRunTrue" : "canRunFalse"] += 1;
      }
      unsubscribe();
      cleanup();
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(seen.changes).toBeGreaterThanOrEqual(100);
    expect(seen.stable).toBeGreaterThanOrEqual(100);
    expect(seen.canRunTrue).toBeGreaterThanOrEqual(20);
    expect(seen.canRunFalse).toBeGreaterThanOrEqual(20);
  });
});
