import type { GroupTitleSkin } from "./group-title-actions";

/**
 * Each home skin's keyboard focus ring for the buttons its own tiles draw (maximize, group, ungroup, commit,
 * cancel): the ring that skin's dividers draw. The renderer's chrome stylesheet removes the browser's outline inside
 * the tiling root, so without it a button reached with Tab shows nothing. It is a box-shadow, which forced colors
 * drop; there the library's own outline shows instead.
 */
export const SKIN_FOCUS_RING: Readonly<Record<GroupTitleSkin, string>> = {
  mosaic: "focus-visible:ring-2 focus-visible:ring-amber-300/55",
  editorial: "rounded-[2px] focus-visible:ring-2 focus-visible:ring-[#241f17]/45",
  canvas: "focus-visible:ring-2 focus-visible:ring-cyan-300/60",
};
