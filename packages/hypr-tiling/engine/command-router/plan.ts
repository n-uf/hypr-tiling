import { resolveFocusCurrentOrLast } from "../focus-history";
import { planMultiSelectionGroup, type MultiSelectionGroupPlan } from "../multi-selection";
import { measuredStaticSizing } from "../pane-sizing";
import {
  readNumberedPaneIds,
  resolveCycledPaneId,
  resolveJumpedPaneId,
  resolveMaximizeToggle,
} from "../pane-switching";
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
  readLeafNodeIds,
  removeMemberFromGroup,
  setActiveGroupMember,
  setLeafSizing,
  setSplitLayoutMode,
  setSplitMasterCount,
  setSplitMasterOrientation,
  toggleSplitAxis,
  ungroupNode,
  updateSplitRatio,
  type TilingGrowConstraints,
} from "../state";
import { collectStaticGatedLeafIds } from "../tiling-drag-tree";
import type {
  TilingCommand,
  TilingFocusDirection,
  TilingLayoutNode,
  TilingMoveModeState,
  TilingPaneSizing,
  TilingSplitNode,
} from "../types";
import { aimFor, collapsedChange, commitMoveLayout } from "./helpers";
import { activate, changedLayout, jumpedGroupMemberId, targetGroupId, targetLeaf } from "./targets";
import type { Candidate, TilingCommandSize, TilingCommandState, WorkspaceCommand } from "./types";

const DIRECTIONS: ReadonlyArray<TilingFocusDirection> = ["left", "right", "up", "down"];

/**
 * What each layout command proposes, before the router keeps what changes. `null` = refused on state. The workspace
 * kinds are routed before it.
 */
export function planCommand(
  state: TilingCommandState,
  command: Exclude<TilingCommand, WorkspaceCommand>,
): Candidate | null {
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
    case "fit-to-content": {
      // Only the request: the state holds no `natural` or `grows`, so asking (`canRun`) can't measure a pane.
      return { fitToContent: true };
    }
    case "reset-layout": {
      // A workspace set restores its own seed (`reset-workspace`). A malformed default is refused, as a malformed seed is.
      const { defaultLayout } = state;
      return state.workspaces != null || defaultLayout == null || !isStructurallyValidLayout(defaultLayout)
        ? null
        : { layout: defaultLayout };
    }
    default: {
      const exhaustive: never = command;
      return exhaustive;
    }
  }
}
