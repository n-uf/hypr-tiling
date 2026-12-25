/**
 * The command router is a pure function, and "can this command run now" is "the router would change something".
 *
 * Over seeded layouts (1-7 panes, nested splits, groups, master splits, collapsed and pinned panes) and seeded states
 * (focus, maximize, move mode with and without an aim, focus history, document focus, a fold, random gates, a
 * workspace set with and without a seed), every command kind with generated arguments (ids that exist and ids that
 * do not, every direction, the values already set and new ones):
 *
 * - P1: `canRunTilingCommand` is `routeTilingCommand(...) !== null`, and every field of a step differs from the state
 *   by this file's own oracle (canonical JSON), never by the router's equality helper;
 * - P2: the router reads only its arguments: a deep-frozen state, asked twice, gives equal answers;
 * - a focus history that differs, with nothing a host can see changing, is no step;
 * - an id that is not in the layout is refused for every kind that targets a pane;
 * - a jump number that is no pane or group member (zero, negative, past the end, a fraction, NaN) is refused as a
 *   missing target and never throws;
 * - a folded layout refuses every move kind; a gate that is off refuses its kinds;
 * - `layoutsEqual`, the router's change test, sees every field of every node.
 */
import { describe, expect, it } from "@jest/globals";
import {
  canRunTilingCommand,
  routeTilingCommand,
  routeTilingCommandVerdict,
  type TilingCommandMeasure,
  type TilingCommandState,
  type TilingCommandStep,
} from "../engine/command-router";
import { commandRequiredCapability, type TilingCommandGates } from "../engine/commands";
import type { FocusHistory } from "../engine/focus-history";
import type {
  TilingCommand,
  TilingFocusDirection,
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMoveModeState,
  TilingMovePlacement,
  TilingMultiSelectionEntry,
  TilingSplitNode,
} from "../engine/types";
import { layoutsEqual, type TilingWorkspaceSet } from "../engine/workspace-set";
import { seeded } from "./golden/cases";

type Random = () => number;
type Kind = TilingCommand["kind"];

const RUNS = 400;
const DIRECTIONS: ReadonlyArray<TilingFocusDirection> = ["left", "right", "up", "down"];
const PLACEMENTS: ReadonlyArray<TilingMovePlacement> = ["left", "right", "top", "bottom"];
const GATE_KEYS: ReadonlyArray<keyof TilingCommandGates> = [
  "maximizeEnabled",
  "paneSwitchingEnabled",
  "focusEnabled",
  "rearrangeEnabled",
  "sizingEnabled",
  "acquireSpaceEnabled",
  "collapseEnabled",
  "resizeEnabled",
  "layoutEnabled",
  "groupingEnabled",
  "workspacesEnabled",
];
const ALL_GATES_ON: TilingCommandGates = Object.fromEntries(
  GATE_KEYS.map((key) => [key, true]),
) as unknown as TilingCommandGates;

const pick = <T>(random: Random, items: ReadonlyArray<T>): T => items[Math.floor(random() * items.length)];

// ─── Layouts ──────────────────────────────────────────────────────────────────────────────────────────────────────

interface Ids {
  leaf: number;
  split: number;
  group: number;
}

function randomLeaf(random: Random, ids: Ids): TilingLeafNode {
  const n: number = ids.leaf++;
  const leaf: TilingLeafNode = { kind: "leaf", id: `L${n}`, tileId: `t${n}` };
  const roll: number = random();
  if (roll < 0.1) {
    return { ...leaf, sizing: { width: "static", widthPx: 220 } };
  }
  if (roll < 0.2) {
    return { ...leaf, collapsed: true, collapsedDimension: "height", collapsedRestore: {}, sizing: { height: "static", heightPx: 28 } };
  }
  return leaf;
}

function randomTree(random: Random, panes: number, ids: Ids): TilingLayoutNode {
  if (panes === 1) {
    if (random() < 0.15) {
      const members: TilingLeafNode[] = [randomLeaf(random, ids), randomLeaf(random, ids)];
      if (random() < 0.4) {
        members.push(randomLeaf(random, ids));
      }
      const group: TilingGroupNode = {
        kind: "group",
        id: `G${ids.group++}`,
        members: members.map((member: TilingLeafNode): TilingLeafNode => ({ kind: "leaf", id: member.id, tileId: member.tileId })),
        activeMemberId: members[0].id,
      };
      return group;
    }
    return randomLeaf(random, ids);
  }
  const firstPanes: number = 1 + Math.floor(random() * (panes - 1));
  const split: TilingSplitNode = {
    kind: "split",
    id: `S${ids.split++}`,
    axis: random() < 0.5 ? "horizontal" : "vertical",
    ratio: pick(random, [0.3, 0.5, 0.6]),
    first: randomTree(random, firstPanes, ids),
    second: randomTree(random, panes - firstPanes, ids),
  };
  return random() < 0.15 ? { ...split, layoutMode: "master", masterCount: 1, masterOrientation: "left" } : split;
}

function leavesOf(node: TilingLayoutNode): TilingLeafNode[] {
  if (node.kind === "leaf") {
    return [node];
  }
  if (node.kind === "group") {
    return [...node.members];
  }
  return [...leavesOf(node.first), ...leavesOf(node.second)];
}

function splitsOf(node: TilingLayoutNode): TilingSplitNode[] {
  return node.kind === "split" ? [node, ...splitsOf(node.first), ...splitsOf(node.second)] : [];
}

