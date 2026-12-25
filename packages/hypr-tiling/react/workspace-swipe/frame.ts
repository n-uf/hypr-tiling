/** What a workspace swipe draws and publishes, worked out from the machine's state alone (no React). */
import { rubberBand, type PagedSwipeState } from "@n-uf/motion/gestures";
import type { TilingWorkspaceSwipePhase } from "../../engine/swipe-config";
import { swipePastEnd, swipePosition } from "../../engine/swipe-cues";

/** One frame of a workspace swipe, for an element that draws it itself ({@link useTilingWorkspaceSwipe}'s `draw`). */
export interface TilingWorkspaceSwipeFrame {
  /** Where the swipe is, as the snapshot's. */
  readonly phase: TilingWorkspaceSwipePhase;
  /** `-1..1`, as the snapshot's: negative towards the previous workspace; 0 towards a side with none. */
  readonly progress: number;
  /**
   * How far to move the element (CSS px, along x): it follows the finger, and past the first or last workspace it
   * gives a little (a rubber band). 0 at rest and while settling (slide from the last one drawn).
   */
  readonly offsetPx: number;
  /** While settling: how the swipe ended (a commit has switched the workspace already, towards `progress`'s sign). */
  readonly outcome?: "commit" | "cancel";
  /** Where the swipe is across the set, as the snapshot's `position`. */
  readonly position?: number;
  /** Which end the finger is held past, as the snapshot's `pastEnd`: draw the end cue (`offsetPx` is the band). */
  readonly pastEnd?: "first" | "last" | null;
}

/**
 * The px to draw an element at for a machine state: the travel against the finger, rubber-banded where nothing lies.
 * The set-mode renderer's stage draws its band from the same function as a `draw` host does (internal).
 */
export function workspaceSwipeOffsetPx(state: PagedSwipeState, sizePx: number): number {
  if (state.phase !== "tracking") {
    return 0;
  }
  // `travel > 0` is a finger moving left (towards next): the element moves left with it.
  const travel: number = state.travel;
  const towardsNothing: boolean = state.target === null && travel !== 0;
  const drawn: number = towardsNothing ? rubberBand(travel, sizePx) : Math.max(-sizePx, Math.min(sizePx, travel));
  return drawn === 0 ? 0 : -drawn;
}

/**
 * The facts a workspace swipe publishes beside its phase: where it is across the set and which end a finger is held
 * past. The index it started at is held from its first state to its last, so the commit (which moves the active index
 * mid-settle) never makes the position jump by a whole workspace. Every swipe publisher reads its facts from it: the
 * driver the renderer and the page stage run, and `useTilingWorkspaceSwipe`. Internal (no entry re-exports it);
 * exported for its test.
 */
export function createSwipeFacts(): (
  state: PagedSwipeState,
  activeIndex: number,
  count: number,
  wrap: boolean,
) => { position: number; pastEnd: "first" | "last" | null } | undefined {
  let start: number | null = null;
  let end: number | null = null;
  return (state, activeIndex, count, wrap) => {
    if (state.phase === "idle") {
      start = null;
      end = null;
      return undefined;
    }
    start ??= activeIndex;
    const at = (raw: number): number => swipePosition(raw, 0, count, wrap);
    if (state.phase === "settling") {
      end ??= state.outcome === "commit" && state.target != null ? start + (state.target === "next" ? 1 : -1) : start;
      return { position: at(start + state.progress), pastEnd: null };
    }
    if (state.phase === "lockout") return { position: at(end ?? start), pastEnd: null };
    return { position: at(start + state.progress), pastEnd: swipePastEnd(state, wrap) };
  };
}
