import type { SWIPE_KEEP_ATTRIBUTE } from "@n-uf/motion/browser";

/**
 * Put on an element inside a pane whose content keeps its own gestures (a map, a carousel, a slider): a swipe that
 * starts on it never opens a folded pane or changes workspace. Empty for both axes, or `"x"` / `"y"` for one.
 */
export const TILING_KEEP_SWIPE_ATTRIBUTE = "data-swipe-keep" as const;
// Its value is the swipe's own (motion's): pinned here, so a change there fails the type check.
const KEEP_ATTRIBUTE_PINNED: typeof SWIPE_KEEP_ATTRIBUTE = TILING_KEEP_SWIPE_ATTRIBUTE;
void KEEP_ATTRIBUTE_PINNED;
