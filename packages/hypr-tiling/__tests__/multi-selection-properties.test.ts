/**
 * The multi-selection's command and its set, as properties over seeded layouts (1-7 slots, nested splits, groups of
 * two and three, master splits) and seeded states (focus, maximize, move mode, a fold, document focus):
 *
 * - P1 (row 1): with two or more loose panes and no group selected, `group-multi-selection` makes the tree
 *   `group-leaves` makes with the host rule (`host` if selected, else the focused pane if selected, else the first
 *   selected) and empties the set. On the no-op side (no entry, one pane, one group, two or more groups, entries no
 *   longer in the layout, grouping off) neither the tree nor the set changes. A floor on each branch of the host rule
 *   and on each no-op case.
 * - P5 (the verdict): under every set, the action is "group" or "add-to-group" exactly when the command changes the
 *   tree, and `canRunTilingCommand` agrees; "add-to-group" appends the panes in selection order to the one group and
 *   changes no other group and not its active tab; "unavailable" changes nothing and keeps the set. With two or more
 *   live entries no other refusal occurs (folds, move mode, maximize, focus off included). A floor on each row.
 * - P6 (the invariant): after any command or drag, each entry is a loose pane or a whole group of the tree, no member
 *   is in the set, the order is kept and no live entry is lost; a pane's own toggle never enters a member. A floor on
 *   each way an entry leaves (a pane joined a group, a group dissolved, a group merged away).
 *
 * Red controls (`scripts/multi-selection-mutants.mjs`): the set cleared on a no-op; a member enters the set; an entry
 * outlives its pane or group.
 */
import { describe, expect, it } from "@jest/globals";
import {
  canRunTilingCommand,
  routeTilingCommand,
  type TilingCommandMeasure,
  type TilingCommandState,
  type TilingCommandStep,
} from "../engine/command-router";
import type { TilingCommandGates } from "../engine/commands";
import {
  isMultiSelectionEntryLive,
  multiSelectionAction,
  multiSelectionEntryOf,
  pruneMultiSelection,
  toggleMultiSelectionEntry,
} from "../engine/multi-selection";
import { collectGroups, findGroupById, findGroupContainingLeaf, groupLeaves } from "../engine/state";
import type {
  MultiSelectionAction,
  TilingCommand,
  TilingGroupNode,
  TilingLayoutNode,
  TilingMultiSelectionEntry,
} from "../engine/types";
import { createLayoutTilingDrag } from "../engine/tiling-drag-tree";
import { seeded } from "./golden/cases";
import { allLeafIds, allTileIds, pick, randomLayout, slotEntries, type Random } from "./multi-selection-fixture";

const GATES_ON: TilingCommandGates = {
  maximizeEnabled: true,
  paneSwitchingEnabled: true,
  focusEnabled: true,
  rearrangeEnabled: true,
  sizingEnabled: true,
  acquireSpaceEnabled: true,
  collapseEnabled: true,
  resizeEnabled: true,
  layoutEnabled: true,
  groupingEnabled: true,
  workspacesEnabled: true,
};

// ─── Layouts and states ───────────────────────────────────────────────────────────────────────────────────────────

/** A random subset of the slots in a random order, sometimes with an entry the layout does not have. */
function randomEntries(random: Random, layout: TilingLayoutNode): TilingMultiSelectionEntry[] {
  const pool: TilingMultiSelectionEntry[] = slotEntries(layout).filter((): boolean => random() < 0.6);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j: number = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  if (random() < 0.1) pool.splice(Math.floor(random() * (pool.length + 1)), 0, { kind: "pane", id: "gone" });
  if (random() < 0.05) pool.push({ kind: "group", id: "G-gone" });
  return pool;
}

const MEASURE: TilingCommandMeasure = {
  paneSize: () => ({ width: 300, height: 200 }),
  viewport: () => ({ width: 1200, height: 800 }),
  paneFocusable: () => true,
};

