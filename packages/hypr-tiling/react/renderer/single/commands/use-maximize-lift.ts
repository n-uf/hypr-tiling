import * as React from "react";
import { liftGiveBack } from "../../../../engine/maximize-lift";
import { findLeafById } from "../../../../engine/state";
import { EMPTY_LEAF_IDS } from "../../pane-visibility";
import type { HeldAndMoving } from "../held/use-held-and-moving";
import type { FocusCommands } from "./use-focus-commands";

/** Lifts a maximize for a drag and gives it back when the drag ends. */
export function useMaximizeLift(stage: HeldAndMoving & {
  readonly focus: FocusCommands;
}): void {
  const {
    props: { layout, workspaceId: paneWorkspaceId, liftRecordRef },
    switches: { isMaximizeEnabled },
    machine: { dragState },
    gesture: {
      pendingSpringLoadRearm, setLiftRecord, liftRecord, liftEndedRef, carryClaimWorkspaceId,
      setCarryClaimWorkspaceId,
    },
    maximize: {
      controlledMaximizedLeafId, liftRestoredLeafId, liftCarriedLeafIds, isLiftOfMaximized,
      isCarryOverHeldMaximize, liftEndGiveBack,
    },
    focus: { setMaximizedLeaf },
  } = stage;
  // The carry's claim is over once the drag is held again or has ended.
  React.useLayoutEffect((): void => {
    if (
      carryClaimWorkspaceId != null &&
      (dragState.phase === "dragging" || (dragState.phase === "idle" && pendingSpringLoadRearm == null))
    ) {
      setCarryClaimWorkspaceId(null);
    }
  }, [carryClaimWorkspaceId, dragState.phase, pendingSpringLoadRearm, setCarryClaimWorkspaceId]);

  // The lift of a pickup: reported once per drag before paint, the id it took
  // kept for the end. The end gives it back where the drag leaves no pane it
  // placed (reported where the value differs, `liftGiveBack`), decided once;
  // a carry's claim decides nothing (the drag goes on in the destination).
  // Idle forgets the record; a drag that went idle without settling here (a
  // rearm dropped, a release before the rearm) ends as a cancel.
  React.useLayoutEffect((): void => {
    if (isCarryOverHeldMaximize && controlledMaximizedLeafId != null && pendingSpringLoadRearm != null) {
      liftEndedRef.current = false;
      setLiftRecord({
        workspaceId: paneWorkspaceId,
        leafId: controlledMaximizedLeafId,
        carriedLeafIds: pendingSpringLoadRearm.carriedLeafIds,
      });
      setMaximizedLeaf(null);
      return;
    }
    if (isLiftOfMaximized || dragState.phase === "dragging") {
      if (
        isLiftOfMaximized &&
        liftRestoredLeafId == null &&
        isMaximizeEnabled &&
        controlledMaximizedLeafId != null &&
        findLeafById(layout, controlledMaximizedLeafId) != null
      ) {
        liftEndedRef.current = false;
        setLiftRecord({ workspaceId: paneWorkspaceId, leafId: controlledMaximizedLeafId, carriedLeafIds: EMPTY_LEAF_IDS });
        setMaximizedLeaf(null);
      }
      return;
    }
    if (pendingSpringLoadRearm != null) {
      return;
    }
    if (dragState.phase === "settling") {
      if (liftRestoredLeafId != null && !liftEndedRef.current) {
        liftEndedRef.current = true;
        if (liftEndGiveBack != null) {
          setMaximizedLeaf(liftEndGiveBack);
        }
      }
      return;
    }
    if (liftRestoredLeafId != null && !liftEndedRef.current) {
      liftEndedRef.current = true;
      const unsettledGiveBack: string | null = liftGiveBack({
        end: "cancel",
        lifted: liftRestoredLeafId,
        held: controlledMaximizedLeafId,
        layout,
        carriedLeafIds: liftCarriedLeafIds,
        heldLeafIds: EMPTY_LEAF_IDS,
        maximizeEnabled: isMaximizeEnabled,
      });
      if (unsettledGiveBack != null) {
        setMaximizedLeaf(unsettledGiveBack);
      }
    }
    if (liftRecord != null) {
      setLiftRecord(null);
    }
  }, [
    dragState.phase,
    isCarryOverHeldMaximize,
    isLiftOfMaximized,
    liftRestoredLeafId,
    liftCarriedLeafIds,
    liftEndGiveBack,
    liftRecord,
    pendingSpringLoadRearm,
    paneWorkspaceId,
    controlledMaximizedLeafId,
    isMaximizeEnabled,
    layout,
    setMaximizedLeaf,
    liftEndedRef,
    setLiftRecord,
  ]);
  // The wrapper's step reads the lift of the workspace on screen.
  React.useLayoutEffect((): void => {
    if (liftRecordRef != null) {
      liftRecordRef.current = liftRestoredLeafId != null ? liftRecord : null;
    }
  }, [liftRecord, liftRecordRef, liftRestoredLeafId]);
}
