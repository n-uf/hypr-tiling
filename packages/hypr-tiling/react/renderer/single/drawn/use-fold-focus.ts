import * as React from "react";
import { staleFocusReplacement } from "../../../../engine/workspace-memory";
import type { FrozenTileSizingMap } from "../../../../engine/least-size";
import type { TilingFoldPlan } from "../../../../engine/fold-plan";
import { resolveFoldLayoutInOrder } from "../../../../engine/fold-layout";
import { foldOrderToFront } from "../../../../engine/fold-order";
import { findLeafById } from "../../../../engine/state";
import type { TilingLayoutNode } from "../../../types";
import { type MirroredRef, useMirroredState } from "../../../use-mirrored-state";
import type { InteractionState } from "../interaction/use-interaction-state";
import type { DrawnMaximize } from "./use-drawn-maximize";

/** The focus the fold plan reads, the fold order and the plan of the layout at rest. */
export interface FoldFocus {
  readonly setReportedStaleFocus: (next: { readonly key: string; readonly replacement: string | null } | null) => void;
  readonly reportedStaleFocusRef: MirroredRef<{ readonly key: string; readonly replacement: string | null } | null>;
  readonly reportedStaleMaximizeRef: React.RefObject<string | null>;
  readonly focusReplacementLeafId: string | null;
  readonly isFocusLive: boolean;
  readonly drawnFoldOrder: ReadonlyArray<string>;
  readonly resolveFoldPlanFor: (tree: TilingLayoutNode, order?: ReadonlyArray<string>, tileSizingOverride?: FrozenTileSizingMap) => TilingFoldPlan | null;
  readonly layoutFoldPlan: TilingFoldPlan | null;
}

export function useFoldFocus(stage: InteractionState & {
  readonly maximize: DrawnMaximize;
}): FoldFocus {
  const {
    props: { layout, config, focusedLeafId, workspaceId: paneWorkspaceId },
    size: { viewportSize, activeTileSizing },
    machine: { controller, controllerState },
    maximize: { activeFocusedLeafId, activeMaximizedLeafId, paneTabLeafIds, arrivalFocusedLeafId },
  } = stage;
  // A stale value (an id the renderer cannot draw) is reported once per (kind,
  // id, workspace) by the effect below; the focus report keeps the pane it
  // named, so a host that does not apply it sees the same layout afterwards.
  // The focus record is written only by that effect, when it changes: the
  // render reads what the last commit recorded, the effect the newest.
  const [reportedStaleFocus, setReportedStaleFocus, reportedStaleFocusRef] = useMirroredState<{
    readonly key: string;
    readonly replacement: string | null;
  } | null>(null);
  const reportedStaleMaximizeRef = React.useRef<string | null>(null);
  const staleFocusKey: string | null =
    focusedLeafId != null ? `${paneWorkspaceId}\u0000${focusedLeafId}` : null;
  const keptFocusReplacement: string | null =
    reportedStaleFocus != null && reportedStaleFocus.key === staleFocusKey
      ? reportedStaleFocus.replacement
      : null;
  // A focus is stale when it names no pane on screen. The replacement is what
  // the renderer focuses for itself: on arriving at a workspace, the pane the
  // arrival rule names; while the same stale id is held, the pane already
  // reported; else the first pane in reading order. While a focus is stale
  // (or, uncontrolled, not chosen yet) the fold plan reads the replacement, so
  // an echo host never paints a frame it will change.
  const focusReplacementLeafId: string | null = staleFocusReplacement(
    paneTabLeafIds,
    arrivalFocusedLeafId,
    keptFocusReplacement,
  );
  const isFocusLive: boolean =
    activeFocusedLeafId != null && paneTabLeafIds.includes(activeFocusedLeafId);
  const foldFocusLeafId: string | null = isFocusLive
    ? activeFocusedLeafId
    : focusedLeafId === null
      ? null
      : focusReplacementLeafId;
  // The fold order (`engine/fold-order.ts`): the panes a folding layout keeps
  // open first, by tile, apart from the focus history. The layout is drawn
  // with the focus first, then the controller's list; every focus moves its
  // pane to the list's front (never resetting it, so the panes open behind it
  // stay open), and a drop sets the list to the order its preview was laid
  // out with, in the step that commits the tree.
  const foldFocusTileId: string | null =
    foldFocusLeafId == null ? null : (findLeafById(layout, foldFocusLeafId)?.tileId ?? null);
  const foldOrder: ReadonlyArray<string> = controllerState.foldOrder;
  const drawnFoldOrder: ReadonlyArray<string> = React.useMemo(
    (): ReadonlyArray<string> =>
      foldFocusTileId == null ? foldOrder : foldOrderToFront(foldOrder, foldFocusTileId),
    [foldFocusTileId, foldOrder],
  );
  // The focus moved to the list's front is stored as the very array this render
  // drew with, so the next render draws the same order object and lays nothing
  // out again. (Where the list moved meanwhile, the focus goes to its front.)
  // Without `config.fold` nothing is stored: a renderer that never folds makes
  // no extra commit after a focus change (a pane's own layout effects in a
  // moving commit see the same commits as before folds reached the drag).
  const isFoldConfigured: boolean = Boolean(config.fold);
  React.useEffect((): void => {
    if (isFoldConfigured && foldFocusTileId != null) {
      controller.setFoldOrder((order: ReadonlyArray<string>): ReadonlyArray<string> =>
        order === foldOrder ? drawnFoldOrder : foldOrderToFront(order, foldFocusTileId),
      );
    }
  }, [controller, drawnFoldOrder, foldFocusTileId, foldOrder, isFoldConfigured]);
  // Folding (`config.fold`): where a split can't fit both floors it folds into
  // a spine. Derived from the measured viewport and the fold order every
  // render, never written into the layout. Off while a pane is maximized and
  // before the viewport is measured (a server render lays out unfolded, as
  // before). A live drag draws each of its layouts with the order placement
  // laid it out with (`order`).
  const resolveFoldPlanFor = React.useCallback(
    (
      tree: TilingLayoutNode,
      order: ReadonlyArray<string> = drawnFoldOrder,
      tileSizingOverride: FrozenTileSizingMap | undefined = activeTileSizing,
    ): TilingFoldPlan | null => {
      if (
        !config.fold ||
        activeMaximizedLeafId != null ||
        viewportSize.width <= 1 ||
        viewportSize.height <= 1
      ) {
        return null;
      }
      return resolveFoldLayoutInOrder(
        tree,
        { x: 0, y: 0, width: viewportSize.width, height: viewportSize.height },
        config,
        order,
        tileSizingOverride,
      );
    },
    [
      activeTileSizing,
      drawnFoldOrder,
      activeMaximizedLeafId,
      config,
      viewportSize.height,
      viewportSize.width,
    ],
  );
  const layoutFoldPlan: TilingFoldPlan | null = React.useMemo(
    (): TilingFoldPlan | null => resolveFoldPlanFor(layout),
    [layout, resolveFoldPlanFor],
  );
  return {
    setReportedStaleFocus, reportedStaleFocusRef, reportedStaleMaximizeRef, focusReplacementLeafId, isFocusLive,
    drawnFoldOrder, resolveFoldPlanFor, layoutFoldPlan,
  };
}
