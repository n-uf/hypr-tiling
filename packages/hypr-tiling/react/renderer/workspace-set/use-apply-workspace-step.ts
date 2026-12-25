import * as React from "react";
import type { TilingWorkspaceStep } from "../../../engine/command-router";
import { settleStaleFocusAndMaximize, type TilingStaleSettle } from "../../../engine/command-step";
import type { TilingLiftRecord } from "../../../engine/maximize-lift";
import {
  type TilingSwitchArrival,
  type TilingWorkspaceMemory,
  type TilingWorkspaceMemoryEntry,
  workspaceStepMemory,
  workspaceSwitchArrival,
} from "../../../engine/workspace-memory";
import { activeWorkspace, type TilingWorkspace, type TilingWorkspaceSet } from "../../../engine/workspace-set";
import type { TilingControlledChangeReason, TilingLayoutNode, TilingWorkspaceSwitchVia } from "../../types";
import { workspaceSwitchDirection } from "../../workspace-swipe-stage";
import type {
  TilingStaleReported,
  TilingWorkspaceMovedLeaves,
  TilingWorkspaceStepVia,
} from "../inner-renderer-props";
import type { RoutedWorkspaceSwitch } from "./set-props";
import type { WorkspaceSetWiring } from "./set-wiring";

/** Applies a workspace step; returns the maximize a carried step lifted (`null`: none). */
export type ApplyWorkspaceStep = (
  step: TilingWorkspaceStep,
  via: TilingWorkspaceStepVia,
  moved?: TilingWorkspaceMovedLeaves | null,
  carried?: boolean,
) => string | null;

