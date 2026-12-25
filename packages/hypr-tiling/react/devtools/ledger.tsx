"use client";

import * as React from "react";
import type { TilingDropIntentDebugState } from "../../engine/types";
import {
  axisPathLabel,
  HitResolverDetails,
  normalizeReasonList,
  normalizeReasonToken,
} from "./hit-log";
import {
  CONTROL_PANE_REASON_RESERVED_HEIGHT_PX,
  CONTROL_PANE_STATUS_BADGE_WIDTH_CLASS,
  CONTROL_PANE_STATUS_LINE_HEIGHT_PX,
  LIVE_LEDGER_RETENTION_LIMIT,
  type TilingObservabilityLedgerEntry,
  type TilingObservabilityPanelProps,
} from "./types";

const REASON_BOX_STYLE: React.CSSProperties = {
  height: CONTROL_PANE_REASON_RESERVED_HEIGHT_PX,
  minHeight: CONTROL_PANE_REASON_RESERVED_HEIGHT_PX,
  maxHeight: CONTROL_PANE_REASON_RESERVED_HEIGHT_PX,
  lineHeight: CONTROL_PANE_STATUS_LINE_HEIGHT_PX / 16,
};

function StreamLedgerDetails({ entries }: { entries: ReadonlyArray<TilingObservabilityLedgerEntry> }): React.ReactElement {
  return (
    <details className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
      <summary className="cursor-pointer list-none font-mono text-[10px] uppercase tracking-[0.13em] text-slate-300">
        stream ledger ({entries.length}/{LIVE_LEDGER_RETENTION_LIMIT})
      </summary>
      <div className="mt-2 max-h-[180px] min-h-0 min-w-0 max-w-full overflow-y-auto overflow-x-hidden rounded border border-white/10 bg-slate-950/85 p-2">
        {entries.length === 0 ? (
          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">
            waiting for hover or drag activity
          </div>
        ) : (
          <div className="min-w-0 space-y-1">
            {entries.map((ledgerEntry: TilingObservabilityLedgerEntry): React.ReactElement => (
              <div
                key={ledgerEntry.id}
                className="w-full min-w-0 overflow-x-auto overflow-y-hidden font-mono text-[10px] leading-4 tracking-[0.08em] text-slate-200"
              >
                <div className="inline-block min-w-max whitespace-nowrap">
                  <span className="text-cyan-200">{ledgerEntry.timestampLabel}</span> {ledgerEntry.streamLine}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}

function DropIntentDetails({ intent }: { intent: TilingDropIntentDebugState | null }): React.ReactElement {
  return (
    <details className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
      <summary className="cursor-pointer list-none font-mono text-[10px] uppercase tracking-[0.13em] text-slate-300">
        drop intent internals
      </summary>
      <div className="mt-2 min-w-0 max-w-full space-y-1 overflow-x-auto overflow-y-hidden font-mono text-[10px] uppercase tracking-[0.12em] text-slate-300">
        <div>resolved action: {intent?.action ?? "none"}</div>
        <div>dominant edge: {intent?.dominantEdge ?? "none"}</div>
        <div>selected final edge: {intent?.finalEdge ?? "none"}</div>
        <div className="overflow-y-auto overflow-x-auto whitespace-nowrap normal-case" style={REASON_BOX_STYLE}>
          fallback reason: {normalizeReasonToken(intent?.fallbackReason)}
        </div>
        <div className="overflow-y-auto overflow-x-auto whitespace-nowrap normal-case" style={REASON_BOX_STYLE}>
          blocked reason: {normalizeReasonToken(intent?.blockedReason)}
        </div>
        <div>axis path / depth: {intent == null ? "none" : `${axisPathLabel(intent.axisPath)} (d=${intent.axisPath.length})`}</div>
        <div>edge threshold ratio: {intent?.edgeThresholdRatio?.toFixed(2) ?? "none"}</div>
        <div>center rect px: {intent == null ? "none" : `${intent.centerRectWidthPx?.toFixed(1) ?? "none"} × ${intent.centerRectHeightPx?.toFixed(1) ?? "none"}`}</div>
        <div>pane-local cursor px: {intent == null ? "none" : `${intent.paneLocalX?.toFixed(1) ?? "none"}, ${intent.paneLocalY?.toFixed(1) ?? "none"}`}</div>
        <div>center distance px: {intent?.centerDistancePx?.toFixed(1) ?? "none"}</div>
        <div>nearest edge distance px: {intent?.nearestEdgeDistancePx?.toFixed(1) ?? "none"}</div>
        <div>selected split candidate: {intent?.selectedSplitZone ?? "none"}</div>
        <div>selected split distance px: {intent?.selectedSplitDistancePx?.toFixed(1) ?? "none"}</div>
        <div>center ratio: {intent?.tuning.centerRatio?.toFixed(2) ?? "none"}</div>
        <div>device pixel ratio: {intent?.tuning.devicePixelRatio?.toFixed(2) ?? "none"}</div>
        <div>target split id: {intent?.targetSplitId ?? "none"}</div>
        <div className="overflow-y-auto overflow-x-auto whitespace-nowrap normal-case" style={REASON_BOX_STYLE}>
          rejected split reasons: {intent == null ? "none" : normalizeReasonList(intent.rejectedSplitReasons)}
        </div>
      </div>
    </details>
  );
}

function LayoutStateDetails(props: TilingObservabilityPanelProps): React.ReactElement {
  const c = props.observabilityColors;
  return (
    <details className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
      <summary className="cursor-pointer list-none font-mono text-[10px] uppercase tracking-[0.13em] text-slate-300">
        layout state snapshot
      </summary>
      <div className="mt-2 min-w-0 max-w-full space-y-2 overflow-hidden">
        <div className="grid grid-cols-2 gap-2 font-mono text-[10px] uppercase tracking-[0.13em]">
          <div className="rounded border border-white/10 bg-slate-900/80 p-2">
            <div className="text-slate-500">split nodes</div>
            <div className="mt-1 text-cyan-200">{props.splitCount}</div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/80 p-2">
            <div className="text-slate-500">leaf nodes</div>
            <div className="mt-1 text-cyan-200">{props.leafIds.length}</div>
          </div>
        </div>
        <div className="min-w-0 max-w-full overflow-x-auto overflow-y-hidden rounded border border-white/10 bg-slate-900/80 p-2">
          <div className="font-mono text-[10px] uppercase tracking-[0.13em] text-slate-500">tile order by leaf traversal</div>
          <div className="mt-1 font-mono text-[11px] text-slate-200">{props.tileOrder.join(" -> ")}</div>
        </div>
        <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-900/80 p-2">
          <div className="font-mono text-[10px] uppercase tracking-[0.13em] text-slate-500">active focus leaf</div>
          <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-violet-100">
            <span className={`${CONTROL_PANE_STATUS_BADGE_WIDTH_CLASS} inline-flex items-center justify-center rounded-full border border-violet-200/60 bg-violet-500/20 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-violet-100`}>
              focused
            </span>
            {props.focusedLeafId ?? "none"}
          </div>
        </div>
        <div className="max-h-[45vh] min-h-[180px] min-w-0 max-w-full overflow-y-auto overflow-x-auto rounded border border-white/10 bg-slate-950/80 p-2">
          <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">live layout json</div>
          <pre className="w-max min-w-full font-mono text-[10px] leading-4 text-slate-300">{JSON.stringify(props.layout, null, 2)}</pre>
        </div>
        <div className="min-w-0 max-w-full overflow-x-auto overflow-y-hidden rounded border border-white/10 bg-slate-950/70 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.13em] text-slate-300">
          projected overlays rendered: {props.projectedOverlayRenderCount}
        </div>
        <div className="min-w-0 max-w-full overflow-x-auto overflow-y-hidden rounded border border-white/10 bg-slate-950/70 px-2 py-1 font-mono text-[9px] tracking-[0.08em] text-slate-300">
          <div className="uppercase text-slate-500">overlay border legend</div>
          <div className="mt-1">
            drag source: <span className="inline-block rounded border px-1" style={{ borderColor: c.dragSourceBorderColorHex }}>custom</span>{" "}
            | drop target: <span className="inline-block rounded border px-1" style={{ borderColor: c.dragTargetBorderColorHex }}>custom</span>
          </div>
          <div>
            projected S&apos; (source landing): <span className="inline-block rounded border px-1" style={{ borderColor: c.projectedSourceBorderColorHex }}>custom</span>{" "}
            | projected T&apos; (target landing, swap only): <span className="inline-block rounded border px-1" style={{ borderColor: c.projectedTargetBorderColorHex }}>custom</span>
          </div>
          <div>
            projected Su&apos; (successor promotion, insert/move): <span className="inline-block rounded border px-1" style={{ borderColor: c.projectedSuccessorBorderColorHex }}>custom</span>
          </div>
        </div>
        {props.showPaneHitZones ? (
          <div className="min-w-0 max-w-full overflow-x-auto overflow-y-hidden rounded border border-white/10 bg-slate-950/70 px-2 py-1 font-mono text-[9px] tracking-[0.08em] text-slate-300">
            <div className="uppercase text-slate-500">pane hit-zone legend</div>
            <div className="mt-1">
              edge split zones:{" "}
              <span className="rounded border px-1 text-sky-100" style={{ borderColor: c.hitZoneLeftColorHex, backgroundColor: `${c.hitZoneLeftColorHex}33` }}>left</span>{" "}
              <span className="rounded border px-1 text-violet-100" style={{ borderColor: c.hitZoneRightColorHex, backgroundColor: `${c.hitZoneRightColorHex}33` }}>right</span>{" "}
              <span className="rounded border px-1 text-amber-100" style={{ borderColor: c.hitZoneTopColorHex, backgroundColor: `${c.hitZoneTopColorHex}33` }}>top</span>{" "}
              <span className="rounded border px-1 text-teal-100" style={{ borderColor: c.hitZoneBottomColorHex, backgroundColor: `${c.hitZoneBottomColorHex}33` }}>bottom</span>
            </div>
            <div>
              center swap zone: <span className="rounded border px-1 text-emerald-100" style={{ borderColor: c.hitZoneCenterColorHex, backgroundColor: `${c.hitZoneCenterColorHex}33` }}>center rect</span>
            </div>
            <div>
              blocked edge/center: <span className="rounded border px-1 text-rose-100" style={{ borderColor: c.hitZoneBlockedColorHex, backgroundColor: `${c.hitZoneBlockedColorHex}33` }}>blocked</span>
            </div>
            <div className="text-slate-400">validity source leaf: {props.selectedSourceLeafId}</div>
          </div>
        ) : null}
      </div>
    </details>
  );
}

export function DiagnosticsSection(props: TilingObservabilityPanelProps): React.ReactElement {
  return (
    <section className="mt-3 min-w-0 max-w-full space-y-2 overflow-hidden rounded border border-white/10 bg-slate-900/70 p-2">
      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-cyan-200">diagnostics</div>
      <StreamLedgerDetails entries={props.observabilityLedgerEntries} />
      <HitResolverDetails liveHitLog={props.liveHitLog} />
      <DropIntentDetails intent={props.liveDropIntent} />
      <LayoutStateDetails {...props} />
    </section>
  );
}
