/**
 * The command step: the whole state a command asks for, and its reports.
 *
 * Unit property, over seeded walks (each command on the state the one before asked for), in single-layout and set
 * mode, with every capability on and with maximize or focus off:
 *
 * - E: an echo host that applies `tilingReports(before, next, cause)` to its props ends at exactly `next`'s layout or
 *   set, focus and maximize; a collapse report flips exactly the panes whose collapse the edit flipped; a switch report
 *   names the set's new active workspace;
 * - I: `next` is a state a commit could draw: in set mode its layout is the active workspace's; the focus history
 *   holds only panes of the layout; a maximize names a pane of the layout; a focus names a pane on screen;
 * - the step's verdict is the router's (`stepTilingCommand` ran exactly when `routeTilingCommand` gives a step).
 *
 * Floors keep the walks from being empty: each report kind and reason, each refusal reason, and each chained value
 * (a command whose result on the walk's state differs from its result on the walk's start, where that value differs).
 */
import { describe, expect, it } from "@jest/globals";
import type { TilingCommandGates } from "../engine/commands";
import { routeTilingCommand, type TilingCommandState } from "../engine/command-router";
import {
  stepTilingCommand,
  tilingReports,
  type TilingReport,
  type TilingStepResult,
} from "../engine/command-step";
import { findLeafById, layoutWithMaximizedGroupMember, readLeafNodeIds } from "../engine/state";
import type { TilingCommand, TilingLayoutNode } from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { workspaceSwitchArrival } from "../engine/workspace-memory";
import { ALL_COMMANDS } from "./command-gates-fixture";
import { seeded } from "./golden/cases";

type Random = () => number;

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

const leaf = (id: string, collapsed: boolean = false): TilingLayoutNode =>
  collapsed
    ? {
        kind: "leaf",
        id,
        tileId: `t${id.toLowerCase()}`,
        collapsed: true,
        collapsedDimension: "height",
        sizing: { height: "static", heightPx: 28 },
      }
    : { kind: "leaf", id, tileId: `t${id.toLowerCase()}` };

/** w1: A | ((B / C) | group G of D, E). */
const W1: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.4,
  first: leaf("A"),
  second: {
    kind: "split",
    id: "rest",
    axis: "horizontal",
    ratio: 0.5,
    first: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("B"), second: leaf("C") },
    second: { kind: "group", id: "G", activeMemberId: "D", members: [leaf("D"), leaf("E")] } as TilingLayoutNode,
  },
};
/** w2: F over a collapsed H. */
const W2: TilingLayoutNode = { kind: "split", id: "w2col", axis: "vertical", ratio: 0.5, first: leaf("F"), second: leaf("H", true) };
const SET: TilingWorkspaceSet = {
  activeId: "w1",
  workspaces: [
    { id: "w1", name: "One", layout: W1 },
    { id: "w2", name: "Two", layout: W2 },
    { id: "w3", name: "Three", layout: leaf("I") },
  ],
};
const SEED: TilingWorkspaceSet = {
  ...SET,
  workspaces: SET.workspaces.map((workspace) =>
    workspace.id === "w1" ? { ...workspace, layout: { ...(W1 as Extract<TilingLayoutNode, { kind: "split" }>), ratio: 0.6 } } : workspace,
  ),
};

/** A pane is on screen when the layout with its maximize drawn shows it. */
function onScreen(state: TilingCommandState): ReadonlyArray<string> {
  return readLeafNodeIds(
    layoutWithMaximizedGroupMember(state.layout, state.gates.maximizeEnabled ? state.maximizedLeafId : null),
  );
}

/** The measure port of a state: every pane 300 px, focusable while on screen. */
function measured(state: TilingCommandState): TilingCommandState {
  const shown: ReadonlyArray<string> = onScreen(state);
  return {
    ...state,
    measure: {
      paneSize: () => ({ width: 300, height: 300 }),
      viewport: () => null,
      paneFocusable: (leafId: string): boolean => shown.includes(leafId),
    },
  };
}

function start(mode: "single" | "set", gates: TilingCommandGates): TilingCommandState {
  return measured({
    gates,
    folded: false,
    layout: W1,
    focusedLeafId: gates.focusEnabled ? "A" : null,
    maximizedLeafId: null,
    focusHistory: { entries: gates.focusEnabled ? ["A"] : [] },
    moveMode: null,
    domFocusLeafId: null,
    stage: { width: 1000, height: 800 },
    config: { gapPx: 0, handleSizePx: 0, minPaneSizePx: 100 },
    expectedTileIds: [],
    collapsedExtentPx: 28,
    measure: { paneSize: () => null, viewport: () => null, paneFocusable: () => false },
    workspaces: mode === "set" ? { set: SET, defaults: SEED, followMovedLeaf: false } : null,
  });
}

