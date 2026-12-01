/**
 * The window between a workspace arrival and its first painted frame.
 *
 * A change that lands after a workspace switch but before the browser paints the new workspace must not animate: no
 * frame showed where it would start from. Two channels read this:
 *
 * - **Leaf motion (a stand-in).** A pane the leaf motion jumped in the window jumps again on a later commit in it,
 *   where it would otherwise glide from a rect that was never painted. This stands in for a layout-motion rule that
 *   belongs to `@n-uf/motion`: a target given before the first frame after a jump is a jump (a rect set by a jump and
 *   not yet presented on a frame was never drawn). Delete this half when the motion release with that rule is taken.
 *   A pane that was gliding from a painted rect keeps gliding, retargeted.
 * - **The fold flip.** Treated as reduced motion while the window is open: no slide. The flip is this package's own
 *   animation, so this half stays.
 *
 * The window opens in the arrival commit and closes at the next animation frame (before that frame paints), or when
 * the renderer unmounts. A hidden tab runs no frames, so the window stays open and changes snap until the tab shows;
 * a switch made inside an animation-frame callback closes one frame late. Both are harmless.
 */
export interface UnpaintedArrival {
  /** Open the window (the arrival commit); forgets the panes jumped in an earlier window. */
  begin(): void;
  /** Whether the window is open. */
  isOpen(): boolean;
  /** Note a pane (by tile id) the leaf motion jumped while the window is open. */
  noteJump(tileId: string): void;
  /** Whether the leaf motion jumped this pane in the open window. */
  jumpedInWindow(tileId: string): boolean;
  /** Close the window and cancel its frame (unmount). */
  dispose(): void;
}

type FrameScheduler = {
  request: (callback: () => void) => number;
  cancel: (handle: number) => void;
};

function browserFrames(): FrameScheduler | null {
  if (typeof requestAnimationFrame !== "function" || typeof cancelAnimationFrame !== "function") {
    return null;
  }
  return {
    request: (callback: () => void): number => requestAnimationFrame((): void => callback()),
    cancel: (handle: number): void => cancelAnimationFrame(handle),
  };
}

export function createUnpaintedArrival(frames: FrameScheduler | null = browserFrames()): UnpaintedArrival {
  let open: boolean = false;
  let handle: number | null = null;
  const jumped: Set<string> = new Set<string>();
  const close = (): void => {
    open = false;
    jumped.clear();
    if (handle != null) {
      frames?.cancel(handle);
      handle = null;
    }
  };
  return {
    begin(): void {
      close();
      // With no frame clock (no `requestAnimationFrame`) nothing is ever painted on a frame: no window.
      if (frames == null) {
        return;
      }
      open = true;
      handle = frames.request((): void => {
        handle = null;
        close();
      });
    },
    isOpen: (): boolean => open,
    noteJump(tileId: string): void {
      if (open) {
        jumped.add(tileId);
      }
    },
    jumpedInWindow: (tileId: string): boolean => open && jumped.has(tileId),
    dispose: close,
  };
}
