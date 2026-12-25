"use client";

import * as React from "react";
import type { TilingObservabilityColorEnableConfig } from "../../engine/types";
import { useMountedStyles } from "../mounted-styles";
import { CHECKBOX_SHEETS } from "./control-styles";

interface GroupToggleOption {
  value: boolean;
  label: string;
}

const GROUP_TOGGLE_OPTIONS: ReadonlyArray<GroupToggleOption> = [
  { value: false, label: "off" },
  { value: true, label: "on" },
];

export const SEGMENT_BUTTON_BASE_CLASS: string =
  "rounded border font-mono text-[10px] uppercase tracking-[0.1em] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/55 focus-visible:ring-offset-1 focus-visible:ring-offset-slate-950 motion-reduce:transition-none";

export function segmentButtonStateClass(isActive: boolean): string {
  return isActive
    ? "border-cyan-300/70 bg-cyan-500/20 text-cyan-100"
    : "border-white/10 bg-slate-950 text-slate-400 hover:border-white/25";
}

interface SegmentedToggleProps {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  ariaLabel: string;
  offTitle: string;
  onTitle: string;
}

/** Two-button segmented off/on control for group headers and live status visibility. */
function SegmentedToggle(props: SegmentedToggleProps): React.ReactElement {
  return (
    <div className="grid grid-cols-2 gap-1" role="group" aria-label={props.ariaLabel}>
      {GROUP_TOGGLE_OPTIONS.map((option: GroupToggleOption): React.ReactElement => {
        const isActive: boolean = props.enabled === option.value;
        return (
          <button
            key={`${props.ariaLabel}-${option.label}`}
            type="button"
            aria-pressed={isActive}
            title={option.value ? props.onTitle : props.offTitle}
            onClick={(): void => props.onEnabledChange(option.value)}
            className={`${SEGMENT_BUTTON_BASE_CLASS} px-2 py-0.5 ${segmentButtonStateClass(isActive)}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

interface StickyPinToggleProps {
  sticky: boolean;
  onStickyChange: (sticky: boolean) => void;
  ariaLabel: string;
}

/** Per-group "pin" toggle hoisting the group above the scroll area. */
export function StickyPinToggle(props: StickyPinToggleProps): React.ReactElement {
  return (
    <button
      type="button"
      aria-pressed={props.sticky}
      aria-label={props.ariaLabel}
      title="Pin this section above the scroll area so it stays visible (sticky). Off by default; toggles independently of on/off."
      onClick={(): void => props.onStickyChange(!props.sticky)}
      className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/55 focus-visible:ring-offset-1 focus-visible:ring-offset-slate-950 motion-reduce:transition-none ${
        props.sticky
          ? "border-amber-300/70 bg-amber-500/20 text-amber-100"
          : "border-white/10 bg-slate-950 text-slate-400 hover:border-white/25"
      }`}
    >
      pin
    </button>
  );
}

interface GroupToggleHeaderProps {
  label: string;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  sticky: boolean;
  onStickyChange: (sticky: boolean) => void;
  ariaLabel: string;
  offTitle: string;
  onTitle: string;
}

/** Flat caps-header row for a control group with pin and off/on controls. */
export function GroupToggleHeader(props: GroupToggleHeaderProps): React.ReactElement {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0 flex-1 truncate font-mono text-[10px] uppercase tracking-[0.13em] text-slate-500">
        {props.label}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <StickyPinToggle
          sticky={props.sticky}
          onStickyChange={props.onStickyChange}
          ariaLabel={`${props.ariaLabel} sticky`}
        />
        <SegmentedToggle
          enabled={props.enabled}
          onEnabledChange={props.onEnabledChange}
          ariaLabel={props.ariaLabel}
          offTitle={props.offTitle}
          onTitle={props.onTitle}
        />
      </div>
    </div>
  );
}

interface StyledCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
}

/** Styled checkbox sharing the panel's cyan accent via a scoped sheet, on the page once however many there are. */
export function StyledCheckbox(props: StyledCheckboxProps): React.ReactElement {
  const boxRef = React.useRef<HTMLSpanElement | null>(null);
  useMountedStyles(boxRef, CHECKBOX_SHEETS);
  return (
    <span ref={boxRef} className="hpt-checkbox-box">
      <input
        type="checkbox"
        className="hpt-checkbox"
        checked={props.checked}
        disabled={props.disabled}
        title={props.title}
        aria-label={props.ariaLabel}
        onChange={(event: React.ChangeEvent<HTMLInputElement>): void => props.onChange(event.target.checked)}
      />
      <svg className="hpt-checkbox-tick" viewBox="0 0 16 16" aria-hidden="true">
        <path
          d="M3.5 8.5l3 3 6-7"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

interface RangeFillStyle extends React.CSSProperties {
  "--hypr-range-fill": string;
}

interface RangeSliderProps {
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
}

/** Styled range slider exposing `--hypr-range-fill` for WebKit track fill. */
export function RangeSlider(props: RangeSliderProps): React.ReactElement {
  const span: number = props.max - props.min;
  const ratio: number = span <= 0 ? 0 : (props.value - props.min) / span;
  const clamped: number = Math.min(1, Math.max(0, ratio));
  const fillStyle: RangeFillStyle = { "--hypr-range-fill": `${clamped * 100}%` };
  return (
    <input
      type="range"
      min={props.min}
      max={props.max}
      step={props.step}
      value={props.value}
      disabled={props.disabled}
      title={props.title}
      aria-label={props.ariaLabel}
      style={fillStyle}
      onChange={(event: React.ChangeEvent<HTMLInputElement>): void => props.onChange(Number(event.target.value))}
      className="hypr-range w-full"
    />
  );
}

interface SubjectColorRowProps {
  label: string;
  enabled: boolean;
  color: string;
  onEnabledChange: (enabled: boolean) => void;
  onColorChange: (color: string) => void;
}

export function SubjectColorRow(props: SubjectColorRowProps): React.ReactElement {
  return (
    <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-300">
      <label className="flex min-w-0 flex-1 items-center gap-2">
        <StyledCheckbox
          checked={props.enabled}
          onChange={props.onEnabledChange}
          title={`Enable ${props.label} overlay`}
        />
        <span className="truncate">{props.label}</span>
      </label>
      <input
        type="color"
        value={props.color}
        disabled={!props.enabled}
        onChange={(event: React.ChangeEvent<HTMLInputElement>): void =>
          props.onColorChange(event.target.value)}
        className="h-7 w-12 shrink-0 rounded border border-white/15 bg-slate-950 disabled:opacity-40"
      />
    </div>
  );
}

export function hasEnabledProjectedFill(enables: TilingObservabilityColorEnableConfig): boolean {
  return enables.projectedSourceFillEnabled
    || enables.projectedTargetFillEnabled
    || enables.projectedSuccessorFillEnabled;
}
