/**
 * The headless tiling controller: a layout, its commands and its gestures, with no DOM and no framework. A host gives
 * it inputs and pointer samples, a view draws its snapshots, and every frame and timer comes from the one clock it is
 * made on. `../../dom/mount-tiling.ts` is a whole tiling made of it and plain elements.
 *
 * Everything that changes state runs in a batch: the host's reports go out in order once the change is whole, then one
 * snapshot, then what needs it drawn (moving document focus). A report may dispatch again; it joins the batch.
 */
import { canRunTilingCommand, routeTilingCommandVerdict, type TilingCommandState, type TilingCommandStep } from "../command-router";
import { resolveCommandGates, type TilingCommandGates } from "../commands";
import type { FitGate } from "../fit-step";
import { pruneFocusHistory, pushFocusHistory, type FocusHistory } from "../focus-history";
import { foldOrderOf, foldOrderToFront } from "../fold-order";
import { createTilingFrameLoop, type TilingFrameLoop } from "../frame-loop";
import { resolveInteractionCapabilities } from "../interaction-capabilities";
import { expectedTileIdsFromHostTiles } from "../layout-normalize";
import { findLeafById, updateSplitRatio } from "../state";
import {
  TILING_DEFAULT_COLLAPSED_EXTENT_PX,
  type ResolvedTilingInteractionCapabilities,
  type TilingCommand,
  type TilingKeyboardEventLike,
  type TilingLayoutNode,
  type TilingPaneShortEvent,
} from "../types";
import { layoutsEqual } from "../workspace-set";
import { createBatch, createSnapshotFeed, type SnapshotFeed } from "./batch";
import { createFitQueue, type FitQueue } from "./fit-queue";
import { createHandleDrag, type HandleDrag } from "./handle-drag";
import { commandOfKey } from "./keys";
import { createPaneDrag, type PaneDrag, type PaneDragScene } from "./pane-drag";
import { nextSnapshot } from "./snapshot";
import { boundedRatio, layOutStage, reconcileTree, seatsEveryTile, stageConfigOf, type Stage, type StageDivider } from "./stage";
import type {
  TilingController,
  TilingControllerInputs,
  TilingControllerOptions,
  TilingInterruption,
  TilingPointerInput,
  TilingSeat,
  TilingSnapshot,
  TilingViewPort,
  TilingViewSize,
} from "./types";

const UNMEASURED: TilingViewSize = { width: 0, height: 0 };

