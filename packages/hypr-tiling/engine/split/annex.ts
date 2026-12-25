import type {
  TilingFocusDirection,
  TilingLayoutNode,
  TilingMovePlacement,
  TilingSplitAxis,
} from "../types";
import {
  afterPlacementForAxis,
  beforePlacementForAxis,
  complementaryPlacement,
  directionAxis,
  findSlotByRepId,
  perpendicularAxis,
  removeSlotByRepId,
} from "./internal-slot";
import {
  clampRatio,
  insertLeafAroundTarget,
  minClampedRatio,
} from "./internal-tree";
import { findLeafById, readLeafNodeIds } from "./queries";
import { growLeafToward, type TilingGrowConstraints } from "./ratios";

/**
 * Assemble the evicted slots into a single perpendicular STACK node: a left-spine
 * dwindle split along `axis` whose `k` slots get even shares (ratio `1/m` at each
 * level, `m` = slots remaining). A single slot returns as-is (no wrapping). This
 * is the "perpendicular split" the off-axis re-seed grafts/carves as one child.
 */
function buildPerpStack(
  slots: ReadonlyArray<TilingLayoutNode>,
  axis: TilingSplitAxis,
): TilingLayoutNode {
  const last: TilingLayoutNode = slots[slots.length - 1];
  let stack: TilingLayoutNode = last;
  // Fold from the tail so reading order is preserved head→tail along `axis`.
  for (let index: number = slots.length - 2; index >= 0; index -= 1) {
    const remaining: number = slots.length - index;
    stack = {
      kind: "split",
      id: `annex-perp-${readLeafNodeIds(slots[index])[0]}`,
      axis,
      ratio: clampRatio(1 / remaining),
      first: slots[index],
      second: stack,
    };
  }
  return stack;
}

interface PerpSink {
  /** Representative leaf id of the sibling region facing the active. */
  targetLeafId: string;
  /** Edge of the target the evicted stack grafts onto (toward the active). */
  placement: TilingMovePlacement;
}

/**
 * Deterministic L1 sink-selection: the NEAREST (deepest) ancestor split of the
 * active whose `axis === perpAxis` bounds an existing perpendicular region. The
 * sink target is the representative leaf of that region's sibling FACING the
 * active (active is the split's first child → graft on the sibling's leading
 * edge, before its first leaf; active is the second child → graft on the
 * sibling's trailing edge, after its last leaf) so the evicted land at the
 * boundary nearest the freed space. Returns `null` when the active has no
 * perpendicular ancestor (→ L2 carve). Pure descent of the single root→active
 * path.
 */
function findPerpSink(
  layout: TilingLayoutNode,
  activeLeafId: string,
  perpAxis: TilingSplitAxis,
): PerpSink | null {
  let sink: PerpSink | null = null;
  let node: TilingLayoutNode = layout;
  while (node.kind === "split") {
    const activeInFirst: boolean = findLeafById(node.first, activeLeafId) != null;
    if (node.axis === perpAxis) {
      const region: TilingLayoutNode = activeInFirst ? node.second : node.first;
      const regionLeafIds: ReadonlyArray<string> = readLeafNodeIds(region);
      // Active first → sibling is after the active; graft on the sibling's
      // leading edge (before its first leaf). Active second → graft on the
      // sibling's trailing edge (after its last leaf).
      sink = activeInFirst
        ? { targetLeafId: regionLeafIds[0], placement: beforePlacementForAxis(perpAxis) }
        : {
            targetLeafId: regionLeafIds[regionLeafIds.length - 1],
            placement: afterPlacementForAxis(perpAxis),
          };
    }
    node = activeInFirst ? node.first : node.second;
  }
  return sink;
}

/**
 * STRUCTURAL eviction-set selection for directional annex. Returns EVERY leaf
 * that lies in the vector from the active pane to the layout edge in
 * `direction`, at ANY nesting depth — the entire row/column in that vector.
 *
 * ROOT-CAUSE FIX (vs the shipped acquire-space): the previous behavior
 * (`growLeafToward`) is a ratio-push that only walks the active pane's
 * matching-axis ANCESTOR chain and shrinks the immediate sibling subtree to its
 * minimum — a pane nested in a DIFFERENT split at a different depth (a
 * non-aligned column/row) is never removed, so it survives and blocks the
 * claim. This selector instead walks the split TREE STRUCTURALLY: descending the
 * single path to the active leaf, at each ancestor split whose axis matches the
 * direction AND where the active pane sits on the NON-directional side, the
 * ENTIRE directional-side child subtree is in the vector — so all of its leaves
 * are evicted, regardless of how deeply they are nested. This is the difference
 * between "shrink the aligned neighbor" and "evict everything in the half-plane
 * toward the edge".
 *
 * Leaves are returned farthest-first (the topmost matching ancestor's
 * directional subtree is the farthest from the active), a deterministic order
 * for the subsequent per-leaf `removeLeafTile` / re-seed iteration. Returns an
 * empty array when the active pane is unknown or already at the edge in
 * `direction` (nothing lies in the vector).
 */
