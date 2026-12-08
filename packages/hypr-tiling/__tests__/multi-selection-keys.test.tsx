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
 *   "group" or "add-to-group". A floor on each. All of P7 runs in a single layout and in a workspace set; and a tree
 *   change that drops an entry (by a command, or a new layout from the host) tells `subscribe` once, not once for the
 *   tree and again for the set.
 * - Under a maximize: after `group-multi-selection`, and after the `restore` that follows, the focused pane is a drawn
 *   pane. A floor on the cases with a maximize.
 *
 * Red controls (`scripts/multi-selection-mutants.mjs`): Alt+G falls back to `toggle-group` with one entry; a member
 * enters the set; the set change not told to subscribers; a tree change that drops an entry tells subscribers twice;
 * focus moves to a pane that is not drawn.
 */
import { afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { multiSelectionAction } from "../engine/multi-selection";
import {
  collectGroups,
  findGroupContainingLeaf,
  groupLeaves as groupLeavesOf,
  layoutWithMaximizedGroupMember,
  readLeafNodeIds,
} from "../engine/state";
import type {
  TilingCommand,
  TilingCommandHandle,
  TilingInteractionCapabilities,
  TilingLayoutNode,
  TilingMultiSelection,
  TilingRenderTileProps,
  TilingTile,
} from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { seeded } from "./golden/cases";
import { allLeafIds, allTileIds, pick, randomLayout, type Random } from "./multi-selection-fixture";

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
  /** The host hands the renderer a new layout (in a workspace set, the active workspace's). */
  readonly setLayout: (layout: TilingLayoutNode) => void;
  readonly focused: () => string | null;
  readonly maximized: () => string | null;
}

interface MountOptions {
  readonly interaction?: TilingInteractionCapabilities;
  /** Mount a workspace set: the layout is workspace "one"'s, beside a workspace "two" of one pane. */
  readonly workspaceSet?: boolean;
  readonly maximized?: string | null;
}

/** The second workspace's own pane, outside every seeded layout's ids. */
const OTHER: TilingLayoutNode = { kind: "leaf", id: "W0", tileId: "tW0" };

