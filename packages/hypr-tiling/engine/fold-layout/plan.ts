import {
  layoutSplitTree,
  panesOf,
  type LeastSize,
  type SplitFold,
  type SplitFoldGeometry,
  type SplitLayout,
  type SplitOptions,
} from "@n-uf/placement/tiling";
import type { TilingFold, TilingFoldEdge, TilingFoldPlan, TilingKeptSplit } from "../fold-types";
import {
  resolveLayoutGeometry,
  splitSidesOf,
  type TilingLayoutGeometry,
  type TilingRect,
  type TilingSplitGeometry,
} from "../leaf-geometry";
import { tileSizingEntryForLayout } from "../least-size";
import type {
  TilingFoldConfig,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitNode,
  TilingTileSizingSource,
} from "../types";
import {
  cacheSlotOf,
  factsOf,
  hostOfSlot,
  minOfSlot,
  optionsOfSlot,
  shownLeafOf,
  shownTileOf,
  type FoldHost,
  type TileSizingCacheSlot,
  type TreeFacts,
} from "./cache";
import { foldSplitOf } from "./mapping";

/** What a plan was laid out from: a flip preview lays the same tree out again with another order. */
interface PlanInputs {
  readonly layout: TilingLayoutNode;
  readonly container: TilingRect;
  readonly config: TilingLayoutConfig;
  readonly slot: TileSizingCacheSlot;
  readonly laid: SplitLayout<string>;
  readonly order: ReadonlyArray<string>;
  readonly targetOrder: ReadonlyArray<string>;
}

const INPUTS: WeakMap<TilingFoldPlan, PlanInputs> = new WeakMap<TilingFoldPlan, PlanInputs>();
const KEPT: WeakMap<TilingFoldPlan, ReadonlyMap<string, TilingKeptSplit>> = new WeakMap<TilingFoldPlan, ReadonlyMap<string, TilingKeptSplit>>();
const SPINES: WeakMap<TilingFoldPlan, ReadonlyMap<string, TilingRect>> = new WeakMap<TilingFoldPlan, ReadonlyMap<string, TilingRect>>();

const NO_FOLDS: ReadonlyArray<string> = [];

const copy = (r: TilingRect): TilingRect => ({ x: r.x, y: r.y, width: r.width, height: r.height });

/** The layout unfolded: the geometry's, with no fold and no side tables (folding off, or a tree it can't key). */
function unfolded(base: TilingLayoutGeometry): TilingFoldPlan {
  const leafFolds: Map<string, ReadonlyArray<string>> = new Map<string, ReadonlyArray<string>>();
  for (const leafId of base.leaves.keys()) leafFolds.set(leafId, NO_FOLDS);
  return { leaves: base.leaves, splits: base.splits, folds: [], leafFolds, foldedLeafIds: new Set<string>() };
}

/** Every leaf under `node`, group members included, in reading order. */
function allLeafIds(node: TilingLayoutNode, out: Array<string> = []): Array<string> {
  if (node.kind === "leaf") out.push(node.id);
  else if (node.kind === "group") for (const member of node.members) out.push(member.id);
  else {
    allLeafIds(node.first, out);
    allLeafIds(node.second, out);
  }
  return out;
}

/** The slots of a master split, flat, in reading order. */
function masterSlots(node: TilingLayoutNode, out: Array<TilingLeafNode | TilingGroupNode> = []): Array<TilingLeafNode | TilingGroupNode> {
  if (node.kind === "split") {
    masterSlots(node.first, out);
    masterSlots(node.second, out);
  } else out.push(node);
  return out;
}

const toEdge = (side: SplitFoldGeometry<string>["edge"]): TilingFoldEdge => side;

/** Placement's fold for a tree under `fold`: the host's floor and spine, the order, and the segment floor. */
function foldOf(
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
  slot: TileSizingCacheSlot,
  facts: TreeFacts,
  order: ReadonlyArray<string>,
  targetOrder: ReadonlyArray<string>,
): SplitFold<string> {
  const host: FoldHost = hostOfSlot(config, fold, slot);
  return {
    floor: host.floor,
    spine: host.spine,
    order,
    targetOrder,
    ...(facts.weight != null ? { weight: facts.weight } : {}),
    ...(host.segmentFloor > 0 ? { segmentFloor: host.segmentFloor } : {}),
  };
}

