/** A divider drag without a view: one ratio per frame, each side stopping at its own bounds. */
import type { TilingFrameLoop } from "../frame-loop";
import { boundedRatio, type StageDivider } from "./stage";
import type { TilingPointerInput, TilingViewPort } from "./types";

export interface HandleDragHost {
  readonly loop: TilingFrameLoop;
  readonly divider: (handleId: string) => StageDivider | null;
  readonly port: () => TilingViewPort | null;
  readonly batch: (run: () => void) => void;
  /** Store the split's ratio. */
  readonly setRatio: (handleId: string, ratio: number) => void;
  /** The drag is over and moved the divider: the layout is reconciled as after any gesture. */
  readonly settled: () => void;
}

export interface HandleDrag {
  /** The divider being dragged, or `null`. */
  readonly handleId: () => string | null;
  readonly pointerId: () => number | null;
  readonly press: (handleId: string, event: TilingPointerInput) => void;
  readonly move: (event: TilingPointerInput) => void;
  /** Every end is the same: the ratio the last frame showed stays, and a move still waiting is dropped. */
  readonly end: () => void;
  /** Something changed under the drag: it ends where its divider is gone or folded away. The layout stays as it is. */
  readonly rebase: () => void;
  /** Drop the drag, telling nobody. */
  readonly dispose: () => void;
}

interface Grip {
  readonly handleId: string;
  readonly pointerId: number;
  readonly from: number;
  readonly ratio: number;
  moved: boolean;
}

const SAMPLE_KEY: string = "handle-drag";

export function createHandleDrag(host: HandleDragHost): HandleDrag {
  let grip: Grip | null = null;

  const along = (divider: StageDivider, event: TilingPointerInput): number => (divider.split.axis === "horizontal" ? event.x : event.y);

  const letGo = (): Grip | null => {
    const held: Grip | null = grip;
    grip = null;
    host.loop.endDragPointerUp(SAMPLE_KEY);
    if (held != null) host.port()?.releasePointer(held.pointerId);
    return held;
  };

  const step = (event: TilingPointerInput): void =>
    host.batch((): void => {
      const divider: StageDivider | null = grip == null ? null : host.divider(grip.handleId);
      if (grip == null || divider == null) return;
      const travel: number = along(divider, event) - grip.from;
      // A press that never moves stores nothing: the drawn ratio may be one a floor moved, not the one that was set.
      if (travel === 0 && !grip.moved) return;
      grip.moved = true;
      host.setRatio(grip.handleId, boundedRatio(divider, grip.ratio + travel / divider.extentPx));
    });

  return {
    handleId: (): string | null => grip?.handleId ?? null,
    pointerId: (): number | null => grip?.pointerId ?? null,
    press(handleId: string, event: TilingPointerInput): void {
      const divider: StageDivider | null = host.divider(handleId);
      if (divider == null) return;
      grip = { handleId, pointerId: event.pointerId, from: along(divider, event), ratio: divider.ratio, moved: false };
      host.port()?.capturePointer(event.pointerId);
    },
    move(event: TilingPointerInput): void {
      host.loop.scheduleLatest(SAMPLE_KEY, (): void => step(event));
    },
    end(): void {
      host.batch((): void => {
        if (letGo()?.moved === true) host.settled();
      });
    },
    rebase(): void {
      if (grip != null && host.divider(grip.handleId) == null) letGo();
    },
    dispose(): void {
      letGo();
    },
  };
}
