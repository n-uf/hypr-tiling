/** How {@link useTilingWorkspaceSwipe} shows a swipe: its snapshot on the store, its frames to the host's `draw`. */
import * as React from "react";
import type { PagedSwipeState } from "@n-uf/motion/gestures";
import {
  TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT,
  workspaceSwipeSnapshotOf,
  type TilingSwipeConfig,
  type TilingWorkspaceSwipeSnapshot,
} from "../../engine/swipe-config";
import type { LatestRef } from "../use-latest-ref";
import type { TilingWorkspaceSetController } from "../use-tiling-workspace-set-controller";
import { createSwipeFacts, workspaceSwipeOffsetPx, type TilingWorkspaceSwipeFrame } from "./frame";
import type { TilingWorkspaceSwipeStore } from "./store";
import type { TilingSwipeOutcome } from "./use-paged-swipe";

/** Options of {@link useTilingWorkspaceSwipe}. */
export interface TilingWorkspaceSwipeOptions {
  /** The swipe's numbers: pass the renderer's `interaction.swipe` so both swipes feel the same (fields not given keep `TILING_SWIPE_DEFAULTS`). */
  config?: Partial<TilingSwipeConfig>;
  /**
   * Draw the swipe: called on every frame of it with where to put the element. While settling, a returned promise
   * holds the next swipe until it resolves (the element's slide in or back). Without it nothing is drawn.
   */
  draw?: (frame: TilingWorkspaceSwipeFrame) => void | Promise<void>;
}

/** What the swipe's callbacks read: the values of the last commit. */
export interface WorkspaceSwipeContext {
  readonly controller: TilingWorkspaceSetController;
  readonly options: TilingWorkspaceSwipeOptions;
  /** The active workspace's index (`-1` for a dangling active id). */
  readonly index: number;
  /** How many workspaces there are. */
  readonly count: number;
  readonly config: TilingSwipeConfig;
}

/** The two callbacks of a drawn swipe: every machine state, and the settle held until the host's `draw` is done. */
interface SwipeDrawing {
  readonly onState: (state: PagedSwipeState, sizePx: number) => void;
  readonly settleGate: (outcome: TilingSwipeOutcome, done: () => void) => void;
}

/** Publishes each state of the swipe on `store` and hands it to `draw`. */
export function useSwipeDrawing(
  latest: LatestRef<WorkspaceSwipeContext>,
  store: TilingWorkspaceSwipeStore,
): SwipeDrawing {
  const snapshotRef = React.useRef<TilingWorkspaceSwipeSnapshot>(TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT);
  const pendingDraw = React.useRef<Promise<void> | null>(null);
  const factsRef = React.useRef(createSwipeFacts());

  const onState = React.useCallback(
    (state: PagedSwipeState, sizePx: number): void => {
      const { index: at, count: total, config: numbers } = latest.current;
      const facts = factsRef.current(state, Math.max(0, at), total, numbers.wrap && total > 1);
      snapshotRef.current = workspaceSwipeSnapshotOf(state, snapshotRef.current, facts);
      store.publish(snapshotRef.current);
      const draw = latest.current.options.draw;
      if (draw == null) {
        return;
      }
      const position: number = facts?.position ?? Math.max(0, at);
      const pastEnd: "first" | "last" | null = facts?.pastEnd ?? null;
      const frame: TilingWorkspaceSwipeFrame =
        state.phase === "settling"
          ? { phase: state.phase, progress: state.progress, offsetPx: 0, outcome: state.outcome, position, pastEnd }
          : { phase: state.phase, progress: state.progress, offsetPx: workspaceSwipeOffsetPx(state, sizePx), position, pastEnd };
      const result: void | Promise<void> = draw(frame);
      pendingDraw.current = state.phase === "settling" && result instanceof Promise ? result : null;
    },
    [latest, store],
  );
  const settleGate = React.useCallback((_outcome: TilingSwipeOutcome, done: () => void): void => {
    const pending: Promise<void> | null = pendingDraw.current;
    pendingDraw.current = null;
    if (pending == null) {
      done();
      return;
    }
    pending.then(done, done);
  }, []);
  return { onState, settleGate };
}
