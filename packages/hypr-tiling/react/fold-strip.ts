import { settleValue, SETTLE_TEMPO, type FrameLoop, type MotionValue, type Settle } from "@n-uf/motion";
import type { TilingFoldSide } from "../engine/fold-plan";
import { foldStripEndPx, foldStripOffsets } from "../engine/fold-swipe";
import type { FoldIncomingBox } from "./fold-lookup";
import { beginFoldTurn, holdSection, releaseSection } from "./fold-section-hold";
import { leafMotionFrameLoop } from "./leaf-motion-dom";

/**
 * A fold's turn while a finger drives it: the open side and the pane coming in, drawn as one strip
 * (`foldStripOffsets`) from one settle value. The swipe makes it at its first tracked frame and moves it; on the lift
 * it settles to the end (a commit) or back to 0 (a cancel). A commit's turn is handed to the flip
 * (`FoldFlipCapture`) when React commits it: from then the strip draws the flip's clone instead of the open side, from
 * the same value, so nothing jumps. Until that hand-over the strip holds its end, whatever the settle does.
 *
 * Everything it writes on the page (the incoming pane's place and its inertness, each transform, the section's clip)
 * is recorded with the value it found, and given back on every end, only where the page still holds what the strip
 * wrote (React owns the incoming pane's `display` once it opens).
 */

/** How the strip ended: settled after a commit or a cancel, or stopped where it was. */
export type FoldStripEnd = "commit" | "cancel" | "abort";

/** Where the strip is: following the finger, settling to an end, handed to the flip, or done. */
export type FoldStripPhase = "tracking" | "committing" | "cancelling" | "adopted" | "ended";

export interface FoldStripOptions {
  readonly splitId: string;
  readonly section: HTMLElement;
  /** The open side, the swipe's element. */
  readonly outgoing: HTMLElement;
  /** The folded side, drawn as it will be open. */
  readonly incoming: HTMLElement;
  /** Where the incoming pane stands once open, relative to the section. */
  readonly box: FoldIncomingBox;
  /** +1 when the second side opens (the pane comes in from the right), −1 when the first does. */
  readonly sign: 1 | -1;
  /** The side a commit opens. */
  readonly opens: TilingFoldSide;
  readonly reducedMotion: () => boolean;
  /** Called once, when the strip has ended and given everything back. */
  readonly onEnd: (how: FoldStripEnd) => void;
  readonly loop?: FrameLoop;
}

export interface FoldStrip {
  readonly splitId: string;
  readonly section: HTMLElement;
  readonly opens: TilingFoldSide;
  readonly phase: FoldStripPhase;
  /** The offset drawn now (px along x). */
  readonly offset: number;
  /** The offset a commit ends at; the follow is capped there. */
  readonly endPx: number;
  /** The incoming pane's mark as the strip read it (a rerender that changes it ends the strip). */
  readonly incomingMark: string | null;
  /** While tracking: draw at `d`. */
  track(d: number): void;
  /** The finger lifted: settle to the end (`commit`) or back to 0, starting at `velocityPxPerS` (along x). */
  release(outcome: "commit" | "cancel", velocityPxPerS: number): void;
  /** A commit that turned nothing: settle back to 0 from where it is. */
  revert(): void;
  /**
   * The flip takes the commit (React committed the turn): from now the strip draws `clone` (the open side's capture,
   * null under reduced motion) and the incoming pane in its open place. `removeClone` is called when it ends. Returns
   * whether it took it (only a committing strip does).
   */
  adopt(clone: HTMLElement | null, removeClone: () => void): boolean;
  /** Stop now and give everything back (not once the flip has taken it). */
  abort(): void;
  /** A flip on top of this one: once handed over, finish at the end now. */
  settleNow(): void;
}

const strips: Map<HTMLElement, FoldStrip> = new Map<HTMLElement, FoldStrip>();

/** The strip turning a fold in `section`, if one is. */
export function foldStripOf(section: HTMLElement): FoldStrip | undefined {
  return strips.get(section);
}

/** The strips turning folds in `root` or inside it. */
export function foldStripsWithin(root: HTMLElement): ReadonlyArray<FoldStrip> {
  return [...strips.values()].filter((strip: FoldStrip): boolean => root.contains(strip.section));
}

