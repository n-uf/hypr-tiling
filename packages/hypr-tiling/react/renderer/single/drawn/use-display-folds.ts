import * as React from "react";
import type { TilingRect } from "../../../../engine/leaf-geometry";
import type { TilingFold, TilingFoldPlan } from "../../../../engine/fold-plan";
import { resolveFoldLayoutInOrder } from "../../../../engine/fold-layout";
import { type FoldLookup, foldLookupOf, foldPreviewsOf } from "../../../fold-lookup";
import { keptOrderPlacesOf, maximizePathOf } from "../../layout-places";
import { EMPTY_IDS } from "../../pane-visibility";
import type { InteractionState } from "../interaction/use-interaction-state";
import type { DragHit } from "./use-drag-hit";
import type { DrawnMaximize } from "./use-drawn-maximize";
import type { FoldFocus } from "./use-fold-focus";
import type { LiveDragDisplay } from "./use-live-drag-display";

/** The path to the maximized pane and the folds of the layout as drawn. */
export interface DisplayFolds {
  readonly maximizePathIds: ReadonlySet<string>;
  readonly keptOrderPlaces: ReadonlyMap<string, string>;
  readonly displayFoldPlan: TilingFoldPlan | null;
  readonly displayFoldLookup: FoldLookup;
  readonly maximizeRestFoldLookup: FoldLookup | null;
  readonly foldBySplitId: ReadonlyMap<string, TilingFold> | null;
}

export function useDisplayFolds(stage: InteractionState & {
  readonly maximize: DrawnMaximize;
  readonly folds: FoldFocus;
  readonly hit: DragHit;
  readonly live: LiveDragDisplay;
}): DisplayFolds {
  const {
    props: { layout, config },
    size: { viewportSize, activeTileSizing },
    maximize: { activeMaximizedLeafId },
    folds: { drawnFoldOrder, resolveFoldPlanFor, layoutFoldPlan },
    hit: { drawnTileSizing },
    live: { displayLayout, displayFoldOrder },
  } = stage;
  // The splits, master-stacks and group on the way to the maximized pane in
  // the tree as drawn: each draws it over its whole box, in place.
  const maximizePathIds: ReadonlySet<string> = React.useMemo(
    (): ReadonlySet<string> =>
      activeMaximizedLeafId == null ? EMPTY_IDS : maximizePathOf(displayLayout, activeMaximizedLeafId),
    [activeMaximizedLeafId, displayLayout],
  );
  // Each kept-order list's place in the tree as drawn (the record's places).
  const keptOrderPlaces: ReadonlyMap<string, string> = React.useMemo(
    (): ReadonlyMap<string, string> => keptOrderPlacesOf(displayLayout),
    [displayLayout],
  );
  // The folds of the tree as drawn (the live drag's reflowed tree while one
  // runs), by split id.
  const displayFoldPlan: TilingFoldPlan | null = React.useMemo(
    (): TilingFoldPlan | null =>
      displayLayout === layout && displayFoldOrder == null && drawnTileSizing === activeTileSizing
        ? layoutFoldPlan
        : resolveFoldPlanFor(displayLayout, displayFoldOrder ?? undefined, drawnTileSizing),
    [activeTileSizing, displayFoldOrder, displayLayout, drawnTileSizing, layout, layoutFoldPlan, resolveFoldPlanFor],
  );
  // What the tree reads from the plan as it draws (folds, rails, fitted
  // ratios), and each sideways fold's preview: its folded side is drawn from
  // the plan once it has turned, so the pane a swipe pulls in is already laid
  // out as it will be open. One plan per sideways fold, none where nothing
  // folds; each is the drawn plan's layout with the fold's target first.
  const displayFoldLookup: FoldLookup = React.useMemo(
    (): FoldLookup => foldLookupOf(displayFoldPlan, foldPreviewsOf(displayFoldPlan)),
    [displayFoldPlan],
  );
  // While a pane is maximized nothing folds (the plan is off), yet what it
  // covers keeps its box at rest: the tree is drawn from the plan it has at
  // rest. The splits on the way draw the maximized pane over their box and
  // read only their decision at rest from it.
  const maximizeRestFoldLookup: FoldLookup | null = React.useMemo(
    (): FoldLookup | null => {
      if (
        activeMaximizedLeafId == null ||
        !config.fold ||
        viewportSize.width <= 1 ||
        viewportSize.height <= 1
      ) {
        return null;
      }
      const viewport: TilingRect = { x: 0, y: 0, width: viewportSize.width, height: viewportSize.height };
      const plan: TilingFoldPlan = resolveFoldLayoutInOrder(displayLayout, viewport, config, drawnFoldOrder, drawnTileSizing);
      return foldLookupOf(plan, foldPreviewsOf(plan));
    },
    [activeMaximizedLeafId, config, displayLayout, drawnFoldOrder, drawnTileSizing, viewportSize.height, viewportSize.width],
  );
  const foldBySplitId: ReadonlyMap<string, TilingFold> | null = displayFoldLookup.foldBySplitId;
  return {
    maximizePathIds, keptOrderPlaces, displayFoldPlan, displayFoldLookup, maximizeRestFoldLookup, foldBySplitId,
  };
}
