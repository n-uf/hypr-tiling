import { createFrameLoop, type FrameLoop } from "@n-uf/motion";
import { createBrowserClock } from "@n-uf/motion/browser";

/** The frame loop every renderer's leaf motion shares (created on first use, in the browser). */
let sharedLoop: FrameLoop | null = null;

/** The one frame loop leaf motion steps and draws on. */
export function leafMotionFrameLoop(): FrameLoop {
  if (sharedLoop == null) {
    sharedLoop = createFrameLoop({ clock: createBrowserClock() });
  }
  return sharedLoop;
}
