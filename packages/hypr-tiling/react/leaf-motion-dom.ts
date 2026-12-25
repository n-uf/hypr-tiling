/**
 * The DOM half of leaf motion (`engine/leaf-motion.ts` is the DOM-free half):
 * where a leaf is laid out, and how a `LeafMotionFrame` is drawn.
 *
 * Each leaf is a renderer-owned wrapper (`[data-hpt-leaf]`, laid out by the
 * flex/master geometry) holding the tile root (the content) and a frame layer
 * (`[data-hpt-leaf-frame]`). At rest the frame is hidden and nothing is written:
 * the leaf looks exactly as it did before leaf motion existed. While it moves:
 *
 * - the wrapper is translated by `reveal.dx, dy` (plus a uniform scale and
 *   opacity while it pops in) — never scaled per axis;
 * - the frame layer takes the tile root's chrome (background, border, radius,
 *   shadow, backdrop filter, copied once from its computed style when the move
 *   starts) and is drawn at the DRAWN size, behind the content;
 * - the tile root keeps its layout at the target size, its own chrome is made
 *   transparent (the frame draws it) and its content is clipped to the drawn
 *   size (`clip-path: inset(0 clipRight clipBottom 0 round …)`).
 *
 * So text is never stretched, a shrinking leaf shows its own background closing
 * in, and a growing one reveals content already laid out at its new size.
 */
export { resolveLeafContent } from "./leaf-motion-dom/chrome-swap";
export { leafMotionFrameLoop } from "./leaf-motion-dom/frame-loop";
export {
  leafFrameChange,
  measureLeafFrame,
  measureLeafLayoutRect,
  type LeafFrameChange,
  type LeafFrameGeometry,
} from "./leaf-motion-dom/measure";
export { reportLeafMotionProbe, type LeafMotionProbe } from "./leaf-motion-dom/probe";
export { clearLeafMotion, writeGroupStripMotion, writeLeafMotionFrame } from "./leaf-motion-dom/write-frame";