/** Every slot of a layout as a multi-selection entry: a loose pane, or a whole group. */
function slotEntriesOf(node: TilingLayoutNode): TilingMultiSelectionEntry[] {
  if (node.kind === "leaf") {
    return [{ kind: "pane", id: node.id }];
  }
  if (node.kind === "group") {
    return [{ kind: "group", id: node.id }];
  }
  return [...slotEntriesOf(node.first), ...slotEntriesOf(node.second)];
}

function groupsOf(node: TilingLayoutNode): TilingGroupNode[] {
  if (node.kind === "group") {
    return [node];
  }
  return node.kind === "split" ? [...groupsOf(node.first), ...groupsOf(node.second)] : [];
}

// ─── States ───────────────────────────────────────────────────────────────────────────────────────────────────────

interface Case {
  readonly state: TilingCommandState;
  readonly leafIds: ReadonlyArray<string>;
  readonly splitIds: ReadonlyArray<string>;
  readonly groupIds: ReadonlyArray<string>;
  readonly tileIds: ReadonlyArray<string>;
}

function randomCase(random: Random): Case {
  const ids: Ids = { leaf: 0, split: 0, group: 0 };
  const layout: TilingLayoutNode = randomTree(random, 1 + Math.floor(random() * 7), ids);
  const leafIds: string[] = leavesOf(layout).map((leaf: TilingLeafNode): string => leaf.id);
  const tileIds: string[] = leavesOf(layout).map((leaf: TilingLeafNode): string => leaf.tileId);
  const maybeLeaf = (chance: number): string | null => (random() < chance ? pick(random, leafIds) : null);
  const gates: TilingCommandGates =
    random() < 0.6
      ? ALL_GATES_ON
      : (Object.fromEntries(GATE_KEYS.map((key) => [key, random() < 0.75])) as unknown as TilingCommandGates);
  const focusedLeafId: string | null = maybeLeaf(0.85);
  const historyEntries: string[] = leafIds.filter((): boolean => random() < 0.4);
  if (focusedLeafId != null && random() < 0.5) {
    historyEntries.push(focusedLeafId);
  }
  const focusHistory: FocusHistory = { entries: [...new Set(historyEntries)] };
  let moveMode: TilingMoveModeState | null = null;
  const moveRoll: number = random();
  if (moveRoll < 0.2) {
    moveMode = { sourceLeafId: pick(random, leafIds), targetLeafId: null, placement: null };
  } else if (moveRoll < 0.35) {
    moveMode = { sourceLeafId: pick(random, leafIds), targetLeafId: pick(random, leafIds), placement: pick(random, PLACEMENTS) };
  }
  const hidden: ReadonlySet<string> = new Set(leafIds.filter((): boolean => random() < 0.15));
  const measuredSize = random() < 0.85 ? { width: 300, height: 200 } : null;
  const stage = pick(random, [
    { width: 1000, height: 800 },
    { width: 1400, height: 900 },
    { width: 500, height: 400 },
  ]);
  const viewport = random() < 0.5 ? stage : null;
  const measure: TilingCommandMeasure = {
    paneSize: () => measuredSize,
    viewport: () => viewport,
    paneFocusable: (leafId: string): boolean => leafIds.includes(leafId) && !hidden.has(leafId),
  };
  const other: TilingLayoutNode = { kind: "leaf", id: "W2", tileId: "tw2" };
  const set: TilingWorkspaceSet = {
    activeId: "w1",
    workspaces: [
      { id: "w1", name: "One", layout },
      { id: "w2", name: "Two", layout: other },
      ...(random() < 0.5 ? [{ id: "w3", name: "Three", layout: null }] : []),
    ],
  };
  const defaultsRoll: number = random();
  const defaults: TilingWorkspaceSet | undefined =
    defaultsRoll < 0.3 ? undefined : defaultsRoll < 0.6 ? set : { ...set, workspaces: set.workspaces.map((w) => ({ ...w, layout: w.id === "w1" ? leavesOf(layout)[0] : w.layout })) };
  // The two gates a prop turns on, and the default layout (its first pane alone, or the layout itself): drawn from the
  // pane count, not the random stream (the other draws stay as they were).
  const state: TilingCommandState = {
    gates: { ...gates, hasFitToContent: leafIds.length % 2 === 0, hasDefaultLayout: leafIds.length % 3 !== 0 },
    folded: random() < 0.2,
    layout,
    defaultLayout: leafIds.length % 4 === 0 ? layout : leavesOf(layout)[0],
    focusedLeafId,
    maximizedLeafId: maybeLeaf(0.25),
    focusHistory,
    moveMode,
    domFocusLeafId: random() < 0.5 ? focusedLeafId : maybeLeaf(0.3),
    stage,
    config: { gapPx: pick(random, [0, 8]), handleSizePx: 0, minPaneSizePx: 100 },
    expectedTileIds: tileIds,
    collapsedExtentPx: 28,
    measure,
    workspaces: random() < 0.3 ? null : { set, defaults, followMovedLeaf: random() < 0.5 },
    // Drawn from the layout, not the random stream (the other draws stay as they were): every slot, the first
    // dropped when the pane count is even, so sets of every size and mix occur.
    multiSelection: slotEntriesOf(layout).slice(leafIds.length % 2 === 0 ? 1 : 0),
  };
  return {
    state,
    leafIds,
    splitIds: splitsOf(layout).map((split: TilingSplitNode): string => split.id),
    groupIds: groupsOf(layout).map((group: TilingGroupNode): string => group.id),
    tileIds,
  };
}

