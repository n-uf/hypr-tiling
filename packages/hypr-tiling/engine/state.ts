import {
  crossAxisDimension,
  isStaticAlongSplitAxis,
  splitAxisDimension,
} from "./pane-sizing";
import { decideSplit, neighbor } from "@n-uf/placement/tiling";
import { collectNormalizedLeafFootprints, storedRatio, type TilingLeafFootprint, type TilingRect } from "./leaf-geometry";
import type {
  TilingFocusDirection,
  TilingGroupNode,
  TilingInsertionOptions,
  TilingLayoutMode,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMasterOrientation,
  TilingMovePlacement,
  TilingSplitAxis,
  TilingSplitNode,
  TilingDimension,
  TilingPaneCollapsedChangeEvent,
  TilingPaneCycleDirection,
  TilingPaneSizing,
  TilingWorkspacePlacement,
} from "./types";

/** Soft structural bounds for master-ratio nudges / insertion defaults. */
const MIN_RATIO: number = 0.05;
const MAX_RATIO: number = 0.95;
/**
 * Unit-interval clamp for ratios a caller already floor-constrained (placement's `decideSplit`, which applies the
 * 5 % net only where neither side turns it off). The net must NOT live here: it would raise a chrome-floor size-out
 * (the resize floor) above the title bar's extent.
 */
const MIN_STORED_RATIO: number = 0;
const MAX_STORED_RATIO: number = 1;
const DEFAULT_INSERTION_OPTIONS: TilingInsertionOptions = {
  preserveParentSplitAxis: true,
  splitRatio: 0.5,
};

function clampRatio(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.5;
  }

  return Math.min(Math.max(value, MIN_RATIO), MAX_RATIO);
}

/** Persist a split ratio on the unit interval; NaN/∞ → 0.5. */
function clampStoredSplitRatio(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.5;
  }

  return Math.min(Math.max(value, MIN_STORED_RATIO), MAX_STORED_RATIO);
}

/**
 * Return a copy of the tree with split node `splitId`'s divider `ratio` set
 * (clamped to the unit interval). Per-side body/chrome floors are the
 * caller's job (placement's `decideSplit`) — this reducer must not re-impose
 * the soft 5%/95% net (the unit clamp and the resize floor). Unchanged when
 * no split with that id exists.
 */
export function updateSplitRatio(
  node: TilingLayoutNode,
  splitId: string,
  ratio: number,
): TilingLayoutNode {
  if (node.kind === "leaf") {
    return node;
  }

  if (node.kind === "group") {
    return node;
  }

  if (node.id === splitId) {
    return {
      ...node,
      ratio: clampStoredSplitRatio(ratio),
    };
  }

  return {
    ...node,
    first: updateSplitRatio(node.first, splitId, ratio),
    second: updateSplitRatio(node.second, splitId, ratio),
  };
}

function samePaneSizing(
  a: TilingPaneSizing | undefined,
  b: TilingPaneSizing | undefined,
): boolean {
  if (a === b) {
    return true;
  }
  if (a == null || b == null) {
    return false;
  }
  return (
    a.width === b.width &&
    a.widthPx === b.widthPx &&
    a.height === b.height &&
    a.heightPx === b.heightPx
  );
}

function writeLeafSizing(
  node: TilingLayoutNode,
  leafId: string,
  sizing: TilingPaneSizing | undefined,
): TilingLayoutNode {
  if (node.kind === "leaf") {
    if (node.id !== leafId) {
      return node;
    }
    const hasStatic: boolean =
      sizing != null && (sizing.width === "static" || sizing.height === "static");
    const nextSizing: TilingPaneSizing | undefined = hasStatic ? sizing : undefined;
    if (samePaneSizing(node.sizing, nextSizing)) {
      return node;
    }
    return {
      ...node,
      sizing: nextSizing,
    };
  }

  if (node.kind === "group") {
    // A group is a slot; static sizing targeting any of its members pins the
    // GROUP (the slot), mirroring "a group can be static like a leaf".
    const targetsMember: boolean = node.members.some(
      (member: TilingLeafNode): boolean => member.id === leafId,
    );
    if (!targetsMember) {
      return node;
    }
    const hasStatic: boolean =
      sizing != null && (sizing.width === "static" || sizing.height === "static");
    const nextSizing: TilingPaneSizing | undefined = hasStatic ? sizing : undefined;
    if (samePaneSizing(node.sizing, nextSizing)) {
      return node;
    }
    return {
      ...node,
      sizing: nextSizing,
    };
  }

  const nextFirst: TilingLayoutNode = writeLeafSizing(node.first, leafId, sizing);
  const nextSecond: TilingLayoutNode = writeLeafSizing(node.second, leafId, sizing);
  if (nextFirst === node.first && nextSecond === node.second) {
    return node;
  }
  return {
    ...node,
    first: nextFirst,
    second: nextSecond,
  };
}

/**
 * Demote a node's ALONG-the-given-axis static dimension back to flexible while
 * PRESERVING its cross-axis static sizing + px. For a horizontal split the along
 * dimension is `width` (cleared), the cross dimension is `height` (kept); for a
 * vertical split it is the reverse. When the node carries no cross-axis static
 * sizing to preserve it becomes fully flexible (`sizing: undefined`, matching the
 * `setLeafSizing` "no static dims → undefined" convention).
 *
 * A collapsed leaf is demoted only where its collapse cannot be drawn along
 * `axis`. Two paths lead here: the fill rule, for a collapsed leaf with no
 * usable title-bar pin in the dimension it collapsed in (it does not count as
 * collapsed along its split, see {@link normalizeStaticAxisFill}), and the
 * repair's rule for a pin under 1 px (`layout-normalize.ts`). Leaving
 * `collapsed: true` on it would paint a full pane with an emptied body, so it
 * is expanded instead, the way an expand beside a pinned sibling expands
 * ({@link expandLeafNode} yielding along `axis`): its sizing from before the
 * collapse comes back without a pin along `axis`. Exported so
 * `layout-normalize.ts` reuses this one demotion instead of a copy.
 */
export function demoteAlongAxisStatic(
  node: TilingLayoutNode,
  axis: TilingSplitAxis,
): TilingLayoutNode {
  if (node.kind === "leaf" && node.collapsed === true) {
    return expandLeafNode(node, axis);
  }
  if (node.sizing == null) {
    return node;
  }
  return { ...node, sizing: demoteSizingAlong(node.sizing, axis) };
}

/**
 * `sizing` with its pin along a split on `axis` taken off and its pin across kept: `undefined` where nothing across
 * is pinned (the `setLeafSizing` "no static dimension → undefined" convention).
 */
function demoteSizingAlong(sizing: TilingPaneSizing, axis: TilingSplitAxis): TilingPaneSizing | undefined {
  const crossDimension: TilingDimension = crossAxisDimension(axis);
  if (sizing[crossDimension] !== "static") {
    return undefined;
  }
  return crossDimension === "width"
    ? { width: "static", widthPx: sizing.widthPx }
    : { height: "static", heightPx: sizing.heightPx };
}

/**
 * Whether `node` is a leaf collapsed along a split on `axis`: collapsed, in the dimension that runs along the split.
 * A collapsed leaf left in the other dimension (one with no usable title-bar pin, which
 * {@link reconcileCollapsedLeafAxis} cannot move) does not count.
 */
function isCollapsedAlong(node: TilingLayoutNode, axis: TilingSplitAxis): boolean {
  return node.kind === "leaf" && node.collapsed === true && node.collapsedDimension === splitAxisDimension(axis);
}

/**
 * Whether a pane that stops being collapsed beside `sibling`, in a split on `axis`, gives up its own pin along the
 * split: where `sibling` is pinned along it and is not itself collapsed along it, so the two pins cannot both hold.
 */
function yieldsBeside(sibling: TilingLayoutNode, axis: TilingSplitAxis): boolean {
  return isStaticAlongSplitAxis(sibling, axis) && !isCollapsedAlong(sibling, axis);
}

/**
 * Re-pin a COLLAPSED leaf's along-axis dimension to the axis of its CURRENT
 * immediate parent split (a collapsed pane's drag). `collapseLeafNode` pins
 * whichever dimension runs ALONG the parent split's axis AT COLLAPSE TIME
 * (`collapsedDimension`) — but a drag re-parent (`insertLeafAdjacent`,
 * `moveLeafToRoot`, `moveLeafToSplitContainer`, or an edge-insert that
 * rewraps the TARGET) always builds its NEW split's axis from the drop
 * placement, independent of the leaf's collapse axis. Left unreconciled, a
 * collapsed leaf dropped into a split with a DIFFERENT axis keeps its STALE
 * pin: `collectLeafFootprints` no longer treats it as along-axis static (the
 * pin is now on the CROSS dimension), so the along axis flexes by ratio while
 * the cross axis still content-sizes to the old chrome extent — a titlebar-
 * sized box floating with dead space below/beside it, instead of a normal
 * collapsed strip. This is the divergence that made collapsed drag behave
 * differently from a flexible pane's drag (which never depends on which axis
 * it lands under).
 *
 * The fix re-collapses the leaf under the new axis, reusing the SAME pinned
 * px (whatever `collapsedExtentPx` was already baked into the stale pin) —
 * expand-then-recollapse is exactly `demoteAlongAxisStatic`'s sibling
 * operation, so collapse truth and geometry stay in sync through every
 * rearrange, not just the initial collapse. A no-op (same reference) when the
 * leaf is not collapsed, is already pinned to the axis-correct dimension, or
 * carries no usable pin to carry over (defensive — unreachable for a leaf
 * `collapseLeafNode` produced).
 * @internal
 */
function reconcileCollapsedLeafAxis(
  leaf: TilingLeafNode,
  parentAxis: TilingSplitAxis,
): TilingLeafNode {
  if (leaf.collapsed !== true) {
    return leaf;
  }
  const expectedDimension: TilingDimension = splitAxisDimension(parentAxis);
  if (leaf.collapsedDimension === expectedDimension) {
    return leaf;
  }
  const currentDimension: TilingDimension = leaf.collapsedDimension ?? expectedDimension;
  const pinPx: number | undefined =
    currentDimension === "width" ? leaf.sizing?.widthPx : leaf.sizing?.heightPx;
  if (pinPx == null || !Number.isFinite(pinPx) || pinPx <= 0) {
    return leaf;
  }
  return collapseLeafNode(expandLeafNode(leaf, null), pinPx, parentAxis);
}

/**
 * Keep every split filling its length, across the whole tree, bottom-up. Two pinned lengths along one axis cannot
 * add up to a container whose size changes, so a split whose two children are both pinned along its axis would open
 * a gap when the container resizes.
 *
 * **A pin is dropped only where two pinned children share a split and neither is a collapsed leaf: the second
 * yields.** It loses its pin along the split and keeps its pin across. A split with a collapsed leaf already fills:
 * the collapsed pane is drawn at its title bar and its sibling takes the rest, pinned or not (a pinned sibling's pin
 * is stored and not drawn, and comes back on expand). So a collapse belongs to its pane, and nothing beside it is
 * demoted. **Two collapsed leaves are the only split that does not fill:** each keeps its title bar and the room
 * left stays empty, a void a press on its divider escapes by expanding both (see `tiling-renderer.tsx`). A leaf
 * counts as collapsed here only along the dimension it collapsed in, after a direct child is re-pinned to the axis
 * it now sits under (`reconcileCollapsedLeafAxis`).
 *
 * Pure and idempotent: a tree that already holds the rule is returned by the same reference. Every writer that can
 * put two pins side by side ends with it: sizing (`setLeafSizing`), collapse (`setLeafCollapsed`), removal and the
 * movers (`removeLeafTile`, `insertLeafAdjacent`, `insertLeafInto`, `moveLeafToRoot`, `moveLeafToSplitContainer`)
 * and the repair.
 */
export function normalizeStaticAxisFill(node: TilingLayoutNode): TilingLayoutNode {
  if (node.kind === "leaf" || node.kind === "group") {
    return node;
  }

  // A collapsed pane's drag: re-pin a DIRECT-CHILD collapsed leaf to the axis it
  // is ACTUALLY under before recursing. A drag re-parent (`insertLeafAdjacent`
  // / `moveLeafTo*`) can land a collapsed leaf under a split whose axis
  // differs from the axis it collapsed under — see `reconcileCollapsedLeafAxis`.
  const reconciledFirst: TilingLayoutNode =
    node.first.kind === "leaf" ? reconcileCollapsedLeafAxis(node.first, node.axis) : node.first;
  const reconciledSecond: TilingLayoutNode =
    node.second.kind === "leaf" ? reconcileCollapsedLeafAxis(node.second, node.axis) : node.second;

  const normalizedFirst: TilingLayoutNode = normalizeStaticAxisFill(reconciledFirst);
  let normalizedSecond: TilingLayoutNode = normalizeStaticAxisFill(reconciledSecond);

  if (
    !isCollapsedAlong(normalizedFirst, node.axis) &&
    !isCollapsedAlong(normalizedSecond, node.axis) &&
    isStaticAlongSplitAxis(normalizedFirst, node.axis) &&
    isStaticAlongSplitAxis(normalizedSecond, node.axis)
  ) {
    normalizedSecond = demoteAlongAxisStatic(normalizedSecond, node.axis);
  }

  if (normalizedFirst === node.first && normalizedSecond === node.second) {
    return node;
  }
  return { ...node, first: normalizedFirst, second: normalizedSecond };
}

