import { layoutWithMaximizedGroupMember, readLeafNodeIds } from "../state";
import type {
  ResolvedTilingKeyChordModifiers,
  TilingFocusDirection,
  TilingKeyboardModifierState,
  TilingLayoutNode,
  TilingMovePlacement,
  TilingPaneCycleDirection,
  TilingPaneSwitcherState,
} from "../types";

/**
 * Map a move-mode focus direction onto the `insertLeafAdjacent` placement edge
 * of the chosen destination. Moving a pane toward a direction lands it on the
 * SAME-named edge of the neighbor in that direction: e.g. in `[A|B]` with `A`
 * the source, moving `right` selects `B` as the target and inserts `A` on `B`'s
 * `right` → `[B|A]` (A relocated rightward). `left → "left"`, `right →
 * "right"`, `up → "top"`, `down → "bottom"`.
 */
export function directionToPlacement(direction: TilingFocusDirection): TilingMovePlacement {
  if (direction === "left") {
    return "left";
  }
  if (direction === "right") {
    return "right";
  }
  if (direction === "up") {
    return "top";
  }
  return "bottom";
}

/** Next index with wraparound. `currentIndex < 0` → first index. @internal */
export function cycleNextIndex(currentIndex: number, count: number): number {
  if (count <= 0) {
    return -1;
  }
  if (currentIndex < 0) {
    return 0;
  }
  return (currentIndex + 1) % count;
}

/** Previous index with wraparound. `currentIndex < 0` → last index. @internal */
export function cyclePreviousIndex(currentIndex: number, count: number): number {
  if (count <= 0) {
    return -1;
  }
  if (currentIndex < 0) {
    return count - 1;
  }
  return (currentIndex - 1 + count) % count;
}

/**
 * Map a 1-based pane number to a 0-based index. Out-of-range (or non-integer)
 * requests are a no-op (return `null`) — NOT clamped to the nearest pane.
 * @internal
 */
export function jumpToPaneIndex(paneNumber: number, count: number): number | null {
  if (!Number.isInteger(paneNumber)) {
    return null;
  }
  if (paneNumber < 1 || paneNumber > count) {
    return null;
  }
  return paneNumber - 1;
}

/**
 * The numbered panes, in slot order: one leaf id per slot of the split tree, in reading order. Index plus one is the
 * pane number: the number `Alt+N`, `focus-jump` and `focus-cycle` use, and the number a pane tab
 * (`TilingPaneTab.ordinal`), a pane switcher card and `paneOrdinal` show. The renderer's command router reads this
 * same list. One exception: while a group's hidden member is lifted by a drag, the tabs show that member in its
 * group's slot, but the router still counts the group's shown tab, so a press on that tab does nothing until the
 * drag ends.
 *
 * A group fills one slot and counts once. A slot's pane is its shown member: the maximized member when the maximize
 * is in that slot, otherwise the group's shown tab. A group's hidden members have no number; reach them by id
 * (`focus-pane`, `maximize`) or through the group's own tabs (`group-tab-jump`). A number does not change with the
 * window's size, with a fold, or with a maximize; a maximize only changes which member stands for its group.
 *
 * Not `queryTilingLayout(layout).leafIds`: that reads the layout alone, so a group gives its shown tab even while
 * another of its members is maximized. It is not the numbering.
 *
 * @param layout - The layout the renderer draws.
 * @param maximizedLeafId - The maximized pane the renderer draws (`null` when nothing is maximized).
 *
 * @example
 * Number your own "jump to pane N" buttons with this list and dispatch the built-in `focus-jump` command:
 *
 * ```tsx
 * import { readNumberedPaneIds } from "@n-uf/hypr-tiling";
 *
 * readNumberedPaneIds(layout, maximizedLeafId).map((leafId, i) => (
 *   <button key={leafId} onClick={() => handle.dispatch({ kind: "focus-jump", paneNumber: i + 1 })}>
 *     {i + 1}
 *   </button>
 * ));
 * ```
 */
export function readNumberedPaneIds(
  layout: TilingLayoutNode,
  maximizedLeafId: string | null,
): ReadonlyArray<string> {
  return readLeafNodeIds(layoutWithMaximizedGroupMember(layout, maximizedLeafId));
}

/**
 * The pane number (1-based) of `leafId` in `numberedPaneIds`, or `null` when it has none (a group's hidden member,
 * an id not in the layout).
 * @internal
 */
export function paneNumberOf(numberedPaneIds: ReadonlyArray<string>, leafId: string): number | null {
  const index: number = numberedPaneIds.indexOf(leafId);
  return index < 0 ? null : index + 1;
}

/**
 * The id at a 1-based pane number of `numberedPaneIds`, or `null` when the number is no pane.
 * @internal
 */
export function paneIdOfNumber(numberedPaneIds: ReadonlyArray<string>, paneNumber: number): string | null {
  const index: number | null = jumpToPaneIndex(paneNumber, numberedPaneIds.length);
  return index == null ? null : numberedPaneIds[index];
}

/**
 * Resolve the cycled (next/previous, wraparound) leaf id, or `null` if empty.
 * @internal
 */
