/**
 * Workspace-switch transition controller: freeze the outgoing viewport as a
 * DOM clone and slide / fade it against the live incoming tree.
 *
 * Wired into `TilingWorkspaceSetRendererComponent` alongside the swipe; this
 * module does not import the renderer. Call `begin` **before** updating
 * `activeId` (the outgoing tree unmounts on the switch; the clone is the only
 * remaining paint of it).
 */
import type * as React from "react";
import { settleValue, SETTLE_TEMPO, type MotionValue, type Settle } from "@n-uf/motion";

import {
  resolveTransitionMode,
  sampleTransitionEase,
  transitionTransform,
  unitProgressFromSigned,
  type TilingWorkspaceTransitionDirection,
  type TilingWorkspaceTransitionLayerStyle,
  type TilingWorkspaceTransitionMode,
  type TilingWorkspaceTransitionTransform,
} from "../../engine/workspace-transition";
import { captureViewClone } from "../dom-view-capture";
import { leafMotionFrameLoop } from "../leaf-motion-dom";
import type { TilingWorkspaceTransitionCard } from "./swipe-cards";

/** Phase of {@link useWorkspaceTransition}. */
export type WorkspaceTransitionPhase = "idle" | "scrubbing" | "settling";

/** Why the stage released the clone. */
export type WorkspaceTransitionSettleKind = "commit" | "cancel";

/** Internal React state bundle for a workspace transition. */
export interface TransitionState {
  readonly phase: WorkspaceTransitionPhase;
  readonly activeMode: TilingWorkspaceTransitionMode;
  readonly direction: TilingWorkspaceTransitionDirection | null;
  readonly unitProgress: number;
  readonly outgoingNode: HTMLElement | null;
  // A swipe's stage: the card in the incoming slot, and the commit's hand-over (the unit progress it happened at).
  readonly card: TilingWorkspaceTransitionCard | null;
  readonly handoverAt: number | null;
  // The band: a finger past an end, or the spring taking it back.
  readonly pulled: { readonly offsetPx: number; readonly pastEnd: "first" | "last" } | null;
}

/**
 * Mutable runtime mirror read synchronously inside transition callbacks.
 *
 * Each mirror holds the newest value asked for: a render that lacks a pending
 * update never puts an older one back. `outgoingNode` is written with every
 * set of its state and also cleared alone when the component unmounts (the
 * clone is disposed, and no state is set then).
 */
export interface TransitionRuntime {
  activeMode: TilingWorkspaceTransitionMode;
  direction: TilingWorkspaceTransitionDirection | null;
  unitProgress: number;
  outgoingNode: HTMLElement | null;
  viewportRef: React.RefObject<HTMLElement | null>;
  requestedMode: TilingWorkspaceTransitionMode;
  reducedMotion: boolean;
  durationMs: number;
  rafId: number | null;
  onSettled: ((kind: WorkspaceTransitionSettleKind) => void) | undefined;
  onProgress: ((unitProgress: number) => void) | undefined;
  pulled: { readonly offsetPx: number; readonly pastEnd: "first" | "last" } | null;
  bandSpring: { readonly dispose: () => void } | null;
}

/** The band's rest (px). */
const BAND_REST_DELTA_PX: number = 0.5;

export const INITIAL_TRANSITION_STATE: TransitionState = {
  phase: "idle",
  activeMode: "none",
  direction: null,
  unitProgress: 0,
  outgoingNode: null,
  card: null,
  handoverAt: null,
  pulled: null,
};

function layerToStyle(layer: TilingWorkspaceTransitionLayerStyle): React.CSSProperties {
  return { transform: layer.transform, opacity: layer.opacity };
}

