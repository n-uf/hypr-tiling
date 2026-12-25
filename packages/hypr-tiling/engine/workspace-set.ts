/**
 * Workspace set — several layout trees over ONE pool of tiles, one active.
 * A workspace is a host-named tree
 * (`TilingLayoutNode | null`; `null` = an empty workspace). Leaves are the
 * shared item space: a leaf `{ id, tileId }` may be seated in several
 * workspaces (shown in each), at most once per workspace, and its `id` ↔
 * `tileId` binding is the same in every seat. Framework-free and pure: every
 * op returns a NEW set, or the SAME reference when it is a no-op, and never
 * throws on a bad id — the total-function contract of the tree reducers.
 *
 * Cross-tree moves reuse the tree reducers' halves (`extractLeafNode`,
 * `engine/split/extract.ts` + `insertLeafInto`, `engine/split/swap-insert.ts`)
 * instead of re-deriving them.
 */
export * from "./workspaces/types";
export * from "./workspaces/lifecycle";
export * from "./workspaces/equality";
export * from "./workspaces/query";
export * from "./workspaces/seating";
export * from "./workspaces/integrity";
export * from "./workspaces/repair-types";
export * from "./workspaces/repair";
