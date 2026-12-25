/**
 * Shared inputs for the command-gate tests: one command of every kind, and the interaction's capability knobs.
 *
 * The ids name the renderer fixture in `command-gates-renderer.test.tsx`:
 * workspace `w1` holds `A | (B / C) | (group G of D, E)`, workspace `w2` holds `F`. A unit test that only asks
 * `isCommandEnabled` may use the same commands; the ids do not matter there.
 */
import type { TilingCommand, TilingInteractionCapabilities } from "../engine/types";

type CommandKind = TilingCommand["kind"];

/** One command of every kind. A `Record` over the union, so the compiler keeps it complete. */
export const COMMAND_SAMPLES: Readonly<Record<CommandKind, TilingCommand>> = {
  "focus-pane": { kind: "focus-pane", leafId: "B" },
  "focus-direction": { kind: "focus-direction", direction: "right" },
  "focus-cycle": { kind: "focus-cycle", direction: "next" },
  "focus-jump": { kind: "focus-jump", paneNumber: 2 },
  "focus-current-or-last": { kind: "focus-current-or-last" },
  "toggle-maximize": { kind: "toggle-maximize", leafId: "A" },
  maximize: { kind: "maximize", leafId: "B" },
  restore: { kind: "restore" },
  "enter-move-mode": { kind: "enter-move-mode", leafId: "A" },
  "move-aim": { kind: "move-aim", direction: "right" },
  "commit-move-mode": { kind: "commit-move-mode" },
  "cancel-move-mode": { kind: "cancel-move-mode" },
  "swap-panes": { kind: "swap-panes", sourceLeafId: "A", targetLeafId: "C" },
  "insert-adjacent": { kind: "insert-adjacent", sourceLeafId: "A", targetLeafId: "B", placement: "top" },
  "acquire-space": { kind: "acquire-space", leafId: "A", direction: "right" },
  "set-sizing": { kind: "set-sizing", leafId: "A", mode: "static-width" },
  "toggle-collapse": { kind: "toggle-collapse", leafId: "B" },
  "set-collapsed": { kind: "set-collapsed", leafId: "B", collapsed: true },
  "set-split-ratio": { kind: "set-split-ratio", splitId: "root", ratio: 0.3 },
  "toggle-split-axis": { kind: "toggle-split-axis", splitId: "col" },
  "set-layout-mode": { kind: "set-layout-mode", splitId: "root", mode: "master" },
  "cycle-layout-mode": { kind: "cycle-layout-mode", splitId: "root" },
  "set-master-count": { kind: "set-master-count", splitId: "root", count: 2 },
  "adjust-master-count": { kind: "adjust-master-count", splitId: "root", delta: 1 },
  "set-master-orientation": { kind: "set-master-orientation", splitId: "root", orientation: "top" },
  "cycle-master-orientation": { kind: "cycle-master-orientation", splitId: "root" },
  "adjust-master-ratio": { kind: "adjust-master-ratio", splitId: "root", delta: 0.1 },
  "group-leaves": { kind: "group-leaves", leafIds: ["B", "C"] },
  // Acts on the multi-selection: a renderer test selects B and C first (no command selects).
  "group-multi-selection": { kind: "group-multi-selection", host: "C" },
  // Empties the multi-selection: a change only where a renderer test selected something first.
  "clear-multi-selection": { kind: "clear-multi-selection" },
  "toggle-group": { kind: "toggle-group", leafId: "A" },
  ungroup: { kind: "ungroup", groupId: "G" },
  "add-to-group": { kind: "add-to-group", groupId: "G", sourceLeafId: "B" },
  "remove-from-group": { kind: "remove-from-group", groupId: "G", memberId: "E" },
  "group-tab-cycle": { kind: "group-tab-cycle", groupId: "G", direction: "next" },
  "group-tab-jump": { kind: "group-tab-jump", groupId: "G", memberNumber: 2 },
  "switch-workspace": { kind: "switch-workspace", workspaceId: "w2" },
  "cycle-workspace": { kind: "cycle-workspace", direction: "next" },
  "move-leaf-to-workspace": { kind: "move-leaf-to-workspace", leafId: "B", workspaceId: "w2" },
  "reveal-tile": { kind: "reveal-tile", tileId: "tf" },
  "reset-workspace": { kind: "reset-workspace", workspaceId: "w1" },
  "reset-workspaces": { kind: "reset-workspaces" },
  "fit-to-content": { kind: "fit-to-content" },
  "reset-layout": { kind: "reset-layout" },
};