export function selectEvictionSet(
  layout: TilingLayoutNode,
  activeLeafId: string,
  direction: TilingFocusDirection,
): ReadonlyArray<string> {
  if (findLeafById(layout, activeLeafId) == null) {
    return [];
  }
  const axis: TilingSplitAxis = directionAxis(direction);
  // The child on the directional side (toward the edge): for a horizontal split
  // `first` is left / `second` is right; for vertical `first` is top / `second`
  // is bottom. So `left`/`up` target the FIRST child, `right`/`down` the SECOND.
  const directionalChildIsFirst: boolean = direction === "left" || direction === "up";

  const evicted: string[] = [];
  let node: TilingLayoutNode = layout;
  while (node.kind === "split") {
    const activeInFirst: boolean = findLeafById(node.first, activeLeafId) != null;
    if (node.axis === axis) {
      if (directionalChildIsFirst && !activeInFirst) {
        evicted.push(...readLeafNodeIds(node.first));
      } else if (!directionalChildIsFirst && activeInFirst) {
        evicted.push(...readLeafNodeIds(node.second));
      }
    }
    node = activeInFirst ? node.first : node.second;
  }
  return evicted;
}

/**
 * Re-accommodate evicted SLOTS (a slot is a bare leaf OR a whole group — annex is
 * group-aware) via the 3-rung OFF-AXIS ladder, anchored on the active pane. The
 * evicted relocate PERPENDICULAR to the annex axis instead of being dumped at the
 * opposite end of the same band. Stops at the first satisfiable rung:
 *
 * - **L1 off-axis sink** — the active has an existing perpendicular region
 *   (`findPerpSink`): the evicted stack grafts into that region adjacent to the
 *   active, minimized; the active's band is UNTOUCHED (full vector + full
 *   perpendicular extent).
 * - **L2 far-edge carve** — no perpendicular region: carve a perpendicular split
 *   around the active leaf, active dominant share + anchored (first slot),
 *   evicted stack minimized in the after slot. Only the active's band is
 *   subdivided, so the opposite side stays clean.
 * - **L3 degenerate spill** — when `crossSizePx` / `minPaneSizePx` cannot host all
 *   evicted perpendicular, the residual beyond capacity spills to the OPPOSITE
 *   side, minimized (the only rung that touches the opposite side).
 *
 * L1 and L2 are one routine differing only in target + ratio (graft into the
 * found region vs carve around the active). Evicted slots carry their original
 * fields (incl. `sizing`, group membership). When the anchor is unexpectedly
 * absent the whole stack grafts at the root rather than being dropped (annex is
 * total — no pane is ever lost). Pure; the input tree is never mutated.
 */
