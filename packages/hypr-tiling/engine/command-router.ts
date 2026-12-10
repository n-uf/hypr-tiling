/**
 * The command router as a pure function: a renderer's command state and a {@link TilingCommand} in, the change the
 * command makes out, or `null` when it would change nothing. "Can this command run now" is defined from it
 * ({@link canRunTilingCommand}): the router would change something. The renderer takes a snapshot of its state
 * (`readCommandState`), asks the router, and applies the step it returns (its effect step), so a command bar or a key
 * asking first gets exactly the answer the dispatch acts on.
 *
 * A step holds only what changes, as a host or a pane can see it: the layout (compared by structure), the focused
 * pane, the maximized pane, keyboard move mode, the pane holding document focus, the workspace set. Focus history
 * rides along with a focus change and never makes a step on its own.
 *
 * The router refuses, in this order: a command whose capability gate is off ({@link isCommandEnabled}); a move
 * command while the layout is folded; then the command's own state rules (no neighbour, nothing maximized, no move
 * mode, an id that is not in the layout, no workspace seed, a move the one move rule refuses).
 *
 * @internal Its inputs are measured by a mounted renderer (fold, sizes, document focus); the public question is the
 * renderer handle's `canRun`.
 */

import {
  commandRequiredCapability,
  isCommandEnabled,
  isWorkspaceNavigationCommand,
  type TilingCommandGates,
} from "./commands";
import { findLeafByTileId } from "./drag-landing";
import { pushFocusHistory, resolveFocusCurrentOrLast, type FocusHistory } from "./focus-history";
import { layoutCoversExpectedTiles, normalizeLayout } from "./layout-normalize";
import { measuredStaticSizing } from "./pane-sizing";
import {
  directionToPlacement,
  jumpToPaneIndex,
  readNumberedPaneIds,
  resolveCycledPaneId,
  resolveJumpedPaneId,
  resolveMaximizeToggle,
} from "./pane-switching";
import {
  addLeafToGroup,
  adjustSplitMasterCount,
  adjustSplitRatio,
  annexDirection,
  collectSplitNodes,
  cycleActiveGroupMember,
  cycleSplitLayoutMode,
  cycleSplitMasterOrientation,
  findGroupById,
  findGroupContainingLeaf,
  findLeafByDirection,
  findLeafById,
  groupLeaves,
  isStructurallyValidLayout,
  layoutWithMaximizedGroupMember,
  readLeafNodeIds,
  removeMemberFromGroup,
  setActiveGroupMember,
  setLeafCollapsed,
  setLeafSizing,
  setSplitLayoutMode,
  setSplitMasterCount,
  setSplitMasterOrientation,
  toggleSplitAxis,
  ungroupNode,
  updateSplitRatio,
  type TilingGrowConstraints,
} from "./state";
import { planMultiSelectionGroup, type MultiSelectionGroupPlan } from "./multi-selection";
import { collectStaticGatedLeafIds, resolveTilingMove, type TilingKeyboardMove } from "./tiling-drag-tree";
import { expandLeafToFit } from "./expand";
import type {
  TilingCommand,
  TilingFocusDirection,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingMoveModeState,
  TilingMovePlacement,
  TilingMultiSelectionEntry,
  TilingPaneShortEvent,
  TilingPaneSizing,
  TilingSplitNode,
  TilingTileSizingSource,
} from "./types";
import {
  cycleWorkspace,
  layoutsEqual,
  moveLeafToWorkspace,
  queryWorkspaceSet,
  resetWorkspaceLayout,
  resetWorkspaceSet,
  revealTile,
  switchWorkspace,
  type TilingRevealTileResult,
  type TilingWorkspaceSet,
  workspaceSetEquals,
} from "./workspace-set";
import type { TilingWorkspaceMemory } from "./workspace-memory";

/** A width and a height in CSS px. @internal */
export interface TilingCommandSize {
  readonly width: number;
  readonly height: number;
}

/**
 * What the router may measure, read when it asks (lazily: most commands measure nothing). A test passes a pure stub.
 * @internal
 */
export interface TilingCommandMeasure {
  /** A pane's laid-out size in whole px (`set-sizing` pins it), or `null` when it is not measured. */
  readonly paneSize: (leafId: string) => TilingCommandSize | null;
  /** The viewport's measured size (`acquire-space`), or `null` (then the stage size is used). */
  readonly viewport: () => TilingCommandSize | null;
  /** Whether the leaf has a drawn pane that can take document focus (focusing it would move focus). */
  readonly paneFocusable: (leafId: string) => boolean;
}

/** The workspace half of the state: set mode only. @internal */
export interface TilingWorkspaceCommandState {
  /** The set as the host last gave it. */
  readonly set: TilingWorkspaceSet;
  /** The seed the reset commands restore, if the renderer has one. */
  readonly defaults: TilingWorkspaceSet | undefined;
  /** `interaction.workspaces.followMovedLeaf`. */
  readonly followMovedLeaf: boolean;
  /** What each workspace comes back with (absent: nothing remembered). Read by the step a switch makes. */
  readonly memory?: TilingWorkspaceMemory;
  /**
   * A focus is held for the set (the host's, or one the renderer reported). `false` only while focus is uncontrolled
   * and nothing was reported yet: a switch then applies no arrival focus rule (absent: held).
   */
  readonly focusHeld?: boolean;
  /**
   * The tiles the set's active workspace seats: in set mode, the move rule's coverage (`expectedTileIds`) is these,
   * read from the set this handler asked for (absent: the renderer's own).
   */
  readonly activeTileIds?: ReadonlyArray<string>;
}

