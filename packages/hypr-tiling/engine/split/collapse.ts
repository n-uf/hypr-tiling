import type {
  TilingDimension,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneCollapsedChangeEvent,
  TilingPaneSizing,
  TilingSplitAxis,
} from "../types";
import {
  collapseLeafNode,
  expandLeafNode,
  yieldsBeside,
} from "./internal-collapse";
import { findLeafById } from "./queries";
import { normalizeStaticAxisFill } from "./sizing";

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
