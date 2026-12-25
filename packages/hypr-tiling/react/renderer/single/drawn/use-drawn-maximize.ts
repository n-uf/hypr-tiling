import * as React from "react";
import { dragLiftsMaximized, dragOwnsFrame } from "../../../../engine/drag-machine";
import { arrivalFocus, arrivalMaximize } from "../../../../engine/workspace-memory";
import { heldLeafIdsOf, liftEndOf, liftGiveBack, type TilingLiftEnd } from "../../../../engine/maximize-lift";
import { readNumberedPaneIds } from "../../../../engine/pane-switching";
import { findLeafById, layoutWithMaximizedGroupMember } from "../../../../engine/state";
import type { TilingLayoutNode, TilingLeafNode } from "../../../types";
import { createPaneRootCheckState, disposePaneRootCheck, type PaneRootCheckState } from "../../../pane-root";
import { EMPTY_LEAF_IDS } from "../../pane-visibility";
import type { InteractionState } from "../interaction/use-interaction-state";

/** The focused and the maximized pane as drawn, through a lift and a workspace arrival. */
export interface DrawnMaximize {
  readonly activeFocusedLeafId: string | null;
  readonly controlledMaximizedLeafId: string | null;
  readonly liftRestoredLeafId: string | null;
  readonly liftCarriedLeafIds: ReadonlyArray<string>;
  readonly isLiftOfMaximized: boolean;
  readonly isCarryOverHeldMaximize: boolean;
  readonly isFrameOwnedByDrag: boolean;
  readonly liftEndGiveBack: string | null;
  readonly activeMaximizedLeafId: string | null;
  readonly dragShownTabLeafId: string | null;
  readonly layoutForPaneTabs: TilingLayoutNode;
  readonly paneTabLeafIds: ReadonlyArray<string>;
  readonly drawnLeafOfTile: ReadonlyMap<string, string>;
  readonly paneRootCheckRef: React.RefObject<PaneRootCheckState>;
  readonly arrivalMaximizedLeafId: string | null | undefined;
  readonly arrivalFocusedLeafId: string | null | undefined;
}

