/** How a pane's instance is bound to its slot, and what a pane kept mounted out of sight is rendered with. */
import * as React from "react";
import type { TilingDefaultTileProps, TilingPaneIdentityMode, TilingRenderTileProps, TilingTile } from "../types";

/** One tile's pane render inputs, collected during the tree render pass. */
export interface StablePaneEntry {
  readonly tileId: string;
  readonly tileArgs: TilingRenderTileProps;
  readonly defaultTileArgs: TilingDefaultTileProps;
  /**
   * The frame draws no place for the pane at all (behind a maximized pane, an
   * inactive tab, the pool): it is not rendered again while what it shows is
   * unchanged. Not a folded side: a swipe can pull that in at any moment, so
   * it is drawn as it will be open.
   */
  readonly undrawn?: boolean;
}

const NOOP_SUBSCRIBE = (): (() => void) => (): void => {};
const GET_CLIENT_SNAPSHOT = (): boolean => true;
const GET_SERVER_SNAPSHOT = (): boolean => false;

/**
 * `true` on a client-only render, `false` on the server AND during the
 * hydration render of server markup (React uses the server snapshot there).
 * The renderer's `"auto"` pane identity reads it, with the switch it makes
 * itself in the hydration commit.
 */
export function useIsClientOnlyRender(): boolean {
  return React.useSyncExternalStore(
    NOOP_SUBSCRIBE,
    GET_CLIENT_SNAPSHOT,
    GET_SERVER_SNAPSHOT,
  );
}

/**
 * Resting render props for a pane the pool keeps mounted while its workspace
 * is inactive (`inactiveWorkspaces: "keep-mounted"`, H6). Starts from the
 * pane's LAST in-tree render (so the host sees the same callback identities
 * and chrome flags it already had), then clears every transient state flag —
 * focus, drag / drop / move / maximize / multi-select — because a hidden pane
 * is never the subject of an interaction, and re-reads the tile payload from
 * the current pool so a title / content update still reaches the hidden pane.
 * `workspaceId` reports the inactive workspace that seats the tile;
 * `seatCount` follows the current set.
 */
export function restingRetainedPaneEntry(
  last: StablePaneEntry,
  retained: TilingRetainedPane,
  tile: TilingTile | undefined,
  seatCount: number,
): StablePaneEntry {
  const resting: Partial<TilingRenderTileProps> = {
    tile: tile ?? last.tileArgs.tile,
    workspaceId: retained.workspaceId,
    seatCount,
    isHidden: true,
    isDragSource: false,
    isDragActive: false,
    isDropTarget: false,
    isDropEligible: false,
    isHoveringDropCandidate: false,
    isInvalidDrop: false,
    isFocused: false,
    isMoveSource: false,
    moveTargetPlacement: null,
    isMaximized: false,
    dropZone: null,
    preview: null,
    isMultiSelected: false,
    multiSelectionAction: null,
    multiSelectionCount: 0,
  };
  return {
    tileId: retained.tileId,
    tileArgs: { ...last.tileArgs, ...resting },
    defaultTileArgs: {
      ...last.defaultTileArgs,
      ...resting,
      dropIntentDebugPath: null,
      dropIntentDebugAction: null,
    },
    undrawn: true,
  };
}

/**
 * Resolves a pane's DOM host element for the stable-mode relocation seam.
 * `"auto"` is `"stable"` on the client and `"slot"` on the server and while
 * hydrating server markup (see {@link TilingPaneIdentityMode}).
 */
export function resolvePaneIdentityMode(
  requested: TilingPaneIdentityMode,
  isClientOnlyRender: boolean,
): "stable" | "slot" {
  if (requested === "auto") {
    return isClientOnlyRender ? "stable" : "slot";
  }
  return requested;
}

/** A tile the stable pane pool keeps mounted while its workspace is inactive. */
export interface TilingRetainedPane {
  readonly tileId: string;
  readonly workspaceId: string;
}