export function reseedEvicted(
  layout: TilingLayoutNode,
  evictedSlots: ReadonlyArray<TilingLayoutNode>,
  anchorLeafId: string,
  direction: TilingFocusDirection,
  constraints: TilingGrowConstraints,
): TilingLayoutNode {
  if (evictedSlots.length === 0) {
    return layout;
  }

  const annexAxis: TilingSplitAxis = directionAxis(direction);
  const perpAxis: TilingSplitAxis = perpendicularAxis(annexAxis);

  // Anchor absent → graft the whole perpendicular stack at the root (never drop).
  if (findLeafById(layout, anchorLeafId) == null) {
    const stack: TilingLayoutNode = buildPerpStack(evictedSlots, perpAxis);
    return {
      kind: "split",
      id: `annex-reseed-root-${readLeafNodeIds(stack)[0]}`,
      axis: perpAxis,
      ratio: 0.5,
      first: layout,
      second: stack,
    };
  }

  const sink: PerpSink | null = findPerpSink(layout, anchorLeafId, perpAxis);

  // Perpendicular capacity: how many min-panes fit across the off-axis. A carve
  // (no sink) also hosts the active in that band, so it reserves one slot.
  const crossExtent: number = Math.max(
    (constraints.crossSizePx ?? constraints.containerSizePx) - constraints.gapPx,
    1,
  );
  const perpCapacity: number = Math.max(1, Math.floor(crossExtent / constraints.minPaneSizePx));
  const hostCap: number = sink != null ? perpCapacity : Math.max(1, perpCapacity - 1);
  const hosted: ReadonlyArray<TilingLayoutNode> = evictedSlots.slice(0, hostCap);
  const spilled: ReadonlyArray<TilingLayoutNode> = evictedSlots.slice(hostCap);

  const minFraction: number = minClampedRatio(
    0,
    constraints.crossSizePx ?? constraints.containerSizePx,
    constraints.gapPx,
    constraints.minPaneSizePx,
  );
  const hostedBandFraction: number = Math.min(0.95, hosted.length * minFraction);
  const stack: TilingLayoutNode = buildPerpStack(hosted, perpAxis);

  let tree: TilingLayoutNode = layout;
  if (sink != null) {
    // L1 — graft minimized into the existing perpendicular region adjacent to the
    // active. Stack-first placements (before) want the small fraction directly;
    // stack-second placements (after) want the complement so the stack stays thin.
    const stackIsFirst: boolean = sink.placement === "left" || sink.placement === "top";
    const ratio: number = clampRatio(stackIsFirst ? hostedBandFraction : 1 - hostedBandFraction);
    tree = insertLeafAroundTarget(
      tree,
      sink.targetLeafId,
      stack,
      `annex-sink-${readLeafNodeIds(stack)[0]}`,
      perpAxis,
      sink.placement,
      ratio,
    );
  } else {
    // L2 — carve a perpendicular split around the active: active dominant +
    // anchored (first slot), evicted stack minimized in the after slot.
    const placement: TilingMovePlacement = afterPlacementForAxis(perpAxis);
    const activeFraction: number = minClampedRatio(
      1 - hostedBandFraction,
      constraints.crossSizePx ?? constraints.containerSizePx,
      constraints.gapPx,
      constraints.minPaneSizePx,
    );
    tree = insertLeafAroundTarget(
      tree,
      anchorLeafId,
      stack,
      `annex-carve-${readLeafNodeIds(stack)[0]}`,
      perpAxis,
      placement,
      activeFraction,
    );
  }

  // L3 — spill the residual to the OPPOSITE side, minimized (the only rung that
  // touches the opposite side). Along the annex axis at the complementary edge.
  if (spilled.length > 0) {
    const spillPlacement: TilingMovePlacement = complementaryPlacement(direction);
    const spillIsFirst: boolean = spillPlacement === "left" || spillPlacement === "top";
    const spillRatio: number = minClampedRatio(
      spillIsFirst ? 0 : 1,
      constraints.containerSizePx,
      constraints.gapPx,
      constraints.minPaneSizePx,
    );
    for (const spillSlot of spilled) {
      tree = insertLeafAroundTarget(
        tree,
        anchorLeafId,
        spillSlot,
        `annex-spill-${readLeafNodeIds(spillSlot)[0]}`,
        annexAxis,
        spillPlacement,
        spillRatio,
      );
    }
  }

  return tree;
}

/**
 * Directional annex + OFF-AXIS re-seed — the aggressive-eviction behavior the
 * per-pane directional arrows perform. For the active leaf and a direction it
 * (a) evicts EVERY slot in the vector to the edge (structural selection —
 * `selectEvictionSet` — so non-aligned / differently-nested panes are included),
 * group-aware: a group in the vector relocates as ONE unit; (b) the active claims
 * the vacated directional extent via the gap-close collapse that `removeSlotByRepId`
 * performs per evicted slot; and (c) re-seeds each evicted slot PERPENDICULAR to
 * the annex axis via the 3-rung ladder (`reseedEvicted`) — off-axis sink, else
 * far-edge perpendicular carve, else opposite-side spill — so the active stays
 * anchored, the opposite side stays clean (strict at rungs 1–2), and no pane is
 * lost. Always leaves a valid dwindle binary-split tree.
 *
 * Empty eviction set (the active is already at the edge — nothing in the vector)
 * falls through to `growLeafToward`, matching the shipped acquire-space
 * "claim available ratio" behavior, and returns the layout unchanged when there
 * is also no ratio to push (pure no-op). Unknown active id returns the layout
 * unchanged. Pure; the input tree is never mutated.
 */
export function annexDirection(
  layout: TilingLayoutNode,
  activeLeafId: string,
  direction: TilingFocusDirection,
  constraints: TilingGrowConstraints,
): TilingLayoutNode {
  if (findLeafById(layout, activeLeafId) == null) {
    return layout;
  }
  const evictedIds: ReadonlyArray<string> = selectEvictionSet(layout, activeLeafId, direction);
  if (evictedIds.length === 0) {
    return growLeafToward(layout, activeLeafId, direction, constraints);
  }

  // Resolve each evicted outer-slot id to its WHOLE slot node (a bare leaf, or
  // the entire group containing the id) so a group relocates as one unit.
  const evictedSlots: ReadonlyArray<TilingLayoutNode> = evictedIds
    .map((id: string): TilingLayoutNode | null => findSlotByRepId(layout, id))
    .filter((node: TilingLayoutNode | null): node is TilingLayoutNode => node != null);

  let tree: TilingLayoutNode = layout;
  for (const id of evictedIds) {
    tree = removeSlotByRepId(tree, id);
  }

  return reseedEvicted(tree, evictedSlots, activeLeafId, direction, constraints);
}