function mount(initial: TilingLayoutNode, focused: string | null, opts: MountOptions = {}): Mounted {
  const interaction: TilingInteractionCapabilities = opts.interaction ?? QUIET;
  const ref = React.createRef<TilingCommandHandle>();
  const args = new Map<string, TilingRenderTileProps>();
  let current: TilingLayoutNode = initial;
  let focusNow: string | null = focused;
  let maximizedNow: string | null = opts.maximized ?? null;
  let changes = 0;
  let bump: () => void = (): void => undefined;
  let hostSetLayout: (layout: TilingLayoutNode) => void = (): void => undefined;
  const tiles: TilingTile[] = [...allTileIds(initial), "tW0"].map((id: string): TilingTile => ({ id, title: id, accent: "amber" }));
  const renderTile = (a: TilingRenderTileProps): React.ReactNode => {
    args.set(a.leafId, a);
    return (
      <article data-leaf-id={a.leafId}>
        <header data-testid={`header-${a.leafId}`}>{a.tile.title}</header>
      </article>
    );
  };
  const common = {
    ref,
    config: { gapPx: 8, minPaneSizePx: 40, handleSizePx: 6 },
    interaction: opts.workspaceSet === true ? { ...interaction, workspaces: { enable: true, switch: { transition: "none" as const } } } : interaction,
    renderTile,
  };

  function Host(): React.ReactElement {
    const [layout, setLayout] = React.useState<TilingLayoutNode>(initial);
    const [set, setSet] = React.useState<TilingWorkspaceSet>({
      activeId: "one",
      workspaces: [
        { id: "one", name: "One", layout: initial },
        { id: "two", name: "Two", layout: OTHER },
      ],
    });
    const [focus, setFocus] = React.useState<string | null>(focused);
    const [maximized, setMaximized] = React.useState<string | null>(opts.maximized ?? null);
    const [, setTick] = React.useState(0);
    bump = (): void => setTick((n: number): number => n + 1);
    focusNow = focus;
    maximizedNow = maximized;
    const control = { focusedLeafId: focus, onFocusedLeafChange: setFocus, maximizedLeafId: maximized, onMaximizedLeafChange: setMaximized };
    if (opts.workspaceSet === true) {
      current = set.workspaces.find((w) => w.id === set.activeId)?.layout ?? OTHER;
      hostSetLayout = (next: TilingLayoutNode): void =>
        setSet((s: TilingWorkspaceSet): TilingWorkspaceSet => ({ ...s, workspaces: s.workspaces.map((w) => (w.id === s.activeId ? { ...w, layout: next } : w)) }));
      return (
        <TilingRenderer
          {...common}
          {...control}
          tiles={tiles}
          workspaces={set}
          onWorkspacesChange={(next: TilingWorkspaceSet): void => {
            const before = set.workspaces.find((w) => w.id === set.activeId)?.layout;
            const after = next.workspaces.find((w) => w.id === next.activeId)?.layout;
            if (before !== after) changes += 1;
            setSet(next);
          }}
        />
      );
    }
    current = layout;
    hostSetLayout = setLayout;
    return (
      <TilingRenderer
        {...common}
        {...control}
        layout={layout}
        tiles={tiles.filter((t) => t.id !== "tW0")}
        onLayoutChange={(next: TilingLayoutNode): void => {
          changes += 1;
          setLayout(next);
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
    setLayout: (next: TilingLayoutNode): void => {
      act((): void => hostSetLayout(next));
    },
    focused: (): string | null => focusNow,
    maximized: (): string | null => maximizedNow,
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
        const off: Mounted = mount(layout, focused, { interaction: offCaps });
        for (const leafId of picked) off.toggle(leafId);
        off.altG();
        const offTwin: Mounted = mount(layout, focused, { interaction: offCaps });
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

describe.each([
  ["a single layout", false],
  ["a workspace set", true],
])("P7: the set on the handle, in %s", (_name: string, workspaceSet: boolean): void => {
  it("P7: a set change tells subscribe once, changes version, keeps the tree; the read is stable; canRun agrees", (): void => {
    const seen = { changes: 0, stable: 0, canRunTrue: 0, canRunFalse: 0 };
    const failures: string[] = [];
    for (const { layout, random } of cases(workspaceSet ? 7253 : 7153, 16)) {
      const m: Mounted = mount(layout, pick(random, allLeafIds(layout)), { workspaceSet });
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

  it("P7: a tree change that drops an entry tells subscribe once, not once for the tree and again for the set", (): void => {
    const seen = { byCommand: 0, byHost: 0 };
    const failures: string[] = [];
    for (const { layout, random } of cases(workspaceSet ? 7353 : 7453, 24)) {
      const loose: string[] = slotLeaves(layout).filter((id) => findGroupContainingLeaf(layout, id) == null);
      if (loose.length < 2) continue;
      for (const via of ["command", "host"] as const) {
        const m: Mounted = mount(layout, null, { workspaceSet });
        // Select every slot, then group two loose panes outside the set's command: both leave the set as panes.
        for (const id of slotLeaves(layout)) m.toggle(id);
        const [a, b] = [loose[0], loose[1]];
        const grouped: TilingLayoutNode = groupLeavesOf(layout, [a, b]);
        let told = 0;
        const unsubscribe = m.handle().subscribe((): void => {
          told += 1;
        });
        const version: number = m.handle().version();
        if (via === "command") m.dispatch({ kind: "group-leaves", leafIds: [a, b] });
        else m.setLayout(grouped);
        const entries = m.handle().multiSelection().entries;
        if (entries.some((e) => e.kind === "pane" && (e.id === a || e.id === b))) failures.push(`${via}: an entry outlived its pane`);
        if (told !== 1) failures.push(`${via}: the change told subscribers ${told} times`);
        if (m.handle().version() === version) failures.push(`${via}: version kept`);
        seen[via === "command" ? "byCommand" : "byHost"] += 1;
        unsubscribe();
        cleanup();
      }
      void random;
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(seen.byCommand).toBeGreaterThanOrEqual(10);
    expect(seen.byHost).toBeGreaterThanOrEqual(10);
  });
});

describe("group-multi-selection under a maximize", (): void => {
  it("the focused pane is drawn after the command and after the restore that follows", (): void => {
    let maximizedCases = 0;
    const failures: string[] = [];
    const drawn = (m: Mounted): ReadonlyArray<string> => readLeafNodeIds(layoutWithMaximizedGroupMember(m.layout(), m.maximized()));
    for (const { layout, random } of cases(8153, 40)) {
      const slots: string[] = slotLeaves(layout);
      if (slots.length < 2) continue;
      // Focus and maximize a pane that the command moves into a group as a hidden tab, or another selected pane.
      const picked: string[] = slots.filter((): boolean => random() < 0.7);
      if (picked.length < 2) picked.splice(0, picked.length, slots[0], slots[1]);
      const maximized: string = pick(random, picked);
      // Select while every pane is drawn, then maximize (a maximize leaves the set as it is).
      const m: Mounted = mount(layout, maximized);
      for (const id of picked) m.toggle(id);
      m.dispatch({ kind: "maximize", leafId: maximized });
      if (m.maximized() !== maximized || m.handle().multiSelection().entries.length < 2) {
        failures.push(`the maximize of ${maximized} did not hold, or it changed the set`);
        cleanup();
        continue;
      }
      m.dispatch({ kind: "group-multi-selection", host: pick(random, picked) });
      if (json(m.layout()) === json(layout)) {
        cleanup();
        continue;
      }
      maximizedCases += 1;
      const afterCommand: string | null = m.focused();
      if (afterCommand != null && !drawn(m).includes(afterCommand)) failures.push(`after the command ${afterCommand} is not drawn`);
      m.dispatch({ kind: "restore" });
      const afterRestore: string | null = m.focused();
      if (m.maximized() != null) failures.push("restore left a pane maximized");
      if (afterRestore != null && !drawn(m).includes(afterRestore)) failures.push(`after the restore ${afterRestore} is not drawn`);
      cleanup();
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(maximizedCases).toBeGreaterThanOrEqual(20);
  });
});
