import * as React from "react";
import { createPortal } from "react-dom";
import {
  queryTilingLayout,
  resolveInteractionCapabilities,
  type TilingFocusDirection,
  type TilingGroupNode,
  type TilingKeyChord,
  type TilingKeyBinding,
  type TilingLayoutNode,
  type TilingLayoutQuery,
  type TilingWorkspace,
  type TilingWorkspaceSet,
  type ResolvedTilingInteractionCapabilities,
  type ResolvedTilingKeyChord,
  type ResolvedTilingKeyChordModifiers,
  type ResolvedTilingKeymap,
  type TilingCommand,
  type TilingCommandHandle,
  type TilingInteractionCapabilities,
} from "@n-uf/hypr-tiling";
import { WORKSPACE_KEY_BINDINGS } from "@n-uf/hypr-tiling/engine";
import type { WatchedRef } from "./watched-ref";

// Clickable, context-dependent keyboard-shortcut affordances for the homepage,
// hosted in the page-level bottom bar (`HomeShortcuts`). Each entry dispatches a
// REAL tiling command through the renderer's command handle (the same router the
// keyboard layer uses), and shows its key combo. Every entry is listed, from the
// prerendered HTML on, and is enabled exactly when the handle's `canRun` says its
// command would change something now: the renderer's own answer (capabilities,
// fold, neighbors, groups, workspaces), so this site keeps no reading of its own.
// Until the renderer has mounted its handle (and on the server) every entry is
// disabled. Nothing is added or taken away when an answer changes, so the strip
// never moves (no layout shift at hydration). The strip re-reads on the handle's
// `subscribe`/`version`, and follows the ref to whichever handle it holds now (a
// remounted renderer's, or none). Dogfoods the command API on the homepage.

interface ShortcutEntry {
  readonly id: string;
  readonly label: string;
  readonly combo: string;
  readonly command: TilingCommand;
  /** `canRun`'s answer for `command`: the chip is enabled exactly when it is true. */
  readonly runnable: boolean;
}

interface ShortcutSection {
  readonly id: string;
  readonly heading: string;
  readonly entries: ReadonlyArray<ShortcutEntry>;
}

function keyCodeLabel(code: string): string {
  const direct: Record<string, string> = {
    Enter: "Enter",
    Escape: "Esc",
    BracketLeft: "[",
    BracketRight: "]",
    Backquote: "`",
    ArrowLeft: "\u2190",
    ArrowRight: "\u2192",
    ArrowUp: "\u2191",
    ArrowDown: "\u2193",
    Equal: "+",
    Minus: "-",
    Comma: ",",
    Period: ".",
  };
  if (direct[code] != null) {
    return direct[code];
  }
  if (code.startsWith("Key")) {
    return code.slice(3).toUpperCase();
  }
  if (code.startsWith("Digit")) {
    return code.slice(5);
  }
  return code;
}

function modifierPrefix(modifiers: ResolvedTilingKeyChordModifiers): string {
  const tokens: Array<string> = [];
  if (modifiers.ctrl) {
    tokens.push("Ctrl");
  }
  if (modifiers.meta) {
    tokens.push("Meta");
  }
  if (modifiers.alt) {
    tokens.push("Alt");
  }
  if (modifiers.shift) {
    tokens.push("Shift");
  }
  return tokens.join("+");
}

function formatChord(chord: ResolvedTilingKeyChord): string {
  const prefix: string = modifierPrefix(chord);
  const key: string = keyCodeLabel(chord.code);
  return prefix.length === 0 ? key : `${prefix}+${key}`;
}

function resolveChord(chord: TilingKeyChord): ResolvedTilingKeyChord {
  return {
    code: chord.code,
    alt: chord.alt ?? false,
    ctrl: chord.ctrl ?? false,
    meta: chord.meta ?? false,
    shift: chord.shift ?? false,
  };
}

function workspaceBindingLabel(
  command: TilingCommand,
  workspaces: ReadonlyArray<TilingWorkspace>,
): string | null {
  if (command.kind === "cycle-workspace") {
    return command.direction === "previous"
      ? "Previous workspace"
      : "Next workspace";
  }
  if (command.kind === "switch-workspace" && "index" in command) {
    const seated: TilingWorkspace | undefined = workspaces[command.index - 1];
    return seated?.name ?? `Workspace ${command.index}`;
  }
  if (command.kind === "move-leaf-to-workspace" && "direction" in command) {
    return command.direction === "previous"
      ? "Move pane to previous workspace"
      : "Move pane to next workspace";
  }
  return null;
}

