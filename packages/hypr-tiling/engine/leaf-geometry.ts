/**
 * Canonical single-source leaf geometry — the ONE pass that resolves where every
 * pane sits, for rendering, hit-testing, footprints, overlays, candidate
 * derivation and directional focus.
 *
 * The arithmetic is `@n-uf/placement/tiling`'s split tree (`layoutSplitTree`,
 * `masterStack`); the implementation lives by area under `./leaf-geometry/`.
 */
export * from "./leaf-geometry/types";
export {
  fixedAlong,
  mapLayoutToSplit,
  sizingSplitOptions,
  splitSidesOf,
  storedRatio,
} from "./leaf-geometry/split-tree";
export * from "./leaf-geometry/footprints";
export * from "./leaf-geometry/master-stack";
export * from "./leaf-geometry/resolve";
