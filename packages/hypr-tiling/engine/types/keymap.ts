import type { TilingCommand } from "./commands";
import type { TilingFocusDirection, TilingPaneCycleDirection } from "./space";

/**
 * A single keyboard chord: a PHYSICAL `KeyboardEvent.code` value plus the
 * modifier state required to match it. Absent modifiers resolve to `false` (the
 * modifier must NOT be held) — a chord fully specifies its modifier requirements.
 *
 * The chord matches on `event.code` (the physical key, e.g. `"Enter"`,
 * `"Escape"`, `"BracketLeft"`, `"BracketRight"`), NOT `event.key` (the produced
 * character). This is mandatory on macOS, where holding Option(Alt) rewrites
 * `event.key` into dead-key glyphs (Option+`]` → `"‘"`, Option+digits → special
 * glyphs), so a `event.key`-based comparison never matches. `event.code` is
 * stable across keyboard layouts and modifier state.
 */
export interface TilingKeyChord {
  /** Matches `KeyboardEvent.code` (e.g. `"Enter"`, `"Escape"`, `"BracketLeft"`, `"BracketRight"`, `"Digit1"`). */
  code: string;
  /** Require the Alt key. Default `false`. */
  alt?: boolean;
  /** Require the Ctrl key. Default `false`. */
  ctrl?: boolean;
  /** Require the Meta (Cmd / Win) key. Default `false`. */
  meta?: boolean;
  /** Require the Shift key. Default `false`. */
  shift?: boolean;
}

/**
 * Modifier requirements for the jump-to-pane digit family (`Alt+1`..`Alt+9`).
 * The `1`..`9` digit is implied (matched against the physical `Digit1`..`Digit9`
 * codes); only the modifier state is configurable.
 */
export interface TilingKeyChordModifiers {
  /** Require the Alt key. Default `false`. */
  alt?: boolean;
  /** Require the Ctrl key. Default `false`. */
  ctrl?: boolean;
  /** Require the Meta (Cmd / Win) key. Default `false`. */
  meta?: boolean;
  /** Require the Shift key. Default `false`. */
  shift?: boolean;
}

/**
 * Public, reactive keymap. Every field is optional; an `undefined` field
 * resolves to its documented default via `resolveKeymap`. Action-level merge:
 * supplying one binding leaves the others at their defaults.
 */
export interface TilingKeymap {
  /** Toggle maximize on the focused pane. Default `Alt+Enter` (code `Enter`). */
  toggleMaximize?: TilingKeyChord;
  /** Restore from maximize. Default `Escape`. */
  restore?: TilingKeyChord;
  /** Cycle to the previous pane. Default `Alt+[`. */
  previousPane?: TilingKeyChord;
  /** Cycle to the next pane. Default `Alt+]`. */
  nextPane?: TilingKeyChord;
  /** Modifier set for the `Alt+1`..`Alt+9` jump family. Default `Alt`. */
  jumpToPane?: TilingKeyChordModifiers;
  /** Move focus to the geometric neighbor on the LEFT. Default bare `ArrowLeft`. */
  focusLeft?: TilingKeyChord;
  /** Move focus to the geometric neighbor on the RIGHT. Default bare `ArrowRight`. */
  focusRight?: TilingKeyChord;
  /** Move focus to the geometric neighbor ABOVE. Default bare `ArrowUp`. */
  focusUp?: TilingKeyChord;
  /** Move focus to the geometric neighbor BELOW. Default bare `ArrowDown`. */
  focusDown?: TilingKeyChord;
  /**
   * Enter keyboard MOVE MODE on the focused pane (the keyboard analog of a drag
   * pickup). Default `Alt+M` (code `KeyM`). While in move mode the focus arrows
   * pick a destination, `Enter` commits the relocation (`insertLeafAdjacent`),
   * and `Escape` cancels. Only meaningful when `rearrange` is enabled.
   */
  enterMoveMode?: TilingKeyChord;
  /**
   * Toggle focus between the current pane and the most-recently-focused other
   * pane (the MRU "focus current-or-last" toggle; Hyprland `focuscurrentorlast`
   * analog). Default `Alt+\`` (code `Backquote`). Only meaningful when `focus`
   * is enabled.
   */
  focusCurrentOrLast?: TilingKeyChord;
  /**
   * Toggle the focused subtree's layout mode dwindle ⇄ master (the Hyprland
   * layout-toggle analog). Default `Alt+L` (code `KeyL`). Only meaningful when
   * `masterLayout` is enabled.
   */
  cycleLayoutMode?: TilingKeyChord;
  /**
   * Cycle the master-area orientation left → top → right → bottom → left.
   * Default `Alt+Shift+O` (code `KeyO` + Shift). Bare `Alt+O` is avoided
   * because Chrome/Edge on Windows/Linux reserve it for the browser menu.
   * Switches to master layout mode automatically when invoked from dwindle.
   */
  cycleMasterOrientation?: TilingKeyChord;
  /** Add one tile to the master area (`+1` master count). Default `Alt+=` (code `Equal`). */
  incrementMasterCount?: TilingKeyChord;
  /** Remove one tile from the master area (`-1` master count). Default `Alt+-` (code `Minus`). */
  decrementMasterCount?: TilingKeyChord;
  /** Grow the master-area fraction (`+0.05` ratio). Default `Alt+.` (code `Period`). */
  incrementMasterRatio?: TilingKeyChord;
  /** Shrink the master-area fraction (`-0.05` ratio). Default `Alt+,` (code `Comma`). */
  decrementMasterRatio?: TilingKeyChord;
  /**
   * Toggle grouping for the focused pane: group it with its reading-order
   * neighbor, or ungroup it if already grouped (the Hyprland `togglegroup`
   * analog). Default `Alt+G` (code `KeyG`). Only meaningful when `grouping`
   * is enabled.
   */
  toggleGroup?: TilingKeyChord;
  /** Activate the next member tab of the focused group. Default `Alt+K` (code `KeyK`). */
  groupTabNext?: TilingKeyChord;
  /** Activate the previous member tab of the focused group. Default `Alt+J` (code `KeyJ`). */
  groupTabPrevious?: TilingKeyChord;
}

