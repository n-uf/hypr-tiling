import type { PagedSwipeConfig, PagedSwipeState } from "@n-uf/motion/gestures";
import type { TilingCommand } from "./types/commands";

/**
 * The swipe's numbers and its read side. One config serves every swipe the renderer runs (opening a folded pane,
 * changing workspace) and the element hook; the machine itself is `@n-uf/motion`'s paged swipe, which this module maps
 * onto (a type check here pins the mapping).
 */

/** A keyboard modifier a trackpad's wheel run must hold to swipe (`null`: none). */
export type TilingSwipeModifier = "meta" | "alt" | "shift" | null;

/** The swipe's tunables; every field has a default in {@link TILING_SWIPE_DEFAULTS}. */
export interface TilingSwipeConfig {
  /** Travel (CSS px) before a swipe follows the finger or the wheel. Default `24`. */
  thresholdPx: number;
  /** The share of the page's size at the end at or past which a swipe commits. Default `0.35`. */
  commitFraction: number;
  /** A peak speed (CSS px per ms) towards the page at or past which a swipe commits, however short: the flick. Default `0.6`. */
  commitVelocityPxMs: number;
  /** A wheel run ends after this long (ms) without a sample. Default `120`. */
  wheelIdleMs: number;
  /** After a commit, wheel samples are swallowed this long (ms), so a trackpad's momentum can't start a second swipe. Default `350`. */
  lockoutMs: number;
  /** Past the last workspace comes the first, and back. Default `false`. */
  wrap: boolean;
  /** A modifier a wheel run must hold (touch never needs one; Ctrl is always a pinch). Default `null`. */
  modifier: TilingSwipeModifier;
  /** A finger that goes down within this many px of the screen's edge along the swipe never swipes (the system's own gestures start there). Default `24`. */
  edgeZonePx: number;
  /** A finger resting this long (ms) before it lifts isn't flicking. Default `100`. */
  flickRestMs: number;
}

/** Defaults of {@link TilingSwipeConfig}. */
export const TILING_SWIPE_DEFAULTS: TilingSwipeConfig = {
  thresholdPx: 24,
  commitFraction: 0.35,
  commitVelocityPxMs: 0.6,
  wheelIdleMs: 120,
  lockoutMs: 350,
  wrap: false,
  modifier: null,
  edgeZonePx: 24,
  flickRestMs: 100,
};

const finiteAtLeast = (value: number | undefined, min: number, fallback: number): number =>
  value != null && Number.isFinite(value) ? Math.max(min, value) : fallback;

/** A partial {@link TilingSwipeConfig} over the defaults, each number clamped to its range. */
export function resolveSwipeConfig(config?: Partial<TilingSwipeConfig> | null): TilingSwipeConfig {
  const d = TILING_SWIPE_DEFAULTS;
  return {
    thresholdPx: finiteAtLeast(config?.thresholdPx, 0, d.thresholdPx),
    commitFraction: Math.min(1, finiteAtLeast(config?.commitFraction, 0, d.commitFraction)),
    commitVelocityPxMs: finiteAtLeast(config?.commitVelocityPxMs, 0, d.commitVelocityPxMs),
    wheelIdleMs: finiteAtLeast(config?.wheelIdleMs, 0, d.wheelIdleMs),
    lockoutMs: finiteAtLeast(config?.lockoutMs, 0, d.lockoutMs),
    wrap: config?.wrap ?? d.wrap,
    modifier: config?.modifier === undefined ? d.modifier : config.modifier,
    edgeZonePx: finiteAtLeast(config?.edgeZonePx, 0, d.edgeZonePx),
    flickRestMs: finiteAtLeast(config?.flickRestMs, 0, d.flickRestMs),
  };
}

/** The page size motion falls back to when neither a sample nor the context gives one (the driver always measures). */
const FALLBACK_PAGE_PX: number = 800;

