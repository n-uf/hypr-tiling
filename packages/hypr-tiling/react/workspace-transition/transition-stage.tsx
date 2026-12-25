"use client";

import * as React from "react";

import { swipeBetweenFrame, type ResolvedTilingSwipeCues } from "../../engine/swipe-cues";
import type { TilingWorkspaceTransitionMode } from "../../engine/workspace-transition";
import {
  WORKSPACE_TRANSITION_FRAME_ATTR,
  WORKSPACE_TRANSITION_LAYER_ATTR,
  WORKSPACE_TRANSITION_VIEWPORT_ATTR,
} from "../dom-view-capture";
import { cn } from "../cn";
import { THEME_SHEETS, useMountedStyles } from "../mounted-styles";
import { themeRootAttributes, themeRootStyle, useTilingTheme } from "../theme";
import { usePageFrameEffects, usePageFrameRefs } from "./page-frame";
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
  /** `"page"`: `false` leaves the theme's style sheet to the host. A `"box"` is drawn in a renderer, which has it. */
  readonly injectStyles?: boolean;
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

/** A page stage's root: in the document's flow, clipped sideways without becoming a scroll container. */
const PAGE_ROOT_STYLE: React.CSSProperties = { position: "relative", overflowX: "clip" };
/** A page stage's live layer: in flow; the host's page. */
const PAGE_LIVE_BASE_STYLE: React.CSSProperties = { position: "relative" };
/** The layer a page stage's frame is drawn in: the screen, whatever the page's scroll. */
const PAGE_VIEWPORT_LAYER_STYLE: React.CSSProperties = { position: "fixed", inset: 0, pointerEvents: "none", zIndex: 1 };
/** The frame: the part of the page on screen. It clips every cue. */
const PAGE_FRAME_BASE_STYLE: React.CSSProperties = { position: "absolute", overflow: "hidden", pointerEvents: "none" };
/** The frame's stand-in for the live page: the card and the `cards` outline move with it. */
const PAGE_INCOMING_SLOT_STYLE: React.CSSProperties = { position: "absolute", inset: 0, zIndex: 0 };

/** `style` without the outline a `cards` cue draws (the frame's slot carries it in a page stage, not the live page). */
function withoutOutline(style: React.CSSProperties): React.CSSProperties {
  const { outline: _outline, outlineOffset: _offset, borderRadius: _radius, ...rest } = style;
  return rest;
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
  const { pageRootRef, stateRef: pageFrameStateRef, setPageRoot, pageBegin } = usePageFrameRefs(
    props.rootRef,
    transition.begin,
  );
  useMountedStyles(pageRootRef, THEME_SHEETS, page && props.injectStyles !== false);

  // A page's frame is as wide as its root, whatever the root's padding; a box's pages are its own content's width.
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

  const outgoingNode: HTMLElement | null = transition.outgoingNode;
  const card: TilingWorkspaceTransitionCard | null = transition.card ?? null;
  const treeHidden: boolean = transition.treeHidden === true;
  useStageDomEffects(incomingRef, overlayRef, outgoingNode, treeHidden, card);

  const pulled = transition.pulled ?? null;
  // A page: from `begin` or the first pull until the settle ends or the band's spring rests.
  const inFlight: boolean = transition.phase !== "idle" || pulled != null || outgoingNode != null;
  usePageFrameEffects(page && inFlight, pageRootRef, incomingRef, pageFrameStateRef, outgoingNode);

  const motionStyle: React.CSSProperties | undefined =
    transition.phase === "idle" && pulled == null ? undefined : { willChange: "transform, opacity" };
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
        // The root carries the theme for the card; it is the host's page, so no rule of a renderer's root lays it out.
        className={cn("hpt-root", props.className)}
        {...themeRootAttributes(theme)}
        data-hpt-workspace-transition=""
        data-hpt-workspace-transition-geometry="page"
        style={themeRootStyle(theme, {
          ...PAGE_ROOT_STYLE,
          ...(props.touchSwipe === true ? { touchAction: "pan-y pinch-zoom" } : null),
          ...props.style,
        })}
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
    <div className={props.className} data-hpt-workspace-transition="" style={STAGE_ROOT_STYLE}>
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
