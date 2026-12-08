/**
 * The multi-selection model (`paneSwitching.multiSelectGrouping`), as pure functions the renderer and the command
 * router wire. None is exported from the package: a host reads the set through `TilingCommandHandle.multiSelection()`
 * and the render args, and acts on it with the `group-multi-selection` command. `isMultiSelectModifierActive` is the
 * one public name here (from the main entry).
 *
 * The set holds loose panes and whole groups ({@link TilingMultiSelectionEntry}); a member of a group is never in it.
 * Selecting a member selects its group ({@link multiSelectionEntryOf}). After any change to the layout, an entry that
 * is no longer a loose pane or a whole group leaves the set ({@link pruneMultiSelection}), in order.
 *
 * One rule decides what `group-multi-selection` does ({@link MultiSelectionAction}): two or more loose panes form a
 * group; one group plus loose panes takes the panes in as tabs; two or more groups are unavailable. The action the
 * render args and the handle report and the change the command makes come from the same reading of the set
 * ({@link multiSelectionAction}, {@link planMultiSelectionGroup}), so they never disagree.
 *
 * Cross-ref: `state.ts` (`groupLeaves`, `addLeafToGroup`: the tree operations reused here), `command-router.ts` (the
 * `group-multi-selection` arm).
 */

import { addLeafToGroup, findGroupById, findGroupContainingLeaf, findLeafById, groupLeaves, setActiveGroupMember } from "./state";
import type { MultiSelectionAction, TilingLayoutNode, TilingMultiSelection, TilingMultiSelectionEntry } from "./types";

/** The fewest entries `group-multi-selection` acts on. */
const MULTI_SELECTION_MIN_ENTRIES: number = 2;

/** No entries: the empty multi-selection. */
export const EMPTY_MULTI_SELECTION: ReadonlyArray<TilingMultiSelectionEntry> = Object.freeze([]);

/** The read of an empty multi-selection (`TilingCommandHandle.multiSelection()` with nothing selected or drawn). */
export const EMPTY_MULTI_SELECTION_READ: TilingMultiSelection = Object.freeze({ entries: EMPTY_MULTI_SELECTION, action: null });

/**
 * The modifier-key subset of a pointer/mouse event that discriminates a
 * multi-select click from a plain click. The multi-select / grouping modifier is
 * unified on Alt/Opt across every surface (header click + the Alt+G key), chosen
 * for minimal cross-browser interference: `altKey` = Opt on macOS, Alt on
 * Windows/Linux.
 */
export interface MultiSelectModifierState {
  /** Whether Alt/Opt was held (the multi-select discriminator). */
  readonly altKey: boolean;
}

/**
 * `true` when the event carries the multi-select modifier — Alt/Opt (`altKey`),
 * the single chord both the header toggle and the Alt+G group key key off.
 *
 * @example
 * In a custom `renderTile`, select the clicked pane (its group, for a group
 * member) only when the platform multi-select modifier is held (a plain click
 * falls through to focus):
 *
 * ```tsx
 * import { isMultiSelectModifierActive } from "@n-uf/hypr-tiling";
 *
 * <header
 *   onClick={(event) => {
 *     if (args.isMultiSelectGroupingEnabled && isMultiSelectModifierActive(event)) {
 *       event.preventDefault();
 *       args.onToggleMultiSelect();
 *     }
 *   }}
 * />
 * ```
 */
export function isMultiSelectModifierActive(event: MultiSelectModifierState): boolean {
  return event.altKey;
}

/**
 * The entry a pane's selection control means: the pane itself when it is a loose pane, its whole group when it is a
 * group member, `null` when `leafId` is not in `layout`.
 */
export function multiSelectionEntryOf(layout: TilingLayoutNode, leafId: string): TilingMultiSelectionEntry | null {
  if (findLeafById(layout, leafId) == null) {
    return null;
  }
  const group = findGroupContainingLeaf(layout, leafId);
  return group != null ? { kind: "group", id: group.id } : { kind: "pane", id: leafId };
}

