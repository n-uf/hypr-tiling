import * as React from "react";
import { movePaneNode } from "../../../move-pane-node";
import { type KeptOrderKeys, useKeptOrderKeys } from "../../../use-kept-order-keys";
import type { StablePaneEntry } from "../../pane-identity";
import { EMPTY_IDS } from "../../pane-visibility";
import type { StablePaneSlotRegistry } from "../../stable-pane-host";

/** The records of stable pane identity: the slots, the pool, the pane wrappers and the kept orders. */
export interface StablePaneSlots {
  readonly stablePaneSlotRegistryRef: React.RefObject<StablePaneSlotRegistry>;
  readonly stablePanePoolRef: React.RefObject<HTMLDivElement | null>;
  readonly stablePaneRelocatedRef: React.RefObject<Set<Element>>;
  readonly keptOrderKeys: KeptOrderKeys;
  readonly mountedPoolTilesRef: React.RefObject<ReadonlySet<string>>;
  readonly lastStablePaneEntriesRef: React.RefObject<Map<string, StablePaneEntry>>;
  readonly registerStablePaneWrapper: (tileId: string, wrapper: HTMLElement | null) => void;
  readonly tearingDownRef: React.RefObject<boolean>;
  readonly stablePaneSlotRefsRef: React.RefObject<Map<string, (element: HTMLDivElement | null) => void>>;
  readonly registerStablePaneSlot: (tileId: string) => (element: HTMLDivElement | null) => void;
}

export function useStablePaneSlots(): StablePaneSlots {
  const stablePaneSlotRegistryRef = React.useRef<StablePaneSlotRegistry>(
    new Map<string, HTMLElement>(),
  );
  const stablePanePoolRef = React.useRef<HTMLDivElement | null>(null);
  // Pane wrappers the pool moved in the current commit (see `PaneScrollKeeper`).
  const stablePaneRelocatedRef = React.useRef<Set<Element>>(new Set<Element>());
  // The kept-order record, by each list's place in the tree as drawn (the
  // element React reuses there; `keptOrderPlacesOf`). The record holds only
  // what the last commit drew; a render never changes it.
  // - A master-stack's slots: their keys in document order. React never moves
  //   an element that holds a pane: a slot whose order changed gets a new
  //   element, and its pane goes there through the one move function. Slot
  //   mode records its slot ids, so the switch to stable keeps every slot
  //   element, and so does a master split whose id changes.
  // - A group's member places: the order they were first drawn in, so neither
  //   a reorder of the tabs nor a new group id moves a place.
  // - The stable pane pool: its panes in the order they were first drawn there.
  const keptOrderKeys: KeptOrderKeys = useKeptOrderKeys("master-slot-");
  // The tiles the last committed pool held (mounted panes). A place the frame
  // does not draw keeps only these: a pane never shown is not mounted to be
  // hidden. Written after each commit, read by the next render.
  const mountedPoolTilesRef = React.useRef<ReadonlySet<string>>(EMPTY_IDS);
  // Last in-tree render props per tile — the resting source for panes the
  // pool keeps mounted while their workspace is inactive (H6 keep-mounted).
  // Written after each commit from the renders it drew, read by the next render.
  const lastStablePaneEntriesRef = React.useRef<Map<string, StablePaneEntry>>(
    new Map<string, StablePaneEntry>(),
  );
  // Each pooled pane's wrapper, by tile id, registered by its host: the panes
  // this renderer owns (a renderer nested in a pane has its own).
  const stablePaneWrappersRef = React.useRef<Map<string, HTMLElement>>(new Map<string, HTMLElement>());
  const registerStablePaneWrapper = React.useCallback((tileId: string, wrapper: HTMLElement | null): void => {
    if (wrapper == null) {
      stablePaneWrappersRef.current.delete(tileId);
    } else {
      stablePaneWrappersRef.current.set(tileId, wrapper);
    }
  }, []);
  // The renderer is being removed: its root's ref is detached before any
  // slot's (React detaches a deleted subtree's refs top down), so no pane is
  // moved into a pool that goes in the same commit.
  const tearingDownRef = React.useRef<boolean>(false);
  // Takes this renderer's panes out of a container React is about to delete,
  // into the pool, while both are still in the document (the keeping move
  // where the browser has it: an iframe keeps its page, focus stays).
  const rescuePanesFrom = React.useCallback((container: Element): void => {
    const pool: HTMLDivElement | null = stablePanePoolRef.current;
    if (pool == null || tearingDownRef.current || !container.isConnected) {
      return;
    }
    for (const wrapper of stablePaneWrappersRef.current.values()) {
      if (container !== wrapper && container.contains(wrapper)) {
        movePaneNode(pool, wrapper, null);
      }
    }
  }, []);
  // A stable-mode leaf slot registers its element under the TILE id it shows.
  // One ref callback per tile, so React detaches it only when the slot
  // element really goes or stops showing the tile, not on every commit.
  // - Attach: the slot is registered and the tile's pane, if mounted, is
  //   seated in it at once (its host's effect then finds it there). That is
  //   also what puts a pane back after React StrictMode's development-only
  //   detach and attach of a new slot's ref, which runs after the commit's
  //   effects, so no host effect would seat it again until the next commit.
  //   (That re-run also comes after the focus keeper: without the keeping
  //   move, a pane that has focus loses it there, in development only.)
  // - Detach: React detaches a deleted element's refs before it removes the
  //   element, so a pane still inside is taken out first (`rescuePanesFrom`);
  //   its host seats it in its new slot in this commit. Not when the subtree
  //   was already hidden by Suspense or Activity: React skips the detach there,
  //   and the pane goes with the container and is inserted again, as before.
  // A stale detach never evicts a newer registration. The callback returns
  // nothing (React 18 knows no ref cleanups): `null` is the detach.
  const stablePaneSlotRefsRef = React.useRef<
    Map<string, (element: HTMLDivElement | null) => void>
  >(new Map());
  const registerStablePaneSlot = React.useCallback((tileId: string) => {
    const known = stablePaneSlotRefsRef.current.get(tileId);
    if (known != null) {
      return known;
    }
    // The elements this callback is attached to, oldest first: one, and two only for as long as a tile is drawn twice.
    const attached: HTMLDivElement[] = [];
    const register = (element: HTMLDivElement | null): void => {
      if (element == null) {
        // React says only that an element went, not which: the one attached first.
        const gone: HTMLDivElement | undefined = attached.shift();
        if (gone == null) {
          return;
        }
        if (stablePaneSlotRegistryRef.current.get(tileId) === gone) {
          stablePaneSlotRegistryRef.current.delete(tileId);
        }
        rescuePanesFrom(gone);
        return;
      }
      attached.push(element);
      stablePaneSlotRegistryRef.current.set(tileId, element);
      const wrapper: HTMLElement | undefined = stablePaneWrappersRef.current.get(tileId);
      if (wrapper != null && wrapper.parentNode !== element) {
        movePaneNode(element, wrapper, element.firstChild);
        stablePaneRelocatedRef.current.add(wrapper);
      }
    };
    stablePaneSlotRefsRef.current.set(tileId, register);
    return register;
  }, [rescuePanesFrom]);
  return {
    stablePaneSlotRegistryRef, stablePanePoolRef, stablePaneRelocatedRef, keptOrderKeys, mountedPoolTilesRef,
    lastStablePaneEntriesRef, registerStablePaneWrapper, tearingDownRef, stablePaneSlotRefsRef,
    registerStablePaneSlot,
  };
}
