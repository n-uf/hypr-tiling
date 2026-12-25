/** What a key asks the controller for: the one precedence of the bindings, the keymap and move mode. */
import { keyboardActionToCommand, type TilingCommandGates } from "../commands";
import { matchKeyBinding } from "../keybindings";
import { hasAnyModifier, matchKeymapAction } from "../pane-switching";
import type {
  ResolvedTilingInteractionCapabilities,
  TilingCommand,
  TilingKeyboardAction,
  TilingKeyboardEventLike,
} from "../types";

/** Move mode takes the arrows whatever the capabilities say of focus: they aim. */
const AIM_ONLY = { maximizeEnabled: false, paneSwitchingEnabled: false, focusEnabled: true, rearrangeEnabled: false };

/** The command of `event` while a pane is being moved by keyboard: Escape, Enter, and the arrows' aim. */
function moveModeCommand(event: TilingKeyboardEventLike, { keymap }: ResolvedTilingInteractionCapabilities): TilingCommand | null {
  if (event.code === "Escape") return { kind: "cancel-move-mode" };
  if (event.code === "Enter" && !hasAnyModifier({ alt: event.altKey, ctrl: event.ctrlKey, meta: event.metaKey, shift: event.shiftKey })) {
    return { kind: "commit-move-mode" };
  }
  const aim: TilingKeyboardAction | null = matchKeymapAction(event, keymap, AIM_ONLY);
  return aim?.kind === "focus-direction" ? { kind: "move-aim", direction: aim.direction } : null;
}

/**
 * The command of `event`, or `null`. The host's bindings come first and shadow the built-in keymap on their chord, even
 * where their command does nothing.
 */
export function commandOfKey(
  event: TilingKeyboardEventLike,
  capabilities: ResolvedTilingInteractionCapabilities,
  gates: TilingCommandGates,
  moving: boolean,
): TilingCommand | null {
  if (moving) return moveModeCommand(event, capabilities);
  const { bindings, replaceDefaults } = capabilities.keyBindings;
  const bound: TilingCommand | null = matchKeyBinding(event, bindings);
  if (bound != null || replaceDefaults) return bound;
  const action: TilingKeyboardAction | null = matchKeymapAction(event, capabilities.keymap, gates);
  return action == null ? null : keyboardActionToCommand(action);
}
