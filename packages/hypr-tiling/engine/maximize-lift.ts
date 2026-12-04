/**
 * The maximize a drag lifts, and what each workspace has once the drag leaves it or ends. Pure: the renderer's lift
 * and the set wrapper's workspace step call these, so the rule is written once.
 *
 * The model: a lift belongs to the drag, a maximize to its workspace. While a pane is held over a workspace, that
 * workspace's whole tree is drawn (the maximize is lifted). A lift is never remembered. A drag changes a maximize
 * only where it leaves a pane: a workspace in which the drag leaves a pane it placed there (by a drop, or by a pane
 * carried in on a spring-loaded tab) has no maximize afterwards; every other workspace has the maximize it had,
 * where that pane is still in its tree and nothing newer replaced it.
 *
 * @internal No entry exports this module.
 */

import { findLeafById } from "./state";
import type { TilingLayoutNode } from "./types";

/**
 * The lift of the workspace on screen: the maximize the drag lifted there, and the panes the drag carried into it
 * (empty where the drag began there). One record, read only for its own workspace.
 * @internal
 */
export interface TilingLiftRecord {
  readonly workspaceId: string;
  readonly leafId: string;
  readonly carriedLeafIds: ReadonlyArray<string>;
}

/**
 * How a drag ends in the workspace on screen: a drop there, a claim (the held pane is taken away: a workspace-tab drop
 * that stays, or the host's own target), or anything else (Escape, a release over the pane's own place, a declined
 * claim, a release before a spring-load rearm, a rearm that is dropped).
 * @internal
 */
export type TilingLiftEnd = "drop" | "claim" | "cancel";

/**
 * The maximize a drag lifts on arriving in a workspace it carries a pane into: the arrival's maximize, where maximize
 * is on and its pane is in the tree; else none.
 * @internal
 */
export function carriedArrivalLift(params: {
  readonly maximize: string | null;
  readonly layout: TilingLayoutNode;
  readonly maximizeEnabled: boolean;
}): string | null {
  const { maximize, layout } = params;
  if (!params.maximizeEnabled || maximize == null) {
    return null;
  }
  return findLeafById(layout, maximize) != null ? maximize : null;
}

/**
 * The maximize to give back when a drag ends in the workspace on screen, or `null` for none. A drop gives nothing
 * back. Any other end gives the lifted maximize back only where the drag leaves no pane it placed there (a pane it
 * carried in that is still in the tree and not taken by a claim), where the lifted pane is still in the tree and not
 * taken by a claim, and where nothing newer replaced it (the held value is still none).
 * @internal
 */
export function liftGiveBack(params: {
  readonly end: TilingLiftEnd;
  readonly lifted: string | null;
  /** The workspace's maximize now (`null`: what the lift left). */
  readonly held: string | null;
  readonly layout: TilingLayoutNode;
  /** The panes the drag carried into this workspace (empty where it began here). */
  readonly carriedLeafIds: ReadonlyArray<string>;
  /** The panes the drag holds (a claim takes them away). */
  readonly heldLeafIds: ReadonlyArray<string>;
  readonly maximizeEnabled: boolean;
}): string | null {
  const { end, lifted, layout } = params;
  if (end === "drop" || lifted == null || !params.maximizeEnabled || params.held != null) {
    return null;
  }
  const taken: ReadonlyArray<string> = end === "claim" ? params.heldLeafIds : [];
  const stays = (leafId: string): boolean => !taken.includes(leafId) && findLeafById(layout, leafId) != null;
  if (!stays(lifted)) {
    return null;
  }
  // A pane the drag carried in and leaves here was placed here: the workspace keeps its tree open.
  const placed: boolean = params.carriedLeafIds.some(stays);
  return placed ? null : lifted;
}

/**
 * What a workspace the drag leaves (a switch while a pane is held) comes back with: the held maximize where it is
 * newer than the lift, else the lifted one where its pane is still in the workspace's tree after the move, else none.
 * With no lift, the held maximize (what the workspace draws).
 * @internal
 */
export function leftWorkspaceMaximize(params: {
  readonly held: string | null;
  readonly lifted: string | null;
  /** The left workspace's layout after the step's move (`null`: it is empty). */
  readonly layoutAfter: TilingLayoutNode | null;
  readonly maximizeEnabled: boolean;
}): string | null {
  if (!params.maximizeEnabled) {
    return null;
  }
  if (params.held != null || params.lifted == null) {
    return params.held;
  }
  return params.layoutAfter != null && findLeafById(params.layoutAfter, params.lifted) != null ? params.lifted : null;
}
