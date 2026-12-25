/**
 * A pane drag without a view: the drag machine and its input driver (`../controller`), fed one coalesced sample per
 * frame, over placement's drag hit. The hit reads the layout as it was at the lift, so the panes stay where they are
 * and a mark says where the held one would land. A release commits the place the last frame marked.
 */
import { createDragIntent, type DragIntent } from "@n-uf/motion/drag";
import type { TilingAfter, TilingDrag, TilingHit, TilingHitRead, TilingHitTarget, TilingRefusal } from "@n-uf/placement/tiling";
import { createTilingController as createInteractionStore, type TilingController as InteractionStore } from "../controller";
import { clampHeldRectToStage } from "../drag-landing";
import type { DragMachineEvent, DragMachinePoint, DragMachineState, DragResolvedTarget } from "../drag-machine";
import { createDragWatchdog, resolveIdleExpiry } from "../drag-recovery";
import type { TilingFrameLoop } from "../frame-loop";
import type { TilingRect } from "../leaf-geometry";
import { findLeafById } from "../state";
import {
  collectStaticGatedLeafIds,
  createLayoutTilingDrag,
  deriveDropCommit,
  tilingDropStateOf,
  tilingRefusedDropStateOf,
  tilingStillTiles,
  type TilingDragTree,
} from "../tiling-drag-tree";
import type {
  ResolvedTilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingPaneShortEvent,
  TilingTileSizingSource,
} from "../types";
import { movesAsGroup } from "./snapshot";
import type { TilingDragView, TilingDropView, TilingInterruption, TilingPointerInput, TilingViewPort, TilingViewSize } from "./types";

/** What the drag reads of the controller, live. */
export interface PaneDragScene {
  readonly layout: TilingLayoutNode;
  readonly size: TilingViewSize;
  readonly config: TilingLayoutConfig;
  readonly tiles: TilingTileSizingSource;
  readonly capabilities: ResolvedTilingInteractionCapabilities;
  /** The order the drawn layout keeps panes open in (tile ids). */
  readonly foldOrder: ReadonlyArray<string>;
}

export interface PaneDragHost {
  readonly loop: TilingFrameLoop;
  readonly scene: () => PaneDragScene;
  readonly port: () => TilingViewPort | null;
  /** Run a change; what it reports and draws goes out once it is done. */
  readonly batch: (run: () => void) => void;
  /** A drop landed: the tree it commits, the pane it moved, and the fold order it was shown with. */
  readonly dropped: (layout: TilingLayoutNode, leafId: string, foldOrder: ReadonlyArray<string>) => void;
  readonly paneShort: (event: TilingPaneShortEvent) => void;
}

export interface PaneDrag {
  /** The interaction store: the drag machine, and the focus, maximize, move mode and fold order kept beside it. */
  readonly store: InteractionStore;
  /** The pointer of the press or drag in flight, or `null`. */
  readonly pointerId: () => number | null;
  readonly press: (leafId: string, rect: TilingRect, event: TilingPointerInput) => void;
  readonly move: (event: TilingPointerInput) => void;
  readonly release: () => void;
  readonly interrupt: (reason: TilingInterruption) => void;
  /** The layout changed under the drag: read the pointer's place again on the new one, or end where the pane is gone. */
  readonly rebase: () => void;
  readonly view: () => { readonly drag: TilingDragView | null; readonly drop: TilingDropView | null };
  /** Drop the drag and its timers, telling nobody. */
  readonly dispose: () => void;
}

/** One lift: placement's drag of the pane, its hit, and what the last sample read. */
interface Lift {
  readonly drag: TilingDrag<TilingDragTree, string>;
  readonly hit: TilingHit<TilingDragTree, string>;
  readonly intent: DragIntent<TilingHitTarget<string>>;
  read: TilingHitRead<string> | null;
  refusal: TilingRefusal<string> | null;
}

const SAMPLE_KEY: string = "pane-drag";

const INTERRUPTIONS: Readonly<Record<TilingInterruption, "ESCAPE" | "BLUR" | "VISIBILITY_HIDDEN" | "POINTER_CANCEL">> = {
  cancel: "POINTER_CANCEL",
  lostcapture: "POINTER_CANCEL",
  escape: "ESCAPE",
  blur: "BLUR",
  visibility: "VISIBILITY_HIDDEN",
};

