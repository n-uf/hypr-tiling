import * as React from "react";
import type { TilingRenderTileProps } from "../../../types";
import { groupContextForLeaf, leavesOfNode, STABLE_PANE_POOL_PLACE } from "../../layout-places";
import { restingRetainedPaneEntry, type StablePaneEntry } from "../../pane-identity";
import { resolveTile } from "../../tile-lookup";
import type { RendererInput } from "../input/use-renderer-input";
import type { DrawnPanes } from "./draw-panes";

/** The pool's panes and their order. */
export interface StablePaneEntries {
  readonly stablePaneEntries: Map<string, StablePaneEntry>;
  readonly stablePanePoolOrder: ReadonlyArray<string>;
}

export function useStablePaneEntries(stage: RendererInput & {
  readonly drawn: DrawnPanes;
}): StablePaneEntries {
  const {
    props: { layout, tiles, tileSeatCounts, retainedPanes },
    identity: { paneIdentityMode },
    stable: {
      stablePaneSlotRegistryRef, keptOrderKeys, mountedPoolTilesRef, lastStablePaneEntriesRef,
      stablePaneSlotRefsRef,
    },
    maximize: { paneTabLeafIds },
    group: { groupContextByActiveLeafId },
    drawn: { drawnPaneEntries },
  } = stage;
  // The pool's entries: the panes this render drew, then those it keeps at
  // rest from their last committed render.
  const stablePaneEntries: Map<string, StablePaneEntry> = new Map<string, StablePaneEntry>(drawnPaneEntries);
  // H6 `inactiveWorkspaces: "keep-mounted"`: a pool tile seated only in an
  // inactive workspace keeps its pane mounted (hidden, parked in the pool)
  // using its last in-tree render props at rest. A tile that has never been
  // shown has no last render and mounts lazily the first time its workspace
  // is active. Tiles neither in the tree nor retained leave the pool.
  if (paneIdentityMode === "stable") {
    // What the last commit drew: this render only reads it. A pane this
    // render drew has its entry already, so it never reads its own.
    const lastEntries: ReadonlyMap<string, StablePaneEntry> = lastStablePaneEntriesRef.current;
    if (retainedPanes != null) {
      for (const retained of retainedPanes) {
        if (stablePaneEntries.has(retained.tileId)) {
          continue;
        }
        // eslint-disable-next-line react-hooks/refs -- a commit-time record: the pane's last committed render, written by the layout effect
        const last: StablePaneEntry | undefined = lastEntries.get(retained.tileId);
        if (last == null) {
          continue;
        }
        stablePaneEntries.set(
          retained.tileId,
          restingRetainedPaneEntry(
            last,
            retained,
            resolveTile(tiles, retained.tileId),
            tileSeatCounts?.get(retained.tileId) ?? 1,
          ),
        );
      }
    }
    // A mounted pane lives as long as its tile is in the layout. One the frame
    // draws no place for (a dragged pane over empty space or a tab, a claimed
    // drop settling before the host's layout lands) waits in the pool.
    // Where it sits is read from its leaf now (a swap or a group edit while it
    // waits); the rest is its last drawn render, at rest.
    for (const seat of leavesOfNode(layout)) {
      const tileId: string = seat.tileId;
      if (stablePaneEntries.has(tileId)) {
        continue;
      }
      // eslint-disable-next-line react-hooks/refs -- a commit-time record: the pane's last committed render, written by the layout effect
      const last: StablePaneEntry | undefined = lastEntries.get(tileId);
      if (last != null) {
        const resting: StablePaneEntry = restingRetainedPaneEntry(
          last,
          { tileId, workspaceId: last.tileArgs.workspaceId },
          resolveTile(tiles, tileId),
          tileSeatCounts?.get(tileId) ?? last.tileArgs.seatCount,
        );
        const where: Partial<TilingRenderTileProps> = {
          leafId: seat.id,
          paneOrdinal: Math.max(1, paneTabLeafIds.indexOf(seat.id) + 1),
          group: groupContextForLeaf(groupContextByActiveLeafId, seat.id, true),
          isCollapsed: seat.collapsed === true,
          collapsedDimension: seat.collapsed === true ? (seat.collapsedDimension ?? null) : null,
        };
        stablePaneEntries.set(tileId, {
          tileId,
          tileArgs: { ...resting.tileArgs, ...where },
          defaultTileArgs: { ...resting.defaultTileArgs, ...where },
          undrawn: true,
        });
      }
    }
  }
  // The pool's panes in the order they were first drawn there (append and
  // remove only, on the kept-order record), so React never moves one.
  const stablePanePoolOrder: ReadonlyArray<string> =
    paneIdentityMode === "stable"
      ? keptOrderKeys.firstDrawnOrder(STABLE_PANE_POOL_PLACE, [...stablePaneEntries.keys()])
      : [];
  // After the commit, from what it committed: the panes the next render may
  // keep hidden, the last render of each pane it drew (not the ones it kept
  // at rest), and the last renders of tiles that left the pool dropped. A
  // render React discards (StrictMode, a transition) changes none of them.
  React.useLayoutEffect((): void => {
    const committed: Set<string> = new Set<string>(stablePanePoolOrder);
    mountedPoolTilesRef.current = committed;
    const lastEntries: Map<string, StablePaneEntry> = lastStablePaneEntriesRef.current;
    for (const [tileId, entry] of drawnPaneEntries) {
      lastEntries.set(tileId, entry);
    }
    for (const tileId of Array.from(lastEntries.keys())) {
      if (!committed.has(tileId)) {
        lastEntries.delete(tileId);
      }
    }
    // Slot ref functions of tiles with neither a slot nor a pane any more.
    for (const tileId of Array.from(stablePaneSlotRefsRef.current.keys())) {
      if (!committed.has(tileId) && !stablePaneSlotRegistryRef.current.has(tileId)) {
        stablePaneSlotRefsRef.current.delete(tileId);
      }
    }
  });
  return { stablePaneEntries, stablePanePoolOrder };
}
