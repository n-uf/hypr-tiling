/**
 * Swipe cues: what a workspace swipe draws to say "this is a workspace boundary" or "this is the first / last one"
 * (`interaction.workspaces.switch.cues`). Cues are drawing only, computed from the swipe's live state by the pure
 * functions here; they keep no state and never change what a swipe does. They act only where a stage is drawn
 * (`transition` `"slide"` or `"fade"`): `between` under `"slide"`, `ends` under both.
 */

/** What separates the two pages while a swipe crosses a workspace boundary. */
export type TilingSwipeCuesBetween = "none" | "gap" | "label" | "cards";

/** What a finger held past the first or last workspace shows. There is no "off": the band is the least it shows. */
export type TilingSwipeCuesEnds = "band" | "hatch" | "wall";

/**
 * The swipe cues (`interaction.workspaces.switch.cues`): `between` under `"slide"`, `ends` under `"slide"` and
 * `"fade"`. With `transition: "none"`, the default, or under reduced motion, nothing is drawn. While a swipe is held,
 * the incoming side shows a card with the workspace's name and up to four pane titles (then "+N").
 *
 * `between`: `"label"` (default), a 44 px shaded band with the incoming workspace's name in a pill; `"gap"`, a 32 px
 * shaded band; `"cards"`, both pages shrink a little, framed, 28 px apart; `"none"`, the two pages flush.
 *
 * `ends`: `"wall"` (default), a rubber band, a hatched strip and the word from `endLabels`; `"hatch"`, a rubber band
 * and a hatched strip; `"band"`, a rubber band alone.
 *
 * Colours, as CSS custom properties on any ancestor: `--hpt-swipe-gap-color` for the band (default
 * `rgb(127 127 127 / 0.18)`); `--hpt-swipe-chip-color`, `-text`, `-border`, `-radius`, `-font`, `-transform` and
 * `-tracking` for the name pill, set to the host's active workspace tab (without them the band's grey one step
 * stronger, with the page's text); `--hpt-swipe-card-surface` and `--hpt-swipe-card-text` for the card (without them
 * the theme's pane surface).
 */
export interface TilingSwipeCues {
  /** What separates the two workspaces while a swipe crosses (under `"slide"`). Default `"label"`. */
  between?: TilingSwipeCuesBetween;
  /** What a finger held past the first or last workspace shows (under `"slide"` and `"fade"`). Default `"wall"`. */
  ends?: TilingSwipeCuesEnds;
}

/** Resolved {@link TilingSwipeCues}. */
export interface ResolvedTilingSwipeCues {
  /** What separates the two workspaces while a swipe crosses. */
  readonly between: TilingSwipeCuesBetween;
  /** What a finger held past the first or last workspace shows. */
  readonly ends: TilingSwipeCuesEnds;
}

/** The defaults: the incoming name in the gap, and a wall at the ends. */
export const TILING_SWIPE_CUES_DEFAULTS: ResolvedTilingSwipeCues = Object.freeze({ between: "label", ends: "wall" });

const BETWEEN: ReadonlySet<string> = new Set<TilingSwipeCuesBetween>(["none", "gap", "label", "cards"]);
const ENDS: ReadonlySet<string> = new Set<TilingSwipeCuesEnds>(["band", "hatch", "wall"]);

/** Resolve `cues`: missing, `null` or unknown values take the defaults. Resolving a resolved value gives it back. */
export function resolveSwipeCues(cues: TilingSwipeCues | ResolvedTilingSwipeCues | null | undefined): ResolvedTilingSwipeCues {
  const between: TilingSwipeCuesBetween =
    cues?.between != null && BETWEEN.has(cues.between) ? cues.between : TILING_SWIPE_CUES_DEFAULTS.between;
  const ends: TilingSwipeCuesEnds = cues?.ends != null && ENDS.has(cues.ends) ? cues.ends : TILING_SWIPE_CUES_DEFAULTS.ends;
  return cues != null && cues.between === between && cues.ends === ends && Object.isFrozen(cues)
    ? (cues as ResolvedTilingSwipeCues)
    : Object.freeze({ between, ends });
}