export function stylesFor(
  unitProgress: number,
  direction: TilingWorkspaceTransitionDirection | null,
  mode: TilingWorkspaceTransitionMode,
): { outgoing: React.CSSProperties; incoming: React.CSSProperties } {
  const sampled: TilingWorkspaceTransitionTransform =
    direction == null || mode === "none"
      ? transitionTransform(0, "next", "none")
      : transitionTransform(unitProgress, direction, mode);
  return { outgoing: layerToStyle(sampled.outgoing), incoming: layerToStyle(sampled.incoming) };
}

function disposeClone(node: HTMLElement | null): void {
  if (node?.parentNode != null) {
    node.parentNode.removeChild(node);
  }
}

function cancelRaf(rt: TransitionRuntime): void {
  if (rt.rafId != null) {
    cancelAnimationFrame(rt.rafId);
    rt.rafId = null;
  }
}

function stopBandSpring(rt: TransitionRuntime): void {
  rt.bandSpring?.dispose();
  rt.bandSpring = null;
}

function releaseClone(rt: TransitionRuntime): void {
  disposeClone(rt.outgoingNode);
  rt.outgoingNode = null;
}

function settleTransition(
  rt: TransitionRuntime,
  setState: React.Dispatch<React.SetStateAction<TransitionState>>,
  kind: WorkspaceTransitionSettleKind,
): void {
  cancelRaf(rt);
  releaseClone(rt);
  rt.activeMode = "none";
  rt.direction = null;
  rt.unitProgress = 0;
  setState((prev: TransitionState): TransitionState => ({
    ...prev,
    phase: "idle",
    activeMode: "none",
    direction: null,
    unitProgress: 0,
    outgoingNode: null,
    card: null,
    handoverAt: null,
  }));
  rt.onSettled?.(kind);
}

export function beginTransition(
  viewport: HTMLElement | null,
  rt: TransitionRuntime,
  setState: React.Dispatch<React.SetStateAction<TransitionState>>,
  input: {
    direction: TilingWorkspaceTransitionDirection;
    mode?: TilingWorkspaceTransitionMode;
    card?: TilingWorkspaceTransitionCard;
  },
): void {
  cancelRaf(rt);
  releaseClone(rt);
  // A band in flight (a finger past an end, or its spring) gives way to the transition.
  stopBandSpring(rt);
  rt.pulled = null;
  const requested: TilingWorkspaceTransitionMode = input.mode ?? rt.requestedMode;
  const withoutCapture: TilingWorkspaceTransitionMode = resolveTransitionMode(requested, {
    reducedMotion: rt.reducedMotion,
    degraded: false,
  });
  if (withoutCapture === "none" || viewport == null) {
    rt.activeMode = "none";
    rt.direction = input.direction;
    rt.unitProgress = 0;
    setState({ ...INITIAL_TRANSITION_STATE, direction: input.direction });
    return;
  }
  const captured = captureViewClone(viewport);
  const resolved: TilingWorkspaceTransitionMode = resolveTransitionMode(requested, {
    reducedMotion: rt.reducedMotion,
    degraded: captured.degraded,
  });
  if (resolved === "none") {
    disposeClone(captured.node);
    rt.activeMode = "none";
    rt.direction = input.direction;
    rt.unitProgress = 0;
    setState({ ...INITIAL_TRANSITION_STATE, direction: input.direction });
    return;
  }
  rt.outgoingNode = captured.node;
  rt.activeMode = resolved;
  rt.direction = input.direction;
  rt.unitProgress = 0;
  setState({
    phase: "scrubbing",
    activeMode: resolved,
    direction: input.direction,
    unitProgress: 0,
    outgoingNode: captured.node,
    // The incoming slot shows the card, not the live tree (still the outgoing workspace until the commit).
    card: input.card ?? null,
    handoverAt: null,
    pulled: null,
  });
}

export function scrubTransition(
  rt: TransitionRuntime,
  setState: React.Dispatch<React.SetStateAction<TransitionState>>,
  progress: number,
): void {
  if (rt.direction == null || rt.activeMode === "none" || rt.outgoingNode == null) return;
  cancelRaf(rt);
  const unit: number = unitProgressFromSigned(progress, rt.direction);
  rt.unitProgress = unit;
  setState((prev: TransitionState): TransitionState => ({ ...prev, unitProgress: unit, phase: "scrubbing" }));
  rt.onProgress?.(unit);
}

