import { decideSplit, type SplitDecision } from "@n-uf/placement/tiling";
import { splitGutterPx } from "../fold-layout";
import {
  layoutDecisions,
  layoutSplitDecisions,
  storedRatio,
  type TilingRect,
  type TilingSplitDecisionInputs,
} from "../leaf-geometry";
import { tileMinOnlyForLayout } from "../least-size";
import type {
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingTileSizingSource,
} from "../types";
import type { NormalizeLayoutOptions } from "./types";

/**
 * The ratio the repair keeps on a binary split whose ratio does not decide it at this size: the ratio the layout
 * reads ({@link storedRatio}), so the split comes back where it was once its ratio decides again. Only a ratio
 * that is not a number at all becomes 0.5, the ratio placement lays it out at.
 */
function keptRatio(value: unknown): number {
  const ratio: number = storedRatio(value);
  return Number.isNaN(ratio) ? 0.5 : ratio;
}

/**
 * Unit-interval clamp for a master split's stored ratio, as placement's master clamp reads it: anything that is not a
 * finite number is 0.5.
 */
function clampStoredRatio(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.5;
  }
  return Math.min(Math.max(value, 0), 1);
}

/** The number of split levels of `node`: 0 for a pane, else 1 and the deeper of its two sides. @internal */
export function splitDepth(node: TilingLayoutNode): number {
  return node.kind === "split" ? 1 + Math.max(splitDepth(node.first), splitDepth(node.second)) : 0;
}

/**
 * The repair's ratios at a size, from placement's layout of the settled tree ({@link layoutDecisions}). The repair is
 * hypr-tiling's own: it stores the ratio in effect where a ratio decides. Exactly, per split:
 * - where a ratio decides it (the ratio step, or a squeeze with a divider) it stores the ratio in effect of the
 *   **stored** ratio in the box the repaired tree draws that split in (placement's `decideSplit` on the box and the
 *   sides the layout read), so a repaired tree is drawn at its stored ratios (P4);
 * - any other split (a fixed or kept length decides it, or it has no room) keeps its stored ratio to the bit (in the
 *   unit interval), so a pin that gives way and comes back finds its neighbour's ratio as the user left it.
 * A master split keeps its ratio in the unit interval. Nothing else changes: the same reference where no ratio does.
 *
 * Every pass starts from the stored ratios, never from what the last pass wrote, so the repair does not ratchet: a
 * ratio is never the effect of an effect. A split's box depends only on the splits above it, so the pass that has the
 * ratios above right gets it right: the passes needed are at most the tree's depth (`splitDepth`), the bound.
 * @internal
 */
export function repairRatios(
  node: TilingLayoutNode,
  widthPx: number,
  heightPx: number,
  config: TilingLayoutConfig,
  bound: number = splitDepth(node),
  tiles?: TilingTileSizingSource,
): { readonly tree: TilingLayoutNode; readonly passes: number } {
  const container: TilingRect = { x: 0, y: 0, width: widthPx, height: heightPx };
  // Anti-ratcheting rule: strip `maxBBoxPx` so ratio repair runs with `need` and `net` only (no `max`),
  // preventing wide -> normalize -> narrow cycles from baking cap-clamped ratios into stored splits.
  const capFreeTiles: TilingTileSizingSource | undefined = tileMinOnlyForLayout(node, tiles);
  /**
   * `current` (the tree with some ratios written, the same shape as `original`) with each split's ratio set from its
   * own layout: the ratio in effect of the stored ratio of `original` in its box where a ratio decides it, else that
   * stored ratio.
   */
  const write = (original: TilingLayoutNode, current: TilingLayoutNode, decisions: ReadonlyMap<string, TilingSplitDecisionInputs>): TilingLayoutNode => {
    if (current.kind !== "split" || original.kind !== "split") {
      return current;
    }
    if (current.layoutMode === "master") {
      const ratio: number = clampStoredRatio(current.ratio);
      return ratio === current.ratio ? current : { ...current, ratio };
    }
    const decided: TilingSplitDecisionInputs | undefined = decisions.get(current.id);
    // A repeated split id keeps the one laid out last: only the node the decision was made for reads it.
    const byRatio: boolean =
      decided != null &&
      decided.split === current &&
      (decided.geometry.step === "ratio" || (decided.geometry.step === "squeezed" && decided.geometry.divider != null));
    const stored: number = keptRatio(original.ratio);
    let ratio: number = stored;
    if (byRatio) {
      const { geometry, a, b } = decided as TilingSplitDecisionInputs;
      const extentPx: number = current.axis === "horizontal" ? geometry.rect.width : geometry.rect.height;
      ratio = decideSplit(extentPx, splitGutterPx(current, config), stored, a, b).ratio;
    }
    const first: TilingLayoutNode = write(original.first, current.first, decisions);
    const second: TilingLayoutNode = write(original.second, current.second, decisions);
    return ratio === current.ratio && first === current.first && second === current.second
      ? current
      : { ...current, ratio, first, second };
  };
  // A ratio is written only where the returned tree's own layout reads it. The ratios written from one layout move
  // the boxes of the splits below, so a split that read its ratio there may have no room (or a pin deciding it) in
  // the returned tree: its ratio goes back to the stored one, which nothing reads. The tree is laid out again until
  // no ratio moves, at most `bound` times: the splits at level k are right after pass k.
  let current: TilingLayoutNode = node;
  let passes: number = 0;
  while (passes < bound) {
    const next: TilingLayoutNode = write(node, current, layoutDecisions(current, container, config, capFreeTiles));
    passes += 1;
    if (next === current) {
      break;
    }
    current = next;
  }
  return { tree: current, passes };
}

/**
 * Largest absolute fill slack across the tree: per binary split, as placement decides it in its box
 * (`decideSplit` with the sides of one placement layout, {@link layoutDecisions}), `|first + second + gutter − box|`
 * along the split. Placement fills every box its gutter fits, so the slack is above 0 only in a box narrower than
 * its gutter (both sides 0, the gutter not drawn whole). Two kept lengths (two collapsed panes) leave the room
 * between them empty on purpose: that split isn't measured. A master split's slots are laid out flat and aren't
 * measured either. Values `>= {@link LAYOUT_FILL_SLACK_TOLERANCE_PX}` count as fill slack.
 */
export function measureLayoutFillSlackPx(
  node: TilingLayoutNode,
  options: NormalizeLayoutOptions,
): number {
  const widthPx: number = Math.max(0, options.containerWidthPx);
  const heightPx: number = Math.max(0, options.containerHeightPx);
  if (widthPx <= 1 || heightPx <= 1) {
    return 0;
  }
  let maxSlackPx: number = 0;
  const box: TilingRect = { x: 0, y: 0, width: widthPx, height: heightPx };
  const laid: ReadonlyMap<string, SplitDecision> = layoutSplitDecisions(node, box, options.config, options.tiles);
  for (const { split, geometry, a, b } of layoutDecisions(node, box, options.config, options.tiles).values()) {
    if (a.fixed?.keep === true && b.fixed?.keep === true) {
      continue;
    }
    const decided: SplitDecision | undefined = laid.get(split.id);
    if (decided == null) continue;
    const extentPx: number = split.axis === "horizontal" ? geometry.rect.width : geometry.rect.height;
    const gutterPx: number = splitGutterPx(split, options.config);
    maxSlackPx = Math.max(maxSlackPx, Math.abs(decided.a + decided.b + gutterPx - extentPx));
  }
  return maxSlackPx;
}