/** Whether `entry` is a loose pane or a whole group of `layout` now: the only entries the set may hold. */
export function isMultiSelectionEntryLive(layout: TilingLayoutNode, entry: TilingMultiSelectionEntry): boolean {
  if (entry.kind === "group") {
    return findGroupById(layout, entry.id) != null;
  }
  return findLeafById(layout, entry.id) != null && findGroupContainingLeaf(layout, entry.id) == null;
}

function sameEntry(a: TilingMultiSelectionEntry, b: TilingMultiSelectionEntry): boolean {
  return a.kind === b.kind && a.id === b.id;
}

/** Whether `entry` is in `entries`; `false` for `null`. */
export function hasMultiSelectionEntry(
  entries: ReadonlyArray<TilingMultiSelectionEntry>,
  entry: TilingMultiSelectionEntry | null,
): boolean {
  return entry != null && entries.some((candidate: TilingMultiSelectionEntry): boolean => sameEntry(candidate, entry));
}

/**
 * `entries` with `entry` toggled: present → removed, absent → appended (selection order is kept). A new array; the
 * input is never changed.
 */
export function toggleMultiSelectionEntry(
  entries: ReadonlyArray<TilingMultiSelectionEntry>,
  entry: TilingMultiSelectionEntry,
): ReadonlyArray<TilingMultiSelectionEntry> {
  return hasMultiSelectionEntry(entries, entry)
    ? entries.filter((candidate: TilingMultiSelectionEntry): boolean => !sameEntry(candidate, entry))
    : [...entries, { kind: entry.kind, id: entry.id }];
}

/**
 * `entries` without every entry that is no longer a loose pane or a whole group of `layout` (a pane that joined a
 * group, a group that dissolved, anything removed), in the same order. The same array when nothing leaves, so a
 * caller can skip a state update.
 */
export function pruneMultiSelection(
  entries: ReadonlyArray<TilingMultiSelectionEntry>,
  layout: TilingLayoutNode,
): ReadonlyArray<TilingMultiSelectionEntry> {
  const kept: ReadonlyArray<TilingMultiSelectionEntry> = entries.filter((entry: TilingMultiSelectionEntry): boolean =>
    isMultiSelectionEntryLive(layout, entry),
  );
  return kept.length === entries.length ? entries : kept;
}

/**
 * The set as `layout` has it, for the renderer's four readers and writers of the stored set: the render, the layout
 * effect that cleans the store, a toggle and Alt+G. With the feature off it is empty; else
 * {@link pruneMultiSelection}, the same array when nothing leaves. A command's state carries the stored set as it is
 * (empty with the feature off); the router's plan reads it through {@link pruneMultiSelection}, the same rule.
 * @internal
 */
export function liveMultiSelection(
  entries: ReadonlyArray<TilingMultiSelectionEntry>,
  layout: TilingLayoutNode,
  enabled: boolean,
): ReadonlyArray<TilingMultiSelectionEntry> {
  if (!enabled) {
    return entries.length === 0 ? entries : EMPTY_MULTI_SELECTION;
  }
  return pruneMultiSelection(entries, layout);
}

/** The live entries of a set, split by kind, in selection order. */
interface MultiSelectionReading {
  readonly panes: ReadonlyArray<string>;
  readonly groups: ReadonlyArray<string>;
}

function readMultiSelection(
  layout: TilingLayoutNode,
  entries: ReadonlyArray<TilingMultiSelectionEntry>,
): MultiSelectionReading {
  const live: ReadonlyArray<TilingMultiSelectionEntry> = pruneMultiSelection(entries, layout);
  return {
    panes: live.filter((entry: TilingMultiSelectionEntry): boolean => entry.kind === "pane").map((entry) => entry.id),
    groups: live.filter((entry: TilingMultiSelectionEntry): boolean => entry.kind === "group").map((entry) => entry.id),
  };
}