/** Create the controller on its own frame loop (`clock`) or on its host's (`loop`). */
export function createTilingController(options: TilingControllerOptions): TilingController {
  const loop: TilingFrameLoop = options.loop ?? createTilingFrameLoop(options.clock);
  const feed: SnapshotFeed = createSnapshotFeed();

  let inputs: TilingControllerInputs = { ...options.inputs, config: stageConfigOf(options.inputs.config) };
  let capabilities: ResolvedTilingInteractionCapabilities = resolveInteractionCapabilities(inputs.interaction);
  let layout: TilingLayoutNode = inputs.layout;
  /** The last size with an area, and whether the last measure had one. */
  let size: TilingViewSize | null = null;
  let measured: boolean = false;
  let port: TilingViewPort | null = null;
  let dragWasActive: boolean = false;
  let disposed: boolean = false;
  /** The revision that first drew the layout of now, and the last one the view has drawn. */
  let layoutRevision: number = 1;
  let drawnRevision: number = 0;
  let laidOut: { readonly key: ReadonlyArray<unknown>; readonly stage: Stage } | null = null;

  const state = (): ReturnType<PaneDrag["store"]["getState"]> => paneDrag.store.getState();
  const dragging = (): boolean => state().drag.phase === "dragging";
  const maximizedLeafId = (): string | null => (capabilities.maximize.enable ? state().maximize : null);

  /** The stage of now, laid out once per change of what it reads. */
  const stage = (): Stage | null => {
    if (size == null) return null;
    const key: ReadonlyArray<unknown> = [layout, size, inputs.config, state().foldOrder, inputs.tiles];
    if (laidOut == null || key.some((part: unknown, i: number): boolean => part !== laidOut?.key[i])) {
      laidOut = { key, stage: layOutStage(layout, size, inputs.config, state().foldOrder, inputs.tiles) };
    }
    return laidOut.stage;
  };

  const readSnapshot = (previous: TilingSnapshot | null): TilingSnapshot =>
    nextSnapshot(previous, {
      layout,
      size,
      stage: stage(),
      capabilities,
      focusedLeafId: state().focus,
      maximizedLeafId: maximizedLeafId(),
      moveMode: state().moveMode,
      dragState: state().drag,
      ...paneDrag.view(),
      resizingHandleId: handleDrag.handleId(),
    });

  const { run: batch, report, onceDrawn, close } = createBatch({
    whole(): void {
      if (maximizedLeafId() != null) interrupted("cancel");
      handleDrag.rebase();
      fit.flush();
      if (dragging() === dragWasActive) return;
      const active: boolean = (dragWasActive = dragging());
      report((): void => inputs.onDragActiveChange?.(active));
    },
    publish(): void {
      const before: TilingSnapshot = snapshot;
      snapshot = readSnapshot(before);
      if (snapshot === before) return;
      if (snapshot.layout !== before.layout) layoutRevision = snapshot.revision;
      feed.tell(before, snapshot);
    },
  });

  const paneShort = (event: TilingPaneShortEvent): void => report((): void => inputs.onPaneShort?.(event));

  const setMaximized = (leafId: string | null): void => {
    if (state().maximize === leafId) return;
    paneDrag.store.setMaximize(leafId);
    report((): void => inputs.onMaximizedLeafChange?.(leafId));
  };

  const setFocus = (leafId: string | null, tell: boolean = true): void => {
    const tileId: string | undefined = leafId == null ? undefined : findLeafById(layout, leafId)?.tileId;
    if (state().focus === leafId || (leafId != null && tileId == null)) return;
    paneDrag.store.setFocus(leafId);
    if (leafId != null) paneDrag.store.updateFocusHistory((history: FocusHistory): FocusHistory => pushFocusHistory(history, leafId));
    if (tileId != null) paneDrag.store.setFoldOrder((order: ReadonlyArray<string>): ReadonlyArray<string> => foldOrderToFront(order, tileId));
    if (tell) report((): void => inputs.onFocusedLeafChange?.(leafId));
  };

  /** The layout is `next` now: what named a pane it no longer has lets go of it, and a drag reads it afresh. */
  const adoptLayout = (next: TilingLayoutNode): void => {
    layout = next;
    const { focus, maximize, moveMode } = state();
    const gone = (leafId: string | null | undefined): boolean => leafId != null && findLeafById(next, leafId) == null;
    if (gone(focus)) setFocus(null);
    if (gone(maximize)) setMaximized(null);
    if (gone(moveMode?.sourceLeafId) || gone(moveMode?.targetLeafId)) paneDrag.store.setMoveMode(null);
    paneDrag.store.updateFocusHistory((history: FocusHistory): FocusHistory =>
      pruneFocusHistory(history, history.entries.filter((leafId: string): boolean => !gone(leafId))),
    );
    paneDrag.rebase();
    handleDrag.rebase();
  };

  const commitLayout = (next: TilingLayoutNode): void => {
    if (next === layout) return;
    adoptLayout(next);
    report((): void => inputs.onLayoutChange?.(next));
  };

  /** Commit `next` unless it says what the layout says already. */
  const commitChanged = (next: TilingLayoutNode): void => {
    if (!layoutsEqual(next, layout)) commitLayout(next);
  };

  const reconciled = (tree: TilingLayoutNode): TilingLayoutNode => reconcileTree(tree, size ?? UNMEASURED, inputs.config, inputs.tiles);

  const paneDrag: PaneDrag = createPaneDrag({
    loop,
    scene: (): PaneDragScene => ({
      layout,
      size: size ?? UNMEASURED,
      config: inputs.config,
      tiles: inputs.tiles,
      capabilities,
      foldOrder: state().foldOrder,
    }),
    port: (): TilingViewPort | null => port,
    batch,
    dropped(tree: TilingLayoutNode, leafId: string, foldOrder: ReadonlyArray<string>): void {
      if (!seatsEveryTile(tree, inputs.tiles)) return;
      commitLayout(reconciled(tree));
      if (capabilities.focus) setFocus(leafId);
      // The order the drop was shown with, so the frame after it is what the drag showed.
      if (inputs.config.fold) paneDrag.store.setFoldOrder(foldOrderOf(foldOrder));
    },
    paneShort,
  });

  const handleDrag: HandleDrag = createHandleDrag({
    loop,
    port: (): TilingViewPort | null => port,
    batch,
    divider: (handleId: string): StageDivider | null => stage()?.dividers.get(handleId) ?? null,
    setRatio: (handleId: string, ratio: number): void => commitChanged(updateSplitRatio(layout, handleId, ratio)),
    settled: (): void => commitChanged(reconciled(layout)),
  });

  const isGestureLive = (): boolean => paneDrag.pointerId() != null || handleDrag.pointerId() != null;

  const gates = (): TilingCommandGates => ({
    ...resolveCommandGates(capabilities, "single-layout"),
    hasFitToContent: inputs.fitToContent != null,
    hasDefaultLayout: inputs.defaultLayout != null,
  });

  const commandState = (): TilingCommandState => ({
    gates: gates(),
    folded: (stage()?.plan.folds.length ?? 0) > 0,
    layout,
    defaultLayout: inputs.defaultLayout,
    focusedLeafId: state().focus,
    maximizedLeafId: maximizedLeafId(),
    focusHistory: paneDrag.store.getFocusHistory(),
    moveMode: state().moveMode,
    domFocusLeafId: port?.focusedPane() ?? null,
    stage: size ?? UNMEASURED,
    config: inputs.config,
    expectedTileIds: expectedTileIdsFromHostTiles(inputs.tiles),
    tiles: inputs.tiles,
    collapsedExtentPx: inputs.config.collapsedExtentPx ?? TILING_DEFAULT_COLLAPSED_EXTENT_PX,
    measure: {
      paneSize: (leafId: string): TilingViewSize | null => {
        const rect = stage()?.plan.leaves.get(leafId);
        return rect == null ? null : { width: Math.round(rect.width), height: Math.round(rect.height) };
      },
      viewport: (): TilingViewSize | null => size,
      paneFocusable: (leafId: string): boolean => port != null && findLeafById(layout, leafId) != null,
    },
    workspaces: null,
  });

  const fit: FitQueue = createFitQueue({
    scene: () => ({ layout, size: size ?? UNMEASURED, config: inputs.config, tiles: inputs.tiles, fitToContent: inputs.fitToContent }),
    // A fit waits for a measured viewport, the end of a gesture, and the view to have drawn the layout it would change.
    gate: (): FitGate => ({
      measured,
      paneDrag: paneDrag.pointerId() != null,
      springLoadRearming: false,
      dividerDrag: handleDrag.pointerId() != null,
      settled: port == null || (layout === snapshot.layout && drawnRevision >= layoutRevision),
    }),
    commit: (next: TilingLayoutNode): void => commitLayout(next),
    paneShort,
  });

  const applyStep = (command: TilingCommand, step: TilingCommandStep): void => {
    if (step.moveMode !== undefined) paneDrag.store.setMoveMode(step.moveMode);
    if (step.layout !== undefined) {
      if (command.kind === "reset-layout") fit.reset(step.layout);
      else commitLayout(step.layout);
    }
    if (step.focus !== undefined) setFocus(step.focus.leafId);
    if (step.maximizedLeafId !== undefined) setMaximized(step.maximizedLeafId);
    if (step.fitToContent === true) fit.ask();
    if (step.paneShort !== undefined) paneShort(step.paneShort);
    const focusDrawn: string | undefined = step.domFocusLeafId;
    if (focusDrawn !== undefined) onceDrawn((): void => port?.focusPane(focusDrawn));
  };

  /** Run `command`. Whether it did something. */
  const run = (command: TilingCommand): boolean =>
    !disposed &&
    batch((): boolean => {
      // A reset just before a fit, in one change, is fitted before anyone hears of it.
      if (command.kind !== "fit-to-content") fit.flush();
      const verdict = routeTilingCommandVerdict(commandState(), command);
      if ("step" in verdict) {
        applyStep(command, verdict.step);
        return true;
      }
      if (verdict.refused === "fit") paneShort(verdict.paneShort);
      return false;
    });

  const interrupted = (reason: TilingInterruption): void => {
    paneDrag.interrupt(reason);
    if (handleDrag.pointerId() != null) handleDrag.end();
  };

  /** Whether a press may start a gesture. A second finger ends the first one's: two fingers are another gesture. */
  const mayPress = (event: TilingPointerInput): boolean => {
    if (disposed || size == null) return false;
    if (!isGestureLive()) return true;
    // The same pointer again: its release was lost, and this is a new press.
    const again: boolean = event.pointerId === (paneDrag.pointerId() ?? handleDrag.pointerId());
    if (again || event.pointerType === "touch") interrupted("cancel");
    return again;
  };

  const resized = (next: TilingViewSize): void => {
    if (disposed) return;
    batch((): void => {
      measured = next.width > 0 && next.height > 0;
      if (!measured || (size?.width === next.width && size.height === next.height)) return;
      size = { width: next.width, height: next.height };
      paneDrag.rebase();
    });
  };

  const setInputs = (next: Partial<TilingControllerInputs>): void => {
    if (disposed) return;
    batch((): void => {
      const before: TilingControllerInputs = inputs;
      const { layout: tree = before.layout, tiles = before.tiles, config = before.config } = next;
      inputs = { ...before, ...next, layout: tree, tiles, config: config === before.config ? config : stageConfigOf(config) };
      if (inputs.interaction !== before.interaction) capabilities = resolveInteractionCapabilities(inputs.interaction);
      if (tree !== before.layout && tree !== layout) adoptLayout(tree);
      seed(before);
    });
  };

  /** Take up the focus and maximize given anew, and mend a layout that does not seat the tiles there are. */
  const seed = (before: TilingControllerInputs | null): void => {
    const { focusedLeafId: focus, maximizedLeafId: maximize } = inputs;
    if (focus !== undefined && focus !== before?.focusedLeafId) setFocus(focus, false);
    const isPane: boolean = maximize == null || findLeafById(layout, maximize) != null;
    if (maximize !== undefined && maximize !== before?.maximizedLeafId && isPane) paneDrag.store.setMaximize(maximize);
    if (!isGestureLive() && !seatsEveryTile(layout, inputs.tiles)) commitLayout(reconciled(layout));
  };

  // What the seed mends is reported with the first change (at the latest when a view is attached), not from in here.
  seed(null);
  let snapshot: TilingSnapshot = readSnapshot(null);

  return {
    setInputs,
    attach(next: TilingViewPort): () => void {
      port = next;
      drawnRevision = 0;
      resized(next.measure() ?? UNMEASURED);
      return (): void => {
        if (port !== next) return;
        interrupted("cancel");
        port = null;
      };
    },
    resized,
    committed(revision: number): void {
      if (disposed || revision <= drawnRevision) return;
      drawnRevision = revision;
      if (fit.waiting()) batch((): void => {});
    },
    interrupted,
    focused(leafId: string): void {
      if (!disposed && capabilities.focus) batch((): void => setFocus(leafId));
    },
    canRun: (command: TilingCommand): boolean => !disposed && canRunTilingCommand(commandState(), command),
    dispatch: (command: TilingCommand): void => void run(command),
    pointerDownPane(leafId: string, event: TilingPointerInput): void {
      if (!mayPress(event)) return;
      const seat: TilingSeat | undefined = snapshot.seats.get(leafId);
      if (seat?.rect == null || seat.hidden) return;
      const { rect, maximized } = seat;
      batch((): void => {
        if (capabilities.focus) setFocus(leafId);
        // A maximized pane has nowhere to go: its grip only focuses it.
        if (!maximized) paneDrag.press(leafId, rect, event);
      });
    },
    pointerDownHandle(handleId: string, event: TilingPointerInput): void {
      const handle = snapshot.handles.find(({ id }): boolean => id === handleId);
      if (mayPress(event) && handle?.interactive === true) batch((): void => handleDrag.press(handleId, event));
    },
    pointerMove(event: TilingPointerInput): void {
      if (event.pointerId === paneDrag.pointerId()) paneDrag.move(event);
      else if (event.pointerId === handleDrag.pointerId()) handleDrag.move(event);
    },
    pointerUp(event: TilingPointerInput): void {
      if (event.pointerId === paneDrag.pointerId()) paneDrag.release();
      else if (event.pointerId === handleDrag.pointerId()) handleDrag.end();
    },
    pointerCancel(event: TilingPointerInput): void {
      if (event.pointerId === paneDrag.pointerId() || event.pointerId === handleDrag.pointerId()) interrupted("cancel");
    },
    setHandleRatio(handleId: string, ratio: number): boolean {
      const divider: StageDivider | undefined = stage()?.dividers.get(handleId);
      if (disposed || divider == null || snapshot.handles.find(({ id }): boolean => id === handleId)?.interactive !== true) return false;
      const before: TilingLayoutNode = layout;
      batch((): void => commitChanged(updateSplitRatio(layout, handleId, boundedRatio(divider, ratio))));
      return layout !== before;
    },
    keyDown(event: TilingKeyboardEventLike): boolean {
      if (disposed) return false;
      if (isGestureLive()) {
        if (event.code !== "Escape") return false;
        interrupted("escape");
        return true;
      }
      const command: TilingCommand | null = commandOfKey(event, capabilities, gates(), state().moveMode != null);
      return command != null && run(command);
    },
    isGestureLive,
    getSnapshot: (): TilingSnapshot => snapshot,
    subscribe: feed.subscribe,
    subscribeSeat: feed.subscribeSeat,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      paneDrag.dispose();
      handleDrag.dispose();
      paneDrag.store.dispose();
      snapshot = readSnapshot(snapshot);
      feed.close();
      close();
      port = null;
      if (options.loop == null) loop.dispose();
    },
  };
}
