/** How the controller's changes go out: whole, in order, and once. */
import type { TilingSnapshot } from "./types";

export interface Batch {
  /** Run a change. When the outermost one is done, the reports go out in order, then `publish` runs. */
  readonly run: <T>(change: () => T) => T;
  /** Tell the host something once the change is whole. A report may run another change: it joins this one. */
  readonly report: (tell: () => void) => void;
  /** Do something once the change is drawn. */
  readonly onceDrawn: (act: () => void) => void;
  /** Send nothing more. */
  readonly close: () => void;
}

/**
 * `whole` runs what waited for the change to end: before the reports of an outermost change, and again after them, for
 * what they asked for in turn, until there is nothing left to report.
 */
export function createBatch(host: { readonly whole: () => void; readonly publish: () => void }): Batch {
  const reports: Array<() => void> = [];
  const drawn: Array<() => void> = [];
  let depth: number = 0;
  let closed: boolean = false;

  const deliver = (): void => {
    while (!closed) {
      host.whole();
      if (reports.length === 0) break;
      for (let tell = reports.shift(); tell != null && !closed; tell = reports.shift()) tell();
    }
  };

  const publish = (): void => {
    if (closed) return;
    host.publish();
    for (const act of drawn.splice(0)) act();
  };

  return {
    run<T>(change: () => T): T {
      depth += 1;
      try {
        return change();
      } finally {
        // A host callback that throws still leaves the batch closed and the snapshot out.
        try {
          if (depth === 1) deliver();
        } finally {
          depth -= 1;
          if (depth === 0) publish();
        }
      }
    },
    report: (tell: () => void): void => void reports.push(tell),
    onceDrawn: (act: () => void): void => void drawn.push(act),
    close(): void {
      closed = true;
      reports.length = 0;
      drawn.length = 0;
    },
  };
}

/** Who hears of a new snapshot. */
export interface SnapshotFeed {
  readonly subscribe: (listener: () => void) => () => void;
  readonly subscribeSeat: (leafId: string, listener: () => void) => () => void;
  /** Tell everyone `after` came, and a seat's own listeners only where that seat changed, came or went. */
  readonly tell: (before: TilingSnapshot, after: TilingSnapshot) => void;
  readonly close: () => void;
}

export function createSnapshotFeed(): SnapshotFeed {
  const everyone: Set<() => void> = new Set<() => void>();
  const bySeat: Map<string, Set<() => void>> = new Map<string, Set<() => void>>();
  let closed: boolean = false;
  return {
    subscribe(listener: () => void): () => void {
      if (!closed) everyone.add(listener);
      return (): void => void everyone.delete(listener);
    },
    subscribeSeat(leafId: string, listener: () => void): () => void {
      if (closed) return (): void => {};
      const own: Set<() => void> = bySeat.get(leafId) ?? new Set<() => void>();
      bySeat.set(leafId, own.add(listener));
      return (): void => {
        own.delete(listener);
        if (own.size === 0 && bySeat.get(leafId) === own) bySeat.delete(leafId);
      };
    },
    tell(before: TilingSnapshot, after: TilingSnapshot): void {
      const told: Array<() => void> = [...everyone];
      for (const [leafId, own] of bySeat) if (after.seats.get(leafId) !== before.seats.get(leafId)) told.push(...own);
      for (const listener of told) listener();
    },
    close(): void {
      closed = true;
      everyone.clear();
      bySeat.clear();
    },
  };
}