/**
 * Immutably set (or clear) the per-dimension `sizing` on a single leaf. Passing
 * `undefined` (or a `sizing` with no static dimensions) leaves the leaf
 * flexible. Used by a per-pane static control. The result is passed
 * through `normalizeStaticAxisFill`: where two pinned children would share a
 * split and neither is collapsed, the second yields its pin along the split
 * (keeping its pin across). Pinning a pane beside a collapsed one keeps the
 * collapse; the pin is stored, and drawn once its neighbour expands.
 */
export function setLeafSizing(
  node: TilingLayoutNode,
  leafId: string,
  sizing: TilingPaneSizing | undefined,
): TilingLayoutNode {
  const written: TilingLayoutNode = writeLeafSizing(node, leafId, sizing);
  return written === node ? node : normalizeStaticAxisFill(written);
}

/**
 * Collapse a leaf to titlebar-only (axis-aware): pin the
 * dimension that runs ALONG `parentAxis` — the immediate parent split's axis —
 * STATIC to `collapsedExtentPx` (the chrome/header extent), so the flexible
 * sibling reclaims exactly the space the collapse frees:
 *
 * - parent `vertical` (stacked) → pins `height` (matches the pre-axis-aware
 *   behavior for the common stacked case).
 * - parent `horizontal` (side-by-side) → pins `width`, so the neighbor's `fill`
 *   arm reclaims WIDTH, not a cross-axis height nobody was fighting over.
 *
 * Any pre-existing sizing on the CROSS dimension is preserved (only the
 * along-axis dimension is overwritten). Idempotent: a leaf already collapsed is
 * returned unchanged, so re-collapsing never clobbers the restore snapshot with
 * the collapsed pin.
 */
function collapseLeafNode(
  leaf: TilingLeafNode,
  collapsedExtentPx: number,
  parentAxis: TilingSplitAxis,
): TilingLeafNode {
  if (leaf.collapsed === true) {
    return leaf;
  }
  const alongDimension: TilingDimension = splitAxisDimension(parentAxis);
  const collapsedSizing: TilingPaneSizing =
    alongDimension === "width"
      ? { ...leaf.sizing, width: "static", widthPx: collapsedExtentPx }
      : { ...leaf.sizing, height: "static", heightPx: collapsedExtentPx };
  const next: TilingLeafNode = {
    ...leaf,
    sizing: collapsedSizing,
    collapsed: true,
    collapsedDimension: alongDimension,
  };
  if (leaf.sizing != null) {
    next.collapsedRestore = leaf.sizing;
  }
  return next;
}

/**
 * Expand a collapsed leaf: the one way a leaf stops being collapsed. It gets back its `collapsedRestore` sizing
 * snapshot (undefined → fully flexible) and loses the `collapsed` / `collapsedRestore` / `collapsedDimension`
 * markers. With `yieldAlong`, the pane yields: a pin along a split on that axis in the snapshot is not restored (its
 * pin across is), because an expand writes nothing but its own pane, and its sibling's pin there stays. Idempotent:
 * an already-expanded leaf is returned unchanged.
 */
function expandLeafNode(leaf: TilingLeafNode, yieldAlong: TilingSplitAxis | null): TilingLeafNode {
  if (leaf.collapsed !== true) {
    return leaf;
  }
  // Omit the collapse markers via rest-destructure (no `delete` on a typed node).
  const {
    collapsed: _collapsed,
    collapsedRestore,
    collapsedDimension: _collapsedDimension,
    ...rest
  } = leaf;
  if (yieldAlong != null && collapsedRestore != null && collapsedRestore[splitAxisDimension(yieldAlong)] === "static") {
    return { ...rest, sizing: demoteSizingAlong(collapsedRestore, yieldAlong) };
  }
  return { ...rest, sizing: collapsedRestore };
}

/**
 * `parentAxis` is the axis of the nearest ANCESTOR split, threaded down through
 * the recursion (each split hands its own `axis` to its children) — it is what
 * `collapseLeafNode` pins along. A leaf with no ancestor split (the sole node in
 * the tree) has no axis to be axis-AWARE of; `setLeafCollapsed` seeds the walk
 * with `"vertical"` (pins `height`, the pre-axis-aware default) for that
 * degenerate, sibling-less case — it never affects a real split's reflow.
 * `sibling` is the other child of that split (`null` for the sole leaf): an
 * expand beside a pinned sibling yields ({@link yieldsBeside}).
 */
function writeLeafCollapsed(
  node: TilingLayoutNode,
  leafId: string,
  collapsed: boolean,
  collapsedExtentPx: number,
  parentAxis: TilingSplitAxis,
  sibling: TilingLayoutNode | null,
): TilingLayoutNode {
  if (node.kind === "leaf") {
    if (node.id !== leafId) {
      return node;
    }
    return collapsed
      ? collapseLeafNode(node, collapsedExtentPx, parentAxis)
      : expandLeafNode(node, sibling != null && yieldsBeside(sibling, parentAxis) ? parentAxis : null);
  }
  // A group is a single slot; collapse targets a loose LEAF slot (a group member
  // is not independently collapsible). Recurse splits only.
  if (node.kind === "group") {
    return node;
  }
  const nextFirst: TilingLayoutNode = writeLeafCollapsed(
    node.first,
    leafId,
    collapsed,
    collapsedExtentPx,
    node.axis,
    node.second,
  );
  const nextSecond: TilingLayoutNode = writeLeafCollapsed(
    node.second,
    leafId,
    collapsed,
    collapsedExtentPx,
    node.axis,
    node.first,
  );
  // Preserve the reference on a no-op so callers can `next === node` short-circuit
  // (and skip spurious `onLayoutChange` / collapse events on an idempotent set).
  if (nextFirst === node.first && nextSecond === node.second) {
    return node;
  }
  return { ...node, first: nextFirst, second: nextSecond };
}

const ROOT_LEAF_COLLAPSE_AXIS: TilingSplitAxis = "vertical";

/**
 * Immutably set a single leaf's COLLAPSED (titlebar-only) state
 * (axis-aware). Collapsing pins the leaf's dimension ALONG
 * its immediate parent split's axis (height under a `vertical`/stacked parent,
 * width under a `horizontal`/side-by-side parent — see {@link collapseLeafNode})
 * to `collapsedExtentPx` and remembers its prior sizing; expanding restores
 * that prior sizing.
 *
 * A collapse belongs to its pane. Beside a collapsed pane the sibling takes
 * the rest, pinned or not; its pin is stored and not drawn. A collapse or an
 * expand writes nothing but its own pane: collapsing never takes a sibling's
 * pin, and an expand beside a sibling pinned along the split yields (the
 * expanded pane gets back its prior sizing without a pin along the split, as
 * both cannot hold). The result is passed through
 * {@link normalizeStaticAxisFill}, which then has nothing to change.
 */
export function setLeafCollapsed(
  node: TilingLayoutNode,
  leafId: string,
  collapsed: boolean,
  collapsedExtentPx: number,
): TilingLayoutNode {
  const written: TilingLayoutNode = writeLeafCollapsed(
    node,
    leafId,
    collapsed,
    collapsedExtentPx,
    ROOT_LEAF_COLLAPSE_AXIS,
    null,
  );
  return written === node ? node : normalizeStaticAxisFill(written);
}

/** Whether the leaf `leafId` is currently collapsed to titlebar-only. */
export function isLeafCollapsed(node: TilingLayoutNode, leafId: string): boolean {
  return findLeafById(node, leafId)?.collapsed === true;
}

/**
 * Toggle a single leaf's collapsed state — collapse it when
 * expanded, expand it when collapsed. A missing leaf id is a no-op (returns the
 * same tree reference).
 */
export function toggleLeafCollapsed(
  node: TilingLayoutNode,
  leafId: string,
  collapsedExtentPx: number,
): TilingLayoutNode {
  const leaf: TilingLeafNode | null = findLeafById(node, leafId);
  if (leaf == null) {
    return node;
  }
  return setLeafCollapsed(node, leafId, leaf.collapsed !== true, collapsedExtentPx);
}

function collectCollapsedFlags(
  node: TilingLayoutNode,
  out: Map<string, boolean>,
): void {
  if (node.kind === "leaf") {
    out.set(node.id, node.collapsed === true);
    return;
  }
  if (node.kind === "group") {
    for (const member of node.members) {
      collectCollapsedFlags(member, out);
    }
    return;
  }
  collectCollapsedFlags(node.first, out);
  collectCollapsedFlags(node.second, out);
}

function collectCollapsedDiffs(
  node: TilingLayoutNode,
  beforeCollapsed: ReadonlyMap<string, boolean>,
  out: TilingPaneCollapsedChangeEvent[],
): void {
  if (node.kind === "leaf") {
    const priorCollapsed: boolean | undefined = beforeCollapsed.get(node.id);
    const currentCollapsed: boolean = node.collapsed === true;
    if (priorCollapsed != null && priorCollapsed !== currentCollapsed) {
      out.push({ leafId: node.id, collapsed: currentCollapsed });
    }
    return;
  }
  if (node.kind === "group") {
    for (const member of node.members) {
      collectCollapsedDiffs(member, beforeCollapsed, out);
    }
    return;
  }
  collectCollapsedDiffs(node.first, beforeCollapsed, out);
  collectCollapsedDiffs(node.second, beforeCollapsed, out);
}

/**
 * Diff every leaf's `collapsed` boolean between two trees, by leaf id — the
 * source of truth for `TilingPaneCollapsedChangeEvent`s a host consumes via
 * `TilingRendererProps.onPaneCollapsedChange`.
 *
 * An EXPLICIT collapse toggle is not the only way `collapsed` changes: a
 * normalize/reconcile side effect can flip it on a leaf the caller never
 * targeted — `demoteAlongAxisStatic` fully un-collapsing a both-static-along-
 * axis (or unfit-pin) sibling, or a rearrange commit's `normalizeLayout` pass
 * doing the same deeper in the tree. Diffing the WHOLE tree (not just the leaf
 * the caller meant to touch) is what keeps every reachable AND latent
 * collapse-truth change observable — the renderer calls this against EVERY
 * `onLayoutChange` edit (see `tiling-renderer.tsx`'s `commitLayoutChange`)
 * rather than hand-rolling a per-call-site event.
 *
 * A leaf id present in only one tree (created or removed by the same edit) is
 * not a collapse-state CHANGE and is skipped; result order is unspecified.
 * @internal
 */
export function diffCollapsedLeaves(
  before: TilingLayoutNode,
  after: TilingLayoutNode,
): ReadonlyArray<TilingPaneCollapsedChangeEvent> {
  if (before === after) {
    return [];
  }
  const beforeCollapsed = new Map<string, boolean>();
  collectCollapsedFlags(before, beforeCollapsed);
  const events: TilingPaneCollapsedChangeEvent[] = [];
  collectCollapsedDiffs(after, beforeCollapsed, events);
  return events;
}

/**
 * Re-assert every COLLAPSED leaf's along-axis pin to `collapsedExtentPx`
 * (the pin reassert). Collapse pins bake the chrome extent that
 * was current at collapse / axis-reconcile time; a later config change (or a
 * persisted tree hydrated under a different `collapsedExtentPx`) leaves a
 * stale pin that diverges from the live chrome. Walk the tree and rewrite
 * only the along-axis static px — `collapsed` / `collapsedRestore` /
 * `collapsedDimension` stay untouched so expand restore is preserved.
 *
 * Idempotent (same reference when every pin already matches). Called from
 * `normalizeLayout` so hydrate, idle settle, and resize/rearrange commit all
 * keep collapse geometry ≡ current chrome extent.
 */
export function reassertCollapsedExtentPins(
  node: TilingLayoutNode,
  collapsedExtentPx: number,
): TilingLayoutNode {
  if (!(collapsedExtentPx > 0) || !Number.isFinite(collapsedExtentPx)) {
    return node;
  }
  if (node.kind === "leaf") {
    if (node.collapsed !== true || node.collapsedDimension == null) {
      return node;
    }
    const dimension: TilingDimension = node.collapsedDimension;
    const currentPx: number | undefined =
      dimension === "width" ? node.sizing?.widthPx : node.sizing?.heightPx;
    if (currentPx === collapsedExtentPx) {
      return node;
    }
    const nextSizing: TilingPaneSizing =
      dimension === "width"
        ? { ...node.sizing, width: "static", widthPx: collapsedExtentPx }
        : { ...node.sizing, height: "static", heightPx: collapsedExtentPx };
    return { ...node, sizing: nextSizing };
  }
  if (node.kind === "group") {
    return node;
  }
  const nextFirst: TilingLayoutNode = reassertCollapsedExtentPins(
    node.first,
    collapsedExtentPx,
  );
  const nextSecond: TilingLayoutNode = reassertCollapsedExtentPins(
    node.second,
    collapsedExtentPx,
  );
  if (nextFirst === node.first && nextSecond === node.second) {
    return node;
  }
  return { ...node, first: nextFirst, second: nextSecond };
}

