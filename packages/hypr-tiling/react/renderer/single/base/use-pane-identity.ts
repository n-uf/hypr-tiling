import * as React from "react";
import { HIDDEN_PANE_PLACE_SELECTOR } from "../../../hidden-focus-keeper";
import { paneRootIn } from "../../../pane-root";
import { resolvePaneIdentityMode, useIsClientOnlyRender } from "../../pane-identity";
import type { RendererInputs } from "./renderer-props";

/** How panes are bound to their slots, with the switch to stable identity after hydration. */
export interface PaneIdentity {
  readonly clientSnapshot: boolean;
  readonly switchFocusRef: React.RefObject<{ tileId: string; element: Element } | null>;
  readonly pendingFocusLeafIdRef: React.RefObject<string | null>;
  readonly onStablePanePlaced: (tileId: string, leafId: string, wrapper: HTMLElement) => void;
  readonly isClientOnlyRender: boolean;
  readonly paneIdentityMode: "stable" | "slot";
}

export function usePaneIdentity(stage: RendererInputs): PaneIdentity {
  const {
    props: { paneIdentity },
  } = stage;
  // Pane identity binding (see `TilingPaneIdentityMode`). `"auto"` is slot mode
  // on the server and in the hydration render (the server snapshot reads
  // `false`), so the HTML carries each pane's body and hydration matches it; a
  // client-only mount is stable from its first render. The switch to stable
  // after hydration is a state update from a LAYOUT effect of the hydration
  // commit: a sync update, rendered and committed inside the task that commits
  // hydration, before paint and before any input event. (The store's own
  // correction is a passive effect, a later task, so a press could land in
  // between.) Every pane remounts once at the switch. The registry / entries /
  // pool-order refs are the seam's plumbing.
  const clientSnapshot: boolean = useIsClientOnlyRender();
  const [hydrated, setHydrated] = React.useState<boolean>(false);
  // Keyboard focus inside one of this renderer's panes at the switch: the
  // element that had it and its pane's tile (recorded below, once the root ref
  // exists). When the pool places that tile's new pane and the switch removed
  // the old element, the new pane root takes the focus (`onStablePanePlaced`).
  const switchFocusRef = React.useRef<{ tileId: string; element: Element } | null>(null);
  // A tab shown for the first time while focus was in the tab it hid: its pane
  // mounts in the pool's next commit, and takes the focus then (see
  // `commitFocus`, `onStablePanePlaced`).
  const pendingFocusLeafIdRef = React.useRef<string | null>(null);
  React.useLayoutEffect((): void => {
    if (!clientSnapshot) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the switch to stable identity must land inside the hydration commit (see above)
      setHydrated(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, in the first commit: only the hydration commit switches
  }, []);
  const onStablePanePlaced = React.useCallback(
    (tileId: string, leafId: string, wrapper: HTMLElement): void => {
      if (pendingFocusLeafIdRef.current === leafId) {
        pendingFocusLeafIdRef.current = null;
        const active: Element | null = document.activeElement;
        // Only while focus is still where the hide left it.
        if (active == null || active === document.body || active.closest(HIDDEN_PANE_PLACE_SELECTOR) != null) {
          paneRootIn(wrapper, leafId)?.focus({ preventScroll: true });
        }
      }
      const pending = switchFocusRef.current;
      if (pending == null || pending.tileId !== tileId) {
        return;
      }
      switchFocusRef.current = null;
      if (!pending.element.isConnected) {
        paneRootIn(wrapper, leafId)?.focus({ preventScroll: true });
      }
    },
    [],
  );
  const isClientOnlyRender: boolean = clientSnapshot || hydrated;
  const paneIdentityMode: "stable" | "slot" = resolvePaneIdentityMode(
    paneIdentity,
    isClientOnlyRender,
  );
  return {
    clientSnapshot, switchFocusRef, pendingFocusLeafIdRef, onStablePanePlaced, isClientOnlyRender,
    paneIdentityMode,
  };
}
