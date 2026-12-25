import * as React from "react";
import type { TilingFrameLoop } from "../../../engine/frame-loop";
import type { TilingWorkspace } from "../../../engine/workspace-set";
import type { ResolvedTilingInteractionCapabilities, TilingCommand } from "../../types";
import { useWorkspaceSwipeDriver } from "../../use-workspace-swipe";
import type { WorkspaceSetRendererProps } from "./set-props";
import type { WorkspaceSetCommands } from "./use-set-commands";
import type { WorkspaceSetSwipeStage } from "./use-set-swipe-stage";

/** What the root needs for a swipe between workspaces; the observers are `undefined` while no swipe input is on. */
interface WorkspaceSetSwipe {
  readonly workspaceWheeledAt: React.RefObject<number | null>;
  readonly swipeRootStyle: React.CSSProperties | undefined;
  readonly observeSwipeHost: ((element: HTMLDivElement | null) => void) | undefined;
  readonly observeDragGesture: ((active: boolean) => void) | undefined;
}

export function useWorkspaceSetSwipe({
  workspaces,
  activeId,
  frameLoop,
  interactionCapabilities,
  setSwipe: { swipeInputs, swipeStore, swipeWrap, swipeStage },
  runOwnWorkspaceCommand,
}: Pick<WorkspaceSetRendererProps, "workspaces"> &
  Pick<WorkspaceSetCommands, "runOwnWorkspaceCommand"> & {
    readonly activeId: string;
    readonly frameLoop: TilingFrameLoop;
    readonly interactionCapabilities: ResolvedTilingInteractionCapabilities;
    readonly setSwipe: WorkspaceSetSwipeStage;
  }): WorkspaceSetSwipe {
  // N1 — swipe navigation. The FSM runs over the wheel / touch ports attached
  // to the (inner or empty-shell) `hpt-root`; a committed swipe dispatches its
  // `cycle-workspace` through the router's workspace half (`"swipe"`) so it
  // shares the keymap / handle path (enable gate, `onWorkspaceSwitch`).
  const wheelSwipe: boolean = swipeInputs.wheel;
  const touchSwipe: boolean = swipeInputs.touch;
  const swipeEnabled: boolean = wheelSwipe || touchSwipe;
  const [swipeHostElement, setSwipeHostElement] = React.useState<HTMLDivElement | null>(null);
  const [dragGestureActive, setDragGestureActive] = React.useState<boolean>(false);
  const activeIndex: number = workspaces.workspaces.findIndex(
    (workspace: TilingWorkspace): boolean => workspace.id === activeId,
  );
  const dispatchSwipeCommand = React.useCallback(
    (command: TilingCommand): void => {
      runOwnWorkspaceCommand(command, "swipe");
    },
    [runOwnWorkspaceCommand],
  );
  const workspaceWheeledAt = React.useRef<number | null>(null);
  const noteWheelSwitch = React.useCallback((): void => {
    workspaceWheeledAt.current = frameLoop.now();
  }, [frameLoop]);
  // The band past an end, the settle gate and the stage's scrub are the
  // swipe-stage wiring's (`swipeStage`).
  useWorkspaceSwipeDriver({
    store: swipeStore,
    element: swipeHostElement,
    wheel: wheelSwipe,
    touch: touchSwipe,
    config: interactionCapabilities.swipe,
    hasPrev: activeIndex > 0,
    hasNext: activeIndex >= 0 && activeIndex < workspaces.workspaces.length - 1,
    dragActive: dragGestureActive,
    dispatch: dispatchSwipeCommand,
    onWheelCommit: noteWheelSwitch,
    settleGate: swipeStage.settleGate,
    activeIndex: Math.max(0, activeIndex),
    count: workspaces.workspaces.length,
    wrap: swipeWrap,
    onFrame: swipeStage.onFrame,
  });
  const swipeRootStyle: React.CSSProperties | undefined = swipeEnabled
    ? {
        overscrollBehaviorX: "contain",
        ...(touchSwipe ? { touchAction: "pan-y pinch-zoom" } : {}),
      }
    : undefined;
  // Only observe the root / drag state when a swipe input is on, so the
  // default (swipe off) mounts with the same render count as before N1.
  const observeSwipeHost: ((element: HTMLDivElement | null) => void) | undefined = swipeEnabled
    ? setSwipeHostElement
    : undefined;
  const observeDragGesture: ((active: boolean) => void) | undefined = swipeEnabled
    ? setDragGestureActive
    : undefined;
  return { workspaceWheeledAt, swipeRootStyle, observeSwipeHost, observeDragGesture };
}