/** Find the leaf with id `leafId` anywhere in the tree (including inside a group), or `null`. */
export function findLeafById(
  node: TilingLayoutNode,
  leafId: string,
): TilingLeafNode | null {
  if (node.kind === "leaf") {
    return node.id === leafId ? node : null;
  }

  if (node.kind === "group") {
    return node.members.find((member: TilingLeafNode): boolean => member.id === leafId) ?? null;
  }

  return findLeafById(node.first, leafId) ?? findLeafById(node.second, leafId);
}

/**
 * What a leaf's place decides rather than the pane: the dimension a collapsed pane is collapsed in, which is the one
 * along its parent split. A swap, a drop beside and a join move every other field of a leaf with its pane (its id,
 * tile, `minBBoxPx`, `resizeFloor`, pin and collapse, and any field added later), and work this one out again where
 * the pane lands.
 * @internal
 */
export const TILING_LEAF_PLACE_FIELDS = ["collapsedDimension"] as const;

/**
 * The slot state a pane gives up while it is a member of a tab group: the group is the slot, so the group's sizing is
 * the one drawn and a member is never collapsed on its own. Every other field of the leaf (its id, tile, `minBBoxPx`,
 * `resizeFloor`) goes into the group with it and comes out with it.
 * @internal
 */
export const TILING_GROUP_MEMBER_DROPPED_FIELDS = ["sizing", "collapsed", "collapsedRestore", "collapsedDimension"] as const;

/**
 * A pane's own state as it goes from place to place: the leaf without {@link TILING_LEAF_PLACE_FIELDS}, and, for a
 * collapsed pane, with its own sizing (`collapsedRestore`) in place of the title-bar pin its place gives it. Two
 * leaves with the same own state are the same pane wherever each sits.
 * @internal
 */
export function paneOwnState(leaf: TilingLeafNode): TilingLeafNode {
  const own: TilingLeafNode = withoutFields(leaf, TILING_LEAF_PLACE_FIELDS);
  if (leaf.collapsed !== true) {
    return own;
  }
  const { sizing: _placePin, ...rest } = own;
  return leaf.collapsedRestore != null ? { ...rest, sizing: leaf.collapsedRestore } : rest;
}

/**
 * The fields that name a leaf rather than belong to its pane. Every other field of a leaf is the pane's own
 * ({@link paneOwnedFields}) and goes where the pane goes: a swap, a join, and a layout that normalize rebuilds.
 * @internal
 */
export const TILING_LEAF_IDENTITY_FIELDS = ["kind", "id", "tileId"] as const;

/** The pane-owned fields `leaf` sets: every field but {@link TILING_LEAF_IDENTITY_FIELDS}. @internal */
export function paneOwnedFields(leaf: TilingLeafNode): Partial<TilingLeafNode> {
  return withoutFields(leaf, TILING_LEAF_IDENTITY_FIELDS);
}

/** `leaf` without `fields`. */
function withoutFields(leaf: TilingLeafNode, fields: ReadonlyArray<keyof TilingLeafNode>): TilingLeafNode {
  return Object.fromEntries(
    Object.entries(leaf).filter(([key]): boolean => !fields.includes(key as keyof TilingLeafNode)),
  ) as unknown as TilingLeafNode;
}

/** `leaf` as a member of a tab group: without {@link TILING_GROUP_MEMBER_DROPPED_FIELDS}, the same object when it has none. */
function asGroupMember(leaf: TilingLeafNode): TilingLeafNode {
  if (!TILING_GROUP_MEMBER_DROPPED_FIELDS.some((field): boolean => leaf[field] !== undefined)) {
    return leaf;
  }
  return withoutFields(leaf, TILING_GROUP_MEMBER_DROPPED_FIELDS);
}

/**
 * The tree with each leaf named in `arriving` (by the id of the leaf it replaces) put in that leaf's place whole: in a
 * split, as it is; in a group, as a member ({@link asGroupMember}), and the group's active member stays the one in
 * the active member's place.
 */
function tradeLeaves(node: TilingLayoutNode, arriving: ReadonlyMap<string, TilingLeafNode>): TilingLayoutNode {
  if (node.kind === "leaf") {
    return arriving.get(node.id) ?? node;
  }
  if (node.kind === "group") {
    if (!node.members.some((member: TilingLeafNode): boolean => arriving.has(member.id))) {
      return node;
    }
    const members: ReadonlyArray<TilingLeafNode> = node.members.map((member: TilingLeafNode): TilingLeafNode => {
      const pane: TilingLeafNode | undefined = arriving.get(member.id);
      return pane == null ? member : asGroupMember(pane);
    });
    return { ...node, members, activeMemberId: arriving.get(node.activeMemberId)?.id ?? node.activeMemberId };
  }
  return { ...node, first: tradeLeaves(node.first, arriving), second: tradeLeaves(node.second, arriving) };
}

/**
 * A pane that arrives in a split beside a neighbour pinned along it gives up its own pin along the split (its pin
 * across stays), as a pane that expands beside one does: the two pins cannot both hold, and the neighbour was there
 * first. A collapsed pane on either side lets both pins rest (see {@link normalizeStaticAxisFill}).
 */
function arriveBeside(
  child: TilingLayoutNode,
  sibling: TilingLayoutNode,
  axis: TilingSplitAxis,
  arrived: ReadonlySet<string>,
): TilingLayoutNode {
  if (child.kind !== "leaf" || !arrived.has(child.id) || child.collapsed === true) {
    return child;
  }
  if (sibling.kind === "leaf" && sibling.collapsed === true) {
    return child;
  }
  return isStaticAlongSplitAxis(child, axis) && isStaticAlongSplitAxis(sibling, axis)
    ? demoteAlongAxisStatic(child, axis)
    : child;
}

/** {@link arriveBeside} at every split of `node`, bottom-up. */
function settleArrivedPins(node: TilingLayoutNode, arrived: ReadonlySet<string>): TilingLayoutNode {
  if (node.kind !== "split") {
    return node;
  }
  const first: TilingLayoutNode = settleArrivedPins(node.first, arrived);
  const second: TilingLayoutNode = settleArrivedPins(node.second, arrived);
  const settledFirst: TilingLayoutNode = arriveBeside(first, second, node.axis, arrived);
  const settledSecond: TilingLayoutNode = arriveBeside(second, settledFirst, node.axis, arrived);
  if (settledFirst === node.first && settledSecond === node.second) {
    return node;
  }
  return { ...node, first: settledFirst, second: settledSecond };
}

/**
 * Swap two panes: each leaf goes to the other's place whole, so everything the pane owns goes with it (its leaf id,
 * tile, `minBBoxPx`, `resizeFloor`, `sizing` pin and collapse, and any field added later), and everything the place
 * owns stays (each split keeps its ratio, axis, gap and floor). Unchanged when the ids are equal or either leaf is
 * missing.
 *
 * What depends on the place is worked out again where each pane lands:
 * - **A collapsed pane stays collapsed**, along its new parent's axis (`collapsedDimension` is read from the new
 *   parent), and keeps what it expands to (`collapsedRestore`).
 * - **A pin is a size in a dimension.** It is read along the split it lies along; under a split of the other axis it
 *   waits, and applies again when the pane is swapped back.
 * - **A pane that lands in a tab group** gives up its slot state there (its sizing and collapse: the group is the
 *   slot) and keeps the rest; the group's active member stays the one in that place.
 * - **A pane that lands beside a pane pinned along the same split** gives up its pin along the split (its pin across
 *   stays), as an expand beside one does.
 *
 * So swapping the same two panes twice gives the tree back, across axes too, except where one of these last two
 * took a pin or a collapse.
 */
export function swapLeafTiles(
  node: TilingLayoutNode,
  firstLeafId: string,
  secondLeafId: string,
): TilingLayoutNode {
  if (firstLeafId === secondLeafId) {
    return node;
  }

  const firstLeaf: TilingLeafNode | null = findLeafById(node, firstLeafId);
  const secondLeaf: TilingLeafNode | null = findLeafById(node, secondLeafId);

  if (firstLeaf == null || secondLeaf == null) {
    return node;
  }

  const traded: TilingLayoutNode = tradeLeaves(
    node,
    new Map<string, TilingLeafNode>([
      [firstLeafId, secondLeaf],
      [secondLeafId, firstLeaf],
    ]),
  );
  return normalizeStaticAxisFill(settleArrivedPins(traded, new Set<string>([firstLeafId, secondLeafId])));
}

/** Every split node in the tree (depth-first, reading order). */
export function collectSplitNodes(node: TilingLayoutNode): ReadonlyArray<TilingSplitNode> {
  if (node.kind === "leaf" || node.kind === "group") {
    return [];
  }

  return [node, ...collectSplitNodes(node.first), ...collectSplitNodes(node.second)];
}

/**
 * The leaf ids the OUTER layout sees: a leaf contributes its id; a group
 * contributes ONLY its active member id (the group presents as one pane to the
 * outer layout — pane-cycle / jump / directional focus see the active member).
 * Use `readGroupMemberIds` / `collectGroups` to enumerate ALL members for tab UI.
 */
export function readLeafNodeIds(node: TilingLayoutNode): ReadonlyArray<string> {
  if (node.kind === "leaf") {
    return [node.id];
  }

  if (node.kind === "group") {
    return [node.activeMemberId];
  }

  return [...readLeafNodeIds(node.first), ...readLeafNodeIds(node.second)];
}

/**
 * The layout as drawn: if `maximizedLeafId` is a group member, that group shows it (reports it as `activeMemberId`;
 * maximizing a hidden member shows it). The live layout is not written. `readLeafNodeIds` of the result are the panes
 * on screen: the only ones focus can rest on.
 * @internal
 */
export function layoutWithMaximizedGroupMember(
  layout: TilingLayoutNode,
  maximizedLeafId: string | null,
): TilingLayoutNode {
  if (maximizedLeafId == null) {
    return layout;
  }
  const group: TilingGroupNode | null = findGroupContainingLeaf(layout, maximizedLeafId);
  if (group == null || group.activeMemberId === maximizedLeafId) {
    return layout;
  }
  return setActiveGroupMember(layout, group.id, maximizedLeafId);
}

/** Every group in the tree (depth-first, reading order) — the tab-strip source. */
export function collectGroups(node: TilingLayoutNode): ReadonlyArray<TilingGroupNode> {
  if (node.kind === "leaf") {
    return [];
  }

  if (node.kind === "group") {
    return [node];
  }

  return [...collectGroups(node.first), ...collectGroups(node.second)];
}

/** All member ids of every group (for whole-tree member enumeration). */
export function readGroupMemberIds(node: TilingLayoutNode): ReadonlyArray<string> {
  return collectGroups(node).flatMap((group: TilingGroupNode): ReadonlyArray<string> =>
    group.members.map((member: TilingLeafNode): string => member.id),
  );
}

/**
 * Flatten a layout tree to the tile ids it renders, in reading order (group
 * members reported in tab order). Handy for driving tile-order-dependent UI
 * (e.g. a tab strip or an external index).
 */
export function tileOrderByLeafId(node: TilingLayoutNode): ReadonlyArray<string> {
  if (node.kind === "leaf") {
    return [node.tileId];
  }

  if (node.kind === "group") {
    // Every grouped tile still exists in the layout (the group only changes how
    // they share a slot), so all member tiles are reported in tab order.
    return node.members.map((member: TilingLeafNode): string => member.tileId);
  }

  return [...tileOrderByLeafId(node.first), ...tileOrderByLeafId(node.second)];
}

/**
 * A read-only structural view of a {@link TilingLayoutNode} tree, aggregating
 * the queries an app typically needs to drive layout-aware UI (shortcut chips,
 * pane counters, directional focus) without walking the tree by hand or
 * reaching for the low-level `./engine` walkers.
 *
 * @public
 */
export interface TilingLayoutQuery {
  /**
   * The leaf ids the OUTER layout sees, in reading order — a leaf contributes
   * its id; a group contributes ONLY its active member id (the group presents
   * as one pane to the outer layout).
   *
   * Not the pane numbering: it reads the layout alone, so a group gives its
   * shown tab even while another of its members is maximized. Number panes
   * with `readNumberedPaneIds(layout, maximizedLeafId)`.
   */
  readonly leafIds: ReadonlyArray<string>;
  /**
   * The tile ids the tree renders, in reading order (group members reported in
   * tab order). Drives tile-order-dependent UI such as a tab strip.
   */
  readonly tileOrder: ReadonlyArray<string>;
  /** Every group in the tree (depth-first, reading order) — the tab-strip source. */
  readonly groups: ReadonlyArray<TilingGroupNode>;
  /** Every split node in the tree (depth-first, reading order). */
  readonly splits: ReadonlyArray<TilingSplitNode>;
  /** Whether any split node is in `"master"` layout mode. */
  readonly hasMasterSplit: boolean;
  /**
   * The leaf id reached from `fromLeafId` in the given `direction` (spatial
   * neighbor by pane geometry), or `null` when there is no pane that way.
   */
  readonly neighborLeafId: (
    fromLeafId: string,
    direction: TilingFocusDirection,
  ) => string | null;
}

