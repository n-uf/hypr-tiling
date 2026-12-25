/**
 * Pure fit-to-content gate and single-slot transition machine.
 *
 * Framework-free and ES2023-only: never touches React or DOM. Coordinates
 * when a requested fit runs, holds at most one pending fit while the gate is
 * closed (unmeasured container, active pane drag, spring-load rearming,
 * active divider drag, or unsettled host commit), clears the held slot on
 * workspace switches, composes same-tick reset + fit into a single commit,
 * evaluates `canRun` without measuring, and treats reference-identical fit
 * outputs as silent no-ops.
 */
import type { TilingLayoutNode, TilingPaneFit } from "./types";

/**
 * Live gate flags that govern whether a fit-to-content request may execute.
 * A held fit never runs while any blocking flag is closed:
 * `!measured || paneDrag || springLoadRearming || dividerDrag || !settled`.
 */
export interface FitGate {
  /** True only after a real container measurement (`width > 0 && height > 0`); `assumedSize` never counts. */
  readonly measured: boolean;
  /** True while a pane or group drag is in progress (phase !== `"idle"`). */
  readonly paneDrag: boolean;
  /** True during a spring-load commit-and-rearm handoff between drag frames. */
  readonly springLoadRearming: boolean;
  /** True while a split-divider resize drag is active. */
  readonly dividerDrag: boolean;
  /** True once the host has committed the latest drop/layout update so fit sees the settled tree. */
  readonly settled: boolean;
}

/** Outcome of one {@link fitStep} evaluation. */
export type FitStepAction = "idle" | "hold" | "run";

/** Result of evaluating {@link fitStep} for a single tick. */
export interface FitStepResult {
  /** `"idle"` when nothing is queued or no fit provider exists; `"hold"` when gated; `"run"` when ready. */
  readonly action: FitStepAction;
  /** Next value of the single pending-fit slot (`true` iff `action === "hold"`). */
  readonly held: boolean;
  /** True iff the caller should execute the fit solver now (`action === "run"`). */
  readonly shouldRun: boolean;
}

/** Pure single-slot state for held fits, active workspace tracking, and same-tick reset composition. */
export interface FitSlotState<T extends TilingLayoutNode = TilingLayoutNode> {
  /** At most one pending fit request held until the gate opens. */
  readonly held: boolean;
  /** Active workspace id; changing workspaces clears `held` and `pendingReset`. */
  readonly workspaceId: string | null;
  /** Optional reset layout queued to compose with a same-tick fit; stays with that fit while the gate is closed. */
  readonly pendingReset: T | null;
}

/** Commit decision for a standalone fit pass. */
export interface FitCommitDecision<T extends TilingLayoutNode = TilingLayoutNode> {
  /** True iff the fit changed the layout reference and should be committed. */
  readonly commit: boolean;
  /** Next layout tree (`currentLayout` unchanged when `commit === false`). */
  readonly layout: T;
  /** Shortfall to report when `commit === true`, or `null` on a silent no-op. */
  readonly short: TilingPaneFit | null;
}

/** Outcome of flushing a {@link FitSlotState} at a tick or gate boundary. */
export interface FitFlushResult<T extends TilingLayoutNode = TilingLayoutNode> {
  readonly state: FitSlotState<T>;
  readonly commit: boolean;
  readonly layout: T;
  readonly short: TilingPaneFit | null;
  readonly ranFit: boolean;
}

/** True whenever any drag interaction (pane drag, spring-load rearming, or divider drag) is live. */
export function isFitDragLive(
  gate: Pick<FitGate, "paneDrag" | "springLoadRearming" | "dividerDrag">,
): boolean {
  return gate.paneDrag || gate.springLoadRearming || gate.dividerDrag;
}

/** True iff every gate precondition holds for executing a fit pass. */
export function isFitGateOpen(gate: FitGate): boolean {
  return gate.measured && !isFitDragLive(gate) && gate.settled;
}

/**
 * Pure `fitStep(asked, gate, has)` state transition:
 * - No request (`!asked`) or no `fitToContent` provider (`!has`) -> `"idle"` (clears any held slot).
 * - Requested with provider and open gate -> `"run"` (consumes the held slot).
 * - Requested with provider while gate is closed -> `"hold"` (keeps at most one pending fit in the slot).
 */
export function fitStep(asked: boolean, gate: FitGate, has: boolean): FitStepResult {
  if (!asked || !has) {
    return { action: "idle", held: false, shouldRun: false };
  }
  if (isFitGateOpen(gate)) {
    return { action: "run", held: false, shouldRun: true };
  }
  return { action: "hold", held: true, shouldRun: false };
}

/**
 * Whether `{ kind: "fit-to-content" }` is enabled for `canRun`.
 * Reads `has` (whether `fitToContent` is supplied) without reading `measured`,
 * drag state, or any pane's `natural` / `grows` callbacks.
 */
export function canRunFitToContent(has: boolean): boolean {
  return has;
}

/**
 * Reference-identity no-op rule for fit commits: when `result.layout === currentLayout`
 * by exact reference, the fit changed no split ratios — commit nothing and emit no
 * `onPaneShort` event.
 */