/**
 * `tiles` (tile ids, keep-open first) as `layout`'s pane keys, each once: a group member's tile names its group's key.
 * Tiles not in `layout` are left out. With the keys whose tile shows (`targetOrder`: a hidden member opens no spine).
 */
function keysOfTiles(facts: TreeFacts, tiles: ReadonlyArray<string>): { readonly order: string[]; readonly targetOrder: string[] } {
  const order: string[] = [];
  const targetOrder: string[] = [];
  const seen: Set<string> = new Set<string>();
  const shownSeen: Set<string> = new Set<string>();
  for (const tile of tiles) {
    const key: string | undefined = facts.keyOfTile.get(tile);
    if (key == null) continue;
    if (!seen.has(key)) {
      seen.add(key);
      order.push(key);
    }
    if (facts.shownTiles.has(tile) && !shownSeen.has(key)) {
      shownSeen.add(key);
      targetOrder.push(key);
    }
  }
  return { order, targetOrder };
}

/** `layout` laid out by placement with the fold and `order`, as a fold plan. */
function layOutFolded(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
  cacheSlot: TileSizingCacheSlot,
  facts: TreeFacts,
  order: ReadonlyArray<string>,
  targetOrder: ReadonlyArray<string>,
): TilingFoldPlan {
  const laid: SplitLayout<string> = layoutSplitTree(foldSplitOf(layout), copy(container), {
    ...hostOfSlot(config, fold, cacheSlot).options,
    fold: foldOf(config, fold, cacheSlot, facts, order, targetOrder),
  });
  const shownOf = (key: string): string | null => facts.shownOfKey.get(key) ?? null;
  const idOf = (index: number): string => laid.folds[index]?.id ?? "";
  const folds: Array<TilingFold> = laid.folds.map((each: SplitFoldGeometry<string>): TilingFold => ({
    splitId: each.id ?? "",
    axis: each.axis === "x" ? "horizontal" : "vertical",
    openSide: each.open === "a" ? "first" : "second",
    spineEdge: toEdge(each.edge),
    rect: copy(each.rect),
    spineRect: copy(each.spine),
    openRect: copy(each.openRect),
    railSplitId: idOf(each.railOf),
    railRect: copy(each.rail),
    leafIds: each.panes.map(shownOf).filter((leaf: string | null): leaf is string => leaf != null),
    targetLeafId: each.target == null ? null : shownOf(each.target),
    parentSplitId: each.parent == null ? null : idOf(each.parent),
  }));
  const foldById: Map<string, TilingFold> = new Map<string, TilingFold>(folds.map((each: TilingFold): [string, TilingFold] => [each.splitId, each]));
  // What is open, walked in reading order: each open leaf with its enclosing folds, each drawn split.
  const leaves: Map<string, TilingRect> = new Map<string, TilingRect>();
  const splits: Map<string, TilingSplitGeometry> = new Map<string, TilingSplitGeometry>();
  const leafFolds: Map<string, ReadonlyArray<string>> = new Map<string, ReadonlyArray<string>>();
  const kept: Map<string, TilingKeptSplit> = new Map<string, TilingKeptSplit>();
  const slot = (node: TilingLeafNode | TilingGroupNode, enclosing: ReadonlyArray<string>): void => {
    const leafId: string | null = shownLeafOf(node);
    const rect: TilingRect | undefined = laid.panes.get(shownTileOf(node));
    if (leafId == null || rect == null) return;
    leaves.set(leafId, copy(rect));
    leafFolds.set(leafId, enclosing);
  };
  const walk = (node: TilingLayoutNode, enclosing: ReadonlyArray<string>): void => {
    if (node.kind !== "split") {
      slot(node, enclosing);
      return;
    }
    const folded: TilingFold | undefined = foldById.get(node.id);
    if (folded != null) {
      walk(node[folded.openSide], [...enclosing, node.id]);
      return;
    }
    const geometry = laid.splits.get(node.id);
    if (geometry == null) return;
    splits.set(node.id, { rect: copy(geometry.rect), ratio: geometry.ratio });
    if (node.layoutMode === "master") {
      for (const each of masterSlots(node)) slot(each, enclosing);
      return;
    }
    if (geometry.needs != null) {
      const sides = splitSidesOf(node, config, geometry.needs, cacheSlot.tileSizing, geometry.caps);
      // The decision the layout made: each side's length is its child's box along the split.
      const boxOf = (child: TilingLayoutNode): { readonly width: number; readonly height: number } | undefined =>
        child.kind === "split" ? (laid.splits.get(child.id)?.rect ?? foldById.get(child.id)?.rect) : laid.panes.get(shownTileOf(child));
      const first = boxOf(node.first);
      const second = boxOf(node.second);
      const along = (box: { readonly width: number; readonly height: number }): number => (node.axis === "horizontal" ? box.width : box.height);
      kept.set(node.id, {
        a: sides.a,
        b: sides.b,
        ...(first != null && second != null ? { decision: { a: along(first), b: along(second), ratio: geometry.ratio, step: geometry.step, divider: geometry.divider != null } } : {}),
      });
    }
    walk(node.first, enclosing);
    walk(node.second, enclosing);
  };
  walk(layout, NO_FOLDS);
  const foldedLeafIds: Set<string> = new Set<string>();
  for (const each of folds) {
    const node: TilingSplitNode | undefined = facts.splitById.get(each.splitId);
    if (node != null) for (const leafId of allLeafIds(node[each.openSide === "first" ? "second" : "first"])) foldedLeafIds.add(leafId);
  }
  const spines: Map<string, TilingRect> = new Map<string, TilingRect>();
  for (const [key, rect] of laid.spines) {
    const leafId: string | null = shownOf(key);
    if (leafId != null) spines.set(leafId, copy(rect));
  }
  const plan: TilingFoldPlan = { leaves, splits, folds, leafFolds, foldedLeafIds };
  INPUTS.set(plan, { layout, container: copy(container), config, slot: cacheSlot, laid, order, targetOrder });
  KEPT.set(plan, kept);
  SPINES.set(plan, spines);
  return plan;
}

