/**
 * The command step: the whole state a command asks for, and the reports a host gets for it. Pure, no React.
 *
 * {@link stepTilingCommand} routes a command ({@link routeTilingCommandVerdict}) and applies its step to the state
 * ({@link applyTilingCommandStep}), including the rules a renderer otherwise applies at its next commit: the
 * arrival a switch makes (from each workspace's memory), what the workspace left comes back with, a focus history
 * pruned to the panes in the layout, and the replacement of a focus or maximize that names no pane on screen. So a
 * second command reads the state the first one asked for, with those rules applied once, here.
 *
 * {@link tilingReports} is the difference between two states, in report order, with the step's cause (a diff cannot
 * tell why a focus moved, or how a switch was asked for). An echo host that applies the reports ends at the step's
 * state.
 *
 * @internal No entry exports this module.
 */

import {
  routeTilingCommandVerdict,
  type TilingCommandRefusal,
  type TilingCommandState,
  type TilingCommandStep,
  type TilingCommandVerdict,
  type TilingWorkspaceCommandState,
} from "./command-router";
import { pruneFocusHistory, type FocusHistory } from "./focus-history";
import { diffCollapsedLeaves, findLeafById, layoutWithMaximizedGroupMember, readLeafNodeIds } from "./state";
import type {
  TilingCommand,
  TilingControlledChangeReason,
  TilingLayoutNode,
  TilingMoveModeState,
  TilingPaneCollapsedChangeEvent,
  TilingWorkspaceSwitchVia,
} from "./types";
import {
  staleFocusReplacement,
  workspaceStepMemory,
  workspaceSwitchArrival,
  type TilingSwitchArrival,
  type TilingWorkspaceMemory,
  type TilingWorkspaceMemoryEntry,
} from "./workspace-memory";
import { setWorkspaceLayout, type TilingWorkspace, type TilingWorkspaceSet } from "./workspace-set";

/** How a command was dispatched: a key, the handle (or a control), a swipe. @internal */
export type TilingCommandVia = "key" | "command" | "swipe";

/** Why a step changed what it changed: the part of its reports a diff cannot give. @internal */
export interface TilingStepCause {
  /** The layout changed by an edit of it (its collapse changes are reported), not by a workspace step. */
  readonly layoutEdit: boolean;
  /** Why the focus moved, when it did. */
  readonly focusReason: TilingControlledChangeReason;
  /** Why the maximize changed, when it did. */
  readonly maximizeReason: TilingControlledChangeReason;
  /** How a switch was asked for, when the step switches. */
  readonly switchVia: TilingWorkspaceSwitchVia;
}

/** A command that ran: its step, the state it asks for, and why. @internal */
export interface TilingStepRan {
  readonly ran: true;
  readonly step: TilingCommandStep;
  readonly next: TilingCommandState;
  readonly cause: TilingStepCause;
}

/** A command the router refused, with the reason. @internal */
export interface TilingStepRefused {
  readonly ran: false;
  readonly reason: TilingCommandRefusal;
}

/** What one command does to a state. @internal */
export type TilingStepResult = TilingStepRan | TilingStepRefused;

/** One report to the host, in the order a host gets them. @internal */
export type TilingReport =
  | { readonly kind: "layout"; readonly layout: TilingLayoutNode }
  | { readonly kind: "workspaces"; readonly set: TilingWorkspaceSet }
  | { readonly kind: "collapsed"; readonly event: TilingPaneCollapsedChangeEvent }
  | {
      readonly kind: "switch";
      readonly from: string;
      readonly to: string;
      readonly via: TilingWorkspaceSwitchVia;
    }
  | { readonly kind: "focus"; readonly leafId: string; readonly reason: TilingControlledChangeReason }
  | { readonly kind: "maximize"; readonly leafId: string | null; readonly reason: TilingControlledChangeReason };

/**
 * What `command` does to `state`: the state it asks for and why, or the router's refusal and its reason.
 * @internal
 */
export function stepTilingCommand(
  state: TilingCommandState,
  command: TilingCommand,
  via: TilingCommandVia = "command",
): TilingStepResult {
  const verdict: TilingCommandVerdict = routeTilingCommandVerdict(state, command);
  if (!("step" in verdict)) {
    return { ran: false, reason: verdict.refused };
  }
  const { next, cause } = applyTilingCommandStep(state, verdict.step, via);
  return { ran: true, step: verdict.step, next, cause };
}

