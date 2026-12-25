/** What a switch shows and which way it goes: a workspace's card, the direction, the swipe inputs that are on. */
import { tileOrderByLeafId } from "../../engine/state";
import type { TilingWorkspace, TilingWorkspaceSet } from "../../engine/workspace-set";
import type { TilingWorkspaceTransitionDirection } from "../../engine/workspace-transition";
import type { ResolvedTilingInteractionCapabilities, TilingTile } from "../types";
import type { TilingWorkspaceTransitionCard } from "../workspace-transition";

/** How many pane titles a workspace's card lists before "+N". */
const WORKSPACE_CARD_TITLES: number = 4;

/** Options of {@link workspaceCardOf}. */
export interface WorkspaceCardOptions {
  /** A tile the pool lacks: shown by its id (the renderer's card), or left off. Default `"id"`. */
  readonly missing?: "id" | "omit";
  /** Only these tiles are listed (the ones a view shows). */
  readonly include?: (tileId: string) => boolean;
}

/** A workspace's card for the incoming slot: its name and its panes' titles, from the set (nothing is mounted). */
export function workspaceCardOf(
  workspace: TilingWorkspace,
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile> | undefined,
  options: WorkspaceCardOptions = {},
): TilingWorkspaceTransitionCard {
  const missing: "id" | "omit" = options.missing ?? "id";
  const tileIds: ReadonlyArray<string> = workspace.layout == null ? [] : tileOrderByLeafId(workspace.layout);
  const titles: string[] = [];
  for (const tileId of tileIds) {
    if (options.include != null && !options.include(tileId)) continue;
    const tile: TilingTile | undefined = tiles == null ? undefined : tileOf(tiles, tileId);
    if (tile == null && missing === "omit") continue;
    titles.push(tile?.title || tileId);
  }
  return {
    name: workspace.name,
    titles: titles.slice(0, WORKSPACE_CARD_TITLES),
    more: Math.max(0, titles.length - WORKSPACE_CARD_TITLES),
  };
}

function tileOf(
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>,
  tileId: string,
): TilingTile | undefined {
  if (Array.isArray(tiles)) {
    return (tiles as ReadonlyArray<TilingTile>).find((tile: TilingTile): boolean => tile.id === tileId);
  }
  return (tiles as ReadonlyMap<string, TilingTile>).get(tileId);
}

/** The direction of a switch from `from` to `to`, by tab order (`"next"` when either is unknown). */
export function workspaceSwitchDirection(
  set: TilingWorkspaceSet,
  from: string,
  to: string,
): TilingWorkspaceTransitionDirection {
  const fromIndex: number = set.workspaces.findIndex((workspace: TilingWorkspace): boolean => workspace.id === from);
  const toIndex: number = set.workspaces.findIndex((workspace: TilingWorkspace): boolean => workspace.id === to);
  if (fromIndex === -1 || toIndex === -1) {
    return "next";
  }
  return toIndex < fromIndex ? "prev" : "next";
}

/** Which swipe inputs are on: each needs workspaces enabled and its own switch. */
export function swipeInputsOf(capabilities: ResolvedTilingInteractionCapabilities): {
  readonly wheel: boolean;
  readonly touch: boolean;
} {
  const enabled: boolean = capabilities.workspaces.enable;
  return {
    wheel: enabled && capabilities.workspaces.switch.wheelSwipe,
    touch: enabled && capabilities.workspaces.switch.touchSwipe,
  };
}
