/**
 * Public command contract (the command half of the command and keyboard API).
 *
 * `TilingCommand` (in `types.ts`) is the public API's typed dispatch-style command set
 * — the Hyprland `dispatch` analog. This module holds the PURE logic around it:
 * the command→capability gate (so a command targeting a disabled capability is a
 * safe no-op, reproducing the old `matchKeymapAction` "leave the key alone"
 * behavior) and the bridge from the internal fixed-keymap `TilingKeyboardAction`
 * to a command, so the default keymap path and the public binding registry both
 * funnel to the SAME renderer router.
 *
 * Cross-ref: `keybindings.ts` (the chord→command registry); `pane-switching.ts` (`matchKeymapAction` /
 * `TilingKeyboardAction`).
 */

import type {
  ResolvedTilingInteractionCapabilities,
  TilingCommand,
  TilingKeyboardAction,
  TilingRendererMode,
} from "./types";

/**
 * The capability enable-flags a command may require. Superset of
 * `TilingKeymapActionGuards` (which only covers the keyboard-reachable actions)
 * with the sizing / acquire-space / resize gates the programmatic command set
 * also touches. Build it with {@link resolveCommandGates}, the function the
 * renderer itself uses.
 */
export interface TilingCommandGates {
  /** Maximize / restore commands. */
  maximizeEnabled: boolean;
  /** Pane-switching (focus-cycle / focus-jump) commands. */
  paneSwitchingEnabled: boolean;
  /** Focus selection commands. */
  focusEnabled: boolean;
  /** Drag/keyboard rearrange (move / swap / insert) commands. */
  rearrangeEnabled: boolean;
  /** Per-pane title-bar sizing (`set-sizing`) command. */
  sizingEnabled: boolean;
  /** Directional acquire-space command. */
  acquireSpaceEnabled: boolean;
  /** Per-pane collapse (`toggle-collapse` / `set-collapsed`) commands. */
  collapseEnabled: boolean;
  /** Divider resize (`set-split-ratio` / `toggle-split-axis`) commands. */
  resizeEnabled: boolean;
  /** Master/stack layout-mode commands. */
  layoutEnabled: boolean;
  /** Group / tabbed-stacking commands. */
  groupingEnabled: boolean;
  /**
   * Workspace-set navigation and reset commands (`switch-workspace`,
   * `cycle-workspace`, `move-leaf-to-workspace`, `reveal-tile`,
   * `reset-workspace`, `reset-workspaces`). `false` in single-layout mode
   * (no `workspaces` prop), so a dispatch there is a no-op, and `false` when
   * `interaction.workspaces.enable` is `false`. Reset commands additionally
   * no-op when the renderer has no `workspaceDefaults` seed.
   */
  workspacesEnabled: boolean;
  /**
   * The renderer has a `fitToContent` prop (`fit-to-content`). It says only
   * that the prop is given: checking the gate never calls `natural` or
   * `grows`. No capability turns it on, so {@link resolveCommandGates} leaves
   * it out; add it from your own prop. Absent reads as `false`.
   */
  hasFitToContent?: boolean;
  /**
   * The renderer has a `defaultLayout` prop (`reset-layout`): single-layout
   * mode only. No capability turns it on, so {@link resolveCommandGates}
   * leaves it out; add it from your own prop. Absent reads as `false`.
   */
  hasDefaultLayout?: boolean;
}

/**
 * The command gates the renderer uses, from resolved capabilities and the
 * renderer's mode. Pass the result to {@link isCommandEnabled} to decide
 * whether a command bar shows a control or a key binding takes a key.
 *
 * Each gate is its capability's switch: `resizeEnabled` is
 * `resize !== "none"`, and `workspacesEnabled` is on only in
 * `"workspace-set"` mode with `workspaces.enable` on.
 *
 * Gates are necessary, not sufficient. A command whose gate is on can still
 * do nothing because of the layout's state: the renderer refuses a move
 * command while the layout is folded, a reset without `workspaceDefaults`,
 * a directional focus with no neighbour, a move-mode step outside move mode.
 * With `focus` off, pane switching moves only a maximized pane.
 *
 * The package exports it through `react/types.ts`, typed for the capabilities with label renderers.
 */
