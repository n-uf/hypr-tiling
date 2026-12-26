/**
 * Canonical single-source leaf geometry — the ONE pass that resolves where every
 * pane sits, for rendering, hit-testing, footprints, overlays, candidate
 * derivation and directional focus.
 *
 * The arithmetic is `@n-uf/placement/tiling`'s split tree (`layoutSplitTree`,
 * `masterStack`). This module is the adapter: it maps a `TilingLayoutNode` onto
 * placement's `Split` and answers placement's per-split questions from the
 * tree's own data.
 *
 * - A pane is a slot (a leaf, or a group shown by its active member), keyed by
 *   its place in reading order, so a tree that repeats a leaf id keeps every
 *   occurrence. A split carries an id (its place in reading order, mapped back
 *   to its own id in the results), its axis (`horizontal` → `"x"`), ratio and
 *   own gap. A master split carries its count and side and NO gap: the master
 *   arrangement reads the layout's gap only.
 * - `fixed`: a child's px pin along the split (`pinPx`), kept for a collapsed
 *   leaf (its title bar). Placement decides what it gets: a kept length is
 *   exact, a pin gives way as far as its sibling needs. A static child with no
 *   usable pin reports none, so the split is decided by its ratio.
 * - `fixedAcross`: a child's px pin across the split; placement cuts it to the
 *   cross extent.
 * - `floor`: each node's own floor. A pane (a leaf, a group, a master split):
 *   its resize floor by `resolveAlongAxisFloor`'s precedence, at least 1 px; a
 *   "chrome" floor takes the 5–95% net off. A split: none, with the net off:
 *   placement adds the need of what it holds.
 *
 * Callbacks answer by pane key and split id, never by object identity: a drop
 * judged by placement copies nodes and makes splits with no id (a new split has
 * no sizing and no floors of its own).
 */
export * from "./leaf-geometry/types";
export {
  buildPlacementSplit,
  fixedAlong,
  mapLayoutToSplit,
  sizingSplitOptions,
  splitSidesOf,
  storedRatio,
} from "./leaf-geometry/split-tree";
export * from "./leaf-geometry/footprints";
export * from "./leaf-geometry/master-stack";
export * from "./leaf-geometry/resolve";
