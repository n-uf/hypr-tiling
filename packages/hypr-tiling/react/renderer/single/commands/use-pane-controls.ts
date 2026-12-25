import * as React from "react";
import { liveMultiSelection, multiSelectionAction, multiSelectionKeyOf } from "../../../../engine/multi-selection";
import { paneControlsAvailability, type TilingPaneControlsAvailability } from "../../../../engine/pane-controls";
import type {
  MultiSelectionAction,
  TilingLayoutConfig,
  TilingMultiSelection,
  TilingMultiSelectionEntry,
} from "../../../types";
import { type LatestRef, useLatestRef } from "../../../use-latest-ref";
import type { HeldAndMoving } from "../held/use-held-and-moving";
import type { CommandDispatch } from "./use-command-dispatch";
import type { CommandState } from "./use-command-state";

/** The title bars' control verdicts and the multi-selection's action. */
export interface PaneControls {
  readonly multiSelectionActionNow: MultiSelectionAction | null;
  readonly multiSelectionRead: TilingMultiSelection;
  readonly multiSelectionReadRef: LatestRef<TilingMultiSelection>;
  readonly paneControlsByLeafId: ReadonlyMap<string, TilingPaneControlsAvailability>;
  readonly groupMultiSelection: (clickedLeafId: string) => void;
  readonly dispatchClearMultiSelection: () => void;
}

export function usePaneControls(stage: HeldAndMoving & {
  readonly state: CommandState;
  readonly dispatch: CommandDispatch;
}): PaneControls {
  const {
    props: { layout, config },
    gates: { commandGates },
    size: { viewportSize, isViewportMeasured, activeTileSizing },
    switches: { isMultiSelectGroupingEnabled },
    machine: { controller },
    slices: { multiSelection },
    state: { resolvedCollapsedExtentPx },
    dispatch: { dispatchCommand, dispatchCommandRef },
  } = stage;
  // What `group-multi-selection` would do with this render's multi-selection
  // (`multiSelectionAction` on every pane and the handle's read): the same
  // reading of the set the router plans with, so "group" and "add-to-group" are
  // exactly the values for which the command changes the layout. `null` while
  // the feature is off (the set is then empty).
  const multiSelectionActionNow: MultiSelectionAction | null = React.useMemo(
    (): MultiSelectionAction | null => multiSelectionAction(layout, multiSelection),
    [layout, multiSelection],
  );
  // The handle's read (`multiSelection()`): the set and its action in one
  // object, the same object until either changes. Keyed on their values: a
  // store array pruned to the same entries is no change.
  const multiSelectionKey: string = multiSelectionKeyOf(multiSelection, multiSelectionActionNow);
  const multiSelectionRead: TilingMultiSelection = React.useMemo(
    (): TilingMultiSelection => ({ entries: multiSelection, action: multiSelectionActionNow }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the values, so an equal set keeps its object
    [multiSelectionKey],
  );
  const multiSelectionReadRef = useLatestRef(multiSelectionRead);

  // How the default tile draws the controls that follow the router's verdict (the acquire-space arrows, collapse),
  // and the answers every pane's render args carry (`canToggleCollapse`, `canAcquireSpace`): one computation, the
  // verdict of each pane's command asked in render with the state `canRun` asks for this commit (the layout, the
  // gates, the config, the collapsed extent, the viewport in whole pixels). Both commands name their pane, and neither
  // reads focus, the maximize or the fold (the fold refuses only move commands), so those are not inputs: a focus move
  // or a maximize asks nothing (C1 compares every answer with `canRun` under both). The config is keyed by its values
  // (a host often passes a new literal on every render), so a host re-render with an equal config asks nothing. A pane
  // drag's frames change none of these inputs (the drag frame's tree is not one, this is the committed layout), so a
  // drag asks nothing until its drop commits.
  const paneControlsConfigKey: string = JSON.stringify(config);
  const paneControlsConfig: TilingLayoutConfig = React.useMemo(
    (): TilingLayoutConfig => config,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the values, so an equal config keeps its object
    [paneControlsConfigKey],
  );
  const paneControlsByLeafId: ReadonlyMap<string, TilingPaneControlsAvailability> = React.useMemo(
    (): ReadonlyMap<string, TilingPaneControlsAvailability> =>
      paneControlsAvailability({
        layout,
        gates: commandGates,
        gapPx: paneControlsConfig.gapPx,
        minPaneSizePx: paneControlsConfig.minPaneSizePx,
        collapsedExtentPx: resolvedCollapsedExtentPx,
        viewport: isViewportMeasured ? { width: viewportSize.width, height: viewportSize.height } : null,
        config: paneControlsConfig,
        tiles: activeTileSizing,
      }),
    [
      activeTileSizing,
      commandGates,
      paneControlsConfig,
      isViewportMeasured,
      layout,
      resolvedCollapsedExtentPx,
      viewportSize.height,
      viewportSize.width,
    ],
  );

  // The pane Group control: `group-multi-selection` with the clicked pane as
  // the host, through the one command path (the router empties the set only
  // when the layout changed).
  const groupMultiSelection = React.useCallback(
    (clickedLeafId: string): void => {
      dispatchCommand({ kind: "group-multi-selection", host: clickedLeafId });
    },
    [dispatchCommand],
  );
  // The pane Cancel control (`onClearMultiSelection`): the `clear-multi-selection`
  // command, the one path Escape takes too. Stable: a tile may hold it.
  const dispatchClearMultiSelection = React.useCallback((): void => {
    dispatchCommandRef.current({ kind: "clear-multi-selection" });
  }, [dispatchCommandRef]);

  // The set's invariant: after any change to the layout, an entry that is no
  // longer a loose pane or a whole group (a pane that joined a group, a group
  // that dissolved, anything removed) leaves the set, in order; with the
  // feature off the set is empty. A layout effect, so a listener told of this
  // commit reads the pruned set.
  React.useLayoutEffect((): void => {
    controller.setMultiSelect(
      (current: ReadonlyArray<TilingMultiSelectionEntry>): ReadonlyArray<TilingMultiSelectionEntry> =>
        liveMultiSelection(current, layout, isMultiSelectGroupingEnabled),
    );
  }, [controller, isMultiSelectGroupingEnabled, layout]);
  return {
    multiSelectionActionNow, multiSelectionRead, multiSelectionReadRef, paneControlsByLeafId,
    groupMultiSelection, dispatchClearMultiSelection,
  };
}
