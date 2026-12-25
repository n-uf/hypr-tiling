"use client";

import * as React from "react";
import type {
  ResolvedTilingInteractionCapabilities,
  TilingObservabilityColorConfig,
  TilingObservabilityColorEnableConfig,
} from "../../engine/types";
import {
  DRAG_ANIMATION_SPEED_MAX_PERCENT,
  DRAG_ANIMATION_SPEED_MIN_PERCENT,
  resolveLeafMotionOmega,
  usePrefersReducedMotion,
} from "../tiling-renderer";
import {
  GroupToggleHeader,
  hasEnabledProjectedFill,
  RangeSlider,
  StyledCheckbox,
  SubjectColorRow,
} from "./controls";
import { ANIMATION_CONTROL_DEFAULTS, type TilingObservabilityPanelProps } from "./types";

interface SubjectColorDescriptor {
  label: string;
  enableKey: keyof TilingObservabilityColorEnableConfig;
  colorKey: keyof TilingObservabilityColorConfig;
}

const SUBJECT_COLOR_ROWS: ReadonlyArray<SubjectColorDescriptor> = [
  { label: "drag source border", enableKey: "dragSourceBorderEnabled", colorKey: "dragSourceBorderColorHex" },
  { label: "drag target border", enableKey: "dragTargetBorderEnabled", colorKey: "dragTargetBorderColorHex" },
  { label: "projected source border", enableKey: "projectedSourceBorderEnabled", colorKey: "projectedSourceBorderColorHex" },
  { label: "projected target border", enableKey: "projectedTargetBorderEnabled", colorKey: "projectedTargetBorderColorHex" },
  { label: "projected source fill", enableKey: "projectedSourceFillEnabled", colorKey: "projectedSourceFillColorHex" },
  { label: "projected target fill", enableKey: "projectedTargetFillEnabled", colorKey: "projectedTargetFillColorHex" },
  { label: "projected successor border", enableKey: "projectedSuccessorBorderEnabled", colorKey: "projectedSuccessorBorderColorHex" },
  { label: "projected successor fill", enableKey: "projectedSuccessorFillEnabled", colorKey: "projectedSuccessorFillColorHex" },
];

interface HitZoneColorDescriptor {
  label: string;
  colorKey: keyof TilingObservabilityColorConfig;
}

const HIT_ZONE_COLOR_ROWS: ReadonlyArray<HitZoneColorDescriptor> = [
  { label: "left edge", colorKey: "hitZoneLeftColorHex" },
  { label: "right edge", colorKey: "hitZoneRightColorHex" },
  { label: "top edge", colorKey: "hitZoneTopColorHex" },
  { label: "bottom edge", colorKey: "hitZoneBottomColorHex" },
  { label: "center zone", colorKey: "hitZoneCenterColorHex" },
  { label: "blocked zone", colorKey: "hitZoneBlockedColorHex" },
];

