"use client";

import * as React from "react";

import {
  swipeBetweenFrame,
  type ResolvedTilingSwipeCues,
  type TilingSwipeCuesBetween,
} from "../../engine/swipe-cues";
import {
  DEFAULT_WORKSPACE_TRANSITION_DURATION_MS,
  type TilingWorkspaceTransitionDirection,
  type TilingWorkspaceTransitionMode,
} from "../../engine/workspace-transition";
import { resolveWorkspaceTransition, useTilingTheme } from "../theme";
import {
  beginTransition,
  disposeTransition,
  finishTransition,
  INITIAL_TRANSITION_STATE,
  pullTransition,
  releasePullTransition,
  scrubTransition,
  stylesFor,
  type TransitionRuntime,
  type TransitionState,
  type WorkspaceTransitionPhase,
  type WorkspaceTransitionSettleKind,
} from "./controller";
import type { TilingWorkspaceTransitionCard } from "./swipe-cards";
import { slideStylesWithCues } from "./swipe-cues";

export type { WorkspaceTransitionPhase, WorkspaceTransitionSettleKind };

/**
 * Options of {@link useWorkspaceTransition}.
 *
 * `viewportRef` is the set-mode viewport root (`position: relative;
 * overflow: hidden`). `begin` clones that node.
 */
export interface UseWorkspaceTransitionOptions {
  /** Viewport whose outgoing tree is cloned on `begin`. */
  readonly viewportRef: React.RefObject<HTMLElement | null>;
  /**
   * Requested paint mode. Resolved against reduced-motion and capture
   * degradation. Default `"none"`.
   */
  readonly mode?: TilingWorkspaceTransitionMode;
  /** Timed commit / cancel duration. Default theme token or 200. */
  readonly durationMs?: number;
  /** CSS easing token (stored for hosts; the rAF path uses ease-out cubic). */
  readonly easing?: string;
  /** Fired after the clone is removed. */
  readonly onSettled?: (kind: WorkspaceTransitionSettleKind) => void;
  /**
   * Override `prefers-reduced-motion`. When omitted the hook reads
   * `matchMedia("(prefers-reduced-motion: reduce)")`.
   */
  readonly reducedMotion?: boolean;
  /** The swipe cues to draw (`interaction.workspaces.switch.cues`). Default: none drawn but the band. */
  readonly cues?: ResolvedTilingSwipeCues;
  /** The words a `"wall"` shows at each end (the host's). */
  readonly endLabels?: { readonly first: string | null; readonly last: string | null };
  /** Every change of the unit progress, including the settle's (a swipe's position follows it). */
  readonly onProgress?: (unitProgress: number) => void;
}

/** Imperative handle returned by {@link useWorkspaceTransition}. */
export interface UseWorkspaceTransitionResult {
  /**
   * Capture the current viewport (outgoing) and arm the stage. Call
   * **before** the live tree switches to the incoming workspace. A second
   * `begin` mid-flight replaces the clone with a fresh capture. A swipe's
   * `begin` passes `card`: the incoming slot shows it, the live tree hidden,
   * until the commit hands over.
   */
  readonly begin: (input: {
    direction: TilingWorkspaceTransitionDirection;
    mode?: TilingWorkspaceTransitionMode;
    card?: TilingWorkspaceTransitionCard;
  }) => void;
  /**
   * A finger held past the first or last workspace: draw the live tree `offsetPx` along x (the band) and the end cue
   * in the space it uncovers. No-op with no stage to draw (`"none"`, reduced motion).
   */
  readonly pull?: (offsetPx: number, pastEnd: "first" | "last") => void;
  /** The finger let go past an end: spring the band back, then clear it. */
  readonly releasePull?: () => void;
  /**
   * Scrub with swipe progress (`−1..1`). No timer while progress is
   * being fed. No-op until `begin`.
   */
  readonly scrub: (progress: number) => void;
  /**
   * Run the timed curve to the end (`commit`, unit progress → 1) or back
   * to the start (`cancel`, → 0), then fire `onSettled` and drop the clone.
   */
  readonly finish: (kind: WorkspaceTransitionSettleKind) => void;
  /** Current phase. */
  readonly phase: WorkspaceTransitionPhase;
  /** Resolved mode of the in-flight transition (`"none"` when idle). */
  readonly activeMode: TilingWorkspaceTransitionMode;
  /** Direction of the in-flight transition (`null` when idle). */
  readonly direction: TilingWorkspaceTransitionDirection | null;
  /** Unit progress in `[0, 1]`. */
  readonly unitProgress: number;
  /** Frozen clone (`null` when idle / `"none"` / after settle). */
  readonly outgoingNode: HTMLElement | null;
  /** Style for the clone overlay (transform + opacity). */
  readonly outgoingStyle: React.CSSProperties;
  /** Style for the live incoming wrapper (transform + opacity). */
  readonly incomingStyle: React.CSSProperties;
  /** The card the incoming slot shows while a swipe is held, `null` when none. */
  readonly card?: TilingWorkspaceTransitionCard | null;
  /** The card's opacity: 1 while held, fading over the settle once the commit has handed the slot to the live tree. */
  readonly cardOpacity?: number;
  /** The live tree is hidden behind the card (held, before the commit). */
  readonly treeHidden?: boolean;
  /** The band in progress (a finger past an end, or springing back), `null` when none. */
  readonly pulled?: { readonly offsetPx: number; readonly pastEnd: "first" | "last" } | null;
}