// ─── Seeded commands (the predicate suite's generator, over this file's ids) ─────────────────────────────────────

const LEAF_IDS = ["A", "B", "C", "D", "E", "F", "H", "I", "ZZ"] as const;
const SPLIT_IDS = ["root", "rest", "col", "w2col", "ZZ"] as const;
const GROUP_IDS = ["G", "ZZ"] as const;
const WORKSPACE_IDS = ["w1", "w2", "w3", "wZ"] as const;
const TILE_IDS = ["ta", "tb", "tc", "td", "te", "tf", "th", "ti", "tz"] as const;
const SIDES = ["left", "right", "up", "down"] as const;
const TURNS = ["next", "previous"] as const;

const pick = <T>(random: Random, values: ReadonlyArray<T>): T => values[Math.floor(random() * values.length)];

function randomCommand(random: Random): TilingCommand {
  const sample: Record<string, unknown> = { ...pick(random, ALL_COMMANDS) };
  if (sample.kind === "move-leaf-to-workspace" && random() < 0.5) {
    sample.follow = random() < 0.5;
  }
  for (const key of Object.keys(sample)) {
    const value: unknown = sample[key];
    if (key === "leafId" || key === "sourceLeafId" || key === "targetLeafId" || key === "memberId") {
      sample[key] = pick(random, LEAF_IDS);
    } else if (key === "leafIds") {
      sample[key] = [pick(random, LEAF_IDS), pick(random, LEAF_IDS)];
    } else if (key === "splitId") {
      sample[key] = pick(random, SPLIT_IDS);
    } else if (key === "groupId") {
      sample[key] = pick(random, GROUP_IDS);
    } else if (key === "workspaceId") {
      sample[key] = pick(random, WORKSPACE_IDS);
    } else if (key === "tileId") {
      sample[key] = pick(random, TILE_IDS);
    } else if (key === "direction") {
      sample[key] = (SIDES as ReadonlyArray<unknown>).includes(value) ? pick(random, SIDES) : pick(random, TURNS);
    } else if (key === "ratio") {
      sample[key] = pick(random, [0.3, 0.4, 0.5]);
    } else if (key === "count" || key === "paneNumber" || key === "memberNumber") {
      sample[key] = 1 + Math.floor(random() * 6);
    } else if (key === "delta") {
      sample[key] = typeof value === "number" && value < 1 ? pick(random, [-0.1, 0.1]) : pick(random, [-1, 1]);
    } else if (key === "collapsed") {
      sample[key] = random() < 0.5;
    }
  }
  return sample as unknown as TilingCommand;
}

// ─── The echo host ───────────────────────────────────────────────────────────────────────────────────────────────

interface HostProps {
  layout: TilingLayoutNode | null;
  set: TilingWorkspaceSet | null;
  focus: string | null;
  maximize: string | null;
}

function propsOf(state: TilingCommandState): HostProps {
  return {
    layout: state.workspaces == null ? state.layout : null,
    set: state.workspaces?.set ?? null,
    focus: state.focusedLeafId,
    maximize: state.maximizedLeafId,
  };
}

/** Every leaf's collapse flag, group members included. */
function collapseFlags(node: TilingLayoutNode, into: Map<string, boolean> = new Map()): Map<string, boolean> {
  if (node.kind === "leaf") {
    into.set(node.id, node.collapsed === true);
  } else if (node.kind === "split") {
    collapseFlags(node.first, into);
    collapseFlags(node.second, into);
  } else {
    for (const member of node.members) {
      collapseFlags(member, into);
    }
  }
  return into;
}

/** What an echo host holds after applying `reports` to the props of `before`; the problems it met on the way. */
function echo(before: TilingCommandState, reports: ReadonlyArray<TilingReport>): { props: HostProps; problems: string[] } {
  const props: HostProps = propsOf(before);
  const problems: string[] = [];
  for (const report of reports) {
    switch (report.kind) {
      case "layout":
        props.layout = report.layout;
        break;
      case "workspaces":
        props.set = report.set;
        break;
      case "switch":
        if (props.set?.activeId !== report.to) {
          problems.push(`switch to ${report.to} with the set on ${props.set?.activeId}`);
        }
        break;
      case "focus":
        props.focus = report.leafId;
        break;
      case "maximize":
        props.maximize = report.leafId;
        break;
      case "collapsed":
        break;
    }
  }
  return { props, problems };
}

