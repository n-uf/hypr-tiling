/**
 * A folded split's `<section>` clips what moves in it while a fold turns: the flip's slide, a swipe's strip, or both
 * at once. Each holds it; the section gets its own inline overflow and position back when the last hold is released,
 * so the value given back is always the one from before the first hold.
 */

const held: WeakMap<HTMLElement, { count: number; overflow: string; position: string }> = new WeakMap();

export function holdSection(section: HTMLElement): void {
  const hold = held.get(section);
  if (hold != null) {
    hold.count += 1;
    return;
  }
  held.set(section, { count: 1, overflow: section.style.overflow, position: section.style.position });
  section.style.overflow = "hidden";
  if (getComputedStyle(section).position === "static") section.style.position = "relative";
}

export function releaseSection(section: HTMLElement): void {
  const hold = held.get(section);
  if (hold == null) return;
  hold.count -= 1;
  if (hold.count > 0) return;
  held.delete(section);
  section.style.overflow = hold.overflow;
  section.style.position = hold.position;
}

/**
 * The sections a fold is turning in right now (a flip's slide, or a swipe's strip from its release to its rest). A
 * fold's swipe doesn't start while one of them holds it: a turn finishes before the next begins.
 */
const running: Map<HTMLElement, number> = new Map<HTMLElement, number>();
const listeners: Set<() => void> = new Set<() => void>();

function changed(): void {
  for (const listener of [...listeners]) listener();
}

/** Marks a turn running in `section`; returns its end (calling it again does nothing). */
export function beginFoldTurn(section: HTMLElement): () => void {
  running.set(section, (running.get(section) ?? 0) + 1);
  changed();
  let ended: boolean = false;
  return (): void => {
    if (ended) return;
    ended = true;
    const count: number = (running.get(section) ?? 1) - 1;
    if (count > 0) running.set(section, count);
    else running.delete(section);
    changed();
  };
}

/** Whether a turn runs in a section that holds `element`. */
export function isFoldTurnRunningOver(element: Element): boolean {
  for (const section of running.keys()) {
    if (section.contains(element)) return true;
  }
  return false;
}

/** Whether a turn runs in `root` or in a section inside it. */
export function isFoldTurnRunningWithin(root: Element): boolean {
  for (const section of running.keys()) {
    if (root.contains(section)) return true;
  }
  return false;
}

/** Calls `listener` when a turn starts or ends; returns the unsubscribe. */
export function onFoldTurnsChange(listener: () => void): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}
