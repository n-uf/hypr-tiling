import {
  collectLeafFootprints,
  type TilingLeafFootprint,
} from "../leaf-geometry";
import { splitAxisDimension } from "../pane-sizing";
import { demoteAlongAxisStatic } from "../state";
import type {
  TilingDimension,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingSplitAxis,
  TilingTileSizingSource,
} from "../types";
import { measureLayoutFillSlackPx } from "./geometry";
import { LAYOUT_FILL_SLACK_TOLERANCE_PX } from "./types";

/**
 * Rule 4: a pin under 1 px (along the split, or across it on a pane that isn't collapsed) carries nothing worth
 * keeping and draws a pane under 1 px, so it goes, at any size. Returns the child without it, or null.
 */
function dropSubPixelPins(child: TilingLayoutNode, axis: TilingSplitAxis): TilingLayoutNode | null {
  const crossAxis: TilingSplitAxis = axis === "horizontal" ? "vertical" : "horizontal";
  const subPixel = (along: TilingSplitAxis): boolean => {
    const dimension: TilingDimension = splitAxisDimension(along);
    const pinPx: number | undefined = dimension === "width" ? child.sizing?.widthPx : child.sizing?.heightPx;
    return child.sizing?.[dimension] === "static" && pinPx != null && Number.isFinite(pinPx) && pinPx > 0 && pinPx < 1;
  };
  if (subPixel(axis)) {
    return demoteAlongAxisStatic(child, axis);
  }
  if (!(child.kind === "leaf" && child.collapsed === true) && subPixel(crossAxis)) {
    return demoteAlongAxisStatic(child, crossAxis);
  }
  return null;
}

/**
 * The size-free settle: rule 4 ({@link dropSubPixelPins}) on every child of a binary split, the same reference where
 * nothing goes. With two pinned siblings neither of which is collapsed (`normalizeStaticAxisFill`) it is the only way
 * the repair drops a pin: how far
 * a pin gives way at a size is placement's decision, made again at every size, so no pin or collapse is lost to a size.
 * A master split's subtree is not drawn by its splits, so it is left as it is.
 */
export function settleSubPixelPins(node: TilingLayoutNode): TilingLayoutNode {
  if (node.kind !== "split" || node.layoutMode === "master") {
    return node;
  }
  const settle = (child: TilingLayoutNode): TilingLayoutNode => {
    let current: TilingLayoutNode = child;
    for (let dropped = dropSubPixelPins(current, node.axis); dropped != null; dropped = dropSubPixelPins(current, node.axis)) {
      current = dropped;
    }
    return settleSubPixelPins(current);
  };
  const first: TilingLayoutNode = settle(node.first);
  const second: TilingLayoutNode = settle(node.second);
  return first === node.first && second === node.second ? node : { ...node, first, second };
}

const GEOMETRY_OVERLAP_EPS_PX: number = 0.5;
/**
 * A pane narrower than this is zero-area: 1 px, less a float tolerance, so a pane placement lands at a 1 px floor
 * (which can come out a hair under 1 after the ratio round trip) is not taken for an empty slot.
 */
const GEOMETRY_ZERO_AREA_EPS_PX: number = 1 - 1e-6;

function footprintsOverlap(
  a: TilingLeafFootprint,
  b: TilingLeafFootprint,
): boolean {
  const aRight: number = a.left + a.width;
  const aBottom: number = a.top + a.height;
  const bRight: number = b.left + b.width;
  const bBottom: number = b.top + b.height;
  const overlapW: number =
    Math.min(aRight, bRight) - Math.max(a.left, b.left);
  const overlapH: number =
    Math.min(aBottom, bBottom) - Math.max(a.top, b.top);
  return overlapW > GEOMETRY_OVERLAP_EPS_PX && overlapH > GEOMETRY_OVERLAP_EPS_PX;
}

export function assessGeometryIntegrity(
  node: TilingLayoutNode,
  widthPx: number,
  heightPx: number,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): {
  hasZeroAreaLeaf: boolean;
  hasOverlappingLeaves: boolean;
  hasFillSlack: boolean;
} {
  if (widthPx <= 1 || heightPx <= 1) {
    return {
      hasZeroAreaLeaf: false,
      hasOverlappingLeaves: false,
      hasFillSlack: false,
    };
  }
  const footprints: ReadonlyArray<TilingLeafFootprint> = collectLeafFootprints(
    node,
    0,
    0,
    widthPx,
    heightPx,
    config,
    tiles,
  );
  let hasZeroAreaLeaf: boolean = false;
  for (const footprint of footprints) {
    if (
      footprint.width < GEOMETRY_ZERO_AREA_EPS_PX ||
      footprint.height < GEOMETRY_ZERO_AREA_EPS_PX
    ) {
      hasZeroAreaLeaf = true;
      break;
    }
  }
  let hasOverlappingLeaves: boolean = false;
  for (let i = 0; i < footprints.length && !hasOverlappingLeaves; i += 1) {
    const a: TilingLeafFootprint = footprints[i]!;
    if (a.width < GEOMETRY_ZERO_AREA_EPS_PX || a.height < GEOMETRY_ZERO_AREA_EPS_PX) {
      continue;
    }
    for (let j = i + 1; j < footprints.length; j += 1) {
      const b: TilingLeafFootprint = footprints[j]!;
      if (
        b.width < GEOMETRY_ZERO_AREA_EPS_PX ||
        b.height < GEOMETRY_ZERO_AREA_EPS_PX
      ) {
        continue;
      }
      if (footprintsOverlap(a, b)) {
        hasOverlappingLeaves = true;
        break;
      }
    }
  }
  const slackPx: number = measureLayoutFillSlackPx(node, {
    containerWidthPx: widthPx,
    containerHeightPx: heightPx,
    config,
    ...(tiles != null ? { tiles } : {}),
  });
  return {
    hasZeroAreaLeaf,
    hasOverlappingLeaves,
    hasFillSlack: slackPx >= LAYOUT_FILL_SLACK_TOLERANCE_PX,
  };
}