/** The problems of one step: E and I above. */
function check(before: TilingCommandState, result: TilingStepResult, command: TilingCommand): string[] {
  const routed: boolean = routeTilingCommand(before, command) !== null;
  if (!result.ran) {
    return routed ? ["the router gives a step, the step function refused"] : [];
  }
  const problems: string[] = routed ? [] : ["the step function ran a command the router refuses"];
  const { next, cause } = result;
  const reports: ReadonlyArray<TilingReport> = tilingReports(before, next, cause);
  const echoed = echo(before, reports);
  problems.push(...echoed.problems);
  const expected: HostProps = propsOf(next);
  if (echoed.props.layout !== expected.layout) {
    problems.push("E: the echoed layout is not the step's");
  }
  if (echoed.props.set !== expected.set) {
    problems.push("E: the echoed set is not the step's");
  }
  if (echoed.props.focus !== expected.focus) {
    problems.push(`E: echoed focus ${echoed.props.focus}, step ${expected.focus}`);
  }
  if (echoed.props.maximize !== expected.maximize) {
    problems.push(`E: echoed maximize ${echoed.props.maximize}, step ${expected.maximize}`);
  }
  if (cause.layoutEdit) {
    const flags: Map<string, boolean> = collapseFlags(before.layout);
    for (const report of reports) {
      if (report.kind === "collapsed") {
        flags.set(report.event.leafId, report.event.collapsed);
      }
    }
    for (const [leafId, collapsed] of collapseFlags(next.layout)) {
      if (flags.has(leafId) && flags.get(leafId) !== collapsed) {
        problems.push(`E: collapse of ${leafId} not reported`);
      }
    }
  }
  const set: TilingWorkspaceSet | null = next.workspaces?.set ?? null;
  const active: TilingLayoutNode | null | undefined = set?.workspaces.find((workspace) => workspace.id === set.activeId)?.layout;
  if (set != null && active != null && next.layout !== active) {
    problems.push("I: the layout is not the active workspace's");
  }
  const leaves: ReadonlyArray<string> = readLeafNodeIds(next.layout);
  if (next.focusHistory.entries.some((entry: string): boolean => !leaves.includes(entry))) {
    problems.push("I: the focus history names a pane not in the layout");
  }
  if (next.maximizedLeafId != null && findLeafById(next.layout, next.maximizedLeafId) == null) {
    problems.push("I: the maximize names a pane not in the layout");
  }
  if (next.focusedLeafId != null && !onScreen(next).includes(next.focusedLeafId)) {
    problems.push("I: the focus names a pane not on screen");
  }
  return problems;
}

/** The host-visible result of a command on a state: its verdict and what the host would hold. */
function outcome(state: TilingCommandState, command: TilingCommand): string {
  const result: TilingStepResult = stepTilingCommand(state, command);
  return result.ran ? JSON.stringify(propsOf(result.next)) : `refused ${result.reason}`;
}

/** `state` with the workspace memory `source` holds. */
function withMemoryOf(state: TilingCommandState, source: TilingCommandState): TilingCommandState {
  return state.workspaces == null
    ? state
    : { ...state, workspaces: { ...state.workspaces, memory: source.workspaces?.memory } };
}

interface Arm {
  readonly name: string;
  readonly mode: "single" | "set";
  readonly gates: TilingCommandGates;
}

const ARMS: ReadonlyArray<Arm> = [
  { name: "single layout, all on", mode: "single", gates: GATES_ON },
  { name: "workspace set, all on", mode: "set", gates: GATES_ON },
  { name: "workspace set, maximize off", mode: "set", gates: { ...GATES_ON, maximizeEnabled: false } },
  { name: "workspace set, focus off", mode: "set", gates: { ...GATES_ON, focusEnabled: false } },
];

const WALKS: number = Number(process.env.STEP_WALKS ?? 120);
const WALK_LENGTH: number = 12;
const RANDOM_SEED: number = Number(process.env.STEP_SEED ?? 974);

