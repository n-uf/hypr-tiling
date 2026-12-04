/**
 * Set mode: what each workspace comes back with, and the arrival rule that applies it. Pure: the renderer's render
 * and its commit-time reports call these, and so does the command step, so the rule is written once.
 *
 * @internal No entry exports this module.
 */

import { carriedArrivalLift, leftWorkspaceMaximize } from "./maximize-lift";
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
  /** A command's switch made this arrival and reported it already: the commit applies the rule, reports nothing. */
  readonly reported?: boolean;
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

/** A workspace and a pane in it. @internal */
export interface TilingWorkspaceLeaf {
  readonly workspaceId: string;
  readonly leafId: string;
}

/**
 * The memory after a workspace step, in the order the rules apply: the focus a move sends to its destination
 * (`rememberFocus`); on a switch, what the workspace left draws (its focus where on screen, its maximize) and the pane
 * a reveal names in its own workspace; then the workspaces the set no longer has are forgotten. `fromLayout` is the
 * layout of the workspace left (`null`: an empty workspace, which draws nothing to remember).
 * @internal
 */
export function workspaceStepMemory(params: {
  readonly memory: TilingWorkspaceMemory;
  readonly from: string;
  readonly fromLayout: TilingLayoutNode | null;
  readonly switched: boolean;
  readonly focus: string | null;
  readonly maximize: string | null;
  readonly maximizeEnabled: boolean;
  readonly rememberFocus: TilingWorkspaceLeaf | null;
  readonly revealed: TilingWorkspaceLeaf | null;
  readonly workspaceIds: ReadonlyArray<string>;
  /**
   * The maximize a held pane's drag lifted in the workspace left (absent or `null`: no lift). A lift is never
   * remembered: the workspace comes back with what it had ({@link leftWorkspaceMaximize}).
   */
  readonly liftedMaximize?: string | null;
  /** The left workspace's layout after the step's move; read only for `liftedMaximize`. */
  readonly fromLayoutAfter?: TilingLayoutNode | null;
}): ReadonlyMap<string, TilingWorkspaceMemoryEntry> {
  const memory: Map<string, TilingWorkspaceMemoryEntry> = new Map<string, TilingWorkspaceMemoryEntry>(params.memory);
  const { rememberFocus, revealed } = params;
  if (rememberFocus != null) {
    memory.set(rememberFocus.workspaceId, rememberedFocusEntry(memory.get(rememberFocus.workspaceId), rememberFocus.leafId));
  }
  if (params.switched) {
    if (params.fromLayout != null) {
      // What the workspace left draws is what it comes back with; a lift is seen through.
      const drawnMaximize: string | null = leftWorkspaceMaximize({
        held: params.maximize,
        lifted: params.liftedMaximize ?? null,
        layoutAfter: params.fromLayoutAfter ?? null,
        maximizeEnabled: params.maximizeEnabled,
      });
      const onScreen: ReadonlyArray<string> = readLeafNodeIds(
        layoutWithMaximizedGroupMember(params.fromLayout, drawnMaximize),
      );
      const focus: string | null = params.focus;
      memory.set(params.from, drawnMemoryEntry(focus != null && onScreen.includes(focus) ? focus : null, drawnMaximize));
    }
    if (revealed != null) {
      memory.set(revealed.workspaceId, rememberedFocusEntry(memory.get(revealed.workspaceId), revealed.leafId));
    }
  }
  for (const workspaceId of forgottenWorkspaceIds(memory, params.workspaceIds)) {
    memory.delete(workspaceId);
  }
  return memory;
}

/** The focus and maximize a step's switch arrives with, and why each changed (absent: unchanged). @internal */
export interface TilingSwitchArrival {
  readonly focus: string | null;
  readonly focusReason?: "switch" | "stale";
  readonly maximize: string | null;
  readonly maximizeReason?: "switch";
  /** A carried arrival: the maximize the arrival restored and the held pane lifted at once (absent: none). */
  readonly lifted?: string;
}

/**
 * The arrival a step's switch makes at a workspace drawing `layout`, with the focus and maximize held when it switched
 * (both inherited: a step changes neither itself). The same rule the renderer applies at the commit
 * ({@link arrivalMaximize}, {@link arrivalFocus}). Where no focus is held yet (`focusHeld: false`: set mode, focus
 * uncontrolled, nothing reported) there is no arrival focus rule: a focus not on screen moves to the first pane on
 * screen, reason `stale`, as the renderer's own focus does.
 * @internal
 */
export function workspaceSwitchArrival(params: {
  readonly from: string;
  readonly remembered: TilingWorkspaceMemoryEntry | undefined;
  readonly layout: TilingLayoutNode;
  readonly focus: string | null;
  readonly focusHeld: boolean;
  readonly maximize: string | null;
  readonly maximizeEnabled: boolean;
  /**
   * The switch carries a held pane in (a spring-loaded tab): the arrival's maximize is lifted in the same step, so the
   * arrival is drawn, and judged for focus, with its whole tree shown. The lifted pane is returned in `lifted`.
   */
  readonly carried?: boolean;
}): TilingSwitchArrival {
  const { focus, maximize, layout, maximizeEnabled } = params;
  const arrival: TilingWorkspaceArrival = {
    from: params.from,
    remembered: params.remembered,
    focusInherited: true,
    maximizeInherited: true,
  };
  const restored: string | null | undefined = arrivalMaximize(arrival, maximize, layout);
  // A carried arrival lifts what the arrival restores: one step, so only the net value is drawn and reported.
  const lifted: string | null =
    params.carried === true && restored != null
      ? carriedArrivalLift({ maximize: restored, layout, maximizeEnabled })
      : null;
  const arrivedMaximize: string | null | undefined = lifted != null ? null : restored;
  const drawnMaximize: string | null = maximizeEnabled ? maximize : null;
  let nextFocus: string | null = focus;
  let focusReason: "switch" | "stale" | undefined;
  if (params.focusHeld) {
    const arrivedFocus: string | null | undefined = arrivalFocus({
      arrival,
      focus,
      layout,
      arrivalMaximize: arrivedMaximize,
      drawnMaximize,
      maximizeEnabled,
    });
    if (arrivedFocus != null && arrivedFocus !== focus) {
      nextFocus = arrivedFocus;
      focusReason = "switch";
    }
  } else {
    // The panes on screen once the arrival maximize is drawn (it can show a hidden group member).
    const shownMaximize: string | null =
      arrivedMaximize === undefined ? drawnMaximize : maximizeEnabled ? arrivedMaximize : null;
    const shown: ReadonlyArray<string> = readLeafNodeIds(layoutWithMaximizedGroupMember(layout, shownMaximize));
    if (focus == null || !shown.includes(focus)) {
      const replacement: string | null = staleFocusReplacement(shown, undefined, null);
      if (replacement != null) {
        nextFocus = replacement;
        focusReason = "stale";
      }
    }
  }
  const nextMaximize: string | null = arrivedMaximize !== undefined ? arrivedMaximize : maximize;
  return {
    focus: nextFocus,
    ...(focusReason != null ? { focusReason } : {}),
    maximize: nextMaximize,
    ...(nextMaximize !== maximize ? { maximizeReason: "switch" as const } : {}),
    ...(lifted != null ? { lifted } : {}),
  };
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
