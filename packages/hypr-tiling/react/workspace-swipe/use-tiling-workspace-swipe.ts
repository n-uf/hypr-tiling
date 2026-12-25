/** The workspace swipe a host puts on an element of its own. */
import * as React from "react";
import {
  resolveSwipeConfig,
  type TilingSwipeConfig,
  type TilingWorkspaceSwipeSnapshot,
  type TilingWorkspaceSwipeTarget,
} from "../../engine/swipe-config";
import { switchWorkspace, type TilingWorkspace } from "../../engine/workspace-set";
import { useLatestRef } from "../use-latest-ref";
import type { TilingWorkspaceSetController } from "../use-tiling-workspace-set-controller";
import { readIdleSnapshot, useWorkspaceSwipeStore, type TilingWorkspaceSwipeStore } from "./store";
import { usePagedSwipe } from "./use-paged-swipe";
import { useRefElement } from "./use-ref-element";
import { useSwipeDrawing, type TilingWorkspaceSwipeOptions, type WorkspaceSwipeContext } from "./use-swipe-drawing";

/**
 * Swipe an element sideways to change workspace: the same swipe as the set-mode renderer's, on any element (a page
 * that lists the active workspace's panes, for one), over a workspace set controller. A committed swipe switches to
 * the neighbouring workspace (wrapping when `config.wrap`). Content that can still scroll that way, or that keeps its
 * gestures (`TILING_KEEP_SWIPE_ATTRIBUTE`), takes the swipe first; a swipe that starts at the screen's edge is the
 * system's. Under a {@link TilingWorkspaceSwipeScope} it publishes what {@link useWorkspaceSwipe} reads; it returns the
 * same snapshot.
 */
export function useTilingWorkspaceSwipe(
  elementRef: React.RefObject<HTMLElement | null>,
  controller: TilingWorkspaceSetController,
  options: TilingWorkspaceSwipeOptions = {},
): TilingWorkspaceSwipeSnapshot {
  const store: TilingWorkspaceSwipeStore = useWorkspaceSwipeStore();
  const element: HTMLElement | null = useRefElement(elementRef);
  // A config object made anew each render must not rebuild the swipe: it is keyed by its fields.
  const configKey: string = JSON.stringify(options.config ?? null);
  const config: TilingSwipeConfig = React.useMemo(
    (): TilingSwipeConfig => resolveSwipeConfig(JSON.parse(configKey) as Partial<TilingSwipeConfig> | null),
    [configKey],
  );
  const set = controller.set;
  const index: number = set.workspaces.findIndex((workspace: TilingWorkspace): boolean => workspace.id === set.activeId);
  const count: number = set.workspaces.length;
  const latest = useLatestRef<WorkspaceSwipeContext>({ controller, options, index, count, config });
  const { onState, settleGate } = useSwipeDrawing(latest, store);
  const onCommit = React.useCallback((target: TilingWorkspaceSwipeTarget): void => {
    const { controller: live, index: at, count: total, config: numbers } = latest.current;
    if (at < 0 || total === 0) {
      return;
    }
    const step: number = target === "next" ? 1 : -1;
    const to: number = numbers.wrap ? (at + step + total) % total : at + step;
    const workspace: TilingWorkspace | undefined = live.set.workspaces[to];
    if (workspace != null) {
      live.onWorkspacesChange(switchWorkspace(live.set, workspace.id));
    }
  }, [latest]);

  usePagedSwipe({
    element,
    // A finger: an element of a host's own (a page of panes) swipes by touch; the renderer's swipe takes the trackpad.
    wheel: false,
    touch: true,
    band: true,
    config,
    hasPrev: index > 0 || (config.wrap && count > 1),
    hasNext: (index >= 0 && index < count - 1) || (config.wrap && count > 1),
    blocked: false,
    onState,
    onCommit,
    settleGate,
  });
  // eslint-disable-next-line @typescript-eslint/unbound-method -- the store's methods are arrow functions
  return React.useSyncExternalStore(store.subscribe, store.getSnapshot, readIdleSnapshot);
}
