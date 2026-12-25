import type { HeldAndMoving } from "../held/use-held-and-moving";
import { type CommandDispatch, useCommandDispatch } from "./use-command-dispatch";
import { useCommandHandle } from "./use-command-handle";
import { type CommandState, useCommandState } from "./use-command-state";
import { type DividerHandlers, useDividerHandlers } from "./use-divider-handlers";
import { type FitReadiness, useFitGate } from "./use-fit-gate";
import { type FitRequests, useFitRequests } from "./use-fit-requests";
import { type FocusCommands, useFocusCommands } from "./use-focus-commands";
import { type IdleSettle, useIdleSettle } from "./use-idle-settle";
import { useMaximizeLift } from "./use-maximize-lift";
import { type PaneControls, usePaneControls } from "./use-pane-controls";
import { useResizeGesture } from "./use-resize-gesture";

/** Every edit the renderer makes: the resize, focus, maximize, the fit, and the command router. */
export interface RendererCommands extends HeldAndMoving {
  readonly settle: IdleSettle;
  readonly divider: DividerHandlers;
  readonly focus: FocusCommands;
  readonly state: CommandState;
  readonly fit: FitReadiness;
  readonly flush: FitRequests;
  readonly dispatch: CommandDispatch;
  readonly controls: PaneControls;
}

export function useRendererCommands(stage: HeldAndMoving): RendererCommands {
  const settle: IdleSettle = useIdleSettle(stage);
  useResizeGesture({ ...stage, settle });
  const divider: DividerHandlers = useDividerHandlers(stage);
  const focus: FocusCommands = useFocusCommands(stage);
  useMaximizeLift({ ...stage, focus });
  const state: CommandState = useCommandState({ ...stage, settle, focus });
  const fit: FitReadiness = useFitGate({ ...stage, state });
  const flush: FitRequests = useFitRequests({ ...stage, state, fit });
  const dispatch: CommandDispatch = useCommandDispatch({ ...stage, state, flush });
  const controls: PaneControls = usePaneControls({ ...stage, state, dispatch });
  useCommandHandle({ ...stage, state, fit, flush, dispatch, controls });
  return { ...stage, settle, divider, focus, state, fit, flush, dispatch, controls };
}