/** The strip's sections, every entry listed and marked runnable where `canRun` says its command would change something now. */
export function buildSections(args: {
  layout: TilingLayoutNode | null;
  workspaceSet: TilingWorkspaceSet;
  /** The most workspaces the page can hold. */
  maxWorkspaces: number;
  focusedLeafId: string | null;
  keymap: ResolvedTilingKeymap;
  canRun: (command: TilingCommand) => boolean;
}): ReadonlyArray<ShortcutSection> {
  const { layout, workspaceSet, maxWorkspaces, focusedLeafId, keymap, canRun } =
    args;
  // Labels only: the layout says which way a toggle reads ("Group" or
  // "Ungroup", "Master" or "Dwindle"). Whether an entry is enabled is `canRun`'s.
  const query: TilingLayoutQuery | null =
    layout == null ? null : queryTilingLayout(layout);
  const groups: ReadonlyArray<TilingGroupNode> = query?.groups ?? [];
  const focusedGroup: TilingGroupNode | undefined =
    focusedLeafId == null
      ? undefined
      : groups.find((group: TilingGroupNode): boolean =>
          group.members.some((member): boolean => member.id === focusedLeafId),
        );
  const isFocusedGrouped: boolean =
    focusedGroup != null && focusedGroup.members.length > 1;
  const isMasterActive: boolean = query?.hasMasterSplit ?? false;

  const entry = (
    id: string,
    label: string,
    chord: ResolvedTilingKeyChord,
    command: TilingCommand,
  ): ShortcutEntry => ({
    id,
    label,
    combo: formatChord(chord),
    command,
    runnable: canRun(command),
  });
  const directionEntry = (
    direction: TilingFocusDirection,
    chord: ResolvedTilingKeyChord,
  ): ShortcutEntry =>
    entry(`focus-${direction}`, `Focus ${direction}`, chord, {
      kind: "focus-direction",
      direction,
    });

  const focusSection: ShortcutSection = {
    id: "focus",
    heading: "focus",
    entries: [
      entry("focus-previous", "Previous pane", keymap.previousPane, {
        kind: "focus-cycle",
        direction: "previous",
      }),
      entry("focus-next", "Next pane", keymap.nextPane, {
        kind: "focus-cycle",
        direction: "next",
      }),
      entry("focus-current-or-last", "Last pane", keymap.focusCurrentOrLast, {
        kind: "focus-current-or-last",
      }),
      directionEntry("left", keymap.focusLeft),
      directionEntry("down", keymap.focusDown),
      directionEntry("up", keymap.focusUp),
      directionEntry("right", keymap.focusRight),
    ],
  };

  const windowSection: ShortcutSection = {
    id: "window",
    heading: "window",
    entries: [
      // `maximize`, not the key's `toggle-maximize`: a chip that only
      // maximizes runs nothing (and hides) once the pane is maximized.
      entry("maximize", "Maximize pane", keymap.toggleMaximize, {
        kind: "maximize",
      }),
      entry("restore", "Restore pane", keymap.restore, { kind: "restore" }),
      entry("move-mode", "Move pane", keymap.enterMoveMode, {
        kind: "enter-move-mode",
      }),
    ],
  };

  const layoutSection: ShortcutSection = {
    id: "layout",
    heading: "layout",
    entries: [
      entry(
        "cycle-layout-mode",
        isMasterActive ? "Dwindle layout" : "Master layout",
        keymap.cycleLayoutMode,
        { kind: "cycle-layout-mode" },
      ),
      entry("master-orientation", "Master side", keymap.cycleMasterOrientation, {
        kind: "cycle-master-orientation",
      }),
      entry("master-count-inc", "Master +1", keymap.incrementMasterCount, {
        kind: "adjust-master-count",
        delta: 1,
      }),
      entry("master-count-dec", "Master \u22121", keymap.decrementMasterCount, {
        kind: "adjust-master-count",
        delta: -1,
      }),
      entry("master-ratio-inc", "Wider master", keymap.incrementMasterRatio, {
        kind: "adjust-master-ratio",
        delta: 0.05,
      }),
      entry("master-ratio-dec", "Narrower master", keymap.decrementMasterRatio, {
        kind: "adjust-master-ratio",
        delta: -0.05,
      }),
    ],
  };

  const groupSection: ShortcutSection = {
    id: "group",
    heading: "group",
    entries: [
      entry(
        "toggle-group",
        isFocusedGrouped ? "Ungroup pane" : "Group pane",
        keymap.toggleGroup,
        { kind: "toggle-group" },
      ),
      entry("group-tab-next", "Next tab", keymap.groupTabNext, {
        kind: "group-tab-cycle",
        direction: "next",
      }),
      entry("group-tab-previous", "Previous tab", keymap.groupTabPrevious, {
        kind: "group-tab-cycle",
        direction: "previous",
      }),
    ],
  };

  const workspaces: ReadonlyArray<TilingWorkspace> = workspaceSet.workspaces;
  const workspaceSection: ShortcutSection = {
    id: "workspace",
    heading: "workspace",
    // A key that switches to a workspace the page can never hold is no command
    // of this page, so it is not listed; every other entry is, runnable or not.
    // The cap, not the set's length: a workspace added later (a saved set read
    // after the first paint, a new tab) adds no chip, so the strip never moves.
    entries: WORKSPACE_KEY_BINDINGS.filter(
      (binding: TilingKeyBinding): boolean =>
        binding.command.kind !== "switch-workspace" ||
        !("index" in binding.command) ||
        binding.command.index <= maxWorkspaces,
    ).map(
      (binding: TilingKeyBinding, index: number): ShortcutEntry =>
        entry(
          `workspace-${index}`,
          workspaceBindingLabel(binding.command, workspaces) ??
            binding.command.kind,
          resolveChord(binding.chord),
          binding.command,
        ),
    ),
  };

  return [
    workspaceSection,
    focusSection,
    windowSection,
    layoutSection,
    groupSection,
  ];
}

