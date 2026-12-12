"use client";

/**
 * Workspace-switch transition stage: freeze the outgoing viewport as a
 * DOM clone and slide / fade it against the live incoming tree.
 *
 * Wired into `TilingWorkspaceSetRendererComponent` alongside the swipe; this
 * module does not import the renderer. Call `begin` **before**
 * updating `activeId` (the outgoing tree unmounts on the switch; the clone
 * is the only remaining paint of it).
 */

import * as React from "react";
import { settleValue, SETTLE_TEMPO, type MotionValue, type Settle } from "@n-uf/motion";

import {
  swipeBetweenFrame,
  type ResolvedTilingSwipeCues,
  type TilingSwipeBetweenFrame,
  type TilingSwipeCuesBetween,
} from "../engine/swipe-cues";
import { styleVariableRef, TILING_STYLE_VARIABLES } from "../engine/style-variables";
import {
  captureViewClone,
  WORKSPACE_TRANSITION_CARD_ATTR,
  WORKSPACE_TRANSITION_END_ATTR,
  WORKSPACE_TRANSITION_LABEL_ATTR,
  WORKSPACE_TRANSITION_FRAME_ATTR,
  WORKSPACE_TRANSITION_LAYER_ATTR,
  WORKSPACE_TRANSITION_VIEWPORT_ATTR,
} from "./dom-view-capture";
import { leafMotionFrameLoop } from "./leaf-motion-dom";
import { isDevelopment } from "./development";
import { pageFrame, scrollPaddingPx, type PageFrameRect, type PageInset } from "./page-frame";
import { cn } from "./cn";
import { resolveSurfaceInk, resolveWorkspaceTransition, useTilingTheme } from "./theme";
import { useLatestRef } from "./use-latest-ref";
import { useMirroredState } from "./use-mirrored-state";
import {
  DEFAULT_WORKSPACE_TRANSITION_DURATION_MS,
  resolveTransitionMode,
  sampleTransitionEase,
  transitionTransform,
  unitProgressFromSigned,
  type TilingWorkspaceTransitionDirection,
  type TilingWorkspaceTransitionLayerStyle,
  type TilingWorkspaceTransitionMode,
  type TilingWorkspaceTransitionTransform,
} from "../engine/workspace-transition";

/** Phase of {@link useWorkspaceTransition}. */
export type WorkspaceTransitionPhase = "idle" | "scrubbing" | "settling";

/** Why the stage released the clone. */
export type WorkspaceTransitionSettleKind = "commit" | "cancel";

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

/**
 * What the incoming slot shows while a swipe is held: the workspace's name and its panes' titles, drawn from the set,
 * mounting no pane. A peek runs nothing.
 */
export interface TilingWorkspaceTransitionCard {
  /** The workspace's name. */
  readonly name: string;
  /** Its panes' titles, up to four. */
  readonly titles: ReadonlyArray<string>;
  /** How many more panes it has than `titles` lists (shown as "+N"). */
  readonly more: number;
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
 * Props of {@link WorkspaceTransitionStage}. The stage wraps the live
 * incoming tree and paints the clone as an absolutely positioned overlay.
 * Imperative control is the ref ({@link UseWorkspaceTransitionResult});
 * `progress` is the swipe feed (non-null → `scrub`).
 */
export interface WorkspaceTransitionStageProps {
  /** Viewport cloned on `begin`. Typically an ancestor of this stage. */
  readonly viewportRef: React.RefObject<HTMLElement | null>;
  /** Live incoming tree. */
  readonly children?: React.ReactNode;
  /** Requested paint mode. Default `"none"`. */
  readonly mode?: TilingWorkspaceTransitionMode;
  /** Timed duration. Default theme / 200 ms. */
  readonly durationMs?: number;
  /** CSS easing token. Default theme / drag-hop easing. */
  readonly easing?: string;
  /**
   * Signed swipe progress (`−1..1`). While non-null the stage is scrubbed
   * (no timer). `finish` is still explicit.
   */
  readonly progress?: number | null;
  /** Fired after the clone is removed. */
  readonly onSettled?: (kind: WorkspaceTransitionSettleKind) => void;
  /** Override `prefers-reduced-motion` (tests / hosts that already track it). */
  readonly reducedMotion?: boolean;
  /** Optional class on the stage root. */
  readonly className?: string;
  /** The swipe cues to draw (`interaction.workspaces.switch.cues`). */
  readonly cues?: ResolvedTilingSwipeCues;
  /** The words a `"wall"` shows at each end (the host's). */
  readonly endLabels?: { readonly first: string | null; readonly last: string | null };
  /** Every change of the unit progress, the settle's included. */
  readonly onProgress?: (unitProgress: number) => void;
}

function layerToStyle(
  layer: TilingWorkspaceTransitionLayerStyle,
): React.CSSProperties {
  return {
    transform: layer.transform,
    opacity: layer.opacity,
  };
}

function stylesFor(
  unitProgress: number,
  direction: TilingWorkspaceTransitionDirection | null,
  mode: TilingWorkspaceTransitionMode,
): { outgoing: React.CSSProperties; incoming: React.CSSProperties } {
  if (direction == null || mode === "none") {
    const idle: TilingWorkspaceTransitionTransform = transitionTransform(
      0,
      "next",
      "none",
    );
    return {
      outgoing: layerToStyle(idle.outgoing),
      incoming: layerToStyle(idle.incoming),
    };
  }
  const sampled: TilingWorkspaceTransitionTransform = transitionTransform(
    unitProgress,
    direction,
    mode,
  );
  return {
    outgoing: layerToStyle(sampled.outgoing),
    incoming: layerToStyle(sampled.incoming),
  };
}

/**
 * Tracks `(prefers-reduced-motion: reduce)`. SSR-safe: starts `false` and
 * reconciles on mount. Local copy — the renderer exports the same hook
 * but this module must not import `tiling-renderer.tsx`.
 */
function usePrefersReducedMotion(override?: boolean): boolean {
  const [matches, setMatches] = React.useState<boolean>(override ?? false);
  React.useEffect((): (() => void) | void => {
    if (override !== undefined) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- an override given after mount takes over from the media query
      setMatches(override);
      return;
    }
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const query: MediaQueryList = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    setMatches(query.matches);
    const handleChange = (event: MediaQueryListEvent): void => {
      setMatches(event.matches);
    };
    query.addEventListener("change", handleChange);
    return (): void => {
      query.removeEventListener("change", handleChange);
    };
  }, [override]);
  return override ?? matches;
}

