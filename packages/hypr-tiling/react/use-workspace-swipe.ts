/**
 * Swiping between workspaces. The swipe itself is `@n-uf/motion`'s paged swipe on an element (`pagedSwipeOn`: the
 * machine, the touch and wheel listeners, the nearest-thing-that-way walk, the screen's edge); this module binds it to
 * workspace paging and publishes what a tab strip reads.
 *
 * - The set-mode renderer runs one on its root (`useWorkspaceSwipeDriver`, internal).
 * - {@link useTilingWorkspaceSwipe} puts one on any element, over a workspace set controller (a page that lists a
 *   workspace's panes, for one).
 * - {@link useWorkspaceSwipe} reads the swipe in progress under a {@link TilingWorkspaceSwipeScope}.
 *
 * ```tsx
 * <TilingWorkspaceSwipeScope>
 *   <HostTabStrip />      // const { progress, target, phase } = useWorkspaceSwipe();
 *   <TilingRenderer workspaces={set} onWorkspacesChange={setSet}
 *                   interaction={{ workspaces: { switch: { wheelSwipe: true } } }} />
 * </TilingWorkspaceSwipeScope>
 * ```
 */
export { TILING_KEEP_SWIPE_ATTRIBUTE } from "./workspace-swipe/keep-attribute";
export { createSwipeFacts, workspaceSwipeOffsetPx, type TilingWorkspaceSwipeFrame } from "./workspace-swipe/frame";
export {
  TilingWorkspaceSwipeScope,
  createWorkspaceSwipeStore,
  useWorkspaceSwipe,
  useWorkspaceSwipeStore,
  type TilingWorkspaceSwipeStore,
} from "./workspace-swipe/store";
export { useConfigByValue, usePagedSwipe, type TilingSwipeOutcome } from "./workspace-swipe/use-paged-swipe";
export type { TilingWorkspaceSwipeOptions } from "./workspace-swipe/use-swipe-drawing";
export { useTilingWorkspaceSwipe } from "./workspace-swipe/use-tiling-workspace-swipe";
export { useWorkspaceSwipeDriver, type UseWorkspaceSwipeDriverParams } from "./workspace-swipe/use-workspace-swipe-driver";
