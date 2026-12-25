"use client";

import * as React from "react";

import { swipeBetweenFrame, type ResolvedTilingSwipeCues } from "../../engine/swipe-cues";
import type { TilingWorkspaceTransitionMode } from "../../engine/workspace-transition";
import {
  WORKSPACE_TRANSITION_FRAME_ATTR,
  WORKSPACE_TRANSITION_LAYER_ATTR,
  WORKSPACE_TRANSITION_VIEWPORT_ATTR,
} from "../dom-view-capture";
import { useTilingTheme } from "../theme";
import { usePageFrameStage } from "./page-frame";
import { useStageDomEffects } from "./stage-dom-effects";
import { WorkspaceCard, type TilingWorkspaceTransitionCard } from "./swipe-cards";
import { BetweenBand, cueFrameStyle, EndArea } from "./swipe-cues";
import {
  useWorkspaceTransition,
  type UseWorkspaceTransitionResult,
  type WorkspaceTransitionSettleKind,
} from "./use-transition";

/**
 * Props of {@link WorkspaceTransitionStage}. The stage wraps the live
 * incoming tree and paints the clone as an absolutely positioned overlay.
 * Imperative control is the ref ({@link UseWorkspaceTransitionResult});
 * `progress` is the swipe feed (non-null -> `scrub`).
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
  /** Signed swipe progress (`-1..1`). While non-null the stage is scrubbed. */
  readonly progress?: number | null;
  /** Fired after the clone is removed. */
  readonly onSettled?: (kind: WorkspaceTransitionSettleKind) => void;
  /** Override `prefers-reduced-motion`. */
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

/** Props of {@link WorkspaceTransitionStageView} (internal). */
export interface WorkspaceTransitionStageViewProps extends Omit<WorkspaceTransitionStageProps, "viewportRef"> {
  readonly geometry: "box" | "page";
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

const PAGE_ROOT_STYLE: React.CSSProperties = { position: "relative", overflowX: "clip" };
const PAGE_LIVE_BASE_STYLE: React.CSSProperties = { position: "relative" };
const PAGE_VIEWPORT_LAYER_STYLE: React.CSSProperties = { position: "fixed", inset: 0, pointerEvents: "none", zIndex: 1 };
const PAGE_FRAME_BASE_STYLE: React.CSSProperties = { position: "absolute", overflow: "hidden", pointerEvents: "none" };
const PAGE_INCOMING_SLOT_STYLE: React.CSSProperties = { position: "absolute", inset: 0, zIndex: 0 };

function withoutOutline(style: React.CSSProperties): React.CSSProperties {
  const { outline: _outline, outlineOffset: _offset, borderRadius: _radius, ...rest } = style;
  return rest;
}

/**
 * Visual workspace-switch stage: an absolutely positioned overlay (the frozen outgoing clone) over the live incoming
 * tree. Drive it through the imperative ref (`begin` / `scrub` / `finish`) or feed swipe `progress`.
 */
export const WorkspaceTransitionStage = React.forwardRef<
  UseWorkspaceTransitionResult,
  WorkspaceTransitionStageProps
>(function WorkspaceTransitionStage(
  props: WorkspaceTransitionStageProps,
  ref: React.ForwardedRef<UseWorkspaceTransitionResult>,
): React.ReactElement {
  return <WorkspaceTransitionStageView {...props} geometry="box" ref={ref as React.Ref<WorkspaceTransitionStageHandle>} />;
});

/**
 * The stage, in either geometry (internal). `"box"` is {@link WorkspaceTransitionStage}. `"page"` wraps a page the
 * document scrolls.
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
  const overlayRef = React.useRef<HTMLDivElement | null>(null);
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
  const theme = useTilingTheme();
  const outgoingNode: HTMLElement | null = transition.outgoingNode;
  const pulled = transition.pulled ?? null;
  const inFlight: boolean = transition.phase !== "idle" || pulled != null || outgoingNode != null;
  const { pageRootRef, setPageRoot, pageBegin } = usePageFrameStage(
    page && inFlight,
    props.rootRef,
    incomingRef,
    outgoingNode,
    transition.begin,
  );

  React.useImperativeHandle(
    ref,
    (): WorkspaceTransitionStageHandle => ({
      ...transition,
      widthPx: (): number => (page ? pageRootRef : incomingRef).current?.clientWidth ?? 0,
      ...(page ? { begin: pageBegin } : null),
    }),
    [page, transition, pageBegin, pageRootRef],
  );

  const progress: number | null | undefined = props.progress;
  const scrub: UseWorkspaceTransitionResult["scrub"] = transition.scrub;
  React.useEffect((): void => {
    if (progress != null) scrub(progress);
  }, [progress, scrub]);

  const card: TilingWorkspaceTransitionCard | null = transition.card ?? null;
  const treeHidden: boolean = transition.treeHidden === true;
  useStageDomEffects(incomingRef, overlayRef, outgoingNode, treeHidden, card);

  const motionStyle: React.CSSProperties | undefined =
    transition.phase === "idle" && pulled == null ? undefined : { willChange: "transform, opacity" };
  const cues: ResolvedTilingSwipeCues | undefined = props.cues;
  const between =
    card != null && cues != null && transition.direction != null
      ? swipeBetweenFrame(transition.unitProgress, cues.between, transition.activeMode)
      : null;
  const chipName: boolean = between != null && cues?.between === "label" && between.gapPx > 0;
  const bandShown: boolean =
    between != null && (cues?.between === "gap" || cues?.between === "label") && between.gapPx > 0;
  const pulledStyle: React.CSSProperties | null =
    pulled != null && transition.phase === "idle" ? { transform: `translateX(${pulled.offsetPx}px)` } : null;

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
  const overlayElement: React.ReactElement = outgoingNode != null ? (
    <div
      ref={overlayRef}
      aria-hidden="true"
      {...{ [WORKSPACE_TRANSITION_LAYER_ATTR]: "" }}
      style={{ ...LAYER_BASE_STYLE, ...transition.outgoingStyle, ...motionStyle }}
    />
  ) : (
    <div ref={overlayRef} hidden data-hpt-workspace-transition-slot="" />
  );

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
            ...(inFlight ? withoutOutline(transition.incomingStyle) : null),
            ...pulledStyle,
            ...motionStyle,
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
    <div className={props.className} data-hpt-workspace-transition="" style={STAGE_ROOT_STYLE}>
      <div
        ref={incomingRef}
        data-hpt-workspace-transition-incoming=""
        style={{
          ...INCOMING_BASE_STYLE,
          ...transition.incomingStyle,
          ...pulledStyle,
          ...motionStyle,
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
