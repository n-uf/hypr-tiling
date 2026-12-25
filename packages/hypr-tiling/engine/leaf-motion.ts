/**
 * Leaf motion: how every pane moves between layouts, DOM-free.
 *
 * Built on `@n-uf/motion`'s layout motion (`createLayoutMotion`): one item per
 * leaf (keyed by leaf id) on the host's frame loop. The renderer reads each
 * leaf's LAYOUT rect after a commit and hands it over as the leaf's target; the
 * leaf launches toward it from where it is DRAWN (never from a re-measured DOM
 * rect), follows `distance · e^(−ω·t)` and never passes it, so a retarget
 * mid-flight carries on from the drawn rect without a jump, an overshoot or a
 * size wobble.
 *
 * What is written per frame is a {@link LeafMotionFrame}: the drawn rect, the
 * layout rect, and the `reveal` of one into the other (the leaf is moved by
 * `dx, dy`, its frame drawn at the drawn size, its content clipped; content is
 * laid out once at the target size and never scaled). A newly opened leaf also
 * gets a uniform pop-in (scale 0.87 → 1 with opacity). Held leaves (a divider
 * drag, a pointer) sit exactly where they are put.
 *
 * A leaf never glides from a rect that was never painted, a rule the layout
 * motion keeps: a rect put by a jump (a first mount, a resize, a new leaf) is
 * seen once a frame of the loop has ended after it, and a target before that
 * is a jump. A held or handed-over rect is on screen, and a target right after
 * it glides.
 *
 * This module keeps what the layout motion leaves to its host: the leaf frame
 * the renderer draws, `active` (true only while a leaf moves or pops in, so a
 * frame that only draws a change never toggles it), and the stepped `time` (the
 * deltas of the frames that moved something). A change made between frames is
 * drawn by {@link LeafMotion.flush}, or on the next frame when the host doesn't
 * flush.
 *
 * Nothing here touches the DOM: the host passes a frame loop (a browser clock in
 * the app, `createFakeClock()` in tests) and an `onWrite` that draws the frames.
 */
export * from "./leaf-motion/types";
export { settleOmegaForDurationMs } from "./leaf-motion/helpers";
export * from "./leaf-motion/motion";