/**
 * Build a read-only {@link TilingLayoutQuery} over `layout`. The single
 * higher-level layout-inspection helper on the public API: it composes the
 * low-level tree walkers (which stay on the `./engine` escape hatch) into the
 * leaf/tile/group/split views and directional-neighbor lookup an app needs to
 * render layout-aware controls.
 *
 * @example
 * Inspect the tree you own in state — count panes, list groups, or find a
 * directional neighbor — without walking it by hand:
 *
 * ```ts
 * import { queryTilingLayout, type TilingLayoutNode } from "@n-uf/hypr-tiling";
 *
 * function paneCount(layout: TilingLayoutNode): number {
 *   return queryTilingLayout(layout).leafIds.length;
 * }
 *
 * const query = queryTilingLayout(layout);
 * const rightOfFocus = query.neighborLeafId(focusedLeafId, "right");
 * ```
 *
 * @public
 */
export function queryTilingLayout(layout: TilingLayoutNode): TilingLayoutQuery {
  const splits: ReadonlyArray<TilingSplitNode> = collectSplitNodes(layout);
  return {
    leafIds: readLeafNodeIds(layout),
    tileOrder: tileOrderByLeafId(layout),
    groups: collectGroups(layout),
    splits,
    hasMasterSplit: splits.some(
      (split: TilingSplitNode): boolean => split.layoutMode === "master",
    ),
    neighborLeafId: (
      fromLeafId: string,
      direction: TilingFocusDirection,
    ): string | null => findLeafByDirection(layout, fromLeafId, direction),
  };
}

/** The group that contains `leafId` as a member, or `null`. */
export function findGroupContainingLeaf(
  node: TilingLayoutNode,
  leafId: string,
): TilingGroupNode | null {
  return (
    collectGroups(node).find((group: TilingGroupNode): boolean =>
      group.members.some((member: TilingLeafNode): boolean => member.id === leafId),
    ) ?? null
  );
}

/** Find a group node by its id. */
export function findGroupById(
  node: TilingLayoutNode,
  groupId: string,
): TilingGroupNode | null {
  return collectGroups(node).find((group: TilingGroupNode): boolean => group.id === groupId) ?? null;
}

/**
 * Structural validity check for a layout tree — the commit-time backstop that
 * guarantees a drag never persists a corrupt tree (orphaned / duplicated /
 * empty-id leaf, missing split child, NaN ratio). Pure + recursive:
 *
 * - every leaf has a non-empty `id` and `tileId`;
 * - every split has BOTH children present and individually valid, with a finite
 *   `ratio` in the closed interval `[0, 1]` (what `updateSplitRatio` stores);
 * - NO leaf id appears more than once across the whole tree (the single-instance
 *   invariant at the data layer — a duplicated dragged leaf is exactly the
 *   class of bug this rejects);
 * - NO `tileId` appears more than once (at most one tile per slot — two leaves
 *   claiming the same host tile leaves another tile unplaced / void).
 *
 * The renderer calls this on the derived candidate BEFORE `onLayoutChange`; an
 * invalid tree is refused (the drag falls back to cancel) so a broken commit can
 * never reach consumer state.
 */
export function isStructurallyValidLayout(node: TilingLayoutNode): boolean {
  const seenLeafIds = new Set<string>();
  const seenTileIds = new Set<string>();

  function walk(current: TilingLayoutNode): boolean {
    if (current.kind === "leaf") {
      if (current.id.length === 0 || current.tileId.length === 0) {
        return false;
      }
      if (seenLeafIds.has(current.id) || seenTileIds.has(current.tileId)) {
        return false;
      }
      seenLeafIds.add(current.id);
      seenTileIds.add(current.tileId);
      return true;
    }
    if (current.kind === "group") {
      // A group needs ≥1 member, a non-empty id, every member a valid leaf with a
      // unique id, and `activeMemberId` present among the members.
      if (current.id.length === 0 || current.members.length === 0) {
        return false;
      }
      const memberIds = new Set<string>();
      for (const member of current.members) {
        if (!walk(member)) {
          return false;
        }
        memberIds.add(member.id);
      }
      return memberIds.has(current.activeMemberId);
    }
    if (current.first == null || current.second == null) {
      return false;
    }
    // The closed unit interval `updateSplitRatio` stores (a size-out drag can store 0 or 1).
    if (!Number.isFinite(current.ratio) || current.ratio < 0 || current.ratio > 1) {
      return false;
    }
    return walk(current.first) && walk(current.second);
  }

  return walk(node);
}

function normalizedInsertionOptions(options?: Partial<TilingInsertionOptions>): TilingInsertionOptions {
  const safeRatio: number = clampRatio(options?.splitRatio ?? DEFAULT_INSERTION_OPTIONS.splitRatio);
  return {
    preserveParentSplitAxis:
      options?.preserveParentSplitAxis ?? DEFAULT_INSERTION_OPTIONS.preserveParentSplitAxis,
    splitRatio: safeRatio,
  };
}

function parentSplitForLeaf(
  node: TilingLayoutNode,
  leafId: string,
): TilingSplitNode | null {
  if (node.kind === "leaf" || node.kind === "group") {
    return null;
  }

  if (
    (node.first.kind === "leaf" && node.first.id === leafId) ||
    (node.second.kind === "leaf" && node.second.id === leafId)
  ) {
    return node;
  }

  return parentSplitForLeaf(node.first, leafId) ?? parentSplitForLeaf(node.second, leafId);
}

/**
 * The subtree that gets promoted into a leaf's vacated cell when that leaf is
 * extracted by `insertLeafAdjacent` / `moveLeafTo*`.
 *
 * When a leaf is removed from its parent split, `extractLeafNode` collapses the
 * parent and the leaf's former sibling branch takes the parent's slot, absorbing
 * the released space. That sibling branch is the "successor" of the extracted
 * leaf. Returns `null` for a root leaf (no parent) or an unknown id.
 */
export function siblingSubtreeForLeaf(
  node: TilingLayoutNode,
  leafId: string,
): TilingLayoutNode | null {
  const parentSplit: TilingSplitNode | null = parentSplitForLeaf(node, leafId);
  if (parentSplit == null) {
    return null;
  }
  const firstIsLeaf: boolean = parentSplit.first.kind === "leaf" && parentSplit.first.id === leafId;
  return firstIsLeaf ? parentSplit.second : parentSplit.first;
}

function inferredAxisFromPlacement(placement: TilingMovePlacement): "horizontal" | "vertical" {
  if (placement === "left" || placement === "right") {
    return "horizontal";
  }
  return "vertical";
}

function resolveInsertionAxis(
  layout: TilingLayoutNode,
  targetLeafId: string,
  placement: TilingMovePlacement,
  options: TilingInsertionOptions,
): "horizontal" | "vertical" {
  if (!options.preserveParentSplitAxis) {
    return inferredAxisFromPlacement(placement);
  }

  const parentSplit: TilingSplitNode | null = parentSplitForLeaf(layout, targetLeafId);
  if (parentSplit == null) {
    return inferredAxisFromPlacement(placement);
  }
  return parentSplit.axis;
}

/**
 * The result of {@link extractLeafNode}: the gap-closed remainder (`null` when
 * the extracted leaf was the whole tree) and the leaf that was pulled out
 * (`null` when `leafId` was absent — then `nextNode` is the input by reference).
 */
export interface ExtractedLeafResult {
  nextNode: TilingLayoutNode | null;
  extractedLeaf: TilingLeafNode | null;
}

/**
 * Pull `leafId` out of the tree and collapse its parent (the sibling branch
 * takes the parent's slot). A group member is pulled from its group, which
 * collapses to its bare leaf at one member. The extract half every mover
 * (`insertLeafAdjacent`, `moveLeafTo*`, `removeLeafTile`, `addLeafToGroup`)
 * and the workspace-set ops share. Pure; does NOT run
 * {@link normalizeStaticAxisFill} — the caller does once it has re-seated.
 */
export function extractLeafNode(node: TilingLayoutNode, leafId: string): ExtractedLeafResult {
  if (node.kind === "leaf") {
    if (node.id !== leafId) {
      return { nextNode: node, extractedLeaf: null };
    }
    return { nextNode: null, extractedLeaf: node };
  }

  if (node.kind === "group") {
    const index: number = node.members.findIndex(
      (member: TilingLeafNode): boolean => member.id === leafId,
    );
    if (index === -1) {
      return { nextNode: node, extractedLeaf: null };
    }
    const extractedLeaf: TilingLeafNode = node.members[index];
    const remaining: ReadonlyArray<TilingLeafNode> = node.members.filter(
      (_member: TilingLeafNode, memberIndex: number): boolean => memberIndex !== index,
    );
    // Sole member extracted → the group empties; the caller collapses the parent
    // split exactly as it would for a removed root leaf.
    if (remaining.length === 0) {
      return { nextNode: null, extractedLeaf };
    }
    // One member left → a group of one is degenerate; collapse to the bare leaf.
    if (remaining.length === 1) {
      return { nextNode: remaining[0], extractedLeaf };
    }
    const activeMemberId: string =
      node.activeMemberId === leafId
        ? remaining[Math.min(index, remaining.length - 1)].id
        : node.activeMemberId;
    return { nextNode: { ...node, members: remaining, activeMemberId }, extractedLeaf };
  }

  const firstExtraction: ExtractedLeafResult = extractLeafNode(node.first, leafId);
  if (firstExtraction.extractedLeaf != null) {
    if (firstExtraction.nextNode == null) {
      return {
        nextNode: node.second,
        extractedLeaf: firstExtraction.extractedLeaf,
      };
    }

    return {
      nextNode: {
        ...node,
        first: firstExtraction.nextNode,
      },
      extractedLeaf: firstExtraction.extractedLeaf,
    };
  }

  const secondExtraction: ExtractedLeafResult = extractLeafNode(node.second, leafId);
  if (secondExtraction.extractedLeaf != null) {
    if (secondExtraction.nextNode == null) {
      return {
        nextNode: node.first,
        extractedLeaf: secondExtraction.extractedLeaf,
      };
    }

    return {
      nextNode: {
        ...node,
        second: secondExtraction.nextNode,
      },
      extractedLeaf: secondExtraction.extractedLeaf,
    };
  }

  return { nextNode: node, extractedLeaf: null };
}

function buildSplitNodeWithPlacement(
  targetNode: TilingLayoutNode,
  insertedLeafNode: TilingLayoutNode,
  splitId: string,
  axis: "horizontal" | "vertical",
  placement: TilingMovePlacement,
  ratio: number,
): TilingSplitNode {
  const placeInsertedFirst: boolean = placement === "left" || placement === "top";
  const firstNode: TilingLayoutNode = placeInsertedFirst ? insertedLeafNode : targetNode;
  const secondNode: TilingLayoutNode = placeInsertedFirst ? targetNode : insertedLeafNode;

  return {
    kind: "split",
    id: splitId,
    axis,
    ratio,
    first: firstNode,
    second: secondNode,
  };
}

/**
 * Whether {@link insertLeafAroundTarget} can seat a node beside `targetLeafId`
 * in `node`: a loose leaf with that id, or a group whose active member it is.
 * A mover checks this on the tree it extracted from, so a target it can't
 * reach leaves the layout as it was instead of losing the moved node.
 */
function hasSeatBeside(node: TilingLayoutNode, targetLeafId: string): boolean {
  if (node.kind === "leaf") {
    return node.id === targetLeafId;
  }
  if (node.kind === "group") {
    return node.activeMemberId === targetLeafId;
  }
  return hasSeatBeside(node.first, targetLeafId) || hasSeatBeside(node.second, targetLeafId);
}

function insertLeafAroundTarget(
  node: TilingLayoutNode,
  targetLeafId: string,
  insertedLeafNode: TilingLayoutNode,
  splitId: string,
  axis: "horizontal" | "vertical",
  placement: TilingMovePlacement,
  ratio: number,
): TilingLayoutNode {
  if (node.kind === "leaf") {
    if (node.id !== targetLeafId) {
      return node;
    }
    return buildSplitNodeWithPlacement(
      node,
      insertedLeafNode,
      splitId,
      axis,
      placement,
      ratio,
    );
  }

  if (node.kind === "group") {
    // A group is a slot keyed by its active member; an edge-insert that targets
    // the group (the renderer passes the active member id) wraps the WHOLE group
    // in a split so the inserted leaf lands beside the group, not inside it.
    if (node.activeMemberId !== targetLeafId) {
      return node;
    }
    return buildSplitNodeWithPlacement(
      node,
      insertedLeafNode,
      splitId,
      axis,
      placement,
      ratio,
    );
  }

  return {
    ...node,
    first: insertLeafAroundTarget(
      node.first,
      targetLeafId,
      insertedLeafNode,
      splitId,
      axis,
      placement,
      ratio,
    ),
    second: insertLeafAroundTarget(
      node.second,
      targetLeafId,
      insertedLeafNode,
      splitId,
      axis,
      placement,
      ratio,
    ),
  };
}

