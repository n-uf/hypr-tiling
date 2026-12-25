"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import type { TilingOverlayPortalContainer } from "../types";

/**
 * Overlay portal host: an element, `null` (body fallback), a thunk, or
 * `undefined` (unset prop → body). Held in context so `OverlayPortal` (used by
 * `DragPaneOverlay`, `DragCursorOverlay`, and `DragCancelOverlay`) resolves
 * the same container without threading the prop through every overlay.
 */
export const OverlayPortalContainerContext: React.Context<
  TilingOverlayPortalContainer | undefined
> = React.createContext<TilingOverlayPortalContainer | undefined>(undefined);

/**
 * Resolves the stacking-context-free anchor for the `position: fixed` custom
 * drag cursor, which places itself with WINDOW-relative client coordinates.
 * `position: fixed` only resolves against the window when NO ancestor
 * establishes a containing block for fixed descendants — and `transform` /
 * `filter` / `backdrop-filter` / `perspective` / `will-change` of those /
 * `contain: paint|layout|strict|content` all silently do. Default is
 * `document.body`. A consumer may redirect via
 * `TilingRendererProps.overlayPortalContainer` (element or thunk) so host
 * theme tokens (CSS variables on a scoped root) still inherit — the
 * redirected container must itself not sit under a containing-block
 * ancestor, or the cursor drifts off the pointer.
 *
 * The body default also keeps the cursor outside the React root's
 * event-delegation scope. Redirecting the DOM mount does not change that
 * invariant: React still walks fibers, and measurement selectors stay
 * root/viewport-scoped. The cursor's z-index (230) is relative to the
 * container's stacking context.
 *
 * SSR-safe: `document` is read only on the client, so server render yields
 * `null` and mounts nothing. The function form is evaluated every render so
 * a late-mounted container (ref / callback) is picked up without remounting
 * the renderer. The overlays only ever render during an active (user-driven,
 * post-hydration) drag.
 */
function resolveOverlayPortalContainer(
  spec: TilingOverlayPortalContainer | undefined,
): HTMLElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  const resolved: HTMLElement | null | undefined =
    typeof spec === "function" ? spec() : spec;
  return resolved ?? document.body;
}

function useOverlayPortalContainer(): HTMLElement | null {
  const spec: TilingOverlayPortalContainer | undefined = React.useContext(
    OverlayPortalContainerContext,
  );
  return resolveOverlayPortalContainer(spec);
}

/**
 * Renders the fixed-coordinate drag overlays through a portal to the
 * overlay portal container (default `document.body`, see
 * `overlayPortalContainer` / `useOverlayPortalContainer`) so their
 * `position: fixed` placement is window-relative unless a containing-block
 * ancestor is introduced. The portal preserves the React subtree (state,
 * refs, layout effects, context) of the overlay component — only the DOM
 * node is relocated. Event delegation still walks the fiber tree;
 * measurement selectors stay
 * root/viewport-scoped. Returns `null` when there is no container (SSR
 * only), at which point the overlays are inactive anyway.
 */
export function OverlayPortal({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement | null {
  const container: HTMLElement | null = useOverlayPortalContainer();
  if (container == null) {
    return null;
  }
  return createPortal(children, container);
}