export function resolveCommandGates(
  capabilities: ResolvedTilingInteractionCapabilities,
  mode: TilingRendererMode,
): TilingCommandGates {
  return {
    maximizeEnabled: capabilities.maximize.enable,
    paneSwitchingEnabled: capabilities.paneSwitching.enable,
    focusEnabled: capabilities.focus,
    rearrangeEnabled: capabilities.rearrange,
    sizingEnabled: capabilities.paneTitleBarControls.sizing,
    acquireSpaceEnabled: capabilities.paneTitleBarControls.acquireSpace,
    collapseEnabled: capabilities.paneTitleBarControls.collapse,
    resizeEnabled: capabilities.resize !== "none",
    layoutEnabled: capabilities.masterLayout,
    groupingEnabled: capabilities.grouping.enable,
    workspacesEnabled: mode === "workspace-set" && capabilities.workspaces.enable,
  };
}

/**
 * The single capability gate a command requires, or `null` when the command is
 * unconditionally available. Used by `isCommandEnabled` to decide whether a
 * dispatch (keyboard or imperative) should run or stay a no-op. For
 * `group-tab-cycle` / `group-tab-jump` this is the primary gate only (they also
 * run on `paneSwitchingEnabled`): use `isCommandEnabled` for the real answer.
 */
export function commandRequiredCapability(command: TilingCommand): keyof TilingCommandGates | null {
  switch (command.kind) {
    case "focus-pane":
    case "focus-direction":
    case "focus-current-or-last":
      return "focusEnabled";
    case "focus-cycle":
    case "focus-jump":
      return "paneSwitchingEnabled";
    case "toggle-maximize":
    case "maximize":
    case "restore":
      return "maximizeEnabled";
    case "enter-move-mode":
    case "move-aim":
    case "commit-move-mode":
    case "cancel-move-mode":
    case "swap-panes":
    case "insert-adjacent":
      return "rearrangeEnabled";
    case "acquire-space":
      return "acquireSpaceEnabled";
    case "set-sizing":
      return "sizingEnabled";
    case "toggle-collapse":
    case "set-collapsed":
      return "collapseEnabled";
    case "set-split-ratio":
    case "toggle-split-axis":
      return "resizeEnabled";
    case "set-layout-mode":
    case "cycle-layout-mode":
    case "set-master-count":
    case "adjust-master-count":
    case "set-master-orientation":
    case "cycle-master-orientation":
    case "adjust-master-ratio":
      return "layoutEnabled";
    // The group commands. Moving between a group's tabs (`group-tab-cycle`,
    // `group-tab-jump`) needs grouping OR pane switching (see
    // `isCommandEnabled`); grouping is its primary gate.
    case "group-leaves":
    case "group-multi-selection":
    case "clear-multi-selection":
    case "toggle-group":
    case "ungroup":
    case "add-to-group":
    case "remove-from-group":
    case "group-tab-cycle":
    case "group-tab-jump":
      return "groupingEnabled";
    case "switch-workspace":
    case "cycle-workspace":
    case "move-leaf-to-workspace":
    case "reveal-tile":
    case "reset-workspace":
    case "reset-workspaces":
      return "workspacesEnabled";
    case "fit-to-content":
      return "hasFitToContent";
    case "reset-layout":
      return "hasDefaultLayout";
    default: {
      const exhaustive: never = command;
      return exhaustive;
    }
  }
}

/**
 * Whether the capabilities allow `command`: `true` when the command's required
 * gate is on (or it requires none). This is the check the renderer runs before
 * every dispatch, keyboard or imperative: a command it refuses here is a no-op,
 * and its key binding stays browser-graceful (no `preventDefault`).
 *
 * Gates are necessary, not sufficient. With its gate on, a command can still do
 * nothing because of the layout's state (a folded layout for move commands, no
 * `workspaceDefaults` for resets, no neighbour, no move mode). Build `gates`
 * with {@link resolveCommandGates}; its example shows a command-bar button.
 */
