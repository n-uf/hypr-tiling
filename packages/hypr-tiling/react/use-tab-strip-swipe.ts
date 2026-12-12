import type { TilingSwipeConfig } from "../engine/swipe-config";
import { usePagedSwipe } from "./use-workspace-swipe";

function nothing(): void {}

/**
 * Swipe along a group's tab strip to switch its tabs (touch): the same paged swipe as the workspaces', whose pages are
 * the tab before the active one and the tab after it. A finger moving left goes to the next tab, as it goes to the
 * next workspace. It is the nearest swipe there, and a strip at its first or last tab leaves that way to the fold or
 * the workspace. Nothing follows the finger: the tab switches when the swipe commits.
 */
export function useTabStripSwipe(params: {
  element: HTMLElement | null;
  enabled: boolean;
  /** A pane is being dragged: no swipe starts, and one in progress gives way. */
  blocked: boolean;
  activeIndex: number;
  count: number;
  config: TilingSwipeConfig;
  onSwitch: (index: number) => void;
}): void {
  const { element, enabled, blocked, activeIndex, count, config, onSwitch } = params;
  usePagedSwipe({
    element: enabled ? element : null,
    wheel: false,
    touch: true,
    band: false,
    // `wrap` is the workspaces': past the last tab comes the fold or the next workspace, not the first tab.
    config: { ...config, wrap: false },
    hasPrev: activeIndex > 0,
    hasNext: activeIndex < count - 1,
    blocked,
    onState: nothing,
    onCommit: (target): void => onSwitch(activeIndex + (target === "next" ? 1 : -1)),
  });
}
