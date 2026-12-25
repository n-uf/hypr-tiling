import * as React from "react";
import { type FocusHistory, pruneFocusHistory } from "../../../../engine/focus-history";
import { liveMultiSelection } from "../../../../engine/multi-selection";
import { readLeafNodeIds } from "../../../../engine/state";
import type { TilingMoveModeState, TilingMultiSelectionEntry, TilingPaneSwitcherState } from "../../../types";
import { measureViewportClientFrame, type ViewportClientFrame } from "../../../viewport-frame";
import { clampUnitInterval } from "../../colors";
import type { TilingClientRectLike } from "../../drag-pointer";
import type { RendererBase } from "../base/use-renderer-base";
import type { InteractionMachine } from "./use-interaction-controller";
import type { LeafMotionRefs } from "./use-leaf-motion-refs";

/** The focus, maximize, switcher, move and selection slices of the controller, and the latest drag state. */
export interface InteractionSlices {
  readonly internalFocusedLeafId: string | null;
  readonly internalMaximizedLeafId: string | null;
  readonly paneSwitcherState: TilingPaneSwitcherState | null;
  readonly moveModeState: TilingMoveModeState | null;
  readonly multiSelection: ReadonlyArray<TilingMultiSelectionEntry>;
  readonly paneHitZonesAlphaSafe: number;
  readonly drawnClientRectOf: (tileId: string) => TilingClientRectLike | null;
  readonly touchLongPressMsRef: React.RefObject<number>;
  readonly leafIds: ReadonlyArray<string>;
}

export function useInteractionSlices(stage: RendererBase & {
  readonly machine: InteractionMachine;
  readonly motion: LeafMotionRefs;
}): InteractionSlices {
  const {
    props: { layout, paneHitZonesAlpha },
    gates: { interactionCapabilities },
    switches: { isMultiSelectGroupingEnabled },
    elements: { viewportRef },
    machine: { controller, controllerState, dragState, dragStateRef },
    motion: { leafMotionRef },
  } = stage;
  // Interaction slices now OWNED by the controller store (folded out of the
  // renderer's `useState`/`useRef` per the Stage-7 state-collapse). They are
  // read off the same `useSyncExternalStore` snapshot as the drag FSM; the
  // render-time values are destructured into locals below (identical names, so
  // every downstream read/effect-dep is unchanged) and mutated via the
  // `controller.set*` setters. Document-listener closures that need the LATEST
  // (not render-time) value read `controller.getState().*` directly.
  //
  // The controlled/uncontrolled prop merge stays HOST-side and byte-identical:
  // the controller owns only the UNCONTROLLED fallback (`state.focus` /
  // `state.maximize`); `activeFocusedLeafId` / `controlledMaximizedLeafId`
  // resolve the merge below exactly as before.
  const internalFocusedLeafId: string | null = controllerState.focus;
  const internalMaximizedLeafId: string | null = controllerState.maximize;
  const paneSwitcherState: TilingPaneSwitcherState | null =
    controllerState.switcher;
  // Keyboard MOVE MODE — the accessible analog of a drag pickup. Drives the
  // visual affordance; the document keydown listener reads the latest via
  // `controller.getState().moveMode`.
  const moveModeState: TilingMoveModeState | null = controllerState.moveMode;
  // The multi-selection (paneSwitching.multiSelectGrouping): loose panes and
  // whole groups, in selection order, as this render's layout has them (an
  // entry that is no longer a loose pane or a whole group is not drawn as
  // selected; the effect below drops it from the store). Empty while the
  // feature is off. Handlers read the store through `controller.getState()`,
  // and every site goes through the one rule, `liveMultiSelection`.
  const multiSelection: ReadonlyArray<TilingMultiSelectionEntry> = liveMultiSelection(
    controllerState.multiSelect,
    layout,
    isMultiSelectGroupingEnabled,
  );
  const paneHitZonesAlphaSafe: number = clampUnitInterval(paneHitZonesAlpha);

  // Where leaf motion draws a pane right now, in client coordinates (its drawn
  // rect is viewport-relative), or `null` for a pane it does not know.
  const drawnClientRectOf = React.useCallback(
    (tileId: string): TilingClientRectLike | null => {
      const drawn = leafMotionRef.current?.drawn(tileId) ?? null;
      const viewport: HTMLDivElement | null = viewportRef.current;
      if (drawn == null || viewport == null) {
        return null;
      }
      // Drawn rects are viewport layout px; the footprint is client px.
      const frame: ViewportClientFrame = measureViewportClientFrame(viewport);
      return {
        left: frame.x + drawn.x * frame.scale,
        top: frame.y + drawn.y * frame.scale,
        width: drawn.width * frame.scale,
        height: drawn.height * frame.scale,
      };
    },
    [leafMotionRef, viewportRef],
  );

  React.useEffect((): void => {
    dragStateRef.current = dragState;
  }, [dragState, dragStateRef]);

  // Latest touch long-press delay mirrored to a ref so the input-layer effect
  // (subscribed once per drag, keyed on the owning pointer id) arms the
  // long-press timer with the current value without re-subscribing on a runtime
  // capability change (e.g. a host slider).
  const touchLongPressMsRef = React.useRef<number>(
    interactionCapabilities.touchDrag.longPressMs,
  );
  React.useEffect((): void => {
    touchLongPressMsRef.current = interactionCapabilities.touchDrag.longPressMs;
  }, [interactionCapabilities.touchDrag.longPressMs]);

  const leafIds: ReadonlyArray<string> = React.useMemo(
    (): ReadonlyArray<string> => readLeafNodeIds(layout),
    [layout],
  );
  // Prune the MRU focus history whenever the live leaf-id set changes so a pane
  // removed from the tree is never returned by the focus-current-or-last toggle.
  React.useEffect((): void => {
    controller.updateFocusHistory(
      (history: FocusHistory): FocusHistory =>
        pruneFocusHistory(history, leafIds),
    );
  }, [controller, leafIds]);
  return {
    internalFocusedLeafId, internalMaximizedLeafId, paneSwitcherState, moveModeState, multiSelection,
    paneHitZonesAlphaSafe, drawnClientRectOf, touchLongPressMsRef, leafIds,
  };
}
