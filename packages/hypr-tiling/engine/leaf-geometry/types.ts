import type { SplitGeometry, SplitSide } from "@n-uf/placement/tiling";
import type { TilingMasterOrientation, TilingPaneFootprint, TilingSplitNode } from "../types";

/** @internal */
export interface TilingLeafFootprint extends TilingPaneFootprint {
  leafId: string;
}

/** A pane of the mapped split tree: its slot's place in reading order. @internal */
export type TilingPaneKey = number;

/** Resolved master/stack parameters for a `layoutMode: "master"` split. @internal */
export interface MasterStackParams {
  /** Number of slots in the master area, clamped to `[1, slotCount]`. */
  count: number;
  orientation: TilingMasterOrientation;
  /** Master-area fraction along the orientation's primary axis, clamped `[0.05, 0.95]`. */
  ratio: number;
}

/**
 * A slot box as CSS lengths: `left` / `width` resolve against the container's
 * width, `top` / `height` against its height. @internal
 */
export interface TilingCssFootprint {
  left: string;
  top: string;
  width: string;
  height: string;
}

/**
 * A rect in CSS px: `x` / `y` are its top-left corner in the container's coordinates.
 */
export interface TilingRect {
  /** Left edge, CSS px */
  x: number;
  /** Top edge, CSS px */
  y: number;
  /** CSS px, never negative */
  width: number;
  /** CSS px, never negative */
  height: number;
}

/** A split as laid out: its box and the ratio in effect (see {@link resolveLayoutGeometry}). */
export interface TilingSplitGeometry {
  /** The box the split divides */
  rect: TilingRect;
  /**
   * The ratio in effect: where a binary split's boundary sits (the middle of the gutter) as a share of its extent, as
   * placement decided it (the stored ratio within its sides' needs, a squeeze in proportion to them, or where a pinned
   * or kept side puts it); a master split's master-area share of its extent less one gap
   */
  ratio: number;
}

/** The px geometry of a layout tree in a container (see {@link resolveLayoutGeometry}). */
export interface TilingLayoutGeometry {
  /** Each shown leaf's rect, keyed by leaf id (a group: its active member's), in reading order */
  leaves: ReadonlyMap<string, TilingRect>;
  /** Each laid-out split's box and the ratio in effect, keyed by split id (unique ids: a repeated id keeps the last) */
  splits: ReadonlyMap<string, TilingSplitGeometry>;
}

/**
 * One binary split of a layout as placement decided it: its geometry (box, ratio in effect, step, needs) and its two
 * sides as `decideSplit` reads them. @internal
 */
export interface TilingSplitDecisionInputs {
  readonly split: TilingSplitNode;
  readonly geometry: SplitGeometry;
  readonly a: SplitSide;
  readonly b: SplitSide;
}
