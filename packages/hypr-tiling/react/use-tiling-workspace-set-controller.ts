/**
 * Host-agnostic workspace-set controller: keeps locally-edited trees,
 * coalesces tree commits, and applies lifecycle / move / reveal immediately.
 * Replaces the `localTrees` / `pendingRef` / `lastPersistedRef` block a set
 * host otherwise keeps by hand.
 */
export { useTilingWorkspaceSetController } from "./workspace-set-controller/controller";
export type {
  TilingWorkspaceSetCommitReason,
  TilingWorkspaceSetController,
  TilingWorkspaceSetControllerOptions,
} from "./workspace-set-controller/types";
