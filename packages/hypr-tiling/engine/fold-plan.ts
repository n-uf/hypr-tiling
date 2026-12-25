import { resolveFoldLayout } from "./fold-layout";
import type { TilingFold, TilingFoldEdge, TilingFoldPlan, TilingFoldSide, TilingKeptSplit } from "./fold-types";
import { pushFocusHistory, type FocusHistory } from "./focus-history";
import type { TilingRect } from "./leaf-geometry";
import type { TilingFocusDirection, TilingLayoutConfig, TilingLayoutNode, TilingTileSizingSource } from "./types";

/**
 * The fold plan: the layout keeps open the most panes it can guarantee, whichever pane is focused.
 *
 * Laid out by placement's `layoutSplitTree` with its fold (`./fold-layout` maps the layout and the config onto it): at
 * each split, top-down, the layout weighs the ways to draw it, kept or folded, and takes the one that keeps the most
 * panes open on their fold floors whichever side of every fold is shown; on a tie it stays open. A kept split is drawn
 * from its stored ratio on the needs of the forms its sides chose, so the boundary stays where the user set it and
 * moves only as far as a side's need asks. Folded, the side holding focus stays open in the split's box less a spine
 * and a gap, and the other side becomes a spine on the edge where it sits (left or right of a side-by-side split, top
 * or bottom of a stacked one).
 *
 * What folds depends on the layout, the container and the config only; focus chooses which side of a fold shows, and
 * no stored ratio decides anything. So a flip (a tap on a spine, a swipe) changes the plan only inside the split it
 * turns, and a divider never folds or unfolds anything. Pure and derived: the plan never changes the layout, and a
 * stored layout is the same on every screen. The container must be sized by the host, not by the layout's content.
 */

export type { TilingFold, TilingFoldEdge, TilingFoldPlan, TilingFoldSide, TilingKeptSplit };

/**
 * Where every pane of `layout` sits in `container` once the splits have folded that keep more panes open folded (see
 * {@link TilingFold}): pure, derived only, never written into the layout.
 *
 * - With `config.fold` off (undefined or `false`), `leaves` and `splits` are exactly
 *   `resolveLayoutGeometry(layout, container, config)`'s. With it on, so are they wherever every pane already gets
 *   its fold floor where it is drawn: a desktop layout whose panes are all above the floor is unchanged.
 * - The layout keeps open the most panes it can keep on their fold floors whichever pane is focused. A split folds
 *   only when that keeps more panes open than keeping it, counting what the splits inside it can fold; on a tie it
 *   stays open. So a layout whose panes can all be given their floors folds nothing.
 * - A kept split is drawn from its stored ratio, as placement decides a split, on the needs counted for its sides:
 *   where the stored ratio leaves a side short, its boundary moves just far enough (`splits` holds the ratio drawn).
 *   What folds never depends on a stored ratio: each split is judged at the length its parent counted for it.
 * - The open side is the one holding `focusedLeafId`, else the one holding the first of `recentLeafIds` it holds,
 *   else the first. It is laid out afresh in the split's box less the spine (`spineSizePx`) and the split's gap. This is
 *   the only thing focus decides.
 * - Nested folds on one edge share one rail: a fold whose box sits right against an enclosing fold's open side on
 *   that edge, along its whole length, adds a segment to that rail (see {@link TilingFold.railSplitId}) and its open
 *   side keeps the split's whole box.
 * - A `layoutMode: "master"` split never folds.
 * - Split ids must be unique, as the layout requires; a tree that repeats one, or repeats a tile key, is laid out unfolded.
 */
export function resolveFoldPlan(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  focusedLeafId: string | null,
  recentLeafIds: ReadonlyArray<string> = [],
  tiles?: TilingTileSizingSource,
): TilingFoldPlan {
  return resolveFoldLayout(layout, container, config, focusedLeafId, recentLeafIds, tiles);
}

/**
 * The plan once `fold` has turned: the plan focusing `fold.targetLeafId` (what a tap on its spine or a swipe does),
 * with the focus history the way that focus leaves it (`pushFocusHistory`). `null` when the fold has no pane to open.
 */
export function previewFoldFlip(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  fold: TilingFold,
  history: FocusHistory,
  tiles?: TilingTileSizingSource,
): TilingFoldPlan | null {
  const target: string | null = fold.targetLeafId;
  if (target == null) return null;
  const recent: ReadonlyArray<string> = [...pushFocusHistory(history, target).entries].reverse();
  return resolveFoldPlan(layout, container, config, target, recent, tiles);
}

/**
 * The fold to turn to reach what lies `direction` of `leafId` (an open leaf of `plan`): the nearest enclosing fold
 * on that axis whose spine is on that side (`"right"` → a side-by-side fold with its spine on the right). `null` when
 * there is none: past the last fold that way (where a swipe carries on into the next workspace), or `leafId` is not
 * open.
 */
export function findFoldToward(plan: TilingFoldPlan, leafId: string, direction: TilingFocusDirection): TilingFold | null {
  const enclosing: ReadonlyArray<string> | undefined = plan.leafFolds.get(leafId);
  if (enclosing == null) return null;
  const edge: TilingFoldEdge = direction === "up" ? "top" : direction === "down" ? "bottom" : direction;
  for (let index = enclosing.length - 1; index >= 0; index -= 1) {
    const fold: TilingFold | undefined = plan.folds.find((candidate: TilingFold): boolean => candidate.splitId === enclosing[index]);
    if (fold != null && fold.spineEdge === edge) return fold;
  }
  return null;
}
