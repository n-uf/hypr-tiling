"use client";

import * as React from "react";
import type { TilingWorkspaceTransitionCard } from "./swipe-cards";

/**
 * Mounts the frozen outgoing clone into `overlayRef` and preserves/restores DOM focus when the live incoming tree
 * is hidden behind a swipe card and later cancelled.
 */
export function useStageDomEffects(
  incomingRef: React.RefObject<HTMLDivElement | null>,
  overlayRef: React.RefObject<HTMLDivElement | null>,
  outgoingNode: HTMLElement | null,
  treeHidden: boolean,
  card: TilingWorkspaceTransitionCard | null,
): void {
  const focusedRef = React.useRef<HTMLElement | null>(null);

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
  }, [overlayRef, outgoingNode]);

  // Hiding the live tree can take focus from it (a hidden element is blurred). A swipe that is let go gives it back.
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
  }, [incomingRef, treeHidden, card]);
}