export function isCommandEnabled(command: TilingCommand, gates: TilingCommandGates): boolean {
  // Moving between the tabs of a group that exists is both grouping and pane
  // switching: it works when either is on, so turning grouping off (no
  // forming / breaking groups) or pane switching off (a dashboard) still
  // leaves a group's tabs switching its panes. Off only when both are off.
  if (command.kind === "group-tab-cycle" || command.kind === "group-tab-jump") {
    return gates.groupingEnabled || gates.paneSwitchingEnabled;
  }
  const required: keyof TilingCommandGates | null = commandRequiredCapability(command);
  if (required == null) {
    return true;
  }
  return gates[required] === true;
}

/**
 * Whether `command` is a workspace-set kind (`switch-workspace`,
 * `cycle-workspace`, `move-leaf-to-workspace`, `reveal-tile`,
 * `reset-workspace`, `reset-workspaces`). Used by the set-mode wrapper to
 * intercept those kinds before they reach the single-layout router.
 * `fit-to-content` and `reset-layout` act on one layout and are not among them.
 */
export function isWorkspaceNavigationCommand(
  command: TilingCommand,
): command is Extract<
  TilingCommand,
  {
    kind:
      | "switch-workspace"
      | "cycle-workspace"
      | "move-leaf-to-workspace"
      | "reveal-tile"
      | "reset-workspace"
      | "reset-workspaces";
  }
> {
  return (
    command.kind === "switch-workspace" ||
    command.kind === "cycle-workspace" ||
    command.kind === "move-leaf-to-workspace" ||
    command.kind === "reveal-tile" ||
    command.kind === "reset-workspace" ||
    command.kind === "reset-workspaces"
  );
}

/**
 * The command a tab-strip TAB double-click dispatches to toggle THAT tab's leaf
 * maximize/restore. Targets the tab's `leafId` explicitly (not the focused
 * pane), so the outcome is independent of which pane currently holds focus, and
 * routes through the SAME `toggle-maximize` command the `Alt+Enter` keybinding
 * dispatches — the pointer and keyboard paths converge on one maximize state.
 * Capability gating (`maximizeEnabled` via `isCommandEnabled`) still applies at
 * dispatch, so the double-click is a safe no-op when maximize is disabled.
 */
export function tabDoubleClickMaximizeCommand(leafId: string): TilingCommand {
  return { kind: "toggle-maximize", leafId };
}

/**
 * Bridge an internal fixed-keymap `TilingKeyboardAction` to the public command
 * set. The default keymap path resolves an action via `matchKeymapAction`, then
 * runs it through this bridge so it reaches the same `dispatchCommand` router the
 * binding registry feeds — no duplicated action logic.
 */
export function keyboardActionToCommand(action: TilingKeyboardAction): TilingCommand {
  switch (action.kind) {
    case "toggle-maximize":
      return { kind: "toggle-maximize" };
    case "restore":
      return { kind: "restore" };
    case "previous-pane":
      return { kind: "focus-cycle", direction: "previous" };
    case "next-pane":
      return { kind: "focus-cycle", direction: "next" };
    case "jump-to-pane":
      return { kind: "focus-jump", paneNumber: action.paneNumber };
    case "focus-direction":
      return { kind: "focus-direction", direction: action.direction };
    case "focus-current-or-last":
      return { kind: "focus-current-or-last" };
    case "enter-move-mode":
      return { kind: "enter-move-mode" };
    case "cycle-layout-mode":
      return { kind: "cycle-layout-mode" };
    case "cycle-master-orientation":
      return { kind: "cycle-master-orientation" };
    case "adjust-master-count":
      return { kind: "adjust-master-count", delta: action.delta };
    case "adjust-master-ratio":
      return { kind: "adjust-master-ratio", delta: action.delta };
    case "toggle-group":
      return { kind: "toggle-group" };
    case "group-tab-cycle":
      return { kind: "group-tab-cycle", direction: action.direction };
    default: {
      // Exhaustiveness guard: every `TilingKeyboardAction` kind has an explicit
      // arm above, so this is unreachable. The `never` assignment turns a future
      // unhandled action kind into a COMPILE error instead of a silent fallthrough
      // to `restore`.
      const exhaustive: never = action;
      return exhaustive;
    }
  }
}