function stateOf(
  random: Random,
  layout: TilingLayoutNode,
  multiSelection: ReadonlyArray<TilingMultiSelectionEntry>,
  overrides: Partial<TilingCommandState> = {},
): TilingCommandState {
  const leafIds: string[] = allLeafIds(layout);
  const maybe = (chance: number): string | null => (random() < chance ? pick(random, leafIds) : null);
  const focusedLeafId: string | null = maybe(0.85);
  return {
    gates: GATES_ON,
    folded: random() < 0.2,
    layout,
    focusedLeafId,
    maximizedLeafId: maybe(0.2),
    focusHistory: { entries: [] },
    moveMode: random() < 0.15 ? { sourceLeafId: pick(random, leafIds), targetLeafId: null, placement: null } : null,
    domFocusLeafId: random() < 0.5 ? focusedLeafId : null,
    stage: { width: 1200, height: 800 },
    config: { gapPx: 8, handleSizePx: 0, minPaneSizePx: 60 },
    expectedTileIds: [],
    collapsedExtentPx: 28,
    measure: MEASURE,
    workspaces: null,
    multiSelection,
    ...overrides,
  };
}

const GROUP_MULTI: TilingCommand = { kind: "group-multi-selection" };

/** The set as the renderer keeps it after a step: emptied by the step, else pruned to the new tree. */
function setAfter(
  entries: ReadonlyArray<TilingMultiSelectionEntry>,
  step: TilingCommandStep | null,
  layout: TilingLayoutNode,
): ReadonlyArray<TilingMultiSelectionEntry> {
  if (step?.clearMultiSelection === true) return [];
  return pruneMultiSelection(entries, step?.layout ?? layout);
}

const live = (layout: TilingLayoutNode, entries: ReadonlyArray<TilingMultiSelectionEntry>): TilingMultiSelectionEntry[] =>
  entries.filter((entry: TilingMultiSelectionEntry): boolean => isMultiSelectionEntryLive(layout, entry));

// ─── P1 ───────────────────────────────────────────────────────────────────────────────────────────────────────────