/** The settle's rest: coarse enough that a gesture is free again as soon as the eye sees it stop. */
const STRIP_REST_DELTA_PX: number = 0.5;

/**
 * How far from its target a critically damped settle (tempo `omega`) gets when it starts `a` px from it, moving away
 * at `v` px/s: `x(t) = (a + (v + omega·a)·t)·e^(−omega·t)` peaks at `((v + omega·a) / omega)·e^(−v / (v + omega·a))`.
 */
function settlePeakPx(a: number, v: number, omega: number): number {
  const k: number = v + omega * a;
  return k <= 0 ? a : (k / omega) * Math.exp(-v / k);
}

/**
 * The speed a settle from `d` to `target` starts at, from the finger's `velocity` (px/s). Towards the target it is
 * kept (the settle caps it at its launch speed). Away from it the settle carries it and turns around: it is cut so
 * that turn never passes `lo` or `hi` (0 and the turn's end), so the strip stays between its two ends whatever the
 * finger did. A bound on a settle is motion's to own (a settle that stays between two values); until it has one, the
 * strip computes it here from the settle's closed form.
 */
export function stripReleaseVelocity(d: number, target: number, velocity: number, lo: number, hi: number, omega: number): number {
  if (!Number.isFinite(velocity) || velocity === 0) return 0;
  if (Math.sign(velocity) === Math.sign(target - d)) return velocity;
  const away: number = Math.abs(d - target);
  const room: number = Math.max(0, velocity > 0 ? hi - target : target - lo);
  if (settlePeakPx(away, Math.abs(velocity), omega) <= room) return velocity;
  if (away >= room) return 0;
  let low: number = 0;
  let high: number = Math.abs(velocity);
  for (let i = 0; i < 40; i += 1) {
    const mid: number = (low + high) / 2;
    if (settlePeakPx(away, mid, omega) <= room) low = mid;
    else high = mid;
  }
  return Math.sign(velocity) * low;
}

type StyleName = "display" | "position" | "left" | "top" | "width" | "height" | "zIndex" | "pointerEvents" | "transform";

interface Written {
  readonly found: string;
  wrote: string;
}

/** Inline style values written on one element, each with the value found before. */
class InlineWrites {
  private readonly styles: Map<StyleName, Written> = new Map<StyleName, Written>();
  private readonly attributes: Map<string, string | null> = new Map<string, string | null>();

  constructor(readonly element: HTMLElement) {}

  set(name: StyleName, value: string): void {
    const found: string = this.element.style[name];
    this.element.style[name] = value;
    // What the page holds now, as the browser reads it back (it normalises: `translateX(-159.5412px)` reads back
    // `translateX(-159.541px)`), so a later restore recognises its own value.
    const wrote: string = this.element.style[name];
    const written: Written | undefined = this.styles.get(name);
    if (written == null) this.styles.set(name, { found, wrote });
    else written.wrote = wrote;
  }

  attribute(name: string, value: string): void {
    if (!this.attributes.has(name)) this.attributes.set(name, this.element.getAttribute(name));
    this.element.setAttribute(name, value);
  }

  /** Gives back `names` (all when omitted) where the element still holds what was written. */
  restore(names?: ReadonlyArray<StyleName>): void {
    for (const [name, written] of [...this.styles]) {
      if (names != null && !names.includes(name)) continue;
      if (this.element.style[name] === written.wrote) this.element.style[name] = written.found;
      this.styles.delete(name);
    }
    if (names == null) this.restoreAttributes();
  }

  restoreAttributes(): void {
    for (const [name, found] of this.attributes) {
      if (found == null) this.element.removeAttribute(name);
      else this.element.setAttribute(name, found);
    }
    this.attributes.clear();
  }
}

/** The inline place of the pane coming in while it is dragged (given back when the flip takes it in the flow). */
const PLACE: ReadonlyArray<StyleName> = ["display", "position", "left", "top", "width", "height", "zIndex", "pointerEvents"];

