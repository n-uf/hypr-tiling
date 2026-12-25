import type * as React from "react";
import type {
  ResolvedTilingInteractionCapabilities,
  TilingDropIntentDebugState,
  TilingFocusDirection,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLiveHitLogState,
  TilingObservabilityColorConfig,
  TilingObservabilityColorEnableConfig,
  TilingSplitNode,
} from "../../engine/types";

/**
 * ANIMATION control-group defaults — the single source of truth shared by the
 * host initial state and the group's "reset to defaults" affordance: the pane
 * tempo at 100 % (90 % of a move in 92 ms).
 */
export interface AnimationControlDefaults {
  survivorReflowSpeedPercent: number;
}

export const ANIMATION_CONTROL_DEFAULTS: AnimationControlDefaults = {
  survivorReflowSpeedPercent: 100,
};

export const LIVE_LEDGER_RETENTION_LIMIT: number = 60;
export const CONTROL_PANE_WIDTH_PX: number = 320;
export const CONTROL_PANE_STATUS_LINE_HEIGHT_PX: number = 16;
export const CONTROL_PANE_STATUS_BADGE_WIDTH_CLASS: string = "w-20";
const CONTROL_PANE_INTENT_BADGE_RESERVED_ROWS: number = 1;
export const CONTROL_PANE_INTENT_BADGE_RESERVED_HEIGHT_PX: number =
  CONTROL_PANE_STATUS_LINE_HEIGHT_PX * CONTROL_PANE_INTENT_BADGE_RESERVED_ROWS;
const CONTROL_PANE_REASON_RESERVED_ROWS: number = 3;
export const CONTROL_PANE_REASON_RESERVED_HEIGHT_PX: number =
  CONTROL_PANE_STATUS_LINE_HEIGHT_PX * CONTROL_PANE_REASON_RESERVED_ROWS;

export interface TilingObservabilityLedgerEntry {
  id: string;
  timestampLabel: string;
  streamLine: string;
}

export interface TilingObservabilityPanelProps {
  layout: TilingLayoutNode;
  setLayout: React.Dispatch<React.SetStateAction<TilingLayoutNode>>;
  config: TilingLayoutConfig;
  setConfig: React.Dispatch<React.SetStateAction<TilingLayoutConfig>>;
  focusedLeafId: string | null;
  selectedSourceLeafId: string;
  setSelectedSourceLeafId: React.Dispatch<React.SetStateAction<string>>;
  selectedTargetLeafId: string;
  setSelectedTargetLeafId: React.Dispatch<React.SetStateAction<string>>;
  selectedSplitId: string;
  setSelectedSplitId: React.Dispatch<React.SetStateAction<string>>;
  preserveParentSplitAxis: boolean;
  setPreserveParentSplitAxis: React.Dispatch<React.SetStateAction<boolean>>;
  showDropPreviewOverlays: boolean;
  setShowDropPreviewOverlays: React.Dispatch<React.SetStateAction<boolean>>;
  observabilityColors: TilingObservabilityColorConfig;
  setObservabilityColors: React.Dispatch<React.SetStateAction<TilingObservabilityColorConfig>>;
  observabilityColorEnables: TilingObservabilityColorEnableConfig;
  setObservabilityColorEnables: React.Dispatch<React.SetStateAction<TilingObservabilityColorEnableConfig>>;
  projectedOverlayBgAlphaPercent: number;
  setProjectedOverlayBgAlphaPercent: React.Dispatch<React.SetStateAction<number>>;
  survivorReflowSpeedPercent: number;
  setSurvivorReflowSpeedPercent: React.Dispatch<React.SetStateAction<number>>;
  projectedOverlayRenderCount: number;
  showDropBorderHints: boolean;
  setShowDropBorderHints: React.Dispatch<React.SetStateAction<boolean>>;
  showDropIntentTranslucentBg: boolean;
  setShowDropIntentTranslucentBg: React.Dispatch<React.SetStateAction<boolean>>;
  showDropIntentDebug: boolean;
  setShowDropIntentDebug: React.Dispatch<React.SetStateAction<boolean>>;
  showPaneHitZones: boolean;
  setShowPaneHitZones: React.Dispatch<React.SetStateAction<boolean>>;
  paneHitZonesAlphaPercent: number;
  setPaneHitZonesAlphaPercent: React.Dispatch<React.SetStateAction<number>>;
  showLiveStatus: boolean;
  setShowLiveStatus: React.Dispatch<React.SetStateAction<boolean>>;
  liveStatusSticky: boolean;
  setLiveStatusSticky: React.Dispatch<React.SetStateAction<boolean>>;
  previewOverlaysEnabled: boolean;
  setPreviewOverlaysEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  previewOverlaysSticky: boolean;
  setPreviewOverlaysSticky: React.Dispatch<React.SetStateAction<boolean>>;
  subjectColorsEnabled: boolean;
  setSubjectColorsEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  subjectColorsSticky: boolean;
  setSubjectColorsSticky: React.Dispatch<React.SetStateAction<boolean>>;
  dropIntentDebugEnabled: boolean;
  setDropIntentDebugEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  dropIntentDebugSticky: boolean;
  setDropIntentDebugSticky: React.Dispatch<React.SetStateAction<boolean>>;
  hitZoneOverlaysEnabled: boolean;
  setHitZoneOverlaysEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  hitZoneOverlaysSticky: boolean;
  setHitZoneOverlaysSticky: React.Dispatch<React.SetStateAction<boolean>>;
  hitZoneGeometryEnabled: boolean;
  setHitZoneGeometryEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  hitZoneGeometrySticky: boolean;
  setHitZoneGeometrySticky: React.Dispatch<React.SetStateAction<boolean>>;
  animationControlsEnabled: boolean;
  setAnimationControlsEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  animationControlsSticky: boolean;
  setAnimationControlsSticky: React.Dispatch<React.SetStateAction<boolean>>;
  liveDropIntent: TilingDropIntentDebugState | null;
  liveHitLog: TilingLiveHitLogState | null;
  observabilityLedgerEntries: ReadonlyArray<TilingObservabilityLedgerEntry>;
  splitCount: number;
  leafIds: ReadonlyArray<string>;
  tileOrder: ReadonlyArray<string>;
  splitNodes: ReadonlyArray<TilingSplitNode>;
  setFocusedLeafId: React.Dispatch<React.SetStateAction<string | null>>;
  runDirectionalFocus: (direction: TilingFocusDirection) => void;
  interactionCapabilities: ResolvedTilingInteractionCapabilities;
  setInteractionCapabilities: React.Dispatch<React.SetStateAction<ResolvedTilingInteractionCapabilities>>;
}
