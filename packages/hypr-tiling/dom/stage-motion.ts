/**
 * How the boxes of a mounted tiling move: the engine's leaf motion on the mount's one frame loop, written to plain
 * elements. A box is laid out at its place and drawn on the way there: its frame (background, border, shadow) takes the
 * drawn size, its content keeps the size it is going to and is cut at the frame, so text never stretches or reflows.
 */
import type { TilingFrameLoop } from "../engine/frame-loop";
import { createLeafMotion, type LeafMotion, type LeafMotionFrame } from "../engine/leaf-motion";

/** One box on the stage: its element, and the content inside that keeps its own size while the box moves. */
export interface StageBox {
  readonly element: HTMLElement;
  readonly content: HTMLElement | null;
}

const px = (value: number): string => `${value}px`;

/** The content's length in a box of `target` px: all of it at rest, else what is left inside the frame's border. */
const contentLength = (drawn: number, target: number): string =>
  drawn === target ? "100%" : `calc(${px(target)} - 2 * var(--hpt-pane-border-width, 0px))`;

function writeBox({ element, content }: StageBox, { drawn, target, pop }: LeafMotionFrame): void {
  const { style } = element;
  const [dx, dy] = [drawn.x - target.x, drawn.y - target.y];
  const shift: string = dx === 0 && dy === 0 ? "" : `translate(${px(dx)}, ${px(dy)})`;
  style.left = px(target.x);
  style.top = px(target.y);
  style.width = px(drawn.width);
  style.height = px(drawn.height);
  // At rest there is no transform: a transformed box is the containing block of what the host fixes inside it.
  style.transform = pop == null ? shift : `${shift} scale(${pop.scale})`.trim();
  if (content == null) return;
  content.style.width = contentLength(drawn.width, target.width);
  content.style.height = contentLength(drawn.height, target.height);
  content.style.opacity = pop == null ? "" : String(pop.opacity);
}

/** The motion of the boxes `boxOf` names. */
export function createStageMotion(
  loop: TilingFrameLoop,
  boxOf: (id: string) => StageBox | undefined,
  reducedMotion: () => boolean,
): LeafMotion {
  return createLeafMotion({
    loop: loop.loop,
    reducedMotion,
    onWrite: (frames: ReadonlyArray<LeafMotionFrame>): void => {
      for (const frame of frames) {
        const box: StageBox | undefined = boxOf(frame.id);
        if (box != null) writeBox(box, frame);
      }
    },
  });
}
