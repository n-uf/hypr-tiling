import type { SplitFoldGeometry, SplitLayout } from "@n-uf/placement/tiling";
import { foldLayoutKeptSplitsOf, foldLayoutOf, foldLayoutSpinesOf, previewFoldLayoutFlip } from "../engine/fold-layout";
import type { TilingFold, TilingFoldPlan, TilingKeptSplit } from "../engine/fold-plan";
import type { TilingRect } from "../engine/leaf-geometry";

/**
 * What the renderer reads from a fold plan while it draws a subtree: the folds by split id, the folds each rail holds
 * (outermost first), each folded leaf's spine segment, the kept splits' sides, and, for the plan the tree is drawn
 * with, each sideways fold's preview (the plan once it has turned). The tree reads the plan it is drawn with; a fold's
 * folded side, and everything in it, reads that fold's preview, so the pane coming in is already laid out as it will be
 * open.
 */
export interface FoldLookup {
  readonly foldBySplitId: ReadonlyMap<string, TilingFold> | null;
  readonly railMembersBySplitId: ReadonlyMap<string, ReadonlyArray<TilingFold>> | null;
  /**
   * Each folded leaf's segment of its spine, by leaf id: the layout's own rect, a content position on its rail (from
   * the rail box's top or left, as if the rail were not scrolled).
   */
  readonly spineByLeafId: ReadonlyMap<string, TilingRect> | null;
  /**
   * Each rail's content length along its edge, by the split id heading it: its box's length, unless a segment floor
   * (`spineSegments: "scroll"`) made it longer, and then the rail scrolls.
   */
  readonly railContentBySplitId: ReadonlyMap<string, number> | null;
  /**
   * Each kept split's sides, by split id: the renderer and the divider decide the split with these, so it is drawn
   * as the plan counted it. `null` only where no plan applies (folding off, a maximized pane, no measured box); where
   * one applies, every split drawn with a divider has its entry.
   */
  readonly keptBySplitId: ReadonlyMap<string, TilingKeptSplit> | null;
  /** Each sideways fold's preview, by split id: only on the lookup of the plan the tree is drawn with. */
  readonly previews: ReadonlyMap<string, FoldPreview> | null;
}

/** A fold's preview: the lookup its folded side is drawn with, and the fold as it is once turned. */
export interface FoldPreview {
  readonly lookup: FoldLookup;
  readonly turned: TilingFold;
}

export const EMPTY_FOLD_LOOKUP: FoldLookup = {
  foldBySplitId: null,
  railMembersBySplitId: null,
  spineByLeafId: null,
  railContentBySplitId: null,
  keptBySplitId: null,
  previews: null,
};

/** Each rail's content length by the id of the split heading it (see {@link FoldLookup.railContentBySplitId}). */
function railContentOf(plan: TilingFoldPlan): ReadonlyMap<string, number> | null {
  const laid: SplitLayout<string> | null = foldLayoutOf(plan);
  if (laid == null) return null;
  const out: Map<string, number> = new Map<string, number>();
  laid.folds.forEach((fold: SplitFoldGeometry<string>, index: number): void => {
    if (fold.railOf === index && fold.id != null) out.set(fold.id, fold.railContentLength);
  });
  return out;
}

/** A plan's lookup, without previews. */
export function foldLookupOf(plan: TilingFoldPlan | null, previews: ReadonlyMap<string, FoldPreview> | null = null): FoldLookup {
  if (plan == null) return previews == null ? EMPTY_FOLD_LOOKUP : { ...EMPTY_FOLD_LOOKUP, previews };
  const folds: ReadonlyArray<TilingFold> = plan.folds;
  const members: Map<string, Array<TilingFold>> = new Map<string, Array<TilingFold>>();
  for (const fold of folds) {
    const rail: Array<TilingFold> | undefined = members.get(fold.railSplitId);
    if (rail == null) members.set(fold.railSplitId, [fold]);
    else rail.push(fold);
  }
  return {
    foldBySplitId: folds.length === 0 ? null : new Map(folds.map((fold: TilingFold): [string, TilingFold] => [fold.splitId, fold])),
    railMembersBySplitId: folds.length === 0 ? null : members,
    spineByLeafId: folds.length === 0 ? null : foldLayoutSpinesOf(plan),
    railContentBySplitId: folds.length === 0 ? null : railContentOf(plan),
    keptBySplitId: foldLayoutKeptSplitsOf(plan),
    previews,
  };
}

/**
 * The previews of a plan's sideways folds (the ones a swipe turns): for each, the plan once it has turned
 * ({@link previewFoldLayoutFlip}: the same layout with the fold's target first, which changes only the split it
 * turns). Nothing where nothing folds.
 */
export function foldPreviewsOf(plan: TilingFoldPlan | null): ReadonlyMap<string, FoldPreview> | null {
  if (plan == null) return null;
  const previews: Map<string, FoldPreview> = new Map<string, FoldPreview>();
  for (const fold of plan.folds) {
    if (fold.axis !== "horizontal") continue;
    const next: TilingFoldPlan | null = previewFoldLayoutFlip(plan, fold);
    const turned: TilingFold | undefined = next?.folds.find((candidate: TilingFold): boolean => candidate.splitId === fold.splitId);
    if (next == null || turned == null || turned.openSide === fold.openSide) continue;
    previews.set(fold.splitId, { lookup: foldLookupOf(next), turned });
  }
  return previews.size === 0 ? null : previews;
}

/**
 * The attribute on a sideways fold's folded side giving where it stands once open, relative to its section:
 * `left top width height` in px (the open side fills its box, as the fold plan lays it out). The swipe reads it to draw
 * the pane coming in at its resting place. A `height` of `auto` is still read, as an earlier version wrote it.
 */
export const FOLD_INCOMING_ATTRIBUTE: string = "data-hpt-fold-incoming";

export function foldIncomingValue(fold: TilingFold, turned: TilingFold): string {
  const r: TilingRect = turned.openRect;
  return `${r.x - fold.rect.x} ${r.y - fold.rect.y} ${r.width} ${r.height}`;
}

/** Where the pane coming in stands once open, read back from {@link FOLD_INCOMING_ATTRIBUTE}; null when unmarked. */
export interface FoldIncomingBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number | null;
}

export function readFoldIncoming(value: string | null): FoldIncomingBox | null {
  if (value == null) return null;
  const [left, top, width, height] = value.split(" ");
  const numbers: number[] = [left, top, width].map(Number);
  if (numbers.some((n: number): boolean => !Number.isFinite(n)) || !(numbers[2] > 0)) return null;
  const h: number | null = height === "auto" ? null : Number(height);
  if (h != null && !Number.isFinite(h)) return null;
  return { left: numbers[0], top: numbers[1], width: numbers[2], height: h };
}