// ─── Commands ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Every kind, with arguments drawn from the case: existing ids mostly, an unknown id sometimes. */
function randomCommands(random: Random, c: Case): ReadonlyArray<TilingCommand> {
  const leaf = (): string => (random() < 0.9 ? pick(random, c.leafIds) : "nope");
  const maybeLeaf = (): string | undefined => (random() < 0.5 ? leaf() : undefined);
  const split = (): string => (c.splitIds.length > 0 && random() < 0.9 ? pick(random, c.splitIds) : "nope");
  const maybeSplit = (): string | undefined => (random() < 0.5 ? split() : undefined);
  const group = (): string => (c.groupIds.length > 0 && random() < 0.9 ? pick(random, c.groupIds) : "nope");
  const maybeGroup = (): string | undefined => (random() < 0.5 ? group() : undefined);
  const direction = (): TilingFocusDirection => pick(random, DIRECTIONS);
  const placement = (): TilingMovePlacement => pick(random, PLACEMENTS);
  const ratio = (): number => pick(random, [0.3, 0.5, 0.6, 0.7]);
  const commands: Record<Kind, TilingCommand> = {
    "focus-pane": { kind: "focus-pane", leafId: leaf() },
    "focus-direction": { kind: "focus-direction", direction: direction() },
    "focus-cycle": { kind: "focus-cycle", direction: random() < 0.5 ? "next" : "previous" },
    "focus-jump": { kind: "focus-jump", paneNumber: 1 + Math.floor(random() * 9) },
    "focus-current-or-last": { kind: "focus-current-or-last" },
    "toggle-maximize": { kind: "toggle-maximize", leafId: maybeLeaf() },
    maximize: { kind: "maximize", leafId: maybeLeaf() },
    restore: { kind: "restore" },
    "enter-move-mode": { kind: "enter-move-mode", leafId: maybeLeaf() },
    "move-aim": { kind: "move-aim", direction: direction() },
    "commit-move-mode": { kind: "commit-move-mode" },
    "cancel-move-mode": { kind: "cancel-move-mode" },
    "swap-panes": { kind: "swap-panes", sourceLeafId: leaf(), targetLeafId: leaf() },
    "insert-adjacent": { kind: "insert-adjacent", sourceLeafId: leaf(), targetLeafId: leaf(), placement: placement() },
    "acquire-space": { kind: "acquire-space", leafId: maybeLeaf(), direction: direction() },
    "set-sizing": {
      kind: "set-sizing",
      leafId: maybeLeaf(),
      mode: pick(random, ["flexible", "static-width", "static-height", "static-both"] as const),
    },
    "toggle-collapse": { kind: "toggle-collapse", leafId: maybeLeaf() },
    "set-collapsed": { kind: "set-collapsed", leafId: maybeLeaf(), collapsed: random() < 0.5 },
    "set-split-ratio": { kind: "set-split-ratio", splitId: split(), ratio: ratio() },
    "toggle-split-axis": { kind: "toggle-split-axis", splitId: split() },
    "set-layout-mode": { kind: "set-layout-mode", splitId: maybeSplit(), mode: random() < 0.5 ? "master" : "dwindle" },
    "cycle-layout-mode": { kind: "cycle-layout-mode", splitId: maybeSplit() },
    "set-master-count": { kind: "set-master-count", splitId: maybeSplit(), count: 1 + Math.floor(random() * 2) },
    "adjust-master-count": { kind: "adjust-master-count", splitId: maybeSplit(), delta: random() < 0.5 ? 1 : -1 },
    "set-master-orientation": {
      kind: "set-master-orientation",
      splitId: maybeSplit(),
      orientation: pick(random, ["left", "right", "top", "bottom"] as const),
    },
    "cycle-master-orientation": { kind: "cycle-master-orientation", splitId: maybeSplit() },
    "adjust-master-ratio": { kind: "adjust-master-ratio", splitId: maybeSplit(), delta: random() < 0.5 ? 0.05 : -0.05 },
    "group-leaves": { kind: "group-leaves", leafIds: [leaf(), leaf()] },
    "group-multi-selection": { kind: "group-multi-selection", host: maybeLeaf() },
    "clear-multi-selection": { kind: "clear-multi-selection" },
    "toggle-group": { kind: "toggle-group", leafId: maybeLeaf() },
    ungroup: { kind: "ungroup", groupId: maybeGroup() },
    "add-to-group": { kind: "add-to-group", groupId: group(), sourceLeafId: leaf() },
    "remove-from-group": { kind: "remove-from-group", groupId: group(), memberId: leaf() },
    "group-tab-cycle": { kind: "group-tab-cycle", groupId: maybeGroup(), direction: random() < 0.5 ? "next" : "previous" },
    "group-tab-jump": { kind: "group-tab-jump", groupId: maybeGroup(), memberNumber: 1 + Math.floor(random() * 3) },
    "switch-workspace":
      random() < 0.5
        ? { kind: "switch-workspace", workspaceId: pick(random, ["w1", "w2", "w9"]) }
        : { kind: "switch-workspace", index: 1 + Math.floor(random() * 4) },
    "cycle-workspace": { kind: "cycle-workspace", direction: random() < 0.5 ? "next" : "previous" },
    "move-leaf-to-workspace": { kind: "move-leaf-to-workspace", leafId: maybeLeaf(), workspaceId: pick(random, ["w1", "w2", "w9"]) },
    "reveal-tile": { kind: "reveal-tile", tileId: random() < 0.5 ? pick(random, c.tileIds) : pick(random, ["tw2", "t99"]) },
    "reset-workspace": { kind: "reset-workspace" },
    "reset-workspaces": { kind: "reset-workspaces" },
    "fit-to-content": { kind: "fit-to-content" },
    "reset-layout": { kind: "reset-layout" },
  };
  return Object.values(commands);
}