/** A snapshot of one renderer's command state: everything the router reads. @internal */
export interface TilingCommandState {
  readonly gates: TilingCommandGates;
  /** The layout folds at the measured size: move commands are refused. */
  readonly folded: boolean;
  readonly layout: TilingLayoutNode;
  readonly focusedLeafId: string | null;
  /** The maximized pane as drawn. */
  readonly maximizedLeafId: string | null;
  readonly focusHistory: FocusHistory;
  readonly moveMode: TilingMoveModeState | null;
  /** The pane of this renderer that holds document focus, if any. */
  readonly domFocusLeafId: string | null;
  /** The observed viewport size: the stage of a move and of its reconcile. */
  readonly stage: TilingCommandSize;
  readonly config: TilingLayoutConfig;
  readonly expectedTileIds: ReadonlyArray<string>;
  /** Optional live per-tile minimum/maximum bounding boxes read by expand and move commands. */
  readonly tiles?: TilingTileSizingSource;
  /** The along-axis extent a collapsed pane keeps. */
  readonly collapsedExtentPx: number;
  readonly measure: TilingCommandMeasure;
  /** The workspace half, or `null` in single-layout mode. */
  readonly workspaces: TilingWorkspaceCommandState | null;
  /**
   * The multi-selection (`group-multi-selection` reads it), in selection order; absent: empty. Empty while
   * multi-selection is off.
   */
  readonly multiSelection?: ReadonlyArray<TilingMultiSelectionEntry>;
}

/**
 * What a workspace command changes. The wrapper applies it: the switch transition, `onWorkspacesChange`,
 * `onWorkspaceSwitch`, and the focus a workspace comes back with.
 * @internal
 */
export interface TilingWorkspaceStep {
  /** The set the step was computed from. */
  readonly current: TilingWorkspaceSet;
  /** The next set (the same object when only a reveal's focus changes). */
  readonly next: TilingWorkspaceSet;
  /** A cycle's own direction (wrap-around safe); `null` for every other kind. */
  readonly cycleDirection: "next" | "previous" | null;
  /** The switch was a reveal (`onWorkspaceSwitch` reports `via: "reveal"`). */
  readonly reveal: boolean;
  /** The focus a destination workspace comes back with (a pane moved there and followed). */
  readonly rememberFocus: { readonly workspaceId: string; readonly leafId: string } | null;
  /** The revealed pane: remembered for its workspace when the step switches, else focused now. */
  readonly revealed: { readonly workspaceId: string; readonly leafId: string } | null;
}

/**
 * What a command changes: each field present only when its value differs from the state's. The renderer applies
 * them in this order: move mode, layout, settle, focus, maximize, document focus; a workspace step goes to the
 * set-mode wrapper.
 * @internal
 */
export interface TilingCommandStep {
  readonly moveMode?: TilingMoveModeState | null;
  readonly layout?: TilingLayoutNode;
  /** A move committed: the renderer arms its idle settle. Present only with `layout`. */
  readonly settle?: true;
  /** The new focus, with the focus history it pushes. */
  readonly focus?: { readonly leafId: string; readonly history: FocusHistory };
  readonly maximizedLeafId?: string | null;
  /** The pane that takes document focus. */
  readonly domFocusLeafId?: string;
  readonly workspaces?: TilingWorkspaceStep;
  /** An expand that opened its pane under its least size: the report the renderer passes to `onPaneShort`. Present only with `layout`. */
  readonly paneShort?: TilingPaneShortEvent;
  /**
   * The renderer empties the multi-selection: `group-multi-selection` changed the layout (then present only with
   * `layout`), or `clear-multi-selection` emptied a set that had an entry (then alone).
   */
  readonly clearMultiSelection?: true;
}

/** What an arm proposes before the router keeps only what changes. `undefined` = not touched. */
interface Candidate {
  readonly moveMode?: TilingMoveModeState | null;
  readonly layout?: TilingLayoutNode;
  readonly settle?: true;
  readonly focusLeafId?: string;
  readonly maximizedLeafId?: string | null;
  readonly domFocusLeafId?: string;
  /** An expand that came up short (`applied`: it opened cramped; else it stays collapsed and nothing changes). */
  readonly paneShort?: TilingPaneShortEvent;
  /** The multi-selection is emptied, but only where the step changes the layout. */
  readonly clearMultiSelection?: true;
  /** The multi-selection is emptied on its own: a change exactly when the set has an entry. */
  readonly emptyMultiSelection?: true;
}

type WorkspaceCommand = Extract<
  TilingCommand,
  {
    kind:
      | "switch-workspace"
      | "cycle-workspace"
      | "move-leaf-to-workspace"
      | "reveal-tile"
      | "reset-workspace"
      | "reset-workspaces";
  }
>;

const DIRECTIONS: ReadonlyArray<TilingFocusDirection> = ["left", "right", "up", "down"];