describe("P1: group-multi-selection on loose panes is group-leaves with the host rule; the no-op side changes nothing", (): void => {
  it("P1: row 1 equals group-leaves and empties the set; every no-op keeps tree and set", (): void => {
    const random: Random = seeded(1538);
    const branches = { hostInSet: 0, hostNotInSet: 0, focusedInSet: 0, first: 0 };
    const noops = { empty: 0, onePane: 0, oneGroup: 0, severalGroups: 0, stale: 0, gateOff: 0 };
    const failures: string[] = [];
    for (let run = 0; run < 1500; run += 1) {
      const layout: TilingLayoutNode = randomLayout(random);
      const entries: TilingMultiSelectionEntry[] = randomEntries(random, layout);
      const liveEntries: TilingMultiSelectionEntry[] = live(layout, entries);
      const panes: string[] = liveEntries.filter((e) => e.kind === "pane").map((e) => e.id);
      const groups: string[] = liveEntries.filter((e) => e.kind === "group").map((e) => e.id);
      const leafIds: string[] = allLeafIds(layout);
      const host: string | undefined = random() < 0.6 ? pick(random, [...leafIds, "nope"]) : undefined;
      const gateOff: boolean = random() < 0.08;
      const state: TilingCommandState = stateOf(random, layout, entries, gateOff ? { gates: { ...GATES_ON, groupingEnabled: false } } : {});
      const command: TilingCommand = { kind: "group-multi-selection", ...(host != null ? { host } : {}) };
      const step: TilingCommandStep | null = routeTilingCommand(state, command);
      if (!gateOff && groups.length === 0 && panes.length >= 2) {
        let expectedHost: string;
        if (host != null && panes.includes(host)) {
          expectedHost = host;
          branches.hostInSet += 1;
        } else if (state.focusedLeafId != null && panes.includes(state.focusedLeafId)) {
          expectedHost = state.focusedLeafId;
          branches[host != null ? "hostNotInSet" : "focusedInSet"] += 1;
        } else {
          expectedHost = panes[0];
          branches[host != null ? "hostNotInSet" : "first"] += 1;
        }
        const expected: TilingLayoutNode = groupLeaves(layout, panes, { hostLeafId: expectedHost });
        if (step?.layout == null || JSON.stringify(step.layout) !== JSON.stringify(expected)) {
          failures.push(`run ${run}: the tree is not group-leaves of ${panes.join(",")} hosted by ${expectedHost}`);
        }
        if (setAfter(entries, step, layout).length !== 0 || step?.clearMultiSelection !== true) {
          failures.push(`run ${run}: the set is not emptied after the group`);
        }
        continue;
      }
      const isNoop: boolean = gateOff || liveEntries.length < 2 || groups.length >= 2;
      if (!isNoop) continue;
      if (gateOff) noops.gateOff += 1;
      else if (entries.length !== liveEntries.length && liveEntries.length < 2) noops.stale += 1;
      else if (liveEntries.length === 0) noops.empty += 1;
      else if (liveEntries.length === 1) noops[groups.length === 1 ? "oneGroup" : "onePane"] += 1;
      else noops.severalGroups += 1;
      // The no-op side: nothing changes, the set least of all.
      if (step !== null) {
        failures.push(`run ${run}: a no-op made a step ${JSON.stringify(step)}`);
      }
      if (canRunTilingCommand(state, command)) {
        failures.push(`run ${run}: canRun says a no-op runs`);
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    // Floors: every branch of the host rule, every no-op case.
    expect(branches.hostInSet).toBeGreaterThanOrEqual(40);
    expect(branches.hostNotInSet).toBeGreaterThanOrEqual(40);
    expect(branches.focusedInSet).toBeGreaterThanOrEqual(20);
    expect(branches.first).toBeGreaterThanOrEqual(10);
    expect(noops.empty).toBeGreaterThanOrEqual(20);
    expect(noops.onePane).toBeGreaterThanOrEqual(20);
    expect(noops.oneGroup).toBeGreaterThanOrEqual(20);
    expect(noops.severalGroups).toBeGreaterThanOrEqual(20);
    expect(noops.stale).toBeGreaterThanOrEqual(10);
    expect(noops.gateOff).toBeGreaterThanOrEqual(20);
  });
});

// ─── P5 ───────────────────────────────────────────────────────────────────────────────────────────────────────────

describe("P5: the action is the command's verdict", (): void => {
  it("P5: in each of P1's six no-op kinds the action is never group or add-to-group", (): void => {
    const random: Random = seeded(5253);
    const kinds = { empty: 0, onePane: 0, oneGroup: 0, severalGroups: 0, stale: 0, gateOff: 0 };
    const failures: string[] = [];
    for (let run = 0; run < 1500; run += 1) {
      const layout: TilingLayoutNode = randomLayout(random);
      const entries: TilingMultiSelectionEntry[] = randomEntries(random, layout);
      const liveEntries: TilingMultiSelectionEntry[] = live(layout, entries);
      const groups: number = liveEntries.filter((e) => e.kind === "group").length;
      const gateOff: boolean = random() < 0.08;
      let kind: keyof typeof kinds | null = null;
      if (gateOff) kind = "gateOff";
      else if (entries.length !== liveEntries.length && liveEntries.length < 2) kind = "stale";
      else if (liveEntries.length === 0) kind = "empty";
      else if (liveEntries.length === 1) kind = groups === 1 ? "oneGroup" : "onePane";
      else if (groups >= 2) kind = "severalGroups";
      if (kind == null) continue;
      kinds[kind] += 1;
      // With grouping off the set is empty (the renderer reads none), and the action is read from it.
      const action: MultiSelectionAction | null = multiSelectionAction(layout, gateOff ? [] : entries);
      if (action?.kind === "group" || action?.kind === "add-to-group") {
        failures.push(`run ${run} (${kind}): the action reads ${action.kind} where the command changes nothing`);
      }
      const state: TilingCommandState = stateOf(random, layout, entries, gateOff ? { gates: { ...GATES_ON, groupingEnabled: false } } : {});
      if (routeTilingCommand(state, GROUP_MULTI) !== null) failures.push(`run ${run} (${kind}): the command made a step`);
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(kinds.empty).toBeGreaterThanOrEqual(20);
    expect(kinds.onePane).toBeGreaterThanOrEqual(20);
    expect(kinds.oneGroup).toBeGreaterThanOrEqual(20);
    expect(kinds.severalGroups).toBeGreaterThanOrEqual(20);
    expect(kinds.stale).toBeGreaterThanOrEqual(10);
    expect(kinds.gateOff).toBeGreaterThanOrEqual(20);
  });

  it("P5: group / add-to-group exactly when the tree changes; add-to-group appends and keeps the rest; unavailable changes nothing", (): void => {
    const random: Random = seeded(5153);
    const rows = { group: 0, addToGroup: 0, unavailable: 0, none: 0 };
    const failures: string[] = [];
    for (let run = 0; run < 1500; run += 1) {
      const layout: TilingLayoutNode = randomLayout(random);
      const entries: TilingMultiSelectionEntry[] = randomEntries(random, layout);
      const state: TilingCommandState = stateOf(random, layout, entries, random() < 0.2 ? { gates: { ...GATES_ON, focusEnabled: false } } : {});
      const action: MultiSelectionAction | null = multiSelectionAction(layout, entries);
      const step: TilingCommandStep | null = routeTilingCommand(state, GROUP_MULTI);
      const changes: boolean = step?.layout !== undefined;
      const says: boolean = action?.kind === "group" || action?.kind === "add-to-group";
      if (says !== changes) {
        failures.push(`run ${run}: action ${JSON.stringify(action)} but the tree ${changes ? "changed" : "did not change"}`);
      }
      if (canRunTilingCommand(state, GROUP_MULTI) !== says) {
        failures.push(`run ${run}: canRun disagrees with the action ${JSON.stringify(action)}`);
      }
      if (action == null) {
        rows.none += 1;
        continue;
      }
      if (action.kind === "group") {
        rows.group += 1;
        continue;
      }
      if (action.kind === "unavailable") {
        rows.unavailable += 1;
        if (step !== null || setAfter(entries, step, layout).length !== live(layout, entries).length) {
          failures.push(`run ${run}: unavailable changed something`);
        }
        continue;
      }
      rows.addToGroup += 1;
      const liveEntries: TilingMultiSelectionEntry[] = live(layout, entries);
      const groupId: string = liveEntries.find((e) => e.kind === "group")!.id;
      const panes: string[] = liveEntries.filter((e) => e.kind === "pane").map((e) => e.id);
      const before: TilingGroupNode = findGroupById(layout, groupId)!;
      const after: TilingGroupNode | null = step?.layout != null ? findGroupById(step.layout, groupId) : null;
      if (after == null) {
        failures.push(`run ${run}: the target group is gone`);
        continue;
      }
      const expectedMembers: string[] = [...before.members.map((m) => m.id), ...panes];
      if (JSON.stringify(after.members.map((m) => m.id)) !== JSON.stringify(expectedMembers)) {
        failures.push(`run ${run}: members ${after.members.map((m) => m.id).join(",")}, expected ${expectedMembers.join(",")}`);
      }
      if (after.activeMemberId !== before.activeMemberId) {
        failures.push(`run ${run}: the active tab moved from ${before.activeMemberId} to ${after.activeMemberId}`);
      }
      for (const other of collectGroups(layout)) {
        if (other.id === groupId) continue;
        const kept: TilingGroupNode | null = findGroupById(step!.layout!, other.id);
        if (kept == null || JSON.stringify(kept) !== JSON.stringify(other)) {
          failures.push(`run ${run}: another group ${other.id} changed`);
        }
      }
      // Focus on a pane that became a hidden tab goes to the active tab (with nothing maximized: a maximized member is
      // drawn, and the active one is not).
      if (state.gates.focusEnabled && state.maximizedLeafId == null && state.focusedLeafId != null && panes.includes(state.focusedLeafId)) {
        if (step?.focus?.leafId !== before.activeMemberId) {
          failures.push(`run ${run}: focus stayed on the hidden tab ${state.focusedLeafId}`);
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(rows.group).toBeGreaterThanOrEqual(100);
    expect(rows.addToGroup).toBeGreaterThanOrEqual(100);
    expect(rows.unavailable).toBeGreaterThanOrEqual(50);
    expect(rows.none).toBeGreaterThanOrEqual(100);
  });
});

// ─── P6 ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A command that changes the tree's groups, or moves panes, with arguments from the layout. */
function randomCommand(random: Random, layout: TilingLayoutNode): TilingCommand {
  const leafIds: string[] = allLeafIds(layout);
  const groupIds: string[] = collectGroups(layout).map((g) => g.id);
  const leaf = (): string => pick(random, leafIds);
  const group = (): string => (groupIds.length > 0 ? pick(random, groupIds) : "nope");
  const commands: TilingCommand[] = [
    { kind: "group-leaves", leafIds: [leaf(), leaf(), ...(random() < 0.5 ? [leaf()] : [])] },
    { kind: "toggle-group", leafId: leaf() },
    { kind: "ungroup", groupId: group() },
    { kind: "add-to-group", groupId: group(), sourceLeafId: leaf() },
    { kind: "remove-from-group", groupId: group(), memberId: leaf() },
    { kind: "group-multi-selection", host: leaf() },
    { kind: "swap-panes", sourceLeafId: leaf(), targetLeafId: leaf() },
    { kind: "insert-adjacent", sourceLeafId: leaf(), targetLeafId: leaf(), placement: pick(random, ["left", "right", "top", "bottom"] as const) },
    { kind: "group-tab-cycle", groupId: group(), direction: "next" },
  ];
  return pick(random, commands);
}

/** A drag's release on a random place: the tree it commits, or the same layout where nothing is held. */
function randomDrop(random: Random, layout: TilingLayoutNode): TilingLayoutNode {
  const leafIds: string[] = allLeafIds(layout);
  const source: string = pick(random, leafIds);
  const subject: "pane" | "group" = findGroupContainingLeaf(layout, source) != null && random() < 0.4 ? "group" : "pane";
  const drag = createLayoutTilingDrag({
    layout,
    sourceLeafId: source,
    subject,
    container: { width: 1200, height: 800 },
    config: { gapPx: 8, handleSizePx: 0, minPaneSizePx: 60 },
  });
  if (drag == null) return layout;
  const tiles: string[] = allTileIds(layout);
  const at: string = pick(random, tiles);
  const held =
    random() < 0.3
      ? ({ kind: "swap", at } as const)
      : random() < 0.6
        ? ({ kind: "join", at } as const)
        : ({ kind: "beside", at, side: pick(random, ["left", "right", "top", "bottom"] as const) } as const);
  const after = drag.after(held);
  return after.refusal == null && after.tree.layout != null ? after.tree.layout : layout;
}

describe("P6: the set holds only loose panes and whole groups", (): void => {
  it("P6: after any command or drag every entry is live, none is a member, the order is kept and no live entry is lost", (): void => {
    const random: Random = seeded(6153);
    const leaves = { paneJoined: 0, groupDissolved: 0, groupMerged: 0 };
    const toggledMember: { count: number } = { count: 0 };
    const failures: string[] = [];
    for (let run = 0; run < 400; run += 1) {
      let layout: TilingLayoutNode = randomLayout(random);
      let entries: ReadonlyArray<TilingMultiSelectionEntry> = [];
      for (let stepIndex = 0; stepIndex < 12; stepIndex += 1) {
        const roll: number = random();
        if (roll < 0.4) {
          // A pane's own toggle (a header, a host control): any leaf, a member included.
          const leafId: string = pick(random, allLeafIds(layout));
          if (findGroupContainingLeaf(layout, leafId) != null) toggledMember.count += 1;
          const entry: TilingMultiSelectionEntry | null = multiSelectionEntryOf(layout, leafId);
          if (entry != null) entries = toggleMultiSelectionEntry(pruneMultiSelection(entries, layout), entry);
        } else {
          let next: TilingLayoutNode = layout;
          let step: TilingCommandStep | null = null;
          if (roll < 0.75) {
            step = routeTilingCommand(stateOf(random, layout, entries, { folded: false, moveMode: null }), randomCommand(random, layout));
            next = step?.layout ?? layout;
          } else {
            next = randomDrop(random, layout);
          }
          const before: ReadonlyArray<TilingMultiSelectionEntry> = entries;
          entries = setAfter(entries, step, next);
          if (step?.clearMultiSelection !== true) {
            // Order kept and no live entry lost: the kept ones are exactly the live ones, in order.
            const expected = before.filter((entry) => isMultiSelectionEntryLive(next, entry));
            if (JSON.stringify(entries) !== JSON.stringify(expected)) {
              failures.push(`run ${run}: kept ${JSON.stringify(entries)}, live ${JSON.stringify(expected)}`);
            }
            for (const entry of before) {
              if (isMultiSelectionEntryLive(next, entry)) continue;
              if (entry.kind === "pane") leaves.paneJoined += findGroupContainingLeaf(next, entry.id) != null ? 1 : 0;
              else if (collectGroups(next).some((g) => g.members.some((m) => findGroupById(layout, entry.id)?.members.some((o) => o.id === m.id))))
                leaves.groupMerged += 1;
              else leaves.groupDissolved += 1;
            }
          }
          layout = next;
        }
        for (const entry of entries) {
          if (!isMultiSelectionEntryLive(layout, entry)) {
            failures.push(`run ${run} step ${stepIndex}: ${entry.kind} ${entry.id} is not a loose pane or a whole group`);
          }
          if (entry.kind === "pane" && findGroupContainingLeaf(layout, entry.id) != null) {
            failures.push(`run ${run} step ${stepIndex}: the member ${entry.id} is in the set`);
          }
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(toggledMember.count).toBeGreaterThanOrEqual(200);
    expect(leaves.paneJoined).toBeGreaterThanOrEqual(30);
    expect(leaves.groupDissolved).toBeGreaterThanOrEqual(30);
    expect(leaves.groupMerged).toBeGreaterThanOrEqual(10);
  });
});

// ─── Focus under a maximize ───────────────────────────────────────────────────────────────────────────────────────

describe("add-to-group moves focus only to a pane drawn after the step", (): void => {
  it("under a maximize, focus stays on the maximized pane; without one it moves to the group's active tab", (): void => {
    const random: Random = seeded(15381);
    const cases = { maximized: 0, plain: 0 };
    const failures: string[] = [];
    for (let run = 0; run < 1500; run += 1) {
      const layout: TilingLayoutNode = randomLayout(random);
      const groups: ReadonlyArray<TilingGroupNode> = collectGroups(layout);
      const loose: string[] = allLeafIds(layout).filter((id: string): boolean => findGroupContainingLeaf(layout, id) == null);
      if (groups.length === 0 || loose.length === 0) continue;
      const group: TilingGroupNode = pick(random, [...groups]);
      const pane: string = pick(random, loose);
      const maximized: boolean = random() < 0.5;
      const entries: TilingMultiSelectionEntry[] = [
        { kind: "group", id: group.id },
        { kind: "pane", id: pane },
      ];
      const state: TilingCommandState = stateOf(random, layout, entries, {
        focusedLeafId: pane,
        maximizedLeafId: maximized ? pane : null,
        moveMode: null,
        folded: false,
      });
      const step: TilingCommandStep | null = routeTilingCommand(state, GROUP_MULTI);
      if (step?.layout == null) {
        failures.push(`run ${run}: no layout step`);
        continue;
      }
      if (maximized) {
        cases.maximized += 1;
        if (step.focus !== undefined) failures.push(`run ${run}: focus moved to ${step.focus.leafId} under a maximize of ${pane}`);
      } else {
        cases.plain += 1;
        if (step.focus?.leafId !== group.activeMemberId) {
          failures.push(`run ${run}: focus ${String(step.focus?.leafId)}, expected the active tab ${group.activeMemberId}`);
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(cases.maximized).toBeGreaterThanOrEqual(200);
    expect(cases.plain).toBeGreaterThanOrEqual(200);
  });
});
