import * as React from "react";
import type { TilingWorkspaceArrival } from "../../../../engine/workspace-memory";
import { findLeafById } from "../../../../engine/state";
import type { DrawnLayout } from "../drawn/use-drawn-layout";

/** Reports a stale focus or maximize and what a workspace arrival replaces, then what the workspace draws. */
export function useArrivalReports(stage: DrawnLayout): void {
  const {
    props: {
      layout, focusedLeafId, onFocusedLeafChange, maximizedLeafId, onMaximizedLeafChange,
      workspaceId: paneWorkspaceId, workspaceArrival, staleReported, onWorkspaceDrawn,
    },
    switches: { isMaximizeEnabled },
    machine: { controller },
    slices: { internalFocusedLeafId, internalMaximizedLeafId },
    maximize: {
      activeFocusedLeafId, controlledMaximizedLeafId, liftRestoredLeafId, isFrameOwnedByDrag,
      activeMaximizedLeafId, paneTabLeafIds, arrivalMaximizedLeafId, arrivalFocusedLeafId,
    },
    folds: {
      reportedStaleFocusRef, setReportedStaleFocus, reportedStaleMaximizeRef, focusReplacementLeafId,
      isFocusLive,
    },
  } = stage;
  // A stale focus or maximize (an id the renderer cannot draw), and a value a
  // workspace switch replaces, are reported from a layout effect, so an echo
  // host's update re-renders before paint: an echo host never paints a frame
  // it will change, and sees what an uncontrolled host sees.
  //   • Controlled (the prop is not `undefined`): `null` is a value and is
  //     never stale. A stale id is reported once per (kind, id, workspace):
  //     a re-render with the same stale id (a host that ignored the report, a
  //     new inline callback) reports nothing more; a remount reports again.
  //   • Set mode, on arrival: an inherited value the arrival rule replaces is
  //     reported once, with reason "switch" (stale or not).
  //   • Uncontrolled: the renderer repairs its own state and reports it, as it
  //     always has for focus; that converges, since the state changes.
  const handledArrivalRef = React.useRef<TilingWorkspaceArrival | undefined>(undefined);
  React.useLayoutEffect((): void => {
    // The focus record changes only when its content does: each change is
    // one more render, before paint.
    const recordStaleFocus = (next: { readonly key: string; readonly replacement: string | null } | null): void => {
      const current = reportedStaleFocusRef.current;
      if (next === null ? current !== null : current?.key !== next.key || current.replacement !== next.replacement) {
        setReportedStaleFocus(next);
      }
    };
    // Once per arrival (a StrictMode re-run of the mount effect sees it handled).
    const arriving: boolean = workspaceArrival != null && workspaceArrival !== handledArrivalRef.current;
    if (arriving) {
      handledArrivalRef.current = workspaceArrival;
    }
    const focusLive = (leafId: string | null): boolean =>
      leafId != null && paneTabLeafIds.includes(leafId);
    // A command's switch reported its arrival when it ran: here the rule is
    // applied, and reported only for a switch the host made.
    const reportArrival: boolean = workspaceArrival?.reported !== true;
    if (focusedLeafId !== undefined && arriving && arrivalFocusedLeafId !== undefined) {
      if (arrivalFocusedLeafId !== null && arrivalFocusedLeafId !== focusedLeafId) {
        controller.setFocus(arrivalFocusedLeafId);
        if (reportArrival) {
          onFocusedLeafChange?.(arrivalFocusedLeafId, "switch");
        }
      }
      // A stale held id counts as reported: a host that ignores the report
      // keeps this replacement, and gets no second report for it.
      recordStaleFocus(
        focusedLeafId !== null && !focusLive(focusedLeafId) && arrivalFocusedLeafId !== null
          ? { key: `${paneWorkspaceId}\u0000${focusedLeafId}`, replacement: arrivalFocusedLeafId }
          : null,
      );
    } else if (focusedLeafId === undefined) {
      if (!focusLive(internalFocusedLeafId)) {
        // Set mode never mounts the renderer on an empty workspace, so this
        // branch only guards a single layout with no pane.
        if (focusReplacementLeafId == null) {
          controller.setFocus(null);
        } else {
          controller.setFocus(focusReplacementLeafId);
          onFocusedLeafChange?.(focusReplacementLeafId, "stale");
        }
      }
    } else if (focusedLeafId !== null && !focusLive(focusedLeafId)) {
      const key: string = `${paneWorkspaceId}\u0000${focusedLeafId}`;
      if (reportedStaleFocusRef.current?.key !== key && focusReplacementLeafId != null) {
        // A command reported this stale focus already: recorded, not reported again.
        const reportedReplacement: string | undefined =
          staleReported?.workspaceId === paneWorkspaceId && staleReported.focus?.held === focusedLeafId
            ? staleReported.focus.replacement
            : undefined;
        const replacement: string = reportedReplacement ?? focusReplacementLeafId;
        recordStaleFocus({ key, replacement });
        // The internal state keyboard commands read points at a live pane.
        controller.setFocus(replacement);
        if (reportedReplacement === undefined) {
          onFocusedLeafChange?.(replacement, "stale");
        }
      }
    } else {
      recordStaleFocus(null);
    }
    if (maximizedLeafId !== undefined && arriving && arrivalMaximizedLeafId !== undefined) {
      // A carried arrival lifts the maximize it restores (the wrapper's step,
      // net of both): nothing to report here.
      if (arrivalMaximizedLeafId !== maximizedLeafId && reportArrival && liftRestoredLeafId == null) {
        onMaximizedLeafChange?.(arrivalMaximizedLeafId, "switch");
      }
      reportedStaleMaximizeRef.current =
        maximizedLeafId !== null && findLeafById(layout, maximizedLeafId) == null
          ? `${paneWorkspaceId}\u0000${maximizedLeafId}`
          : null;
    } else if (maximizedLeafId === undefined) {
      if (
        internalMaximizedLeafId != null &&
        findLeafById(layout, internalMaximizedLeafId) == null
      ) {
        controller.setMaximize(null);
        onMaximizedLeafChange?.(null, "stale");
      }
    } else if (
      maximizedLeafId !== null &&
      findLeafById(layout, maximizedLeafId) == null
    ) {
      const key: string = `${paneWorkspaceId}\u0000${maximizedLeafId}`;
      if (reportedStaleMaximizeRef.current !== key) {
        reportedStaleMaximizeRef.current = key;
        if (staleReported?.workspaceId !== paneWorkspaceId || staleReported.maximize !== maximizedLeafId) {
          onMaximizedLeafChange?.(null, "stale");
        }
      }
    } else {
      reportedStaleMaximizeRef.current = null;
    }
  }, [
    arrivalFocusedLeafId,
    arrivalMaximizedLeafId,
    controller,
    focusReplacementLeafId,
    focusedLeafId,
    internalFocusedLeafId,
    internalMaximizedLeafId,
    layout,
    liftRestoredLeafId,
    maximizedLeafId,
    onFocusedLeafChange,
    onMaximizedLeafChange,
    paneTabLeafIds,
    paneWorkspaceId,
    reportedStaleFocusRef,
    setReportedStaleFocus,
    staleReported,
    workspaceArrival,
    reportedStaleMaximizeRef,
  ]);
  // Set mode: what this workspace draws now, for the wrapper's memory; a lift
  // is seen through (never remembered).
  const drawnFocusedLeafId: string | null = isFocusLive ? activeFocusedLeafId : null;
  const heldMaximizeInTree: string | null =
    isMaximizeEnabled && controlledMaximizedLeafId != null && findLeafById(layout, controlledMaximizedLeafId) != null
      ? controlledMaximizedLeafId
      : null;
  const rememberedMaximizedLeafId: string | null = isFrameOwnedByDrag
    ? (heldMaximizeInTree ?? liftRestoredLeafId)
    : activeMaximizedLeafId;
  React.useLayoutEffect((): void => {
    onWorkspaceDrawn?.(paneWorkspaceId, drawnFocusedLeafId, rememberedMaximizedLeafId);
  }, [rememberedMaximizedLeafId, drawnFocusedLeafId, onWorkspaceDrawn, paneWorkspaceId]);
}
