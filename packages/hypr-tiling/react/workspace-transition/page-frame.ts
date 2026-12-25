"use client";

import * as React from "react";

import { isDevelopment } from "../development";
import {
  WORKSPACE_TRANSITION_FRAME_ATTR,
  WORKSPACE_TRANSITION_VIEWPORT_ATTR,
} from "../dom-view-capture";
import { pageFrame, scrollPaddingPx, type PageFrameRect, type PageInset } from "../page-frame";

function assignRef<T>(ref: React.Ref<T> | undefined, value: T): void {
  if (typeof ref === "function") {
    ref(value);
  } else if (ref != null) {
    (ref as React.RefObject<T>).current = value;
  }
}

/** The insets a pinned bar covers, read from the document's `scroll-padding`. */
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
  beginRootTop: number | null;
  inset: PageInset | null;
  warned: boolean;
  clone: HTMLElement | null;
  wasActive: boolean;
}

/**
 * Draw one frame of a page stage, measured where it is drawn: the viewport layer's rect, the root's rect and the insets
 * place the frame; the live page scales about the frame's centre; the clone keeps what was on screen at `begin`.
 */
function drawPageFrame(
  state: PageFrameState,
  root: HTMLDivElement | null,
  live: HTMLDivElement | null,
  clone: HTMLElement | null,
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
  const scrollingElement: Element = document.documentElement;
  const screen = { top: 0, left: 0, width: scrollingElement.clientWidth, height: scrollingElement.clientHeight };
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

/**
 * Manages the page-stage root ref, `begin` top capture, and frame layout sync on every drawn frame, scroll, or resize.
 */
export function usePageFrameStage<TBegin extends (...args: never[]) => void>(
  active: boolean,
  hostRootRef: React.Ref<HTMLDivElement> | undefined,
  liveRef: React.RefObject<HTMLDivElement | null>,
  outgoingNode: HTMLElement | null,
  transitionBegin: TBegin,
): {
  readonly pageRootRef: React.RefObject<HTMLDivElement | null>;
  readonly setPageRoot: (element: HTMLDivElement | null) => void;
  readonly pageBegin: TBegin;
} {
  const pageRootRef = React.useRef<HTMLDivElement | null>(null);
  const stateRef = React.useRef<PageFrameState>({
    beginRootTop: null,
    inset: null,
    warned: false,
    clone: outgoingNode,
    wasActive: false,
  });

  const setPageRoot = React.useCallback(
    (element: HTMLDivElement | null): void => {
      pageRootRef.current = element;
      assignRef(hostRootRef, element);
    },
    [hostRootRef],
  );

  const pageBegin = React.useCallback(
    (...args: Parameters<TBegin>): void => {
      stateRef.current.beginRootTop = pageRootRef.current?.getBoundingClientRect().top ?? null;
      transitionBegin(...args);
    },
    [transitionBegin],
  ) as TBegin;

  // On every drawn frame while in flight (no dependency list on purpose).
  React.useLayoutEffect((): void => {
    stateRef.current.clone = outgoingNode;
    if (active) {
      drawPageFrame(stateRef.current, pageRootRef.current, liveRef.current, outgoingNode, true);
    }
  });

  // Cleared when a flight ends, never on a mount (a box stage runs this hook too, always inactive).
  React.useEffect((): (() => void) | void => {
    if (!active) {
      if (stateRef.current.wasActive) clearPageFrame(stateRef.current, liveRef.current);
      stateRef.current.wasActive = false;
      return;
    }
    stateRef.current.wasActive = true;
    const measure = (): void => {
      drawPageFrame(stateRef.current, pageRootRef.current, liveRef.current, stateRef.current.clone, false);
    };
    window.addEventListener("scroll", measure, { passive: true, capture: true });
    window.addEventListener("resize", measure, { passive: true });
    return (): void => {
      window.removeEventListener("scroll", measure, { capture: true });
      window.removeEventListener("resize", measure);
    };
  }, [active, liveRef]);

  return { pageRootRef, setPageRoot, pageBegin };
}