export const ALL_COMMANDS: ReadonlyArray<TilingCommand> = Object.values(COMMAND_SAMPLES);

/**
 * The kinds a renderer prop turns on (`fitToContent`, `defaultLayout`), not a capability: `resolveCommandGates`
 * leaves their gates out, so they are refused wherever the gates are its answer alone.
 */
export const PROP_GATED_KINDS: ReadonlyArray<CommandKind> = ["fit-to-content", "reset-layout"];

/**
 * The interaction's capability knobs, each written fully on and with one switch off. This lists inputs a host
 * sets, not gates: which gate a knob reaches is the function's to say.
 */
export interface CapabilityKnob {
  readonly name: string;
  readonly on: TilingInteractionCapabilities;
  readonly off: TilingInteractionCapabilities;
}

export const CAPABILITY_KNOBS: ReadonlyArray<CapabilityKnob> = [
  { name: "maximize", on: { maximize: { enable: true } }, off: { maximize: { enable: false } } },
  { name: "paneSwitching", on: { paneSwitching: { enable: true } }, off: { paneSwitching: { enable: false } } },
  { name: "focus", on: { focus: true }, off: { focus: false } },
  { name: "rearrange", on: { rearrange: true }, off: { rearrange: false } },
  {
    name: "titleBar.sizing",
    on: { paneTitleBarControls: { sizing: true } },
    off: { paneTitleBarControls: { sizing: false } },
  },
  {
    name: "titleBar.acquireSpace",
    on: { paneTitleBarControls: { acquireSpace: true } },
    off: { paneTitleBarControls: { acquireSpace: false } },
  },
  {
    name: "titleBar.collapse",
    on: { paneTitleBarControls: { collapse: true } },
    off: { paneTitleBarControls: { collapse: false } },
  },
  { name: "resize", on: { resize: "both" }, off: { resize: "none" } },
  { name: "masterLayout", on: { masterLayout: true }, off: { masterLayout: false } },
  { name: "grouping", on: { grouping: true }, off: { grouping: false } },
  { name: "workspaces", on: { workspaces: true }, off: { workspaces: false } },
  // Knobs no command gate reads: flipping them must change no gate.
  { name: "customCursor", on: { customCursor: true }, off: { customCursor: false } },
  { name: "resizeHandlesVisible", on: { resizeHandlesVisible: true }, off: { resizeHandlesVisible: false } },
];

/** Merge knob settings; `paneTitleBarControls` is merged field by field so three knobs can share it. */
export function mergeInteraction(
  parts: ReadonlyArray<TilingInteractionCapabilities>,
): TilingInteractionCapabilities {
  let merged: TilingInteractionCapabilities = {};
  for (const part of parts) {
    merged = {
      ...merged,
      ...part,
      paneTitleBarControls:
        part.paneTitleBarControls != null
          ? { ...merged.paneTitleBarControls, ...part.paneTitleBarControls }
          : merged.paneTitleBarControls,
    };
  }
  return merged;
}

/** Every knob on. */
export const ALL_ON: TilingInteractionCapabilities = mergeInteraction(
  CAPABILITY_KNOBS.map((knob: CapabilityKnob): TilingInteractionCapabilities => knob.on),
);

/** Every knob on except `name`. */
export function withKnobOff(name: string): TilingInteractionCapabilities {
  return mergeInteraction(
    CAPABILITY_KNOBS.map(
      (knob: CapabilityKnob): TilingInteractionCapabilities => (knob.name === name ? knob.off : knob.on),
    ),
  );
}
