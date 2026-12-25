/** What the workspace-set controller takes from its host and hands back. */
import type { TilingWorkspacePlacement } from "../../engine/types";
import type {
  TilingRevealTileResult,
  TilingWorkspace,
  TilingWorkspaceId,
  TilingWorkspaceSet,
} from "../../engine/workspace-set";

/** Why {@link useTilingWorkspaceSetController} handed a set to the host. */
export type TilingWorkspaceSetCommitReason = "tree" | "lifecycle" | "move" | "reveal";

/** Options of {@link useTilingWorkspaceSetController}. */
export interface TilingWorkspaceSetControllerOptions {
  /** Authoritative set from the host (e.g. its persisted document). */
  readonly value: TilingWorkspaceSet;
  /** Receives the set the host should persist. `reason` tells why. */
  readonly onCommit: (next: TilingWorkspaceSet, reason: TilingWorkspaceSetCommitReason) => void;
  /** Tree edits (divider, rearrange, tab activation, in-tree drop) coalesce for this long. Default 400. */
  readonly treeDebounceMs?: number;
  /** When true: switches stay local, nothing commits (view-only board). Default false. */
  readonly readOnly?: boolean;
  /**
   * Id for a workspace `create()` makes. Default: `ws-` and
   * `crypto.randomUUID()` (outside a secure context, such as a plain-HTTP dev
   * server, `ws-` with the time and a random part).
   */
  readonly mintWorkspaceId?: () => string;
  /** Name for a workspace `create()` makes: a name is the host's words. Receives the current workspaces (pending trees already folded). */
  readonly nextWorkspaceName: (existing: ReadonlyArray<TilingWorkspace>) => string;
  /** Optional cap for `create()` (host concern). Default `TILING_WORKSPACES_MAX`. */
  readonly maxWorkspaces?: number;
  /**
   * Seed set for {@link TilingWorkspaceSetController.reset} and
   * {@link TilingWorkspaceSetController.atDefaults}. Absent → `reset` returns
   * `false` and `atDefaults` is `false`.
   */
  readonly defaults?: TilingWorkspaceSet;
}

/**
 * The controller {@link useTilingWorkspaceSetController} returns. Pass `set`
 * and `onWorkspacesChange` to `<TilingRenderer>` and `useTilingWorkspaceTabs`.
 */
export interface TilingWorkspaceSetController {
  /**
   * The VIEWED set: `value` with locally kept trees and (read-only / optimistic)
   * local active id merged over it. Pass to `<TilingRenderer workspaces>`.
   */
  readonly set: TilingWorkspaceSet;
  /**
   * Pass to `<TilingRenderer onWorkspacesChange>` and `useTilingWorkspaceTabs`.
   * Diffs trees (debounced `"tree"` commit) vs `activeId` (lifecycle commit).
   */
  readonly onWorkspacesChange: (next: TilingWorkspaceSet) => void;
  /** mint + `createWorkspace` + switch; `null` when capped / read-only / refused. */
  readonly create: () => TilingWorkspaceId | null;
  /** Rename a workspace. No-op when read-only or the engine refuses. */
  readonly rename: (id: TilingWorkspaceId, name: string) => void;
  /** Delete a workspace. Returns `removedTileIds` (`[]` when unchanged / read-only). */
  readonly remove: (id: TilingWorkspaceId) => ReadonlyArray<string>;
  /** Switch the viewed workspace. Local when `readOnly`, else commits `"lifecycle"`. */
  readonly switch: (id: TilingWorkspaceId) => void;
  /** Move a tile to `to` (then switch to `to`). Commits `"move"`. No-op when read-only. */
  readonly moveTile: (
    tileId: string,
    to: TilingWorkspaceId,
    placement?: TilingWorkspacePlacement,
  ) => void;
  /**
   * Reveal a tile (`revealTile`). Commits `"reveal"` when `changed !== "none"`
   * and not read-only; read-only applies locally. `null` when the tile is
   * seated nowhere.
   */
  readonly reveal: (tileId: string) => TilingRevealTileResult | null;
  /**
   * Restore the seed: `"workspace"` replaces one workspace (`workspaceId`
   * omitted → the viewed `activeId`); `"all"` replaces the whole set while
   * keeping the current `activeId` when that id exists in `defaults`.
   * One commit (reason `"lifecycle"`), not tree-debounced: in the render that
   * draws the reset, before paint, with the result of a `fit-to-content`
   * dispatched to the renderer in the same handler. `false`
   * when there are no defaults, the host is read-only, or nothing changed.
   */
  readonly reset: (scope: "workspace" | "all", workspaceId?: string) => boolean;
  /**
   * `true` when `reset("all")` would change nothing: every workspace matches
   * `defaults`, regardless of which one is active. `false` when `defaults`
   * is omitted.
   */
  readonly atDefaults: boolean;
  /** Commit pending trees now (reason `"tree"`). */
  readonly flush: () => void;
  /** `true` while trees are awaiting a `"tree"` commit. */
  readonly pending: boolean;
}