export function PreviewOverlaysGroup(props: TilingObservabilityPanelProps): React.ReactElement {
  const projectedFillAlphaEnabled: boolean = hasEnabledProjectedFill(props.observabilityColorEnables);
  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
      <GroupToggleHeader
        label="preview overlays"
        enabled={props.previewOverlaysEnabled}
        onEnabledChange={props.setPreviewOverlaysEnabled}
        sticky={props.previewOverlaysSticky}
        onStickyChange={props.setPreviewOverlaysSticky}
        ariaLabel="preview overlays group"
        offTitle="Disable the projected overlay layers (S' / T' / successor landing geometry) and collapse the controls. Per-control states are preserved for re-enabling. Debugging aid: off by default."
        onTitle="Enable the projected overlay layers and expand the controls (projected geometry layers + shared fill alpha)."
      />
      {props.previewOverlaysEnabled ? (
        <div className="mt-2">
          <label className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-300" title="Show projected geometry overlays from reducer projection">
            <StyledCheckbox checked={props.showDropPreviewOverlays} onChange={props.setShowDropPreviewOverlays} />
            show projected overlay layers
          </label>
          <div className="mt-2 min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/70 p-2">
            <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
              projected overlay fill alpha (shared): {projectedFillAlphaEnabled ? `${props.projectedOverlayBgAlphaPercent}%` : "off (no fill enabled)"}
            </label>
            <RangeSlider
              min={0}
              max={100}
              step={1}
              disabled={!projectedFillAlphaEnabled}
              value={props.projectedOverlayBgAlphaPercent}
              onChange={props.setProjectedOverlayBgAlphaPercent}
              title="Shared fill transparency for enabled projected source/target/successor fills"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface ColorUpdaterProps {
  updateObservabilityColor: (field: keyof TilingObservabilityColorConfig, value: string) => void;
  updateObservabilityColorEnable: (field: keyof TilingObservabilityColorEnableConfig, value: boolean) => void;
}

export function SubjectColorsGroup(props: TilingObservabilityPanelProps & ColorUpdaterProps): React.ReactElement {
  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
      <GroupToggleHeader
        label="subject colors"
        enabled={props.subjectColorsEnabled}
        onEnabledChange={props.setSubjectColorsEnabled}
        sticky={props.subjectColorsSticky}
        onStickyChange={props.setSubjectColorsSticky}
        ariaLabel="subject colors group"
        offTitle="Disable all subject-color overlays (drag source/target borders and projected source/target/successor borders & fills) and collapse the controls. Per-color states are preserved for re-enabling. Debugging aid: off by default."
        onTitle="Enable the subject-color overlays and expand the per-subject color/enable rows."
      />
      {props.subjectColorsEnabled ? (
        <div className="mt-2 space-y-2">
          {SUBJECT_COLOR_ROWS.map((row: SubjectColorDescriptor): React.ReactElement => (
            <SubjectColorRow
              key={row.colorKey}
              label={row.label}
              enabled={props.observabilityColorEnables[row.enableKey]}
              color={props.observabilityColors[row.colorKey]}
              onEnabledChange={(enabled: boolean): void => props.updateObservabilityColorEnable(row.enableKey, enabled)}
              onColorChange={(color: string): void => props.updateObservabilityColor(row.colorKey, color)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function DropIntentDebugGroup(props: TilingObservabilityPanelProps): React.ReactElement {
  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
      <GroupToggleHeader
        label="drop intent debug"
        enabled={props.dropIntentDebugEnabled}
        onEnabledChange={props.setDropIntentDebugEnabled}
        sticky={props.dropIntentDebugSticky}
        onStickyChange={props.setDropIntentDebugSticky}
        ariaLabel="drop intent debug group"
        offTitle="Disable the in-pane drop-intent debug visuals (directional border hints, hint background, debug labels) and collapse the controls. Per-control states are preserved for re-enabling. Debugging aid: off by default."
        onTitle="Enable the in-pane drop-intent debug visuals and expand the controls (border hints, hint background, debug labels)."
      />
      {props.dropIntentDebugEnabled ? (
        <div className="mt-2 space-y-2">
          <label className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-300" title="In-pane directional border hints (left/right/top/bottom/center). Requires drag target border enabled.">
            <StyledCheckbox checked={props.showDropBorderHints} onChange={props.setShowDropBorderHints} />
            show drop intent border hints
          </label>
          <label
            className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-300"
            title="Enable translucent fill for in-pane drop intent hints only (left/right/top/bottom/center)"
          >
            <StyledCheckbox checked={props.showDropIntentTranslucentBg} onChange={props.setShowDropIntentTranslucentBg} />
            show drop intent hint background
          </label>
          <label className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-300" title="Debug labels for drag source, drop target, and drop intent">
            <StyledCheckbox checked={props.showDropIntentDebug} onChange={props.setShowDropIntentDebug} />
            show drop intent debug labels
          </label>
        </div>
      ) : null}
    </div>
  );
}

export function HitZoneOverlaysGroup(
  props: TilingObservabilityPanelProps & Pick<ColorUpdaterProps, "updateObservabilityColor">,
): React.ReactElement {
  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
      <GroupToggleHeader
        label="hit-zone overlays"
        enabled={props.hitZoneOverlaysEnabled}
        onEnabledChange={props.setHitZoneOverlaysEnabled}
        sticky={props.hitZoneOverlaysSticky}
        onStickyChange={props.setHitZoneOverlaysSticky}
        ariaLabel="hit-zone overlays group"
        offTitle="Disable the persistent pane hit-zone debug overlay (center swap / edge split zones) and collapse the controls. Per-control states (alpha, subject colors) are preserved for re-enabling. Transient geometry-adjustment previews still fire. Debugging aid: off by default."
        onTitle="Enable the persistent pane hit-zone debug overlay across every pane and expand the controls (alpha, subject colors)."
      />
      {props.hitZoneOverlaysEnabled ? (
        <div className="mt-2">
          <label
            className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-300"
            title="Always show center swap and edge split hit zones for every pane"
          >
            <StyledCheckbox checked={props.showPaneHitZones} onChange={props.setShowPaneHitZones} />
            show pane hit zones
          </label>
          <div className="mt-2 min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/70 p-2">
            <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
              pane hit-zone alpha: {props.paneHitZonesAlphaPercent}%
            </label>
            <RangeSlider
              min={0}
              max={100}
              step={1}
              value={props.paneHitZonesAlphaPercent}
              onChange={props.setPaneHitZonesAlphaPercent}
              title="Hit-zone overlay transparency"
            />
          </div>
          <div className="mt-2 min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/70 p-2">
            <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
              hit-zone subject colors
            </div>
            <div className="space-y-2">
              {HIT_ZONE_COLOR_ROWS.map((row: HitZoneColorDescriptor): React.ReactElement => (
                <label key={row.colorKey} className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-300">
                  {row.label}
                  <input
                    type="color"
                    value={props.observabilityColors[row.colorKey]}
                    onChange={(event: React.ChangeEvent<HTMLInputElement>): void =>
                      props.updateObservabilityColor(row.colorKey, event.target.value)}
                    className="h-7 w-12 shrink-0 rounded border border-white/15 bg-slate-950"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function HitZoneGeometryGroup(props: TilingObservabilityPanelProps): React.ReactElement {
  const geo = props.interactionCapabilities.dropHitZoneGeometry;
  const updateGeo = (patch: Partial<typeof geo>): void => {
    props.setInteractionCapabilities(
      (previous: ResolvedTilingInteractionCapabilities): ResolvedTilingInteractionCapabilities => ({
        ...previous,
        dropHitZoneGeometry: { ...previous.dropHitZoneGeometry, ...patch },
      }),
    );
  };
  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
      <GroupToggleHeader
        label="hit-zone geometry"
        enabled={props.hitZoneGeometryEnabled}
        onEnabledChange={props.setHitZoneGeometryEnabled}
        sticky={props.hitZoneGeometrySticky}
        onStickyChange={props.setHitZoneGeometrySticky}
        ariaLabel="hit-zone geometry group"
        offTitle="Collapse the drop hit-zone geometry knobs (center swap fraction, center floor). The current geometry values stay live and keep driving zone resolution; only the controls are hidden. Advanced tuning: off by default."
        onTitle="Expand the drop hit-zone geometry knobs (center swap fraction, center floor). Adjusting any knob briefly previews the resolved zones across EVERY pane."
      />
      {props.hitZoneGeometryEnabled ? (
        <div className="mt-2 space-y-2">
          <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/70 p-2">
            <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
              center swap X: {Math.round(geo.centerRatioX * 100)}% (edge band {Math.round(((1 - geo.centerRatioX) / 2) * 100)}%)
            </label>
            <RangeSlider
              min={5}
              max={95}
              step={1}
              value={Math.round(geo.centerRatioX * 100)}
              onChange={(value: number): void => updateGeo({ centerRatio: value / 100, centerRatioX: value / 100 })}
              title="HORIZONTAL fraction of the pane spanned by the central SWAP rectangle (drives the left/right swap-zone boundary). Independent of the vertical axis so a non-square pane can carry an axis-specific swap-zone proportion."
            />
          </div>
          <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/70 p-2">
            <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
              center swap Y: {Math.round(geo.centerRatioY * 100)}% (edge band {Math.round(((1 - geo.centerRatioY) / 2) * 100)}%)
            </label>
            <RangeSlider
              min={5}
              max={95}
              step={1}
              value={Math.round(geo.centerRatioY * 100)}
              onChange={(value: number): void => updateGeo({ centerRatioY: value / 100 })}
              title="VERTICAL fraction of the pane spanned by the central SWAP rectangle (drives the top/bottom swap-zone boundary). Independent of the horizontal axis (per-axis centerRatio)."
            />
          </div>
          <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/70 p-2">
            <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
              center floor: {geo.centerMinPx}px
            </label>
            <RangeSlider
              min={0}
              max={80}
              step={1}
              value={geo.centerMinPx}
              onChange={(value: number): void => updateGeo({ centerMinPx: value })}
              title="Floor (CSS px) for the center rectangle extent so tiny panes keep a usable swap target when width * centerRatio would collapse it."
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AnimationGroup(props: TilingObservabilityPanelProps): React.ReactElement {
  const prefersReducedMotion: boolean = usePrefersReducedMotion();
  const resolvedPaneMotionT90Ms: number = Math.round(
    (Math.log(10) / resolveLeafMotionOmega(props.survivorReflowSpeedPercent)) * 1000,
  );
  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
      <GroupToggleHeader
        label="animation"
        enabled={props.animationControlsEnabled}
        onEnabledChange={props.setAnimationControlsEnabled}
        sticky={props.animationControlsSticky}
        onStickyChange={props.setAnimationControlsSticky}
        ariaLabel="animation group"
        offTitle="Disable pane motion (the pane speed) and collapse the controls. Every layout change snaps; the value is preserved for re-enabling."
        onTitle="Enable pane motion and expand the controls (pane speed)."
      />
      {props.animationControlsEnabled ? (
        <div className="mt-2 space-y-2">
          {prefersReducedMotion ? (
            <div className="rounded border border-amber-400/40 bg-amber-500/10 px-2 py-1 font-mono text-[9px] uppercase leading-relaxed tracking-[0.12em] text-amber-200">
              reduced motion active — panes snap; these knobs have no visible effect until the OS setting is cleared
            </div>
          ) : null}
          <div className="pl-0.5">
            <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
              pane motion speed: {props.survivorReflowSpeedPercent}% (90% in {resolvedPaneMotionT90Ms}ms)
            </label>
            <RangeSlider
              min={DRAG_ANIMATION_SPEED_MIN_PERCENT}
              max={DRAG_ANIMATION_SPEED_MAX_PERCENT}
              step={5}
              value={props.survivorReflowSpeedPercent}
              onChange={props.setSurvivorReflowSpeedPercent}
              title="Tempo of pane motion: every layout change (a drag's reflow and drop included) glides each pane from where it is drawn on one settle curve that never passes its target (100% = 90% of a move in 92ms)."
            />
          </div>
          <button
            type="button"
            onClick={(): void => props.setSurvivorReflowSpeedPercent(ANIMATION_CONTROL_DEFAULTS.survivorReflowSpeedPercent)}
            className="mt-1 w-full rounded border border-white/15 bg-slate-900/80 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-slate-300 transition-colors hover:border-cyan-300/50 hover:text-cyan-100"
            title="Restore the ANIMATION group to its defaults: pane speed 100%."
          >
            reset group to defaults
          </button>
        </div>
      ) : null}
    </div>
  );
}