/** The layout of the set's active workspace, or `null` for an empty one. */
function activeLayoutOf(set: TilingWorkspaceSet): TilingLayoutNode | null {
  return set.workspaces.find((workspace: TilingWorkspace): boolean => workspace.id === set.activeId)?.layout ?? null;
}

/** The panes on screen: the layout with the maximized pane drawn (a group shows a maximized member). */
function panesOnScreen(layout: TilingLayoutNode, maximize: string | null): ReadonlyArray<string> {
  return readLeafNodeIds(layoutWithMaximizedGroupMember(layout, maximize));
}

/**
 * The state `step` asks for, applied to `state`, and why. Applies the step's fields (move mode, layout, focus with its
 * history, maximize, document focus, the set), then the rules a commit applies:
 *
 * - set mode: a layout edit is the active workspace's layout in the set; a switch remembers what the workspace left
 *   draws, loads the active workspace's layout and applies the arrival rule (its focus and maximize from memory,
 *   reason `switch`); a workspace the set no longer has is forgotten;
 * - the focus history keeps only panes in the layout;
 * - a maximize naming no pane in the layout is restored, and a focus naming no pane on screen moves to the first pane
 *   on screen (reason `stale`).
 *
 * A set step on an empty workspace keeps the layout (the renderer draws none there).
 * @internal
 */
export function applyTilingCommandStep(
  state: TilingCommandState,
  step: TilingCommandStep,
  via: TilingCommandVia = "command",
): { readonly next: TilingCommandState; readonly cause: TilingStepCause } {
  let layout: TilingLayoutNode = state.layout;
  let focus: string | null = state.focusedLeafId;
  let history: FocusHistory = state.focusHistory;
  let maximize: string | null = state.maximizedLeafId;
  let moveMode: TilingMoveModeState | null = state.moveMode;
  let domFocus: string | null = state.domFocusLeafId;
  let workspaces: TilingWorkspaceCommandState | null = state.workspaces;
  let focusReason: TilingControlledChangeReason = "input";
  let maximizeReason: TilingControlledChangeReason = "input";
  let switchVia: TilingWorkspaceSwitchVia = via;
  const maximizeEnabled: boolean = state.gates.maximizeEnabled;

  if (step.moveMode !== undefined) {
    moveMode = step.moveMode;
  }
  if (step.layout !== undefined) {
    layout = step.layout;
    if (workspaces != null) {
      const set: TilingWorkspaceSet = setWorkspaceLayout(workspaces.set, workspaces.set.activeId, layout);
      // The set refuses a broken tree: then the layout stays as the set has it.
      layout = activeLayoutOf(set) ?? layout;
      workspaces = { ...workspaces, set };
    }
  }
  if (step.focus !== undefined) {
    focus = step.focus.leafId;
    history = step.focus.history;
  }
  if (step.maximizedLeafId !== undefined) {
    maximize = step.maximizedLeafId;
  }
  if (step.domFocusLeafId !== undefined) {
    domFocus = step.domFocusLeafId;
  }
  if (step.workspaces !== undefined && workspaces != null) {
    const { current, next: set, rememberFocus, revealed, reveal } = step.workspaces;
    const from: string = current.activeId;
    const switched: boolean = set.activeId !== from;
    if (reveal) {
      switchVia = "reveal";
    }
    const memory: TilingWorkspaceMemory = workspaceStepMemory({
      memory: workspaces.memory ?? new Map<string, TilingWorkspaceMemoryEntry>(),
      from,
      fromLayout: layout,
      switched,
      focus,
      maximize,
      maximizeEnabled,
      rememberFocus,
      revealed,
      workspaceIds: set.workspaces.map((workspace: TilingWorkspace): string => workspace.id),
    });
    if (revealed != null && !switched) {
      // The renderer takes this focus as a report of the set, not as a choice: it pushes no focus history.
      focus = revealed.leafId;
    }
    workspaces = { ...workspaces, set, memory };
    const activeLayout: TilingLayoutNode | null = activeLayoutOf(set);
    if (activeLayout != null) {
      layout = activeLayout;
    }
    if (switched && activeLayout != null) {
      const arrival: TilingSwitchArrival = workspaceSwitchArrival({
        from,
        remembered: memory.get(set.activeId),
        layout,
        focus,
        focusHeld: workspaces.focusHeld !== false,
        maximize,
        maximizeEnabled,
      });
      focus = arrival.focus;
      maximize = arrival.maximize;
      if (arrival.focusReason != null) {
        focusReason = arrival.focusReason;
      }
      if (arrival.maximizeReason != null) {
        maximizeReason = arrival.maximizeReason;
      }
    }
  }

  // The rules a commit applies to what the step left.
  history = pruneFocusHistory(history, readLeafNodeIds(layout));
  const settled: TilingStaleSettle = settleStaleFocusAndMaximize(layout, focus, maximize, maximizeEnabled);
  if (settled.maximize !== maximize) {
    maximize = settled.maximize;
    maximizeReason = "stale";
  }
  if (settled.focus !== focus) {
    focus = settled.focus;
    focusReason = "stale";
  }
  if (workspaces?.focusHeld === false && focus != null && focus !== state.focusedLeafId) {
    // A focus reported is held from now on.
    workspaces = { ...workspaces, focusHeld: true };
  }

  return {
    next: {
      ...state,
      layout,
      focusedLeafId: focus,
      focusHistory: history,
      maximizedLeafId: maximize,
      moveMode,
      domFocusLeafId: domFocus,
      workspaces,
    },
    cause: { layoutEdit: step.layout !== undefined, focusReason, maximizeReason, switchVia },
  };
}

