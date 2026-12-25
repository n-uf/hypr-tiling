/** The workspace swipe a renderer runs on its root. */
import * as React from "react";
import type { PagedSwipeState, SwipeInput } from "@n-uf/motion/gestures";
import type { SchedulerPort } from "../../engine/scheduler-port";
import {
  TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT,
  swipeCommitCommand,
  workspaceSwipeSnapshotOf,
  type TilingSwipeConfig,
  type TilingWorkspaceSwipeSnapshot,
  type TilingWorkspaceSwipeTarget,
} from "../../engine/swipe-config";
import type { TilingCommand } from "../../engine/types";
import { useLatestRef } from "../use-latest-ref";
import { createSwipeFacts } from "./frame";
import type { TilingWorkspaceSwipeStore } from "./store";
import { usePagedSwipe, type TilingSwipeOutcome } from "./use-paged-swipe";

/** Parameters of {@link useWorkspaceSwipeDriver} (internal to the set-mode renderer). */
export interface UseWorkspaceSwipeDriverParams {
  /** The store to publish on. */
  store: TilingWorkspaceSwipeStore;
  /** The renderer root the swipe runs on (`null` while unmounted). */
  element: HTMLElement | null;
  /** Wheel swipe enabled. */
  wheel: boolean;
  /** Touch swipe enabled. */
  touch: boolean;
  /** The swipe's numbers. */
  config: TilingSwipeConfig;
  /** A workspace exists before the active one. */
  hasPrev: boolean;
  /** A workspace exists after the active one. */
  hasNext: boolean;
  /** A pane drag is in flight (nothing arms; a tracking swipe yields). */
  dragActive: boolean;
  /** Dispatch the committed `cycle-workspace` command through the renderer's command path. */
  dispatch: (command: TilingCommand) => void;
  /** A trackpad's swipe is about to switch the workspace (before `dispatch`). */
  onWheelCommit?: () => void;
  /** Holds the settle until the switch transition has settled; omitted → it ends at once. */
  settleGate?: (outcome: TilingSwipeOutcome, done: () => void) => void;
  /** Timer / clock port; default the `window` scheduler. */
  scheduler?: SchedulerPort;
  /** The active workspace's index (for the snapshot's `position`). */
  activeIndex?: number;
  /** How many workspaces there are, and whether the swipe wraps (the position is then a point on the circle). */
  count?: number;
  wrap?: boolean;
  /** Every machine state with the element's width, before it is published (the stage draws the band from it). */
  onFrame?: (state: PagedSwipeState, sizePx: number) => void;
}

/**
 * The set-mode renderer's workspace swipe: a paged swipe on its root, publishing its snapshot on `store`, dispatching
 * the commit's `cycle-workspace`, and holding the settle through `settleGate`.
 */
export function useWorkspaceSwipeDriver(params: UseWorkspaceSwipeDriverParams): void {
  const { store } = params;
  const snapshotRef = React.useRef<TilingWorkspaceSwipeSnapshot>(TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT);
  const dispatchRef = useLatestRef(params.dispatch);
  const latest = useLatestRef(params);
  const factsRef = React.useRef(createSwipeFacts());
  const onState = React.useCallback(
    (state: PagedSwipeState, sizePx: number): void => {
      latest.current.onFrame?.(state, sizePx);
      const { activeIndex = 0, count, wrap = false } = latest.current;
      const total: number = count ?? Number.POSITIVE_INFINITY;
      const facts = factsRef.current(state, activeIndex, total, wrap && total > 1);
      // The stage publishes the position while it settles (it follows its own settle): a state arriving meanwhile (a
      // trackpad's momentum) keeps it, and builds on what the store holds, not on the last snapshot this hook made.
      const current: TilingWorkspaceSwipeSnapshot = store.getSnapshot();
      const held =
        facts != null && state.phase === "settling" && current.phase === "settling" && current.position != null
          ? { ...facts, position: current.position }
          : facts;
      snapshotRef.current = workspaceSwipeSnapshotOf(state, current, held);
      store.publish(snapshotRef.current);
    },
    [latest, store],
  );
  const onCommit = React.useCallback((target: TilingWorkspaceSwipeTarget, input: SwipeInput): void => {
    if (input === "wheel") latest.current.onWheelCommit?.();
    dispatchRef.current(swipeCommitCommand(target));
  }, [dispatchRef, latest]);
  usePagedSwipe({
    element: params.element,
    wheel: params.wheel,
    touch: params.touch,
    // A finger at the first or last workspace gives a little; a wheel never arms towards nothing.
    band: params.touch,
    config: params.config,
    hasPrev: params.hasPrev,
    hasNext: params.hasNext,
    blocked: params.dragActive,
    onState,
    onCommit,
    settleGate: params.settleGate,
    scheduler: params.scheduler,
  });
}
