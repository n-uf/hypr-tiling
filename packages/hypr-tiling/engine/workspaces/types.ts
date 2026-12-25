import type {
  TilingLayoutNode,
  TilingWorkspacePlacement,
} from "../types";

/** Host-minted workspace id — any non-empty string, unique within the set. */
export type TilingWorkspaceId = string;

/** One workspace: a stable id, a host-facing name, and its layout tree (`null` = empty). */
export interface TilingWorkspace {
  /** Unique within the set. Any non-empty string (e.g. `"main"`, `"ws:01H…"`). */
  readonly id: TilingWorkspaceId;
  /** Display name; 1..{@link TILING_WORKSPACE_NAME_MAX_CHARS} chars after trim. */
  readonly name: string;
  /** The workspace's tree, or `null` for an empty workspace. */
  readonly layout: TilingLayoutNode | null;
}

/** A workspace whose panes are held by a space of some kind instead of a `layout` tree. */
export interface TilingSpaceWorkspace<TKind extends string = string, TModel = unknown> {
  /** Unique within the set. */
  readonly id: TilingWorkspaceId;
  /** Display name; 1..{@link TILING_WORKSPACE_NAME_MAX_CHARS} chars after trim. */
  readonly name: string;
  /** Space kind and kind-owned layout model. */
  readonly space: {
    /** Registered space kind identifier (for example `"strip"`). */
    readonly kind: TKind;
    /** The kind's own model, or `null` for an empty workspace. */
    readonly model: TModel | null;
  };
}

/** A workspace of either form: a split-tree {@link TilingWorkspace} or a {@link TilingSpaceWorkspace}. */
export type TilingAnyWorkspace = TilingWorkspace | TilingSpaceWorkspace;

/**
 * The ordered collection of workspaces plus the active one — the value a set
 * host owns in state and hands to `TilingRenderer` via the `workspaces` prop.
 * Array order is tab order. Without a type argument it is the set of
 * split-tree workspaces hosts hold, field for field.
 */
export interface TilingWorkspaceSet<W extends TilingAnyWorkspace = TilingWorkspace> {
  /** Tab order. At least one workspace. */
  readonly workspaces: ReadonlyArray<W>;
  /** The rendered workspace. Always one of `workspaces[].id`. */
  readonly activeId: TilingWorkspaceId;
}

/**
 * The default of `useTilingWorkspaceSetController`'s `maxWorkspaces`: a policy for a tab strip, not a limit on a set.
 *
 * @deprecated Workspace sets are unlimited; use `maxWorkspaces` on `useTilingWorkspaceSetController`.
 */
export const TILING_WORKSPACES_MAX: number = 12;
/** Maximum workspace name length (after trim) `createWorkspace` / `renameWorkspace` admit. */
export const TILING_WORKSPACE_NAME_MAX_CHARS: number = 40;
/** Default placement when a leaf enters a tree without a host placement: a new root split, leaf last. */
export const TILING_DEFAULT_WORKSPACE_PLACEMENT: TilingWorkspacePlacement = {
  kind: "root",
  side: "second",
};
/** Id of the single workspace `workspaceSetOfLayout` mints for a one-tree host. */
export const TILING_MAIN_WORKSPACE_ID: TilingWorkspaceId = "main";
/** Name of the single workspace `workspaceSetOfLayout` mints for a one-tree host. */
export const TILING_MAIN_WORKSPACE_NAME: string = "Main";

/**
 * Trim a workspace name and validate it against
 * {@link TILING_WORKSPACE_NAME_MAX_CHARS}. `null` when the trimmed name is
 * empty or too long — the ops refuse (return the set unchanged) on `null`.
 */
export function normalizeWorkspaceName(name: string): string | null {
  const trimmed: string = name.trim();
  if (trimmed.length === 0 || trimmed.length > TILING_WORKSPACE_NAME_MAX_CHARS) {
    return null;
  }
  return trimmed;
}