/** Fully-resolved key chord (every modifier explicit). Matches `KeyboardEvent.code`. */
export interface ResolvedTilingKeyChord {
  /** Physical `KeyboardEvent.code` this chord matches. */
  code: string;
  /** Whether the Alt key must be held. */
  alt: boolean;
  /** Whether the Ctrl key must be held. */
  ctrl: boolean;
  /** Whether the Meta (Cmd / Win) key must be held. */
  meta: boolean;
  /** Whether the Shift key must be held. */
  shift: boolean;
}

/** Fully-resolved jump-to-pane modifier set. */
export interface ResolvedTilingKeyChordModifiers {
  /** Whether the Alt key must be held. */
  alt: boolean;
  /** Whether the Ctrl key must be held. */
  ctrl: boolean;
  /** Whether the Meta (Cmd / Win) key must be held. */
  meta: boolean;
  /** Whether the Shift key must be held. */
  shift: boolean;
}

/** Fully-resolved keymap (no optional fields). */
export interface ResolvedTilingKeymap {
  /** Resolved chord to toggle maximize on the focused pane. */
  toggleMaximize: ResolvedTilingKeyChord;
  /** Resolved chord to restore from maximize. */
  restore: ResolvedTilingKeyChord;
  /** Resolved chord to cycle to the previous pane. */
  previousPane: ResolvedTilingKeyChord;
  /** Resolved chord to cycle to the next pane. */
  nextPane: ResolvedTilingKeyChord;
  /** Resolved modifier set for the `Alt+1`..`Alt+9` jump family. */
  jumpToPane: ResolvedTilingKeyChordModifiers;
  /** Resolved chord to move focus to the LEFT neighbor. */
  focusLeft: ResolvedTilingKeyChord;
  /** Resolved chord to move focus to the RIGHT neighbor. */
  focusRight: ResolvedTilingKeyChord;
  /** Resolved chord to move focus to the neighbor ABOVE. */
  focusUp: ResolvedTilingKeyChord;
  /** Resolved chord to move focus to the neighbor BELOW. */
  focusDown: ResolvedTilingKeyChord;
  /** Resolved chord to enter keyboard move mode. */
  enterMoveMode: ResolvedTilingKeyChord;
  /** Resolved chord for the MRU focus current-or-last toggle. */
  focusCurrentOrLast: ResolvedTilingKeyChord;
  /** Resolved chord to toggle the focused subtree dwindle ⇄ master. */
  cycleLayoutMode: ResolvedTilingKeyChord;
  /** Resolved chord to cycle the master-area orientation. */
  cycleMasterOrientation: ResolvedTilingKeyChord;
  /** Resolved chord to add one tile to the master area. */
  incrementMasterCount: ResolvedTilingKeyChord;
  /** Resolved chord to remove one tile from the master area. */
  decrementMasterCount: ResolvedTilingKeyChord;
  /** Resolved chord to grow the master-area fraction. */
  incrementMasterRatio: ResolvedTilingKeyChord;
  /** Resolved chord to shrink the master-area fraction. */
  decrementMasterRatio: ResolvedTilingKeyChord;
  /** Resolved chord to group/ungroup the focused pane. */
  toggleGroup: ResolvedTilingKeyChord;
  /** Resolved chord to activate the next member tab of the focused group. */
  groupTabNext: ResolvedTilingKeyChord;
  /** Resolved chord to activate the previous member tab of the focused group. */
  groupTabPrevious: ResolvedTilingKeyChord;
}