/**
 * The words a wall shows at each end (`interaction.workspaces.switch.endLabels`): the host's, in its language. The
 * library has none of its own: without them a wall draws its hatched area with no word.
 */
export interface TilingSwipeEndLabels {
  /** The word past the first workspace (a finger swiping back from it). */
  first?: string | null;
  /** The word past the last workspace (a finger swiping on from it). */
  last?: string | null;
}

/** Which end a finger is held past: past the first workspace (towards the previous) or the last (towards the next). */
export type TilingSwipePastEnd = "first" | "last";

/**
 * Which end a workspace swipe is held past, from its state: a finger tracking towards a side with no workspace. `null`
 * for a swipe that has a workspace that way, at rest, settling, for a wheel (it never tracks towards nothing), and
 * always under `wrap` (no end). With one workspace both sides are ends.
 */
export function swipePastEnd(state: {
  readonly phase: string;
  readonly input?: string;
  readonly travel?: number;
  readonly target?: string | null;
}, wrap: boolean = false): TilingSwipePastEnd | null {
  if (wrap || state.phase !== "tracking" || state.input !== "touch" || state.target != null) return null;
  const travel: number = state.travel ?? 0;
  if (travel === 0) return null;
  // Travel > 0 heads to the next page: past the last.
  return travel > 0 ? "last" : "first";
}

/**
 * Where a workspace swipe is across the set: the index the swipe started at plus how far it has gone (its signed
 * progress, −1..1). Between two integers while a swipe crosses; an integer at rest. Under `wrap` a point on the circle
 * `[0, count)`.
 */
export function swipePosition(startIndex: number, progress: number, count: number, wrap: boolean = false): number {
  const raw: number = startIndex + progress;
  if (!wrap || count <= 0) return raw;
  return ((raw % count) + count) % count;
}

/**
 * How much a swipe is crossing a boundary, from the stage's progress towards the target (`u`, 0..1): `4u(1 − u)`, 0 at
 * rest and at the target, 1 when the two pages share the screen. Internal to the drawing; not published.
 */
export function swipeCrossing(u: number): number {
  const t: number = Math.min(1, Math.max(0, Number.isFinite(u) ? u : 0));
  return 4 * t * (1 - t);
}

/** The stage's drawing for one frame of a crossing: the gap between the two pages and how each cue is drawn. */
export interface TilingSwipeBetweenFrame {
  /** px between the outgoing page's trailing edge and the incoming one's leading edge. */
  readonly gapPx: number;
  /** Opacity of the incoming name in the gap (`label`). */
  readonly labelOpacity: number;
  /** Scale of both pages (`cards`). */
  readonly scale: number;
  /** Opacity of the pages' frames (`cards`). */
  readonly frameOpacity: number;
}

/** The gap each `between` option leaves between the two pages (px): tuning, not contract. */
export const TILING_SWIPE_CUES_GAP_PX: Readonly<Record<TilingSwipeCuesBetween, number>> = { none: 0, gap: 32, label: 44, cards: 28 };

/** How far `cards` shrinks the pages at the height of a crossing. */
const CARDS_SHRINK: number = 0.1;

/** The `between` drawing at stage progress `u`, for a `transition` mode: nothing but a plain cut outside `"slide"`. */
export function swipeBetweenFrame(u: number, between: TilingSwipeCuesBetween, mode: string): TilingSwipeBetweenFrame {
  if (mode !== "slide") return { gapPx: 0, labelOpacity: 0, scale: 1, frameOpacity: 0 };
  const crossing: number = swipeCrossing(u);
  return {
    gapPx: TILING_SWIPE_CUES_GAP_PX[between],
    labelOpacity: between === "label" ? crossing : 0,
    scale: between === "cards" ? 1 - CARDS_SHRINK * crossing : 1,
    frameOpacity: between === "cards" ? crossing : 0,
  };
}