// Which homepage skin the shortcut strip presents in. Kept generic (a small
// token lookup) so the interactive command affordances re-skin in lockstep with
// the rest of the page — dark/amber for Mosaic, ink on paper for Editorial, and
// grey keycap chips for Canvas.
type ShortcutSkin = "mosaic" | "editorial" | "canvas";

// Compact chip tokens for the page-level bottom bar. The shortcut affordances
// live in the bottom bar (not a standalone pane), so these are sized for a
// dense single-row strip: small section labels, tight keycap chips, per-skin
// color language matching the rest of the chrome. Each chip is a SINGLE clean
// keycap button — one border, one background, one radius — that is itself
// clickable (no border-inside-a-border); the `kbd` token is purely typographic
// keycap text carried inside that one frame. The descriptive label lives in a
// lightweight custom hover `tooltip` (fast, ~60ms — NOT the slow native `title`
// attribute), rendered through a portal so no `overflow` ancestor can clip it;
// its tokens carry ONLY per-skin visual styling (position is applied inline).
interface ShortcutBarTokens {
  readonly sectionLabel: string;
  readonly button: string;
  readonly buttonDisabled: string;
  readonly kbd: string;
  readonly tooltip: string;
  readonly divider: string;
}

const SHORTCUT_BAR_SKIN: Record<ShortcutSkin, ShortcutBarTokens> = {
  mosaic: {
    sectionLabel:
      "shrink-0 font-mono text-[9px] uppercase tracking-[0.22em] text-stone-600",
    button:
      "relative inline-flex shrink-0 items-center rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-1 font-mono text-[9px] leading-none text-stone-300 transition-[transform,border-color,background-color,color] duration-150 hover:-translate-y-px hover:border-amber-300/45 hover:bg-amber-300/[0.08] hover:text-amber-100 active:translate-y-0",
    buttonDisabled:
      "relative inline-flex shrink-0 items-center rounded border border-white/[0.04] bg-transparent px-1.5 py-1 font-mono text-[9px] leading-none text-stone-600",
    kbd: "font-mono leading-none",
    tooltip:
      "pointer-events-none whitespace-nowrap rounded border border-amber-300/25 bg-[#1c1e22] px-2 py-1 font-mono text-[10px] normal-case tracking-[0.02em] text-stone-100 shadow-[0_10px_28px_-18px_rgba(0,0,0,0.9)]",
    divider: "h-3.5 w-px shrink-0 bg-white/10",
  },
  editorial: {
    sectionLabel:
      "shrink-0 font-mono text-[9px] uppercase tracking-[0.24em] text-[#a89c83]",
    button:
      "relative inline-flex shrink-0 items-center rounded-[3px] border border-[#ddd4bf] bg-[#efe8d6] px-1.5 py-1 font-mono text-[9px] leading-none text-[#6b6250] transition-[transform,border-color,background-color,color] duration-150 hover:-translate-y-px hover:border-[#241f17]/45 hover:bg-[#f4eedb] hover:text-[#241f17] active:translate-y-0",
    buttonDisabled:
      "relative inline-flex shrink-0 items-center rounded-[3px] border border-[#e6ddc9] bg-transparent px-1.5 py-1 font-mono text-[9px] leading-none text-[#c9bd9f]",
    kbd: "font-mono leading-none",
    tooltip:
      "pointer-events-none whitespace-nowrap rounded-[2px] border border-[#d7ccb2] bg-[#fbf9f2] px-2 py-1 font-mono text-[10px] normal-case tracking-[0.02em] text-[#241f17] shadow-[0_10px_28px_-20px_rgba(36,31,23,0.6)]",
    divider: "h-3.5 w-px shrink-0 bg-[#d7ccb2]",
  },
  canvas: {
    sectionLabel:
      "shrink-0 font-mono text-[9px] uppercase tracking-[0.24em] text-slate-400",
    button:
      "relative inline-flex shrink-0 items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[9px] leading-none text-slate-500 shadow-[0_1px_0_rgba(15,23,42,0.04)] transition-[transform,border-color,background-color,color] duration-150 hover:-translate-y-px hover:border-slate-300 hover:bg-white hover:text-slate-700 active:translate-y-0",
    buttonDisabled:
      "relative inline-flex shrink-0 items-center rounded border border-slate-100 bg-transparent px-1.5 py-1 font-mono text-[9px] leading-none text-slate-300",
    kbd: "font-mono leading-none",
    tooltip:
      "pointer-events-none whitespace-nowrap rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[10px] normal-case tracking-[0.02em] text-slate-700 shadow-[0_10px_28px_-20px_rgba(15,23,42,0.4)]",
    divider: "h-3.5 w-px shrink-0 bg-slate-200",
  },
};

