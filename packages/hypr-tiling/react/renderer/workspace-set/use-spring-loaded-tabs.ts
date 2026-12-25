import * as React from "react";
import type { DragMachinePoint } from "../../../engine/drag-machine";
import type { TilingFrameLoop } from "../../../engine/frame-loop";
import { findGroupContainingLeaf } from "../../../engine/state";
import {
  activeWorkspace,
  moveGroupToWorkspace,
  moveLeafToWorkspace,
  switchWorkspace,
  type TilingWorkspaceSet,
} from "../../../engine/workspace-set";
import type { TilingSpringLoadConfig, TilingSpringLoadIntent } from "../../../engine/workspace-spring-load";
import type {
  ResolvedTilingInteractionCapabilities,
  TilingExternalDragHover,
  TilingGroupNode,
  TilingLayoutNode,
} from "../../types";
import type {
  TilingDragIdentity,
  TilingSpringLoadBridge,
  TilingSpringLoadChannel,
  TilingSpringLoadRearmRequest,
} from "../drag-identity";
import type { TilingWorkspaceMovedLeaves } from "../inner-renderer-props";
import { workspaceDropStep, type WorkspaceSetRendererProps } from "./set-props";
import type { ApplyWorkspaceStep } from "./use-apply-workspace-step";
import type { WorkspaceSetState } from "./use-set-reads";
import { useSpringLoadDwell } from "./use-spring-load-dwell";

/** What the inner renderer gets while spring-loaded tabs are on. */
interface SpringLoadedTabs {
  readonly springLoadEnabled: boolean;
  readonly handleExternalDragHoverChange: (hover: TilingExternalDragHover | null) => void;
  readonly springLoadBridge: TilingSpringLoadBridge | undefined;
}

