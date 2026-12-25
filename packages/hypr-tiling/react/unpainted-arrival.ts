import type { FrameSource } from "@n-uf/motion/clock";

/**
 * The window between a workspace arrival and its first painted frame.
 *
 * A switched-to workspace just appears: what lands after the switch but before the browser paints it must not
 * animate. Two of this package's own animations read the window:
 *
 * - **The fold flip.** Treated as reduced motion while the window is open: no slide.
 * - **The pop-in.** A pane that appears while the window is open does not pop in, even beside a pane moved in with the
 *   switch (which stays, and would otherwise make the arrival look like panes opening into a layout).
 *
 * The panes' glides keep the same rule without this window. The leaf motion's layout motion (`@n-uf/motion`) never
 * glides from a rect no frame showed: a pane put in place by a jump (the arrival, a first mount, a resize, a new pane)
 * is seen once a frame of the shared loop has ended after it, and a target before that is a jump. In the browser that
 * frame ends in the same animation-frame batch that closes this window.
 *
 * The window opens in the arrival commit and closes at the next animation frame (before that frame paints), or when
 * the renderer unmounts. A hidden tab runs no frames, so the window stays open until the tab shows; a switch made
 * inside an animation-frame callback may close one frame late. Both are harmless. With no `requestAnimationFrame` the
 * clock's frames come from a timer, and the window closes at the next of them.
 */
export interface UnpaintedArrival {
  /** Open the window (the arrival commit). */
  begin(): void;
  /** Whether the window is open. */
  isOpen(): boolean;
  /** Close the window and cancel its frame (unmount). */
  dispose(): void;
}

/** A window on `frames`: the renderer's one frame loop. */
export function createUnpaintedArrival(frames: FrameSource): UnpaintedArrival {
  let open: boolean = false;
  let handle: number | null = null;
  const close = (): void => {
    open = false;
    if (handle != null) {
      frames.cancelFrame(handle);
      handle = null;
    }
  };
  return {
    begin(): void {
      close();
      open = true;
      handle = frames.requestFrame((): void => {
        handle = null;
        close();
      });
    },
    isOpen: (): boolean => open,
    dispose: close,
  };
}