function insertLeafIntoSplitContainer(
  node: TilingLayoutNode,
  targetSplitId: string,
  insertedLeafNode: TilingLeafNode | TilingGroupNode,
  placement: "first" | "second",
  options: TilingInsertionOptions,
): TilingLayoutNode {
  if (node.kind === "leaf" || node.kind === "group") {
    return node;
  }

  if (node.id === targetSplitId) {
    const existingBranch: TilingLayoutNode = placement === "first" ? node.first : node.second;
    const newBranch: TilingLayoutNode = {
      kind: "split",
      id: `${targetSplitId}-insert-${insertedLeafNode.id}`,
      axis: node.axis,
      ratio: options.splitRatio,
      first: placement === "first" ? insertedLeafNode : existingBranch,
      second: placement === "first" ? existingBranch : insertedLeafNode,
    };

    return {
      ...node,
      first: placement === "first" ? newBranch : node.first,
      second: placement === "first" ? node.second : newBranch,
    };
  }

  return {
    ...node,
    first: insertLeafIntoSplitContainer(node.first, targetSplitId, insertedLeafNode, placement, options),
    second: insertLeafIntoSplitContainer(node.second, targetSplitId, insertedLeafNode, placement, options),
  };
}

/**
 * Move `sourceLeafId` adjacent to `targetLeafId`, wrapping them in a new split
 * on the resolved axis with the source on the `placement` side. Unchanged when
 * the source and target are the same, the source cannot be extracted, or the
 * target is not a loose leaf or a group's active member once the source is out.
 */
export function insertLeafAdjacent(
  layout: TilingLayoutNode,
  sourceLeafId: string,
  targetLeafId: string,
  placement: TilingMovePlacement,
  options?: Partial<TilingInsertionOptions>,
): TilingLayoutNode {
  if (sourceLeafId === targetLeafId) {
    return layout;
  }

  const normalizedOptions: TilingInsertionOptions = normalizedInsertionOptions(options);
  const extraction: ExtractedLeafResult = extractLeafNode(layout, sourceLeafId);
  if (extraction.extractedLeaf == null || extraction.nextNode == null) {
    return layout;
  }
  if (!hasSeatBeside(extraction.nextNode, targetLeafId)) {
    return layout;
  }

  const axis: "horizontal" | "vertical" = resolveInsertionAxis(
    extraction.nextNode,
    targetLeafId,
    placement,
    normalizedOptions,
  );
  const splitId: string = `split-${sourceLeafId}-${targetLeafId}-${placement}`;

  return normalizeStaticAxisFill(
    insertLeafAroundTarget(
      extraction.nextNode,
      targetLeafId,
      extraction.extractedLeaf,
      splitId,
      axis,
      placement,
      normalizedOptions.splitRatio,
    ),
  );
}

/**
 * Remove a leaf from the tree and collapse its now-single-child parent split so
 * the leaf's former sibling subtree takes the parent's slot and absorbs the
 * released space — the standard tiling gap-close. Returns a NEW tree (the input
 * is never mutated).
 *
 * Removal + parent collapse reuses the same `extractLeafNode` machinery that
 * `insertLeafAdjacent` / `moveLeafTo*` already rely on; this reducer exposes the
 * gap-closed remainder directly (it is `insertLeafAdjacent` minus the re-insert).
 * It is the pickup step of the Hyprland-style "live" drag: the dragged leaf is
 * detached once on pickup and the remaining tree reflows once to close the gap.
 *
 * Returns the layout UNCHANGED when the leaf id is absent, or when it is the
 * root leaf (a root with no parent cannot be removed without emptying the tree).
 */
export function removeLeafTile(
  layout: TilingLayoutNode,
  leafId: string,
): TilingLayoutNode {
  const extraction: ExtractedLeafResult = extractLeafNode(layout, leafId);
  if (extraction.extractedLeaf == null || extraction.nextNode == null) {
    return layout;
  }
  return normalizeStaticAxisFill(extraction.nextNode);
}

/**
 * Move `sourceLeafId` out to a new root-level split, placing it on the
 * `placement` side alongside the remainder of the tree. Unchanged when the
 * source cannot be extracted.
 */
export function moveLeafToRoot(
  layout: TilingLayoutNode,
  sourceLeafId: string,
  placement: "first" | "second",
  options?: Partial<TilingInsertionOptions>,
): TilingLayoutNode {
  const normalizedOptions: TilingInsertionOptions = normalizedInsertionOptions(options);
  const extraction: ExtractedLeafResult = extractLeafNode(layout, sourceLeafId);
  if (extraction.extractedLeaf == null || extraction.nextNode == null) {
    return layout;
  }

  return normalizeStaticAxisFill({
    kind: "split",
    id: `root-move-${sourceLeafId}`,
    axis: extraction.nextNode.kind === "split" ? extraction.nextNode.axis : "horizontal",
    ratio: normalizedOptions.splitRatio,
    first: placement === "first" ? extraction.extractedLeaf : extraction.nextNode,
    second: placement === "first" ? extraction.nextNode : extraction.extractedLeaf,
  });
}

/**
 * Move `sourceLeafId` into the existing split container `targetSplitId` on the
 * `placement` side. Unchanged when the source cannot be extracted.
 */
export function moveLeafToSplitContainer(
  layout: TilingLayoutNode,
  sourceLeafId: string,
  targetSplitId: string,
  placement: "first" | "second",
  options?: Partial<TilingInsertionOptions>,
): TilingLayoutNode {
  const normalizedOptions: TilingInsertionOptions = normalizedInsertionOptions(options);
  const extraction: ExtractedLeafResult = extractLeafNode(layout, sourceLeafId);
  if (extraction.extractedLeaf == null || extraction.nextNode == null) {
    return layout;
  }
  // The container may be unknown, or the split the extraction just collapsed.
  if (!collectSplitNodes(extraction.nextNode).some((split: TilingSplitNode): boolean => split.id === targetSplitId)) {
    return layout;
  }

  return normalizeStaticAxisFill(
    insertLeafIntoSplitContainer(
      extraction.nextNode,
      targetSplitId,
      extraction.extractedLeaf,
      placement,
      normalizedOptions,
    ),
  );
}

/** The fallback placement when a placement's target is absent from the tree. */
const ROOT_SECOND_PLACEMENT: TilingWorkspacePlacement = { kind: "root", side: "second" };

/**
 * Every leaf of a tree in reading order (group members in tab order) — the
 * same flatten `queryWorkspaceSet(set).leafIds` returns. Used by `region`
 * placement to pick the first / last neighbour.
 */
function collectLeavesReadingOrder(tree: TilingLayoutNode): ReadonlyArray<TilingLeafNode> {
  if (tree.kind === "leaf") {
    return [tree];
  }
  if (tree.kind === "group") {
    return tree.members;
  }
  return [...collectLeavesReadingOrder(tree.first), ...collectLeavesReadingOrder(tree.second)];
}

/**
 * Seat an already-extracted `leaf` into `tree` at `placement` — the insert half
 * of the movers, exposed so a cross-tree move (`moveLeafToWorkspace`) can pair
 * {@link extractLeafNode} on one tree with this on another. Reuses the exact
 * insert bodies of `moveLeafToRoot` (`root`), `insertLeafAdjacent`
 * (`adjacent`), `moveLeafToSplitContainer` (`split-container`) and
 * `addLeafToGroup` (`group`), including their split-id minting, so a same-tree
 * extract + insert produces the tree the mover would. `region` resolves to
 * that `adjacent` path: `left` of the reading-order first leaf (`start`) or
 * `right` of the last (`end`); a group-member neighbour seats beside the
 * group (its `activeMemberId`), not inside it.
 *
 * Total: a `null` tree becomes the bare leaf; a placement whose target id is
 * absent falls back to `{ kind: "root", side: "second" }`. The result is passed
 * through {@link normalizeStaticAxisFill}. `leaf.id` must not already be in
 * `tree` (the caller extracted it, or it comes from another tree).
 *
 * `leaf` may also be a whole tab group: it is seated as one slot (members, order
 * and active tab kept), and a `group` placement merges all its members into the
 * target group.
 */
export function insertLeafInto(
  tree: TilingLayoutNode | null,
  leaf: TilingLeafNode | TilingGroupNode,
  placement: TilingWorkspacePlacement = ROOT_SECOND_PLACEMENT,
  options?: Partial<TilingInsertionOptions>,
): TilingLayoutNode {
  if (tree == null) {
    return leaf;
  }
  const normalizedOptions: TilingInsertionOptions = normalizedInsertionOptions(options);
  switch (placement.kind) {
    case "root":
      return normalizeStaticAxisFill({
        kind: "split",
        id: `root-move-${leaf.id}`,
        axis: tree.kind === "split" ? tree.axis : "horizontal",
        ratio: normalizedOptions.splitRatio,
        first: placement.side === "first" ? leaf : tree,
        second: placement.side === "first" ? tree : leaf,
      });
    case "adjacent": {
      const target: TilingLeafNode | null = findLeafById(tree, placement.targetLeafId);
      const targetGroup: TilingGroupNode | null =
        target == null ? null : findGroupContainingLeaf(tree, placement.targetLeafId);
      // `insertLeafAroundTarget` wraps a GROUP only when the target is its
      // active member; any other member id would leave the leaf unseated.
      const resolvable: boolean =
        target != null &&
        (targetGroup == null || targetGroup.activeMemberId === placement.targetLeafId);
      if (!resolvable) {
        return insertLeafInto(tree, leaf, ROOT_SECOND_PLACEMENT, options);
      }
      const axis: "horizontal" | "vertical" = resolveInsertionAxis(
        tree,
        placement.targetLeafId,
        placement.placement,
        normalizedOptions,
      );
      return normalizeStaticAxisFill(
        insertLeafAroundTarget(
          tree,
          placement.targetLeafId,
          leaf,
          `split-${leaf.id}-${placement.targetLeafId}-${placement.placement}`,
          axis,
          placement.placement,
          normalizedOptions.splitRatio,
        ),
      );
    }
    case "split-container": {
      const split: TilingSplitNode | undefined = collectSplitNodes(tree).find(
        (candidate: TilingSplitNode): boolean => candidate.id === placement.splitId,
      );
      if (split == null) {
        return insertLeafInto(tree, leaf, ROOT_SECOND_PLACEMENT, options);
      }
      return normalizeStaticAxisFill(
        insertLeafIntoSplitContainer(tree, placement.splitId, leaf, placement.side, normalizedOptions),
      );
    }
    case "group": {
      const group: TilingGroupNode | null = findGroupById(tree, placement.groupId);
      if (group == null) {
        return insertLeafInto(tree, leaf, ROOT_SECOND_PLACEMENT, options);
      }
      const joining: ReadonlyArray<TilingLeafNode> =
        leaf.kind === "group" ? leaf.members.map(asGroupMember) : [asGroupMember(leaf)];
      const nextGroup: TilingGroupNode = {
        ...group,
        members: [...group.members, ...joining],
        activeMemberId: leaf.kind === "group" ? leaf.activeMemberId : leaf.id,
      };
      return normalizeStaticAxisFill(replaceNodeById(tree, group.id, nextGroup));
    }
    case "region": {
      const leaves: ReadonlyArray<TilingLeafNode> = collectLeavesReadingOrder(tree);
      const neighbour: TilingLeafNode | undefined =
        placement.region === "start" ? leaves[0] : leaves[leaves.length - 1];
      if (neighbour == null) {
        return insertLeafInto(tree, leaf, ROOT_SECOND_PLACEMENT, options);
      }
      const neighbourGroup: TilingGroupNode | null = findGroupContainingLeaf(tree, neighbour.id);
      // Seat beside the group node (its active member is the adjacent target
      // `insertLeafAroundTarget` accepts), not inside the group.
      const targetLeafId: string = neighbourGroup?.activeMemberId ?? neighbour.id;
      return insertLeafInto(
        tree,
        leaf,
        {
          kind: "adjacent",
          targetLeafId,
          placement: placement.region === "start" ? "left" : "right",
        },
        options,
      );
    }
  }
}

/**
 * Return a copy of the tree with split node `splitId`'s axis flipped
 * (horizontal ↔ vertical). Unchanged when no split with that id exists.
 */
export function toggleSplitAxis(
  node: TilingLayoutNode,
  splitId: string,
): TilingLayoutNode {
  if (node.kind === "leaf" || node.kind === "group") {
    return node;
  }

  if (node.id === splitId) {
    return {
      ...node,
      axis: node.axis === "horizontal" ? "vertical" : "horizontal",
    };
  }

  return {
    ...node,
    first: toggleSplitAxis(node.first, splitId),
    second: toggleSplitAxis(node.second, splitId),
  };
}

/** Ring order for `cycleSplitMasterOrientation` (left → top → right → bottom → …). */
const MASTER_ORIENTATION_RING: ReadonlyArray<TilingMasterOrientation> = [
  "left",
  "top",
  "right",
  "bottom",
];

/**
 * Find the split with `splitId` and rewrite it via `rewrite`, returning the SAME
 * reference when nothing changes (so a no-op never re-renders downstream). The
 * shared spine for the master/stack layout-mode reducers — mirrors the
 * find-by-id recursion `updateSplitRatio` / `toggleSplitAxis` use, but factored
 * so each master reducer states only its per-split transform.
 */
