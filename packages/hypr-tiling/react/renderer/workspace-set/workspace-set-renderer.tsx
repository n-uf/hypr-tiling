"use client";

import * as React from "react";
import { resolveCommandGates, type TilingCommandGates } from "../../../engine/commands";
import type { TilingFrameLoop } from "../../../engine/frame-loop";
import { activeWorkspace, type TilingWorkspace } from "../../../engine/workspace-set";
import { cn } from "../../cn";
import { resolveTilingTheme, type TilingTheme, TilingThemeProvider } from "../../theme";
import {
  type ResolvedTilingInteractionCapabilities,
  resolveInteractionCapabilities,
  type TilingCommandHandle,
  type TilingLayoutNode,
} from "../../types";
import { type TilingWorkspaceTransitionBridge, WorkspaceSwitchSentinel } from "../../workspace-swipe-stage";
import { TilingChromeStyles } from "../chrome-styles";
import { warnWheelSwipeObject } from "../development-warnings";
import type { TilingSingleLayoutRendererProps } from "../inner-renderer-props";
import { useRendererFrameLoop } from "../motion-settings";
import type { WorkspaceSetRendererProps } from "./set-props";
import { useOrphanRepair } from "./use-orphan-repair";
import { useWorkspaceSetCommands } from "./use-set-commands";
import { useWorkspaceSetIntegrity } from "./use-set-integrity";
import { useWorkspaceSetMemory, type WorkspaceSetMemory } from "./use-set-memory";
import { useWorkspaceSetReads, type WorkspaceSetReads, type WorkspaceSetState } from "./use-set-reads";
import { useWorkspaceSetReports, type WorkspaceSetReports } from "./use-set-reports";
import { useWorkspaceSetRequests, type WorkspaceSetRequests } from "./use-set-requests";
import { useWorkspaceSetSteps, type WorkspaceSetSteps } from "./use-set-steps";
import { useWorkspaceSetSwipe } from "./use-set-swipe";
import { useWorkspaceSetSwipeStage, type WorkspaceSetSwipeStage } from "./use-set-swipe-stage";
import { useSpringLoadedTabs } from "./use-spring-loaded-tabs";

/** The set-mode renderer's props with the single-layout renderer it draws the active workspace through. */
type WorkspaceSetRendererComponentProps = WorkspaceSetRendererProps & {
  /** Handed in by the module that defines it, which imports this one: importing it here would be a cycle. */
  readonly TilingSingleLayoutRenderer: React.ForwardRefExoticComponent<
    TilingSingleLayoutRendererProps & React.RefAttributes<TilingCommandHandle>
  >;
};

/**
 * Workspace-set mode of {@link TilingRenderer}: paints the active workspace's
 * tree through the single-layout renderer and folds every reported tree edit
 * back into the set (`setWorkspaceLayout`). Owns the per-workspace focus /
 * maximize memory for the uncontrolled case and the native workspace-tab drop
 * settle (`moveLeafToWorkspace` on a `kind: "workspace-tab"` hover). Dispatches
 * the workspace commands through the same inner `dispatchCommand` router
 * (empty-workspace fallback applies them locally when no inner renderer is
 * mounted).
 */
