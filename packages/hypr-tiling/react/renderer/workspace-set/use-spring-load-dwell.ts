import * as React from "react";
import type { TilingFrameLoop } from "../../../engine/frame-loop";
import {
  springLoadFireAt,
  springLoadReducer,
  TILING_SPRING_LOAD_DEFAULTS,
  TILING_SPRING_LOAD_INITIAL_STATE,
  type TilingSpringLoadConfig,
  type TilingSpringLoadEvent,
  type TilingSpringLoadIntent,
  type TilingSpringLoadState,
} from "../../../engine/workspace-spring-load";
import type { TilingExternalDragHover } from "../../types";
import { useLatestRef } from "../../use-latest-ref";
import { IDLE_DRAG_IDENTITY, type TilingDragIdentity, type TilingSpringLoadChannel } from "../drag-identity";
import type { WorkspaceSetRendererProps } from "./set-props";

/** The dwell of a drag parked on a workspace tab: its state, its one timer and the refs its commit reads. */
interface SpringLoadDwell {
  readonly springLoadChannelRef: React.RefObject<TilingSpringLoadChannel | null>;
  readonly dragIdentityRef: React.RefObject<TilingDragIdentity>;
  readonly springLoadResolvedHoverRef: React.RefObject<TilingExternalDragHover | null>;
  readonly externalDragHoverPropRef: React.RefObject<TilingExternalDragHover | null>;
  readonly hostOnExternalDragHoverChangeRef: React.RefObject<WorkspaceSetRendererProps["onExternalDragHoverChange"]>;
  readonly runSpringLoadCommitRef: React.RefObject<(intent: TilingSpringLoadIntent) => void>;
  readonly clearSpringLoadTimer: () => void;
  readonly sendSpringLoad: (event: TilingSpringLoadEvent) => void;
}

export function useSpringLoadDwell(
  springLoadConfig: TilingSpringLoadConfig | null,
  frameLoop: TilingFrameLoop,
  {
    externalDragHover,
    onExternalDragHoverChange,
  }: Pick<WorkspaceSetRendererProps, "externalDragHover" | "onExternalDragHoverChange">,
): SpringLoadDwell {
  const springLoadConfigRef = useLatestRef<TilingSpringLoadConfig | null>(springLoadConfig);
  const springLoadStateRef = React.useRef<TilingSpringLoadState>(TILING_SPRING_LOAD_INITIAL_STATE);
  const springLoadTimerRef = React.useRef<number | null>(null);
  const springLoadChannelRef = React.useRef<TilingSpringLoadChannel | null>(null);
  const dragIdentityRef = React.useRef<TilingDragIdentity>(IDLE_DRAG_IDENTITY);
  const springLoadResolvedHoverRef = React.useRef<TilingExternalDragHover | null>(null);
  const externalDragHoverPropRef = useLatestRef<TilingExternalDragHover | null>(
    externalDragHover ?? null,
  );
  const hostOnExternalDragHoverChangeRef = useLatestRef(onExternalDragHoverChange);
  const clearSpringLoadTimer = React.useCallback((): void => {
    if (springLoadTimerRef.current != null) {
      frameLoop.clearTimer(springLoadTimerRef.current);
      springLoadTimerRef.current = null;
    }
  }, [frameLoop]);
  const runSpringLoadCommitRef = React.useRef<(intent: TilingSpringLoadIntent) => void>(
    (): void => {},
  );
  const sendSpringLoad = React.useCallback(
    (event: TilingSpringLoadEvent): void => {
      const config: TilingSpringLoadConfig | null = springLoadConfigRef.current;
      if (config == null && event.type === "HOVER") {
        // Disabled: no dwell ever starts (DRAG_END / RESET still clear one
        // that was in flight when the capability went off).
        return;
      }
      const before: TilingSpringLoadState = springLoadStateRef.current;
      const next: TilingSpringLoadState = springLoadReducer(
        before,
        event,
        config ?? TILING_SPRING_LOAD_DEFAULTS,
      );
      /** Arms the single TICK timer for the time `state`'s dwell still has to run (clearing any other first). */
      const armTick = (state: TilingSpringLoadState): void => {
        clearSpringLoadTimer();
        const fireAt: number | null = springLoadFireAt(state, config ?? TILING_SPRING_LOAD_DEFAULTS);
        const delay: number = Math.max(0, (fireAt ?? 0) - frameLoop.now());
        springLoadTimerRef.current = frameLoop.setTimer((): void => {
          springLoadTimerRef.current = null;
          // eslint-disable-next-line react-hooks/immutability -- the timer fires after the declaration below has run
          sendSpringLoad({ type: "TICK", ts: frameLoop.now() });
        }, delay);
      };
      if (next === before) {
        // A TICK that finds the dwell not yet over by the clock (a timer may
        // fire a fraction of a millisecond early, and a browser may coarsen
        // its clock) arms the timer again for the rest, so a parked drag
        // still springs without another pointer move.
        if (event.type === "TICK" && before.phase === "dwelling") {
          armTick(before);
        }
        return;
      }
      springLoadStateRef.current = next;
      if (next.phase === "dwelling") {
        // Arm (or re-arm on a restarted dwell) the single TICK timer.
        if (
          before.phase !== "dwelling" ||
          before.since !== next.since ||
          before.workspaceId !== next.workspaceId
        ) {
          armTick(next);
        }
        return;
      }
      clearSpringLoadTimer();
      if (next.phase === "fired") {
        runSpringLoadCommitRef.current(next.intent);
      }
    },
    [clearSpringLoadTimer, frameLoop, springLoadConfigRef],
  );
  return {
    springLoadChannelRef,
    dragIdentityRef,
    springLoadResolvedHoverRef,
    externalDragHoverPropRef,
    hostOnExternalDragHoverChangeRef,
    runSpringLoadCommitRef,
    clearSpringLoadTimer,
    sendSpringLoad,
  };
}