// ─── The oracle: this file's own idea of "differs" ────────────────────────────────────────────────────────────────

/** JSON with sorted keys and `undefined` dropped: two values a host would see as the same give the same text. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key: string, inner: unknown): unknown => {
    if (inner != null && typeof inner === "object" && !Array.isArray(inner)) {
      return Object.fromEntries(
        Object.entries(inner as Record<string, unknown>)
          .filter(([, v]) => v !== undefined)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
    }
    return inner;
  });
}

/** The fields of a step that do NOT differ from the state (each one is a no-op hidden in a step). */
function unchangedFields(state: TilingCommandState, step: TilingCommandStep): string[] {
  const same: string[] = [];
  if (step.layout !== undefined && canonical(step.layout) === canonical(state.layout)) {
    same.push("layout");
  }
  if (step.moveMode !== undefined && canonical(step.moveMode) === canonical(state.moveMode)) {
    same.push("moveMode");
  }
  if (step.focus !== undefined && step.focus.leafId === state.focusedLeafId) {
    same.push("focus");
  }
  if (step.maximizedLeafId !== undefined && step.maximizedLeafId === state.maximizedLeafId) {
    same.push("maximize");
  }
  if (step.domFocusLeafId !== undefined && step.domFocusLeafId === state.domFocusLeafId) {
    same.push("domFocus");
  }
  if (step.workspaces !== undefined) {
    const ws = step.workspaces;
    const setSame: boolean = canonical(ws.next) === canonical(ws.current);
    const revealFocuses: boolean =
      ws.revealed != null && !(ws.revealed.leafId === state.focusedLeafId && ws.current.activeId === ws.revealed.workspaceId);
    if (setSame && !revealFocuses) {
      same.push("workspaces");
    }
  }
  if (step.settle !== undefined && step.layout === undefined) {
    same.push("settle without layout");
  }
  return same;
}

function deepFreeze<T>(value: T): T {
  if (value != null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value as Record<string, unknown>)) {
      deepFreeze(inner);
    }
  }
  return value;
}

// ─── Properties ───────────────────────────────────────────────────────────────────────────────────────────────────

