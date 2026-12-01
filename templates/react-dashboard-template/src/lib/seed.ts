// A small seeded random generator, so every sample data set is the same on
// every load and in every screenshot: no Math.random, no network.

/** Returns a number in [0, 1), the same sequence for the same seed. */
export type Rng = () => number;

/** mulberry32: 32 bits of state, plenty for sample data. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number in [min, max). */
export function between(rng: Rng, min: number, max: number): number {
  return min + rng() * (max - min);
}

/** An integer in [min, max]. */
export function intBetween(rng: Rng, min: number, max: number): number {
  return Math.floor(between(rng, min, max + 1));
}

/** One item of a list that is not empty. */
export function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))] as T;
}

/** A weighted choice: `weights[i]` is the relative chance of `items[i]`. */
export function pickWeighted<T>(rng: Rng, items: readonly T[], weights: readonly number[]): T {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let roll = rng() * total;
  for (let i = 0; i < items.length; i += 1) {
    roll -= weights[i] ?? 0;
    if (roll < 0) return items[i] as T;
  }
  return items[items.length - 1] as T;
}

export interface WalkOptions {
  readonly start: number;
  /** Largest move per step, as a fraction of `start`. */
  readonly step: number;
  readonly min?: number;
  readonly max?: number;
  /** Pulls the walk back towards `start`, 0 (none) to 1 (pinned). */
  readonly pull?: number;
}

/** The next value of a bounded random walk. */
export function walkStep(rng: Rng, value: number, options: WalkOptions): number {
  const { start, step, min = -Infinity, max = Infinity, pull = 0.05 } = options;
  const drift = (start - value) * pull;
  const next = value + drift + (rng() - 0.5) * 2 * step * start;
  return Math.min(max, Math.max(min, next));
}

/** A bounded random walk of `length` values. */
export function randomWalk(rng: Rng, length: number, options: WalkOptions): number[] {
  const values: number[] = [];
  let value = options.start;
  for (let i = 0; i < length; i += 1) {
    value = walkStep(rng, value, options);
    values.push(value);
  }
  return values;
}