export function finishTransition(
  rt: TransitionRuntime,
  setState: React.Dispatch<React.SetStateAction<TransitionState>>,
  kind: WorkspaceTransitionSettleKind,
): void {
  if (rt.direction == null) return;
  if (rt.activeMode === "none" || rt.outgoingNode == null) {
    settleTransition(rt, setState, kind);
    return;
  }
  const target: number = kind === "commit" ? 1 : 0;
  const from: number = rt.unitProgress;
  const duration: number = rt.durationMs;
  cancelRaf(rt);
  if (duration <= 0 || from === target) {
    rt.unitProgress = target;
    rt.onProgress?.(target);
    settleTransition(rt, setState, kind);
    return;
  }
  setState((prev: TransitionState): TransitionState => ({
    ...prev,
    phase: "settling",
    // The commit has put the incoming tree in the DOM: it shows under the card, which fades over the settle.
    handoverAt: kind === "commit" ? from : prev.handoverAt,
  }));
  // A swipe settles on the stage's own timed curve (the theme's `durationMs`), from where the finger left it; the
  // cues, the card's fade and the swipe's position all follow its unit progress.
  const startedAt: number = performance.now();
  const tick = (now: number): void => {
    const t: number = Math.min(1, (now - startedAt) / duration);
    const next: number = from + (target - from) * sampleTransitionEase(t);
    rt.unitProgress = next;
    setState((prev: TransitionState): TransitionState => ({ ...prev, unitProgress: next }));
    rt.onProgress?.(next);
    if (t >= 1) {
      rt.rafId = null;
      settleTransition(rt, setState, kind);
      return;
    }
    rt.rafId = requestAnimationFrame(tick);
  };
  rt.rafId = requestAnimationFrame(tick);
}

export function pullTransition(
  rt: TransitionRuntime,
  setState: React.Dispatch<React.SetStateAction<TransitionState>>,
  offsetPx: number,
  pastEnd: "first" | "last",
): void {
  if (rt.requestedMode === "none" || rt.reducedMotion || !Number.isFinite(offsetPx)) return;
  stopBandSpring(rt);
  const next = { offsetPx, pastEnd };
  rt.pulled = next;
  setState((prev: TransitionState): TransitionState => ({ ...prev, pulled: next }));
}

export function releasePullTransition(
  rt: TransitionRuntime,
  setState: React.Dispatch<React.SetStateAction<TransitionState>>,
): void {
  const from = rt.pulled;
  if (from == null || rt.bandSpring != null) return;
  // The band springs back with the stage's own settle.
  const value: MotionValue<number, Settle<number>> = settleValue(leafMotionFrameLoop(), from.offsetPx, {
    omega: SETTLE_TEMPO.default,
    restDelta: BAND_REST_DELTA_PX,
    reducedMotion: (): boolean => rt.reducedMotion,
  });
  const stopDraw: () => void = value.subscribe((offsetPx: number): void => {
    const next = { offsetPx, pastEnd: from.pastEnd };
    rt.pulled = next;
    setState((prev: TransitionState): TransitionState => ({ ...prev, pulled: next }));
  });
  const stopRest: () => void = value.onSettle((): void => {
    stopBandSpring(rt);
    rt.pulled = null;
    setState((prev: TransitionState): TransitionState => ({ ...prev, pulled: null }));
  });
  rt.bandSpring = {
    dispose: (): void => {
      stopDraw();
      stopRest();
      value.dispose();
    },
  };
  value.set(0);
}

export function disposeTransition(rt: TransitionRuntime): void {
  cancelRaf(rt);
  stopBandSpring(rt);
  releaseClone(rt);
}
