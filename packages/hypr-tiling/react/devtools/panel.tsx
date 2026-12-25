"use client";

import * as React from "react";
import type {
  TilingObservabilityColorConfig,
  TilingObservabilityColorEnableConfig,
} from "../../engine/types";
import { usePrefersReducedMotion } from "../tiling-renderer";
import { RANGE_SLIDER_STYLE } from "./control-styles";
import {
  SEGMENT_BUTTON_BASE_CLASS,
  segmentButtonStateClass,
  StickyPinToggle,
} from "./controls";
import { LiveStatusReadout } from "./hit-log";
import { DiagnosticsSection } from "./ledger";
import {
  AnimationGroup,
  DropIntentDebugGroup,
  HitZoneGeometryGroup,
  HitZoneOverlaysGroup,
  PreviewOverlaysGroup,
  SubjectColorsGroup,
} from "./overlay-controls";
import { PrimaryControlsSection } from "./primary-controls";
import { CONTROL_PANE_WIDTH_PX, type TilingObservabilityPanelProps } from "./types";

interface LiveStatusVisibilityOption {
  value: boolean;
  label: string;
  title: string;
}

const LIVE_STATUS_VISIBILITY_OPTIONS: ReadonlyArray<LiveStatusVisibilityOption> = [
  { value: false, label: "off", title: "Hide the live status readout (default)" },
  { value: true, label: "on", title: "Show the live status readout (mode / drag mode / lifted / source / target / intent / validity / telemetry / blocked reason)" },
];

export function TilingObservabilityPanel(props: TilingObservabilityPanelProps): React.ReactElement {
  const prefersReducedMotion: boolean = usePrefersReducedMotion();
  const { setObservabilityColors, setObservabilityColorEnables } = props;
  const updateObservabilityColor = React.useCallback(
    (field: keyof TilingObservabilityColorConfig, value: string): void => {
      setObservabilityColors((previous: TilingObservabilityColorConfig): TilingObservabilityColorConfig => ({
        ...previous,
        [field]: value,
      }));
    },
    [setObservabilityColors],
  );
  const updateObservabilityColorEnable = React.useCallback(
    (field: keyof TilingObservabilityColorEnableConfig, value: boolean): void => {
      setObservabilityColorEnables(
        (previous: TilingObservabilityColorEnableConfig): TilingObservabilityColorEnableConfig => ({
          ...previous,
          [field]: value,
        }),
      );
    },
    [setObservabilityColorEnables],
  );

  const liveStatusReadout: React.ReactElement = (
    <LiveStatusReadout
      interactionCapabilities={props.interactionCapabilities}
      liveDropIntent={props.liveDropIntent}
      liveHitLog={props.liveHitLog}
    />
  );
  const previewOverlaysGroup: React.ReactElement = <PreviewOverlaysGroup {...props} />;
  const subjectColorsGroup: React.ReactElement = (
    <SubjectColorsGroup
      {...props}
      updateObservabilityColor={updateObservabilityColor}
      updateObservabilityColorEnable={updateObservabilityColorEnable}
    />
  );
  const dropIntentDebugGroup: React.ReactElement = <DropIntentDebugGroup {...props} />;
  const hitZoneOverlaysGroup: React.ReactElement = (
    <HitZoneOverlaysGroup {...props} updateObservabilityColor={updateObservabilityColor} />
  );
  const hitZoneGeometryGroup: React.ReactElement = <HitZoneGeometryGroup {...props} />;
  const animationGroup: React.ReactElement = (
    <AnimationGroup {...props} prefersReducedMotion={prefersReducedMotion} />
  );

  const isLiveStatusPinned: boolean = props.showLiveStatus && props.liveStatusSticky;
  const anyGroupPinned: boolean =
    isLiveStatusPinned
    || props.previewOverlaysSticky
    || props.subjectColorsSticky
    || props.dropIntentDebugSticky
    || props.hitZoneOverlaysSticky
    || props.hitZoneGeometrySticky
    || props.animationControlsSticky;

  return (
    <aside
      className="hypr-range-scope h-full min-h-0 shrink-0 overflow-hidden rounded-xl border border-cyan-100/20 bg-[linear-gradient(180deg,rgba(15,23,42,0.84),rgba(2,6,23,0.94))] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_0_22px_rgba(34,211,238,0.12)] backdrop-blur"
      style={{
        width: CONTROL_PANE_WIDTH_PX,
        minWidth: CONTROL_PANE_WIDTH_PX,
        maxWidth: CONTROL_PANE_WIDTH_PX,
      }}
    >
      <style>{RANGE_SLIDER_STYLE}</style>
      <div className="flex h-full min-h-0 min-w-0 max-w-full flex-col overflow-hidden">
        <section className="shrink-0 min-w-0 max-w-full overflow-hidden rounded-lg border border-cyan-100/20 bg-slate-900/80 p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <div className="flex items-center justify-between gap-2">
            <div
              className="min-w-0 flex-1 truncate font-mono text-[10px] uppercase tracking-[0.13em] text-slate-400"
              title="Show or hide the live status readout. Hidden by default so it is opt-in rather than always pinned to the top of the pane. Pin keeps it above the scroll area when shown."
            >
              live status panel
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <StickyPinToggle
                sticky={props.liveStatusSticky}
                onStickyChange={props.setLiveStatusSticky}
                ariaLabel="live status panel sticky"
              />
              <div className="grid grid-cols-2 gap-1" role="group" aria-label="live status panel visibility">
                {LIVE_STATUS_VISIBILITY_OPTIONS.map((option: LiveStatusVisibilityOption): React.ReactElement => {
                  const isActive: boolean = props.showLiveStatus === option.value;
                  return (
                    <button
                      key={`live-status-${option.label}`}
                      type="button"
                      aria-pressed={isActive}
                      title={option.title}
                      onClick={(): void => props.setShowLiveStatus(option.value)}
                      className={`${SEGMENT_BUTTON_BASE_CLASS} px-2 py-0.5 ${segmentButtonStateClass(isActive)}`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {anyGroupPinned ? (
          <div className="mt-3 shrink-0 min-w-0 max-w-full space-y-3 overflow-hidden">
            {isLiveStatusPinned ? liveStatusReadout : null}
            {props.animationControlsSticky ? animationGroup : null}
            {props.previewOverlaysSticky ? previewOverlaysGroup : null}
            {props.subjectColorsSticky ? subjectColorsGroup : null}
            {props.dropIntentDebugSticky ? dropIntentDebugGroup : null}
            {props.hitZoneOverlaysSticky ? hitZoneOverlaysGroup : null}
            {props.hitZoneGeometrySticky ? hitZoneGeometryGroup : null}
          </div>
        ) : null}

        <div className="mt-3 min-h-0 min-w-0 max-w-full flex-1 space-y-3 overflow-y-auto overflow-x-hidden pr-1">
          {props.showLiveStatus && !props.liveStatusSticky ? liveStatusReadout : null}
          {props.animationControlsSticky ? null : animationGroup}

          <PrimaryControlsSection
            panelProps={props}
            overlayGroups={
              <>
                {props.previewOverlaysSticky ? null : previewOverlaysGroup}
                {props.subjectColorsSticky ? null : subjectColorsGroup}
                {props.dropIntentDebugSticky ? null : dropIntentDebugGroup}
                {props.hitZoneOverlaysSticky ? null : hitZoneOverlaysGroup}
                {props.hitZoneGeometrySticky ? null : hitZoneGeometryGroup}
              </>
            }
          />

          <DiagnosticsSection {...props} />
        </div>
      </div>
    </aside>
  );
}
