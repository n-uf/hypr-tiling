import * as React from "react";
import { type FocusHistory, pushFocusHistory } from "../../../../engine/focus-history";
import {
  EMPTY_MULTI_SELECTION,
  liveMultiSelection,
  multiSelectionEntryOf,
  toggleMultiSelectionEntry,
} from "../../../../engine/multi-selection";
import type { TilingMultiSelectionEntry } from "../../../types";
import type { HeldAndMoving } from "../held/use-held-and-moving";

/** Sets the focused pane, the multi-selection and the maximized pane, and reports each. */
export interface FocusCommands {
  readonly setFocusedLeaf: (leafId: string) => void;
  readonly clearMultiSelection: () => void;
  readonly toggleMultiSelect: (leafId: string) => void;
  readonly setMaximizedLeaf: (nextLeafId: string | null) => void;
}

export function useFocusCommands(stage: HeldAndMoving): FocusCommands {
  const {
    props: { layout, onFocusedLeafChange, onMaximizedLeafChange },
    requests: { requested },
    switches: { isFocusSelectionEnabled, isMaximizeEnabled, isMultiSelectGroupingEnabled },
    machine: { controller },
    maximize: { activeFocusedLeafId },
  } = stage;
  const setFocusedLeaf = React.useCallback(
    (leafId: string): void => {
      if (!isFocusSelectionEnabled) {
        return;
      }
      // The focus this handler last asked for, else the committed one.
      const requestedFocus: string | null | undefined = requested.patch().focusedLeafId;
      const before: string | null = requestedFocus !== undefined ? requestedFocus : activeFocusedLeafId;
      requested.request({ focusedLeafId: leafId });
      controller.updateFocusHistory(
        (history: FocusHistory): FocusHistory =>
          pushFocusHistory(history, leafId),
      );
      controller.setFocus(leafId);
      // The pane already focused (DOM focus returning to it, a maximize moving
      // DOM focus there, a focus command moving DOM focus to the pane it just
      // reported) is no other pane: nothing to report.
      if (leafId !== before) {
        onFocusedLeafChange?.(leafId, "input");
      }
    },
    [activeFocusedLeafId, controller, isFocusSelectionEnabled, onFocusedLeafChange, requested],
  );

  // Empty the multi-selection. A no-op (same reference) when already empty so a
  // clear-on-every-interaction wiring never schedules a pointless re-render.
  const clearMultiSelection = React.useCallback((): void => {
    controller.setMultiSelect(
      (current: ReadonlyArray<TilingMultiSelectionEntry>): ReadonlyArray<TilingMultiSelectionEntry> =>
        current.length === 0 ? current : EMPTY_MULTI_SELECTION,
    );
  }, [controller]);

  // Toggle a pane's entry in/out of the multi-selection (Alt/Opt+click, a host
  // control): the pane when it is loose, its whole group when it is a member (a
  // member never enters the set). A no-op when the feature is disabled. Does
  // NOT touch focus — multi-selection and the single-focus pane are orthogonal.
  const toggleMultiSelect = React.useCallback(
    (leafId: string): void => {
      if (!isMultiSelectGroupingEnabled) {
        return;
      }
      const entry: TilingMultiSelectionEntry | null = multiSelectionEntryOf(layout, leafId);
      if (entry == null) {
        return;
      }
      controller.setMultiSelect(
        (current: ReadonlyArray<TilingMultiSelectionEntry>): ReadonlyArray<TilingMultiSelectionEntry> =>
          toggleMultiSelectionEntry(liveMultiSelection(current, layout, true), entry),
      );
    },
    [controller, isMultiSelectGroupingEnabled, layout],
  );

  const setMaximizedLeaf = React.useCallback(
    (nextLeafId: string | null): void => {
      if (!isMaximizeEnabled) {
        return;
      }
      // Compared with what this handler asked for only: the committed value
      // is not the one to compare (a lift reports its restore while the drawn
      // maximize is already none).
      const requestedMaximize: string | null | undefined = requested.patch().maximizedLeafId;
      if (requestedMaximize !== undefined && requestedMaximize === nextLeafId) {
        return;
      }
      requested.request({ maximizedLeafId: nextLeafId });
      controller.setMaximize(nextLeafId);
      onMaximizedLeafChange?.(nextLeafId, "input");
    },
    [controller, isMaximizeEnabled, onMaximizedLeafChange, requested],
  );
  return { setFocusedLeaf, clearMultiSelection, toggleMultiSelect, setMaximizedLeaf };
}
