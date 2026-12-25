/**
 * Where everything on the stage sits: the panes and spines from the fold plan, and each divider with what decides its
 * split, so a drag of it stops where the layout would stop it. Pure, from the renderer's own geometry.
 */
import { decideSplit, type SplitGeometry, type SplitSide } from "@n-uf/placement/tiling";
import type { TilingFoldPlan } from "../fold-types";
import {
  foldLayoutKeptSplitsOf,
  foldLayoutOf,
  foldLayoutSpinesOf,
  resolveFoldLayoutInOrder,
} from "../fold-layout";
import { layoutDecisions, storedRatio, type TilingRect } from "../leaf-geometry";
import { expectedTileIdsFromHostTiles, layoutCoversExpectedTiles, normalizeLayout } from "../layout-normalize";
import { splitBoundaryGutterPx } from "../pane-sizing";
import { collectSplitNodes, isStructurallyValidLayout } from "../state";
import type { TilingLayoutConfig, TilingLayoutNode, TilingSplitNode, TilingTileSizingSource } from "../types";
import type { TilingControllerInputs, TilingSpine, TilingViewSize } from "./types";

type StageTiles = TilingControllerInputs["tiles"];

/** A divider and what decides its split. */
export interface StageDivider {
  readonly split: TilingSplitNode;
  readonly rect: TilingRect;
  /** The split's length along its axis, and the gutter's. */
  readonly extentPx: number;
  readonly gutterPx: number;
  readonly ratio: number;
  readonly a: SplitSide;
  readonly b: SplitSide;
}

/** The stage laid out at one size. */
export interface Stage {
  readonly plan: TilingFoldPlan;
  readonly dividers: ReadonlyMap<string, StageDivider>;
  /** Folded leaves' spine segments; `tileId` is filled in by the snapshot. */
  readonly spines: ReadonlyArray<Omit<TilingSpine, "tileId">>;
}

/** `config` as the headless controller draws it: a rail never scrolls, so every segment is where the layout has it. */
export function stageConfigOf(config: TilingLayoutConfig): TilingLayoutConfig {
  if (!config.fold || config.fold.spineSegments !== "scroll") return config;
  // Left out, the segments share the rail.
  const { spineSegments: _scroll, ...fold } = config.fold;
  return { ...config, fold };
}

/** Lay `layout` out at `size`, keeping the panes of `foldOrder` (tile ids) open first where it folds. */
export function layOutStage(
  layout: TilingLayoutNode,
  size: TilingViewSize,
  config: TilingLayoutConfig,
  foldOrder: ReadonlyArray<string>,
  tiles: TilingTileSizingSource,
): Stage {
  const area: TilingRect = { x: 0, y: 0, width: size.width, height: size.height };
  const plan: TilingFoldPlan = resolveFoldLayoutInOrder(layout, area, config, foldOrder, tiles);
  const dividers: Map<string, StageDivider> = new Map<string, StageDivider>();
  const add = (split: TilingSplitNode, geometry: SplitGeometry, a: SplitSide, b: SplitSide): void => {
    if (geometry.divider == null) return;
    dividers.set(split.id, {
      split,
      rect: { ...geometry.divider },
      extentPx: split.axis === "horizontal" ? geometry.rect.width : geometry.rect.height,
      gutterPx: splitBoundaryGutterPx(split.gapPx ?? config.gapPx, config.handleSizePx),
      ratio: geometry.ratio,
      a,
      b,
    });
  };
  const kept = foldLayoutKeptSplitsOf(plan);
  const drawn = foldLayoutOf(plan);
  if (kept == null || drawn == null) {
    for (const { split, geometry, a, b } of layoutDecisions(layout, area, config, tiles).values()) add(split, geometry, a, b);
  } else {
    // Folded: the sides carry the needs the fold counted, so a divider stops at the plan's floors.
    for (const split of collectSplitNodes(layout)) {
      const geometry: SplitGeometry | undefined = drawn.splits.get(split.id);
      const sides = kept.get(split.id);
      if (geometry != null && sides != null) add(split, geometry, sides.a, sides.b);
    }
  }
  const segments: ReadonlyMap<string, TilingRect> | null = foldLayoutSpinesOf(plan);
  const spines = plan.folds.flatMap((fold) =>
    fold.leafIds.flatMap((leafId: string) => {
      const rect: TilingRect | undefined = segments?.get(leafId);
      return rect == null ? [] : [{ leafId, edge: fold.spineEdge, rect: { ...rect } }];
    }),
  );
  return { plan, dividers, spines };
}

/** What a side lets a divider do: its need, its net and its cap. A fixed length would answer for any ratio. */
const boundsOf = (side: SplitSide): SplitSide =>
  side.max == null ? { need: side.need, net: side.net } : { need: side.need, net: side.net, max: side.max };

/** The ratio `divider`'s split takes when asked for `wanted`: each side stops at its own bounds. */
export function boundedRatio(divider: StageDivider, wanted: number): number {
  const [a, b] = [boundsOf(divider.a), boundsOf(divider.b)];
  return decideSplit(divider.extentPx, divider.gutterPx, storedRatio(wanted), a, b).ratio;
}

/** Whether `tree` is sound and seats every tile there is exactly once (with no tiles given, any sound tree does). */
export function seatsEveryTile(tree: TilingLayoutNode, tiles: StageTiles): boolean {
  const expected: ReadonlyArray<string> = expectedTileIdsFromHostTiles(tiles);
  return isStructurallyValidLayout(tree) && (expected.length === 0 || layoutCoversExpectedTiles(tree, expected));
}

/** `tree` as a gesture's end stores it: its tiles mended, and each ratio the one it is laid out at in `size`. */
export function reconcileTree(tree: TilingLayoutNode, size: TilingViewSize, config: TilingLayoutConfig, tiles: StageTiles): TilingLayoutNode {
  const expected: ReadonlyArray<string> = expectedTileIdsFromHostTiles(tiles);
  const known = expected.length > 0 ? { expectedTileIds: expected } : {};
  return normalizeLayout(tree, { ...known, containerWidthPx: size.width, containerHeightPx: size.height, config, tiles });
}
