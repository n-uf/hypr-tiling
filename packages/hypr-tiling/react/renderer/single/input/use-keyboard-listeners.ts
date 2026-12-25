import * as React from "react";
import type { TilingControllerState } from "../../../../engine/controller";
import { isKeyLeftToPage } from "../../../key-yield";
import { isSwitcherHoldReleased, matchKeyChord } from "../../../../engine/pane-switching";
import { findPaneRoot } from "../../../pane-root";
import type { RendererCommands } from "../commands/use-renderer-commands";
import type { KeyDown } from "./use-key-down";

/** The document's key listeners, and what ends the switcher, the move mode and a maximize's scroll. */
export function useKeyboardListeners(stage: RendererCommands & {
  readonly keys: KeyDown;
}): void {
  const {
    size: { isLayoutFolded },
    switches: {
      isRearrangeEnabled, isLeafRearrangeEligible, isFocusSelectionEnabled, isMaximizeEnabled,
      isPaneSwitchingEnabled, isMasterLayoutEnabled, isGroupingEnabled, showSwitcherOverlay, keymap,
    },
    root: { rootRef, isPointerWithinRootRef },
    machine: { controller },
    slices: { paneSwitcherState, moveModeState, leafIds },
    maximize: { activeMaximizedLeafId, paneTabLeafIds },
    dispatch: { commitPaneSwitcherSelection },
    keys: { runTilingKeyDown },
  } = stage;
  // Document-level keydown listener. The React-`onKeyDown`-on-root approach
  // only fired while DOM focus was inside the wrapper, so after a maximize (or
  // any click that drops focus outside a focusable pane) Escape and the cycle
  // shortcuts silently stopped reaching the handler — the reported "Escape does
  // nothing after Alt+Enter" bug. A document listener is robust to focus loss;
  // it is gated to fire only while the tiling instance is "engaged" so it never
  // hijacks keys for an off-screen / unfocused instance.
  React.useEffect((): (() => void) | void => {
    if (
      !isMaximizeEnabled &&
      !isPaneSwitchingEnabled &&
      !isFocusSelectionEnabled &&
      !isRearrangeEnabled &&
      !isMasterLayoutEnabled &&
      !isGroupingEnabled
    ) {
      return;
    }
    const handleDocumentKeyDown = (event: KeyboardEvent): void => {
      const rootElement: HTMLDivElement | null = rootRef.current;
      if (rootElement == null) {
        return;
      }
      // The yield rule: a key another handler took, one inside a text
      // composition, one typed in a text field or an editable element, and one
      // on a divider (it owns the arrows for keyboard resize) are the page's.
      if (isKeyLeftToPage(event)) {
        return;
      }
      const controllerSnapshot: TilingControllerState = controller.getState();
      // One press does one thing: while a pane or group drag is in flight the
      // key path takes no key, and the drag's own listener cancels on Escape.
      if (controllerSnapshot.drag.phase === "dragging" || controllerSnapshot.drag.phase === "settling") {
        return;
      }
      const focusWithinRoot: boolean = rootElement.contains(
        document.activeElement,
      );
      const engaged: boolean =
        controllerSnapshot.switcher != null ||
        controllerSnapshot.moveMode != null ||
        activeMaximizedLeafId != null ||
        focusWithinRoot ||
        isPointerWithinRootRef.current;
      // While the multi-selection has an entry, the keys that act on it
      // (Escape and the `toggleGroup` chord) are taken wherever focus or the
      // pointer is — unless the key's target is inside another layout's root
      // (which owns its own keys regardless of listener registration order);
      // every other key follows the engaged rule.
      const isMultiSelectionKey: boolean = event.code === "Escape" || matchKeyChord(event, keymap.toggleGroup);
      const targetRoot: Element | null =
        event.target instanceof Element ? event.target.closest(".hpt-root:not([data-hpt-workspace-transition-geometry])") : null;
      const targetInOtherLayout: boolean = targetRoot != null && targetRoot !== rootElement;
      if (
        !engaged &&
        !(controllerSnapshot.multiSelect.length > 0 && isMultiSelectionKey && !targetInOtherLayout)
      ) {
        return;
      }
      runTilingKeyDown(event, (): void => event.preventDefault());
    };
    document.addEventListener("keydown", handleDocumentKeyDown);
    return (): void => {
      document.removeEventListener("keydown", handleDocumentKeyDown);
    };
  }, [
    activeMaximizedLeafId,
    controller,
    isFocusSelectionEnabled,
    isGroupingEnabled,
    isMasterLayoutEnabled,
    isMaximizeEnabled,
    isPaneSwitchingEnabled,
    isRearrangeEnabled,
    keymap.toggleGroup,
    runTilingKeyDown,
    isPointerWithinRootRef,
    rootRef,
  ]);

  // While the switcher is open, commit on modifier release (Cmd+Tab feel) and
  // cancel on window blur. Scoped to the open window so there is no idle global
  // keyup listener.
  React.useEffect((): (() => void) | void => {
    if (paneSwitcherState == null) {
      return;
    }
    const handleKeyUp = (event: KeyboardEvent): void => {
      if (isSwitcherHoldReleased(event, paneSwitcherState.holdModifiers)) {
        commitPaneSwitcherSelection();
      }
    };
    const handleBlur = (): void => {
      commitPaneSwitcherSelection();
    };
    document.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return (): void => {
      document.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [commitPaneSwitcherSelection, paneSwitcherState]);

  // Close the switcher if it loses its footing: pane-switching turned off, no
  // panes left, or the highlighted pane lost its number (left the layout, or
  // its group now stands for another member).
  React.useEffect((): void => {
    if (paneSwitcherState == null) {
      return;
    }
    if (
      !isPaneSwitchingEnabled ||
      !showSwitcherOverlay ||
      !paneTabLeafIds.includes(paneSwitcherState.selectedLeafId)
    ) {
      controller.setSwitcher(null);
    }
  }, [
    controller,
    isPaneSwitchingEnabled,
    paneTabLeafIds,
    paneSwitcherState,
    showSwitcherOverlay,
  ]);

  // Close move mode if it loses its footing: drag-rearrange turned off, the
  // source pane got statically gated (e.g. it became a static pane via the
  // title-bar control), or the source pane vanished from the layout (e.g. the
  // commit itself relocated it — handled there — or an external layout swap).
  React.useEffect((): void => {
    if (moveModeState == null) {
      return;
    }
    // A layout that folds refuses every move command (the router's rule), so a
    // move mode running when it folds closes.
    if (
      !isLeafRearrangeEligible(moveModeState.sourceLeafId) ||
      isLayoutFolded ||
      !leafIds.includes(moveModeState.sourceLeafId)
    ) {
      controller.setMoveMode(null);
    }
  }, [controller, isLayoutFolded, isLeafRearrangeEligible, leafIds, moveModeState]);

  // Move DOM focus into the maximized pane when a maximize begins, and back to
  // the tiling root on restore — so Escape (and every shortcut) keeps reaching
  // the handler regardless of which descendant previously held focus. Only acts
  // on an actual transition (tracked via a ref) to avoid stealing focus on
  // unrelated re-renders.
  const previousMaximizedLeafIdRef = React.useRef<string | null>(null);
  React.useEffect((): void => {
    const previousMaximizedLeafId: string | null =
      previousMaximizedLeafIdRef.current;
    if (previousMaximizedLeafId === activeMaximizedLeafId) {
      return;
    }
    previousMaximizedLeafIdRef.current = activeMaximizedLeafId;
    const rootElement: HTMLDivElement | null = rootRef.current;
    if (rootElement == null) {
      return;
    }
    if (activeMaximizedLeafId != null) {
      const maximizedPaneElement: HTMLElement | null = findPaneRoot(
        rootElement,
        activeMaximizedLeafId,
      );
      if (maximizedPaneElement != null) {
        maximizedPaneElement.focus({ preventScroll: true });
        return;
      }
    }
    // Restore (or maximized pane not found): keep focus anchored on the root so
    // the document listener's focus-within engagement check stays satisfied.
    if (
      previousMaximizedLeafId != null &&
      !rootElement.contains(document.activeElement)
    ) {
      rootElement.focus({ preventScroll: true });
    }
  }, [activeMaximizedLeafId, rootRef]);
}
