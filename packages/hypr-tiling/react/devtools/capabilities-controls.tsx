"use client";

import * as React from "react";
import type {
  ResolvedTilingInteractionCapabilities,
  ResolvedTilingKeyChord,
  ResolvedTilingKeyChordModifiers,
  TilingDragMode,
  TilingResizeCapability,
} from "../../engine/types";
import {
  RangeSlider,
  SEGMENT_BUTTON_BASE_CLASS,
  segmentButtonStateClass,
  StyledCheckbox,
} from "./controls";

interface ResizeCapabilityOption {
  value: TilingResizeCapability;
  label: string;
  title: string;
}

const RESIZE_CAPABILITY_OPTIONS: ReadonlyArray<ResizeCapabilityOption> = [
  { value: "both", label: "entire", title: "Resize every divider (width + height)" },
  { value: "horizontal", label: "hor", title: "Resize only width dividers (side-by-side panes, x-axis)" },
  { value: "vertical", label: "ver", title: "Resize only height dividers (stacked panes, y-axis)" },
  { value: "none", label: "none", title: "Disable all divider resizing" },
];

interface DragModeOption {
  value: TilingDragMode;
  label: string;
  title: string;
}

const DRAG_MODE_OPTIONS: ReadonlyArray<DragModeOption> = [
  { value: "live", label: "live", title: "Hyprland-style: the real pane is lifted on pickup and held under the pointer, the others close the gap, and the drop commits once on release (reverts on cancel/Escape)" },
  { value: "preview", label: "preview", title: "Non-committing preview via translucent projected landing overlays (S' / T' / successor); layout tree untouched until drop" },
];

function keyChordModifierPrefix(modifiers: ResolvedTilingKeyChordModifiers): string {
  return [
    modifiers.ctrl ? "Ctrl" : null,
    modifiers.alt ? "Alt" : null,
    modifiers.shift ? "Shift" : null,
    modifiers.meta ? "Meta" : null,
  ]
    .filter((part: string | null): part is string => part != null)
    .join("+");
}

function formatKeyModifiersLabel(modifiers: ResolvedTilingKeyChordModifiers): string {
  const prefix: string = keyChordModifierPrefix(modifiers);
  return prefix.length === 0 ? "(none)" : prefix;
}

function formatKeyCodeLabel(code: string): string {
  if (code === "BracketLeft") return "[";
  if (code === "BracketRight") return "]";
  if (code === "Escape") return "Esc";
  const digitMatch: RegExpExecArray | null = /^Digit([0-9])$/.exec(code);
  return digitMatch != null ? digitMatch[1] : code;
}

function formatKeyChordLabel(chord: ResolvedTilingKeyChord): string {
  const prefix: string = keyChordModifierPrefix(chord);
  const keyLabel: string = formatKeyCodeLabel(chord.code);
  return prefix.length === 0 ? keyLabel : `${prefix}+${keyLabel}`;
}

interface CapabilityCheckboxRowProps {
  label: string;
  title: string;
  checked: boolean;
  disabled?: boolean;
  indented?: boolean;
  onChange: (checked: boolean) => void;
}

function CapabilityCheckboxRow(props: CapabilityCheckboxRowProps): React.ReactElement {
  return (
    <label
      className={`flex items-center gap-2${props.indented ? " pl-5" : ""} font-mono text-[10px] uppercase tracking-[0.14em] text-slate-300`}
      title={props.title}
    >
      <StyledCheckbox disabled={props.disabled} checked={props.checked} onChange={props.onChange} />
      {props.label}
    </label>
  );
}

interface InteractionCapabilitiesCardProps {
  caps: ResolvedTilingInteractionCapabilities;
  setInteractionCapabilities: React.Dispatch<React.SetStateAction<ResolvedTilingInteractionCapabilities>>;
}

