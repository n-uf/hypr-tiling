import * as React from "react";
import type { Rect } from "@n-uf/placement/tiling";
import { TILING_PANE_SHORT_MESSAGE_MS } from "../../../../engine/pane-short";
import { measureLeafLayoutRect } from "../../../leaf-motion-dom";
import { PANE_SHORT_INSET_PX, PANE_SHORT_LINE_PX, type PaneShortPlace, paneShortPlace } from "../../pane-short-place";
import type { RendererInput } from "../input/use-renderer-input";

/** Where the words for a short pane are shown, and until when. */
export interface PaneShortWords {
  readonly paneShortShown: PaneShortPlace | null;
  readonly statusHost: HTMLElement | null;
}

export function usePaneShortPlace(stage: RendererInput): PaneShortWords {
  const {
    props: { statusContainer },
    requests: { frameLoop },
    paneShort: { paneShortNote, setPaneShortNote },
    identity: { isClientOnlyRender },
    elements: { viewportRef },
    motion: { leafWrappersRef },
    state: { resolvedCollapsedExtentPx },
  } = stage;
  // The words for a pane that came up short: placed by that pane
  // (`paneShortPlace`) once it is laid out (its layout rect, so a glide in flight never moves
  // them), and gone on the next action (a press or a key anywhere, caught
  // before the renderer's own handlers so the action's own words replace
  // them) or after `TILING_PANE_SHORT_MESSAGE_MS`.
  const [paneShortAt, setPaneShortAt] = React.useState<PaneShortPlace | null>(null);
  React.useLayoutEffect((): void => {
    if (paneShortNote == null) {
      return;
    }
    const viewport: HTMLDivElement | null = viewportRef.current;
    const size = { width: viewport?.clientWidth ?? 0, height: viewport?.clientHeight ?? 0 };
    const wrapper: HTMLElement | undefined = leafWrappersRef.current.get(paneShortNote.tile);
    const rect: Rect | null = viewport != null && wrapper != null ? measureLeafLayoutRect(wrapper, viewport) : null;
    // The pane's title bar, as drawn: the words hang under it, never over its title or controls.
    const barPx: number = wrapper?.querySelector<HTMLElement>("header")?.offsetHeight ?? resolvedCollapsedExtentPx;
    // The pane right below it, under the words' left edge, and its title band as drawn (a header taller than a
    // collapsed bar is cut at the bar): where the words fall under the bar, they cover that band whole.
    let below: { top: number; band: number } | null = null;
    if (viewport != null && rect != null) {
      const bottom: number = rect.y + rect.height;
      const x: number = rect.x + PANE_SHORT_INSET_PX;
      for (const [tile, other] of leafWrappersRef.current) {
        const at: Rect | null = tile === paneShortNote.tile ? null : measureLeafLayoutRect(other, viewport);
        if (at == null || at.y < bottom - 1 || at.y > bottom + PANE_SHORT_LINE_PX || x < at.x || x > at.x + at.width) continue;
        if (below == null || at.y < below.top) {
          below = { top: at.y, band: Math.min(other.querySelector<HTMLElement>("header")?.offsetHeight ?? 0, at.height) };
        }
      }
    }
    setPaneShortAt({ note: paneShortNote, ...paneShortPlace(rect ?? { x: 0, y: 0, width: size.width, height: 0 }, barPx, size, below) });
  }, [paneShortNote, resolvedCollapsedExtentPx, leafWrappersRef, viewportRef]);
  React.useEffect((): (() => void) | undefined => {
    if (paneShortNote == null) {
      return undefined;
    }
    const clear = (): void => {
      setPaneShortNote(null);
    };
    const timer: number = frameLoop.setTimer(clear, TILING_PANE_SHORT_MESSAGE_MS);
    document.addEventListener("pointerdown", clear, true);
    document.addEventListener("keydown", clear, true);
    return (): void => {
      frameLoop.clearTimer(timer);
      document.removeEventListener("pointerdown", clear, true);
      document.removeEventListener("keydown", clear, true);
    };
  }, [frameLoop, paneShortNote, setPaneShortNote]);
  const paneShortShown: PaneShortPlace | null = paneShortNote != null && paneShortAt?.note === paneShortNote ? paneShortAt : null;
  // The host's element for the status line (`statusContainer`), read on every render so one mounted later is used.
  // On the server and in the hydration render (so the markup matches), and where it resolves to `null`, the line is
  // drawn by the pane.
  const statusHost: HTMLElement | null =
    !isClientOnlyRender
      ? null
      : typeof statusContainer === "function"
        ? statusContainer()
        : (statusContainer ?? null);
  return { paneShortShown, statusHost };
}