describe("the command router and the can-run predicate", (): void => {
  it("P1: the predicate is the router returning a step, and every field of a step is a change", (): void => {
    const random: Random = seeded(672);
    const ran = new Set<Kind>();
    const refused = new Set<Kind>();
    const failures: string[] = [];
    for (let run = 0; run < RUNS; run += 1) {
      const c: Case = randomCase(random);
      for (const command of randomCommands(random, c)) {
        const step: TilingCommandStep | null = routeTilingCommand(c.state, command);
        if (canRunTilingCommand(c.state, command) !== (step !== null)) {
          failures.push(`run ${run} ${command.kind}: predicate and router disagree`);
        }
        if (step === null) {
          refused.add(command.kind);
          continue;
        }
        ran.add(command.kind);
        const same: string[] = unchangedFields(c.state, step);
        if (same.length > 0) {
          failures.push(`run ${run} ${canonical(command)}: step carries unchanged ${same.join(", ")}`);
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    // Not vacuous: every kind both ran and was refused somewhere.
    const kinds: Kind[] = randomCommands(seeded(1), randomCase(seeded(1))).map((command) => command.kind);
    expect(kinds.filter((kind) => !ran.has(kind))).toEqual([]);
    expect(kinds.filter((kind) => !refused.has(kind))).toEqual([]);
  });

  it("P2: the router reads only its arguments (a frozen state, asked twice, answers the same)", (): void => {
    const random: Random = seeded(2672);
    for (let run = 0; run < 150; run += 1) {
      const c: Case = randomCase(random);
      const state: TilingCommandState = deepFreeze(c.state);
      const before: string = canonical(state);
      for (const command of randomCommands(random, c)) {
        const first = routeTilingCommand(state, deepFreeze(command));
        const second = routeTilingCommand(state, command);
        expect(canonical(second)).toBe(canonical(first));
      }
      expect(canonical(state)).toBe(before);
    }
  });

  it("a focus history that differs is no step when nothing a host can see changes", (): void => {
    const layout: TilingLayoutNode = {
      kind: "split",
      id: "S",
      axis: "horizontal",
      ratio: 0.5,
      first: { kind: "leaf", id: "A", tileId: "ta" },
      second: { kind: "leaf", id: "B", tileId: "tb" },
    };
    const base: TilingCommandState = baseState(layout);
    // Focus on A from the host: history never saw it.
    const state: TilingCommandState = { ...base, focusedLeafId: "A", domFocusLeafId: "A", focusHistory: { entries: ["B"] } };
    expect(routeTilingCommand(state, { kind: "focus-pane", leafId: "A" })).toBeNull();
    expect(routeTilingCommand(state, { kind: "focus-jump", paneNumber: 1 })).toBeNull();
    // Control: document focus elsewhere makes focus-pane a step (it puts the keyboard back in the pane).
    expect(routeTilingCommand({ ...state, domFocusLeafId: null }, { kind: "focus-pane", leafId: "A" })).toEqual({
      domFocusLeafId: "A",
    });
    // …unless the pane cannot take document focus (not drawn, or not focusable): then nothing changes.
    const undrawn: TilingCommandState = {
      ...state,
      domFocusLeafId: null,
      measure: { ...state.measure, paneFocusable: (): boolean => false },
    };
    expect(routeTilingCommand(undrawn, { kind: "focus-pane", leafId: "A" })).toBeNull();
  });

  it("an id that is not in the layout is refused by every kind that targets a pane", (): void => {
    const random: Random = seeded(3672);
    const targeting: ReadonlyArray<TilingCommand> = [
      { kind: "focus-pane", leafId: "nope" },
      { kind: "toggle-maximize", leafId: "nope" },
      { kind: "maximize", leafId: "nope" },
      { kind: "enter-move-mode", leafId: "nope" },
      { kind: "acquire-space", leafId: "nope", direction: "right" },
      { kind: "set-sizing", leafId: "nope", mode: "static-width" },
      { kind: "set-sizing", leafId: "nope", mode: "flexible" },
      { kind: "toggle-collapse", leafId: "nope" },
      { kind: "set-collapsed", leafId: "nope", collapsed: true },
      { kind: "swap-panes", sourceLeafId: "nope", targetLeafId: "L0" },
      { kind: "insert-adjacent", sourceLeafId: "nope", targetLeafId: "L0", placement: "left" },
    ];
    for (let run = 0; run < 100; run += 1) {
      const c: Case = randomCase(random);
      const state: TilingCommandState = { ...c.state, gates: ALL_GATES_ON, folded: false };
      for (const command of targeting) {
        expect([command.kind, routeTilingCommand(state, command)]).toEqual([command.kind, null]);
      }
    }
  });

  it("a jump to a number that is no pane or member is refused as a missing target, and never throws", (): void => {
    const layout: TilingLayoutNode = {
      kind: "split",
      id: "S",
      axis: "horizontal",
      ratio: 0.5,
      first: { kind: "leaf", id: "A", tileId: "ta" },
      second: {
        kind: "group",
        id: "G",
        activeMemberId: "B",
        members: [
          { kind: "leaf", id: "B", tileId: "tb" },
          { kind: "leaf", id: "C", tileId: "tc" },
        ],
      },
    };
    const state: TilingCommandState = { ...baseState(layout), focusedLeafId: "A", domFocusLeafId: "A" };
    // The outer layout shows two panes (A and the group, which counts once); the group has two members. Zero, a
    // negative number, one past the last, a fraction, NaN and the infinities are neither pane nor member.
    for (const number of [0, -1, 3, 9, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const paneJump: TilingCommand = { kind: "focus-jump", paneNumber: number };
      expect([String(number), routeTilingCommand(state, paneJump)]).toEqual([String(number), null]);
      expect([String(number), routeTilingCommandVerdict(state, paneJump)]).toEqual([
        String(number),
        { refused: "no-target" },
      ]);
    }
    for (const number of [0, -1, 3, 9, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const memberJump: TilingCommand = { kind: "group-tab-jump", groupId: "G", memberNumber: number };
      expect([String(number), routeTilingCommand(state, memberJump)]).toEqual([String(number), null]);
      expect([String(number), routeTilingCommandVerdict(state, memberJump)]).toEqual([
        String(number),
        { refused: "no-target" },
      ]);
    }
    // With no group named, the group is the one holding the focus.
    const inGroup: TilingCommandState = { ...state, focusedLeafId: "B", domFocusLeafId: "B" };
    for (const number of [9, 1.5, Number.NaN]) {
      expect([String(number), routeTilingCommandVerdict(inGroup, { kind: "group-tab-jump", memberNumber: number })]).toEqual([
        String(number),
        { refused: "no-target" },
      ]);
    }
    // Controls: a number that is there is a step, or the refusal for what the command does; no group to jump in is
    // not a missing number.
    expect(routeTilingCommandVerdict(state, { kind: "focus-jump", paneNumber: 2 })).toHaveProperty("step");
    expect(routeTilingCommandVerdict(state, { kind: "focus-jump", paneNumber: 1 })).toEqual({ refused: "no-change" });
    expect(routeTilingCommandVerdict(state, { kind: "group-tab-jump", groupId: "G", memberNumber: 2 })).toHaveProperty(
      "step",
    );
    expect(routeTilingCommandVerdict(state, { kind: "group-tab-jump", memberNumber: 9 })).toEqual({ refused: "rule" });
  });

  describe("pane numbers count slots: a group's number stands for its maximized member", (): void => {
    // group(alpha, beta) | loose: the group shows alpha, while its hidden member beta is maximized.
    const layout: TilingLayoutNode = {
      kind: "split",
      id: "S",
      axis: "horizontal",
      ratio: 0.5,
      first: {
        kind: "group",
        id: "G",
        activeMemberId: "alpha",
        members: [
          { kind: "leaf", id: "alpha", tileId: "ta" },
          { kind: "leaf", id: "beta", tileId: "tb" },
        ],
      },
      second: { kind: "leaf", id: "loose", tileId: "tl" },
    };
    const hiddenMaximized: TilingCommandState = { ...baseState(layout), focusedLeafId: "loose", maximizedLeafId: "beta" };

    it("focus-jump 1 focuses the maximized member, and keeps the maximize", (): void => {
      expect(routeTilingCommand(hiddenMaximized, { kind: "focus-jump", paneNumber: 1 })).toEqual({
        focus: { leafId: "beta", history: { entries: ["beta"] } },
      });
      expect(routeTilingCommand(hiddenMaximized, { kind: "focus-jump", paneNumber: 2 })).toEqual({ maximizedLeafId: "loose" });
      expect(routeTilingCommandVerdict(hiddenMaximized, { kind: "focus-jump", paneNumber: 3 })).toEqual({
        refused: "no-target",
      });
    });

    it("a jump to the pane on screen, focused, changes nothing", (): void => {
      const onBeta: TilingCommandState = { ...hiddenMaximized, focusedLeafId: "beta" };
      expect(routeTilingCommandVerdict(onBeta, { kind: "focus-jump", paneNumber: 1 })).toEqual({ refused: "no-change" });
    });

    it("focus-cycle steps from the maximized member to the next slot and back", (): void => {
      const onBeta: TilingCommandState = { ...hiddenMaximized, focusedLeafId: "beta" };
      expect(routeTilingCommand(onBeta, { kind: "focus-cycle", direction: "next" })).toEqual({
        focus: { leafId: "loose", history: { entries: ["loose"] } },
        maximizedLeafId: "loose",
      });
      expect(routeTilingCommand(onBeta, { kind: "focus-cycle", direction: "previous" })).toEqual({
        focus: { leafId: "loose", history: { entries: ["loose"] } },
        maximizedLeafId: "loose",
      });
      const onLoose: TilingCommandState = { ...hiddenMaximized, maximizedLeafId: "loose" };
      // With the maximize out of the group, the group's number stands for its shown tab again.
      expect(routeTilingCommand(onLoose, { kind: "focus-cycle", direction: "next" })).toEqual({
        focus: { leafId: "alpha", history: { entries: ["alpha"] } },
        maximizedLeafId: "alpha",
      });
    });
  });

  it("a folded layout refuses every move kind; a gate that is off refuses its kinds", (): void => {
    const random: Random = seeded(4672);
    for (let run = 0; run < 150; run += 1) {
      const c: Case = randomCase(random);
      for (const command of randomCommands(random, c)) {
        const required = commandRequiredCapability(command);
        if (required === "rearrangeEnabled") {
          expect(routeTilingCommand({ ...c.state, folded: true }, command)).toBeNull();
        }
        if (required != null && command.kind !== "group-tab-cycle" && command.kind !== "group-tab-jump") {
          expect(routeTilingCommand({ ...c.state, gates: { ...c.state.gates, [required]: false } }, command)).toBeNull();
        }
      }
    }
  });

  it("focus rests only on a drawn pane: a group's hidden member takes it only when the step maximizes it", (): void => {
    const layout: TilingLayoutNode = {
      kind: "split",
      id: "S",
      axis: "horizontal",
      ratio: 0.5,
      first: { kind: "leaf", id: "A", tileId: "ta" },
      second: {
        kind: "group",
        id: "G",
        activeMemberId: "B",
        members: [
          { kind: "leaf", id: "B", tileId: "tb" },
          { kind: "leaf", id: "C", tileId: "tc" },
        ],
      },
    };
    // C is hidden behind B and not drawn, so it cannot take document focus either.
    const state: TilingCommandState = {
      ...baseState(layout),
      focusedLeafId: "A",
      domFocusLeafId: "A",
      measure: { ...baseState(layout).measure, paneFocusable: (leafId: string): boolean => leafId !== "C" },
    };
    expect(routeTilingCommand(state, { kind: "focus-pane", leafId: "C" })).toBeNull();
    // Nor does it lift into move mode; the shown member does.
    expect(routeTilingCommand(state, { kind: "enter-move-mode", leafId: "C" })).toBeNull();
    expect(routeTilingCommand(state, { kind: "enter-move-mode", leafId: "B" })).not.toBeNull();
    // While a pane is maximized it is the only one on screen: only it lifts.
    expect(routeTilingCommand({ ...state, maximizedLeafId: "A" }, { kind: "enter-move-mode", leafId: "B" })).toBeNull();
    // The shown member takes focus.
    expect(routeTilingCommand(state, { kind: "focus-pane", leafId: "B" })).toMatchObject({
      focus: { leafId: "B" },
      domFocusLeafId: "B",
    });
    // With a pane maximized, focusing C maximizes it, which shows it: then it takes focus.
    expect(routeTilingCommand({ ...state, maximizedLeafId: "A" }, { kind: "focus-pane", leafId: "C" })).toMatchObject({
      focus: { leafId: "C" },
      maximizedLeafId: "C",
    });
  });

  it("a reveal on screen moves focus only to a drawn pane", (): void => {
    const layout: TilingLayoutNode = {
      kind: "split",
      id: "S",
      axis: "horizontal",
      ratio: 0.5,
      first: { kind: "leaf", id: "A", tileId: "ta" },
      second: {
        kind: "group",
        id: "G",
        activeMemberId: "C",
        members: [
          { kind: "leaf", id: "B", tileId: "tb" },
          { kind: "leaf", id: "C", tileId: "tc" },
        ],
      },
    };
    const state: TilingCommandState = {
      ...baseState(layout),
      focusedLeafId: "A",
      workspaces: {
        set: { activeId: "w1", workspaces: [{ id: "w1", name: "One", layout }] },
        defaults: undefined,
        followMovedLeaf: true,
      },
    };
    // C is its group's tab: the reveal focuses it.
    expect(routeTilingCommand(state, { kind: "reveal-tile", tileId: "tc" })).toMatchObject({
      workspaces: { revealed: { leafId: "C" } },
    });
    // With B maximized the group shows B: focus on C would be handed back, so the reveal changes nothing.
    expect(routeTilingCommand({ ...state, maximizedLeafId: "B" }, { kind: "reveal-tile", tileId: "tc" })).toBeNull();
  });

  it("enter-move-mode is refused where the pane has nowhere to go (one pane)", (): void => {
    const state: TilingCommandState = baseState({ kind: "leaf", id: "A", tileId: "ta" });
    expect(routeTilingCommand({ ...state, focusedLeafId: "A" }, { kind: "enter-move-mode" })).toBeNull();
  });

  it("refused and no-op collapse/sizing commands change nothing even on an unsettled tree", (): void => {
    // An unsettled tree: a collapsed leaf pinned along the wrong axis beside a tab group, plus a sibling pair with
    // both panes pinned along their split axis. Refused or no-op commands on unrelated panes must NOT settle the tree.
    const unsettled: TilingLayoutNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: {
        kind: "split",
        id: "left-col",
        axis: "horizontal",
        ratio: 0.5,
        first: {
          kind: "leaf",
          id: "C",
          tileId: "tc",
          collapsed: true,
          collapsedDimension: "height",
          sizing: { height: "static", heightPx: 28 },
        },
        second: { kind: "leaf", id: "L", tileId: "tl" },
      },
      second: {
        kind: "split",
        id: "right-col",
        axis: "vertical",
        ratio: 0.5,
        first: {
          kind: "group",
          id: "G",
          activeMemberId: "M1",
          members: [
            { kind: "leaf", id: "M1", tileId: "tm1" },
            { kind: "leaf", id: "M2", tileId: "tm2" },
          ],
        },
        second: {
          kind: "split",
          id: "pinned-pair",
          axis: "horizontal",
          ratio: 0.5,
          first: { kind: "leaf", id: "P1", tileId: "tp1", sizing: { width: "static", widthPx: 180 } },
          second: { kind: "leaf", id: "P2", tileId: "tp2", sizing: { width: "static", widthPx: 180 } },
        },
      },
    };
    const state: TilingCommandState = baseState(unsettled);
    // Collapsing or toggling collapse on any tab-group member is refused by rule, changes nothing, and reports canRun=false.
    for (const memberId of ["M1", "M2"]) {
      for (const command of [
        { kind: "toggle-collapse", leafId: memberId },
        { kind: "set-collapsed", leafId: memberId, collapsed: true },
        { kind: "set-collapsed", leafId: memberId, collapsed: false },
      ] as const) {
        expect(routeTilingCommandVerdict(state, command)).toEqual({ refused: "rule" });
        expect(routeTilingCommand(state, command)).toBeNull();
        expect(canRunTilingCommand(state, command)).toBe(false);
      }
    }
    // Idempotent set-collapsed on loose panes (already collapsed or already expanded) is refused as no-change.
    expect(routeTilingCommandVerdict(state, { kind: "set-collapsed", leafId: "C", collapsed: true })).toEqual({
      refused: "no-change",
    });
    expect(routeTilingCommandVerdict(state, { kind: "set-collapsed", leafId: "L", collapsed: false })).toEqual({
      refused: "no-change",
    });
    // Idempotent set-sizing on an already-flexible pane is refused as no-change and never settles unrelated splits.
    expect(routeTilingCommandVerdict(state, { kind: "set-sizing", leafId: "L", mode: "flexible" })).toEqual({
      refused: "no-change",
    });
    expect(canRunTilingCommand(state, { kind: "set-sizing", leafId: "L", mode: "flexible" })).toBe(false);
  });

  it("property: tab-group members always refuse toggle-collapse and set-collapsed across seeded states", (): void => {
    const random: Random = seeded(7585);
    let checkedMembers = 0;
    for (let run = 0; run < 200; run += 1) {
      const c: Case = randomCase(random);
      const state: TilingCommandState = { ...c.state, gates: ALL_GATES_ON };
      for (const group of groupsOf(state.layout)) {
        for (const member of group.members) {
          checkedMembers += 1;
          for (const command of [
            { kind: "toggle-collapse", leafId: member.id },
            { kind: "set-collapsed", leafId: member.id, collapsed: true },
            { kind: "set-collapsed", leafId: member.id, collapsed: false },
          ] as const) {
            const verdict = routeTilingCommandVerdict(state, command);
            expect("refused" in verdict).toBe(true);
            expect(routeTilingCommand(state, command)).toBeNull();
            expect(canRunTilingCommand(state, command)).toBe(false);
          }
        }
      }
    }
    expect(checkedMembers).toBeGreaterThanOrEqual(50);
  });
});

function baseState(layout: TilingLayoutNode): TilingCommandState {
  return {
    gates: ALL_GATES_ON,
    folded: false,
    layout,
    focusedLeafId: null,
    maximizedLeafId: null,
    focusHistory: { entries: [] },
    moveMode: null,
    domFocusLeafId: null,
    stage: { width: 1000, height: 800 },
    config: { gapPx: 0, handleSizePx: 0, minPaneSizePx: 100 },
    expectedTileIds: leavesOf(layout).map((leaf: TilingLeafNode): string => leaf.tileId),
    collapsedExtentPx: 28,
    measure: { paneSize: () => ({ width: 300, height: 200 }), viewport: () => null, paneFocusable: () => true },
    workspaces: null,
  };
}

// ─── The change test sees every field ─────────────────────────────────────────────────────────────────────────────

const LEAF_FIELDS = [
  "kind",
  "id",
  "tileId",
  "sizing",
  "minBBoxPx",
  "resizeFloor",
  "collapsed",
  "collapsedRestore",
  "collapsedDimension",
] as const satisfies ReadonlyArray<keyof TilingLeafNode>;
const GROUP_FIELDS = ["kind", "id", "members", "activeMemberId", "sizing"] as const satisfies ReadonlyArray<
  keyof TilingGroupNode
>;
const SPLIT_FIELDS = [
  "kind",
  "id",
  "axis",
  "ratio",
  "first",
  "second",
  "gapPx",
  "minPaneSizePx",
  "sizing",
  "layoutMode",
  "masterCount",
  "masterOrientation",
] as const satisfies ReadonlyArray<keyof TilingSplitNode>;
// A field added to a node type and missing here fails to compile.
type Covers<Node, Listed> = [Exclude<keyof Node, Listed>] extends [never] ? true : false;
const NONE_MISSING: ReadonlyArray<true> = [
  true satisfies Covers<TilingLeafNode, (typeof LEAF_FIELDS)[number]>,
  true satisfies Covers<TilingGroupNode, (typeof GROUP_FIELDS)[number]>,
  true satisfies Covers<TilingSplitNode, (typeof SPLIT_FIELDS)[number]>,
];

/** A value for `field` that differs from the node's. */
function otherValue(node: TilingLayoutNode, field: string): unknown {
  const current: unknown = (node as unknown as Record<string, unknown>)[field];
  switch (field) {
    case "id":
    case "tileId":
    case "activeMemberId":
      return `${String(current)}x`;
    case "ratio":
      return (current as number) + 0.1;
    case "gapPx":
    case "minPaneSizePx":
    case "masterCount":
      return ((current as number | undefined) ?? 0) + 1;
    case "sizing":
    case "collapsedRestore":
      return { width: "static", widthPx: ((current as { widthPx?: number } | undefined)?.widthPx ?? 0) + 7 };
    case "minBBoxPx":
      return { widthPx: ((current as { widthPx?: number } | undefined)?.widthPx ?? 0) + 7 };
    case "resizeFloor":
      return current === "body" ? "chrome" : "body";
    case "collapsed":
      return current !== true;
    case "collapsedDimension":
      return current === "width" ? "height" : "width";
    case "axis":
      return current === "horizontal" ? "vertical" : "horizontal";
    case "layoutMode":
      return current === "master" ? "dwindle" : "master";
    case "masterOrientation":
      return current === "left" ? "top" : "left";
    case "members":
      return (current as TilingLeafNode[]).slice(1);
    case "first":
    case "second":
      return { kind: "leaf", id: "Z", tileId: "tz" };
    default:
      throw new Error(`no other value for ${field}`);
  }
}

function replaceNode(tree: TilingLayoutNode, target: TilingLayoutNode, next: TilingLayoutNode): TilingLayoutNode {
  if (tree === target) {
    return next;
  }
  if (tree.kind === "split") {
    return { ...tree, first: replaceNode(tree.first, target, next), second: replaceNode(tree.second, target, next) };
  }
  if (tree.kind === "group") {
    return { ...tree, members: tree.members.map((m) => replaceNode(m, target, next) as TilingLeafNode) };
  }
  return tree;
}

function nodesOf(node: TilingLayoutNode): TilingLayoutNode[] {
  if (node.kind === "split") {
    return [node, ...nodesOf(node.first), ...nodesOf(node.second)];
  }
  if (node.kind === "group") {
    return [node, ...node.members];
  }
  return [node];
}

describe("layoutsEqual, the router's change test", (): void => {
  it("lists every field of every node type", (): void => {
    expect(NONE_MISSING).toEqual([true, true, true]);
  });

  it("sees a change of any one field of any node", (): void => {
    const random: Random = seeded(5672);
    for (let run = 0; run < 60; run += 1) {
      const tree: TilingLayoutNode = randomTree(random, 1 + Math.floor(random() * 6), { leaf: 0, split: 0, group: 0 });
      expect(layoutsEqual(tree, structuredClone(tree))).toBe(true);
      for (const node of nodesOf(tree)) {
        const fields: ReadonlyArray<string> =
          node.kind === "leaf" ? LEAF_FIELDS : node.kind === "group" ? GROUP_FIELDS : SPLIT_FIELDS;
        for (const field of fields) {
          if (field === "kind" || (field === "members" && (node as TilingGroupNode).members.length < 2)) {
            continue;
          }
          const changed = { ...node, [field]: otherValue(node, field) } as TilingLayoutNode;
          expect([field, layoutsEqual(tree, replaceNode(tree, node, changed))]).toEqual([field, false]);
        }
      }
    }
  });
});
