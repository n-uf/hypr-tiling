"use client";

import * as React from "react";
import type {
  ResolvedTilingInteractionCapabilities,
  TilingDropAction,
  TilingDropIntentDebugState,
  TilingLiveHitLogState,
  TilingPaneFootprint,
  TilingSplitAxis,
} from "../../engine/types";
import {
  CONTROL_PANE_INTENT_BADGE_RESERVED_HEIGHT_PX,
  CONTROL_PANE_REASON_RESERVED_HEIGHT_PX,
  CONTROL_PANE_STATUS_BADGE_WIDTH_CLASS,
  CONTROL_PANE_STATUS_LINE_HEIGHT_PX,
} from "./types";

export function axisPathLabel(axisPath: ReadonlyArray<TilingSplitAxis>): string {
  return axisPath.length === 0 ? "none" : axisPath.join(" -> ");
}

export function normalizeReasonToken(reason: string | null | undefined): string {
  if (reason == null || reason.trim().length === 0 || reason === "none") {
    return "none";
  }
  return reason.replace(/[-_]+/g, " ").toLowerCase();
}

export function normalizeReasonList(reasons: ReadonlyArray<string>): string {
  if (reasons.length === 0) {
    return "none";
  }
  return reasons.map((reason: string): string => normalizeReasonToken(reason)).join(" | ");
}

type TilingIntentToken = "swap" | "left" | "right" | "top" | "bottom" | "split" | "none" | "blocked";

function readIntentToken(input: {
  action: TilingDropAction;
  edgeLabel: string;
  blockedReasonLabel: string;
  validityLabel: string;
}): TilingIntentToken {
  const isBlocked: boolean =
    input.validityLabel === "blocked" || (input.action === "none" && input.blockedReasonLabel !== "none");
  if (isBlocked) {
    return "blocked";
  }
  if (input.action === "swap") {
    return "swap";
  }
  if (input.action === "edge-insert") {
    if (input.edgeLabel === "left") return "left";
    if (input.edgeLabel === "right") return "right";
    if (input.edgeLabel === "top") return "top";
    if (input.edgeLabel === "bottom") return "bottom";
    return "split";
  }
  if (input.action === "split-container-insert") {
    return "split";
  }
  return "none";
}

function readIntentBadgeClass(intentToken: TilingIntentToken): string {
  if (intentToken === "blocked") return "bg-rose-500";
  if (intentToken === "swap") return "bg-emerald-500";
  if (intentToken === "left") return "bg-sky-500";
  if (intentToken === "right") return "bg-violet-500";
  if (intentToken === "top") return "bg-amber-500";
  if (intentToken === "bottom") return "bg-teal-500";
  if (intentToken === "split") return "bg-cyan-500";
  return "bg-slate-500";
}

interface TelemetryRowProps {
  label: string;
  value: string;
}

function TelemetryRow(props: TelemetryRowProps): React.ReactElement {
  return (
    <div className="flex min-w-0 items-center justify-between gap-2">
      <span className="shrink-0 text-slate-500">{props.label}</span>
      <span className="min-w-0 overflow-x-auto whitespace-nowrap text-right text-[10px] tabular-nums">{props.value}</span>
    </div>
  );
}

interface LiveStatusReadoutProps {
  interactionCapabilities: ResolvedTilingInteractionCapabilities;
  liveDropIntent: TilingDropIntentDebugState | null;
  liveHitLog: TilingLiveHitLogState | null;
}

