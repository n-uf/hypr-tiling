import {
  type FoldSwipeBlocks,
  type FoldSwipeParams,
  type FoldSwipeState,
  useFoldSwipeBlocks,
  useFoldSwipePagers,
  useFoldSwipeState,
} from "./fold-swipe/use-fold-swipe-parts";

export { releaseSpeedPxPerS } from "./fold-swipe/pager";

/**
 * Swipe to open a folded pane: every sideways fold's open side (marked by the renderer, see
 * `FOLD_FLIP_ATTRIBUTE`) runs a paged swipe whose one page is the side its rail lies on. The swipe's rules are the
 * paged swipe's: the nearest thing that way takes the gesture, so content that can still scroll that way goes first,
 * the fold next (it is inside the workspace swipe's element), and any other way goes on to the workspace swipe.
 *
 * From its first tracked frame a swipe towards the rail pulls the folded pane in beside the open side, as one strip
 * (`fold-strip.ts`): the folded side is drawn as it will be open (the renderer marks where it stands, see
 * `FOLD_INCOMING_ATTRIBUTE`). On the lift the strip settles from where the finger left it, at the finger's speed: to
 * the end on a commit, which calls `onFlip` (it says whether the fold turns; one that doesn't settles back at once),
 * or back to 0. The machine is told `settled` only when the strip has ended, and nothing arms while a fold turns in
 * the section (`isFoldTurnRunningOver`), nor while `blocked` (a pane lifted by a drag).
 *
 * With `wheel` a trackpad's sideways run swipes the same way. Two things keep a swipe's momentum from doing a second
 * one: while any fold turns the layout takes the trackpad and does nothing with it, and for `lockoutMs` after a
 * trackpad turned a fold or changed workspace (`workspaceWheeledAt`) it takes the trackpad and a finger. Momentum still
 * running then stays taken until the trackpad rests `wheelIdleMs`; what comes after that is a new swipe. A turn hands
 * the open side to another element, whose new pager never saw the run, so every pager that starts (or stops being
 * blocked) mid-run is told the run is taken.
 */
export function useFoldSwipe(params: FoldSwipeParams): void {
  const state: FoldSwipeState = useFoldSwipeState(params);
  const blocks: FoldSwipeBlocks = useFoldSwipeBlocks(params, state);
  useFoldSwipePagers(params, state, blocks);
}
