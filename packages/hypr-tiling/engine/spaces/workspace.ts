import type { TilingWorkspace, TilingWorkspaceId } from "../workspaces/types";

/** A workspace whose panes are held by a space of some kind instead of a `layout` tree. */
export interface TilingSpaceWorkspace<TKind extends string = string, TModel = unknown> {
  /** Unique within the set. */
  readonly id: TilingWorkspaceId;
  readonly name: string;
  readonly space: {
    readonly kind: TKind;
    /** The kind's own model, or `null` for an empty workspace. */
    readonly model: TModel | null;
  };
}

/** A workspace of either form. */
export type TilingAnyWorkspace = TilingWorkspace | TilingSpaceWorkspace;

/**
 * The workspace set over any workspace form. Without a type argument it is the set of split-tree workspaces hosts
 * already hold, field for field.
 */
export interface TilingWorkspaceSet<W extends TilingAnyWorkspace = TilingWorkspace> {
  /** Tab order. At least one workspace. */
  readonly workspaces: ReadonlyArray<W>;
  /** Always one of `workspaces[].id`. */
  readonly activeId: TilingWorkspaceId;
}
