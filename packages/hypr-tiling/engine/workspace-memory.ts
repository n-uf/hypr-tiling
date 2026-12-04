/**
 * Set mode: what each workspace comes back with, and the arrival rule that applies it. Pure: the renderer's render
 * and its commit-time reports call these, and so does the command step, so the rule is written once.
 *
 * @internal No entry exports this module.
 */

import { findLeafById, layoutWithMaximizedGroupMember, readLeafNodeIds } from "./state";
import type { TilingLayoutNode } from "./types";

/**
 * What a workspace last drew (set mode): the focused pane, if any, and the maximized pane. `maximize` is absent when
 * the workspace was never drawn and `null` when it was left with nothing maximized; the focus has no "none".
 * @internal
 */
export interface TilingWorkspaceMemoryEntry {
  readonly focus?: string;
  readonly maximize?: string | null;
}

/** Each workspace's memory, by workspace id. @internal */
export type TilingWorkspaceMemory = ReadonlyMap<string, TilingWorkspaceMemoryEntry>;

/** The note that a render arrives at a workspace other than the one last committed. @internal */
export interface TilingWorkspaceArrival {
  /** The workspace the wrapper last committed. */
  readonly from: string;
  /** What the workspace arrived at last drew (absent: never drawn, no route set it). */
  readonly remembered: TilingWorkspaceMemoryEntry | undefined;
  /** The held focus is the one held in the wrapper's last commit (not chosen for this workspace). */
  readonly focusInherited: boolean;
  /** The held maximize is the one held in the wrapper's last commit. */
  readonly maximizeInherited: boolean;
}

/** What the set-mode wrapper held in its last commit. @internal */
export interface TilingWorkspaceCommitRecord {
  readonly activeId: string;
  readonly focus: string | null | undefined;
  readonly maximize: string | null;
}

/**
 * The arrival of a render that draws `activeId` with this focus and maximize, against the wrapper's last commit
 * (`committed`) and what each workspace last drew (`memory`); none when it draws the workspace last committed.
 * @internal
 */
export function workspaceArrivalFor(
  committed: TilingWorkspaceCommitRecord | null,
  memory: TilingWorkspaceMemory,
  activeId: string,
  focus: string | null | undefined,
  maximize: string | null,
): TilingWorkspaceArrival | undefined {
  if (committed == null || committed.activeId === activeId) {
    return undefined;
  }
  return {
    from: committed.activeId,
    remembered: memory.get(activeId),
    focusInherited: focus === committed.focus,
    maximizeInherited: maximize === committed.maximize,
  };
}

/** The memory entry of a workspace that last drew `focus` and `maximize`. @internal */
export function drawnMemoryEntry(focus: string | null, maximize: string | null): TilingWorkspaceMemoryEntry {
  return focus == null ? { maximize } : { focus, maximize };
}

/** A workspace's memory with the focus it comes back with set to `leafId` (its maximize kept). @internal */
export function rememberedFocusEntry(
  entry: TilingWorkspaceMemoryEntry | undefined,
  leafId: string,
): TilingWorkspaceMemoryEntry {
  return { ...entry, focus: leafId };
}

/** The workspaces `memory` remembers that the set no longer has: their memory goes with them. @internal */
export function forgottenWorkspaceIds(
  memory: TilingWorkspaceMemory,
  workspaceIds: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const ids: ReadonlySet<string> = new Set<string>(workspaceIds);
  return [...memory.keys()].filter((workspaceId: string): boolean => !ids.has(workspaceId));
}

/**
 * The arrival rule for the maximize: an inherited maximize is never carried into a workspace; it is replaced by what
 * the workspace remembers where that pane is still in its tree, else nothing is maximized. `undefined`: no arrival rule
 * (no arrival, a maximize the host chose for this workspace, or an uncontrolled maximize).
 * @internal
 */
export function arrivalMaximize(
  arrival: TilingWorkspaceArrival | undefined,
  maximize: string | null | undefined,
  layout: TilingLayoutNode,
): string | null | undefined {
  if (arrival == null || !arrival.maximizeInherited || maximize === undefined) {
    return undefined;
  }
  const remembered: string | null | undefined = arrival.remembered?.maximize;
  return remembered != null && findLeafById(layout, remembered) != null ? remembered : null;
}

/**
 * The arrival rule for the focus: an inherited focus is replaced by what the workspace remembers where that pane is
 * on screen once the arrival maximize is drawn; where it remembers none, a focus on screen is kept (`null` included)
 * and one not on screen gets the first pane. `undefined`: no arrival rule.
 * @internal
 */
export function arrivalFocus(params: {
  readonly arrival: TilingWorkspaceArrival | undefined;
  readonly focus: string | null | undefined;
  readonly layout: TilingLayoutNode;
  /** The arrival rule's maximize ({@link arrivalMaximize}). */
  readonly arrivalMaximize: string | null | undefined;
  /** The maximize drawn where the arrival rule sets none. */
  readonly drawnMaximize: string | null;
  readonly maximizeEnabled: boolean;
}): string | null | undefined {
  const { arrival, focus, layout } = params;
  if (arrival == null || !arrival.focusInherited || focus === undefined) {
    return undefined;
  }
  // The panes on screen once the arrival maximize is drawn (it can show a hidden group member).
  const shownMaximize: string | null =
    params.arrivalMaximize === undefined
      ? params.drawnMaximize
      : params.maximizeEnabled
        ? params.arrivalMaximize
        : null;
  const shown: ReadonlyArray<string> = readLeafNodeIds(layoutWithMaximizedGroupMember(layout, shownMaximize));
  const remembered: string | undefined = arrival.remembered?.focus;
  if (remembered !== undefined && shown.includes(remembered)) {
    return remembered;
  }
  if (focus === null || shown.includes(focus)) {
    return focus;
  }
  return shown[0] ?? null;
}

/**
 * The pane a stale focus (one naming no pane on screen) is replaced with: on arriving at a workspace, the pane the
 * arrival rule names; while the same stale id is held, the pane already reported (`kept`); else the first pane on
 * screen in reading order.
 * @internal
 */
export function staleFocusReplacement(
  onScreen: ReadonlyArray<string>,
  arrivalFocusLeafId: string | null | undefined,
  kept: string | null,
): string | null {
  if (arrivalFocusLeafId != null && onScreen.includes(arrivalFocusLeafId)) {
    return arrivalFocusLeafId;
  }
  if (kept != null && onScreen.includes(kept)) {
    return kept;
  }
  return onScreen[0] ?? null;
}