// The hovered chip's anchor rect, captured at reveal time. The tooltip is
// positioned against these viewport coordinates (`position: fixed`), so it is
// laid out relative to the viewport — never relative to the scrollable shortcut
// row — which is the whole point of the portal (see below).
interface TooltipAnchor {
  readonly centerX: number;
  readonly top: number;
}

const TOOLTIP_EDGE_MARGIN: number = 8;
const TOOLTIP_GAP_PX: number = 6;

// The reveal delay. Kept fast (~60ms, well inside the ~0–75ms target) so the
// tooltip feels near-instant — deliberately NOT the native `title` attribute,
// whose show-delay is browser-fixed and slow.
const TOOLTIP_REVEAL_MS: number = 60;

// A single shortcut chip: a SINGLE clean keycap button (one border/background/
// radius) whose only content is its key-binding keycap. Its descriptive label
// is revealed in a FAST custom hover tooltip.
//
// Why the tooltip is portaled: the shortcut row is a horizontally-scrollable
// container (`overflow-x-auto`), and `overflow-x-auto` establishes an
// overflow-clip context on BOTH axes — so an absolutely-positioned descendant
// tooltip drawn above the chip (`bottom-full`) was clipped by that scroll
// container (and by the bottom bar's own bounds) and never became visible. The
// fix renders the tooltip through `createPortal` to `document.body`, positioned
// with `position: fixed` against the hovered chip's `getBoundingClientRect()`
// and a high z-index, so structurally NO `overflow` ancestor can clip it. It is
// horizontally clamped to the viewport so it is never cut off at an edge.
//
// Hover AND keyboard-focus both reveal it (a11y); the label also stays on the
// button's `aria-label` so the chip is never label-less to a screenreader. The
// tooltip only exists post-hydration (hover/focus state starts null), so it
// carries no prerendered markup. A chip whose command would change nothing now
// is disabled, in the same box (its tokens differ in colour only).
function ShortcutChip({
  entry,
  tokens,
  onActivate,
}: {
  entry: ShortcutEntry;
  tokens: ShortcutBarTokens;
  onActivate: (command: TilingCommand) => void;
}): React.ReactElement {
  const [anchor, setAnchor] = React.useState<TooltipAnchor | null>(null);
  const buttonRef = React.useRef<HTMLButtonElement | null>(null);
  const tooltipRef = React.useRef<HTMLSpanElement | null>(null);
  const timerRef = React.useRef<number | null>(null);

  const clearTimer = React.useCallback((): void => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const reveal = React.useCallback((): void => {
    clearTimer();
    timerRef.current = window.setTimeout((): void => {
      const element: HTMLButtonElement | null = buttonRef.current;
      if (element == null) {
        return;
      }
      const rect: DOMRect = element.getBoundingClientRect();
      setAnchor({ centerX: rect.left + rect.width / 2, top: rect.top });
    }, TOOLTIP_REVEAL_MS);
  }, [clearTimer]);

  const hide = React.useCallback((): void => {
    clearTimer();
    setAnchor(null);
  }, [clearTimer]);

  React.useEffect((): (() => void) => clearTimer, [clearTimer]);

  // After the tooltip mounts, clamp it horizontally so it never runs off a
  // viewport edge: measure its rendered width and pull its center back inside
  // `[margin + halfWidth, viewportWidth - margin - halfWidth]`. Done in a layout
  // effect (pre-paint) so there is no visible jump.
  React.useLayoutEffect((): void => {
    const tooltip: HTMLSpanElement | null = tooltipRef.current;
    if (tooltip == null || anchor == null) {
      return;
    }
    const half: number = tooltip.getBoundingClientRect().width / 2;
    const min: number = TOOLTIP_EDGE_MARGIN + half;
    const max: number = window.innerWidth - TOOLTIP_EDGE_MARGIN - half;
    const clampedX: number = Math.min(Math.max(anchor.centerX, min), max);
    tooltip.style.left = `${clampedX}px`;
  }, [anchor]);

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={`${entry.label} (${entry.combo})`}
      disabled={!entry.runnable}
      onClick={(): void => onActivate(entry.command)}
      onMouseEnter={reveal}
      onMouseLeave={hide}
      onFocus={reveal}
      onBlur={hide}
      className={entry.runnable ? tokens.button : tokens.buttonDisabled}
    >
      <kbd className={tokens.kbd}>{entry.combo}</kbd>
      {anchor != null
        ? createPortal(
            <span
              ref={tooltipRef}
              role="tooltip"
              className={tokens.tooltip}
              style={{
                position: "fixed",
                left: anchor.centerX,
                top: anchor.top - TOOLTIP_GAP_PX,
                transform: "translate(-50%, -100%)",
                zIndex: 60,
              }}
            >
              {entry.label}
            </span>,
            document.body,
          )
        : null}
    </button>
  );
}

