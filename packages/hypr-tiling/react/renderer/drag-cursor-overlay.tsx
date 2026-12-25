"use client";

import * as React from "react";
import type { FrameSource } from "@n-uf/motion/clock";
import {
  clampCursorPointToViewport,
  type DragCursorPoint,
  type DragCursorPresentation,
} from "../../engine/drag-cursor";
import type { DragMachinePoint } from "../../engine/drag-machine";
import { THEME_SHEETS, useMountedStyles } from "../mounted-styles";
import { resolveDragChrome, themeJoin, type TilingTheme, type TilingThemeDragChromeTokens, useTilingTheme } from "../theme";
import { OverlayPortal } from "./overlay-portal";

/**
 * The custom drag cursor (`DragCursorOverlay`) z-index, relative to the overlay
 * portal container's stacking context (default `document.body`, see
 * `overlayPortalContainer`), not the document: above the whole renderer.
 */
const DRAG_CURSOR_OVERLAY_Z_INDEX: number = 230;
/** Cursor badge diameter (px); half is reserved as the viewport-clamp margin. */
const DRAG_CURSOR_BADGE_SIZE_PX: number = 30;
/** The cursor badge's one-off entrance (scale + opacity). */
const DRAG_CURSOR_ENTRANCE_MS: number = 140;
const DRAG_CURSOR_ENTRANCE_EASING: string = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/**
 * Cursor-badge tone classes (surface / border / glyph color), keyed on drop
 * validity and read from the theme's drag chrome — the badge shape + base
 * (`dragChrome.cursorBadge`) is composed by the caller.
 */
export function dragCursorToneClassName(
  dragChrome: TilingThemeDragChromeTokens,
  tone: DragCursorPresentation["tone"],
): string {
  if (tone === "valid") {
    return dragChrome.cursorBadgeValid;
  }
  if (tone === "invalid") {
    return dragChrome.cursorBadgeInvalid;
  }
  return dragChrome.cursorBadgeNeutral;
}

/**
 * The semantic glyph the cursor badge renders per kind. NO rotation / direction:
 * - `insert` — a target ring with a center dot ("release to drop into the found
 *   slot"); the slot itself already shows the direction.
 * - `swap` — a two-way exchange indicator (a different operation from insert).
 * - `invalid` — a `not-allowed` circle-with-slash.
 * - `grab` — a neutral drag-grip (the free-drag "carrying" look).
 */