const GROUP_ACTION: MultiSelectionAction = Object.freeze({ kind: "group" });
const ADD_TO_GROUP_ACTION: MultiSelectionAction = Object.freeze({ kind: "add-to-group" });
const SEVERAL_GROUPS_ACTION: MultiSelectionAction = Object.freeze({ kind: "unavailable", reason: "several-groups" });

function actionOf(reading: MultiSelectionReading): MultiSelectionAction | null {
  if (reading.panes.length + reading.groups.length < MULTI_SELECTION_MIN_ENTRIES) {
    return null;
  }
  if (reading.groups.length >= 2) {
    return SEVERAL_GROUPS_ACTION;
  }
  return reading.groups.length === 1 ? ADD_TO_GROUP_ACTION : GROUP_ACTION;
}

/**
 * What `group-multi-selection` would do with `entries` in `layout` ({@link MultiSelectionAction}), or `null` with
 * fewer than two live entries. Entries that are no longer live are not counted. The values are shared objects, so
 * two calls with the same answer return the same object.
 */
export function multiSelectionAction(
  layout: TilingLayoutNode,
  entries: ReadonlyArray<TilingMultiSelectionEntry>,
): MultiSelectionAction | null {
  return actionOf(readMultiSelection(layout, entries));
}

/** A text that is equal for two sets with the same entries in the same order and the same action. */
export function multiSelectionKeyOf(
  entries: ReadonlyArray<TilingMultiSelectionEntry>,
  action: MultiSelectionAction | null,
): string {
  const actionKey: string = action == null ? "-" : action.kind === "unavailable" ? `unavailable:${action.reason}` : action.kind;
  return JSON.stringify([entries.map((entry: TilingMultiSelectionEntry): string => `${entry.kind}:${entry.id}`), actionKey]);
}

/** What a `group-multi-selection` that changes the layout makes: the next layout, and where focus goes, if anywhere. */
export interface MultiSelectionGroupPlan {
  /** The next layout. */
  readonly layout: TilingLayoutNode;
  /** The pane that takes focus (the target group's active tab, when the focused pane became a hidden tab), else `null`. */
  readonly focusLeafId: string | null;
}

/**
 * The change `group-multi-selection` makes, or `null` when it makes none (its action is not `"group"` or
 * `"add-to-group"`):
 *
 * - two or more loose panes: `groupLeaves` of them, hosted by `host` if it is selected, else `focusedLeafId` if it is
 *   selected, else the first selected pane;
 * - one group plus loose panes: the panes appended to the group as tabs in selection order, its active tab kept; when
 *   the focused pane is one of them, focus moves to that active tab. `host` is not read.
 */
export function planMultiSelectionGroup(
  layout: TilingLayoutNode,
  entries: ReadonlyArray<TilingMultiSelectionEntry>,
  options: { readonly host?: string | null; readonly focusedLeafId?: string | null } = {},
): MultiSelectionGroupPlan | null {
  const reading: MultiSelectionReading = readMultiSelection(layout, entries);
  const action: MultiSelectionAction | null = actionOf(reading);
  if (action == null || action.kind === "unavailable") {
    return null;
  }
  if (action.kind === "group") {
    const host: string =
      [options.host, options.focusedLeafId].find(
        (id: string | null | undefined): id is string => id != null && reading.panes.includes(id),
      ) ?? reading.panes[0];
    return { layout: groupLeaves(layout, reading.panes, { hostLeafId: host }), focusLeafId: null };
  }
  const groupId: string = reading.groups[0];
  const activeMemberId: string | undefined = findGroupById(layout, groupId)?.activeMemberId;
  if (activeMemberId == null) {
    return null;
  }
  let next: TilingLayoutNode = layout;
  for (const paneId of reading.panes) {
    next = addLeafToGroup(next, groupId, paneId);
  }
  next = setActiveGroupMember(next, groupId, activeMemberId);
  const focusLeafId: string | null =
    options.focusedLeafId != null && reading.panes.includes(options.focusedLeafId) ? activeMemberId : null;
  return { layout: next, focusLeafId };
}