function disposeClone(node: HTMLElement | null): void {
  if (node == null) {
    return;
  }
  if (node.parentNode != null) {
    node.parentNode.removeChild(node);
  }
}

/**
 * Imperative workspace-switch transition. `begin` freezes the outgoing
 * viewport; `scrub` follows swipe progress; `finish` runs the timed
 * commit / cancel curve and drops the clone.
 */
export function useWorkspaceTransition(
  options: UseWorkspaceTransitionOptions,
): UseWorkspaceTransitionResult {
  // Taken apart at once: `viewportRef` passes on as a ref, the other fields are plain values.
  const {
    viewportRef,
    mode,
    durationMs: askedDurationMs,
    onSettled,
    reducedMotion: askedReducedMotion,
    cues,
    onProgress,
  } = options;
  const theme = useTilingTheme();
  const themeTokens = resolveWorkspaceTransition(theme);
  const requestedMode: TilingWorkspaceTransitionMode = mode ?? "none";
  const durationMs: number =
    askedDurationMs ?? themeTokens.durationMs ?? DEFAULT_WORKSPACE_TRANSITION_DURATION_MS;
  const reducedMotion: boolean = usePrefersReducedMotion(askedReducedMotion);
  const onSettledRef = useLatestRef(onSettled);

  const [phase, setPhase] = React.useState<WorkspaceTransitionPhase>("idle");
  // Each mirror holds the newest value asked for: a render that lacks a pending update never puts an older one back.
  const [activeMode, setActiveMode, activeModeRef] =
    useMirroredState<TilingWorkspaceTransitionMode>("none");
  const [direction, setDirection, directionRef] =
    useMirroredState<TilingWorkspaceTransitionDirection | null>(null);
  const [unitProgress, setUnitProgress, unitProgressRef] = useMirroredState<number>(0);
  const [outgoingNode, setOutgoingNode] = React.useState<HTMLElement | null>(
    null,
  );

  // Written with every set of its state, so it holds the newest value asked for; also cleared alone when the
  // component unmounts (the clone is disposed, and no state is set then).
  const outgoingNodeRef = React.useRef<HTMLElement | null>(outgoingNode);
  const requestedModeRef = React.useRef<TilingWorkspaceTransitionMode>(
    requestedMode,
  );
  // eslint-disable-next-line react-hooks/refs -- an on-purpose render write: `begin` reads it from `getSnapshotBeforeUpdate`, before insertion effects run; a pull reads it too, so a render React throws away can leave its value until the next commit
  requestedModeRef.current = requestedMode;
  const reducedMotionRef = React.useRef<boolean>(reducedMotion);
  // eslint-disable-next-line react-hooks/refs -- an on-purpose render write: `begin` reads it from `getSnapshotBeforeUpdate`, before insertion effects run; a pull reads it too, so a render React throws away can leave its value until the next commit
  reducedMotionRef.current = reducedMotion;
  const durationMsRef = useLatestRef<number>(durationMs);
  const rafRef = React.useRef<number | null>(null);
  const onProgressRef = useLatestRef(onProgress);

  // A swipe's stage: the card in the incoming slot, and the commit's hand-over (the unit progress it happened at).
  const [card, setCard] = React.useState<TilingWorkspaceTransitionCard | null>(null);
  const [handoverAt, setHandoverAt] = React.useState<number | null>(null);
  // The band: a finger past an end, or the spring taking it back.
  const [pulled, setPulled] = React.useState<{ offsetPx: number; pastEnd: "first" | "last" } | null>(null);
  const pulledRef = React.useRef<{ offsetPx: number; pastEnd: "first" | "last" } | null>(null);
  const bandSpringRef = React.useRef<{ readonly dispose: () => void } | null>(null);

  const report = React.useCallback((unit: number): void => {
    onProgressRef.current?.(unit);
  }, [onProgressRef]);

  const cancelRaf = React.useCallback((): void => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const releaseClone = React.useCallback((): void => {
    disposeClone(outgoingNodeRef.current);
    outgoingNodeRef.current = null;
    setOutgoingNode(null);
  }, []);

  const settle = React.useCallback(
    (kind: WorkspaceTransitionSettleKind): void => {
      cancelRaf();
      releaseClone();
      setPhase("idle");
      setActiveMode("none");
      setDirection(null);
      setUnitProgress(0);
      setCard(null);
      setHandoverAt(null);
      onSettledRef.current?.(kind);
    },
    [cancelRaf, onSettledRef, releaseClone, setActiveMode, setDirection, setUnitProgress],
  );

  const begin = React.useCallback(
    (input: {
      direction: TilingWorkspaceTransitionDirection;
      mode?: TilingWorkspaceTransitionMode;
      card?: TilingWorkspaceTransitionCard;
    }): void => {
      cancelRaf();
      releaseClone();
      // A band in flight (a finger past an end, or its spring) gives way to the transition.
      bandSpringRef.current?.dispose();
      bandSpringRef.current = null;
      pulledRef.current = null;
      setPulled(null);
      setCard(null);
      setHandoverAt(null);
      const requested: TilingWorkspaceTransitionMode =
        input.mode ?? requestedModeRef.current;
      const viewport: HTMLElement | null = viewportRef.current;
      const withoutCapture: TilingWorkspaceTransitionMode = resolveTransitionMode(
        requested,
        { reducedMotion: reducedMotionRef.current, degraded: false },
      );
      if (withoutCapture === "none" || viewport == null) {
        setPhase("idle");
        setActiveMode("none");
        setDirection(input.direction);
        setUnitProgress(0);
        return;
      }
      const captured = captureViewClone(viewport);
      const resolved: TilingWorkspaceTransitionMode = resolveTransitionMode(
        requested,
        {
          reducedMotion: reducedMotionRef.current,
          degraded: captured.degraded,
        },
      );
      if (resolved === "none") {
        disposeClone(captured.node);
        setPhase("idle");
        setActiveMode("none");
        setDirection(input.direction);
        setUnitProgress(0);
        return;
      }
      outgoingNodeRef.current = captured.node;
      setOutgoingNode(captured.node);
      setPhase("scrubbing");
      setActiveMode(resolved);
      setDirection(input.direction);
      setUnitProgress(0);
      // The incoming slot shows the card, not the live tree (still the outgoing workspace until the commit).
      setCard(input.card ?? null);
    },
    [cancelRaf, releaseClone, setActiveMode, setDirection, setUnitProgress, viewportRef],
  );

  const scrub = React.useCallback((progress: number): void => {
    const currentDirection: TilingWorkspaceTransitionDirection | null =
      directionRef.current;
    if (currentDirection == null || activeModeRef.current === "none") {
      return;
    }
    if (outgoingNodeRef.current == null) {
      return;
    }
    cancelRaf();
    const unit: number = unitProgressFromSigned(progress, currentDirection);
    setUnitProgress(unit);
    setPhase("scrubbing");
    report(unit);
  }, [activeModeRef, cancelRaf, directionRef, report, setUnitProgress]);

  const finish = React.useCallback(
    (kind: WorkspaceTransitionSettleKind): void => {
      const currentDirection: TilingWorkspaceTransitionDirection | null =
        directionRef.current;
      const currentMode: TilingWorkspaceTransitionMode = activeModeRef.current;
      if (currentDirection == null) {
        return;
      }
      if (currentMode === "none" || outgoingNodeRef.current == null) {
        settle(kind);
        return;
      }
      const target: number = kind === "commit" ? 1 : 0;
      const from: number = unitProgressRef.current;
      const duration: number = durationMsRef.current;
      cancelRaf();
      // The commit has put the incoming tree in the DOM: it shows under the card, which fades over the settle.
      if (kind === "commit") setHandoverAt(from);
      if (duration <= 0 || from === target) {
        setUnitProgress(target);
        report(target);
        settle(kind);
        return;
      }
      setPhase("settling");
      // A swipe settles on the stage's own timed curve (the theme's `durationMs`), from where the finger left it; the
      // cues, the card's fade and the swipe's position all follow its unit progress.
      const startedAt: number = performance.now();
      const tick = (now: number): void => {
        const t: number = Math.min(1, (now - startedAt) / duration);
        const eased: number = sampleTransitionEase(t);
        const next: number = from + (target - from) * eased;
        setUnitProgress(next);
        report(next);
        if (t >= 1) {
          rafRef.current = null;
          settle(kind);
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [activeModeRef, cancelRaf, directionRef, durationMsRef, settle, report, setUnitProgress, unitProgressRef],
  );

  const stopBandSpring = React.useCallback((): void => {
    bandSpringRef.current?.dispose();
    bandSpringRef.current = null;
  }, []);

  const pull = React.useCallback(
    (offsetPx: number, pastEnd: "first" | "last"): void => {
      if (requestedModeRef.current === "none" || reducedMotionRef.current || !Number.isFinite(offsetPx)) {
        return;
      }
      stopBandSpring();
      const next = { offsetPx, pastEnd };
      pulledRef.current = next;
      setPulled(next);
    },
    [stopBandSpring],
  );

  const releasePull = React.useCallback((): void => {
    const from = pulledRef.current;
    if (from == null || bandSpringRef.current != null) {
      return;
    }
    // The band springs back with the stage's own settle.
    const value: MotionValue<number, Settle<number>> = settleValue(leafMotionFrameLoop(), from.offsetPx, {
      omega: SETTLE_TEMPO.default,
      restDelta: BAND_REST_DELTA_PX,
      reducedMotion: (): boolean => reducedMotionRef.current,
    });
    const stopDraw: () => void = value.subscribe((offsetPx: number): void => {
      const next = { offsetPx, pastEnd: from.pastEnd };
      pulledRef.current = next;
      setPulled(next);
    });
    const stopRest: () => void = value.onSettle((): void => {
      stopBandSpring();
      pulledRef.current = null;
      setPulled(null);
    });
    bandSpringRef.current = {
      dispose: (): void => {
        stopDraw();
        stopRest();
        value.dispose();
      },
    };
    value.set(0);
  }, [stopBandSpring]);

  React.useEffect((): (() => void) => {
    return (): void => {
      cancelRaf();
      stopBandSpring();
      disposeClone(outgoingNodeRef.current);
      outgoingNodeRef.current = null;
    };
  }, [cancelRaf, stopBandSpring]);

  const between: TilingSwipeCuesBetween | null = cues?.between ?? null;
  const painted =
    between != null && card != null && direction != null && activeMode === "slide"
      ? slideStylesWithCues(unitProgress, direction, swipeBetweenFrame(unitProgress, between, activeMode), handoverAt != null)
      : stylesFor(unitProgress, direction, activeMode);
  const cardOpacity: number =
    handoverAt == null ? 1 : handoverAt >= 1 ? 0 : Math.max(0, Math.min(1, (1 - unitProgress) / (1 - handoverAt)));

  return {
    begin,
    scrub,
    finish,
    phase,
    activeMode,
    direction,
    unitProgress,
    outgoingNode,
    outgoingStyle: painted.outgoing,
    incomingStyle: painted.incoming,
    card,
    cardOpacity,
    treeHidden: card != null && handoverAt == null,
    pulled,
    pull,
    releasePull,
  };
}

/** The band's rest (px). */
const BAND_REST_DELTA_PX: number = 0.5;

/**
 * The slide with the `between` cue: the two layers a gap apart (`gapPx`), both scaled by `scale` (`cards`), so the
 * outgoing page leaves by one page plus the gap and the incoming one arrives from one page plus the gap away.
 */
function slideStylesWithCues(
  unit: number,
  direction: TilingWorkspaceTransitionDirection,
  frame: TilingSwipeBetweenFrame,
  treeShown: boolean,
): { outgoing: React.CSSProperties; incoming: React.CSSProperties } {
  const sign: number = direction === "next" ? 1 : -1;
  const u: number = Math.min(1, Math.max(0, unit));
  // Written rounded: no float noise in the style (`22.400000000000002px`).
  const r = (value: number): number => Math.round(value * 1e4) / 1e4 + 0;
  const scale: string = frame.scale === 1 ? "" : ` scale(${r(frame.scale)})`;
  const framed: React.CSSProperties = cueFrameStyle(frame.frameOpacity);
  return {
    outgoing: {
      transform: `translateX(calc(${r(-sign * u * 100)}% + ${r(-sign * u * frame.gapPx)}px))${scale}`,
      opacity: 1,
      ...framed,
    },
    incoming: {
      transform: `translateX(calc(${r(sign * (1 - u) * 100)}% + ${r(sign * (1 - u) * frame.gapPx)}px))${scale}`,
      opacity: 1,
      // While the tree is hidden behind the card, the card carries the frame (a hidden element paints none).
      ...(treeShown ? framed : {}),
    },
  };
}

/** The `cards` frame at `opacity` (none at 0). */
function cueFrameStyle(opacity: number): React.CSSProperties {
  return opacity > 0
    ? { outline: `1.5px solid rgb(127 127 127 / ${Math.round(opacity * 1e4) / 1e4})`, outlineOffset: "-1px", borderRadius: 14 }
    : {};
}

const STAGE_ROOT_STYLE: React.CSSProperties = {
  position: "relative",
  width: "100%",
  height: "100%",
  overflow: "hidden",
};

const LAYER_BASE_STYLE: React.CSSProperties = {
  position: "absolute",
  inset: 0,
  overflow: "hidden",
  pointerEvents: "none",
  zIndex: 1,
};

const INCOMING_BASE_STYLE: React.CSSProperties = {
  position: "relative",
  width: "100%",
  height: "100%",
  zIndex: 0,
};

/** A page stage's root: in the document's flow, clipped sideways without becoming a scroll container. */
const PAGE_ROOT_STYLE: React.CSSProperties = {
  position: "relative",
  overflowX: "clip",
};

/** A page stage's live layer: in flow; the host's page. */
const PAGE_LIVE_BASE_STYLE: React.CSSProperties = {
  position: "relative",
};

/** The layer a page stage's frame is drawn in: the screen, whatever the page's scroll. */
const PAGE_VIEWPORT_LAYER_STYLE: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  pointerEvents: "none",
  zIndex: 1,
};

/** The frame: the part of the page on screen. It clips every cue. */
const PAGE_FRAME_BASE_STYLE: React.CSSProperties = {
  position: "absolute",
  overflow: "hidden",
  pointerEvents: "none",
};

/** The frame's stand-in for the live page: the card and the `cards` outline move with it. */
const PAGE_INCOMING_SLOT_STYLE: React.CSSProperties = {
  position: "absolute",
  inset: 0,
  zIndex: 0,
};

/** `style` without the outline a `cards` cue draws (the frame's slot carries it in a page stage, not the live page). */
function withoutOutline(style: React.CSSProperties): React.CSSProperties {
  const { outline: _outline, outlineOffset: _offset, borderRadius: _radius, ...rest } = style;
  return rest;
}

/** Where a stage draws: in its own box (the renderer's viewport), or over the part of a document page on screen. */
export type WorkspaceTransitionGeometry = "box" | "page";

/** Props of {@link WorkspaceTransitionStageView} (internal). */
export interface WorkspaceTransitionStageViewProps extends Omit<WorkspaceTransitionStageProps, "viewportRef"> {
  readonly geometry: WorkspaceTransitionGeometry;
  /** `"box"`: the viewport cloned on `begin`. `"page"`: unused (the stage captures its own live layer). */
  readonly viewportRef?: React.RefObject<HTMLElement | null>;
  /** `"page"`: the root's style, after the stage's own. */
  readonly style?: React.CSSProperties;
  /** `"page"`: a touch swipe runs on the root (it keeps vertical pan and pinch zoom for the browser). */
  readonly touchSwipe?: boolean;
  /** `"page"`: the root element, for the swipe that runs on it. */
  readonly rootRef?: React.Ref<HTMLDivElement>;
}

/** The handle of a {@link WorkspaceTransitionStageView} (internal). */
export interface WorkspaceTransitionStageHandle extends UseWorkspaceTransitionResult {
  /** The width its pages slide by, the gap left out (px). 0 with no layout. */
  readonly widthPx: () => number;
}

/**
 * Visual workspace-switch stage: an absolutely positioned overlay (the
 * frozen outgoing clone) over the live incoming tree. Drive it through the
 * imperative ref (`begin` / `scrub` / `finish`) or feed swipe `progress`.
 */
export const WorkspaceTransitionStage = React.forwardRef<
  UseWorkspaceTransitionResult,
  WorkspaceTransitionStageProps
>(function WorkspaceTransitionStage(
  props: WorkspaceTransitionStageProps,
  ref: React.ForwardedRef<UseWorkspaceTransitionResult>,
): React.ReactElement {
  // The view's handle has all of this one's parts and the width the swipe needs: the ref only takes less of it.
  return <WorkspaceTransitionStageView {...props} geometry="box" ref={ref as React.Ref<WorkspaceTransitionStageHandle>} />;
});

/**
 * The stage, in either geometry (internal). `"box"` is {@link WorkspaceTransitionStage}. `"page"` wraps a page the
 * document scrolls: the live page stays in flow, and while a swipe or a switch is in flight the clone, the card, the
 * band and the end cue are drawn in a fixed frame over the part of the page on screen, measured on every drawn frame.
 */
export const WorkspaceTransitionStageView = React.forwardRef<
  WorkspaceTransitionStageHandle,
  WorkspaceTransitionStageViewProps
>(function WorkspaceTransitionStageView(
  props: WorkspaceTransitionStageViewProps,
  ref: React.ForwardedRef<WorkspaceTransitionStageHandle>,
): React.ReactElement {
  const page: boolean = props.geometry === "page";
  const incomingRef = React.useRef<HTMLDivElement | null>(null);
  const transition = useWorkspaceTransition({
    viewportRef: page ? incomingRef : (props.viewportRef ?? incomingRef),
    mode: props.mode,
    durationMs: props.durationMs,
    easing: props.easing,
    onSettled: props.onSettled,
    reducedMotion: props.reducedMotion,
    cues: props.cues,
    endLabels: props.endLabels,
    onProgress: props.onProgress,
  });

  // A page records where its root was on screen at `begin`: the clone keeps what was on screen there, whatever the
  // host scrolls afterwards.
  const pageRootRef = React.useRef<HTMLDivElement | null>(null);
  // One callback for the root's ref: a new one each render would detach and attach the root on every drawn frame.
  const hostRootRef: React.Ref<HTMLDivElement> | undefined = props.rootRef;
  const setPageRoot = React.useCallback(
    (element: HTMLDivElement | null): void => {
      pageRootRef.current = element;
      assignRef(hostRootRef, element);
    },
    [hostRootRef],
  );
  const pageFrameStateRef = React.useRef<PageFrameState>(newPageFrameState());
  const transitionBegin: UseWorkspaceTransitionResult["begin"] = transition.begin;
  const pageBegin: UseWorkspaceTransitionResult["begin"] = React.useCallback(
    (input: Parameters<UseWorkspaceTransitionResult["begin"]>[0]): void => {
      pageFrameStateRef.current.beginRootTop = pageRootRef.current?.getBoundingClientRect().top ?? null;
      transitionBegin(input);
    },
    [transitionBegin],
  );
  // A page's frame is as wide as its root, whatever the root's padding; a box's pages are its own content's width.
  const widthPx = React.useCallback(
    (): number => (page ? pageRootRef : incomingRef).current?.clientWidth ?? 0,
    [page],
  );
  React.useImperativeHandle(
    ref,
    (): WorkspaceTransitionStageHandle => ({ ...transition, widthPx, ...(page ? { begin: pageBegin } : null) }),
    [page, transition, pageBegin, widthPx],
  );
  const theme = useTilingTheme();

  const progress: number | null | undefined = props.progress;
  const scrub: UseWorkspaceTransitionResult["scrub"] = transition.scrub;
  React.useEffect((): void => {
    if (progress == null) {
      return;
    }
    scrub(progress);
  }, [progress, scrub]);

  const overlayRef = React.useRef<HTMLDivElement | null>(null);
  const outgoingNode: HTMLElement | null = transition.outgoingNode;
  React.useLayoutEffect((): (() => void) => {
    const host: HTMLDivElement | null = overlayRef.current;
    if (host == null) {
      return (): void => {};
    }
    host.replaceChildren();
    if (outgoingNode != null) {
      host.appendChild(outgoingNode);
    }
    return (): void => {
      host.replaceChildren();
    };
  }, [outgoingNode]);

  const showOverlay: boolean = outgoingNode != null;
  const pulled = transition.pulled ?? null;
  const motionStyle: React.CSSProperties | undefined =
    transition.phase === "idle" && pulled == null
      ? undefined
      : { willChange: "transform, opacity" };
  const card: TilingWorkspaceTransitionCard | null = transition.card ?? null;
  const cues: ResolvedTilingSwipeCues | undefined = props.cues;
  const between =
    card != null && cues != null && transition.direction != null
      ? swipeBetweenFrame(transition.unitProgress, cues.between, transition.activeMode)
      : null;
  // With `label` the gap's chip carries the name; the card's header then leaves it out (the name shows once).
  const chipName: boolean = between != null && cues?.between === "label" && between.gapPx > 0;
  // `gap` and `label` shade the strip between the two pages; `label` puts the name chip inside it.
  const bandShown: boolean =
    between != null && (cues?.between === "gap" || cues?.between === "label") && between.gapPx > 0;
  // The band moves the live tree; nothing else is in flight while it does.
  const pulledStyle: React.CSSProperties | null =
    pulled != null && transition.phase === "idle" ? { transform: `translateX(${pulled.offsetPx}px)` } : null;
  const treeHidden: boolean = transition.treeHidden === true;

  // Hiding the live tree can take focus from it (a hidden element is blurred). A swipe that is let go gives it back.
  const focusedRef = React.useRef<HTMLElement | null>(null);
  React.useLayoutEffect((): void => {
    if (treeHidden) {
      const active: Element | null = document.activeElement;
      if (active instanceof HTMLElement && incomingRef.current?.contains(active) === true) {
        focusedRef.current = active;
      }
      return;
    }
    const before: HTMLElement | null = focusedRef.current;
    focusedRef.current = null;
    // Handed over (a commit): the new workspace's focus is the renderer's; only a cancel restores.
    if (before == null || card != null || !before.isConnected) return;
    if (document.activeElement == null || document.activeElement === document.body) {
      before.focus({ preventScroll: true });
    }
  }, [treeHidden, card]);

  const cardElement: React.ReactElement | null =
    card != null ? (
      <WorkspaceCard
        card={card}
        showName={!chipName}
        opacity={transition.cardOpacity ?? 1}
        frame={treeHidden && between != null ? cueFrameStyle(between.frameOpacity) : null}
        enteringEdge={transition.direction === "prev" ? "end" : "start"}
        theme={theme}
      />
    ) : null;
  const bandElement: React.ReactElement | null =
    bandShown && card != null && between != null && transition.direction != null ? (
      <BetweenBand
        name={chipName ? card.name : null}
        direction={transition.direction}
        unitProgress={transition.unitProgress}
        gapPx={between.gapPx}
        chipOpacity={between.labelOpacity}
      />
    ) : null;
  const endElement: React.ReactElement | null =
    pulled != null && transition.phase === "idle" && cues != null && cues.ends !== "band" && pulled.offsetPx !== 0 ? (
      <EndArea
        pastEnd={pulled.pastEnd}
        widthPx={Math.abs(pulled.offsetPx)}
        label={cues.ends === "wall" ? (props.endLabels?.[pulled.pastEnd] ?? null) : null}
      />
    ) : null;
  const overlayElement: React.ReactElement = showOverlay ? (
    <div
      ref={overlayRef}
      aria-hidden="true"
      {...{ [WORKSPACE_TRANSITION_LAYER_ATTR]: "" }}
      style={{
        ...LAYER_BASE_STYLE,
        ...transition.outgoingStyle,
        ...motionStyle,
      }}
    />
  ) : (
    <div ref={overlayRef} hidden data-hpt-workspace-transition-slot="" />
  );

  // A page: from `begin` or the first pull until the settle ends or the band's spring rests.
  const inFlight: boolean = transition.phase !== "idle" || pulled != null || outgoingNode != null;
  usePageFrame(page && inFlight, pageRootRef, incomingRef, pageFrameStateRef, outgoingNode);

  if (page) {
    return (
      <div
        ref={setPageRoot}
        className={props.className}
        data-hpt-workspace-transition=""
        data-hpt-workspace-transition-geometry="page"
        style={{
          ...PAGE_ROOT_STYLE,
          ...(props.touchSwipe === true ? { touchAction: "pan-y pinch-zoom" } : null),
          ...props.style,
        }}
      >
        <div
          ref={incomingRef}
          data-hpt-workspace-transition-incoming=""
          style={{
            ...PAGE_LIVE_BASE_STYLE,
            // The live page moves and scales with the incoming side; the outline is the frame's. At rest: no style.
            ...(inFlight ? withoutOutline(transition.incomingStyle) : null),
            ...pulledStyle,
            ...motionStyle,
            // Held, before the commit: the live page is still the outgoing workspace. The card stands in for it.
            ...(treeHidden ? { visibility: "hidden" } : null),
          }}
        >
          {props.children}
        </div>
        {inFlight ? (
          <div aria-hidden="true" {...{ [WORKSPACE_TRANSITION_VIEWPORT_ATTR]: "" }} style={PAGE_VIEWPORT_LAYER_STYLE}>
            <div {...{ [WORKSPACE_TRANSITION_FRAME_ATTR]: "" }} style={PAGE_FRAME_BASE_STYLE}>
              <div
                data-hpt-workspace-transition-slot-incoming=""
                style={{ ...PAGE_INCOMING_SLOT_STYLE, ...transition.incomingStyle, ...motionStyle }}
              >
                {cardElement}
              </div>
              {bandElement}
              {endElement}
              {overlayElement}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={props.className}
      data-hpt-workspace-transition=""
      style={STAGE_ROOT_STYLE}
    >
      <div
        ref={incomingRef}
        data-hpt-workspace-transition-incoming=""
        style={{
          ...INCOMING_BASE_STYLE,
          ...transition.incomingStyle,
          ...pulledStyle,
          ...motionStyle,
          // Held, before the commit: the live tree is still the outgoing workspace. The card stands in for it.
          ...(treeHidden ? { visibility: "hidden" } : null),
        }}
      >
        {props.children}
        {cardElement}
      </div>
      {bandElement}
      {endElement}
      {overlayElement}
    </div>
  );
});

function assignRef<T>(ref: React.Ref<T> | undefined, value: T): void {
  if (typeof ref === "function") {
    ref(value);
  } else if (ref != null) {
    (ref as React.RefObject<T>).current = value;
  }
}

/** The insets a pinned bar covers, read from the document's `scroll-padding` (the platform's word for it). */
function readPageInset(viewportHeight: number): PageInset {
  if (typeof document === "undefined") {
    return { top: 0, bottom: 0 };
  }
  const scroller: Element = document.scrollingElement ?? document.documentElement;
  const computed: CSSStyleDeclaration = getComputedStyle(scroller);
  const warn = (value: string): void => {
    if (isDevelopment()) {
      // eslint-disable-next-line no-console -- a one-line note on a value the stage cannot read
      console.warn(`[hypr-tiling] scroll-padding "${value}" can't be read as px; the page stage uses 0 for it.`);
    }
  };
  return {
    top: scrollPaddingPx(computed.getPropertyValue("scroll-padding-top"), viewportHeight, warn),
    bottom: scrollPaddingPx(computed.getPropertyValue("scroll-padding-bottom"), viewportHeight, warn),
  };
}

/** What a page stage keeps between drawn frames of one flight. */
interface PageFrameState {
  /** The root's on-screen top when the outgoing page was captured (`begin`). */
  beginRootTop: number | null;
  /** The insets, read once per flight. */
  inset: PageInset | null;
  /** The development warning was given (once per mount). */
  warned: boolean;
}

function newPageFrameState(): PageFrameState {
  return { beginRootTop: null, inset: null, warned: false };
}

/**
 * Draw one frame of a page stage, measured where it is drawn: the viewport layer's rect (the screen the fixed layer
 * lays out against), the root's rect and the insets place the frame; the live page scales about the frame's centre; the
 * clone keeps what was on screen at `begin`, by a shift on the cloned node (its layer keeps the slide's transform).
 */
function drawPageFrame(
  state: PageFrameState,
  root: HTMLDivElement | null,
  live: HTMLDivElement | null,
  clone: HTMLElement | null,
  /** A drawn frame (not a scroll or resize between frames, where the layer's box can be caught mid-change). */
  drawn: boolean,
): void {
  const layer: HTMLElement | null | undefined = root?.querySelector<HTMLElement>(
    `:scope > [${WORKSPACE_TRANSITION_VIEWPORT_ATTR}]`,
  );
  const frameElement: HTMLElement | null | undefined = layer?.querySelector<HTMLElement>(
    `:scope > [${WORKSPACE_TRANSITION_FRAME_ATTR}]`,
  );
  if (root == null || live == null || layer == null || frameElement == null) {
    return;
  }
  const viewport: DOMRect = layer.getBoundingClientRect();
  const rootRect: DOMRect = root.getBoundingClientRect();
  // The screen: what is visible of the page (the document element's client box). The layer's rect is it too, unless an
  // ancestor makes a containing block for fixed elements.
  const scrollingElement: Element = document.documentElement;
  const screen = { top: 0, left: 0, width: scrollingElement.clientWidth, height: scrollingElement.clientHeight };
  // A containing block shows as an offset layer (its size alone may differ from the client box on a phone).
  if (drawn && !state.warned && (Math.abs(viewport.top) > 1 || Math.abs(viewport.left) > 1)) {
    state.warned = true;
    if (isDevelopment()) {
      // eslint-disable-next-line no-console -- a one-time note on a page the stage can't follow exactly
      console.warn(
        "[hypr-tiling] An ancestor of the page stage makes a containing block for fixed elements (a transform, filter, contain or the like), so the swipe's cues can lag while the page scrolls.",
      );
    }
  }
  state.inset ??= readPageInset(screen.height);
  const frame: PageFrameRect | null = pageFrame(rootRect, viewport, screen, state.inset);
  if (frame == null) {
    frameElement.style.display = "none";
    return;
  }
  frameElement.style.display = "";
  frameElement.style.top = `${frame.top}px`;
  frameElement.style.left = `${frame.left}px`;
  frameElement.style.width = `${frame.width}px`;
  frameElement.style.height = `${frame.height}px`;
  // The live page's own box, unaffected by its transform: the root's plus its layout offset.
  const liveTop: number = rootRect.top + live.offsetTop - viewport.top;
  const liveLeft: number = rootRect.left + live.offsetLeft - viewport.left;
  live.style.transformOrigin = `${frame.left + frame.width / 2 - liveLeft}px ${frame.top + frame.height / 2 - liveTop}px`;
  if (clone != null) {
    const beginTop: number = (state.beginRootTop ?? rootRect.top) - viewport.top;
    clone.style.position = "absolute";
    clone.style.top = "0px";
    clone.style.left = `${live.offsetLeft}px`;
    clone.style.margin = "0px";
    clone.style.width = `${live.offsetWidth}px`;
    clone.style.transform = `translateY(${beginTop + live.offsetTop - frame.top}px)`;
  }
}

/** The end of a flight: the live page keeps no origin; the next flight reads the insets again. */
function clearPageFrame(state: PageFrameState, live: HTMLDivElement | null): void {
  state.inset = null;
  state.beginRootTop = null;
  live?.style.removeProperty("transform-origin");
}

/** A page stage's frame on every drawn frame while `active`, and on a scroll or resize between them. */
function usePageFrame(
  active: boolean,
  rootRef: React.RefObject<HTMLDivElement | null>,
  liveRef: React.RefObject<HTMLDivElement | null>,
  stateRef: React.RefObject<PageFrameState>,
  outgoingNode: HTMLElement | null,
): void {
  const cloneRef = React.useRef<HTMLElement | null>(outgoingNode);
  React.useLayoutEffect((): void => {
    cloneRef.current = outgoingNode;
  }, [outgoingNode]);
  const measure = React.useCallback((): void => {
    drawPageFrame(stateRef.current, rootRef.current, liveRef.current, cloneRef.current, false);
  }, [stateRef, rootRef, liveRef]);

  // On every drawn frame while in flight (no dependency list on purpose).
  React.useLayoutEffect((): void => {
    if (active) {
      drawPageFrame(stateRef.current, rootRef.current, liveRef.current, cloneRef.current, true);
    }
  });

  // Cleared when a flight ends, never on a mount (a box stage runs this hook too, always inactive).
  const wasActiveRef = React.useRef<boolean>(false);
  React.useEffect((): (() => void) | void => {
    if (!active) {
      if (wasActiveRef.current) clearPageFrame(stateRef.current, liveRef.current);
      wasActiveRef.current = false;
      return;
    }
    wasActiveRef.current = true;
    window.addEventListener("scroll", measure, { passive: true, capture: true });
    window.addEventListener("resize", measure, { passive: true });
    return (): void => {
      window.removeEventListener("scroll", measure, { capture: true });
      window.removeEventListener("resize", measure);
    };
  }, [active, measure, stateRef, liveRef]);
}


/**
 * The incoming slot's card: the workspace's name and its panes' titles, drawn from the set. It mounts no pane, takes
 * no input and is hidden from assistive tech (the tabs say where the swipe leads). It moves with the incoming layer.
 */
function WorkspaceCard(props: {
  readonly card: TilingWorkspaceTransitionCard;
  readonly showName: boolean;
  readonly opacity: number;
  /** The `cards` frame while the tree is hidden (the card carries it then). */
  readonly frame: React.CSSProperties | null;
  /** The card's edge that comes into view first: its text sits there, so a short hold shows it. */
  readonly enteringEdge: "start" | "end";
  readonly theme: ReturnType<typeof useTilingTheme>;
}): React.ReactElement {
  const { card, theme } = props;
  const ref = React.useRef<HTMLDivElement | null>(null);
  const host: CardHostColors = useCardHostColors(ref);
  // The host's pane colours, where it set them; else the theme's pane surface, with the text colour a built-in one
  // brings (not over a surface the host set), and the inherited one otherwise.
  const textStyle: React.CSSProperties | null = host.text ? { color: styleVariableRef("swipeCardText") } : null;
  return (
    <div
      ref={ref}
      {...{ [WORKSPACE_TRANSITION_CARD_ATTR]: "" }}
      aria-hidden="true"
      inert
      className={cn(theme.paneShell.surface, host.surface ? undefined : resolveSurfaceInk(theme))}
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 2,
        visibility: "visible",
        opacity: props.opacity,
        pointerEvents: "none",
        display: "flex",
        flexDirection: "column",
        alignItems: props.enteringEdge === "end" ? "flex-end" : "flex-start",
        textAlign: props.enteringEdge === "end" ? "right" : "left",
        gap: 8,
        padding: 16,
        boxSizing: "border-box",
        overflow: "hidden",
        ...(host.surface ? { background: styleVariableRef("swipeCardSurface") } : null),
        ...textStyle,
        ...props.frame,
      }}
    >
      {props.showName ? <div className={theme.paneHeader.titleText} style={textStyle ?? undefined}>{card.name}</div> : null}
      {card.titles.map((title: string, index: number) => (
        // Dimmed a little under the name, and still at least 4.5:1 on the pane's own colours.
        <div key={index} className={theme.paneHeader.titleText} style={{ ...textStyle, opacity: CARD_TITLE_OPACITY }}>
          {title}
        </div>
      ))}
      {card.more > 0 ? (
        <div className={theme.paneHeader.titleText} style={{ ...textStyle, opacity: CARD_TITLE_OPACITY }}>
          +{card.more}
        </div>
      ) : null}
    </div>
  );
}

/** The titles' and "+N"'s opacity under the card's name. */
const CARD_TITLE_OPACITY: number = 0.85;

/** Which of the card's custom properties the host set where the card is. */
interface CardHostColors {
  readonly surface: boolean;
  readonly text: boolean;
}

const NO_HOST_COLORS: CardHostColors = { surface: false, text: false };

/**
 * Reads, before the card paints, whether the host set `--hpt-swipe-card-surface` and `--hpt-swipe-card-text` where the
 * card is. An unset property can't fall back to a theme class from inline CSS, so the card uses each only when set.
 */
function useCardHostColors(ref: React.RefObject<HTMLElement | null>): CardHostColors {
  const [colors, setColors] = React.useState<CardHostColors>(NO_HOST_COLORS);
  React.useLayoutEffect((): void => {
    const element: HTMLElement | null = ref.current;
    if (element == null) return;
    const computed: CSSStyleDeclaration = getComputedStyle(element);
    const surface: boolean = computed.getPropertyValue(TILING_STYLE_VARIABLES.swipeCardSurface.name).trim() !== "";
    const text: boolean = computed.getPropertyValue(TILING_STYLE_VARIABLES.swipeCardText.name).trim() !== "";
    if (surface || text) setColors({ surface, text });
  }, [ref]);
  return colors;
}


/**
 * The name pill's look (`label`): CSS custom properties a host sets so the pill looks like its active workspace tab,
 * the tab the swipe leads to. Each falls back to a plain pill: the band's grey one step stronger, the page's text
 * (`currentColor` on `color` is the inherited colour). A fallback of `inherit` on an inherited property inherits
 * either way.
 */
const SWIPE_CHIP_STYLE: Readonly<Record<string, string>> = {
  background: styleVariableRef("swipeChipColor"),
  color: styleVariableRef("swipeChipText"),
  border: styleVariableRef("swipeChipBorder"),
  borderRadius: styleVariableRef("swipeChipRadius"),
  fontFamily: styleVariableRef("swipeChipFont"),
  textTransform: styleVariableRef("swipeChipTransform"),
  letterSpacing: styleVariableRef("swipeChipTracking"),
};

/**
 * The shaded strip between the two pages (`between: "gap"` and `"label"`): a flat tint, `--hpt-swipe-gap-color`. With
 * `label` it holds the incoming workspace's name in a pill styled by `--hpt-swipe-chip-*` (like the host's active
 * workspace tab), faded by the crossing.
 */
function BetweenBand(props: {
  readonly name: string | null;
  readonly direction: TilingWorkspaceTransitionDirection;
  readonly unitProgress: number;
  readonly gapPx: number;
  readonly chipOpacity: number;
}): React.ReactElement {
  const u: number = Math.min(1, Math.max(0, props.unitProgress));
  // The gap runs beside the outgoing page's leading edge: its right edge going next, its left edge going back.
  const left: string =
    props.direction === "next"
      ? `calc(${(1 - u) * 100}% - ${u * props.gapPx}px)`
      : `calc(${u * 100}% + ${u * props.gapPx - props.gapPx}px)`;
  return (
    <div
      {...{ [WORKSPACE_TRANSITION_LABEL_ATTR]: "" }}
      aria-hidden="true"
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left,
        width: props.gapPx,
        zIndex: 3,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
        background: styleVariableRef("swipeGapColor"),
      }}
    >
      {props.name != null ? (
        <span
          style={{
            writingMode: "vertical-rl",
            transform: "rotate(180deg)",
            whiteSpace: "nowrap",
            fontSize: 12,
            padding: "10px 4px",
            ...SWIPE_CHIP_STYLE,
            // The whole pill, text included, fades with the crossing; the text is not dimmed further.
            opacity: props.chipOpacity,
          }}
        >
          {props.name}
        </span>
      ) : null}
    </div>
  );
}


/** The space a band uncovers past the first or last workspace: hatched, with the host's word for that end (`wall`). */
function EndArea(props: {
  readonly pastEnd: "first" | "last";
  readonly widthPx: number;
  readonly label: string | null;
}): React.ReactElement {
  return (
    <div
      {...{ [WORKSPACE_TRANSITION_END_ATTR]: props.pastEnd }}
      aria-hidden="true"
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        ...(props.pastEnd === "first" ? { left: 0 } : { right: 0 }),
        width: props.widthPx,
        zIndex: 3,
        pointerEvents: "none",
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundImage: "repeating-linear-gradient(135deg, transparent 0 9px, rgb(127 127 127 / 0.25) 9px 12px)",
      }}
    >
      {props.label != null ? (
        <span
          style={{
            writingMode: "vertical-rl",
            transform: "rotate(180deg)",
            whiteSpace: "nowrap",
            fontSize: 12,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            opacity: 0.7,
          }}
        >
          {props.label}
        </span>
      ) : null}
    </div>
  );
}
