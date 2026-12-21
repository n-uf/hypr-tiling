/**
 * Swiping between workspaces. The swipe itself is `@n-uf/motion`'s paged swipe on an element (`pagedSwipeOn`: the
 * machine, the touch and wheel listeners, the nearest-thing-that-way walk, the screen's edge); this module binds it to
 * workspace paging and publishes what a tab strip reads.
 *
 * - The set-mode renderer runs one on its root (`useWorkspaceSwipeDriver`, internal).
 * - {@link useTilingWorkspaceSwipe} puts one on any element, over a workspace set controller (a page that lists a
 *   workspace's panes, for one).
 * - {@link useWorkspaceSwipe} reads the swipe in progress under a {@link TilingWorkspaceSwipeScope}.
 *
 * ```tsx
 * <TilingWorkspaceSwipeScope>
 *   <HostTabStrip />      // const { progress, target, phase } = useWorkspaceSwipe();
 *   <TilingRenderer workspaces={set} onWorkspacesChange={setSet}
 *                   interaction={{ workspaces: { switch: { wheelSwipe: true } } }} />
 * </TilingWorkspaceSwipeScope>
 * ```
 */
import * as React from "react";
import { pagedSwipeOn, type PagedSwipeOn, type SWIPE_KEEP_ATTRIBUTE, type SwipeElement } from "@n-uf/motion/browser";
import { PAGED_SWIPE_IDLE, rubberBand, type PagedSwipeState, type SwipeInput } from "@n-uf/motion/gestures";
import type { SchedulerPort } from "../engine/scheduler-port";
import { swipePastEnd, swipePosition } from "../engine/swipe-cues";
import {
  TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT,
  pagedSwipeConfigOf,
  resolveSwipeConfig,
  swipeCommitCommand,
  workspaceSwipeSnapshotOf,
  type TilingSwipeConfig,
  type TilingWorkspaceSwipePhase,
  type TilingWorkspaceSwipeSnapshot,
  type TilingWorkspaceSwipeTarget,
} from "../engine/swipe-config";
import type { TilingCommand } from "../engine/types";
import { switchWorkspace, type TilingWorkspace } from "../engine/workspace-set";
import { createSwipeClock } from "./swipe-clock";
import { useLatestRef } from "./use-latest-ref";
import type { TilingWorkspaceSetController } from "./use-tiling-workspace-set-controller";

/** How a swipe ended. */
export type TilingSwipeOutcome = "commit" | "cancel";

/**
 * Put on an element inside a pane whose content keeps its own gestures (a map, a carousel, a slider): a swipe that
 * starts on it never opens a folded pane or changes workspace. Empty for both axes, or `"x"` / `"y"` for one.
 */
export const TILING_KEEP_SWIPE_ATTRIBUTE = "data-swipe-keep" as const;
// Its value is the swipe's own (motion's): pinned here, so a change there fails the type check.
const KEEP_ATTRIBUTE_PINNED: typeof SWIPE_KEEP_ATTRIBUTE = TILING_KEEP_SWIPE_ATTRIBUTE;
void KEEP_ATTRIBUTE_PINNED;