/**
 * Floors per all-on arm, measured at 120 walks with the default seed and set at about half the lower count of the two
 * modes. The maximize floors stay low on purpose: a maximize goes stale only when the maximized pane leaves the
 * layout, and is reported at a switch only when one workspace held a maximize and the other did not, so random walks
 * meet them a few times (3 to 18 per arm); the named cases "the maximized pane moved to another workspace" and "a
 * maximize is not carried into a workspace" pin both exactly. "chained memory" counts only a command whose outcome
 * the memory decides (the same command with the start's memory does something else). A knob-off arm has one floor:
 * the commands its knob gates are refused for the gate.
 */
const FLOORS: Readonly<Record<string, number>> = {
  "report layout": 150,
  "report workspaces": 180,
  "report collapsed": 10,
  "report switch": 30,
  "report focus input": 60,
  "report focus switch": 30,
  "report focus stale": 9,
  "report maximize input": 19,
  "report maximize switch": 5,
  "report maximize stale": 1,
  "refused gate": 50,
  "refused no-target": 230,
  "refused rule": 90,
  "refused no-change": 25,
  "chained layout": 145,
  "chained focus": 65,
  "chained maximize": 15,
  "chained set": 170,
  "chained memory": 8,
};

/** The floors that apply in an arm: a mode's own reports, all-on gates only for the knob-off reports. */
function floorsFor(arm: Arm): ReadonlyArray<string> {
  return Object.keys(FLOORS).filter((key: string): boolean => {
    if (key === "refused gate") {
      return arm.gates !== GATES_ON;
    }
    if (arm.mode === "single") {
      // The stale-maximize floor guarded that the echo host meets a maximize the step drops because its pane left the
      // tree. In a single layout the walk meets it about once in 120 walks (0, 1, 1, 1 over four seeds once this wave
      // added `clear-multi-selection` to the command list and shifted the random stream), so here a named case meets
      // it on every run instead: "a single layout: the maximized group member swapped out of its group".
      return !/workspaces|switch|set|memory|maximize stale/.test(key);
    }
    if (key === "report layout") {
      return false;
    }
    if (!arm.gates.maximizeEnabled && /maximize/.test(key)) {
      return false;
    }
    if (!arm.gates.focusEnabled && /focus/.test(key)) {
      return false;
    }
    return arm.gates === GATES_ON;
  });
}

describe("an echo host applying the step's reports ends at the step's state", (): void => {
  for (const [index, arm] of ARMS.entries()) {
    it(arm.name, (): void => {
      const random: Random = seeded(RANDOM_SEED + index);
      const counts: Map<string, number> = new Map<string, number>();
      const count = (key: string): void => {
        counts.set(key, (counts.get(key) ?? 0) + 1);
      };
      const problems: string[] = [];
      for (let walk = 0; walk < WALKS; walk += 1) {
        const first: TilingCommandState = start(arm.mode, arm.gates);
        let state: TilingCommandState = first;
        // The workspace a switch left: half the time the next command goes back to it (away and back, where what
        // the workspace comes back with decides).
        let left: string | null = null;
        for (let step = 0; step < WALK_LENGTH; step += 1) {
          const command: TilingCommand =
            left != null && random() < 0.5 ? { kind: "switch-workspace", workspaceId: left } : randomCommand(random);
          const result: TilingStepResult = stepTilingCommand(state, command);
          const activeBefore: string | null = state.workspaces?.set.activeId ?? null;
          const activeAfter: string | null = result.ran ? (result.next.workspaces?.set.activeId ?? null) : activeBefore;
          left = activeAfter !== activeBefore ? activeBefore : null;
          for (const problem of check(state, result, command)) {
            problems.push(`walk ${walk} step ${step} ${JSON.stringify(command)}: ${problem}`);
          }
          if (!result.ran) {
            count(`refused ${result.reason}`);
            continue;
          }
          for (const report of tilingReports(state, result.next, result.cause)) {
            count(
              report.kind === "focus" || report.kind === "maximize"
                ? `report ${report.kind} ${report.reason}`
                : `report ${report.kind}`,
            );
          }
          // Chained: the command does something else on the walk's state than on its start.
          if (step > 0 && outcome(state, command) !== outcome(first, command)) {
            if (state.layout !== first.layout) count("chained layout");
            if (state.focusedLeafId !== first.focusedLeafId) count("chained focus");
            if (state.maximizedLeafId !== first.maximizedLeafId) count("chained maximize");
            if (state.workspaces?.set !== first.workspaces?.set) count("chained set");
            // Memory counts only where it decides: the command does something else with the start's memory.
            if (state.workspaces != null && outcome(state, command) !== outcome(withMemoryOf(state, first), command)) {
              count("chained memory");
            }
          }
          state = measured(result.next);
        }
      }
      if (process.env.STEP_COUNTS != null) {
        // The counts the floors were set from, printed on request.
        console.log(arm.name, JSON.stringify(Object.fromEntries([...counts].sort())));
      }
      expect(problems.slice(0, 10)).toEqual([]);
      const short: string[] = floorsFor(arm)
        .filter((key: string): boolean => (counts.get(key) ?? 0) < FLOORS[key])
        .map((key: string): string => `${key}: ${counts.get(key) ?? 0} < ${FLOORS[key]}`);
      expect(short).toEqual([]);
    });
  }
});