function TilingWorkspaceSetRenderer(
  {
    TilingSingleLayoutRenderer,
    workspaces,
    onWorkspacesChange,
    onMoveLeaf,
    onWorkspaceSwitch,
    renderEmptyWorkspace,
    focusedLeafId,
    onFocusedLeafChange,
    maximizedLeafId,
    onMaximizedLeafChange,
    onExternalDrop,
    className,
    themeId,
    theme: themeProp,
    orphanTiles = "report",
    mintLeafId,
    onIntegrityIssues,
    inactiveWorkspaces = "unmount",
    workspaceDefaults,
    ...rest
  }: WorkspaceSetRendererComponentProps,
  ref: React.ForwardedRef<TilingCommandHandle>,
): React.ReactElement {
  const active: TilingWorkspace | null = activeWorkspace(workspaces);
  const activeId: string = active?.id ?? workspaces.activeId;
  const layout: TilingLayoutNode | null = active?.layout ?? null;
  const frameLoop: TilingFrameLoop = useRendererFrameLoop();
  const { poolTileIds, census, issues, retainedPanes } = useWorkspaceSetIntegrity({
    workspaces,
    activeId,
    tiles: rest.tiles,
    orphanTiles,
    onIntegrityIssues,
    inactiveWorkspaces,
  });
  const memory: WorkspaceSetMemory = useWorkspaceSetMemory({ workspaces, activeId, focusedLeafId, maximizedLeafId });
  const { effectiveFocusedLeafId, effectiveMaximizedLeafId, workspaceArrival, staleReported } = memory;
  const requests: WorkspaceSetRequests = useWorkspaceSetRequests({
    workspaces,
    workspaceDefaults,
    onWorkspacesChange,
    onMoveLeaf,
    onWorkspaceSwitch,
    activeId,
  });
  const { innerHandleRef, requestedState, commandNotice, fitSlot } = requests;
  const interactionCapabilities: ResolvedTilingInteractionCapabilities =
    resolveInteractionCapabilities(rest.interaction);
  warnWheelSwipeObject(rest.interaction);
  // The workspace and maximize gates, as the inner renderer's command gates
  // have them.
  const wrapperGates: TilingCommandGates = resolveCommandGates(interactionCapabilities, "workspace-set");
  const workspacesEnabled: boolean = wrapperGates.workspacesEnabled;
  const followMovedLeaf: boolean = interactionCapabilities.workspaces.followMovedLeaf;
  const reads: WorkspaceSetReads = useWorkspaceSetReads({ wrapperGates, workspacesEnabled, followMovedLeaf }, memory, requests);
  useOrphanRepair({ workspaces, orphanTiles, issues, poolTileIds, mintLeafId, emitSet: reads.emitSet });
  const setSwipe: WorkspaceSetSwipeStage = useWorkspaceSetSwipeStage({
    workspaces,
    tiles: rest.tiles,
    workspacesEnabled,
    interactionCapabilities,
  });
  const { swipeStage } = setSwipe;
  const workspaceTransition: TilingWorkspaceTransitionBridge | undefined = swipeStage.bridge;
  const state: WorkspaceSetState = { memory, requests, reads };
  const reports: WorkspaceSetReports = useWorkspaceSetReports({ onFocusedLeafChange, onMaximizedLeafChange }, state);
  const { handleLayoutChange, handleFocusedLeafChange, handleMaximizedLeafChange } = reports;
  const steps: WorkspaceSetSteps = useWorkspaceSetSteps({ ...state, reports, emitSwitch: swipeStage.emitSwitch });
  const { readWorkspaceCommandState, applyWorkspaceStep, heldWorkspaceReset } = steps;
  const { handleExternalDrop, runOwnWorkspaceCommand } = useWorkspaceSetCommands(
    { onExternalDrop, workspaces, workspaceDefaults, fitToContent: rest.fitToContent, workspacesEnabled, followMovedLeaf },
    ref,
    state,
    steps,
  );
  const { workspaceWheeledAt, swipeRootStyle, observeSwipeHost, observeDragGesture } = useWorkspaceSetSwipe({
    workspaces,
    activeId,
    frameLoop,
    interactionCapabilities,
    setSwipe,
    runOwnWorkspaceCommand,
  });
  const { springLoadEnabled, handleExternalDragHoverChange, springLoadBridge } = useSpringLoadedTabs(rest, {
    workspacesEnabled,
    interactionCapabilities,
    frameLoop,
    state,
    applyWorkspaceStep,
  });

  if (layout == null) {
    const theme: TilingTheme = themeProp ?? resolveTilingTheme(themeId);
    return (
      <TilingThemeProvider theme={theme}>
        <div
          ref={observeSwipeHost}
          tabIndex={-1}
          style={swipeRootStyle}
          className={cn("hpt-root", theme.root.container, className)}
          data-hpt-workspace-id={activeId}
          data-hpt-workspace-empty=""
        >
          <TilingChromeStyles focusOutline={rest.chromeFocusOutline ?? "suppress"} />
          {active != null ? renderEmptyWorkspace?.(active) : null}
        </div>
        {workspaceTransition != null ? (
          <WorkspaceSwitchSentinel
            activeId={activeId}
            onBeforeSwitch={swipeStage.onBeforeSwitch}
            onAfterSwitch={swipeStage.onAfterSwitch}
          />
        ) : null}
      </TilingThemeProvider>
    );
  }
  return (
    <>
      <TilingSingleLayoutRenderer
        {...rest}
        ref={innerHandleRef}
        className={className}
        themeId={themeId}
        theme={themeProp}
        layout={layout}
        onLayoutChange={handleLayoutChange}
        focusedLeafId={effectiveFocusedLeafId}
        onFocusedLeafChange={handleFocusedLeafChange}
        maximizedLeafId={effectiveMaximizedLeafId}
        onMaximizedLeafChange={handleMaximizedLeafChange}
        onExternalDrop={handleExternalDrop}
        workspaceCommandsEnabled
        readWorkspaceCommandState={readWorkspaceCommandState}
        requestedState={requestedState}
        onWorkspaceStep={applyWorkspaceStep}
        fitSlot={fitSlot}
        heldWorkspaceReset={heldWorkspaceReset}
        commandNotice={commandNotice}
        frameLoop={frameLoop}
        onRootElementChange={observeSwipeHost}
        onDragGestureActiveChange={observeDragGesture}
        workspaceWheeledAt={workspaceWheeledAt}
        rootStyle={swipeRootStyle}
        expectedTileIds={census.activeTileIds}
        workspaceId={activeId}
        tileSeatCounts={census.seatCounts}
        retainedPanes={retainedPanes}
        workspaceTransition={workspaceTransition}
        onExternalDragHoverChange={
          springLoadEnabled ? handleExternalDragHoverChange : rest.onExternalDragHoverChange
        }
        springLoad={springLoadBridge}
        workspaceArrival={workspaceArrival}
        staleReported={staleReported}
        onWorkspaceDrawn={memory.handleWorkspaceDrawn}
        liftRecordRef={memory.liftRecordRef}
      />
      {workspaceTransition != null ? (
        <WorkspaceSwitchSentinel
          activeId={activeId}
          onBeforeSwitch={swipeStage.onBeforeSwitch}
          onAfterSwitch={swipeStage.onAfterSwitch}
        />
      ) : null}
    </>
  );
}

/** {@link TilingWorkspaceSetRenderer} with the command handle as its ref. */
export const TilingWorkspaceSetRendererComponent = React.forwardRef<TilingCommandHandle, WorkspaceSetRendererComponentProps>(
  TilingWorkspaceSetRenderer,
);