/**
 * Whether `command` would change anything in `state`: exactly when {@link routeTilingCommand} returns a step.
 * @internal
 */
export function canRunTilingCommand(state: TilingCommandState, command: TilingCommand): boolean {
  return routeTilingCommand(state, command) !== null;
}

/**
 * The command router: what `command` changes in `state`, or `null` when it changes nothing. Pure: it reads only its
 * arguments (and the measure port's reads), writes nothing.
 * @internal
 */
export function routeTilingCommand(state: TilingCommandState, command: TilingCommand): TilingCommandStep | null {
  const verdict: TilingCommandVerdict = routeTilingCommandVerdict(state, command);
  return "step" in verdict ? verdict.step : null;
}

/**
 * Why the router refused a command: its capability gate is off (`gate`); a move command while the layout is folded
 * (`folded`); a workspace command in single-layout mode (`no-workspaces`); a pane, split, group, workspace or tile
 * the command names that the state does not have, or a jump number that is no pane or group member (`no-target`);
 * the command's own state rules (`rule`: no neighbour, nothing maximized, a move the move rule refuses, a workspace
 * command that changes nothing); a proposal equal to the state (`no-change`); or an expand whose pane would get no
 * more than its title bar, so it stays collapsed (`fit`, with the report for `onPaneShort`).
 * @internal
 */
export type TilingCommandRefusal = "gate" | "folded" | "no-workspaces" | "no-target" | "rule" | "no-change" | "fit";

/** The router's answer with its reason: the step a command makes, or why it makes none. @internal */
export type TilingCommandVerdict =
  | { readonly step: TilingCommandStep }
  | { readonly refused: Exclude<TilingCommandRefusal, "fit"> }
  | { readonly refused: "fit"; readonly paneShort: TilingPaneShortEvent };

/**
 * {@link routeTilingCommand} with the reason of a refusal: the same step, or why there is none.
 * @internal
 */
export function routeTilingCommandVerdict(state: TilingCommandState, command: TilingCommand): TilingCommandVerdict {
  if (!isCommandEnabled(command, state.gates)) {
    return { refused: "gate" };
  }
  // A folded layout refuses every move command (a keyboard move has no rule for a spine yet); the drag reads the
  // layout as drawn, rails included, and takes a drop on a pane drawn open.
  if (state.folded && commandRequiredCapability(command) === "rearrangeEnabled") {
    return { refused: "folded" };
  }
  if (isWorkspaceNavigationCommand(command)) {
    if (state.workspaces == null) {
      return { refused: "no-workspaces" };
    }
    const workspaces: TilingWorkspaceStep | null = routeWorkspaceCommand(
      state.workspaces,
      state.focusedLeafId,
      command,
      state.maximizedLeafId,
    );
    return workspaces == null ? { refused: refusalFor(state, command, "rule") } : { step: { workspaces } };
  }
  const candidate: Candidate | null = planCommand(state, command);
  if (candidate == null) {
    return { refused: refusalFor(state, command, "rule") };
  }
  const step: TilingCommandStep | null = keepChanges(state, candidate);
  if (step == null) {
    // An expand that stays collapsed for want of room changes nothing, and says why.
    return candidate.paneShort != null && !candidate.paneShort.applied
      ? { refused: "fit", paneShort: candidate.paneShort }
      : { refused: refusalFor(state, command, "no-change") };
  }
  return { step };
}

/**
 * The reason of a refusal the command's rules made: `no-target` when the command names something the state does not
 * have, else `reason`. Only names a refusal; it never refuses a command that runs.
 */
function refusalFor(
  state: TilingCommandState,
  command: TilingCommand,
  reason: "rule" | "no-change",
): "no-target" | "rule" | "no-change" {
  return namesMissingTarget(state, command) ? "no-target" : reason;
}

/** Whether `command` names a pane, split, group, workspace or tile that `state` does not have. */
function namesMissingTarget(state: TilingCommandState, command: TilingCommand): boolean {
  const fields: Readonly<Record<string, unknown>> = command as unknown as Readonly<Record<string, unknown>>;
  const set: TilingWorkspaceSet | null = state.workspaces?.set ?? null;
  if (isWorkspaceNavigationCommand(command)) {
    if (set == null) {
      return false;
    }
    const workspaceId: unknown = fields.workspaceId;
    if (typeof workspaceId === "string" && !set.workspaces.some((workspace): boolean => workspace.id === workspaceId)) {
      return true;
    }
    const index: unknown = fields.index;
    if (typeof index === "number" && set.workspaces[index - 1] == null) {
      return true;
    }
    const leafId: unknown = fields.leafId;
    if (
      typeof leafId === "string" &&
      !set.workspaces.some((workspace): boolean => workspace.layout != null && findLeafById(workspace.layout, leafId) != null)
    ) {
      return true;
    }
    const tileId: unknown = fields.tileId;
    return (
      typeof tileId === "string" &&
      !set.workspaces.some(
        (workspace): boolean => workspace.layout != null && findLeafByTileId(workspace.layout, tileId) != null,
      )
    );
  }
  const layout: TilingLayoutNode = state.layout;
  const leafIds: ReadonlyArray<unknown> = [
    fields.leafId,
    fields.sourceLeafId,
    fields.targetLeafId,
    fields.memberId,
    fields.hostLeafId,
    ...(Array.isArray(fields.leafIds) ? (fields.leafIds as ReadonlyArray<unknown>) : []),
  ];
  if (leafIds.some((id: unknown): boolean => typeof id === "string" && findLeafById(layout, id) == null)) {
    return true;
  }
  const splitId: unknown = fields.splitId;
  if (
    typeof splitId === "string" &&
    !collectSplitNodes(layout).some((split: TilingSplitNode): boolean => split.id === splitId)
  ) {
    return true;
  }
  const groupId: unknown = fields.groupId;
  if (typeof groupId === "string" && findGroupById(layout, groupId) == null) {
    return true;
  }
  // A jump number that is no pane or member: the slots the planner counts (a group is one pane), and the members of
  // the group the command targets (the focused one when it names none). No group to jump in is no missing number.
  if (command.kind === "focus-jump") {
    return resolveJumpedPaneId(layout, state.maximizedLeafId, command.paneNumber) == null;
  }
  if (command.kind === "group-tab-jump") {
    const targetId: string | null = targetGroupId(state, command.groupId);
    const group: TilingGroupNode | null = targetId != null ? findGroupById(layout, targetId) : null;
    return group != null && jumpedGroupMemberId(group, command.memberNumber) == null;
  }
  return false;
}