export function LiveStatusReadout(props: LiveStatusReadoutProps): React.ReactElement {
  const isLiveDragModeActive: boolean = props.interactionCapabilities.dragMode === "live";
  const isDraggingActive: boolean =
    props.liveHitLog?.isDragging === true || props.liveDropIntent != null;
  const isHoveringActive: boolean = props.liveHitLog != null && !isDraggingActive;
  const isLiveStatusIdle: boolean = !isDraggingActive && !isHoveringActive;

  const liveModeLabel: string = isLiveStatusIdle ? "idle" : isDraggingActive ? "dragging" : "hovering";
  const liveLiftedLabel: string = !isLiveDragModeActive
    ? "n/a (preview)"
    : isDraggingActive && props.liveHitLog?.dragSourceLeafId != null
      ? `held ${props.liveHitLog.dragSourceLeafId}`
      : "idle";
  const liveSourceLabel: string = isLiveStatusIdle ? "none" : props.liveHitLog?.sourceLeafId ?? "none";
  const liveTargetLabel: string = isLiveStatusIdle
    ? "none"
    : isDraggingActive
      ? props.liveDropIntent?.leafId ?? props.liveHitLog?.hoveredLeafId ?? "none"
      : props.liveHitLog?.hoveredLeafId ?? "none";
  const liveIntentAction: TilingDropAction = isLiveStatusIdle
    ? "none"
    : props.liveDropIntent?.action ?? props.liveHitLog?.intent?.action ?? "none";
  const liveIntentEdgeLabel: string = isLiveStatusIdle
    ? "none"
    : props.liveDropIntent?.finalEdge
      ?? props.liveDropIntent?.selectedSplitZone
      ?? props.liveHitLog?.intent?.finalEdge
      ?? props.liveHitLog?.intent?.selectedSplitZone
      ?? "none";
  const liveValidityLabel: string = isLiveStatusIdle
    ? "none"
    : props.liveHitLog?.centerIsValid == null
      ? (liveIntentAction === "none" ? "none" : "unknown")
      : props.liveHitLog.centerIsValid
        ? "valid"
        : "blocked";
  const liveBlockedReasonLabel: string = isLiveStatusIdle
    ? "none"
    : props.liveHitLog?.centerBlockedReason
      ?? props.liveDropIntent?.blockedReason
      ?? props.liveHitLog?.intent?.blockedReason
      ?? "none";
  const liveIntentToken: TilingIntentToken = readIntentToken({
    action: liveIntentAction,
    edgeLabel: liveIntentEdgeLabel,
    blockedReasonLabel: liveBlockedReasonLabel,
    validityLabel: liveValidityLabel,
  });
  const liveIntentBadgeClass: string = readIntentBadgeClass(liveIntentToken);
  const liveCursorXLabel: string = props.liveHitLog == null ? "none" : props.liveHitLog.cursorViewport.x.toFixed(1);
  const liveCursorYLabel: string = props.liveHitLog == null ? "none" : props.liveHitLog.cursorViewport.y.toFixed(1);
  const sourcePaneFootprint: TilingPaneFootprint | null = props.liveHitLog?.sourcePaneFootprint ?? null;
  const liveSourceXLabel: string = sourcePaneFootprint == null ? "none" : sourcePaneFootprint.left.toFixed(1);
  const liveSourceYLabel: string = sourcePaneFootprint == null ? "none" : sourcePaneFootprint.top.toFixed(1);
  const liveSourceXPlusWLabel: string = sourcePaneFootprint == null
    ? "none"
    : (sourcePaneFootprint.left + sourcePaneFootprint.width).toFixed(1);
  const liveSourceYPlusHLabel: string = sourcePaneFootprint == null
    ? "none"
    : (sourcePaneFootprint.top + sourcePaneFootprint.height).toFixed(1);

  return (
    <section className="shrink-0 min-w-0 max-w-full overflow-hidden rounded border border-cyan-300/40 bg-slate-900/90 p-1.5">
      <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-cyan-200">live status</div>
      <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono text-[10px] uppercase tracking-[0.12em]">
        <div className="text-slate-500">mode</div>
        <div className="text-slate-200">{liveModeLabel}</div>
        <div className="text-slate-500" title="Drag feedback mode: preview (projected S'/T'/successor overlays) vs live (Hyprland: the real pane lifted and held under the pointer, commit on release)">drag mode</div>
        <div className={isLiveDragModeActive ? "text-cyan-200" : "text-slate-200"}>
          {props.interactionCapabilities.dragMode}
        </div>
        <div className="text-slate-500" title="Live (Hyprland): the pane lifted out of the layout and held under the pointer">lifted</div>
        <div
          className={isLiveDragModeActive && isDraggingActive && props.liveHitLog?.dragSourceLeafId != null ? "text-cyan-200" : "text-slate-200"}
          title="Live (Hyprland): the pane lifted out of the layout and held under the pointer"
        >
          {liveLiftedLabel}
        </div>
        <div className="text-slate-500" title="Pane currently under the cursor">source</div>
        <div className="text-slate-200" title="Pane currently under the cursor">{liveSourceLabel}</div>
        <div className="text-slate-500" title="Drop resolver hover target">target</div>
        <div className="text-slate-200" title="Drop resolver hover target">{liveTargetLabel}</div>
        <div className="text-slate-500">intent</div>
        <div
          className="min-w-0 max-w-full overflow-hidden"
          style={{
            height: CONTROL_PANE_INTENT_BADGE_RESERVED_HEIGHT_PX,
            minHeight: CONTROL_PANE_INTENT_BADGE_RESERVED_HEIGHT_PX,
            maxHeight: CONTROL_PANE_INTENT_BADGE_RESERVED_HEIGHT_PX,
            lineHeight: CONTROL_PANE_STATUS_LINE_HEIGHT_PX / 16,
          }}
        >
          <span
            className={`${CONTROL_PANE_STATUS_BADGE_WIDTH_CLASS} ${liveIntentBadgeClass} inline-flex max-w-full items-center justify-center rounded px-2 py-0.5 font-semibold uppercase tracking-[0.12em] text-white whitespace-nowrap`}
          >
            {liveIntentToken}
          </span>
        </div>
        <div className="text-slate-500">validity</div>
        <div className={liveValidityLabel === "blocked" ? "text-rose-200" : "text-emerald-200"}>{liveValidityLabel}</div>
      </div>
      <div className="mt-1.5 min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/70 px-1.5 py-0.5 text-slate-200">
        <div className="mb-0.5 font-mono text-[9px] uppercase tracking-[0.11em] text-slate-500">telemetry</div>
        <div className="grid w-full min-w-0 max-w-full gap-1" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(118px, 1fr))" }}>
          <div className="min-w-0 w-full rounded border border-white/10 bg-slate-900/80 px-1.5 py-0.5">
            <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-slate-500">cursor</div>
            <div className="mt-0.5 space-y-0.5">
              <TelemetryRow label="x" value={liveCursorXLabel} />
              <TelemetryRow label="y" value={liveCursorYLabel} />
            </div>
          </div>
          <div className="min-w-0 w-full rounded border border-white/10 bg-slate-900/80 px-1.5 py-0.5">
            <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-slate-500">source pane</div>
            <div className="mt-0.5 space-y-0.5">
              <TelemetryRow label="x" value={liveSourceXLabel} />
              <TelemetryRow label="y" value={liveSourceYLabel} />
              <TelemetryRow label="x+w" value={liveSourceXPlusWLabel} />
              <TelemetryRow label="y+h" value={liveSourceYPlusHLabel} />
            </div>
          </div>
        </div>
      </div>
      <div
        className="mt-1.5 min-w-0 max-w-full rounded border border-white/10 bg-slate-950/70 px-2 py-1 font-mono text-[10px] tracking-[0.12em] text-slate-300"
        style={{
          height: CONTROL_PANE_REASON_RESERVED_HEIGHT_PX,
          minHeight: CONTROL_PANE_REASON_RESERVED_HEIGHT_PX,
          maxHeight: CONTROL_PANE_REASON_RESERVED_HEIGHT_PX,
          lineHeight: CONTROL_PANE_STATUS_LINE_HEIGHT_PX / 16,
        }}
      >
        <div className="text-slate-500 uppercase">blocked reason:</div>
        <div className="mt-0.5 overflow-x-auto whitespace-nowrap normal-case">
          {normalizeReasonToken(liveBlockedReasonLabel)}
        </div>
      </div>
    </section>
  );
}