export function useDrawnMaximize(stage: InteractionState): DrawnMaximize {
  const {
    props: { layout, focusedLeafId, maximizedLeafId, workspaceId: paneWorkspaceId, workspaceArrival },
    switches: { isMaximizeEnabled },
    machine: { dragState },
    gesture: { pendingSpringLoadRearm, liftRecord, carryClaimWorkspaceId },
    slices: { internalFocusedLeafId, internalMaximizedLeafId },
  } = stage;
  // A controlled value is any prop that is not `undefined`; a controlled
  // `null` means "nothing focused" / "nothing maximized" and is honoured.
  const activeFocusedLeafId: string | null =
    focusedLeafId !== undefined ? focusedLeafId : internalFocusedLeafId;
  const controlledMaximizedLeafId: string | null =
    maximizedLeafId !== undefined ? maximizedLeafId : internalMaximizedLeafId;
  // A lift belongs to the drag, a maximize to its workspace: while a pane is
  // held over a workspace, its whole tree is drawn. Lifting the maximized pane
  // (or a tab of its group) lifts the maximize (reported once, by the lift
  // effect below); a pane carried in on a spring-loaded tab lifts the
  // destination's maximize with the arrival (the wrapper's step, seeded in the
  // claim that starts the rearm). While the drag owns the frame no pane is
  // drawn maximized, and the pane the lift took the maximize from stays its
  // group's shown tab. A drag changes a maximize only where it leaves a pane:
  // a drop, or a carry that landed, keeps the tree open; any other end draws
  // the maximize again from its first settling frame (`liftGiveBack`).
  const liftRestoredLeafId: string | null =
    liftRecord?.workspaceId === paneWorkspaceId ? liftRecord.leafId : null;
  const liftCarriedLeafIds: ReadonlyArray<string> =
    liftRestoredLeafId != null && liftRecord != null ? liftRecord.carriedLeafIds : EMPTY_LEAF_IDS;
  const isLiftOfMaximized: boolean = dragLiftsMaximized(layout, dragState, controlledMaximizedLeafId);
  const isRearmPendingHere: boolean = pendingSpringLoadRearm?.workspaceId === paneWorkspaceId;
  // A host that keeps a maximize the carry's step lifted (it ignores the
  // reports) still sees the whole tree while the pane is held: the carry lifts
  // what is drawn here.
  const isCarryOverHeldMaximize: boolean =
    isRearmPendingHere &&
    liftRestoredLeafId == null &&
    isMaximizeEnabled &&
    controlledMaximizedLeafId != null &&
    findLeafById(layout, controlledMaximizedLeafId) != null;
  const liftMaximizedLeafId: string | null =
    liftRestoredLeafId ?? (isLiftOfMaximized || isCarryOverHeldMaximize ? controlledMaximizedLeafId : null);
  // While the drag owns the frame nothing is drawn maximized: the lift, and,
  // while a pane is held (or carried on), a maximize a command or the host
  // makes meanwhile (it is drawn once the drag ends). A settle with no lift
  // here draws the maximize it arrives with: a tab drop that follows its pane
  // into a maximized workspace shows that maximize from its first frame.
  const isPaneHeldHere: boolean = dragState.phase === "dragging" || isRearmPendingHere;
  const isFrameOwnedByDrag: boolean =
    (dragOwnsFrame(dragState) || isRearmPendingHere) &&
    (liftMaximizedLeafId != null || (isPaneHeldHere && controlledMaximizedLeafId != null));
  // How the drag ends here (none while a rearm is pending: the claim that
  // starts it carries the pane on), and what that end gives back. The carry's
  // own claim, settling here when its rearm was dropped (a release in that
  // window), is no host claim: the carried pane stays where it landed.
  const liftEnd: TilingLiftEnd | null = liftEndOf({
    settling: dragState.phase === "settling",
    outcome: dragState.phase === "settling" ? dragState.outcome : undefined,
    rearmPending: pendingSpringLoadRearm != null,
    carryClaimHere: carryClaimWorkspaceId === paneWorkspaceId,
  });
  const liftEndGiveBack: string | null =
    liftEnd != null && dragState.phase === "settling"
      ? liftGiveBack({
          end: liftEnd,
          lifted: liftRestoredLeafId,
          held: controlledMaximizedLeafId,
          layout,
          carriedLeafIds: liftCarriedLeafIds,
          heldLeafIds: heldLeafIdsOf(layout, dragState.sourceLeafId, dragState.subject),
          maximizeEnabled: isMaximizeEnabled,
        })
      : null;
  const drawnMaximizeValue: string | null =
    liftEndGiveBack ?? (isFrameOwnedByDrag ? null : controlledMaximizedLeafId);
  // A maximized id that no longer maps to a leaf of the tree (any group
  // member: maximizing a hidden member shows it) is stale: drawn as restored,
  // and reported once (see the stale-value effect below).
  const activeMaximizedLeafId: string | null =
    isMaximizeEnabled &&
    drawnMaximizeValue != null &&
    findLeafById(layout, drawnMaximizeValue) != null
      ? drawnMaximizeValue
      : null;
  // The tab a group shows for the lift's maximize while the drag owns the frame.
  const dragShownTabLeafId: string | null =
    isMaximizeEnabled && isFrameOwnedByDrag && liftMaximizedLeafId != null && findLeafById(layout, liftMaximizedLeafId) != null
      ? liftMaximizedLeafId
      : null;
  // The layout as drawn: a maximized group member is the group's shown member.
  const layoutForPaneTabs: TilingLayoutNode = React.useMemo(
    (): TilingLayoutNode =>
      layoutWithMaximizedGroupMember(layout, activeMaximizedLeafId ?? dragShownTabLeafId),
    [activeMaximizedLeafId, dragShownTabLeafId, layout],
  );
  // The numbered panes, in slot order (a group gives its shown member): the
  // list the router counts, so a tab, a switcher card and `paneOrdinal` show
  // the number `focus-jump` acts on.
  const paneTabLeafIds: ReadonlyArray<string> = React.useMemo(
    (): ReadonlyArray<string> => readNumberedPaneIds(layout, activeMaximizedLeafId ?? dragShownTabLeafId),
    [activeMaximizedLeafId, dragShownTabLeafId, layout],
  );
  // The drawn leaf of each tile (a wrapper carries its TILE id).
  const drawnLeafOfTile: ReadonlyMap<string, string> = React.useMemo(
    (): ReadonlyMap<string, string> => {
      const byTile: Map<string, string> = new Map<string, string>();
      for (const leafId of paneTabLeafIds) {
        const drawnLeaf: TilingLeafNode | null = findLeafById(layoutForPaneTabs, leafId);
        if (drawnLeaf != null) {
          byTile.set(drawnLeaf.tileId, leafId);
        }
      }
      return byTile;
    },
    [layoutForPaneTabs, paneTabLeafIds],
  );
  // Development check of custom pane roots: one state per mount.
  const paneRootCheckRef = React.useRef<PaneRootCheckState>(createPaneRootCheckState());
  React.useEffect((): (() => void) => {
    const state: PaneRootCheckState = paneRootCheckRef.current;
    return (): void => {
      disposePaneRootCheck(state);
    };
  }, []);
  // Set mode, arriving at a workspace: a controlled value the host did not
  // change in this render (inherited) is replaced by what the workspace last
  // drew, where that can still be drawn. Where it remembers no focus, a focus
  // on screen there is kept (`null` included) and a stale one gets the first
  // pane. A maximize is never carried into a workspace: where it remembers
  // none (or the pane left its tree), nothing is maximized. `undefined`: no
  // arrival rule.
  const arrivalMaximizedLeafId: string | null | undefined = React.useMemo(
    (): string | null | undefined => arrivalMaximize(workspaceArrival, maximizedLeafId, layout),
    [layout, maximizedLeafId, workspaceArrival],
  );
  const arrivalFocusedLeafId: string | null | undefined = React.useMemo(
    (): string | null | undefined =>
      arrivalFocus({
        arrival: workspaceArrival,
        focus: focusedLeafId,
        layout,
        arrivalMaximize: arrivalMaximizedLeafId,
        drawnMaximize: activeMaximizedLeafId,
        maximizeEnabled: isMaximizeEnabled,
      }),
    [activeMaximizedLeafId, arrivalMaximizedLeafId, focusedLeafId, isMaximizeEnabled, layout, workspaceArrival],
  );
  return {
    activeFocusedLeafId, controlledMaximizedLeafId, liftRestoredLeafId, liftCarriedLeafIds, isLiftOfMaximized,
    isCarryOverHeldMaximize, isFrameOwnedByDrag, liftEndGiveBack, activeMaximizedLeafId, dragShownTabLeafId,
    layoutForPaneTabs, paneTabLeafIds, drawnLeafOfTile, paneRootCheckRef, arrivalMaximizedLeafId,
    arrivalFocusedLeafId,
  };
}