/** The id of the member that `memberNumber` (1-based) names in `group`, or `null` when it is no member. */
function jumpedGroupMemberId(group: TilingGroupNode, memberNumber: number): string | null {
  const index: number | null = jumpToPaneIndex(memberNumber, group.members.length);
  return index == null ? null : group.members[index].id;
}

/**
 * The workspace half of the router: what a workspace command changes in the set, or `null` when it changes nothing
 * (an unknown workspace, a move the set refuses, no seed for a reset, a reveal of the pane already focused there or
 * of one the workspace on screen does not draw). `maximizedLeafId` is the pane maximized on screen, if any. The
 * capability gate is the caller's.
 * @internal
 */
export function routeWorkspaceCommand(
  state: TilingWorkspaceCommandState,
  focusedLeafId: string | null,
  command: WorkspaceCommand,
  maximizedLeafId: string | null = null,
): TilingWorkspaceStep | null {
  const current: TilingWorkspaceSet = state.set;
  let next: TilingWorkspaceSet = current;
  let rememberFocus: TilingWorkspaceStep["rememberFocus"] = null;
  let revealed: TilingWorkspaceStep["revealed"] = null;
  switch (command.kind) {
    case "switch-workspace": {
      const workspaceId: string | undefined =
        "index" in command ? current.workspaces[command.index - 1]?.id : command.workspaceId;
      if (workspaceId == null) {
        return null;
      }
      next = switchWorkspace(current, workspaceId);
      break;
    }
    case "cycle-workspace": {
      next = cycleWorkspace(current, command.direction);
      break;
    }
    case "move-leaf-to-workspace": {
      const leafId: string | null = command.leafId ?? focusedLeafId;
      if (leafId == null) {
        return null;
      }
      const targetId: string | null =
        "workspaceId" in command
          ? command.workspaceId
          : queryWorkspaceSet(current).neighbour(current.activeId, command.direction);
      if (targetId == null) {
        return null;
      }
      const moved: TilingWorkspaceSet = moveLeafToWorkspace(current, leafId, targetId, command.placement);
      // A move into the workspace that already holds the pane changes nothing.
      if (workspaceSetEquals(moved, current)) {
        return null;
      }
      const follow: boolean = command.follow ?? state.followMovedLeaf;
      next = follow ? switchWorkspace(moved, targetId) : moved;
      if (follow) {
        rememberFocus = { workspaceId: targetId, leafId };
      }
      break;
    }
    case "reveal-tile": {
      // `revealTile` prefers the active workspace when it shows the tile, else the first in tab order; it activates
      // a grouped member's tab.
      const result: TilingRevealTileResult | null = revealTile(current, command.tileId, current.activeId);
      if (result == null) {
        return null;
      }
      next = result.set;
      revealed = { workspaceId: result.workspaceId, leafId: result.leafId };
      break;
    }
    case "reset-workspace": {
      if (state.defaults == null) {
        return null;
      }
      next = resetWorkspaceLayout(current, state.defaults, command.workspaceId ?? current.activeId);
      break;
    }
    case "reset-workspaces": {
      if (state.defaults == null) {
        return null;
      }
      next = resetWorkspaceSet(current, state.defaults);
      break;
    }
  }
  // A reveal in the workspace on screen only moves focus: it moves nothing where focus is there already, or where
  // the pane is not drawn (a group shows its maximized member instead), as focus there is handed straight back.
  const sameWorkspace: boolean = revealed != null && current.activeId === revealed.workspaceId;
  const revealedLayout: TilingLayoutNode | null | undefined = next.workspaces.find(
    (workspace): boolean => workspace.id === next.activeId,
  )?.layout;
  const revealMovesFocus: boolean =
    revealed != null &&
    (!sameWorkspace ||
      (focusedLeafId !== revealed.leafId &&
        revealedLayout != null &&
        readLeafNodeIds(layoutWithMaximizedGroupMember(revealedLayout, maximizedLeafId)).includes(revealed.leafId)));
  // Compared by structure: a set equal to the current one is the current one (no `onWorkspacesChange`).
  const setChanged: boolean = !workspaceSetEquals(next, current);
  if (!setChanged && !revealMovesFocus) {
    return null;
  }
  return {
    current,
    next: setChanged ? next : current,
    cycleDirection: command.kind === "cycle-workspace" ? command.direction : null,
    reveal: command.kind === "reveal-tile",
    rememberFocus,
    revealed,
  };
}