export function HitResolverDetails({ liveHitLog }: { liveHitLog: TilingLiveHitLogState | null }): React.ReactElement {
  return (
    <details className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
      <summary className="cursor-pointer list-none font-mono text-[10px] uppercase tracking-[0.13em] text-slate-300">
        hit resolver snapshot
      </summary>
      <div className="mt-2 min-w-0 max-w-full space-y-1 overflow-x-auto overflow-y-hidden font-mono text-[10px] uppercase tracking-[0.12em] text-slate-300">
        <div>hovered pane id: {liveHitLog?.hoveredLeafId ?? "none"}</div>
        <div>source leaf id (hovered pane): {liveHitLog?.sourceLeafId ?? "none"}</div>
        <div>drag source leaf id (drag origin): {liveHitLog?.dragSourceLeafId ?? "none"}</div>
        <div>pointer mode: {liveHitLog?.isDragging ? "dragging" : "hover/move"}</div>
        <div>resolver zone: {liveHitLog?.resolverZone ?? "none"}</div>
        <div>center ratio: {liveHitLog?.centerRatio?.toFixed(2) ?? "none"}</div>
        <div>edge threshold ratio: {liveHitLog?.edgeThresholdRatio?.toFixed(2) ?? "none"}</div>
        <div>center rect px: {liveHitLog == null ? "none" : `${liveHitLog.centerRectWidthPx.toFixed(1)} × ${liveHitLog.centerRectHeightPx.toFixed(1)}`}</div>
        <div>center valid: {liveHitLog?.centerIsValid == null ? "none" : liveHitLog.centerIsValid ? "valid" : "blocked"}</div>
        <div
          className="overflow-y-auto overflow-x-auto whitespace-nowrap normal-case"
          style={{
            height: CONTROL_PANE_REASON_RESERVED_HEIGHT_PX,
            minHeight: CONTROL_PANE_REASON_RESERVED_HEIGHT_PX,
            maxHeight: CONTROL_PANE_REASON_RESERVED_HEIGHT_PX,
            lineHeight: CONTROL_PANE_STATUS_LINE_HEIGHT_PX / 16,
          }}
        >
          center blocked reason: {normalizeReasonToken(liveHitLog?.centerBlockedReason)}
        </div>
        <div>center distance px: {liveHitLog?.intent?.centerDistancePx?.toFixed(1) ?? "none"}</div>
        <div>nearest edge distance px: {liveHitLog?.intent?.nearestEdgeDistancePx?.toFixed(1) ?? "none"}</div>
        <div>selected edge distance px: {liveHitLog?.intent?.selectedSplitDistancePx?.toFixed(1) ?? "none"}</div>
        <div>selected edge candidate: {liveHitLog?.intent?.selectedSplitZone ?? "none"}</div>
        <div>edge validity:</div>
        {liveHitLog == null || liveHitLog.edgeDiagnostics.length === 0
          ? <div className="pl-2 text-slate-500">none</div>
          : liveHitLog.edgeDiagnostics.map((edgeDiagnostic): React.ReactElement => (
            <div key={`live-hit-edge-${edgeDiagnostic.zone}`} className="pl-2 text-slate-200">
              {edgeDiagnostic.zone}: {edgeDiagnostic.isValid ? "valid" : "blocked"} | reason{" "}
              {edgeDiagnostic.rejectionReason ?? "none"}
            </div>
          ))}
      </div>
    </details>
  );
}
