import * as React from "react";
import { keyboardActionToCommand } from "../../../../engine/commands";
import { matchKeyBinding } from "../../../../engine/keybindings";
import { liveMultiSelection } from "../../../../engine/multi-selection";
import {
  advancePaneSwitcher,
  chordRequiresModifier,
  jumpPaneSwitcher,
  matchKeymapAction,
  openPaneSwitcher,
} from "../../../../engine/pane-switching";
import type { TilingCommand, TilingKeyboardAction, TilingPaneSwitcherState } from "../../../types";
import type { RendererCommands } from "../commands/use-renderer-commands";

/** What a key does in the renderer. */
export interface KeyDown {
  readonly runTilingKeyDown: (event: { code: string; key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }, preventDefault: () => void) => void;
}

export function useKeyDown(stage: RendererCommands): KeyDown {
  const {
    props: { layout },
    gates: { interactionCapabilities, commandGates },
    switches: { isMultiSelectGroupingEnabled, showSwitcherOverlay, keymap },
    machine: { controller },
    maximize: { activeFocusedLeafId, paneTabLeafIds },
    state: { cancelPaneSwitcher },
    dispatch: { dispatchCommand },
  } = stage;
  // Single keyboard dispatch shared by the document-level keydown listener.
  // Returns true when the event was handled (caller may have already called
  // `preventDefault`), false when the renderer left the key alone.
  const runTilingKeyDown = React.useCallback(
    (
      event: {
        code: string;
        key: string;
        altKey: boolean;
        ctrlKey: boolean;
        metaKey: boolean;
        shiftKey: boolean;
      },
      preventDefault: () => void,
    ): void => {
      // While the switcher is open, Escape cancels the switch (without falling
      // through to maximize-restore), regardless of which capability owns Escape.
      if (controller.getState().switcher != null && event.code === "Escape") {
        preventDefault();
        cancelPaneSwitcher();
        return;
      }
      // Move mode is modal: while it is open, Escape cancels, bare Enter commits
      // (the one move rule), the focus-direction bindings aim the destination,
      // and every other key is swallowed so the move stays predictable (the one
      // place a key is consumed whether or not its command runs).
      if (controller.getState().moveMode != null) {
        if (event.code === "Escape") {
          preventDefault();
          dispatchCommand({ kind: "cancel-move-mode" }, "key");
          return;
        }
        if (
          event.code === "Enter" &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey
        ) {
          preventDefault();
          dispatchCommand({ kind: "commit-move-mode" }, "key");
          return;
        }
        const moveAction: TilingKeyboardAction | null = matchKeymapAction(
          {
            code: event.code,
            key: event.key,
            altKey: event.altKey,
            ctrlKey: event.ctrlKey,
            metaKey: event.metaKey,
            shiftKey: event.shiftKey,
          },
          keymap,
          {
            maximizeEnabled: false,
            paneSwitchingEnabled: false,
            focusEnabled: true,
            rearrangeEnabled: false,
          },
        );
        if (moveAction != null && moveAction.kind === "focus-direction") {
          preventDefault();
          dispatchCommand({ kind: "move-aim", direction: moveAction.direction }, "key");
        }
        return;
      }
      // Multi-selection is a transient mode: Escape empties it (and consumes the
      // press) before host bindings and the keymap, so a stray selection clears
      // without also triggering another Escape binding (e.g. restore). The one
      // path: the `clear-multi-selection` command, a change only while the set
      // has an entry.
      if (event.code === "Escape" && dispatchCommand({ kind: "clear-multi-selection" }, "key")) {
        preventDefault();
        return;
      }
      // Public binding registry, highest
      // precedence: a consumer chord→command binding ALWAYS wins (augments or
      // overrides a default). A custom binding routes straight through the
      // command router with no switcher-overlay modal flow (immediate, like a
      // programmatic dispatch). A matched binding consumes the resolution even
      // when its command is gated out (returns a no-op) so it predictably
      // shadows any default on that chord.
      const customCommand: TilingCommand | null = matchKeyBinding(
        event,
        interactionCapabilities.keyBindings.bindings,
      );
      if (customCommand != null) {
        if (dispatchCommand(customCommand, "key")) {
          preventDefault();
        }
        return;
      }
      // `replaceDefaults` suppresses the built-in keymap path entirely — only
      // the consumer bindings above are live.
      if (interactionCapabilities.keyBindings.replaceDefaults) {
        return;
      }
      const action: TilingKeyboardAction | null = matchKeymapAction(
        {
          code: event.code,
          key: event.key,
          altKey: event.altKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey,
        },
        keymap,
        // Chord precedence by capability; whether the matched command does
        // anything (a fold, an edge, nothing maximized) is the router's.
        commandGates,
      );
      if (action == null) {
        return;
      }
      if (action.kind === "previous-pane" || action.kind === "next-pane") {
        const direction: "next" | "previous" =
          action.kind === "next-pane" ? "next" : "previous";
        const cycleChord =
          direction === "next" ? keymap.nextPane : keymap.previousPane;
        // macOS Cmd+Tab flow: when the overlay is enabled and the cycle chord
        // carries a held modifier, open/advance the visual switcher instead of
        // activating immediately. The selection commits on modifier release.
        // This is a keyboard-only modal interaction, so it stays out of
        // `dispatchCommand` (a direct `focus-cycle` dispatch always activates).
        if (showSwitcherOverlay && chordRequiresModifier(cycleChord)) {
          const holdModifiers = {
            alt: cycleChord.alt,
            ctrl: cycleChord.ctrl,
            meta: cycleChord.meta,
            shift: cycleChord.shift,
          };
          const currentSwitcherState: TilingPaneSwitcherState | null =
            controller.getState().switcher;
          if (currentSwitcherState == null) {
            // The switcher counts the numbered panes, as its cards do.
            const opened: TilingPaneSwitcherState | null = openPaneSwitcher(
              paneTabLeafIds,
              activeFocusedLeafId,
              direction,
              holdModifiers,
            );
            if (opened == null) {
              return;
            }
            preventDefault();
            controller.setSwitcher(opened);
            return;
          }
          preventDefault();
          controller.setSwitcher(
            advancePaneSwitcher(paneTabLeafIds, currentSwitcherState, direction),
          );
          return;
        }
        if (dispatchCommand({ kind: "focus-cycle", direction })) {
          preventDefault();
        }
        return;
      }
      if (action.kind === "jump-to-pane") {
        // jump-to-pane: while the switcher is open, the digit re-targets the
        // highlight (commit still happens on modifier release); otherwise it
        // routes through the command router as a direct focus-jump.
        const currentSwitcherState: TilingPaneSwitcherState | null =
          controller.getState().switcher;
        if (showSwitcherOverlay && currentSwitcherState != null) {
          const nextSwitcherState: TilingPaneSwitcherState = jumpPaneSwitcher(
            paneTabLeafIds,
            currentSwitcherState,
            action.paneNumber,
          );
          preventDefault();
          controller.setSwitcher(nextSwitcherState);
          return;
        }
        if (
          dispatchCommand({ kind: "focus-jump", paneNumber: action.paneNumber })
        ) {
          preventDefault();
        }
        return;
      }
      // Alt+G (the `toggleGroup` chord's default binding), one rule: while any
      // entry is in the multi-selection it acts on the set
      // (`group-multi-selection`, the host rule's focused-else-first; with one
      // entry that does nothing); with none it is `toggle-group`. The switch
      // lives here, on the chord: `toggle-group` itself never reads the set.
      if (
        action.kind === "toggle-group" &&
        liveMultiSelection(controller.getState().multiSelect, layout, isMultiSelectGroupingEnabled).length > 0
      ) {
        if (dispatchCommand({ kind: "group-multi-selection" }, "key")) {
          preventDefault();
        }
        return;
      }
      // Every other fixed-keymap action bridges to a command and routes through
      // the SAME router (no duplicated action logic). `preventDefault` only
      // fires when the command produced an effect, preserving browser-grace for
      // a no-op (e.g. restore with nothing maximized, focus-direction at an edge).
      if (dispatchCommand(keyboardActionToCommand(action), "key")) {
        preventDefault();
      }
    },
    [
      activeFocusedLeafId,
      cancelPaneSwitcher,
      commandGates,
      controller,
      dispatchCommand,
      interactionCapabilities.keyBindings,
      showSwitcherOverlay,
      keymap,
      paneTabLeafIds,
      isMultiSelectGroupingEnabled,
      layout,
    ],
  );
  return { runTilingKeyDown };
}
