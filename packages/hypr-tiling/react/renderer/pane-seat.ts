import { TILING_MAIN_WORKSPACE_ID } from "../../engine/workspace-set";

/**
 * Where a pane sits in the workspace set — the `workspaceId` / `seatCount`
 * pair every {@link TilingRenderTileProps} carries (H6). Single-layout mode
 * always renders with {@link SINGLE_LAYOUT_PANE_SEAT}.
 */
export interface TilingPaneSeatContext {
  /** Workspace whose tree seats the pane. */
  readonly workspaceId: string;
  /** Number of workspaces in the set that seat the pane's tile. */
  readonly seatCount: number;
}

/** The seat context of every pane in single-layout mode (`"main"`, seated once). */
export const SINGLE_LAYOUT_PANE_SEAT: TilingPaneSeatContext = {
  workspaceId: TILING_MAIN_WORKSPACE_ID,
  seatCount: 1,
};
