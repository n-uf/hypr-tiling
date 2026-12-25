import type { RendererBase } from "../base/use-renderer-base";
import { type DragActivity, useDragActivity } from "./use-drag-activity";
import { type DragGesture, useDragGesture } from "./use-drag-gesture";
import { type InteractionMachine, useInteractionController } from "./use-interaction-controller";
import { type InteractionSlices, useInteractionSlices } from "./use-interaction-slices";
import { type LeafMotionRefs, useLeafMotionRefs } from "./use-leaf-motion-refs";
import { type ResizeState, useResizeState } from "./use-resize-state";
import { type SpringLoadBridge, useSpringLoadBridge } from "./use-spring-load-bridge";

/** The state of a resize and of a drag, before anything is laid out for it. */
export interface InteractionState extends RendererBase {
  readonly resize: ResizeState;
  readonly machine: InteractionMachine;
  readonly gesture: DragGesture;
  readonly motion: LeafMotionRefs;
  readonly activity: DragActivity;
  readonly spring: SpringLoadBridge;
  readonly slices: InteractionSlices;
}

export function useInteractionState(stage: RendererBase): InteractionState {
  const resize: ResizeState = useResizeState(stage);
  const machine: InteractionMachine = useInteractionController(stage);
  const gesture: DragGesture = useDragGesture(stage);
  const motion: LeafMotionRefs = useLeafMotionRefs(stage);
  const activity: DragActivity = useDragActivity({ ...stage, machine, gesture });
  const spring: SpringLoadBridge = useSpringLoadBridge({ ...stage, machine, gesture });
  const slices: InteractionSlices = useInteractionSlices({ ...stage, machine, motion });
  return { ...stage, resize, machine, gesture, motion, activity, spring, slices };
}
