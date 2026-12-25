import type { InteractionState } from "../interaction/use-interaction-state";
import { type DisplayFolds, useDisplayFolds } from "./use-display-folds";
import { type DragHit, useDragHit } from "./use-drag-hit";
import { type DrawnMaximize, useDrawnMaximize } from "./use-drawn-maximize";
import { type FoldFocus, useFoldFocus } from "./use-fold-focus";
import { type LiftGeometry, useLiftGeometry } from "./use-lift-geometry";
import { type LiveDragDisplay, useLiveDragDisplay } from "./use-live-drag-display";
import { type PaneTabs, usePaneTabs } from "./use-pane-tabs";

/** What the frame draws: the maximize, the folds, the tabs, the drag's hit and the layout with the drag in it. */
export interface DrawnLayout extends InteractionState {
  readonly maximize: DrawnMaximize;
  readonly folds: FoldFocus;
  readonly tabs: PaneTabs;
  readonly hit: DragHit;
  readonly live: LiveDragDisplay;
  readonly display: DisplayFolds;
  readonly lift: LiftGeometry;
}

export function useDrawnLayout(stage: InteractionState): DrawnLayout {
  const maximize: DrawnMaximize = useDrawnMaximize(stage);
  const folds: FoldFocus = useFoldFocus({ ...stage, maximize });
  const tabs: PaneTabs = usePaneTabs({ ...stage, maximize, folds });
  const hit: DragHit = useDragHit({ ...stage, folds, tabs });
  const live: LiveDragDisplay = useLiveDragDisplay({ ...stage, folds, hit });
  const display: DisplayFolds = useDisplayFolds({ ...stage, maximize, folds, hit, live });
  const lift: LiftGeometry = useLiftGeometry({ ...stage, hit, live });
  return { ...stage, maximize, folds, tabs, hit, live, display, lift };
}