export function createPaneDrag(host: PaneDragHost): PaneDrag {
  const { loop } = host;
  let lift: Lift | null = null;
  let longPress: number | null = null;
  let last: DragMachinePoint | null = null;

  const pixelRatio = (): number => host.port()?.pixelRatio?.() ?? 1;

  const liftOf = (sourceLeafId: string): Lift | null => {
    const { layout, size, config, tiles, capabilities, foldOrder } = host.scene();
    const { centerRatioX, centerRatioY, centerMinPx } = capabilities.dropHitZoneGeometry;
    const state: DragMachineState = store.getState().drag;
    const drag = createLayoutTilingDrag({
      layout,
      sourceLeafId,
      subject: state.phase === "armed" || state.phase === "dragging" ? state.subject : undefined,
      container: size,
      config,
      tiles,
      foldOrder,
      still: tilingStillTiles(layout, collectStaticGatedLeafIds(layout)),
      groupOnDrop: !capabilities.grouping.enable || capabilities.grouping.groupOnDrop,
    });
    if (drag == null) return null;
    const regions = { centerX: centerRatioX, centerY: centerRatioY, centerMin: centerMinPx, pixelRatio: pixelRatio() };
    const hit = drag.hit("lift", { regions });
    return { drag, hit, intent: createDragIntent({ ...hit.intent }), read: null, refusal: null };
  };

  /** The place under the pointer, by the hit's own hold rule. */
  const resolveTarget = (x: number, y: number, sourceLeafId: string): DragResolvedTarget | null => {
    lift ??= liftOf(sourceLeafId);
    if (lift == null) return null;
    const origin: DragMachinePoint = host.port()?.origin() ?? { x: 0, y: 0 };
    const point: DragMachinePoint = { x: x - origin.x, y: y - origin.y };
    const read = lift.hit.read(lift.intent.update(point, loop.now(), lift.hit.targets), point);
    const tree: TilingLayoutNode = lift.drag.lift.tree.layout ?? host.scene().layout;
    lift.read = read;
    lift.refusal = null;
    if (read.held != null) return read.held.kind === "home" ? null : tilingDropStateOf(tree, read.held, read.mark, pixelRatio());
    if (read.refused == null || read.refused.kind === "home") return null;
    lift.refusal = lift.drag.after(read.refused).refusal;
    return tilingRefusedDropStateOf(tree, read.refused, lift.refusal?.code ?? "refused", pixelRatio());
  };

  const store: InteractionStore = createInteractionStore({
    host: {
      resolveTarget,
      heldHome: (): boolean => lift?.read?.held?.kind === "home",
      capturePointer: (pointerId: number): void => host.port()?.capturePointer(pointerId),
    },
  });

  const phase = (): DragMachineState["phase"] => store.getState().drag.phase;

  const watchdog = (): ReturnType<typeof createDragWatchdog> =>
    createDragWatchdog({
      maxIdleMs: host.scene().capabilities.dragRecovery.maxDraggingIdleMs,
      now: (): number => loop.now(),
      scheduler: loop,
      onExpire: (): void => {
        const id: number | null = pointerId();
        if (id == null) return;
        const verdict = resolveIdleExpiry({
          pointerHeld: host.port()?.holdsPointer(id) ?? false,
          competingCancelAllowed: store.input.shouldDispatchCompetingCancel(),
        });
        if (verdict === "rearm") idle?.progress();
        else interrupt("cancel");
      },
    });
  let idle: ReturnType<typeof createDragWatchdog> | null = null;

  const pointerId = (): number | null => {
    const state: DragMachineState = store.getState().drag;
    return state.phase === "armed" || state.phase === "dragging" ? state.pointerId : null;
  };

  const stopLongPress = (): void => {
    if (longPress != null) loop.clearTimer(longPress);
    longPress = null;
  };

  /** Everything the gesture held: its frame, its timers, the lift and the pointer. */
  const letGo = (held: number | null): void => {
    loop.endDragPointerUp(SAMPLE_KEY);
    stopLongPress();
    idle?.cancel();
    idle = null;
    lift = null;
    last = null;
    store.input.reset();
    if (held != null) host.port()?.releasePointer(held);
  };

  /** What a settled drag commits, or `null`. */
  const dropOf = (settled: DragMachineState): TilingAfter<TilingDragTree, string> | null => {
    if (settled.phase !== "settling" || settled.outcome !== "commit" || settled.resolvedTarget == null) return null;
    const { layout, size, config } = host.scene();
    const { sourceLeafId, subject, resolvedTarget: target } = settled;
    return deriveDropCommit({ layout, sourceLeafId, subject, target, container: size, config, drag: lift?.drag });
  };

  /** End the gesture with `event`; the machine is idle when this returns. */
  const end = (event: DragMachineEvent): void => {
    const held: number | null = pointerId();
    if (held == null) return;
    host.batch((): void => {
      store.dispatch(event);
      const settled: DragMachineState = store.getState().drag;
      const drop = dropOf(settled);
      const refusal: TilingRefusal<string> | null = event.type === "POINTER_UP" ? (lift?.refusal ?? null) : null;
      if (settled.phase === "settling") store.dispatch({ type: "SETTLE_DONE" });
      letGo(held);
      if (settled.phase !== "settling") return;
      if (drop?.tree.layout != null) host.dropped(drop.tree.layout, settled.sourceLeafId, drop.order);
      else if (refusal?.code === "fit") {
        host.paneShort({ cause: "drop", leafId: settled.sourceLeafId, applied: false, short: refusal });
      }
    });
  };

  const interrupt = (reason: TilingInterruption): void => end({ type: INTERRUPTIONS[reason] });

  const sample = (point: DragMachinePoint): void =>
    host.batch((): void => {
      const held: number | null = pointerId();
      store.input.processPointerSample(point);
      if (phase() === "dragging") stopLongPress();
      // A finger that scrolls away before the long press gives the press back to the page.
      else if (phase() === "idle") letGo(held);
    });

  /** A finger held still long enough: the pane lifts where it is. */
  const lifted = (): void => {
    longPress = null;
    // A move still waiting for its frame counts first: a finger that has already left is a swipe, not a hold.
    loop.endTouchLongPress(SAMPLE_KEY);
    const state: DragMachineState = store.getState().drag;
    if (state.phase !== "armed") return;
    host.batch((): void => {
      host.port()?.capturePointer(state.pointerId);
      store.dispatch({ type: "LONG_PRESS", pointerId: state.pointerId });
      store.input.captureInitialTarget(state.sourceLeafId, last ?? state.originClient, state.pointerId);
    });
  };

  return {
    store,
    pointerId,
    press(leafId: string, rect: TilingRect, event: TilingPointerInput): void {
      const { layout, config, capabilities } = host.scene();
      const touch: boolean = event.pointerType === "touch";
      if (!capabilities.rearrange || (touch && !capabilities.touchDrag.enable)) return;
      if (collectStaticGatedLeafIds(layout).has(leafId)) return;
      const origin: DragMachinePoint = host.port()?.origin() ?? { x: 0, y: 0 };
      const anchor: DragMachinePoint = { x: rect.x + origin.x, y: rect.y + origin.y };
      last = { x: event.x, y: event.y };
      store.dispatch({
        type: "POINTER_DOWN",
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        // Where the layout folds, only the long press picks a pane up: a sideways swipe stays a swipe.
        holdOnly: touch && Boolean(config.fold),
        sourceLeafId: leafId,
        subject: movesAsGroup(layout, leafId) ? "group" : "pane",
        anchorFootprint: { left: anchor.x, top: anchor.y, width: rect.width, height: rect.height },
        pointerAnchorOffset: { x: event.x - anchor.x, y: event.y - anchor.y },
        originClient: last,
      });
      if (touch) longPress = loop.setTimer(lifted, capabilities.touchDrag.longPressMs);
      if (capabilities.dragRecovery.enable) {
        idle = watchdog();
        idle.progress();
      }
    },
    move(event: TilingPointerInput): void {
      idle?.progress();
      const point: DragMachinePoint = { x: event.x, y: event.y };
      last = point;
      loop.scheduleLatest(SAMPLE_KEY, (): void => sample(point));
    },
    release(): void {
      // Dropped, never flushed: what no frame has shown is not committed.
      loop.endDragPointerUp(SAMPLE_KEY);
      store.input.latchRelease();
      const held: number | null = pointerId();
      if (held != null) end({ type: "POINTER_UP", pointerId: held });
    },
    interrupt,
    rebase(): void {
      const state: DragMachineState = store.getState().drag;
      if (state.phase === "armed" && findLeafById(host.scene().layout, state.sourceLeafId) == null) interrupt("cancel");
      if (state.phase !== "dragging" || last == null) return;
      lift = liftOf(state.sourceLeafId);
      if (lift == null) interrupt("cancel");
      else store.input.captureInitialTarget(state.sourceLeafId, last, state.pointerId);
    },
    view(): { readonly drag: TilingDragView | null; readonly drop: TilingDropView | null } {
      const state: DragMachineState = store.getState().drag;
      if (state.phase !== "dragging") return { drag: null, drop: null };
      const { left, top, width, height } = state.heldFootprint;
      const origin: DragMachinePoint = host.port()?.origin() ?? { x: 0, y: 0 };
      const target: DragResolvedTarget | null = state.resolvedTarget;
      const drag: TilingDragView = {
        sourceLeafId: state.sourceLeafId,
        held: clampHeldRectToStage({ x: left - origin.x, y: top - origin.y, width, height }, host.scene().size),
        refused: target?.blockedReason != null,
      };
      return {
        drag,
        drop: target?.mark == null ? null : { leafId: target.leafId, action: target.action, side: target.finalEdge, rect: { ...target.mark.rect } },
      };
    },
    dispose(): void {
      const held: number | null = pointerId();
      if (held != null) store.dispatch({ type: "POINTER_CANCEL" });
      store.dispatch({ type: "SETTLE_DONE" });
      letGo(held);
    },
  };
}