/** Keep only what differs from `state`; an empty result is "no change". */
function keepChanges(state: TilingCommandState, candidate: Candidate): TilingCommandStep | null {
  const layout: TilingLayoutNode | undefined =
    candidate.layout != null && !layoutsEqual(candidate.layout, state.layout) ? candidate.layout : undefined;
  const moveMode: TilingMoveModeState | null | undefined =
    candidate.moveMode !== undefined && !sameMoveMode(candidate.moveMode, state.moveMode)
      ? candidate.moveMode
      : undefined;
  // Focus and maximize follow their capabilities: with focus off nothing takes focus, with maximize off nothing is
  // maximized (pane switching then moves only a maximized pane, and with both off it moves nothing).
  const maximizedLeafId: string | null | undefined =
    candidate.maximizedLeafId !== undefined &&
    state.gates.maximizeEnabled &&
    candidate.maximizedLeafId !== state.maximizedLeafId
      ? candidate.maximizedLeafId
      : undefined;
  // Focus rests only on a pane drawn after the step (a group's hidden member is not, unless it is maximized): the
  // renderer hands focus on an undrawn pane straight back, so such a move changes nothing.
  const drawnAfter: ReadonlyArray<string> = readLeafNodeIds(
    layoutWithMaximizedGroupMember(
      layout ?? state.layout,
      maximizedLeafId !== undefined ? maximizedLeafId : state.maximizedLeafId,
    ),
  );
  const focusLeafId: string | undefined =
    candidate.focusLeafId != null &&
    state.gates.focusEnabled &&
    candidate.focusLeafId !== state.focusedLeafId &&
    drawnAfter.includes(candidate.focusLeafId)
      ? candidate.focusLeafId
      : undefined;
  const domFocusLeafId: string | undefined =
    candidate.domFocusLeafId != null &&
    candidate.domFocusLeafId !== state.domFocusLeafId &&
    state.measure.paneFocusable(candidate.domFocusLeafId)
      ? candidate.domFocusLeafId
      : undefined;
  // The multi-selection is cleared only when the tree changed.
  const clearMultiSelection: boolean = candidate.clearMultiSelection === true && layout !== undefined;
  // Emptied on its own: a change only where the set has an entry.
  const emptiesSet: boolean = candidate.emptyMultiSelection === true && (state.multiSelection?.length ?? 0) > 0;
  if (
    layout === undefined &&
    moveMode === undefined &&
    focusLeafId === undefined &&
    maximizedLeafId === undefined &&
    domFocusLeafId === undefined &&
    !clearMultiSelection &&
    !emptiesSet
  ) {
    return null;
  }
  return {
    ...(moveMode !== undefined ? { moveMode } : {}),
    ...(layout !== undefined ? { layout } : {}),
    ...(layout !== undefined && candidate.settle === true ? { settle: true as const } : {}),
    ...(focusLeafId !== undefined
      ? { focus: { leafId: focusLeafId, history: pushFocusHistory(state.focusHistory, focusLeafId) } }
      : {}),
    ...(maximizedLeafId !== undefined ? { maximizedLeafId } : {}),
    ...(domFocusLeafId !== undefined ? { domFocusLeafId } : {}),
    ...(layout !== undefined && candidate.paneShort?.applied === true ? { paneShort: candidate.paneShort } : {}),
    ...(clearMultiSelection || emptiesSet ? { clearMultiSelection: true as const } : {}),
  };
}

function sameMoveMode(a: TilingMoveModeState | null, b: TilingMoveModeState | null): boolean {
  if (a === b) {
    return true;
  }
  return (
    a != null &&
    b != null &&
    a.sourceLeafId === b.sourceLeafId &&
    a.targetLeafId === b.targetLeafId &&
    a.placement === b.placement
  );
}

/** Focus a pane and, while a pane is maximized, maximize it instead: how cycle, jump and tabs meet maximize. */
function activate(state: TilingCommandState, leafId: string): Candidate {
  return state.maximizedLeafId != null ? { focusLeafId: leafId, maximizedLeafId: leafId } : { focusLeafId: leafId };
}

/** `next` when it is a different tree, else `null`: for arms whose follow-up needs a real edit. */
function changedLayout(state: TilingCommandState, next: TilingLayoutNode): TilingLayoutNode | null {
  return layoutsEqual(next, state.layout) ? null : next;
}

/**
 * `layout` with the leaf `id` collapsed or expanded. An expand on a measured stage draws the stored layout with the
 * pane open (`expandLeafToFit`, placement's `layOutExpand`): nothing is taken or written, except where the stored
 * layout gives the pane no more than its title bar; there it opens at its least size as far as the others can spare,
 * or, with nothing to spare, stays collapsed (`layout` comes back as it was: nothing changes). Where it opens under its
 * least size or stays collapsed, the candidate carries the report for `onPaneShort`.
 */
