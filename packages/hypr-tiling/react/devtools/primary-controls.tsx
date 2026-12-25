"use client";

import * as React from "react";
import {
  insertLeafAdjacent,
  moveLeafToRoot,
  moveLeafToSplitContainer,
  toggleSplitAxis,
} from "../../engine/state";
import type {
  TilingFocusDirection,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingSplitNode,
} from "../../engine/types";
import { InteractionCapabilitiesCard } from "./capabilities-controls";
import { RangeSlider, StyledCheckbox } from "./controls";
import type { TilingObservabilityPanelProps } from "./types";

const ADJACENT_INSERT_DIRECTIONS: ReadonlyArray<"left" | "right" | "top" | "bottom"> = ["left", "right", "top", "bottom"];
const FOCUS_DIRECTIONS: ReadonlyArray<TilingFocusDirection> = ["left", "right", "up", "down"];

interface PrimaryControlsSectionProps {
  panelProps: TilingObservabilityPanelProps;
  overlayGroups: React.ReactNode;
}

export function PrimaryControlsSection({ panelProps: props, overlayGroups }: PrimaryControlsSectionProps): React.ReactElement {
  return (
    <section className="min-w-0 max-w-full space-y-3 overflow-hidden rounded-lg border border-cyan-100/15 bg-slate-900/65 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-cyan-200">primary controls</div>

      <InteractionCapabilitiesCard
        caps={props.interactionCapabilities}
        setInteractionCapabilities={props.setInteractionCapabilities}
      />

      <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
        <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.13em] text-slate-500">source and target routing</div>
        <div className="space-y-2">
          <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">drag source pane</label>
          <select
            value={props.selectedSourceLeafId}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>): void => {
              props.setSelectedSourceLeafId(event.target.value);
              props.setFocusedLeafId(event.target.value);
            }}
            className="w-full min-w-0 max-w-full rounded border border-white/10 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-200"
          >
            {props.leafIds.map((leafId: string): React.ReactElement => <option key={`source-${leafId}`} value={leafId}>{leafId}</option>)}
          </select>

          <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">drop target pane</label>
          <select
            value={props.selectedTargetLeafId}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>): void => {
              props.setSelectedTargetLeafId(event.target.value);
              props.setFocusedLeafId(event.target.value);
            }}
            className="w-full min-w-0 max-w-full rounded border border-white/10 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-200"
          >
            {props.leafIds.map((leafId: string): React.ReactElement => <option key={`target-${leafId}`} value={leafId}>{leafId}</option>)}
          </select>

          <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">destination split container</label>
          <select
            value={props.selectedSplitId}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>): void => props.setSelectedSplitId(event.target.value)}
            className="w-full min-w-0 max-w-full rounded border border-white/10 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-200"
          >
            {props.splitNodes.map((splitNode: TilingSplitNode): React.ReactElement => (
              <option key={`split-${splitNode.id}`} value={splitNode.id}>{splitNode.id} ({splitNode.axis})</option>
            ))}
          </select>

          <label className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-300">
            <StyledCheckbox checked={props.preserveParentSplitAxis} onChange={props.setPreserveParentSplitAxis} />
            preserve parent split axis
          </label>
        </div>
      </div>

      <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
        <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.13em] text-slate-500">pane move and insert actions</div>
        <div className="grid grid-cols-2 gap-2">
          {ADJACENT_INSERT_DIRECTIONS.map((dir): React.ReactElement => (
            <button
              key={`insert-${dir}`}
              type="button"
              onClick={(): void => props.setLayout((prev: TilingLayoutNode): TilingLayoutNode =>
                insertLeafAdjacent(prev, props.selectedSourceLeafId, props.selectedTargetLeafId, dir, {
                  preserveParentSplitAxis: props.preserveParentSplitAxis,
                  splitRatio: 0.5,
                }))}
              className="rounded border border-cyan-300/35 bg-cyan-500/10 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.13em] text-cyan-100"
            >
              insert {dir}
            </button>
          ))}
          {(["first", "second"] as const).map((placement): React.ReactElement => (
            <button
              key={`move-root-${placement}`}
              type="button"
              onClick={(): void => props.setLayout((prev: TilingLayoutNode): TilingLayoutNode =>
                moveLeafToRoot(prev, props.selectedSourceLeafId, placement, { splitRatio: 0.5 }))}
              className="rounded border border-violet-300/35 bg-violet-500/10 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.13em] text-violet-100"
            >
              move root {placement}
            </button>
          ))}
          {(["first", "second"] as const).map((placement): React.ReactElement => (
            <button
              key={`move-split-${placement}`}
              type="button"
              onClick={(): void => props.setLayout((prev: TilingLayoutNode): TilingLayoutNode =>
                moveLeafToSplitContainer(prev, props.selectedSourceLeafId, props.selectedSplitId, placement, {
                  preserveParentSplitAxis: true,
                  splitRatio: 0.5,
                }))}
              className="rounded border border-sky-300/35 bg-sky-500/10 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.13em] text-sky-100"
            >
              move to split {placement}
            </button>
          ))}
          <button
            type="button"
            onClick={(): void => props.setLayout((prev: TilingLayoutNode): TilingLayoutNode => toggleSplitAxis(prev, props.selectedSplitId))}
            className="col-span-2 rounded border border-pink-300/35 bg-pink-500/10 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.13em] text-pink-100"
          >
            toggle split axis
          </button>
        </div>
      </div>

      <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
        <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.13em] text-slate-500">focus controls</div>
        <div className="grid grid-cols-4 gap-2">
          {FOCUS_DIRECTIONS.map((dir: TilingFocusDirection): React.ReactElement => (
            <button
              key={`focus-${dir}`}
              type="button"
              onClick={(): void => props.runDirectionalFocus(dir)}
              className="rounded border border-white/15 bg-black/40 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-200"
            >
              {dir}
            </button>
          ))}
        </div>
        <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">
          arrows also drive focus navigation
        </p>
      </div>

      {overlayGroups}

      <div className="min-w-0 max-w-full overflow-hidden rounded border border-white/10 bg-slate-950/60 p-2">
        <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.13em] text-slate-500">basic layout tuning</div>
        <label className="block font-mono text-[10px] uppercase tracking-[0.15em] text-slate-400">gap px: {props.config.gapPx}</label>
        <RangeSlider
          min={4}
          max={24}
          step={1}
          value={props.config.gapPx}
          onChange={(value: number): void => props.setConfig((prev: TilingLayoutConfig): TilingLayoutConfig => ({ ...prev, gapPx: value }))}
        />
        <label className="mt-3 block font-mono text-[10px] uppercase tracking-[0.15em] text-slate-400">min pane px: {props.config.minPaneSizePx}</label>
        <RangeSlider
          min={80}
          max={260}
          step={10}
          value={props.config.minPaneSizePx}
          onChange={(value: number): void => props.setConfig((prev: TilingLayoutConfig): TilingLayoutConfig => ({ ...prev, minPaneSizePx: value }))}
        />
      </div>
    </section>
  );
}