export function useSpringLoadedTabs(
  hoverProps: Pick<WorkspaceSetRendererProps, "externalDragHover" | "onExternalDragHoverChange">,
  {
    workspacesEnabled,
    interactionCapabilities,
    frameLoop,
    state,
    applyWorkspaceStep,
  }: {
    readonly workspacesEnabled: boolean;
    readonly interactionCapabilities: ResolvedTilingInteractionCapabilities;
    readonly frameLoop: TilingFrameLoop;
    readonly state: WorkspaceSetState;
    readonly applyWorkspaceStep: ApplyWorkspaceStep;
  },
): SpringLoadedTabs {
  const { externalDragHover } = hoverProps;
  const { readSet } = state.reads;
  // N3 — spring-loaded tab drop. The pure dwell FSM
  // (`engine/workspace-spring-load.ts`) runs here in refs — no render per
  // event — over the external hover the inner renderer resolves and the drag
  // identity it reports; ONE scheduler timer per dwell fires `TICK`. On
  // `fired` the wrapper runs commit-and-rearm in the module doc's order:
  // capture the pointer + last point, move the leaf and switch the set
  // (`emitSwitch` first, like `applyWorkspaceStep`), emit the
  // three callbacks, remember the leaf as the destination's focused leaf, end
  // the live drag as a claimed commit through the inner channel (which keeps
  // pointer capture and queues the `REARM` for the destination tree), then
  // `RESET`. Off by default: with `springLoad` null nothing below subscribes
  // and the inner renderer receives no bridge.
  const springLoadConfig: TilingSpringLoadConfig | null = workspacesEnabled
    ? interactionCapabilities.workspaces.springLoad
    : null;
  const springLoadEnabled: boolean = springLoadConfig != null;
  const {
    springLoadChannelRef,
    dragIdentityRef,
    springLoadResolvedHoverRef,
    externalDragHoverPropRef,
    hostOnExternalDragHoverChangeRef,
    runSpringLoadCommitRef,
    clearSpringLoadTimer,
    sendSpringLoad,
  } = useSpringLoadDwell(springLoadConfig, frameLoop, hoverProps);
  const runSpringLoadCommit = (intent: TilingSpringLoadIntent): void => {
    const channel: TilingSpringLoadChannel | null = springLoadChannelRef.current;
    const identity: TilingDragIdentity = dragIdentityRef.current;
    const current: TilingWorkspaceSet = readSet(); // the spring load's set
    const from: string = current.activeId;
    const hover: TilingExternalDragHover | null =
      externalDragHoverPropRef.current ?? springLoadResolvedHoverRef.current;
    if (
      channel == null ||
      identity.phase !== "dragging" ||
      identity.pointerId == null ||
      identity.pointerType == null ||
      identity.sourceLeafId !== intent.leafId ||
      intent.workspaceId === from
    ) {
      sendSpringLoad({ type: "RESET" });
      return;
    }
    // A group drag carries the whole group over (as a release on the tab
    // does), and is re-armed as a group on its new seat.
    const activeLayout: TilingLayoutNode | null = activeWorkspace(current)?.layout ?? null;
    const dragGroup: TilingGroupNode | null =
      identity.subject === "group" && activeLayout != null
        ? findGroupContainingLeaf(activeLayout, intent.leafId)
        : null;
    const moved: TilingWorkspaceSet =
      dragGroup != null
        ? moveGroupToWorkspace(current, dragGroup.id, intent.workspaceId, intent.placement)
        : moveLeafToWorkspace(
            current,
            intent.leafId,
            intent.workspaceId,
            intent.placement,
          );
    if (moved === current) {
      // Unknown destination (or a no-op re-seat): nothing to commit; the
      // release then settles through the ordinary path.
      sendSpringLoad({ type: "RESET" });
      return;
    }
    const next: TilingWorkspaceSet = switchWorkspace(moved, intent.workspaceId);
    // (a) the pointer identity + last processed point, before anything
    // settles; the parked pointer may not move again before the rearm.
    const client: DragMachinePoint = channel.lastClientPoint() ??
      (hover != null ? { x: hover.point.x, y: hover.point.y } : { x: 0, y: 0 });
    // (b) move + switch as a workspace step: requested before it is
    // reported, the arrival made at the switch, and the arrival's maximize
    // lifted with it (the held pane is carried in).
    const springMoved: TilingWorkspaceMovedLeaves = {
      leafIds: (dragGroup != null ? dragGroup.members : [{ id: intent.leafId }]).map(
        (member: { readonly id: string }): string => member.id,
      ),
      to: intent.workspaceId,
    };
    const liftedMaximize: string | null = applyWorkspaceStep(
      workspaceDropStep(current, next, intent.leafId),
      "spring-load",
      springMoved,
      true,
    );
    const request: TilingSpringLoadRearmRequest = {
      pointerId: identity.pointerId,
      pointerType: identity.pointerType,
      leafId: intent.leafId,
      groupId: dragGroup?.id ?? null,
      workspaceId: intent.workspaceId,
      fromWorkspaceId: from,
      client,
      liftedMaximize,
      carriedLeafIds: springMoved.leafIds,
    };
    // (c) end the live drag as the claimed external commit; the inner
    // renderer keeps pointer capture and re-arms once the destination tree
    // renders with the leaf.
    channel.commitAndQueueRearm(request);
    // (d) the dwell is spent; a re-armed drag starts a fresh one over a tab.
    sendSpringLoad({ type: "RESET" });
  };
  // Published by each commit (as `useLatestRef` does; `sendSpringLoad`, declared
  // above, reads the ref).
  React.useInsertionEffect((): void => {
    runSpringLoadCommitRef.current = runSpringLoadCommit;
  });
  /** Feed the current external hover (prop over resolved) as a `HOVER` event. */
  const feedSpringLoadHover = React.useCallback((): void => {
    const identity: TilingDragIdentity = dragIdentityRef.current;
    sendSpringLoad({
      type: "HOVER",
      hover: externalDragHoverPropRef.current ?? springLoadResolvedHoverRef.current,
      leafId: identity.phase === "dragging" ? identity.sourceLeafId : null,
      activeWorkspaceId: readSet().activeId,
      ts: frameLoop.now(),
    });
  }, [dragIdentityRef, externalDragHoverPropRef, frameLoop, readSet, sendSpringLoad, springLoadResolvedHoverRef]);
  const handleDragIdentityChange = React.useCallback(
    (identity: TilingDragIdentity): void => {
      const previous: TilingDragIdentity = dragIdentityRef.current;
      dragIdentityRef.current = identity;
      if (identity.phase === "dragging") {
        if (previous.phase !== "dragging" || previous.pointerId !== identity.pointerId) {
          // A pickup (or a rearm) under a hover that is already a tab starts
          // the dwell without waiting for the next hover change.
          feedSpringLoadHover();
        }
        return;
      }
      if (previous.phase === "dragging") {
        // Step 5: the drag left `dragging` (release, cancel, watchdog,
        // visibility — or the claimed commit of step 3c, after which the
        // machine is already idle so this is a no-op).
        sendSpringLoad({ type: "DRAG_END" });
      }
    },
    [dragIdentityRef, feedSpringLoadHover, sendSpringLoad],
  );
  const handleExternalDragHoverChange = React.useCallback(
    (hover: TilingExternalDragHover | null): void => {
      springLoadResolvedHoverRef.current = hover;
      feedSpringLoadHover();
      hostOnExternalDragHoverChangeRef.current?.(hover);
    },
    [feedSpringLoadHover, hostOnExternalDragHoverChangeRef, springLoadResolvedHoverRef],
  );
  const externalDragHoverProp: TilingExternalDragHover | null | undefined = externalDragHover;
  React.useEffect((): void => {
    if (!springLoadEnabled) {
      return;
    }
    feedSpringLoadHover();
  }, [springLoadEnabled, externalDragHoverProp, feedSpringLoadHover]);
  React.useEffect((): (() => void) | void => {
    if (springLoadEnabled) {
      return;
    }
    // Capability went off (or was never on): drop any dwell in flight.
    sendSpringLoad({ type: "RESET" });
    clearSpringLoadTimer();
  }, [springLoadEnabled, sendSpringLoad, clearSpringLoadTimer]);
  React.useEffect((): (() => void) => clearSpringLoadTimer, [clearSpringLoadTimer]);
  const springLoadBridge: TilingSpringLoadBridge | undefined = React.useMemo(
    (): TilingSpringLoadBridge | undefined =>
      springLoadEnabled
        ? { onDragIdentityChange: handleDragIdentityChange, channelRef: springLoadChannelRef }
        : undefined,
    [springLoadEnabled, handleDragIdentityChange, springLoadChannelRef],
  );
  return { springLoadEnabled, handleExternalDragHoverChange, springLoadBridge };
}