function collapsedChange(
  state: TilingCommandState,
  layout: TilingLayoutNode,
  id: string,
  collapsed: boolean,
): Candidate | null {
  // A tab-group member cannot collapse or expand independently: refuse before touching the tree.
  if (findGroupContainingLeaf(layout, id) != null) {
    return null;
  }
  const stage: TilingCommandSize = state.measure.viewport() ?? state.stage;
  if (collapsed || findLeafById(layout, id)?.collapsed !== true || !(stage.width > 0 && stage.height > 0)) {
    return { layout: setLeafCollapsed(layout, id, collapsed, state.collapsedExtentPx) };
  }
  const { layout: next, short } = expandLeafToFit(
    layout,
    id,
    { x: 0, y: 0, width: stage.width, height: stage.height },
    state.config,
    state.collapsedExtentPx,
    state.tiles,
  );
  if (short == null) {
    return { layout: next };
  }
  return { layout: next, paneShort: { cause: "expand", leafId: id, applied: findLeafById(next, id)?.collapsed !== true, short } };
}

/** The leaf a command targets: its own id, or the focused pane; `null` when that is not a leaf of the layout. */
function targetLeaf(state: TilingCommandState, leafId: string | undefined): string | null {
  const id: string | null = leafId ?? state.focusedLeafId;
  return id != null && findLeafById(state.layout, id) != null ? id : null;
}

/**
 * The one move rule: the tree a drag of the same subject to the same place commits, reconciled as a drop's commit is,
 * or `null` where that drag is refused (under the minimum, a still pane, no room) or the tree would be broken.
 */
function commitMoveLayout(state: TilingCommandState, move: TilingKeyboardMove): TilingLayoutNode | null {
  const moved: TilingLayoutNode | null = resolveTilingMove({
    layout: state.layout,
    move,
    container: state.stage,
    config: state.config,
    ...(state.tiles != null ? { tiles: state.tiles } : {}),
  }).layout;
  const expectedTileIds: ReadonlyArray<string> = state.expectedTileIds;
  if (
    moved == null ||
    !isStructurallyValidLayout(moved) ||
    (expectedTileIds.length > 0 && !layoutCoversExpectedTiles(moved, expectedTileIds))
  ) {
    return null;
  }
  return normalizeLayout(moved, {
    containerWidthPx: state.stage.width,
    containerHeightPx: state.stage.height,
    config: state.config,
    expectedTileIds,
    ...(state.tiles != null ? { tiles: state.tiles } : {}),
  });
}

/** Whether the move rule accepts moving `sourceLeafId` toward `direction` (move mode's aim). */
function aimFor(
  state: TilingCommandState,
  sourceLeafId: string,
  direction: TilingFocusDirection,
): { readonly targetLeafId: string; readonly placement: TilingMovePlacement } | null {
  const targetLeafId: string | null = findLeafByDirection(state.layout, sourceLeafId, direction);
  if (targetLeafId == null) {
    return null;
  }
  const placement: TilingMovePlacement = directionToPlacement(direction);
  const verdict = resolveTilingMove({
    layout: state.layout,
    move: { kind: "move-mode", sourceLeafId, targetLeafId, placement },
    container: state.stage,
    config: state.config,
    ...(state.tiles != null ? { tiles: state.tiles } : {}),
  });
  return verdict.refusal != null ? null : { targetLeafId, placement };
}

/** The group a group command targets: its own id, or the focused pane's group. */
function targetGroupId(state: TilingCommandState, groupId: string | undefined): string | null {
  if (groupId != null) {
    return groupId;
  }
  return state.focusedLeafId != null ? (findGroupContainingLeaf(state.layout, state.focusedLeafId)?.id ?? null) : null;
}