// ─── Named cases ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Run commands one after another, each on the state the one before asked for; the reports in order. */
function run(
  state: TilingCommandState,
  commands: ReadonlyArray<TilingCommand>,
): { readonly state: TilingCommandState; readonly log: ReadonlyArray<string> } {
  const log: string[] = [];
  let current: TilingCommandState = state;
  for (const command of commands) {
    const result: TilingStepResult = stepTilingCommand(current, command);
    if (!result.ran) {
      log.push(`refused ${command.kind} ${result.reason}`);
      continue;
    }
    for (const report of tilingReports(current, result.next, result.cause)) {
      log.push(
        report.kind === "focus" || report.kind === "maximize"
          ? `${report.kind} ${report.leafId} ${report.reason}`
          : report.kind === "switch"
            ? `switch ${report.from}->${report.to} ${report.via}`
            : report.kind === "collapsed"
              ? `collapsed ${report.event.leafId} ${report.event.collapsed}`
              : report.kind,
      );
    }
    current = measured(result.next);
  }
  return { state: current, log };
}

describe("named cases: each command reads the state the one before asked for", (): void => {
  const single: TilingCommandState = start("single", GATES_ON);
  const set: TilingCommandState = start("set", GATES_ON);

  it("focus B, then focus A (back to the start): both reported, ends on A", (): void => {
    const { state, log } = run(single, [
      { kind: "focus-pane", leafId: "B" },
      { kind: "focus-pane", leafId: "A" },
    ]);
    expect(log).toEqual(["focus B input", "focus A input"]);
    expect(state.focusedLeafId).toBe("A");
  });

  it("focus B, then toggle-maximize: maximizes B", (): void => {
    const { state, log } = run(single, [{ kind: "focus-pane", leafId: "B" }, { kind: "toggle-maximize" }]);
    expect(log).toEqual(["focus B input", "maximize B input"]);
    expect(state.maximizedLeafId).toBe("B");
  });

  it("maximize B, then restore; restore, then maximize B again", (): void => {
    expect(run(single, [{ kind: "maximize", leafId: "B" }, { kind: "restore" }]).log).toEqual([
      "maximize B input",
      "maximize null input",
    ]);
    const maximized: TilingCommandState = measured({ ...single, maximizedLeafId: "B" });
    expect(run(maximized, [{ kind: "restore" }, { kind: "maximize", leafId: "B" }]).log).toEqual([
      "maximize null input",
      "maximize B input",
    ]);
  });

  it("maximize B, then focus C: the focus takes the maximize along", (): void => {
    const { state, log } = run(single, [
      { kind: "maximize", leafId: "B" },
      { kind: "focus-pane", leafId: "C" },
    ]);
    expect(log).toEqual(["maximize B input", "focus C input", "maximize C input"]);
    expect(state.maximizedLeafId).toBe("C");
    expect(state.focusedLeafId).toBe("C");
  });

  it("two ratio edits: the second keeps the first", (): void => {
    const { state, log } = run(single, [
      { kind: "set-split-ratio", splitId: "root", ratio: 0.3 },
      { kind: "set-split-ratio", splitId: "col", ratio: 0.3 },
    ]);
    expect(log).toEqual(["layout", "layout"]);
    const root = state.layout as Extract<TilingLayoutNode, { kind: "split" }>;
    expect(root.ratio).toBe(0.3);
    const rest = root.second as Extract<TilingLayoutNode, { kind: "split" }>;
    expect((rest.first as Extract<TilingLayoutNode, { kind: "split" }>).ratio).toBe(0.3);
  });

  it("collapse B, then a ratio edit: B stays collapsed, reported once", (): void => {
    const { state, log } = run(single, [
      { kind: "set-collapsed", leafId: "B", collapsed: true },
      { kind: "set-split-ratio", splitId: "root", ratio: 0.3 },
    ]);
    expect(log).toEqual(["layout", "collapsed B true", "layout"]);
    expect(collapseFlags(state.layout).get("B")).toBe(true);
  });

  it("away and back: focus B, switch w2, switch w1 ends on w1 with B focused", (): void => {
    const { state, log } = run(set, [
      { kind: "focus-pane", leafId: "B" },
      { kind: "switch-workspace", workspaceId: "w2" },
      { kind: "switch-workspace", workspaceId: "w1" },
    ]);
    expect(state.workspaces?.set.activeId).toBe("w1");
    expect(state.focusedLeafId).toBe("B");
    expect(log).toEqual([
      "focus B input",
      "workspaces",
      "switch w1->w2 command",
      "focus F switch",
      "workspaces",
      "switch w2->w1 command",
      "focus B switch",
    ]);
  });

  it("a switch, then a focus: the arrival is reported at the switch, before the focus", (): void => {
    const { log } = run(set, [
      { kind: "switch-workspace", workspaceId: "w2" },
      { kind: "focus-pane", leafId: "H" },
    ]);
    expect(log).toEqual(["workspaces", "switch w1->w2 command", "focus F switch", "focus H input"]);
  });

  it("a switch, then an edit of w1's split: refused on w2, the switch stays", (): void => {
    const { state, log } = run(set, [
      { kind: "switch-workspace", workspaceId: "w2" },
      { kind: "set-split-ratio", splitId: "root", ratio: 0.3 },
    ]);
    expect(state.workspaces?.set.activeId).toBe("w2");
    expect(log).toEqual(["workspaces", "switch w1->w2 command", "focus F switch", "refused set-split-ratio no-target"]);
  });

  it("an edit, then a switch: the switch's set keeps the edit", (): void => {
    const { state } = run(set, [
      { kind: "set-split-ratio", splitId: "root", ratio: 0.3 },
      { kind: "switch-workspace", workspaceId: "w2" },
    ]);
    const w1 = state.workspaces?.set.workspaces.find((workspace) => workspace.id === "w1")?.layout as Extract<
      TilingLayoutNode,
      { kind: "split" }
    >;
    expect(w1.ratio).toBe(0.3);
  });

  it("the focused pane moved to another workspace: focus moves to the first pane, the history forgets it", (): void => {
    const { state, log } = run(set, [
      { kind: "focus-pane", leafId: "B" },
      { kind: "move-leaf-to-workspace", leafId: "B", workspaceId: "w3", follow: false },
    ]);
    expect(log).toEqual(["focus B input", "workspaces", "focus A stale"]);
    expect(state.focusHistory.entries).not.toContain("B");
  });

  it("a single layout: the maximized group member swapped out of its group, restored as stale", (): void => {
    // D, a member of G, maximized; after A swaps with it the held maximize names no leaf of the tree (the case the
    // echo walk met in a single layout), so the step drops it as stale.
    const { state, log } = run(single, [
      { kind: "maximize", leafId: "D" },
      { kind: "swap-panes", sourceLeafId: "A", targetLeafId: "D" },
    ]);
    expect(log[0]).toBe("maximize D input");
    expect(log.filter((line: string): boolean => line === "maximize null stale")).toEqual(["maximize null stale"]);
    expect(state.maximizedLeafId).toBeNull();
  });

  it("the maximized pane moved to another workspace: restored as stale", (): void => {
    const { log } = run(set, [
      { kind: "maximize", leafId: "C" },
      { kind: "move-leaf-to-workspace", leafId: "C", workspaceId: "w3", follow: false },
    ]);
    expect(log).toEqual(["maximize C input", "workspaces", "maximize null stale"]);
  });

  it("a maximize is not carried into a workspace, and comes back with it", (): void => {
    const { state, log } = run(set, [
      { kind: "maximize", leafId: "C" },
      { kind: "switch-workspace", workspaceId: "w2" },
      { kind: "switch-workspace", workspaceId: "w1" },
    ]);
    expect(log).toEqual([
      "maximize C input",
      "workspaces",
      "switch w1->w2 command",
      "focus F switch",
      "maximize null switch",
      "workspaces",
      "switch w2->w1 command",
      "focus A switch",
      "maximize C switch",
    ]);
    expect(state.maximizedLeafId).toBe("C");
  });

  it("no focus held yet: a switch applies no arrival focus, the first pane on screen is taken as stale", (): void => {
    const workspaces = set.workspaces as NonNullable<TilingCommandState["workspaces"]>;
    // w2 remembers H: with a focus held the arrival takes it; with none, the renderer's own focus takes the first pane.
    const memory = new Map([["w2", { focus: "H", maximize: null }]]);
    const unheld: TilingCommandState = measured({ ...set, workspaces: { ...workspaces, memory, focusHeld: false } });
    const away = run(unheld, [{ kind: "switch-workspace", workspaceId: "w2" }]);
    expect(away.log).toEqual(["workspaces", "switch w1->w2 command", "focus F stale"]);
    expect(away.state.workspaces?.focusHeld).toBe(true);
    const held: TilingCommandState = measured({ ...set, workspaces: { ...workspaces, memory, focusHeld: true } });
    expect(run(held, [{ kind: "switch-workspace", workspaceId: "w2" }]).log).toEqual([
      "workspaces",
      "switch w1->w2 command",
      "focus H switch",
    ]);
  });

  it("no focus held yet: the first pane on screen is read with the arrival's maximize", (): void => {
    // A group of D (shown) and E first: the arrival maximizes the hidden member E, so E is the first pane on screen.
    const layout: TilingLayoutNode = {
      kind: "split",
      id: "s",
      axis: "horizontal",
      ratio: 0.5,
      first: { kind: "group", id: "G", activeMemberId: "D", members: [leaf("D"), leaf("E")] } as TilingLayoutNode,
      second: leaf("A"),
    };
    const arrival = workspaceSwitchArrival({
      from: "w1",
      remembered: { maximize: "E" },
      layout,
      focus: null,
      focusHeld: false,
      maximize: "Z",
      maximizeEnabled: true,
    });
    expect(arrival).toEqual({ focus: "E", focusReason: "stale", maximize: "E", maximizeReason: "switch" });
  });

  it("a reveal in the workspace on screen moves the focus and pushes no history, as the renderer does", (): void => {
    const { state, log } = run(set, [{ kind: "reveal-tile", tileId: "tb" }]);
    expect(log).toEqual(["focus B input"]);
    expect(state.focusHistory).toEqual(set.focusHistory);
  });

  it("a refusal names its reason", (): void => {
    expect(run(single, [{ kind: "switch-workspace", workspaceId: "w2" }]).log).toEqual([
      "refused switch-workspace no-workspaces",
    ]);
    expect(run(single, [{ kind: "focus-pane", leafId: "ZZ" }]).log).toEqual(["refused focus-pane no-target"]);
    expect(run(set, [{ kind: "switch-workspace", workspaceId: "wZ" }]).log).toEqual([
      "refused switch-workspace no-target",
    ]);
    expect(run(single, [{ kind: "ungroup", groupId: "ZZ" }]).log).toEqual(["refused ungroup no-target"]);
    expect(run(single, [{ kind: "focus-direction", direction: "left" }]).log).toEqual([
      "refused focus-direction rule",
    ]);
    const focusedThere: TilingCommandState = measured({ ...single, domFocusLeafId: "A" });
    expect(run(focusedThere, [{ kind: "focus-pane", leafId: "A" }]).log).toEqual(["refused focus-pane no-change"]);
    // A number that is no pane (four are on screen) or no member of the group (two) names a missing target.
    expect(run(single, [{ kind: "focus-jump", paneNumber: 9 }]).log).toEqual(["refused focus-jump no-target"]);
    expect(run(single, [{ kind: "group-tab-jump", groupId: "G", memberNumber: 9 }]).log).toEqual([
      "refused group-tab-jump no-target",
    ]);
    expect(run(focusedThere, [{ kind: "focus-jump", paneNumber: 1 }]).log).toEqual(["refused focus-jump no-change"]);
    const off: TilingCommandState = measured({ ...single, gates: { ...GATES_ON, maximizeEnabled: false } });
    expect(run(off, [{ kind: "maximize", leafId: "B" }]).log).toEqual(["refused maximize gate"]);
    expect(run(measured({ ...single, folded: true }), [{ kind: "swap-panes", sourceLeafId: "A", targetLeafId: "C" }]).log).toEqual([
      "refused swap-panes folded",
    ]);
  });
});