function DragCursorGlyph({
  kind,
}: {
  kind: DragCursorPresentation["kind"];
}): React.ReactElement {
  if (kind === "insert") {
    return (
      <svg
        viewBox="0 0 16 16"
        width={14}
        height={14}
        className="h-3.5 w-3.5"
        style={{ width: 14, height: 14 }}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden
      >
        <circle cx="8" cy="8" r="5.5" />
        <circle cx="8" cy="8" r="1.8" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (kind === "swap") {
    return (
      <svg
        viewBox="0 0 16 16"
        width={14}
        height={14}
        className="h-3.5 w-3.5"
        style={{ width: 14, height: 14 }}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M3 6 H11 M11 6 L8.5 3.5 M11 6 L8.5 8.5" />
        <path d="M13 10 H5 M5 10 L7.5 7.5 M5 10 L7.5 12.5" />
      </svg>
    );
  }
  if (kind === "invalid") {
    return (
      <svg
        viewBox="0 0 16 16"
        width={14}
        height={14}
        className="h-3.5 w-3.5"
        style={{ width: 14, height: 14 }}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden
      >
        <circle cx="8" cy="8" r="5.5" />
        <path d="M4.1 4.1 L11.9 11.9" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 16 16"
      width={12}
      height={12}
      className="h-3 w-3"
      style={{ width: 12, height: 12 }}
      fill="currentColor"
      aria-hidden
    >
      <circle cx="5" cy="5" r="1.3" />
      <circle cx="11" cy="5" r="1.3" />
      <circle cx="5" cy="8" r="1.3" />
      <circle cx="11" cy="8" r="1.3" />
      <circle cx="5" cy="11" r="1.3" />
      <circle cx="11" cy="11" r="1.3" />
    </svg>
  );
}

/** Keeps the theme sheet where the cursor is, while it is drawn. After the cursor, so the ref is set when it looks. */
function CursorStyles({
  cursorRef,
  injectStyles,
}: {
  readonly cursorRef: { readonly current: Element | null };
  readonly injectStyles: boolean | undefined;
}): null {
  useMountedStyles(cursorRef, THEME_SHEETS, injectStyles);
  return null;
}

/**
 * The custom-rendered drag cursor (interaction tier "c"). A single
 * `position: fixed`, `pointer-events: none` element that REPLACES the OS cursor
 * during an active live drag (the renderer sets `cursor: none` on the root). It
 * is transform-pinned to the pointer the drag machine last saw — applied inline
 * per render, with NO transition on the pin and NO second rAF loop.
 *
 * Appearance is driven by `presentation` (from `resolveDragCursorPresentation`):
 * a neutral grip when no target is found, a "drop here" target ring on a valid
 * edge-insert, an exchange indicator on a valid swap, and a `not-allowed`
 * indicator over a blocked target — SEMANTIC states, never a rotating direction
 * arrow (the drop preview already shows direction). A short scale/opacity
 * entrance plays once when it appears; it is dropped under
 * `prefers-reduced-motion` (static indicator only). The pinned point is clamped
 * to the viewport so the badge stays visible at the edges.
 *
 * Mounts through the overlay portal container (default `document.body`, see
 * `overlayPortalContainer`) at z-index 230, relative to the container's
 * stacking context. Containing-block caveat: no `transform` / `filter` /
 * `backdrop-filter` / `perspective` / `contain: paint` ancestor. Redirecting
 * the DOM mount does not change the delegation invariant (fiber walk +
 * root/viewport-scoped measurement).
 */
export function DragCursorOverlay({
  frames,
  pointer,
  presentation,
  prefersReducedMotion,
  injectStyles,
}: {
  /** The renderer's frame loop: the entrance starts on its next frame. */
  frames: FrameSource;
  /** The pointer while a live drag is held (window-client px), else `null`. */
  pointer: DragMachinePoint | null;
  presentation: DragCursorPresentation;
  prefersReducedMotion: boolean;
  /** The renderer's `injectStyles`: the cursor can be in another document or shadow root than the renderer. */
  injectStyles: boolean | undefined;
}): React.ReactElement | null {
  const theme: TilingTheme = useTilingTheme();
  const dragChrome: TilingThemeDragChromeTokens = resolveDragChrome(theme);
  const cursorRef = React.useRef<HTMLDivElement | null>(null);
  const [entered, setEntered] = React.useState<boolean>(false);

  // The entrance plays ONCE when the cursor appears: keyed on the STABLE "is a
  // drag active" boolean, not on the pointer (which changes every move and
  // would replay it).
  const isActive: boolean = pointer != null;
  React.useEffect((): (() => void) | void => {
    if (!isActive || prefersReducedMotion) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- without motion the entry state follows the drag at once
      setEntered(isActive);
      return;
    }
    const frame: number = frames.requestFrame((): void => {
      setEntered(true);
    });
    return (): void => {
      frames.cancelFrame(frame);
      setEntered(false);
    };
  }, [frames, isActive, prefersReducedMotion]);

  if (pointer == null) {
    return null;
  }

  const viewportWidth: number =
    typeof window === "undefined" ? 0 : window.innerWidth;
  const viewportHeight: number =
    typeof window === "undefined" ? 0 : window.innerHeight;
  const point: DragCursorPoint = clampCursorPointToViewport(
    { x: pointer.x, y: pointer.y },
    { left: 0, top: 0, right: viewportWidth, bottom: viewportHeight },
    DRAG_CURSOR_BADGE_SIZE_PX / 2,
  );

  const badgeScale: number = entered ? 1 : 0.84;
  const badgeOpacity: number = entered ? 1 : 0;
  const badgeTransition: string = prefersReducedMotion
    ? "none"
    : `transform ${DRAG_CURSOR_ENTRANCE_MS}ms ${DRAG_CURSOR_ENTRANCE_EASING}, opacity ${DRAG_CURSOR_ENTRANCE_MS}ms ${DRAG_CURSOR_ENTRANCE_EASING}`;

  return (
    <OverlayPortal>
      <div
        ref={cursorRef}
        style={{
          // Outside the renderer's root, so the theme's own properties come along.
          ...(theme.vars as React.CSSProperties | undefined),
          pointerEvents: "none",
          position: "fixed",
          left: 0,
          top: 0,
          transform: `translate3d(${point.x}px, ${point.y}px, 0)`,
          zIndex: DRAG_CURSOR_OVERLAY_Z_INDEX,
        }}
        data-drag-cursor
        data-drag-cursor-kind={presentation.kind}
        aria-hidden
      >
        <div
          className={themeJoin(theme)(
            dragChrome.cursorBadge,
            dragCursorToneClassName(dragChrome, presentation.tone),
          )}
          style={{
            boxSizing: "border-box",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: DRAG_CURSOR_BADGE_SIZE_PX,
            height: DRAG_CURSOR_BADGE_SIZE_PX,
            transform: `translate(-50%, -50%) scale(${badgeScale})`,
            opacity: badgeOpacity,
            transition: badgeTransition,
          }}
        >
          <DragCursorGlyph kind={presentation.kind} />
        </div>
      </div>
      <CursorStyles cursorRef={cursorRef} injectStyles={injectStyles} />
    </OverlayPortal>
  );
}
