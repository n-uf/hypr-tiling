/** The controller's options as handlers read them: defaults applied, always those of the last commit. */
import type { TilingWorkspaceSet } from "../../engine/workspace-set";
import { useLatestRef, type LatestRef } from "../use-latest-ref";
import type { TilingWorkspaceSetControllerOptions } from "./types";

const DEFAULT_MAX_WORKSPACES: number = 12;
const DEFAULT_TREE_DEBOUNCE_MS: number = 400;

/** The default `mintWorkspaceId`. */
function defaultMintWorkspaceId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `ws-${crypto.randomUUID()}`;
  }
  return `ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** One ref per option the handlers read. */
export interface LatestControllerOptions {
  readonly onCommitRef: LatestRef<TilingWorkspaceSetControllerOptions["onCommit"]>;
  readonly readOnlyRef: LatestRef<boolean>;
  readonly treeDebounceMsRef: LatestRef<number>;
  readonly mintWorkspaceIdRef: LatestRef<() => string>;
  readonly nextWorkspaceNameRef: LatestRef<TilingWorkspaceSetControllerOptions["nextWorkspaceName"]>;
  readonly maxWorkspacesRef: LatestRef<number>;
  readonly defaultsRef: LatestRef<TilingWorkspaceSet | undefined>;
}

/** The refs of {@link LatestControllerOptions}, published with each commit. */
export function useLatestOptions(options: TilingWorkspaceSetControllerOptions): LatestControllerOptions {
  const {
    onCommit,
    treeDebounceMs = DEFAULT_TREE_DEBOUNCE_MS,
    readOnly = false,
    mintWorkspaceId = defaultMintWorkspaceId,
    nextWorkspaceName,
    maxWorkspaces = DEFAULT_MAX_WORKSPACES,
    defaults,
  } = options;
  const onCommitRef = useLatestRef(onCommit);
  const readOnlyRef = useLatestRef<boolean>(readOnly);
  const treeDebounceMsRef = useLatestRef<number>(treeDebounceMs);
  const mintWorkspaceIdRef = useLatestRef(mintWorkspaceId);
  const nextWorkspaceNameRef = useLatestRef(nextWorkspaceName);
  const maxWorkspacesRef = useLatestRef<number>(maxWorkspaces);
  const defaultsRef = useLatestRef<TilingWorkspaceSet | undefined>(defaults);
  return {
    onCommitRef,
    readOnlyRef,
    treeDebounceMsRef,
    mintWorkspaceIdRef,
    nextWorkspaceNameRef,
    maxWorkspacesRef,
    defaultsRef,
  };
}