/**
 * A keyboard-event shape sufficient for pure keymap matching. Matching keys off
 * the physical `code`; `key` is retained only for form-field / diagnostic use
 * and is NOT consulted by `matchKeyChord` / `matchJumpToPaneNumber`.
 */
export interface TilingKeyboardEventLike {
  /** Physical `KeyboardEvent.code` (the key that matching consults). */
  code: string;
  /** Produced `KeyboardEvent.key` glyph; diagnostic only, never matched. */
  key: string;
  /** Whether the Alt key was held. */
  altKey: boolean;
  /** Whether the Ctrl key was held. */
  ctrlKey: boolean;
  /** Whether the Meta (Cmd / Win) key was held. */
  metaKey: boolean;
  /** Whether the Shift key was held. */
  shiftKey: boolean;
}

/**
 * The subset of modifier flags needed to decide whether a held-modifier switch
 * flow (the macOS Cmd+Tab-style pane switcher) should commit on key release.
 */
export interface TilingKeyboardModifierState {
  /** Whether the Alt key is held. */
  altKey: boolean;
  /** Whether the Ctrl key is held. */
  ctrlKey: boolean;
  /** Whether the Meta (Cmd / Win) key is held. */
  metaKey: boolean;
  /** Whether the Shift key is held. */
  shiftKey: boolean;
}

/** Discriminated logical keyboard actions resolved from a key event. */
export type TilingKeyboardAction =
  | { kind: "toggle-maximize" }
  | { kind: "restore" }
  | { kind: "previous-pane" }
  | { kind: "next-pane" }
  | { kind: "jump-to-pane"; paneNumber: number }
  | { kind: "focus-direction"; direction: TilingFocusDirection }
  | { kind: "focus-current-or-last" }
  | { kind: "enter-move-mode" }
  | { kind: "cycle-layout-mode" }
  | { kind: "cycle-master-orientation" }
  | { kind: "adjust-master-count"; delta: number }
  | { kind: "adjust-master-ratio"; delta: number }
  | { kind: "toggle-group" }
  | { kind: "group-tab-cycle"; direction: TilingPaneCycleDirection };

/**
 * A single keyboard binding: an arbitrary chord mapped to an arbitrary command.
 * The public chord→command registration surface (the Hyprland `bind` analog),
 * distinct from the fixed `TilingKeymap` chord overrides (which only re-chord
 * the built-in action set). The chord matches on `KeyboardEvent.code` exactly
 * like `TilingKeyChord`.
 */
export interface TilingKeyBinding {
  /** The chord that triggers this binding (matched on `KeyboardEvent.code`). */
  chord: TilingKeyChord;
  /** The command dispatched when the chord matches. */
  command: TilingCommand;
}

/**
 * Consumer keyboard-binding registry. `bindings` augment (and, on a chord
 * collision, override) the default keymap bindings; setting `replaceDefaults`
 * suppresses the built-in keymap path entirely so ONLY these bindings are live.
 */
export interface TilingKeyBindings {
  /** Consumer chord→command bindings; augment (or override on collision) the defaults. */
  bindings?: ReadonlyArray<TilingKeyBinding>;
  /** When `true`, the default keymap bindings are NOT consulted. Default `false` (augment). */
  replaceDefaults?: boolean;
}

/**
 * In-flight state of the macOS Cmd+Tab-style pane switcher. Present only while
 * the user is mid-cycle (a held-modifier switch flow is open). `null` =
 * not switching.
 *
 * - `selectedLeafId` — the pane the highlight currently rests on; commit
 *   activates it.
 * - `holdModifiers` — the modifier set captured from the chord that opened the
 *   switcher; the switch commits when any of these modifiers is released (so a
 *   custom non-Alt cycle binding still commits on release of its own modifier).
 */
export interface TilingPaneSwitcherState {
  /** The pane the highlight currently rests on; commit activates it. */
  selectedLeafId: string;
  /** Modifier set captured from the opening chord; commit fires on their release. */
  holdModifiers: ResolvedTilingKeyChordModifiers;
}

/** Fully-resolved key-binding registry (no optional fields). */
export interface ResolvedTilingKeyBindings {
  /** Resolved consumer chord→command bindings (empty when none supplied). */
  bindings: ReadonlyArray<TilingKeyBinding>;
  /** Whether the default keymap bindings are suppressed. */
  replaceDefaults: boolean;
}
