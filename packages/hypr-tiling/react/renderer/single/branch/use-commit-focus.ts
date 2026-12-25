import * as React from "react";
import type { TilingFoldSide } from "../../../../engine/fold-plan";
import { useFoldSwipe } from "../../../use-fold-swipe";
import { HIDDEN_PANE_PLACE_SELECTOR } from "../../../hidden-focus-keeper";
import { findPaneRoot } from "../../../pane-root";
import { useLatestRef } from "../../../use-latest-ref";
import { outermostPaneWithin } from "../../layout-places";
import type { RendererInput } from "../input/use-renderer-input";

/** Turns a fold by swipe, and keeps keyboard focus out of the panes a commit hides. */
export interface CommitFocus {
  readonly foldWheelSwipe: boolean;
  readonly commitFocus: (focusedBefore: Element | null, moved: boolean) => void;
}

export function useCommitFocus(stage: RendererInput): CommitFocus {
  const {
    props: { focusedLeafId, workspaceWheeledAt },
    identity: { pendingFocusLeafIdRef },
    gates: { interactionCapabilities },
    switches: { isFocusSelectionEnabled },
    root: { rootRef },
    elements: { viewportRef },
    machine: { controller, dragState },
    spring: { dragIdentity, lastDragPointerTypeRef, restoringFocusRef },
    maximize: { activeFocusedLeafId, activeMaximizedLeafId },
    display: { displayFoldPlan, foldBySplitId },
    focus: { setFocusedLeaf },
  } = stage;
  // Swipe to flip (touch, and a trackpad under `folds.wheelSwipe`): a
  // sideways swipe toward a fold's spine opens it, as a tap on the spine
  // does. Each open side is its own swipe, inside the workspace swipe's
  // element, so it is the nearer one that way; any other way goes on to the
  // workspace. Only a pane actually lifted blocks it (a
  // press on a title bar arms a drag first).
  const foldBySplitIdRef = useLatestRef(foldBySplitId);
  const foldWheelSwipe: boolean =
    foldBySplitId != null && interactionCapabilities.folds?.wheelSwipe === true;
  useFoldSwipe({
    rootRef: viewportRef,
    enabled: foldBySplitId != null,
    wheel: foldWheelSwipe,
    workspaceWheeledAt,
    blocked: dragState.phase === "dragging" || dragState.phase === "settling",
    config: interactionCapabilities.swipe,
    // Says at once whether the fold turns: the focus it asks for is the
    // controller's synchronously. A host that controls focus decides itself
    // (the swipe's hand-over timeout is the last resort there).
    onFlip: (splitId: string): boolean => {
      const targetLeafId: string | null =
        foldBySplitIdRef.current?.get(splitId)?.targetLeafId ?? null;
      if (targetLeafId == null || !isFocusSelectionEnabled) {
        return false;
      }
      setFocusedLeaf(targetLeafId);
      return focusedLeafId != null || controller.getState().focus === targetLeafId;
    },
  });

  // Keyboard focus is never left inside a pane a commit hid, and after a fold
  // turns (focus moved across it) DOM focus follows to the focused pane; the
  // slide itself is `FoldFlipCapture`'s. Run by `HiddenFocusKeeper` after each
  // commit, with where focus was before the commit's DOM work.
  const previousFoldOpenSidesRef = React.useRef<Map<string, TilingFoldSide>>(
    new Map<string, TilingFoldSide>(),
  );
  const commitFocus = (focusedBefore: Element | null, moved: boolean): void => {
    if (dragIdentity.pointerType != null) {
      lastDragPointerTypeRef.current = dragIdentity.pointerType;
    }
    // A focus owed to a tab that was never placed is not owed any longer.
    pendingFocusLeafIdRef.current = null;
    const previous: Map<string, TilingFoldSide> =
      previousFoldOpenSidesRef.current;
    const next: Map<string, TilingFoldSide> = new Map<string, TilingFoldSide>();
    let flipped: boolean = false;
    for (const fold of displayFoldPlan?.folds ?? []) {
      next.set(fold.splitId, fold.openSide);
      const before: TilingFoldSide | undefined = previous.get(fold.splitId);
      if (before != null && before !== fold.openSide) {
        flipped = true;
      }
    }
    previousFoldOpenSidesRef.current = next;
    const rootElement: HTMLDivElement | null = rootRef.current;
    if (rootElement == null) {
      return;
    }
    const active: Element | null = document.activeElement;
    const isInHiddenPlace = (element: Element): boolean =>
      element.closest(HIDDEN_PANE_PLACE_SELECTOR) != null;
    // A move took focus: this commit moved the element that had it (the
    // renderer moved its pane, or React moved an ancestor), it is still here
    // and shown, and focus fell to the body because the node was removed and
    // inserted (a browser without the keeping move, or a node React had
    // detached). It gets focus back, without scrolling. A commit that moved
    // nothing never takes focus back (a pane that blurs itself stays blurred).
    // After a touch drag an editable element would open the on-screen
    // keyboard: this renderer's pane root takes focus instead, else the root.
    const afterTouchDrag: boolean = lastDragPointerTypeRef.current === "touch";
    if (dragState.phase === "idle") {
      lastDragPointerTypeRef.current = null;
    }
    if (
      moved &&
      focusedBefore != null &&
      focusedBefore instanceof HTMLElement &&
      focusedBefore.isConnected &&
      rootElement.contains(focusedBefore) &&
      !isInHiddenPlace(focusedBefore) &&
      (active == null || active === document.body)
    ) {
      const editable: boolean =
        focusedBefore.isContentEditable || focusedBefore.matches("input, textarea, select");
      const target: HTMLElement =
        editable && afterTouchDrag
          ? (outermostPaneWithin(rootElement, focusedBefore)?.querySelector<HTMLElement>("[data-leaf-id]") ?? rootElement)
          : focusedBefore;
      restoringFocusRef.current = true;
      try {
        target.focus({ preventScroll: true });
        if (document.activeElement !== target) {
          rootElement.focus({ preventScroll: true });
        }
      } finally {
        restoringFocusRef.current = false;
      }
      return;
    }
    // The element that had focus is still here, and this commit hid it; focus
    // stayed on it, or the browser already dropped it to the body.
    const hidden: boolean =
      focusedBefore != null &&
      focusedBefore.isConnected &&
      rootElement.contains(focusedBefore) &&
      isInHiddenPlace(focusedBefore) &&
      (active == null || active === focusedBefore || active === document.body);
    // A focus command moves DOM focus at once, before the fold has opened, so
    // it can land on a hidden pane (the browser ignores it) and the old pane
    // then hides: focus falls to the body. A tapped spine keeps DOM focus too.
    const lostAcrossFold: boolean =
      flipped &&
      activeFocusedLeafId != null &&
      (active == null ||
        active === document.body ||
        (rootElement.contains(active) &&
          (active.closest('[data-hpt-fold-side="folded"]') != null ||
            active.hasAttribute("data-hpt-fold-spine"))));
    if (!hidden && !lostAcrossFold) {
      return;
    }
    // The pane shown in its place. A hidden pane: the tab now shown in its
    // group, else the maximized pane, else the focused pane. Across a fold:
    // the focused pane. Else the renderer itself.
    const ownPane: Element | null = focusedBefore == null ? null : outermostPaneWithin(rootElement, focusedBefore);
    const shownTabLeafId: string | null =
      hidden && ownPane != null
        ? (ownPane
            .closest("[data-group-id]")
            ?.querySelector(":scope > [data-hpt-group-content-box] > [data-hpt-group-member]:not([data-hpt-undrawn])")
            ?.getAttribute("data-hpt-group-member") ?? null)
        : null;
    const candidateLeafIds: Array<string | null> = hidden
      ? [shownTabLeafId, activeMaximizedLeafId, activeFocusedLeafId]
      : [activeFocusedLeafId];
    for (const leafId of candidateLeafIds) {
      if (leafId == null) continue;
      const paneRoot: HTMLElement | null = findPaneRoot(rootElement, leafId);
      if (paneRoot != null && !isInHiddenPlace(paneRoot)) {
        paneRoot.focus({ preventScroll: true });
        // A custom pane root that can't take focus (no `tabIndex`): the
        // renderer's own root, rather than the page.
        if (document.activeElement !== paneRoot) {
          rootElement.focus({ preventScroll: true });
        }
        return;
      }
      if (leafId === shownTabLeafId) {
        // A tab shown for the first time mounts its pane in the next commit
        // (before paint): focus goes there then.
        pendingFocusLeafIdRef.current = leafId;
        return;
      }
    }
    rootElement.focus({ preventScroll: true });
  };
  return { foldWheelSwipe, commitFocus };
}