export function InteractionCapabilitiesCard({
  caps,
  setInteractionCapabilities,
}: InteractionCapabilitiesCardProps): React.ReactElement {
  const updateCaps = (
    updater: (previous: ResolvedTilingInteractionCapabilities) => ResolvedTilingInteractionCapabilities,
  ): void => setInteractionCapabilities(updater);

  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded-lg border border-cyan-200/25 bg-slate-950/65 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
      <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.13em] text-slate-500">interaction capabilities</div>
      <div className="space-y-2">
        <div>
          <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400" title="Divider resize axis: horizontal = width dividers (side-by-side), vertical = height dividers (stacked)">
            resize dividers
          </div>
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="resize capability">
            {RESIZE_CAPABILITY_OPTIONS.map((option: ResizeCapabilityOption): React.ReactElement => {
              const isActive: boolean = caps.resize === option.value;
              return (
                <button
                  key={`resize-${option.value}`}
                  type="button"
                  aria-pressed={isActive}
                  title={option.title}
                  onClick={(): void => updateCaps((prev) => ({ ...prev, resize: option.value }))}
                  className={`${SEGMENT_BUTTON_BASE_CLASS} px-2 py-1 ${segmentButtonStateClass(isActive)}`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <CapabilityCheckboxRow
          label="show resize handles"
          title="Render split-divider handle chrome between panes. Off hides separator paint/hover affordance but keeps divider hit-targets and resize capability behavior."
          checked={caps.resizeHandlesVisible}
          onChange={(checked) => updateCaps((prev) => ({ ...prev, resizeHandlesVisible: checked }))}
        />
        <CapabilityCheckboxRow
          label="drag rearrange"
          title="Drag-to-rearrange (move / swap / edge-insert). When off, panes are not draggable and no drop overlays activate."
          checked={caps.rearrange}
          onChange={(checked) => updateCaps((prev) => ({ ...prev, rearrange: checked }))}
        />

        <div className="pl-5">
          <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400" title="Drag feedback mode: preview = non-committing projected overlays; live = Hyprland (the real pane lifted and held under the pointer, the others close the gap, commit on release)">
            drag mode
          </div>
          <div className="grid grid-cols-2 gap-1" role="group" aria-label="drag mode">
            {DRAG_MODE_OPTIONS.map((option: DragModeOption): React.ReactElement => {
              const isActive: boolean = caps.dragMode === option.value;
              return (
                <button
                  key={`drag-mode-${option.value}`}
                  type="button"
                  aria-pressed={isActive}
                  disabled={!caps.rearrange}
                  title={option.title}
                  onClick={(): void => updateCaps((prev) => ({ ...prev, dragMode: option.value }))}
                  className={`${SEGMENT_BUTTON_BASE_CLASS} px-2 py-1 ${segmentButtonStateClass(isActive)} ${caps.rearrange ? "" : "opacity-40"}`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <CapabilityCheckboxRow
          indented
          disabled={!caps.rearrange}
          label="touch drag"
          title="Allow touch pointers to start a drag. When off, touch is reserved for tap/scroll and only mouse/pen can drag. The drag FSM runs on Pointer Events, so touch shares the same pickup/drop machinery as mouse."
          checked={caps.touchDrag.enable}
          onChange={(checked) => updateCaps((prev) => ({ ...prev, touchDrag: { ...prev.touchDrag, enable: checked } }))}
        />

        <div className="pl-5">
          <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
            touch long-press: {caps.touchDrag.longPressMs}ms
          </label>
          <RangeSlider
            min={0}
            max={600}
            step={10}
            value={caps.touchDrag.longPressMs}
            disabled={!caps.rearrange || !caps.touchDrag.enable}
            onChange={(value) => updateCaps((prev) => ({ ...prev, touchDrag: { ...prev.touchDrag, longPressMs: value } }))}
            title="How long a finger must be held before a touch press becomes a drag (the tap/scroll-vs-drag disambiguator). A pre-long-press scroll-axis flick releases to the page. Mouse/pen ignore this delay (immediate threshold pickup). 0 = a held touch picks up at once."
            ariaLabel="touch long-press delay in milliseconds"
          />
        </div>

        <CapabilityCheckboxRow
          label="pane focus selection"
          title="Pane focus selection. When off, clicking / focusing a pane does not select it."
          checked={caps.focus}
          onChange={(checked) => updateCaps((prev) => ({ ...prev, focus: checked }))}
        />
        <CapabilityCheckboxRow
          label="maximize (Alt+Enter / Esc)"
          title="Maximize-to-viewport. Adds a per-pane maximize/restore header button and binds Alt+Enter / Esc. Non-destructive render-mode (layout tree untouched)."
          checked={caps.maximize.enable}
          onChange={(checked) => updateCaps((prev) => ({ ...prev, maximize: { ...prev.maximize, enable: checked } }))}
        />
        <CapabilityCheckboxRow
          label="pane switching (Alt+[ / Alt+] / Alt+1..9)"
          title="Tab-like pane switching. Binds Alt+[ / Alt+] cycle and Alt+1..9 jump. When maximized, switching also switches which pane is maximized."
          checked={caps.paneSwitching.enable}
          onChange={(checked) => updateCaps((prev) => ({ ...prev, paneSwitching: { ...prev.paneSwitching, enable: checked } }))}
        />

        <label className="flex flex-col gap-1 pl-5 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-300" title="Render the top-level pane tab strip: always, only while maximized, or never. Cycle/jump shortcuts still work when hidden.">
          <span>tab strip</span>
          <select
            disabled={!caps.paneSwitching.enable}
            value={caps.paneSwitching.showTabStrip === "maximized" ? "maximized" : caps.paneSwitching.showTabStrip ? "true" : "false"}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>): void => {
              const raw: string = event.target.value;
              const showTabStrip: boolean | "maximized" = raw === "maximized" ? "maximized" : raw === "true";
              updateCaps((prev) => ({ ...prev, paneSwitching: { ...prev.paneSwitching, showTabStrip } }));
            }}
            className="w-full min-w-0 max-w-full rounded border border-white/10 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-200"
          >
            <option value="true">always</option>
            <option value="maximized">maximized only</option>
            <option value="false">hidden</option>
          </select>
        </label>

        <CapabilityCheckboxRow
          indented
          disabled={!caps.paneSwitching.enable}
          label="cmd-tab switcher overlay"
          title="macOS Cmd+Tab-style visual switcher overlay while cycling panes with Alt held. Release Alt to commit, Esc to cancel. Cycle/jump shortcuts still work when off (they activate immediately)."
          checked={caps.paneSwitching.showSwitcherOverlay}
          onChange={(checked) => updateCaps((prev) => ({ ...prev, paneSwitching: { ...prev.paneSwitching, showSwitcherOverlay: checked } }))}
        />

        <div className="rounded border border-white/10 bg-slate-950/60 p-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-slate-500">
          <div className="mb-0.5 text-slate-400">keymap</div>
          <div className="grid grid-cols-1 gap-0.5 normal-case tracking-normal">
            <span>maximize: {formatKeyChordLabel(caps.keymap.toggleMaximize)} | restore: {formatKeyChordLabel(caps.keymap.restore)}</span>
            <span>prev: {formatKeyChordLabel(caps.keymap.previousPane)} | next: {formatKeyChordLabel(caps.keymap.nextPane)} | jump: {formatKeyModifiersLabel(caps.keymap.jumpToPane)}+1..9</span>
          </div>
        </div>
      </div>
    </div>
  );
}