export function resolveCycledPaneId(
  leafIds: ReadonlyArray<string>,
  currentLeafId: string | null,
  direction: TilingPaneCycleDirection,
): string | null {
  const count: number = leafIds.length;
  if (count === 0) {
    return null;
  }
  const currentIndex: number = currentLeafId == null ? -1 : leafIds.indexOf(currentLeafId);
  const nextIndex: number = direction === "next"
    ? cycleNextIndex(currentIndex, count)
    : cyclePreviousIndex(currentIndex, count);
  if (nextIndex < 0 || nextIndex >= count) {
    return null;
  }
  return leafIds[nextIndex];
}

/**
 * The pane a `focus-jump` with `paneNumber` goes to, or `null` when the number is no pane (out of range, not an
 * integer: the jump does nothing). It reads the slot order itself ({@link readNumberedPaneIds}), so it names the
 * same pane as the tab, the switcher card and the key with that number.
 *
 * @param layout - The layout the renderer draws.
 * @param maximizedLeafId - The maximized pane the renderer draws (`null` when nothing is maximized).
 * @param paneNumber - The 1-based pane number.
 *
 * @example
 * Label a host's own "jump to pane N" button with the pane it goes to:
 *
 * ```tsx
 * import { resolveJumpedPaneId } from "@n-uf/hypr-tiling";
 *
 * const targetLeafId = resolveJumpedPaneId(layout, maximizedLeafId, 2); // null → no pane 2
 * // render a button that dispatches { kind: "focus-jump", paneNumber: 2 } when targetLeafId != null
 * ```
 */
export function resolveJumpedPaneId(
  layout: TilingLayoutNode,
  maximizedLeafId: string | null,
  paneNumber: number,
): string | null {
  return paneIdOfNumber(readNumberedPaneIds(layout, maximizedLeafId), paneNumber);
}

/**
 * Resolve the next maximized-leaf state from a toggle on `focusedLeafId`:
 * - no focused pane → unchanged (returns the current maximized id);
 * - toggling the already-maximized pane → restore (`null`);
 * - otherwise → maximize the focused pane.
 */
export function resolveMaximizeToggle(
  currentMaximizedLeafId: string | null,
  focusedLeafId: string | null,
): string | null {
  if (focusedLeafId == null) {
    return currentMaximizedLeafId;
  }
  if (currentMaximizedLeafId === focusedLeafId) {
    return null;
  }
  return focusedLeafId;
}

// --- macOS Cmd+Tab-style pane switcher (pure state transitions) ------------

/**
 * Open the switcher from a cycle press: seed from the focused pane and advance
 * once in `direction` (so the first `Alt+]` already highlights the next pane,
 * matching the macOS Cmd+Tab feel). Returns `null` when there are no panes.
 * @internal
 */
export function openPaneSwitcher(
  leafIds: ReadonlyArray<string>,
  focusedLeafId: string | null,
  direction: TilingPaneCycleDirection,
  holdModifiers: ResolvedTilingKeyChordModifiers,
): TilingPaneSwitcherState | null {
  const selectedLeafId: string | null = resolveCycledPaneId(leafIds, focusedLeafId, direction);
  if (selectedLeafId == null) {
    return null;
  }
  return { selectedLeafId, holdModifiers };
}

/**
 * Advance the open switcher's highlight one step in `direction` (wraparound).
 * @internal
 */
export function advancePaneSwitcher(
  leafIds: ReadonlyArray<string>,
  state: TilingPaneSwitcherState,
  direction: TilingPaneCycleDirection,
): TilingPaneSwitcherState {
  const nextLeafId: string | null = resolveCycledPaneId(leafIds, state.selectedLeafId, direction);
  if (nextLeafId == null) {
    return state;
  }
  return { ...state, selectedLeafId: nextLeafId };
}

/**
 * Set the open switcher's highlight to a 1-based pane number. Out-of-range
 * requests are a no-op (the highlight is unchanged), mirroring the
 * non-clamping jump semantics.
 * @internal
 */
export function jumpPaneSwitcher(
  leafIds: ReadonlyArray<string>,
  state: TilingPaneSwitcherState,
  paneNumber: number,
): TilingPaneSwitcherState {
  const jumpedLeafId: string | null = paneIdOfNumber(leafIds, paneNumber);
  if (jumpedLeafId == null) {
    return state;
  }
  return { ...state, selectedLeafId: jumpedLeafId };
}

/**
 * The pane id to activate when the switcher commits.
 * @internal
 */
export function commitPaneSwitcher(state: TilingPaneSwitcherState): string {
  return state.selectedLeafId;
}

/**
 * Whether the switcher should commit given the post-keyup modifier state: it
 * commits as soon as ANY of the modifiers it was opened under is no longer
 * held. (Default flow: opened under Alt → commits when Alt is released.)
 * @internal
 */
export function isSwitcherHoldReleased(
  event: TilingKeyboardModifierState,
  holdModifiers: ResolvedTilingKeyChordModifiers,
): boolean {
  if (holdModifiers.alt && !event.altKey) {
    return true;
  }
  if (holdModifiers.ctrl && !event.ctrlKey) {
    return true;
  }
  if (holdModifiers.meta && !event.metaKey) {
    return true;
  }
  if (holdModifiers.shift && !event.shiftKey) {
    return true;
  }
  return false;
}