/**
 * Imperative workspace-switch transition. `begin` freezes the outgoing
 * viewport; `scrub` follows swipe progress; `finish` runs the timed
 * commit / cancel curve and drops the clone.
 */
export function useWorkspaceTransition(options: UseWorkspaceTransitionOptions): UseWorkspaceTransitionResult {
  // Taken apart at once: `viewportRef` passes on as a ref, the other fields are plain values.
  const { viewportRef, mode, durationMs: askedDurationMs, onSettled, reducedMotion: askedReducedMotion, cues, onProgress } = options;
  const theme = useTilingTheme();
  const requestedMode: TilingWorkspaceTransitionMode = mode ?? "none";
  const durationMs: number = askedDurationMs ?? resolveWorkspaceTransition(theme).durationMs ?? DEFAULT_WORKSPACE_TRANSITION_DURATION_MS;
  const [mediaReducedMotion, setMediaReducedMotion] = React.useState<boolean>(askedReducedMotion ?? false);
  const reducedMotion: boolean = askedReducedMotion ?? mediaReducedMotion;
  const [state, setState] = React.useState<TransitionState>(INITIAL_TRANSITION_STATE);
  const runtimeRef = React.useRef<TransitionRuntime>({
    activeMode: "none", direction: null, unitProgress: 0, outgoingNode: null,
    viewportRef, requestedMode, reducedMotion, durationMs, rafId: null, onSettled, onProgress, pulled: null, bandSpring: null,
  });
  // eslint-disable-next-line react-hooks/refs -- an on-purpose render write: `begin` reads it from `getSnapshotBeforeUpdate`, before insertion effects run; keeping `viewportRef` in a ref keeps returned actions stable when a host passes a fresh ref object each render
  runtimeRef.current.viewportRef = viewportRef;
  // eslint-disable-next-line react-hooks/refs -- an on-purpose render write: `begin` reads it from `getSnapshotBeforeUpdate`, before insertion effects run; a pull reads it too, so a render React throws away can leave its value until the next commit
  runtimeRef.current.requestedMode = requestedMode;
  // eslint-disable-next-line react-hooks/refs -- an on-purpose render write: `begin` reads it from `getSnapshotBeforeUpdate`, before insertion effects run; a pull reads it too, so a render React throws away can leave its value until the next commit
  runtimeRef.current.reducedMotion = reducedMotion;

  React.useInsertionEffect((): void => {
    runtimeRef.current.durationMs = durationMs;
    runtimeRef.current.onSettled = onSettled;
    runtimeRef.current.onProgress = onProgress;
  });

  // Tracks `(prefers-reduced-motion: reduce)`. SSR-safe: starts `false` and reconciles on mount.
  // Local copy — the renderer exports the same hook, but this module must not import `tiling-renderer.tsx`.
  React.useEffect((): (() => void) | void => {
    if (askedReducedMotion !== undefined) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- an override given after mount takes over from the media query
      setMediaReducedMotion(askedReducedMotion);
      return;
    }
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query: MediaQueryList = window.matchMedia("(prefers-reduced-motion: reduce)");
    setMediaReducedMotion(query.matches);
    const handleChange = (event: MediaQueryListEvent): void => setMediaReducedMotion(event.matches);
    query.addEventListener("change", handleChange);
    return (): void => query.removeEventListener("change", handleChange);
  }, [askedReducedMotion]);

  const actions = React.useMemo(
    () => ({
      begin: (input: {
        direction: TilingWorkspaceTransitionDirection;
        mode?: TilingWorkspaceTransitionMode;
        card?: TilingWorkspaceTransitionCard;
      }): void => beginTransition(runtimeRef.current.viewportRef.current, runtimeRef.current, setState, input),
      scrub: (progress: number): void => scrubTransition(runtimeRef.current, setState, progress),
      finish: (kind: WorkspaceTransitionSettleKind): void => finishTransition(runtimeRef.current, setState, kind),
      pull: (offsetPx: number, pastEnd: "first" | "last"): void =>
        pullTransition(runtimeRef.current, setState, offsetPx, pastEnd),
      releasePull: (): void => releasePullTransition(runtimeRef.current, setState),
    }),
    [],
  );
  React.useEffect((): (() => void) => (): void => disposeTransition(runtimeRef.current), []);

  const between: TilingSwipeCuesBetween | null = cues?.between ?? null;
  const painted =
    between != null && state.card != null && state.direction != null && state.activeMode === "slide"
      ? slideStylesWithCues(state.unitProgress, state.direction, swipeBetweenFrame(state.unitProgress, between, state.activeMode), state.handoverAt != null)
      : stylesFor(state.unitProgress, state.direction, state.activeMode);
  const cardOpacity: number =
    state.handoverAt == null ? 1 : state.handoverAt >= 1 ? 0 : Math.max(0, Math.min(1, (1 - state.unitProgress) / (1 - state.handoverAt)));

  return {
    begin: actions.begin, scrub: actions.scrub, finish: actions.finish, pull: actions.pull, releasePull: actions.releasePull,
    phase: state.phase, activeMode: state.activeMode, direction: state.direction, unitProgress: state.unitProgress,
    outgoingNode: state.outgoingNode, outgoingStyle: painted.outgoing, incomingStyle: painted.incoming,
    card: state.card, cardOpacity, treeHidden: state.card != null && state.handoverAt == null, pulled: state.pulled,
  };
}