/** What each layout command proposes, before the router keeps what changes. `null` = refused on state. */
function planCommand(state: TilingCommandState, command: TilingCommand): Candidate | null {
  const layout: TilingLayoutNode = state.layout;
  switch (command.kind) {
    case "focus-pane": {
      if (findLeafById(layout, command.leafId) == null) {
        return null;
      }
      return { ...activate(state, command.leafId), domFocusLeafId: command.leafId };
    }
    case "focus-direction": {
      if (state.focusedLeafId == null) {
        return null;
      }
      const next: string | null = findLeafByDirection(layout, state.focusedLeafId, command.direction);
      return next == null ? null : { focusLeafId: next, domFocusLeafId: next };
    }
    // Pane numbers count slots: a group is one pane, and its pane is the maximized member when the maximize is in it.
    case "focus-cycle": {
      const numbered: ReadonlyArray<string> = readNumberedPaneIds(layout, state.maximizedLeafId);
      const next: string | null = resolveCycledPaneId(numbered, state.focusedLeafId, command.direction);
      return next == null ? null : activate(state, next);
    }
    case "focus-jump": {
      const next: string | null = resolveJumpedPaneId(layout, state.maximizedLeafId, command.paneNumber);
      return next == null ? null : activate(state, next);
    }
    case "focus-current-or-last": {
      const target: string | null = resolveFocusCurrentOrLast(state.focusHistory, state.focusedLeafId);
      if (target == null || findLeafById(layout, target) == null) {
        return null;
      }
      return { ...activate(state, target), domFocusLeafId: target };
    }
    case "toggle-maximize": {
      const id: string | null = targetLeaf(state, command.leafId);
      return id == null ? null : { maximizedLeafId: resolveMaximizeToggle(state.maximizedLeafId, id) };
    }
    case "maximize": {
      const id: string | null = targetLeaf(state, command.leafId);
      return id == null ? null : { maximizedLeafId: id };
    }
    case "restore": {
      return state.maximizedLeafId == null ? null : { maximizedLeafId: null };
    }
    case "enter-move-mode": {
      const id: string | null = targetLeaf(state, command.leafId);
      // A still pane never lifts; a pane with nowhere the move rule accepts has no move to make; a pane not on
      // screen (a group's hidden member, any pane but the maximized one) has nothing to lift, as no drag could.
      const onScreen: boolean =
        state.maximizedLeafId != null ? id === state.maximizedLeafId : id != null && readLeafNodeIds(layout).includes(id);
      if (id == null || !onScreen || collectStaticGatedLeafIds(layout).has(id)) {
        return null;
      }
      if (!DIRECTIONS.some((direction: TilingFocusDirection): boolean => aimFor(state, id, direction) != null)) {
        return null;
      }
      return { moveMode: { sourceLeafId: id, targetLeafId: null, placement: null } };
    }
    case "move-aim": {
      const current: TilingMoveModeState | null = state.moveMode;
      if (current == null) {
        return null;
      }
      // An aim never points where the move rule refuses.
      const aim = aimFor(state, current.sourceLeafId, command.direction);
      return aim == null ? null : { moveMode: { ...current, ...aim } };
    }
    case "commit-move-mode": {
      const current: TilingMoveModeState | null = state.moveMode;
      if (current == null) {
        return null;
      }
      if (current.targetLeafId == null || current.placement == null) {
        return { moveMode: null };
      }
      // A pane in a tab group moves the whole group, as its title bar drags it. A commit the rule refuses (the
      // layout changed since the aim) leaves move mode without a change, as a drag released there does.
      const moved: TilingLayoutNode | null = commitMoveLayout(state, {
        kind: "move-mode",
        sourceLeafId: current.sourceLeafId,
        targetLeafId: current.targetLeafId,
        placement: current.placement,
      });
      return moved == null
        ? { moveMode: null }
        : { moveMode: null, layout: moved, settle: true, focusLeafId: current.sourceLeafId };
    }
    case "cancel-move-mode": {
      return state.moveMode == null ? null : { moveMode: null };
    }
    case "swap-panes": {
      // The one move rule: refused (no effect) where a drag would be.
      const moved: TilingLayoutNode | null = commitMoveLayout(state, {
        kind: "swap-panes",
        sourceLeafId: command.sourceLeafId,
        targetLeafId: command.targetLeafId,
      });
      return moved == null ? null : { layout: moved, settle: true };
    }
    case "insert-adjacent": {
      const moved: TilingLayoutNode | null = commitMoveLayout(state, {
        kind: "insert-adjacent",
        sourceLeafId: command.sourceLeafId,
        targetLeafId: command.targetLeafId,
        placement: command.placement,
      });
      if (moved == null || changedLayout(state, moved) == null) {
        return null;
      }
      return { layout: moved, settle: true, focusLeafId: command.sourceLeafId };
    }
    case "acquire-space": {
      const id: string | null = targetLeaf(state, command.leafId);
      if (id == null) {
        return null;
      }
      // The arrows claim the whole vector to the edge, evicting and re-seeding the panes there (`annexDirection`).
      const viewport: TilingCommandSize = state.measure.viewport() ?? state.stage;
      const horizontal: boolean = command.direction === "left" || command.direction === "right";
      const along: number = horizontal ? viewport.width : viewport.height;
      const across: number = horizontal ? viewport.height : viewport.width;
      const constraints: TilingGrowConstraints = {
        containerSizePx: along > 0 ? along : 1,
        gapPx: state.config.gapPx,
        minPaneSizePx: state.config.minPaneSizePx,
        crossSizePx: across > 0 ? across : 1,
      };
      return { layout: annexDirection(layout, id, command.direction, constraints) };
    }
    case "set-sizing": {
      const id: string | null = targetLeaf(state, command.leafId);
      if (id == null) {
        return null;
      }
      if (command.mode === "flexible") {
        return { layout: setLeafSizing(layout, id, undefined) };
      }
      // A missing or empty measurement never pins a zero extent: the pane stays as it is.
      const size: TilingCommandSize | null = state.measure.paneSize(id);
      const sizing: TilingPaneSizing | undefined =
        size == null ? undefined : measuredStaticSizing(command.mode, size.width, size.height);
      return sizing == null ? null : { layout: setLeafSizing(layout, id, sizing) };
    }
    case "toggle-collapse": {
      const id: string | null = targetLeaf(state, command.leafId);
      return id == null ? null : collapsedChange(state, layout, id, findLeafById(layout, id)?.collapsed !== true);
    }
    case "set-collapsed": {
      const id: string | null = targetLeaf(state, command.leafId);
      return id == null ? null : collapsedChange(state, layout, id, command.collapsed);
    }
    case "set-split-ratio": {
      return { layout: updateSplitRatio(layout, command.splitId, command.ratio) };
    }
    case "toggle-split-axis": {
      return { layout: toggleSplitAxis(layout, command.splitId) };
    }
    case "set-layout-mode":
    case "cycle-layout-mode":
    case "set-master-count":
    case "adjust-master-count":
    case "set-master-orientation":
    case "cycle-master-orientation":
    case "adjust-master-ratio": {
      // `splitId` left out targets the ROOT split (the workspace-level layout selector); a single leaf has none.
      const splitId: string | null = command.splitId ?? (layout.kind === "split" ? layout.id : null);
      if (splitId == null) {
        return null;
      }
      switch (command.kind) {
        case "set-layout-mode":
          return { layout: setSplitLayoutMode(layout, splitId, command.mode) };
        case "cycle-layout-mode":
          return { layout: cycleSplitLayoutMode(layout, splitId) };
        case "set-master-count":
          return { layout: setSplitMasterCount(layout, splitId, command.count) };
        case "adjust-master-count":
          return { layout: adjustSplitMasterCount(layout, splitId, command.delta) };
        case "set-master-orientation":
          return { layout: setSplitMasterOrientation(layout, splitId, command.orientation) };
        case "cycle-master-orientation": {
          // Cycling the master side of a split that is not in master mode turns master mode on first.
          const target: TilingSplitNode | undefined = collectSplitNodes(layout).find(
            (split: TilingSplitNode): boolean => split.id === splitId,
          );
          const working: TilingLayoutNode =
            target != null && (target.layoutMode ?? "dwindle") !== "master"
              ? setSplitLayoutMode(layout, splitId, "master")
              : layout;
          return { layout: cycleSplitMasterOrientation(working, splitId) };
        }
        case "adjust-master-ratio":
          return { layout: adjustSplitRatio(layout, splitId, command.delta) };
      }
      return null;
    }
    case "group-leaves": {
      return { layout: groupLeaves(layout, command.leafIds, { hostLeafId: command.hostLeafId }) };
    }
    case "group-multi-selection": {
      // The set's own rule (`multi-selection.ts`): a new group, panes added to the one group, or nothing. The set is
      // emptied only with a layout change (`keepChanges`).
      const plan: MultiSelectionGroupPlan | null = planMultiSelectionGroup(layout, state.multiSelection ?? [], {
        host: command.host ?? null,
        focusedLeafId: state.focusedLeafId,
      });
      return {
        ...(plan != null ? { layout: plan.layout } : {}),
        ...(plan?.focusLeafId != null ? { focusLeafId: plan.focusLeafId } : {}),
        clearMultiSelection: true,
      };
    }
    case "clear-multi-selection": {
      // Only the set: no layout, focus or undo step. A change exactly when it has an entry (`keepChanges`).
      return { emptyMultiSelection: true };
    }
    case "toggle-group": {
      // The focused (or given) pane: grouped → ungroup; else group it with its reading-order neighbour (the
      // Hyprland `togglegroup` ergonomic).
      const leafId: string | null = command.leafId ?? state.focusedLeafId;
      if (leafId == null) {
        return null;
      }
      const existing = findGroupContainingLeaf(layout, leafId);
      if (existing != null) {
        return { layout: ungroupNode(layout, existing.id) };
      }
      const outerIds: ReadonlyArray<string> = readLeafNodeIds(layout);
      const index: number = outerIds.indexOf(leafId);
      if (index === -1 || outerIds.length < 2) {
        return null;
      }
      const neighbourId: string = index + 1 < outerIds.length ? outerIds[index + 1] : outerIds[index - 1];
      return { layout: groupLeaves(layout, [leafId, neighbourId]) };
    }
    case "ungroup": {
      const groupId: string | null = targetGroupId(state, command.groupId);
      return groupId == null ? null : { layout: ungroupNode(layout, groupId) };
    }
    case "add-to-group": {
      return { layout: addLeafToGroup(layout, command.groupId, command.sourceLeafId) };
    }
    case "remove-from-group": {
      const next: TilingLayoutNode | null = changedLayout(
        state,
        removeMemberFromGroup(layout, command.groupId, command.memberId),
      );
      return next == null ? null : { layout: next, ...activate(state, command.memberId) };
    }
    case "group-tab-cycle": {
      const groupId: string | null = targetGroupId(state, command.groupId);
      if (groupId == null) {
        return null;
      }
      const next: TilingLayoutNode | null = changedLayout(
        state,
        cycleActiveGroupMember(layout, groupId, command.direction),
      );
      if (next == null) {
        return null;
      }
      const cycled = findGroupById(next, groupId);
      return cycled != null ? { layout: next, ...activate(state, cycled.activeMemberId) } : { layout: next };
    }
    case "group-tab-jump": {
      const groupId: string | null = targetGroupId(state, command.groupId);
      const group = groupId != null ? findGroupById(layout, groupId) : null;
      if (groupId == null || group == null) {
        return null;
      }
      const memberId: string | null = jumpedGroupMemberId(group, command.memberNumber);
      if (memberId == null) {
        return null;
      }
      const next: TilingLayoutNode | null = changedLayout(state, setActiveGroupMember(layout, groupId, memberId));
      return next == null ? null : { layout: next, ...activate(state, memberId) };
    }
    default:
      // The workspace kinds are routed before this switch.
      return null;
  }
}
