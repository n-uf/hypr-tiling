import type { FrameLoop, PopIn, Rect, RevealFrame } from "@n-uf/motion";

/** Hyprland's `popin 87%`: where an opening leaf's uniform scale starts. */
export const LEAF_MOTION_POP_IN_FROM: number = 0.87;

/** One leaf's state for a frame, as the host draws it. */
export interface LeafMotionFrame {
  readonly id: string;
  /** Where the leaf is drawn this frame (container px). */
  readonly drawn: Rect;
  /** Where the leaf is laid out: its target. */
  readonly target: Rect;
  /** How to draw `drawn` with content laid out at `target`. */
  readonly reveal: RevealFrame;
  /** The pop-in of an opening leaf, or `null` once it has fully opened. */
  readonly pop: PopIn | null;
  /**
   * A held pane's look it lands from ({@link LeafMotion.handover}), settling
   * to full and solid: a uniform scale about the drawn rect's top-left and an
   * opacity; `null` once it has settled.
   */
  readonly look: LeafMotionLook | null;
  /** Whether the leaf is still moving (or popping in). */
  readonly moving: boolean;
}

/** A look a leaf is drawn with on top of its rect: a uniform scale (about the drawn rect's top-left) and an opacity. */
export interface LeafMotionLook {
  readonly scale: number;
  readonly opacity: number;
}

/** What a write sees of the frame it draws. */
export interface LeafMotionTick {
  /** The stepped time in ms: the deltas of the frames that moved a leaf, summed since the motion was created. */
  readonly time: number;
  /** The delta this frame was stepped by (0 for a write outside the loop). */
  readonly delta: number;
}

/** Options of {@link createLeafMotion}. */
export interface LeafMotionOptions {
  /** The frame loop the leaves step and are drawn on (`layout` phase). */
  readonly loop: FrameLoop;
  /** The tempo in 1/s (default `SETTLE_TEMPO.default`, 90 % in 92 ms). */
  readonly omega?: number;
  /** Read on every new target: when true, leaves snap instead of gliding and open without a pop-in. */
  readonly reducedMotion?: () => boolean;
  /** Draw these leaves (only the ones whose drawn state changed). */
  readonly onWrite: (frames: ReadonlyArray<LeafMotionFrame>, tick: LeafMotionTick) => void;
  /** Called when the motion starts (a leaf begins to move) and when every leaf has come to rest. */
  readonly onActiveChange?: (active: boolean) => void;
}

/** The leaf motion surface the renderer drives. */
export interface LeafMotion {
  /** The tempo in 1/s. */
  readonly omega: number;
  /** Whether any leaf is moving or popping in. */
  readonly active: boolean;
  /** The stepped time in ms (the deltas of the frames that moved a leaf, summed). */
  readonly time: number;
  /**
   * The leaf's new layout rect. A known leaf glides there from where it is
   * drawn; an unknown leaf appears there at once. Under reduced motion it snaps.
   *
   * `layout` is where the leaf's element is laid out when that is not `rect`
   * (a lifted pane, laid out once where it was picked up, settling toward the
   * pointer); default `rect`. The frame is drawn relative to it.
   */
  target(id: string, rect: Rect, layout?: Rect): void;
  /**
   * Put the leaf exactly at `rect`, at rest (first mount, a snap). "Be here":
   * until a frame has ended after it, a `target` is a jump too, since no frame
   * showed `rect`.
   */
  jump(id: string, rect: Rect): void;
  /**
   * Hold the leaf 1:1 at `rect` (a divider or a pointer owns it); the next
   * `target` launches from there, even before a frame: a held rect is on
   * screen. `layout` as in {@link LeafMotion.target}.
   */
  hold(id: string, rect: Rect, layout?: Rect): void;
  /** Pop the leaf in (uniform scale + opacity from {@link LEAF_MOTION_POP_IN_FROM}); a no-op under reduced motion. */
  open(id: string): void;
  /**
   * A held pane lands from its look: it is put at `rect` (where it was drawn,
   * before the scale) with `look`, and the look settles to full and solid on
   * the leaf's tempo while the next {@link LeafMotion.target} glides the rect
   * into place, so the box it is seen as never jumps, even when that target
   * comes before a frame: `rect` is where the pane was seen. Under reduced
   * motion it is put at `rect` with no look.
   */
  handover(id: string, rect: Rect, look: LeafMotionLook): void;
  /** Drop the leaf's look at once (it is held again: the holder draws the look). */
  endHandover(id: string): void;
  /**
   * The frame the leaf rects are measured in (the leaves' container) moved by
   * (`dx`, `dy`) on screen, and no leaf moved on screen: every rect the motion
   * holds (drawn, goal, layout) is moved into the new frame, and nothing else
   * changes. Each leaf keeps its speed, its pop-in and look, and whether a
   * jumped rect has been seen: a rect no frame showed still never starts a
   * glide. The layout motion's `rebase`, with the leaves' own rects.
   *
   * It comes first in a commit: every rect given after it is in the new frame.
   * Never use it to move leaves. `except`: leaves not measured in that frame.
   * The moved leaves are drawn by the next {@link LeafMotion.flush}.
   */
  rebase(dx: number, dy: number, options?: { readonly except?: Iterable<string> }): void;
  /** Forget a leaf (it left the layout). */
  remove(id: string): void;
  /** Forget every leaf not in `ids`. */
  retain(ids: ReadonlySet<string>): void;
  /** Whether the leaf is known. */
  has(id: string): boolean;
  /** Where the leaf is drawn now, or `null` for an unknown leaf. */
  drawn(id: string): Rect | null;
  /** The leaf's current frame, or `null` for an unknown leaf. */
  frame(id: string): LeafMotionFrame | null;
  /** Every known leaf id. */
  ids(): ReadonlyArray<string>;
  /** Change the tempo; leaves in flight carry on at the new tempo. */
  configure(options: { readonly omega?: number }): void;
  /**
   * Draw every leaf whose target or hold changed since the last write, now
   * (outside the loop). The renderer calls it at the end of its layout effect so
   * the frame painted right after a commit already shows the leaves where they
   * are drawn, not at their new layout (no one-frame snap).
   */
  flush(): void;
  /** Stop stepping and forget every leaf. */
  dispose(): void;
}