export function useApplyWorkspaceStep({ memory: setMemory, requests, reads, reports, emitSwitch }: WorkspaceSetWiring): ApplyWorkspaceStep {
  const { liftRecordRef, routedSwitchRef, stepStaleRef, rememberFocus } = setMemory;
  const { requestedState, onMoveLeafRef, onWorkspaceSwitchRef } = requests;
  const { maximizeEnabledRef, emitSet, readFocus, readMaximize, readMemory } = reads;
  const { handleFocusedLeafChange, handleMaximizedLeafChange } = reports;
  // The workspace effect step: what the router decided, applied against the
  // set this handler asked for. Every value is requested before the first
  // report (the set, the memory, the active layout, the arrival's focus and
  // maximize), so a later command, or one the host dispatches from a report,
  // builds on the whole step. Then the reports, in the order one per commit
  // gives them: the set, the switch, the focus, the maximize. The arrival is
  // the commit's own rule (`workspaceSwitchArrival`), applied here once; the
  // commit of this set reports it no more. A switch made while a held pane's
  // drag lifts the maximize leaves the workspace with what it had (a lift is
  // never remembered). A carried step (`carried`: a spring-loaded tab carries
  // the held pane in) lifts the arrival's maximize in the same step: only the
  // net change is reported, and the lifted pane is returned for the rearm.
  const applyWorkspaceStep = React.useCallback(
    (
      step: TilingWorkspaceStep,
      via: TilingWorkspaceStepVia,
      moved: TilingWorkspaceMovedLeaves | null = null,
      carried: boolean = false,
    ): string | null => {
      const current: TilingWorkspaceSet = step.current;
      const next: TilingWorkspaceSet = step.next;
      const from: string = current.activeId;
      const switched: boolean = next.activeId !== from;
      const switchVia: TilingWorkspaceSwitchVia = step.reveal ? "reveal" : via;
      const maximizeEnabled: boolean = maximizeEnabledRef.current;
      const heldFocus: string | null | undefined = readFocus();
      const focus: string | null = heldFocus ?? null;
      const maximize: string | null = readMaximize();
      const lift: TilingLiftRecord | null = liftRecordRef.current;
      const memory: TilingWorkspaceMemory = workspaceStepMemory({
        memory: readMemory(),
        from,
        fromLayout: activeWorkspace(current)?.layout ?? null,
        switched,
        focus,
        maximize,
        maximizeEnabled,
        rememberFocus: step.rememberFocus,
        revealed: step.revealed,
        workspaceIds: next.workspaces.map((workspace: TilingWorkspace): string => workspace.id),
        liftedMaximize: lift?.workspaceId === from ? lift.leafId : null,
        fromLayoutAfter: next.workspaces.find((workspace: TilingWorkspace): boolean => workspace.id === from)?.layout ?? null,
      });
      let carriedLift: string | null = null;
      const layoutOfNext: TilingLayoutNode | null = activeWorkspace(next)?.layout ?? null;
      let nextFocus: string | null = focus;
      let focusReason: TilingControlledChangeReason = "input";
      let nextMaximize: string | null = maximize;
      let maximizeReason: TilingControlledChangeReason = "input";
      // The stale values this step reports in the workspace on screen (no switch).
      let staleFocus: TilingStaleReported["focus"];
      let staleMaximize: string | undefined;
      if (switched && layoutOfNext != null) {
        const arrival: TilingSwitchArrival = workspaceSwitchArrival({
          from,
          remembered: memory.get(next.activeId),
          layout: layoutOfNext,
          focus,
          focusHeld: heldFocus !== undefined,
          maximize,
          maximizeEnabled,
          carried,
        });
        nextFocus = arrival.focus;
        focusReason = arrival.focusReason ?? focusReason;
        nextMaximize = arrival.maximize;
        maximizeReason = arrival.maximizeReason ?? maximizeReason;
        carriedLift = arrival.lifted ?? null;
      } else if (step.revealed != null) {
        // A reveal in the workspace on screen: the focus moves (no history).
        nextFocus = step.revealed.leafId;
      }
      if (layoutOfNext != null && next !== current) {
        // The commit's stale rules: a pane the set moved away is not focused
        // or maximized there.
        const settled: TilingStaleSettle = settleStaleFocusAndMaximize(
          layoutOfNext,
          nextFocus,
          nextMaximize,
          maximizeEnabled,
        );
        if (settled.maximize !== nextMaximize) {
          if (!switched && nextMaximize != null) {
            staleMaximize = nextMaximize;
          }
          nextMaximize = settled.maximize;
          maximizeReason = "stale";
        }
        if (settled.focus !== nextFocus) {
          if (!switched && nextFocus != null && settled.focus != null) {
            staleFocus = { held: nextFocus, replacement: settled.focus };
          }
          nextFocus = settled.focus;
          focusReason = "stale";
        }
      }
      const focusChanged: boolean = nextFocus != null && nextFocus !== heldFocus;
      requestedState.request({
        memory,
        ...(focusChanged ? { focusedLeafId: nextFocus } : {}),
        ...(nextMaximize !== maximize ? { maximizedLeafId: nextMaximize } : {}),
      });
      if (staleFocus != null || staleMaximize != null) {
        // The commit of this set finds these values stale where the host ignored the reports: reported here, once.
        // (A switch's arrival records its own.)
        const previous = stepStaleRef.current;
        const kept: TilingStaleReported | undefined =
          previous != null && previous.set === current && previous.reported.workspaceId === next.activeId
            ? previous.reported
            : undefined;
        const focusReported = staleFocus ?? kept?.focus;
        const maximizeReported: string | undefined = staleMaximize ?? kept?.maximize;
        stepStaleRef.current = {
          set: next,
          reported: {
            workspaceId: next.activeId,
            ...(focusReported != null ? { focus: focusReported } : {}),
            ...(maximizeReported != null ? { maximize: maximizeReported } : {}),
          },
        };
      }
      if (switched) {
        // The memory of each workspace left in this handler, kept by the
        // commit of this set.
        const previous: RoutedWorkspaceSwitch | null = routedSwitchRef.current;
        const left: Map<string, TilingWorkspaceMemoryEntry> = new Map<string, TilingWorkspaceMemoryEntry>(
          previous != null && previous.set === current ? previous.left : [],
        );
        const leftEntry: TilingWorkspaceMemoryEntry | undefined = memory.get(from);
        if (leftEntry != null) {
          left.set(from, leftEntry);
        }
        routedSwitchRef.current = { set: next, left };
      }
      if (step.rememberFocus != null) {
        // Known: written at command time, kept if the host refuses the move.
        rememberFocus(step.rememberFocus.workspaceId, step.rememberFocus.leafId);
      }
      if (switched) {
        // N2: capture the outgoing tree BEFORE the host applies the switch.
        // A cycle carries its own direction (wrap-around safe); everything
        // else compares tab-order positions.
        emitSwitch(
          next.activeId,
          step.cycleDirection != null
            ? step.cycleDirection === "previous"
              ? "prev"
              : "next"
            : workspaceSwitchDirection(current, from, next.activeId),
        );
      }
      if (next !== current) {
        emitSet(next);
      }
      if (moved != null) {
        // A drop's move: one report per pane that moved (a group's members, in tab order).
        for (const leafId of moved.leafIds) {
          onMoveLeafRef.current?.(leafId, from, moved.to);
        }
      }
      if (switched) {
        onWorkspaceSwitchRef.current?.({ from, to: next.activeId, via: switchVia });
      }
      if (focusChanged && nextFocus != null) {
        handleFocusedLeafChange(nextFocus, focusReason);
      }
      if (nextMaximize !== maximize) {
        handleMaximizedLeafChange(nextMaximize, maximizeReason);
      }
      if (step.revealed != null && switched) {
        // Known: written at command time, as the move's focus is.
        rememberFocus(step.revealed.workspaceId, step.revealed.leafId);
      }
      return carriedLift;
    },
    [
      emitSet,
      emitSwitch,
      handleFocusedLeafChange,
      handleMaximizedLeafChange,
      liftRecordRef,
      maximizeEnabledRef,
      onMoveLeafRef,
      onWorkspaceSwitchRef,
      readFocus,
      readMaximize,
      readMemory,
      rememberFocus,
      requestedState,
      routedSwitchRef,
      stepStaleRef,
    ],
  );
  return applyWorkspaceStep;
}