const RESET_WORKSPACE: TilingCommand = { kind: "reset-workspace" };
const RESET_ALL: TilingCommand = { kind: "reset-workspaces" };

// The keyboard-shortcut strip hosted in the page-level bottom bar. It dogfoods
// the same context-dependent command affordances the old standalone controls
// pane carried — every shortcut is listed, enabled only when it is actionable
// right now, each dispatching a REAL typed tiling command — laid out as a dense,
// horizontally scrollable single row of keycap chips grouped by section.
function ResetCommandChip({
  tokens,
  label,
  command,
  disabled,
  onDispatch,
}: {
  tokens: ShortcutBarTokens;
  label: string;
  command: TilingCommand;
  disabled: boolean;
  onDispatch: (command: TilingCommand) => void;
}): React.ReactElement {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={(): void => {
        onDispatch(command);
      }}
      className={disabled ? tokens.buttonDisabled : tokens.button}
    >
      <span className={tokens.kbd}>{label}</span>
    </button>
  );
}

/** The reading while no handle is mounted (and on the server): every `canRun` reads `false`. */
const NO_COMMAND_HANDLE: string = "none";

// A number per handle object, so two handles that read the same `version`
// still give two readings.
const handleNumbers: WeakMap<TilingCommandHandle, number> = new WeakMap();
let nextHandleNumber: number = 0;

function readingOf(handle: TilingCommandHandle | null): string {
  if (handle == null) {
    return NO_COMMAND_HANDLE;
  }
  let number: number | undefined = handleNumbers.get(handle);
  if (number === undefined) {
    nextHandleNumber += 1;
    number = nextHandleNumber;
    handleNumbers.set(handle, number);
  }
  return `${number}:${handle.version()}`;
}

/**
 * Which handle the ref holds and its `version`, re-read whenever the handle's
 * `subscribe` listeners are told and whenever the ref gets another handle (or
 * none): a component that asks `canRun` while rendering re-renders exactly when
 * an answer may have changed. It listens to the handle the ref holds now, never
 * to one it held before. `NO_COMMAND_HANDLE` until the renderer has mounted its
 * handle (and on the server).
 */