export function createFoldStrip(options: FoldStripOptions, startPx: number): FoldStrip {
  const { section, outgoing, incoming, box, sign } = options;
  const endPx: number = foldStripEndPx(sign, box.width);
  const incomingWrites: InlineWrites = new InlineWrites(incoming);
  const outgoingWrites: InlineWrites = new InlineWrites(outgoing);
  let cloneWrites: InlineWrites | null = null;
  let removeClone: (() => void) | null = null;
  let endTurn: (() => void) | null = null;
  let phase: FoldStripPhase = "tracking";
  const incomingMark: string | null = incoming.getAttribute("data-hpt-fold-incoming");

  holdSection(section);
  incomingWrites.set("display", "flex");
  incomingWrites.set("position", "absolute");
  incomingWrites.set("left", `${box.left}px`);
  incomingWrites.set("top", `${box.top}px`);
  incomingWrites.set("width", `${box.width}px`);
  incomingWrites.set("height", box.height == null ? "auto" : `${box.height}px`);
  incomingWrites.set("zIndex", "1");
  incomingWrites.set("pointerEvents", "none");
  incomingWrites.attribute("inert", "");
  incomingWrites.attribute("aria-hidden", "true");

  const value: MotionValue<number, Settle<number>> = settleValue(options.loop ?? leafMotionFrameLoop(), startPx, {
    omega: SETTLE_TEMPO.default,
    restDelta: STRIP_REST_DELTA_PX,
    reducedMotion: options.reducedMotion,
  });

  const draw = (d: number): void => {
    if (phase === "ended") return;
    const { outgoingPx, incomingPx } = foldStripOffsets(d, sign, box.width);
    (cloneWrites ?? outgoingWrites).set("transform", outgoingPx === 0 ? "" : `translateX(${outgoingPx}px)`);
    incomingWrites.set("transform", `translateX(${incomingPx}px)`);
  };

  const end = (how: FoldStripEnd): void => {
    if (phase === "ended") return;
    phase = "ended";
    stopDrawing();
    stopRest();
    value.dispose();
    incomingWrites.restore();
    outgoingWrites.restore();
    cloneWrites = null;
    removeClone?.();
    removeClone = null;
    releaseSection(section);
    endTurn?.();
    endTurn = null;
    if (strips.get(section) === strip) strips.delete(section);
    options.onEnd(how);
  };

  const rested = (): void => {
    if (phase === "cancelling") end("cancel");
    else if (phase === "adopted") end("commit");
    // committing: hold the end until the flip takes it.
  };

  const stopDrawing: () => void = value.subscribe(draw);
  const stopRest: () => void = value.onSettle(rested);

  // Target first, then the finger's speed: the settle starts at that speed (capped), so it doesn't jump at the lift.
  const settleTo = (target: number, velocity: number): void => {
    const d: number = value.value;
    value.set(target, {
      velocity: stripReleaseVelocity(d, target, velocity, Math.min(0, endPx), Math.max(0, endPx), SETTLE_TEMPO.default),
    });
  };

  const strip: FoldStrip = {
    splitId: options.splitId,
    section,
    opens: options.opens,
    endPx,
    incomingMark,
    get phase(): FoldStripPhase {
      return phase;
    },
    get offset(): number {
      return value.value;
    },
    track(d: number): void {
      if (phase !== "tracking") return;
      // The value's listener draws it.
      value.jump(d);
    },
    release(outcome: "commit" | "cancel", velocityPxPerS: number): void {
      if (phase !== "tracking") return;
      phase = outcome === "commit" ? "committing" : "cancelling";
      endTurn = beginFoldTurn(section);
      settleTo(outcome === "commit" ? endPx : 0, velocityPxPerS);
    },
    revert(): void {
      if (phase !== "committing") return;
      phase = "cancelling";
      settleTo(0, value.velocity);
      if (!value.moving) end("cancel");
    },
    adopt(clone: HTMLElement | null, remove: () => void): boolean {
      if (phase !== "committing") return false;
      phase = "adopted";
      removeClone = remove;
      // The incoming pane is in the flow at its open place now: only its transform stays the strip's.
      incomingWrites.restore(PLACE);
      incomingWrites.restoreAttributes();
      // The open side is folded now (hidden): the clone stands in for it.
      outgoingWrites.restore();
      cloneWrites = clone == null ? null : new InlineWrites(clone);
      draw(value.value);
      if (clone == null || !value.moving) end("commit");
      return true;
    },
    abort(): void {
      if (phase === "adopted" || phase === "ended") return;
      end("abort");
    },
    settleNow(): void {
      if (phase !== "adopted") return;
      end("commit");
    },
  };
  strips.set(section, strip);
  draw(startPx);
  return strip;
}
