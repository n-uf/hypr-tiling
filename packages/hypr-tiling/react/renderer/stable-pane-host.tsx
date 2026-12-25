"use client";

import * as React from "react";
import { movePaneNode } from "../move-pane-node";
import { useLatestRef } from "../use-latest-ref";

// ── Stable pane identity (`paneIdentity: "stable"`) ────────────────────────
//
// The split tree is rendered RECURSIVELY and reconciled POSITIONALLY: a leaf
// has no key of its own, so React binds a pane's instance to its tree
// position, not to its tile. Any edit that moves a leaf to another branch (an
// insert drop, a group fold, a master-stack reorder) unmounts the pane and
// mounts a fresh one; a swap keeps both instances but hands each the OTHER
// tile's props. Either way the host's content re-initializes after a drop.
//
// Stable mode decouples instance from position with a POOL + RELOCATION seam:
// every pane is rendered exactly once, keyed by TILE id, inside a hidden pool
// that sits OUTSIDE the tree; each leaf slot in the tree renders an empty
// registered target; and a layout effect physically moves the pane's DOM node
// (`insertBefore`) into whichever slot currently shows its tile. React never
// re-parents anything — the fiber stays under the pool, so hooks / state / refs
// / subscriptions are the same objects through drag → drop → settle. The
// browser resets the scroll offset of a node that is removed and inserted
// again; `PaneScrollKeeper` (after the pool) writes back the offsets each move
// reset. React only ever sees its own pool children being APPENDED (new tiles
// go to the end of the pool order) or REMOVED (the host returns its node to the
// pool in its layout cleanup, before React's `removeChild`), so the reconciler's
// DOM ops never target a node that has been moved away.
//
// Event delegation is fiber-based (React walks `return` pointers, not the DOM),
// so handlers on a relocated pane fire normally; the pool lives INSIDE the root
// element so root-level `onPointerEnter/Leave` (which React computes across the
// fiber tree) still see relocated panes as descendants. DOM-scoped concerns —
// `[data-leaf-id]` measurement, leaf motion, `pointer-events` /
// `select-none` inheritance, CSS — all follow the node's DOM position (inside
// the slot), which is exactly where a slot-mode pane would be.
//
// Live drag: the lifted pane's wrapper (held under the pointer, outside the
// tree) registers as the tile's slot, so the SAME node moves there on lift and
// back into the tree on the drop; a held-slot reservation registers nothing.
// When the pane is in neither (a claimed external drop settling) it parks in
// the (display:none) pool, still mounted.

/** The relocation registry a stable-mode leaf slot writes to and a pane host reads. */
export type StablePaneSlotRegistry = Map<string, HTMLElement>;

/**
 * One pooled pane. Owns a `display: contents` wrapper (no box of its own — the
 * pane article lays out as if it were the slot's direct child) and relocates it
 * into its registered slot after every commit; with no registered slot the
 * wrapper returns to the pool (parked). Children mount only once the wrapper
 * has been placed in a REAL slot, so a host's first layout-effect measurement
 * never sees the display:none pool.
 */
export function StablePaneHost({
  tileId,
  leafId,
  slotRegistry,
  poolRef,
  relocatedRef,
  onPlaced,
  registerWrapper,
  renderPane,
  frozenKey,
}: {
  tileId: string;
  leafId: string;
  slotRegistry: React.RefObject<StablePaneSlotRegistry>;
  poolRef: React.RefObject<HTMLDivElement | null>;
  /** Wrappers moved in this commit, read by `PaneScrollKeeper` after the pool. */
  relocatedRef: React.RefObject<Set<Element>>;
  /** The commit in which the pane's children first mounted in a real slot. */
  onPlaced: (tileId: string, leafId: string, wrapper: HTMLElement) => void;
  /** The renderer's record of its panes' wrappers (the slot refs seat and rescue them). */
  registerWrapper: (tileId: string, wrapper: HTMLElement | null) => void;
  /** Renders the pane (the host's `renderTile`, or the default tile). */
  renderPane: () => React.ReactNode;
  /**
   * While the pane is hidden, what it shows (`hiddenPaneSignature`); `null`
   * while it is shown. An unchanged key keeps the last render: `renderPane`
   * is not called, and React skips the pane's subtree.
   */
  frozenKey: string | null;
}): React.ReactElement {
  // A hidden pane is rendered again only when what it shows changes; a shown
  // one on every render, as before.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the frozen key while hidden, on the render itself while shown
  const children: React.ReactNode = React.useMemo(renderPane, [frozenKey, frozenKey == null ? renderPane : null]);
  const wrapperRef = React.useRef<HTMLDivElement | null>(null);
  const [placed, setPlaced] = React.useState<boolean>(false);
  // Runs in the commit the children mounted in (this host's own commit; the
  // renderer does not render then). Reads the latest props through a ref.
  const placedArgsRef = useLatestRef({ tileId, leafId, onPlaced });
  React.useLayoutEffect((): void => {
    const wrapper: HTMLDivElement | null = wrapperRef.current;
    if (placed && wrapper != null) {
      const args = placedArgsRef.current;
      args.onPlaced(args.tileId, args.leafId, wrapper);
    }
  }, [placed, placedArgsRef]);

  // Every commit: seat the wrapper in its slot (or park it). Runs AFTER the
  // slots' callback refs registered (the pool is a later sibling of the
  // viewport, and React runs layout work in tree order).
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs after every commit on purpose; the state update is guarded and happens once
  React.useLayoutEffect((): void => {
    const wrapper: HTMLDivElement | null = wrapperRef.current;
    const pool: HTMLDivElement | null = poolRef.current;
    if (wrapper == null) {
      return;
    }
    const slot: HTMLElement | undefined = slotRegistry.current.get(tileId);
    const target: HTMLElement | null = slot ?? pool;
    if (target != null && wrapper.parentNode !== target) {
      movePaneNode(target, wrapper, target.firstChild);
      relocatedRef.current.add(wrapper);
    }
    if (!placed && slot != null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- set once, when the slot first exists after a commit
      setPlaced(true);
    }
  });

  // Mounted: the renderer knows this pane's wrapper. Unmount: forget it, and
  // return the node to the pool FIRST so React's own `removeChild` (which
  // targets the pool, the fiber's host parent) finds it there.
  React.useLayoutEffect((): (() => void) => {
    const wrapper: HTMLDivElement | null = wrapperRef.current;
    registerWrapper(tileId, wrapper);
    return (): void => {
      registerWrapper(tileId, null);
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the pool is read at unmount on purpose: the wrapper goes back to the pool as it is then
      const pool: HTMLDivElement | null = poolRef.current;
      if (wrapper != null && pool != null && wrapper.parentNode !== pool) {
        movePaneNode(pool, wrapper, null);
      }
    };
  }, [poolRef, registerWrapper, tileId]);

  return (
    <div
      ref={wrapperRef}
      style={{ display: "contents" }}
      data-hpt-pane={tileId}
    >
      {placed ? children : null}
    </div>
  );
}