function rewriteSplitById(
  node: TilingLayoutNode,
  splitId: string,
  rewrite: (split: TilingSplitNode) => TilingSplitNode,
): TilingLayoutNode {
  if (node.kind === "leaf" || node.kind === "group") {
    return node;
  }
  if (node.id === splitId) {
    return rewrite(node);
  }
  const first: TilingLayoutNode = rewriteSplitById(node.first, splitId, rewrite);
  const second: TilingLayoutNode = rewriteSplitById(node.second, splitId, rewrite);
  if (first === node.first && second === node.second) {
    return node;
  }
  return { ...node, first, second };
}

/** Resolved (defaulted) master count for a split, clamped to its slot count. */
function resolvedMasterCount(split: TilingSplitNode): number {
  const slotCount: number = Math.max(readLeafNodeIds(split).length, 1);
  return Math.min(Math.max(Math.round(split.masterCount ?? 1), 1), slotCount);
}

/**
 * Set a split's layout mode (dwindle ⇄ master). The geometry resolver keys off
 * `layoutMode === "master"`; dwindle is the default for an undefined field, but
 * this stores the literal mode so the value round-trips through persistence.
 */
export function setSplitLayoutMode(
  layout: TilingLayoutNode,
  splitId: string,
  mode: TilingLayoutMode,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode =>
    (split.layoutMode ?? "dwindle") === mode ? split : { ...split, layoutMode: mode },
  );
}

/** Toggle a split between dwindle and master (the Hyprland layout-toggle analog). */
export function cycleSplitLayoutMode(
  layout: TilingLayoutNode,
  splitId: string,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode => ({
    ...split,
    layoutMode: (split.layoutMode ?? "dwindle") === "master" ? "dwindle" : "master",
  }));
}

/** Set a split's master-area count, clamped to `[1, slotCount]`. */
export function setSplitMasterCount(
  layout: TilingLayoutNode,
  splitId: string,
  count: number,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode => {
    const slotCount: number = Math.max(readLeafNodeIds(split).length, 1);
    const next: number = Math.min(Math.max(Math.round(count), 1), slotCount);
    return next === resolvedMasterCount(split) ? split : { ...split, masterCount: next };
  });
}

/** Add/remove master tiles by `delta`, clamped to `[1, slotCount]`. */
export function adjustSplitMasterCount(
  layout: TilingLayoutNode,
  splitId: string,
  delta: number,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode => {
    const slotCount: number = Math.max(readLeafNodeIds(split).length, 1);
    const current: number = resolvedMasterCount(split);
    const next: number = Math.min(Math.max(current + Math.round(delta), 1), slotCount);
    return next === current ? split : { ...split, masterCount: next };
  });
}

/** Set a split's master-area orientation. */
export function setSplitMasterOrientation(
  layout: TilingLayoutNode,
  splitId: string,
  orientation: TilingMasterOrientation,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode =>
    (split.masterOrientation ?? "left") === orientation
      ? split
      : { ...split, masterOrientation: orientation },
  );
}

/** Cycle a split's master orientation left → top → right → bottom → left. */
export function cycleSplitMasterOrientation(
  layout: TilingLayoutNode,
  splitId: string,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode => {
    const current: TilingMasterOrientation = split.masterOrientation ?? "left";
    const index: number = MASTER_ORIENTATION_RING.indexOf(current);
    const next: TilingMasterOrientation =
      MASTER_ORIENTATION_RING[(index + 1) % MASTER_ORIENTATION_RING.length];
    return { ...split, masterOrientation: next };
  });
}

/**
 * Nudge a split's `ratio` by `delta` (clamped to `[0.05, 0.95]`). In master mode
 * `ratio` is the master-area fraction; in dwindle mode it is the binary split
 * fraction — the same reducer serves both (the absolute `set-split-ratio` /
 * `updateSplitRatio` is the absolute counterpart).
 */
export function adjustSplitRatio(
  layout: TilingLayoutNode,
  splitId: string,
  delta: number,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode => {
    const next: number = clampRatio(split.ratio + delta);
    return next === split.ratio ? split : { ...split, ratio: next };
  });
}

// ───────────────────────────────────────────────────────────────────────────
// Tab groups (tabbed stacking) — group/member reducers
// ───────────────────────────────────────────────────────────────────────────

/**
 * Replace the node whose `id === targetId` (leaf, split, or group) with
 * `replacement`, returning the SAME reference when the id is absent. The generic
 * by-id node rewrite the group reducers use to swap a slot in place (a leaf →
 * group, a group → split chain, …) without touching the rest of the tree.
 */
function replaceNodeById(
  node: TilingLayoutNode,
  targetId: string,
  replacement: TilingLayoutNode,
): TilingLayoutNode {
  if (node.id === targetId) {
    return replacement;
  }
  if (node.kind === "leaf" || node.kind === "group") {
    return node;
  }
  const first: TilingLayoutNode = replaceNodeById(node.first, targetId, replacement);
  const second: TilingLayoutNode = replaceNodeById(node.second, targetId, replacement);
  if (first === node.first && second === node.second) {
    return node;
  }
  return { ...node, first, second };
}

/**
 * Find the group `groupId` and rewrite it via `rewrite`, returning the SAME
 * reference when nothing changes — the find-by-id spine for the active-member
 * reducers (mirrors `rewriteSplitById`).
 */
function rewriteGroupById(
  node: TilingLayoutNode,
  groupId: string,
  rewrite: (group: TilingGroupNode) => TilingLayoutNode,
): TilingLayoutNode {
  if (node.kind === "leaf") {
    return node;
  }
  if (node.kind === "group") {
    return node.id === groupId ? rewrite(node) : node;
  }
  const first: TilingLayoutNode = rewriteGroupById(node.first, groupId, rewrite);
  const second: TilingLayoutNode = rewriteGroupById(node.second, groupId, rewrite);
  if (first === node.first && second === node.second) {
    return node;
  }
  return { ...node, first, second };
}

/**
 * Fold ≥1 leaves into a right-leaning dwindle split chain (the inverse of
 * grouping): `[a]` → `a`; `[a, b]` → `split(a, b)`; `[a, b, c]` →
 * `split(a, split(b, c))`. Used by `ungroupNode` / `removeMemberFromGroup` to
 * explode a group back into the binary tree.
 */
function membersToSplitChain(
  members: ReadonlyArray<TilingLeafNode>,
  idSeed: string,
): TilingLayoutNode {
  const last: TilingLeafNode = members[members.length - 1];
  let chain: TilingLayoutNode = last;
  for (let index = members.length - 2; index >= 0; index -= 1) {
    const head: TilingLeafNode = members[index];
    chain = {
      kind: "split",
      id: `${idSeed}-${head.id}`,
      axis: "horizontal",
      ratio: 0.5,
      first: head,
      second: chain,
    };
  }
  return chain;
}

/** Options for `groupLeaves`: an explicit host/anchor + an explicit group id. */
export interface GroupLeavesOptions {
  /**
   * The pane whose slot the merged group occupies and whose tile is the active
   * tab — the clicked pane for the header Group button, or the resolved host for
   * Alt+G. Defaults to the FIRST resolvable id in `leafIds` when omitted.
   */
  hostLeafId?: string;
  /** Explicit group id; defaults to `group-<hostLeafId>`. */
  groupId?: string;
}

/**
 * The flat, host-first, de-duplicated member order for `groupLeaves`: the host
 * leaf, then (if the host was itself a group member) its group-mates in their
 * existing left-to-right order, then the remaining selection in insertion order
 * with every touched group expanded to its full membership in existing order.
 * Selecting ANY one member of a group therefore pulls in that group's ENTIRE
 * membership.
 */