export function resolveFitCommit<T extends TilingLayoutNode>(
  currentLayout: T,
  result: { readonly layout: T; readonly short: TilingPaneFit | null },
): FitCommitDecision<T> {
  if (result.layout === currentLayout) {
    return { commit: false, layout: currentLayout, short: null };
  }
  return { commit: true, layout: result.layout, short: result.short };
}

/**
 * Finds the first leaf id in tree reading order whose `tileId === short.pane`
 * (preferring a group's active member when it matches), or `null` if absent.
 */
export function firstShortLeafId(layout: TilingLayoutNode, short: Pick<TilingPaneFit, "pane">): string | null {
  if (layout.kind === "leaf") {
    return layout.tileId === short.pane ? layout.id : null;
  }
  if (layout.kind === "group") {
    const active = layout.members.find((member) => member.id === layout.activeMemberId);
    if (active != null && active.tileId === short.pane) {
      return active.id;
    }
    const member = layout.members.find((entry) => entry.tileId === short.pane);
    return member != null ? member.id : null;
  }
  return firstShortLeafId(layout.first, short) ?? firstShortLeafId(layout.second, short);
}

/** Creates an empty single-slot fit state for `workspaceId` (default `null`). */
export function createFitSlotState<T extends TilingLayoutNode = TilingLayoutNode>(
  workspaceId: string | null = null,
): FitSlotState<T> {
  return { held: false, workspaceId, pendingReset: null };
}

/**
 * Records a fit request in the single slot (coalescing repeated requests to one).
 * Returns the original state reference when nothing changes.
 */
export function queueFitRequest<T extends TilingLayoutNode>(
  state: FitSlotState<T>,
  has: boolean,
): FitSlotState<T> {
  if (!has) {
    return state.held ? { ...state, held: false } : state;
  }
  return state.held ? state : { ...state, held: true };
}

/**
 * Buffers a reset layout for the current tick so a same-tick fit composes
 * against `resetLayout` into one commit. Discards any pre-reset held fit.
 */
export function queueResetForFit<T extends TilingLayoutNode>(
  state: FitSlotState<T>,
  resetLayout: T,
): FitSlotState<T> {
  return { ...state, held: false, pendingReset: resetLayout };
}

/**
 * Updates the tracked workspace id. Switching to a different workspace clears
 * any held fit and pending reset so stale requests never fire on the new workspace.
 */
export function switchFitWorkspace<T extends TilingLayoutNode>(
  state: FitSlotState<T>,
  nextWorkspaceId: string | null,
): FitSlotState<T> {
  if (nextWorkspaceId === state.workspaceId) {
    return state;
  }
  return { held: false, workspaceId: nextWorkspaceId, pendingReset: null };
}

/**
 * Flushes any pending reset and/or held fit against `gate` and `has`:
 * - Reset + fit with an open gate runs `runFit(pendingReset)` and emits one commit, reporting the fit's
 *   `short` whenever that commit happens, even if the fit left the reset layout's ratios as they were.
 *   A result that is `currentLayout` by reference commits nothing and reports `short: null`.
 * - Reset + fit while gated commits nothing and keeps both in the slot, so they land as one commit
 *   when the gate opens.
 * - A reset with no fit held (standalone, or `has` became `false`) commits at once (if changed),
 *   whatever the gate says.
 * - Standalone fit respects `fitStep` and the `result.layout === currentLayout` identity no-op rule.
 */
export function flushFitSlot<T extends TilingLayoutNode>(
  state: FitSlotState<T>,
  currentLayout: T,
  gate: FitGate,
  has: boolean,
  runFit: (layout: T) => { readonly layout: T; readonly short: TilingPaneFit | null },
): FitFlushResult<T> {
  const step: FitStepResult = fitStep(state.held, gate, has);
  const base: T = state.pendingReset ?? currentLayout;
  const hadReset: boolean = state.pendingReset !== null;

  if (step.shouldRun) {
    const fitted = runFit(base);
    const fitDecision = resolveFitCommit(base, fitted);
    const nextState: FitSlotState<T> = { ...state, held: false, pendingReset: null };
    if (hadReset) {
      const commit: boolean = fitDecision.layout !== currentLayout;
      return {
        state: nextState,
        commit,
        layout: fitDecision.layout,
        short: commit ? fitted.short : null,
        ranFit: true,
      };
    }
    return {
      state: nextState,
      commit: fitDecision.commit,
      layout: fitDecision.layout,
      short: fitDecision.short,
      ranFit: true,
    };
  }

  if (hadReset && step.held) {
    return {
      state: { ...state, held: true, pendingReset: state.pendingReset },
      commit: false,
      layout: currentLayout,
      short: null,
      ranFit: false,
    };
  }

  const nextState: FitSlotState<T> =
    state.held === step.held && !hadReset ? state : { ...state, held: step.held, pendingReset: null };
  if (hadReset) {
    return {
      state: nextState,
      commit: base !== currentLayout,
      layout: base,
      short: null,
      ranFit: false,
    };
  }
  return {
    state: nextState,
    commit: false,
    layout: currentLayout,
    short: null,
    ranFit: false,
  };
}