/**
 * The fold plan of `layout` in `container`: placement's `layoutSplitTree` with the fold, the panes to keep open first
 * being `focusedLeafId`, then `recentLeafIds` (each as its slot: a group member names its group), and a spine opening
 * the first of them it shows. With `config.fold` off, or a tree whose split ids or tiles repeat, the geometry
 * unfolded (`resolveLayoutGeometry`'s own maps).
 * @internal
 */
export function resolveFoldLayout(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  focusedLeafId: string | null,
  recentLeafIds: ReadonlyArray<string> = [],
  tiles?: TilingTileSizingSource,
): TilingFoldPlan {
  const fold: false | TilingFoldConfig | undefined = config.fold;
  const facts: TreeFacts = factsOf(layout);
  if (!fold || !facts.usable) return unfolded(resolveLayoutGeometry(layout, container, config, tiles));
  const preferred: ReadonlyArray<string> = focusedLeafId == null ? recentLeafIds : [focusedLeafId, ...recentLeafIds];
  const order: Array<string> = [];
  const targetOrder: Array<string> = [];
  for (const leafId of preferred) {
    const key: string | undefined = facts.keyOfLeaf.get(leafId);
    if (key == null) continue;
    order.push(key);
    if (facts.shown.has(leafId)) targetOrder.push(key);
  }
  const slot: TileSizingCacheSlot = cacheSlotOf(config, tileSizingEntryForLayout(layout, tiles));
  return layOutFolded(layout, container, config, fold, slot, facts, order, targetOrder);
}

/**
 * The fold plan of `layout` in `container` with the panes to keep open first named by tile (`tiles`, keep-open first;
 * a group member's tile names its group): the order a drag lays its layouts out with (`TilingLaidOut.order`, keyed by
 * the tile each pane shows), and the order hypr keeps between drags. A spine opens the first of them it shows. As
 * {@link resolveFoldLayout} with `config.fold` off or a tree it can't key.
 * @internal
 */
export function resolveFoldLayoutInOrder(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  tiles: ReadonlyArray<string>,
  tileSizing?: TilingTileSizingSource,
): TilingFoldPlan {
  const fold: false | TilingFoldConfig | undefined = config.fold;
  const facts: TreeFacts = factsOf(layout);
  if (!fold || !facts.usable) return unfolded(resolveLayoutGeometry(layout, container, config, tileSizing));
  const { order, targetOrder } = keysOfTiles(facts, tiles);
  const slot: TileSizingCacheSlot = cacheSlotOf(config, tileSizingEntryForLayout(layout, tileSizing));
  return layOutFolded(layout, container, config, fold, slot, facts, order, targetOrder);
}

