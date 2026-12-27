import {
  SETTLE_TEMPO,
  createLayoutMotion,
  createSettle,
  popIn,
  reveal,
  type DrawFrame,
  type FrameInfo,
  type LayoutItem,
  type LayoutMotion,
  type PopIn,
  type Rect,
  type Settle,
} from "@n-uf/motion";
import {
  LOOK_REST_DELTA,
  WRITTEN_IN_BATCHES,
  copyRect,
  hostCallback,
  sameRect,
  type LeafState,
} from "./helpers";
import {
  LEAF_MOTION_POP_IN_FROM,
  type LeafMotion,
  type LeafMotionFrame,
  type LeafMotionLook,
  type LeafMotionOptions,
} from "./types";

/** Create the leaf motion on `options.loop`. */
export function createLeafMotion(options: LeafMotionOptions): LeafMotion {
  const { loop, onWrite, onActiveChange } = options;
  const reducedMotion: () => boolean = options.reducedMotion ?? ((): boolean => false);
  let omega: number = options.omega ?? SETTLE_TEMPO.default;
  const leaves: Map<string, LeafState> = new Map<string, LeafState>();
  let time: number = 0;
  /** The delta of the frame being drawn; 0 outside the loop (a flush). */
  let delta: number = 0;
  let active: boolean = false;
  let stopClock: (() => void) | null = null;
  let disposed: boolean = false;

  const popping = (item: LayoutItem, state: LeafState): boolean => state.opening && !item.shownSettled;
  const isMoving = (item: LayoutItem, state: LeafState): boolean =>
    !item.settled || popping(item, state) || state.look != null;
  const anyMoving = (): boolean => {
    for (const [id, state] of leaves) {
      const item: LayoutItem | undefined = layout.get(id);
      if (item != null && isMoving(item, state)) {
        return true;
      }
    }
    return false;
  };

  const setActive = (next: boolean): void => {
    if (next === active) {
      return;
    }
    active = next;
    hostCallback(() => onActiveChange?.(next));
  };

  const frameOf = (id: string, item: LayoutItem, state: LeafState, frame?: DrawFrame): LeafMotionFrame => {
    const drawn: Rect = copyRect(frame?.drawn ?? item.drawn);
    const pop: PopIn | null = popping(item, state) ? popIn(frame?.shown ?? item.shown, LEAF_MOTION_POP_IN_FROM) : null;
    if (state.opening && item.shownSettled) {
      state.opening = false;
    }
    const look: LeafMotionLook | null =
      state.look == null ? null : { scale: state.look.scale.value, opacity: state.look.opacity.value };
    return { id, drawn, target: state.layout, reveal: reveal(drawn, state.layout), pop, look, moving: isMoving(item, state) };
  };

  /** Nothing moves any more: the leaves are at rest before the frame that brought them there is written. */
  const settleIfIdle = (): void => {
    if (active && !anyMoving()) {
      setActive(false);
      stopClock?.();
      stopClock = null;
    }
  };

  /**
   * The leaves to write: changed since the last write (in change order), then, on a frame, every leaf that moved on
   * it. The layout motion draws unbatched (each item's own drawable, which does nothing here), so a change between
   * frames never asks for a frame of its own: it is written by `flush`, or with the next frame that moves a leaf.
   */
  const dirty: Set<string> = new Set<string>();

  const writeDirty = (): void => {
    if (dirty.size === 0) {
      return;
    }
    const frames: LeafMotionFrame[] = [];
    for (const id of dirty) {
      const item: LayoutItem | undefined = layout.get(id);
      const state: LeafState | undefined = leaves.get(id);
      if (item != null && state != null) {
        frames.push(frameOf(id, item, state));
      }
    }
    dirty.clear();
    if (frames.length > 0) {
      hostCallback(() => onWrite(frames, { time, delta }));
    }
  };

  const layout: LayoutMotion = createLayoutMotion({ loop, omega, reducedMotion, popFrom: LEAF_MOTION_POP_IN_FROM });
  // After a frame's leaves have stepped: rest first (nothing moves any more), then write what changed and moved.
  layout.onFrame((): void => {
    if (stopClock == null) {
      return;
    }
    settleIfIdle();
    writeDirty();
    delta = 0;
  });

  /** Start counting time and mark the motion active once a leaf moves. */
  const ensureRunning = (): void => {
    if (disposed || !anyMoving()) {
      return;
    }
    setActive(true);
    if (stopClock == null) {
      // Runs before the leaves step: the frame's delta, and every leaf moving into it is written after it.
      stopClock = layout.task((frame: FrameInfo): boolean => {
        time += frame.delta;
        delta = frame.delta;
        // A look still settling keeps the frames coming once the rects rest.
        let looking: boolean = false;
        for (const [id, state] of leaves) {
          const item: LayoutItem | undefined = layout.get(id);
          if (item != null && isMoving(item, state)) {
            dirty.add(id);
          }
          // A look a pane lands from settles on the same frames.
          if (state.look != null) {
            const scaling: boolean = state.look.scale.step(frame.delta);
            const fading: boolean = state.look.opacity.step(frame.delta);
            if (!scaling && !fading) {
              state.look = null;
            } else {
              looking = true;
            }
          }
        }
        return looking;
      });
    }
  };

  const itemFor = (id: string, rect: Rect): { item: LayoutItem; state: LeafState } => {
    const known: LayoutItem | undefined = layout.get(id);
    const state: LeafState | undefined = leaves.get(id);
    if (known != null && state != null) {
      return { item: known, state };
    }
    const goal: Rect = copyRect(rect);
    const fresh: LeafState = { goal, layout: goal, opening: false, look: null };
    leaves.set(id, fresh);
    return { item: layout.add(id, WRITTEN_IN_BATCHES, rect), state: fresh };
  };

  /**
   * Put the leaf at `rect` at rest, laid out at `at` (default `rect`).
   *
   * `seen` says whether `rect` is on screen. A held or handed-over leaf is drawn there (`hold`), so a target given
   * before the next frame glides from it. Otherwise the rect is only "be here" (`jumpTo`), and the layout motion checks
   * it: until a frame of the loop has ended after it, a target is a jump, because no frame showed the rect a glide would
   * start from. A leaf laid out apart from where it is drawn (`at`) is held too, whatever `seen` says: only `hold` draws
   * a rect apart from its box, and `hold` is believed. Only the lifted pane is laid out apart, and it is known by then.
   */
  const place = (id: string, rect: Rect, at: Rect | undefined, seen: boolean): LeafState => {
    const { item, state } = itemFor(id, rect);
    state.goal = copyRect(rect);
    state.layout = at != null ? copyRect(at) : state.goal;
    state.look = null;
    // Lay the box out first, then say it is on screen: the other order would leave the jump unseen.
    item.jumpTo(state.layout);
    if (seen || at != null) {
      item.hold(rect);
    }
    dirty.add(id);
    return state;
  };

  /** Head for `rect`, laid out at `at`: from where it is drawn, keeping its speed. */
  const aim = (item: LayoutItem, rect: Rect, at: Rect): void => {
    item.moveTo(at);
    // `createLayoutMotion`'s items always have `retarget` (optional only in the item type).
    if (!sameRect(at, rect) && item.retarget != null) {
      item.retarget(rect);
    }
  };

  const liveEntry = (id: string): { readonly state: LeafState; readonly item: LayoutItem } | null => {
    if (disposed) {
      return null;
    }
    const state: LeafState | undefined = leaves.get(id);
    const item: LayoutItem | undefined = layout.get(id);
    return state != null && item != null ? { state, item } : null;
  };

  return {
    get omega(): number {
      return omega;
    },
    get active(): boolean {
      return active;
    },
    get time(): number {
      return time;
    },
    target(id: string, rect: Rect, at?: Rect): void {
      const entry = liveEntry(id);
      if (entry == null) {
        if (!disposed) {
          place(id, rect, at, false);
        }
        return;
      }
      const { state, item } = entry;
      const nextLayout: Rect = at ?? rect;
      const layoutChanged: boolean = !sameRect(state.layout, nextLayout);
      if (sameRect(state.goal, rect)) {
        if (layoutChanged) {
          state.layout = copyRect(nextLayout);
          aim(item, rect, state.layout);
          dirty.add(id);
        }
        return;
      }
      state.goal = copyRect(rect);
      state.layout = at != null ? copyRect(at) : state.goal;
      if (reducedMotion()) {
        state.opening = false;
        item.show(true, { now: true });
      }
      aim(item, state.goal, state.layout);
      dirty.add(id);
      ensureRunning();
    },
    jump(id: string, rect: Rect): void {
      if (disposed) {
        return;
      }
      const state: LeafState = place(id, rect, undefined, false);
      if (state.opening) {
        state.opening = false;
        layout.get(id)?.show(true, { now: true });
      }
    },
    hold(id: string, rect: Rect, at?: Rect): void {
      if (disposed) {
        return;
      }
      const entry = liveEntry(id);
      const nextLayout: Rect = at ?? rect;
      if (entry != null && entry.item.settled && sameRect(entry.state.goal, rect) && sameRect(entry.state.layout, nextLayout)) {
        return;
      }
      place(id, rect, at, true);
    },
    open(id: string): void {
      if (disposed) {
        return;
      }
      const item: LayoutItem | undefined = layout.get(id);
      const state: LeafState | undefined = leaves.get(id);
      if (item == null || state == null || reducedMotion()) {
        return;
      }
      state.opening = true;
      item.show(false, { now: true });
      item.show(true);
      dirty.add(id);
      ensureRunning();
    },
    handover(id: string, rect: Rect, look: LeafMotionLook): void {
      if (disposed) {
        return;
      }
      const state: LeafState = place(id, rect, undefined, true);
      if (reducedMotion() || (look.scale === 1 && look.opacity === 1)) {
        return;
      }
      const scale: Settle<number> = createSettle<number>(look.scale, { omega, restDelta: LOOK_REST_DELTA });
      const opacity: Settle<number> = createSettle<number>(look.opacity, { omega, restDelta: LOOK_REST_DELTA });
      scale.setTarget(1);
      opacity.setTarget(1);
      state.look = { scale, opacity };
      ensureRunning();
      layout.wake();
    },
    endHandover(id: string): void {
      const state: LeafState | undefined = leaves.get(id);
      if (state != null && state.look != null) {
        state.look = null;
        dirty.add(id);
      }
    },
    rebase(dx: number, dy: number, rebaseOptions?: { readonly except?: Iterable<string> }): void {
      const x: number = Number.isFinite(dx) ? dx : 0;
      const y: number = Number.isFinite(dy) ? dy : 0;
      if (disposed || (x === 0 && y === 0)) {
        return;
      }
      const except: ReadonlySet<string> = new Set<string>(rebaseOptions?.except ?? []);
      layout.rebase(x, y, { except });
      const moved = (rect: Rect): Rect => ({ x: rect.x - x, y: rect.y - y, width: rect.width, height: rect.height });
      for (const [id, state] of leaves) {
        if (except.has(id)) {
          continue;
        }
        const laidOutAtGoal: boolean = state.layout === state.goal;
        state.goal = moved(state.goal);
        state.layout = laidOutAtGoal ? state.goal : moved(state.layout);
        dirty.add(id);
      }
    },
    remove(id: string): void {
      leaves.delete(id);
      dirty.delete(id);
      layout.remove(id);
    },
    retain(ids: ReadonlySet<string>): void {
      for (const id of [...leaves.keys()]) {
        if (!ids.has(id)) {
          leaves.delete(id);
          dirty.delete(id);
        }
      }
      layout.retain(ids);
    },
    has(id: string): boolean {
      return leaves.has(id);
    },
    drawn(id: string): Rect | null {
      const item: LayoutItem | undefined = layout.get(id);
      return item == null ? null : copyRect(item.drawn);
    },
    frame(id: string): LeafMotionFrame | null {
      const item: LayoutItem | undefined = layout.get(id);
      const state: LeafState | undefined = leaves.get(id);
      return item == null || state == null ? null : frameOf(id, item, state);
    },
    ids(): ReadonlyArray<string> {
      return [...leaves.keys()];
    },
    configure(next: { readonly omega?: number }): void {
      if (next.omega === undefined || next.omega === omega) {
        return;
      }
      omega = next.omega;
      layout.configure({ omega });
    },
    flush(): void {
      writeDirty();
    },
    dispose(): void {
      disposed = true;
      stopClock?.();
      stopClock = null;
      layout.dispose();
      leaves.clear();
      dirty.clear();
      active = false;
    },
  };
}