function flatGroupMemberOrder(
  layout: TilingLayoutNode,
  selectionIds: ReadonlyArray<string>,
  hostLeafId: string,
): ReadonlyArray<string> {
  const ordered: string[] = [];
  const seen: Set<string> = new Set<string>();
  const push = (id: string): void => {
    if (!seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  };
  // A selected id contributes its WHOLE group (existing member order) when it is
  // a group member, else just itself.
  const expand = (id: string): ReadonlyArray<string> => {
    const group: TilingGroupNode | null = findGroupContainingLeaf(layout, id);
    return group != null
      ? group.members.map((member: TilingLeafNode): string => member.id)
      : [id];
  };
  // Host first (then its group-mates, if the host was grouped).
  push(hostLeafId);
  for (const id of expand(hostLeafId)) {
    push(id);
  }
  // Then the rest of the selection in insertion order, each expanded.
  for (const selectionId of selectionIds) {
    if (selectionId === hostLeafId) {
      continue;
    }
    for (const id of expand(selectionId)) {
      push(id);
    }
  }
  return ordered;
}

/**
 * Fold a selection of leaves and/or group members into ONE flat tabbed group
 * occupying the HOST pane's slot. Any existing group the selection touches is
 * DISSOLVED and its full membership folded into the single result — there is
 * never a nested group-within-a-group nor a partial group, and selecting any one
 * member of a group pulls in the whole group (see `flatGroupMemberOrder`). The
 * host pane's tile is the active tab and its slot hosts the merged group; every
 * other involved slot closes and the tree reflows. Returns the layout UNCHANGED
 * when fewer than two distinct resolvable leaves result (a group needs ≥2
 * members) or the host is unresolvable.
 *
 * @remarks
 * The no-op return (same reference) is load-bearing: a caller tells "nothing to
 * group" by the same layout coming back. Pass `options.hostLeafId` to pin which
 * pane keeps the slot and becomes the active tab; otherwise the first
 * resolvable id in `leafIds` is the host. The `group-leaves` command runs this
 * on any panes; the multi-selection's own command (`group-multi-selection`)
 * takes loose panes and whole groups and never merges two groups.
 *
 * @example
 * ```ts
 * import { groupLeaves } from "@n-uf/hypr-tiling/engine";
 *
 * const next = groupLeaves(layout, ["a", "b"], { hostLeafId: "b" });
 * if (next !== layout) {
 *   setLayout(next);
 * }
 * ```
 *
 * @see {@link GroupLeavesOptions} for the host-pinning option.
 */
export function groupLeaves(
  layout: TilingLayoutNode,
  leafIds: ReadonlyArray<string>,
  options?: GroupLeavesOptions,
): TilingLayoutNode {
  // The host (anchor): the explicit option, else the first id that resolves to a
  // real leaf (loose leaf OR a member of an existing group).
  const hostLeafId: string | undefined =
    options?.hostLeafId ??
    leafIds.find((id: string): boolean => findLeafById(layout, id) != null);
  if (hostLeafId == null || findLeafById(layout, hostLeafId) == null) {
    return layout;
  }

  const orderedIds: ReadonlyArray<string> = flatGroupMemberOrder(
    layout,
    leafIds,
    hostLeafId,
  );
  const memberLeaves: ReadonlyArray<TilingLeafNode> = orderedIds
    .map((id: string): TilingLeafNode | null => findLeafById(layout, id))
    .filter((leaf: TilingLeafNode | null): leaf is TilingLeafNode => leaf != null);
  if (memberLeaves.length < 2) {
    return layout;
  }

  // Extract every NON-host member from wherever it sits: a loose leaf collapses
  // its parent split; a group member is pulled from its group (which collapses to
  // a bare leaf when one member is left, or empties). The host stays put so its
  // slot becomes the group's slot — and when the host was itself a group member,
  // removing its (all-pulled-in) group-mates collapses that group down to the
  // bare host leaf at the group's old slot, which then hosts the merged group.
  let working: TilingLayoutNode = layout;
  for (const member of memberLeaves) {
    if (member.id === hostLeafId) {
      continue;
    }
    const extraction: ExtractedLeafResult = extractLeafNode(working, member.id);
    if (extraction.nextNode == null) {
      // Would empty the tree — impossible while the host remains, but guard so
      // the reducer never yields a null layout.
      return layout;
    }
    working = extraction.nextNode;
  }

  const group: TilingGroupNode = {
    kind: "group",
    id: options?.groupId ?? `group-${hostLeafId}`,
    members: memberLeaves.map(asGroupMember),
    activeMemberId: hostLeafId,
  };
  // The host is now a bare leaf at its (or its dissolved group's) slot. Swap it
  // for the merged group. A failed swap (host vanished) aborts losslessly on the
  // ORIGINAL layout rather than returning the members-extracted `working` tree.
  const placed: TilingLayoutNode = replaceNodeById(working, hostLeafId, group);
  if (placed === working) {
    return layout;
  }
  return normalizeStaticAxisFill(placed);
}

/**
 * Explode a group back into a dwindle split chain of its members (the inverse of
 * `groupLeaves`). A 1-member group collapses to the bare leaf. Returns the
 * layout unchanged when `groupId` is absent.
 */
export function ungroupNode(layout: TilingLayoutNode, groupId: string): TilingLayoutNode {
  const group: TilingGroupNode | null = findGroupById(layout, groupId);
  if (group == null) {
    return layout;
  }
  const replacement: TilingLayoutNode = membersToSplitChain(group.members, `ungroup-${groupId}`);
  return normalizeStaticAxisFill(replaceNodeById(layout, groupId, replacement));
}

/**
 * Extract `sourceLeafId` from wherever it sits and insert it as a member of
 * `groupId` (the drag-into-group commit). `insertIndex` is the member slot
 * (0 = before the current first member); omitted or out of range appends.
 * The newly added member becomes active (focus follows the merge). Returns
 * the layout unchanged when the group is absent or the source leaf is
 * already a member of that group.
 */
export function addLeafToGroup(
  layout: TilingLayoutNode,
  groupId: string,
  sourceLeafId: string,
  insertIndex?: number,
): TilingLayoutNode {
  const group: TilingGroupNode | null = findGroupById(layout, groupId);
  if (group == null) {
    return layout;
  }
  if (group.members.some((member: TilingLeafNode): boolean => member.id === sourceLeafId)) {
    return layout;
  }
  const extraction: ExtractedLeafResult = extractLeafNode(layout, sourceLeafId);
  if (extraction.extractedLeaf == null || extraction.nextNode == null) {
    return layout;
  }
  const member: TilingLeafNode = asGroupMember(extraction.extractedLeaf);
  const members: TilingLeafNode[] = group.members.slice();
  const at: number =
    insertIndex == null || !Number.isFinite(insertIndex)
      ? members.length
      : Math.max(0, Math.min(Math.trunc(insertIndex), members.length));
  members.splice(at, 0, member);
  const nextGroup: TilingGroupNode = {
    ...group,
    members,
    activeMemberId: member.id,
  };
  return normalizeStaticAxisFill(replaceNodeById(extraction.nextNode, groupId, nextGroup));
}

/**
 * Drag-to-group commit shared by the built-in group tab strip and a host
 * `groupDropTargetRef` hit (a drag's join, through `tiling-drag-tree.ts`).
 *
 * - The target leaf already sits in a group → {@link addLeafToGroup} inserts
 *   the source at `insertIndex` (appends when omitted) and makes it active
 *   (a no-op, same reference, when the source is already a member).
 * - The target is a loose leaf → a new group occupies that leaf's slot with
 *   members `[target, source]` and the source active (`insertIndex` does not
 *   apply; there is no strip yet).
 * - Either leaf is absent, or the source is the target → the input layout.
 */
export function mergeDraggedLeafIntoTarget(
  layout: TilingLayoutNode,
  sourceLeafId: string,
  targetLeafId: string,
  insertIndex?: number,
): TilingLayoutNode {
  if (sourceLeafId === targetLeafId) {
    return layout;
  }
  const targetGroup: TilingGroupNode | null = findGroupContainingLeaf(layout, targetLeafId);
  if (targetGroup != null) {
    return addLeafToGroup(layout, targetGroup.id, sourceLeafId, insertIndex);
  }
  if (findLeafById(layout, targetLeafId) == null) {
    return layout;
  }
  const extraction: ExtractedLeafResult = extractLeafNode(layout, sourceLeafId);
  if (extraction.extractedLeaf == null || extraction.nextNode == null) {
    return layout;
  }
  const hostLeaf: TilingLeafNode | null = findLeafById(extraction.nextNode, targetLeafId);
  if (hostLeaf == null) {
    return layout;
  }
  const sourceMember: TilingLeafNode = asGroupMember(extraction.extractedLeaf);
  const group: TilingGroupNode = {
    kind: "group",
    id: `group-${targetLeafId}`,
    members: [asGroupMember(hostLeaf), sourceMember],
    activeMemberId: sourceMember.id,
  };
  return normalizeStaticAxisFill(replaceNodeById(extraction.nextNode, targetLeafId, group));
}

// ── Whole-group moves (a dragged tab group) ─────────────────────────────────
//
// A tab group dragged by its title bar or strip moves as one unit: the same
// group node (same id, members, order and active tab) leaves its slot and
// lands in another. These mirror the single-pane movers (`removeLeafTile`,
// `swapLeafTiles`, `insertLeafAdjacent`, `mergeDraggedLeafIntoTarget`) with
// the group as the moved node. A target is named by a leaf id, as the drop
// resolver reports it; a group target is named by its active member.

/** The slot node carrying `leafId`: its group when it is a group member, else the leaf. */
export function slotNodeOfLeaf(
  layout: TilingLayoutNode,
  leafId: string,
): TilingLeafNode | TilingGroupNode | null {
  return findGroupContainingLeaf(layout, leafId) ?? findLeafById(layout, leafId);
}

/**
 * Pull the node `slot` (by reference) out of the tree, collapsing its parent
 * split. `nextNode` is `null` when `slot` was the whole tree, and the input
 * (by reference) when `slot` is not in it (`extracted: false`).
 */
function extractSlotNode(
  node: TilingLayoutNode,
  slot: TilingLayoutNode,
): { nextNode: TilingLayoutNode | null; extracted: boolean } {
  if (node === slot) {
    return { nextNode: null, extracted: true };
  }
  if (node.kind !== "split") {
    return { nextNode: node, extracted: false };
  }
  const first = extractSlotNode(node.first, slot);
  if (first.extracted) {
    return { nextNode: first.nextNode == null ? node.second : { ...node, first: first.nextNode }, extracted: true };
  }
  const second = extractSlotNode(node.second, slot);
  if (second.extracted) {
    return { nextNode: second.nextNode == null ? node.first : { ...node, second: second.nextNode }, extracted: true };
  }
  return { nextNode: node, extracted: false };
}

/**
 * Remove the group `groupId` from the tree and close the gap (the sibling
 * takes its parent's slot) — {@link removeLeafTile} for a whole group.
 * Unchanged when the group is absent or is the whole tree.
 */
export function removeGroupNode(layout: TilingLayoutNode, groupId: string): TilingLayoutNode {
  const group: TilingGroupNode | null = findGroupById(layout, groupId);
  if (group == null) {
    return layout;
  }
  const extraction = extractSlotNode(layout, group);
  if (!extraction.extracted || extraction.nextNode == null) {
    return layout;
  }
  return normalizeStaticAxisFill(extraction.nextNode);
}

/**
 * Exchange the group `groupId` with the slot that carries `targetLeafId` (a
 * leaf, or the group it is a member of): each takes the other's place, both
 * unchanged. Unchanged when either is absent or the target is in the group.
 */
export function swapGroupWithSlot(
  layout: TilingLayoutNode,
  groupId: string,
  targetLeafId: string,
): TilingLayoutNode {
  const group: TilingGroupNode | null = findGroupById(layout, groupId);
  const target: TilingLayoutNode | null = slotNodeOfLeaf(layout, targetLeafId);
  if (group == null || target == null || target === group) {
    return layout;
  }
  const exchange = (node: TilingLayoutNode): TilingLayoutNode => {
    if (node === group) {
      return target;
    }
    if (node === target) {
      return group;
    }
    if (node.kind !== "split") {
      return node;
    }
    return { ...node, first: exchange(node.first), second: exchange(node.second) };
  };
  return exchange(layout);
}

/**
 * Move the group `groupId` beside the slot carrying `targetLeafId`, wrapping
 * them in a new split with the group on the `placement` side —
 * {@link insertLeafAdjacent} for a whole group.
 */
export function insertGroupAdjacent(
  layout: TilingLayoutNode,
  groupId: string,
  targetLeafId: string,
  placement: TilingMovePlacement,
  options?: Partial<TilingInsertionOptions>,
): TilingLayoutNode {
  const group: TilingGroupNode | null = findGroupById(layout, groupId);
  if (group == null || group.members.some((member: TilingLeafNode): boolean => member.id === targetLeafId)) {
    return layout;
  }
  const normalizedOptions: TilingInsertionOptions = normalizedInsertionOptions(options);
  const extraction = extractSlotNode(layout, group);
  if (!extraction.extracted || extraction.nextNode == null) {
    return layout;
  }
  if (!hasSeatBeside(extraction.nextNode, targetLeafId)) {
    return layout;
  }
  const axis: "horizontal" | "vertical" = resolveInsertionAxis(
    extraction.nextNode,
    targetLeafId,
    placement,
    normalizedOptions,
  );
  return normalizeStaticAxisFill(
    insertLeafAroundTarget(
      extraction.nextNode,
      targetLeafId,
      group,
      `split-${groupId}-${targetLeafId}-${placement}`,
      axis,
      placement,
      normalizedOptions.splitRatio,
    ),
  );
}

/**
 * Merge every member of the group `groupId` into the slot carrying
 * `targetLeafId`, in order: into the target's group at `insertIndex` (appended
 * when omitted), or into a new group `[target, ...members]` in a loose target
 * leaf's slot. The dragged group's active tab becomes the target's active tab
 * — {@link mergeDraggedLeafIntoTarget} for a whole group.
 */
export function mergeGroupIntoTarget(
  layout: TilingLayoutNode,
  groupId: string,
  targetLeafId: string,
  insertIndex?: number,
): TilingLayoutNode {
  const group: TilingGroupNode | null = findGroupById(layout, groupId);
  if (group == null || group.members.some((member: TilingLeafNode): boolean => member.id === targetLeafId)) {
    return layout;
  }
  const extraction = extractSlotNode(layout, group);
  if (!extraction.extracted || extraction.nextNode == null) {
    return layout;
  }
  const remaining: TilingLayoutNode = extraction.nextNode;
  const moved: ReadonlyArray<TilingLeafNode> = group.members.map(asGroupMember);
  const targetGroup: TilingGroupNode | null = findGroupContainingLeaf(remaining, targetLeafId);
  if (targetGroup != null) {
    const members: TilingLeafNode[] = targetGroup.members.slice();
    const at: number =
      insertIndex == null || !Number.isFinite(insertIndex)
        ? members.length
        : Math.max(0, Math.min(Math.trunc(insertIndex), members.length));
    members.splice(at, 0, ...moved);
    return normalizeStaticAxisFill(
      replaceNodeById(remaining, targetGroup.id, {
        ...targetGroup,
        members,
        activeMemberId: group.activeMemberId,
      }),
    );
  }
  const hostLeaf: TilingLeafNode | null = findLeafById(remaining, targetLeafId);
  if (hostLeaf == null) {
    return layout;
  }
  return normalizeStaticAxisFill(
    replaceNodeById(remaining, targetLeafId, {
      kind: "group",
      id: `group-${targetLeafId}`,
      members: [asGroupMember(hostLeaf), ...moved],
      activeMemberId: group.activeMemberId,
    }),
  );
}

/**
 * Remove `memberId` from `groupId` and re-seat it as a sibling leaf beside the
 * group's slot. The group collapses to a bare leaf when only one member would
 * remain (a group of one is degenerate). Returns the layout unchanged when the
 * group or member is absent.
 */
export function removeMemberFromGroup(
  layout: TilingLayoutNode,
  groupId: string,
  memberId: string,
): TilingLayoutNode {
  const group: TilingGroupNode | null = findGroupById(layout, groupId);
  if (group == null) {
    return layout;
  }
  const removed: TilingLeafNode | undefined = group.members.find(
    (member: TilingLeafNode): boolean => member.id === memberId,
  );
  if (removed == null) {
    return layout;
  }
  const remaining: ReadonlyArray<TilingLeafNode> = group.members.filter(
    (member: TilingLeafNode): boolean => member.id !== memberId,
  );
  // A group of one: the member was all of it, so it takes the group's slot alone.
  if (remaining.length === 0) {
    return normalizeStaticAxisFill(replaceNodeById(layout, groupId, removed));
  }
  // The group's surviving slot: a bare leaf when one member is left, else the
  // group minus the removed member (active follows if it was the removed one).
  const survivingSlot: TilingLayoutNode =
    remaining.length === 1
      ? remaining[0]
      : {
          ...group,
          members: remaining,
          activeMemberId:
            group.activeMemberId === memberId ? remaining[0].id : group.activeMemberId,
        };
  const replacement: TilingLayoutNode = {
    kind: "split",
    id: `ungroup-member-${memberId}`,
    axis: "horizontal",
    ratio: 0.5,
    first: survivingSlot,
    second: removed,
  };
  return normalizeStaticAxisFill(replaceNodeById(layout, groupId, replacement));
}

/** Activate a specific member tab of a group. Same ref when already active or absent. */
export function setActiveGroupMember(
  layout: TilingLayoutNode,
  groupId: string,
  memberId: string,
): TilingLayoutNode {
  return rewriteGroupById(layout, groupId, (group: TilingGroupNode): TilingLayoutNode => {
    if (group.activeMemberId === memberId) {
      return group;
    }
    if (!group.members.some((member: TilingLeafNode): boolean => member.id === memberId)) {
      return group;
    }
    return { ...group, activeMemberId: memberId };
  });
}

/** Advance the active member tab one step around the member ring (wraparound). */
export function cycleActiveGroupMember(
  layout: TilingLayoutNode,
  groupId: string,
  direction: TilingPaneCycleDirection,
): TilingLayoutNode {
  return rewriteGroupById(layout, groupId, (group: TilingGroupNode): TilingLayoutNode => {
    if (group.members.length < 2) {
      return group;
    }
    const index: number = group.members.findIndex(
      (member: TilingLeafNode): boolean => member.id === group.activeMemberId,
    );
    const step: number = direction === "next" ? 1 : -1;
    const nextIndex: number =
      (index + step + group.members.length) % group.members.length;
    return { ...group, activeMemberId: group.members[nextIndex].id };
  });
}

/**
 * Id of the nearest focusable leaf from `fromLeafId` in the given spatial
 * `direction` (geometric nearest-neighbour over the laid-out rectangles), or
 * `null` when no leaf lies that way. Powers directional keyboard focus.
 *
 * Placement's `neighbor` over the layout in a unit square
 * (`collectNormalizedLeafFootprints`): a candidate's center must lie strictly
 * on the asked side; the score is the center distance along the direction plus
 * a quarter of the distance across it, plus 100 with no overlap across; the
 * lowest wins, ties to the first in reading order. In the unit square the px
 * floors cannot fit, so every split lays out at 0.5 and stored ratios do not
 * steer focus. Panes are keyed by their place in reading order, so a tree that
 * repeats a leaf id searches from its first occurrence and never lands on
 * another occurrence of it.
 */
export function findLeafByDirection(
  layout: TilingLayoutNode,
  fromLeafId: string,
  direction: TilingFocusDirection,
): string | null {
  const footprints: ReadonlyArray<TilingLeafFootprint> = collectNormalizedLeafFootprints(layout);
  const from: number = footprints.findIndex((footprint: TilingLeafFootprint): boolean => footprint.leafId === fromLeafId);
  if (from < 0) {
    return null;
  }
  const rects: Map<number, TilingRect> = new Map<number, TilingRect>();
  footprints.forEach((footprint: TilingLeafFootprint, index: number): void => {
    if (index === from || footprint.leafId !== fromLeafId) {
      rects.set(index, { x: footprint.left, y: footprint.top, width: footprint.width, height: footprint.height });
    }
  });
  const nearest: number | null = neighbor(rects, from, direction);
  return nearest == null ? null : (footprints[nearest]?.leafId ?? null);
}

/**
 * Min-pane constraints for `growLeafToward`. The acquire-space reducer is pure
 * (no DOM), so the caller supplies the container extent ALONG the grow axis plus
 * the gap + per-pane minimum; the reducer decides each pushed divider with
 * placement's `decideSplit` (the decision the layout and the divider drag make)
 * so the shrinking sibling never collapses below its minimum.
 *
 * `containerSizePx` is the extent of the whole tiling viewport along the grow
 * axis (width for left/right, height for up/down). The same value is applied to
 * every matching-axis ancestor on the chain; deeper ancestors occupy less than
 * the full viewport, so this is a deliberate upper-bound approximation that
 * keeps the reducer DOM-free while still guaranteeing a non-zero sibling floor.
 */
export interface TilingGrowConstraints {
  containerSizePx: number;
  gapPx: number;
  minPaneSizePx: number;
  /**
   * Extent (CSS px) of the viewport along the axis PERPENDICULAR to the grow /
   * annex axis (height for left/right, width for up/down). Consumed only by the
   * directional-annex off-axis re-seed (`reseedEvicted`) to size the perpendicular
   * re-accommodation band + decide min-size feasibility (the L3 spill trigger).
   * Undefined → falls back to `containerSizePx` (the square-container upper-bound
   * approximation `growLeafToward` already documents). `growLeafToward` ignores
   * this field.
   */
  crossSizePx?: number;
}

/**
 * Number of leaves that stack ALONG `axis` within a subtree — i.e. how many
 * per-pane minimums must fit side-by-side along that axis. A split on the SAME
 * axis lays its children out along the axis → the counts SUM; a split on the
 * CROSS axis stacks children perpendicular to the axis (each spans the full axis
 * extent) → the count is the MAX of the children. A leaf is `1`.
 *
 * This is the leaf-count factor behind "bounded by the sum of sibling
 * minimums": the sibling subtree's minimum axis extent is
 * `axisStackedLeafCount(sibling, axis) * minPaneSizePx` (every pane at its
 * minimum, no gutters). A group counts as one pane; a master split counts
 * through its slots.
 */
export function axisStackedLeafCount(node: TilingLayoutNode, axis: TilingSplitAxis): number {
  if (node.kind !== "split") {
    return 1;
  }
  const first: number = axisStackedLeafCount(node.first, axis);
  const second: number = axisStackedLeafCount(node.second, axis);
  return node.axis === axis ? first + second : Math.max(first, second);
}

/**
 * A ratio toward `target` that keeps both sides at or above `minPaneSizePx`, as placement decides a split whose
 * sides each need that much (the 5 % net on): `decideSplit` in a container of `containerSizePx` with `gapPx` between
 * the sides. Where both minimums don't fit, the room is shared in proportion to them.
 */
function minClampedRatio(target: number, containerSizePx: number, gapPx: number, minPaneSizePx: number): number {
  const need: number = Math.max(0, minPaneSizePx);
  return decideSplit(containerSizePx, gapPx, storedRatio(target), { need }, { need }).ratio;
}

interface GrowRewriteResult {
  node: TilingLayoutNode;
  containsLeaf: boolean;
}

/**
 * Grow `leafId` to claim the MAXIMUM available space toward `direction`.
 *
 * Walks the ancestor split chain from the leaf to the root. For every ancestor
 * split whose `axis` matches the direction (horizontal for left/right, vertical
 * for up/down) AND where growing in `direction` means enlarging the side the
 * pane sits on, the split's `ratio` is pushed toward the limit so the pane
 * absorbs space, with the shrinking sibling subtree held at its minimum
 * (sibling minimum = its along-axis leaf count × minPaneSizePx)
 * — siblings shrink to minimum, never collapse to zero. Cascading across ALL
 * matching-axis ancestors grows the pane to the layout edge in that direction
 * (bounded by the sum of sibling minimums).
 *
 * Side-to-direction mapping (ratio is the FIRST child's fraction):
 * - `"right"` / `"down"` → the FIRST side grows (push ratio → bounded max).
 * - `"left"` / `"up"` → the SECOND side grows (push ratio → bounded min).
 *
 * Non-matching-axis ancestors are untouched. Unknown id, or no matching-axis
 * ancestor with room, returns the layout unchanged (pure; input never mutated).
 */
export function growLeafToward(
  layout: TilingLayoutNode,
  leafId: string,
  direction: TilingFocusDirection,
  minConstraints: TilingGrowConstraints,
): TilingLayoutNode {
  if (findLeafById(layout, leafId) == null) {
    return layout;
  }

  const matchingAxis: TilingSplitAxis =
    direction === "left" || direction === "right" ? "horizontal" : "vertical";
  const firstSideGrows: boolean = direction === "right" || direction === "down";
  const availableSizePx: number = Math.max(minConstraints.containerSizePx - minConstraints.gapPx, 1);

  // Target ratio for "sibling pinned at its aggregate minimum, growing side takes
  // the rest", then placement's decision with the single-pane minimum on both
  // sides ({@link minClampedRatio}) keeps BOTH the growing pane and its immediate
  // neighbor at/above `minPaneSizePx` and inside the 5 % net.
  const pushedRatio = (siblingSubtree: TilingLayoutNode, growingSideIsFirst: boolean): number => {
    // The sibling's need under the grow reducer's own floors (every pane `minPaneSizePx`, no gutters).
    const siblingMinPx: number = axisStackedLeafCount(siblingSubtree, matchingAxis) * minConstraints.minPaneSizePx;
    const siblingFraction: number = siblingMinPx / availableSizePx;
    const targetRatio: number = growingSideIsFirst ? 1 - siblingFraction : siblingFraction;
    return minClampedRatio(
      targetRatio,
      minConstraints.containerSizePx,
      minConstraints.gapPx,
      minConstraints.minPaneSizePx,
    );
  };

  const rewrite = (node: TilingLayoutNode): GrowRewriteResult => {
    if (node.kind === "leaf") {
      return { node, containsLeaf: node.id === leafId };
    }

    if (node.kind === "group") {
      // A group is one slot keyed by its active member; it has no internal split
      // ratio to push, so it is a terminal of the grow walk like a leaf.
      return { node, containsLeaf: node.activeMemberId === leafId };
    }

    const firstResult: GrowRewriteResult = rewrite(node.first);
    if (firstResult.containsLeaf) {
      let next: TilingSplitNode = { ...node, first: firstResult.node };
      if (node.axis === matchingAxis && firstSideGrows) {
        next = { ...next, ratio: pushedRatio(node.second, true) };
      }
      return { node: next, containsLeaf: true };
    }

    const secondResult: GrowRewriteResult = rewrite(node.second);
    if (secondResult.containsLeaf) {
      let next: TilingSplitNode = { ...node, second: secondResult.node };
      if (node.axis === matchingAxis && !firstSideGrows) {
        next = { ...next, ratio: pushedRatio(node.first, false) };
      }
      return { node: next, containsLeaf: true };
    }

    return { node, containsLeaf: false };
  };

  return rewrite(layout).node;
}

/** The split axis a direction distributes along (horizontal for left/right). */
function directionAxis(direction: TilingFocusDirection): TilingSplitAxis {
  return direction === "left" || direction === "right" ? "horizontal" : "vertical";
}

/**
 * The placement opposite the annex direction — where evicted panes re-seed (the
 * complementary region). `right → left`, `left → right`, `down → top`,
 * `up → bottom`. (Direction uses `up`/`down`; placement uses `top`/`bottom`.)
 */
function complementaryPlacement(direction: TilingFocusDirection): TilingMovePlacement {
  switch (direction) {
    case "right":
      return "left";
    case "left":
      return "right";
    case "down":
      return "top";
    case "up":
      return "bottom";
  }
}

/** The axis perpendicular to `axis` — the off-axis the annex re-seed relocates into. */
function perpendicularAxis(axis: TilingSplitAxis): TilingSplitAxis {
  return axis === "horizontal" ? "vertical" : "horizontal";
}

/** The "after" (second-slot) placement along an axis: `bottom` for vertical, `right` for horizontal. */
function afterPlacementForAxis(axis: TilingSplitAxis): TilingMovePlacement {
  return axis === "vertical" ? "bottom" : "right";
}

/** The "before" (first-slot) placement along an axis: `top` for vertical, `left` for horizontal. */
function beforePlacementForAxis(axis: TilingSplitAxis): TilingMovePlacement {
  return axis === "vertical" ? "top" : "left";
}

/** True when a slot node (leaf or group) is the slot identified by `repId` (a leaf id or a group's member id). */
function slotMatchesRepId(node: TilingLayoutNode, repId: string): boolean {
  if (node.kind === "leaf") {
    return node.id === repId;
  }
  if (node.kind === "group") {
    return node.members.some((member: TilingLeafNode): boolean => member.id === repId);
  }
  return false;
}

interface ExtractedSlotResult {
  nextNode: TilingLayoutNode | null;
  extracted: TilingLayoutNode | null;
}

/**
 * Extract a whole SLOT (a bare leaf OR an entire group) identified by `repId`,
 * collapsing its now-single-child parent split exactly as `extractLeafNode` does
 * for a leaf. Unlike `extractLeafNode` (which removes a single MEMBER from a
 * group, shrinking it), this treats a group as ATOMIC — the group rides out as
 * one unit. This is the group-aware extraction the annex eviction uses so that
 * annexing toward a group relocates the whole group instead of dissolving it.
 */
function extractSlot(node: TilingLayoutNode, repId: string): ExtractedSlotResult {
  if (node.kind === "leaf" || node.kind === "group") {
    return slotMatchesRepId(node, repId)
      ? { nextNode: null, extracted: node }
      : { nextNode: node, extracted: null };
  }

  const firstExtraction: ExtractedSlotResult = extractSlot(node.first, repId);
  if (firstExtraction.extracted != null) {
    return {
      nextNode:
        firstExtraction.nextNode == null
          ? node.second
          : { ...node, first: firstExtraction.nextNode },
      extracted: firstExtraction.extracted,
    };
  }

  const secondExtraction: ExtractedSlotResult = extractSlot(node.second, repId);
  if (secondExtraction.extracted != null) {
    return {
      nextNode:
        secondExtraction.nextNode == null
          ? node.first
          : { ...node, second: secondExtraction.nextNode },
      extracted: secondExtraction.extracted,
    };
  }

  return { nextNode: node, extracted: null };
}

/** The whole slot node (leaf or group) identified by `repId`, or `null` if absent. */
function findSlotByRepId(node: TilingLayoutNode, repId: string): TilingLayoutNode | null {
  if (node.kind === "leaf" || node.kind === "group") {
    return slotMatchesRepId(node, repId) ? node : null;
  }
  return findSlotByRepId(node.first, repId) ?? findSlotByRepId(node.second, repId);
}

/** Remove a whole slot (leaf or group) by rep id and gap-close; unchanged ref when absent / root. */
function removeSlotByRepId(layout: TilingLayoutNode, repId: string): TilingLayoutNode {
  const extraction: ExtractedSlotResult = extractSlot(layout, repId);
  if (extraction.extracted == null || extraction.nextNode == null) {
    return layout;
  }
  return normalizeStaticAxisFill(extraction.nextNode);
}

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
 * opposite end of the same band (the corrected behavior — see
 * `_agent/annex-reaccommodation-ladder-design.md`). Stops at the first
 * satisfiable rung:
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