/** A focus and maximize after the stale rules. @internal */
export interface TilingStaleSettle {
  readonly focus: string | null;
  readonly maximize: string | null;
}

/**
 * The stale rules a commit applies: a maximize naming no pane in `layout` is restored, and a focus naming no pane on
 * screen moves to the first pane on screen. Each value is the one given when it is not stale.
 * @internal
 */
export function settleStaleFocusAndMaximize(
  layout: TilingLayoutNode,
  focus: string | null,
  maximize: string | null,
  maximizeEnabled: boolean,
): TilingStaleSettle {
  const nextMaximize: string | null = maximize != null && findLeafById(layout, maximize) == null ? null : maximize;
  const onScreen: ReadonlyArray<string> = panesOnScreen(layout, maximizeEnabled ? nextMaximize : null);
  const nextFocus: string | null =
    focus != null && !onScreen.includes(focus) ? staleFocusReplacement(onScreen, undefined, null) : focus;
  return { focus: nextFocus, maximize: nextMaximize };
}

/**
 * The reports a host gets for going from `before` to `next`, in order: the layout (set mode: the set), the panes
 * whose collapse an edit flipped, the switch, the focus, the maximize. Each is present only when its value differs.
 * @internal
 */
export function tilingReports(
  before: TilingCommandState,
  next: TilingCommandState,
  cause: TilingStepCause,
): ReadonlyArray<TilingReport> {
  const reports: TilingReport[] = [];
  const setBefore: TilingWorkspaceSet | null = before.workspaces?.set ?? null;
  const setNext: TilingWorkspaceSet | null = next.workspaces?.set ?? null;
  if (setBefore != null && setNext != null) {
    if (setNext !== setBefore) {
      reports.push({ kind: "workspaces", set: setNext });
    }
  } else if (next.layout !== before.layout) {
    reports.push({ kind: "layout", layout: next.layout });
  }
  if (cause.layoutEdit) {
    for (const event of diffCollapsedLeaves(before.layout, next.layout)) {
      reports.push({ kind: "collapsed", event });
    }
  }
  if (setBefore != null && setNext != null && setNext.activeId !== setBefore.activeId) {
    reports.push({ kind: "switch", from: setBefore.activeId, to: setNext.activeId, via: cause.switchVia });
  }
  if (next.focusedLeafId != null && next.focusedLeafId !== before.focusedLeafId) {
    reports.push({ kind: "focus", leafId: next.focusedLeafId, reason: cause.focusReason });
  }
  if (next.maximizedLeafId !== before.maximizedLeafId) {
    reports.push({ kind: "maximize", leafId: next.maximizedLeafId, reason: cause.maximizeReason });
  }
  return reports;
}