/**
 * What a drag over `layout` under `config` lays its layouts out with, so they are the layouts the renderer draws: the
 * same mapped tree ({@link foldSplitOf}), the same options ({@link foldLayoutSplitOptions}) and, with `config.fold`
 * on, the same fold with `tiles` (keep-open first, by tile) as the lift's order. `fold` is absent with folding off or
 * a tree the fold can't key (placement then lays it out unfolded, as the renderer draws it).
 * @internal
 */
export function foldDragLayoutOf(
  layout: TilingLayoutNode,
  config: TilingLayoutConfig,
  tiles: ReadonlyArray<string>,
  tileSizing?: TilingTileSizingSource,
): { readonly options: SplitOptions<string>; readonly fold?: SplitFold<string>; readonly min: LeastSize<string> } {
  const slot: TileSizingCacheSlot = cacheSlotOf(config, tileSizingEntryForLayout(layout, tileSizing));
  const options: SplitOptions<string> = optionsOfSlot(config, slot);
  const min: LeastSize<string> = minOfSlot(config, slot);
  const fold: false | TilingFoldConfig | undefined = config.fold;
  const facts: TreeFacts = factsOf(layout);
  if (!fold || !facts.usable) return { options, min };
  const { order, targetOrder } = keysOfTiles(facts, tiles);
  return { options, fold: foldOf(config, fold, slot, facts, order, targetOrder), min };
}

/**
 * The keys a folded `plan` was laid out with, keep-open first (a pane's key is the tile it shows); `null` where the
 * plan is not a folded layout.
 * @internal
 */
export function foldLayoutOrderOf(plan: TilingFoldPlan): ReadonlyArray<string> | null {
  return INPUTS.get(plan)?.order ?? null;
}

/**
 * Placement's layout a folded `plan` was drawn from (keyed by tile: `spines` are content positions, `folds` with each
 * rail's content length), for placement's `paintedSpines` and the rails; `null` where the plan is not a folded layout.
 * @internal
 */
export function foldLayoutOf(plan: TilingFoldPlan): SplitLayout<string> | null {
  return INPUTS.get(plan)?.laid ?? null;
}

/**
 * The plan once `fold` (one of `plan`'s folds) has turned: the same tree laid out with its target first, then every
 * pane open in `plan`, then `plan`'s own order. What folds never depends on the order, and the target lies on the
 * open side of every fold around it, so only the turned split changes; inside the side it opens, `plan`'s order picks
 * the sides where no pane was open. `null` when the fold has no pane to open or `plan` is not a folded layout.
 * @internal
 */
export function previewFoldLayoutFlip(plan: TilingFoldPlan, fold: TilingFold): TilingFoldPlan | null {
  const target: string | null = fold.targetLeafId;
  const inputs: PlanInputs | undefined = INPUTS.get(plan);
  if (target == null || inputs == null || !inputs.config.fold) return null;
  const facts: TreeFacts = factsOf(inputs.layout);
  const key: string | undefined = facts.keyOfLeaf.get(target);
  if (key == null) return null;
  const open: Array<string> = panesOf(foldSplitOf(inputs.layout)).filter((pane: string): boolean => inputs.laid.panes.has(pane));
  return layOutFolded(inputs.layout, inputs.container, inputs.config, inputs.config.fold, inputs.slot, facts, [key, ...open, ...inputs.order], [key, ...inputs.targetOrder]);
}

/**
 * The kept splits of a folded `plan`, by split id: each split drawn with a divider (master splits aside), its sides as
 * placement's `decideSplit` reads them, with the needs the fold chose. `null` where the plan is not a folded layout.
 * @internal
 */
export function foldLayoutKeptSplitsOf(plan: TilingFoldPlan): ReadonlyMap<string, TilingKeptSplit> | null {
  return KEPT.get(plan) ?? null;
}

/**
 * Each folded leaf's segment of its spine, by leaf id: the layout's own rect, the one a pointer over the spine hits. A
 * leaf a group hides has none. `null` where the plan is not a folded layout.
 * @internal
 */
export function foldLayoutSpinesOf(plan: TilingFoldPlan): ReadonlyMap<string, TilingRect> | null {
  return SPINES.get(plan) ?? null;
}