/** The external store a workspace swipe publishes its snapshot through. */
export interface TilingWorkspaceSwipeStore {
  /** The swipe now (`useSyncExternalStore` snapshot; the idle snapshot is a stable constant). */
  getSnapshot(): TilingWorkspaceSwipeSnapshot;
  /** Publish a new snapshot; subscribers hear of it when it differs. */
  publish(snapshot: TilingWorkspaceSwipeSnapshot): void;
  /** Subscribe to changes; returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

/** Create a {@link TilingWorkspaceSwipeStore} at rest. */
export function createWorkspaceSwipeStore(): TilingWorkspaceSwipeStore {
  let snapshot: TilingWorkspaceSwipeSnapshot = TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT;
  const listeners: Set<() => void> = new Set<() => void>();
  return {
    getSnapshot: (): TilingWorkspaceSwipeSnapshot => snapshot,
    publish: (next: TilingWorkspaceSwipeSnapshot): void => {
      if (next === snapshot) {
        return;
      }
      snapshot = next;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
}

const WorkspaceSwipeStoreContext: React.Context<TilingWorkspaceSwipeStore | null> =
  React.createContext<TilingWorkspaceSwipeStore | null>(null);

/**
 * Shares one swipe store between a workspace swipe (a set-mode `TilingRenderer`, or an element under
 * {@link useTilingWorkspaceSwipe}) and host chrome (a tab strip), so {@link useWorkspaceSwipe} follows the gesture.
 * Optional: without it each swipe keeps a private store.
 */
export function TilingWorkspaceSwipeScope({
  children,
}: {
  children?: React.ReactNode;
}): React.ReactElement {
  const store: TilingWorkspaceSwipeStore = React.useMemo(createWorkspaceSwipeStore, []);
  return React.createElement(WorkspaceSwipeStoreContext.Provider, { value: store }, children);
}

/** The store a swipe publishes on: the enclosing {@link TilingWorkspaceSwipeScope}'s, else a private one. */
export function useWorkspaceSwipeStore(): TilingWorkspaceSwipeStore {
  const scoped: TilingWorkspaceSwipeStore | null = React.useContext(WorkspaceSwipeStoreContext);
  const privateStore: TilingWorkspaceSwipeStore = React.useMemo(createWorkspaceSwipeStore, []);
  return scoped ?? privateStore;
}

function subscribeToNothing(): () => void {
  return (): void => {};
}

function readIdleSnapshot(): TilingWorkspaceSwipeSnapshot {
  return TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT;
}

/**
 * Headless read of the workspace swipe in progress: `{ progress, position, pastEnd, target, phase }`. `progress` is
 * `-1..1` (negative = towards the previous workspace), `position` where the swipe is across the set (the start index
 * plus the progress, continuous through the commit), `pastEnd` `"first"` or `"last"` while a finger is held past an
 * end (else `null`), `target` the side the swipe heads to. Live only under a
 * {@link TilingWorkspaceSwipeScope} that also holds the swipe; elsewhere it is the idle snapshot. Use it to move a tab
 * indicator in step with the gesture.
 */
export function useWorkspaceSwipe(): TilingWorkspaceSwipeSnapshot {
  const store: TilingWorkspaceSwipeStore | null = React.useContext(WorkspaceSwipeStoreContext);
  return React.useSyncExternalStore(
    // eslint-disable-next-line @typescript-eslint/unbound-method -- the store's methods are arrow functions
    store == null ? subscribeToNothing : store.subscribe,
    // eslint-disable-next-line @typescript-eslint/unbound-method -- as above
    store == null ? readIdleSnapshot : store.getSnapshot,
    readIdleSnapshot,
  );
}

/** One frame of a workspace swipe, for an element that draws it itself ({@link useTilingWorkspaceSwipe}'s `draw`). */
export interface TilingWorkspaceSwipeFrame {
  /** Where the swipe is, as the snapshot's. */
  readonly phase: TilingWorkspaceSwipePhase;
  /** `-1..1`, as the snapshot's: negative towards the previous workspace; 0 towards a side with none. */
  readonly progress: number;
  /**
   * How far to move the element (CSS px, along x): it follows the finger, and past the first or last workspace it
   * gives a little (a rubber band). 0 at rest and while settling (slide from the last one drawn).
   */
  readonly offsetPx: number;
  /** While settling: how the swipe ended (a commit has switched the workspace already, towards `progress`'s sign). */
  readonly outcome?: "commit" | "cancel";
  /** Where the swipe is across the set, as the snapshot's `position`. */
  readonly position?: number;
  /** Which end the finger is held past, as the snapshot's `pastEnd`: draw the end cue (`offsetPx` is the band). */
  readonly pastEnd?: "first" | "last" | null;
}

/**
 * The px to draw an element at for a machine state: the travel against the finger, rubber-banded where nothing lies.
 * The set-mode renderer's stage draws its band from the same function as a `draw` host does (internal).
 */
export function workspaceSwipeOffsetPx(state: PagedSwipeState, sizePx: number): number {
  return offsetOf(state, sizePx);
}

function offsetOf(state: PagedSwipeState, sizePx: number): number {
  if (state.phase !== "tracking") {
    return 0;
  }
  // `travel > 0` is a finger moving left (towards next): the element moves left with it.
  const travel: number = state.travel;
  const towardsNothing: boolean = state.target === null && travel !== 0;
  const drawn: number = towardsNothing ? rubberBand(travel, sizePx) : Math.max(-sizePx, Math.min(sizePx, travel));
  return drawn === 0 ? 0 : -drawn;
}

/** Parameters of {@link usePagedSwipe} (internal). */
interface UsePagedSwipeParams {
  readonly element: HTMLElement | null;
  readonly wheel: boolean;
  readonly touch: boolean;
  /** A finger may follow towards a side with nothing (the rubber band). */
  readonly band: boolean;
  readonly config: TilingSwipeConfig;
  readonly hasPrev: boolean;
  readonly hasNext: boolean;
  /** Something else owns the pointer (a pane drag): nothing arms, and a swipe in progress gives way. */
  readonly blocked: boolean;
  /** Every change of the machine's state (after the commit callback, when one runs). */
  readonly onState: (state: PagedSwipeState, sizePx: number) => void;
  /** A committed swipe (by a trackpad or a finger): switch the page. */
  readonly onCommit: (target: TilingWorkspaceSwipeTarget, input: SwipeInput) => void;
  /** Holds the settle until the host's transition is done; without one it ends at once. A stale `done` is inert. */
  readonly settleGate?: (outcome: TilingSwipeOutcome, done: () => void) => void;
  readonly scheduler?: SchedulerPort;
}

/**
 * The same config object for as long as its numbers stay the same. A host's `interaction` is resolved anew on every
 * render; a swipe rebuilt for each would drop its listeners mid-gesture and lose its lockout.
 *
 * The held object is state, so it changes only with a render that commits: a render React discards (a transition
 * interrupted or suspended) leaves the committed one in place, and the next render with the same numbers keeps it.
 */
export function useConfigByValue(config: TilingSwipeConfig): TilingSwipeConfig {
  const key: string = JSON.stringify(config);
  const [held, setHeld] = React.useState<{ key: string; config: TilingSwipeConfig }>(
    (): { key: string; config: TilingSwipeConfig } => ({ key, config }),
  );
  if (held.key !== key) {
    setHeld({ key, config });
    return config;
  }
  return held.config;
}

/** A paged swipe on `element`, its context, block and settle kept in step with React (internal). */
export function usePagedSwipe(params: UsePagedSwipeParams): void {
  const { element, wheel, touch, band, hasPrev, hasNext, blocked } = params;
  const config: TilingSwipeConfig = useConfigByValue(params.config);
  const latest = useLatestRef<UsePagedSwipeParams>(params);
  const onRef = React.useRef<PagedSwipeOn | null>(null);
  const scheduler: SchedulerPort = React.useMemo(
    (): SchedulerPort => params.scheduler ?? createSwipeClock(),
    [params.scheduler],
  );
  const enabled: boolean = element != null && (wheel || touch);

  React.useEffect((): (() => void) | void => {
    if (!enabled || element == null) {
      return;
    }
    const on: PagedSwipeOn = pagedSwipeOn(element as unknown as SwipeElement, {
      clock: scheduler,
      config: pagedSwipeConfigOf(config, { band }),
      touch,
      wheel,
      edgeZone: config.edgeZonePx,
    });
    onRef.current = on;
    const { swipe } = on;
    swipe.send({ type: "context", hasPrev: latest.current.hasPrev, hasNext: latest.current.hasNext });
    swipe.send({ type: "block", on: latest.current.blocked });
    // Each settle is numbered, so a `done` released after disposal or a later gesture is inert.
    let serial: number = 0;
    let disposed: boolean = false;
    const unsubscribe: () => void = swipe.subscribe((next: PagedSwipeState, previous: PagedSwipeState): void => {
      const sizePx: number = Math.max(1, element.clientWidth);
      if (next.phase === "settling" && previous.phase !== "settling") {
        if (next.outcome === "commit" && next.target != null) {
          latest.current.onCommit(next.target, next.input);
        }
        latest.current.onState(next, sizePx);
        const mine: number = ++serial;
        const gate = latest.current.settleGate;
        const done = (): void => {
          if (disposed || mine !== serial || swipe.peek().phase !== "settling") {
            return;
          }
          swipe.send({ type: "settled" });
        };
        if (gate == null) {
          done();
        } else {
          gate(next.outcome, done);
        }
        return;
      }
      latest.current.onState(next, sizePx);
    });
    return (): void => {
      disposed = true;
      serial += 1;
      unsubscribe();
      onRef.current = null;
      on.dispose();
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the callback of the last commit, on purpose
      latest.current.onState(PAGED_SWIPE_IDLE, 1);
    };
    // The machine is rebuilt only when its element, inputs or numbers change; pages and blocking are sent below.
  }, [enabled, element, wheel, touch, band, config, scheduler, latest]);

  React.useEffect((): void => {
    onRef.current?.swipe.send({ type: "context", hasPrev, hasNext });
  }, [hasPrev, hasNext]);

  React.useEffect((): void => {
    onRef.current?.swipe.send({ type: "block", on: blocked });
  }, [blocked]);
}

/** Parameters of {@link useWorkspaceSwipeDriver} (internal to the set-mode renderer). */
export interface UseWorkspaceSwipeDriverParams {
  /** The store to publish on. */
  store: TilingWorkspaceSwipeStore;
  /** The renderer root the swipe runs on (`null` while unmounted). */
  element: HTMLElement | null;
  /** Wheel swipe enabled. */
  wheel: boolean;
  /** Touch swipe enabled. */
  touch: boolean;
  /** The swipe's numbers. */
  config: TilingSwipeConfig;
  /** A workspace exists before the active one. */
  hasPrev: boolean;
  /** A workspace exists after the active one. */
  hasNext: boolean;
  /** A pane drag is in flight (nothing arms; a tracking swipe yields). */
  dragActive: boolean;
  /** Dispatch the committed `cycle-workspace` command through the renderer's command path. */
  dispatch: (command: TilingCommand) => void;
  /** A trackpad's swipe is about to switch the workspace (before `dispatch`). */
  onWheelCommit?: () => void;
  /** Holds the settle until the switch transition has settled; omitted → it ends at once. */
  settleGate?: (outcome: TilingSwipeOutcome, done: () => void) => void;
  /** Timer / clock port; default the `window` scheduler. */
  scheduler?: SchedulerPort;
  /** The active workspace's index (for the snapshot's `position`). */
  activeIndex?: number;
  /** How many workspaces there are, and whether the swipe wraps (the position is then a point on the circle). */
  count?: number;
  wrap?: boolean;
  /** Every machine state with the element's width, before it is published (the stage draws the band from it). */
  onFrame?: (state: PagedSwipeState, sizePx: number) => void;
}

/**
 * The facts a workspace swipe publishes beside its phase: where it is across the set and which end a finger is held
 * past. The index it started at is held from its first state to its last, so the commit (which moves the active index
 * mid-settle) never makes the position jump by a whole workspace. Every swipe publisher reads its facts from it: the
 * driver the renderer and the page stage run, and `useTilingWorkspaceSwipe`. Internal (no entry re-exports it);
 * exported for its test.
 */
export function createSwipeFacts(): (
  state: PagedSwipeState,
  activeIndex: number,
  count: number,
  wrap: boolean,
) => { position: number; pastEnd: "first" | "last" | null } | undefined {
  let start: number | null = null;
  let end: number | null = null;
  return (state, activeIndex, count, wrap) => {
    if (state.phase === "idle") {
      start = null;
      end = null;
      return undefined;
    }
    start ??= activeIndex;
    const at = (raw: number): number => swipePosition(raw, 0, count, wrap);
    if (state.phase === "settling") {
      end ??= state.outcome === "commit" && state.target != null ? start + (state.target === "next" ? 1 : -1) : start;
      return { position: at(start + state.progress), pastEnd: null };
    }
    if (state.phase === "lockout") return { position: at(end ?? start), pastEnd: null };
    return { position: at(start + state.progress), pastEnd: swipePastEnd(state, wrap) };
  };
}

/**
 * The set-mode renderer's workspace swipe: a paged swipe on its root, publishing its snapshot on `store`, dispatching
 * the commit's `cycle-workspace`, and holding the settle through `settleGate`.
 */
export function useWorkspaceSwipeDriver(params: UseWorkspaceSwipeDriverParams): void {
  const { store } = params;
  const snapshotRef = React.useRef<TilingWorkspaceSwipeSnapshot>(TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT);
  const dispatchRef = useLatestRef(params.dispatch);
  const latest = useLatestRef(params);
  const factsRef = React.useRef(createSwipeFacts());
  const onState = React.useCallback(
    (state: PagedSwipeState, sizePx: number): void => {
      latest.current.onFrame?.(state, sizePx);
      const { activeIndex = 0, count, wrap = false } = latest.current;
      const total: number = count ?? Number.POSITIVE_INFINITY;
      const facts = factsRef.current(state, activeIndex, total, wrap && total > 1);
      // The stage publishes the position while it settles (it follows its own settle): a state arriving meanwhile (a
      // trackpad's momentum) keeps it, and builds on what the store holds, not on the last snapshot this hook made.
      const current: TilingWorkspaceSwipeSnapshot = store.getSnapshot();
      const held =
        facts != null && state.phase === "settling" && current.phase === "settling" && current.position != null
          ? { ...facts, position: current.position }
          : facts;
      snapshotRef.current = workspaceSwipeSnapshotOf(state, current, held);
      store.publish(snapshotRef.current);
    },
    [latest, store],
  );
  const onCommit = React.useCallback((target: TilingWorkspaceSwipeTarget, input: SwipeInput): void => {
    if (input === "wheel") latest.current.onWheelCommit?.();
    dispatchRef.current(swipeCommitCommand(target));
  }, [dispatchRef, latest]);
  usePagedSwipe({
    element: params.element,
    wheel: params.wheel,
    touch: params.touch,
    // A finger at the first or last workspace gives a little; a wheel never arms towards nothing.
    band: params.touch,
    config: params.config,
    hasPrev: params.hasPrev,
    hasNext: params.hasNext,
    blocked: params.dragActive,
    onState,
    onCommit,
    settleGate: params.settleGate,
    scheduler: params.scheduler,
  });
}

/** Options of {@link useTilingWorkspaceSwipe}. */
export interface TilingWorkspaceSwipeOptions {
  /** The swipe's numbers: pass the renderer's `interaction.swipe` so both swipes feel the same (fields not given keep `TILING_SWIPE_DEFAULTS`). */
  config?: Partial<TilingSwipeConfig>;
  /**
   * Draw the swipe: called on every frame of it with where to put the element. While settling, a returned promise
   * holds the next swipe until it resolves (the element's slide in or back). Without it nothing is drawn.
   */
  draw?: (frame: TilingWorkspaceSwipeFrame) => void | Promise<void>;
}

/**
 * Swipe an element sideways to change workspace: the same swipe as the set-mode renderer's, on any element (a page
 * that lists the active workspace's panes, for one), over a workspace set controller. A committed swipe switches to
 * the neighbouring workspace (wrapping when `config.wrap`). Content that can still scroll that way, or that keeps its
 * gestures (`TILING_KEEP_SWIPE_ATTRIBUTE`), takes the swipe first; a swipe that starts at the screen's edge is the
 * system's. Under a {@link TilingWorkspaceSwipeScope} it publishes what {@link useWorkspaceSwipe} reads; it returns the
 * same snapshot.
 */
export function useTilingWorkspaceSwipe(
  elementRef: React.RefObject<HTMLElement | null>,
  controller: TilingWorkspaceSetController,
  options: TilingWorkspaceSwipeOptions = {},
): TilingWorkspaceSwipeSnapshot {
  const store: TilingWorkspaceSwipeStore = useWorkspaceSwipeStore();
  const [element, setElement] = React.useState<HTMLElement | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs after every commit to notice a new node behind the ref; the update is guarded
  React.useLayoutEffect((): void => {
    if (elementRef.current !== element) {
      setElement(elementRef.current);
    }
  });
  // A config object made anew each render must not rebuild the swipe: it is keyed by its fields.
  const configKey: string = JSON.stringify(options.config ?? null);
  const config: TilingSwipeConfig = React.useMemo(
    (): TilingSwipeConfig => resolveSwipeConfig(JSON.parse(configKey) as Partial<TilingSwipeConfig> | null),
    [configKey],
  );
  const set = controller.set;
  const index: number = set.workspaces.findIndex((workspace: TilingWorkspace): boolean => workspace.id === set.activeId);
  const count: number = set.workspaces.length;
  const latest = useLatestRef({ controller, options, index, count, config });
  const snapshotRef = React.useRef<TilingWorkspaceSwipeSnapshot>(TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT);
  const pendingDraw = React.useRef<Promise<void> | null>(null);
  const factsRef = React.useRef(createSwipeFacts());

  const onState = React.useCallback(
    (state: PagedSwipeState, sizePx: number): void => {
      const { index: at, count: total, config: numbers } = latest.current;
      const facts = factsRef.current(state, Math.max(0, at), total, numbers.wrap && total > 1);
      snapshotRef.current = workspaceSwipeSnapshotOf(state, snapshotRef.current, facts);
      store.publish(snapshotRef.current);
      const draw = latest.current.options.draw;
      if (draw == null) {
        return;
      }
      const position: number = facts?.position ?? Math.max(0, at);
      const pastEnd: "first" | "last" | null = facts?.pastEnd ?? null;
      const frame: TilingWorkspaceSwipeFrame =
        state.phase === "settling"
          ? { phase: state.phase, progress: state.progress, offsetPx: 0, outcome: state.outcome, position, pastEnd }
          : { phase: state.phase, progress: state.progress, offsetPx: offsetOf(state, sizePx), position, pastEnd };
      const result: void | Promise<void> = draw(frame);
      pendingDraw.current = state.phase === "settling" && result instanceof Promise ? result : null;
    },
    [latest, store],
  );
  const onCommit = React.useCallback((target: TilingWorkspaceSwipeTarget): void => {
    const { controller: live, index: at, count: total, config: numbers } = latest.current;
    if (at < 0 || total === 0) {
      return;
    }
    const step: number = target === "next" ? 1 : -1;
    const to: number = numbers.wrap ? (at + step + total) % total : at + step;
    const workspace: TilingWorkspace | undefined = live.set.workspaces[to];
    if (workspace != null) {
      live.onWorkspacesChange(switchWorkspace(live.set, workspace.id));
    }
  }, [latest]);
  const settleGate = React.useCallback((_outcome: TilingSwipeOutcome, done: () => void): void => {
    const pending: Promise<void> | null = pendingDraw.current;
    pendingDraw.current = null;
    if (pending == null) {
      done();
      return;
    }
    pending.then(done, done);
  }, []);

  usePagedSwipe({
    element,
    // A finger: an element of a host's own (a page of panes) swipes by touch; the renderer's swipe takes the trackpad.
    wheel: false,
    touch: true,
    band: true,
    config,
    hasPrev: index > 0 || (config.wrap && count > 1),
    hasNext: (index >= 0 && index < count - 1) || (config.wrap && count > 1),
    blocked: false,
    onState,
    onCommit,
    settleGate,
  });
  // eslint-disable-next-line @typescript-eslint/unbound-method -- the store's methods are arrow functions
  return React.useSyncExternalStore(store.subscribe, store.getSnapshot, readIdleSnapshot);
}