function useCommandReading(
  handleRef: WatchedRef<TilingCommandHandle | null>,
): string {
  const subscribe = React.useCallback(
    (onChange: () => void): (() => void) => {
      let bound: TilingCommandHandle | null = null;
      let unbind: () => void = (): void => undefined;
      const bind = (): void => {
        const handle: TilingCommandHandle | null = handleRef.current;
        if (handle === bound) {
          return;
        }
        unbind();
        bound = handle;
        unbind = handle?.subscribe(onChange) ?? ((): void => undefined);
        onChange();
      };
      bind();
      const unwatch: () => void = handleRef.watch(bind);
      return (): void => {
        unwatch();
        unbind();
      };
    },
    [handleRef],
  );
  const read = React.useCallback(
    (): string => readingOf(handleRef.current),
    [handleRef],
  );
  return React.useSyncExternalStore(subscribe, read, (): string => NO_COMMAND_HANDLE);
}

export function HomeShortcuts({
  commandHandleRef,
  layout,
  workspaceSet,
  maxWorkspaces,
  focusedLeafId,
  interaction,
  skin,
  onResetCommand,
}: {
  commandHandleRef: WatchedRef<TilingCommandHandle | null>;
  layout: TilingLayoutNode | null;
  workspaceSet: TilingWorkspaceSet;
  /** The most workspaces the page can hold: one switch key is listed for each. */
  maxWorkspaces: number;
  focusedLeafId: string | null;
  interaction?: TilingInteractionCapabilities;
  skin: ShortcutSkin;
  onResetCommand: (scope: "workspace" | "all") => void;
}): React.ReactElement {
  const tokens: ShortcutBarTokens = SHORTCUT_BAR_SKIN[skin];
  const capabilities: ResolvedTilingInteractionCapabilities = React.useMemo(
    (): ResolvedTilingInteractionCapabilities =>
      resolveInteractionCapabilities(interaction),
    [interaction],
  );
  const commandReading: string = useCommandReading(commandHandleRef);
  const canRun = React.useCallback(
    (command: TilingCommand): boolean =>
      commandReading !== NO_COMMAND_HANDLE &&
      (commandHandleRef.current?.canRun(command) ?? false),
    // `commandReading` is the read: a new reading is a new answer.
    [commandHandleRef, commandReading],
  );
  const sections: ReadonlyArray<ShortcutSection> = React.useMemo(
    (): ReadonlyArray<ShortcutSection> =>
      // eslint-disable-next-line react-hooks/refs -- canRun asks the command handle, an external store; `commandReading` re-runs this when an answer changes
      buildSections({
        // Labels only; which entries are enabled is `canRun`'s.
        layout,
        workspaceSet,
        maxWorkspaces,
        focusedLeafId,
        keymap: capabilities.keymap,
        canRun,
      }),
    [layout, workspaceSet, maxWorkspaces, focusedLeafId, capabilities, canRun],
  );

  const dispatch = React.useCallback(
    (command: TilingCommand): void => {
      commandHandleRef.current?.dispatch(command);
      if (command.kind === "reset-workspace") {
        onResetCommand("workspace");
      }
      if (command.kind === "reset-workspaces") {
        onResetCommand("all");
      }
    },
    [commandHandleRef, onResetCommand],
  );

  return (
    <div
      role="group"
      aria-label="keyboard shortcuts"
      className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <ResetCommandChip
        tokens={tokens}
        label="Reset workspace"
        command={RESET_WORKSPACE}
        // eslint-disable-next-line react-hooks/refs -- canRun asks the command handle, an external store; `commandReading` re-renders when an answer changes
        disabled={!canRun(RESET_WORKSPACE)}
        onDispatch={dispatch}
      />
      <ResetCommandChip
        tokens={tokens}
        label="Reset all"
        command={RESET_ALL}
        // eslint-disable-next-line react-hooks/refs -- canRun asks the command handle, an external store; `commandReading` re-renders when an answer changes
        disabled={!canRun(RESET_ALL)}
        onDispatch={dispatch}
      />
      {sections.map(
        (section: ShortcutSection): React.ReactElement => (
          <React.Fragment key={section.id}>
            <span aria-hidden className={tokens.divider} />
            <span className={tokens.sectionLabel}>{section.heading}</span>
            {section.entries.map(
              (entry: ShortcutEntry): React.ReactElement => (
                <ShortcutChip
                  key={entry.id}
                  entry={entry}
                  tokens={tokens}
                  onActivate={dispatch}
                />
              ),
            )}
          </React.Fragment>
        ),
      )}
    </div>
  );
}