/** The machine's config for this swipe: `band` lets a finger follow towards a side with nothing (the rubber band). */
export function pagedSwipeConfigOf(config: TilingSwipeConfig, options: { band: boolean }): PagedSwipeConfig {
  const modifier: PagedSwipeConfig["modifier"] = config.modifier;
  return {
    threshold: config.thresholdPx,
    commitFraction: config.commitFraction,
    commitVelocity: config.commitVelocityPxMs,
    idle: config.wheelIdleMs,
    lockout: config.lockoutMs,
    wrap: config.wrap,
    size: FALLBACK_PAGE_PX,
    modifier,
    along: "x",
    flickRest: config.flickRestMs,
    band: options.band,
  };
}

/** Which side of the active workspace a swipe heads to. */
export type TilingWorkspaceSwipeTarget = "prev" | "next";

/** The swipe's phase: `idle → armed → tracking → settling → lockout`. */
export type TilingWorkspaceSwipePhase = "idle" | "armed" | "tracking" | "settling" | "lockout";

/** What a tab strip reads of a workspace swipe in progress (`useWorkspaceSwipe`). */
export interface TilingWorkspaceSwipeSnapshot {
  /** Where the swipe is: `idle` at rest, `tracking` while it follows the finger or the wheel, `settling` as it ends. */
  phase: TilingWorkspaceSwipePhase;
  /** `-1..1`; negative towards the previous workspace. */
  progress: number;
  /** The side the swipe heads to, `null` at rest or towards a side with no workspace. */
  target: TilingWorkspaceSwipeTarget | null;
  /**
   * Where the swipe is across the set: the index it started at plus how far it has gone, through the commit and the
   * settle (never a whole-index jump); under `wrap` a point on `[0, count)`. Set by hypr-tiling's swipes while one is
   * in progress; absent at rest, where it is the active workspace's index.
   */
  position?: number;
  /**
   * Which end a finger is held past (`"first"` or `"last"`): tracking towards a side with no workspace. `null`
   * otherwise, always under `wrap`, for a wheel, and for a fold swipe. Set by hypr-tiling's swipes.
   */
  pastEnd?: "first" | "last" | null;
}

/** The snapshot of a swipe at rest. */
export const TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT: TilingWorkspaceSwipeSnapshot = { phase: "idle", progress: 0, target: null };

// The read side is the machine's own words: pinned here, so a change in motion's shape fails the type check.
type SameKeys<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const PHASES_PINNED: SameKeys<TilingWorkspaceSwipePhase, PagedSwipeState["phase"]> = true;
const TARGETS_PINNED: SameKeys<TilingWorkspaceSwipeTarget | null, PagedSwipeState["target"]> = true;
void PHASES_PINNED;
void TARGETS_PINNED;

/**
 * The snapshot of a machine state, the idle constant when at rest (a stable `useSyncExternalStore` value). `facts`
 * adds the position and the end; the previous snapshot is kept while nothing a reader sees has changed, so a finger
 * held past an end (progress 0, no target) publishes once, not per sample.
 */
export function workspaceSwipeSnapshotOf(
  state: PagedSwipeState,
  previous: TilingWorkspaceSwipeSnapshot,
  facts?: { readonly position?: number; readonly pastEnd?: "first" | "last" | null },
): TilingWorkspaceSwipeSnapshot {
  if (state.phase === "idle") return TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT;
  const position: number | undefined = facts?.position;
  const pastEnd: "first" | "last" | null | undefined = facts?.pastEnd;
  if (
    state.phase === previous.phase &&
    state.progress === previous.progress &&
    state.target === previous.target &&
    position === previous.position &&
    pastEnd === previous.pastEnd
  ) {
    return previous;
  }
  return facts == null
    ? { phase: state.phase, progress: state.progress, target: state.target }
    : { phase: state.phase, progress: state.progress, target: state.target, position, pastEnd };
}

/** The command a committed workspace swipe dispatches. */
export function swipeCommitCommand(target: TilingWorkspaceSwipeTarget): TilingCommand {
  return { kind: "cycle-workspace", direction: target === "next" ? "next" : "previous" };
}
