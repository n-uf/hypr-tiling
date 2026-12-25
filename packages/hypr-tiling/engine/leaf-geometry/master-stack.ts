import { masterCount, masterRatio, masterStack } from "@n-uf/placement/tiling";
import type { TilingLayoutConfig, TilingLayoutNode, TilingPaneFootprint, TilingSplitNode } from "../types";
import { collectLeafFootprints, footprintsByLeafId } from "./footprints";
import type { MasterStackParams, TilingCssFootprint, TilingLeafFootprint } from "./types";

// ============================================================================
// Master / stack
// ============================================================================

/**
 * The ordered list of master/stack SLOTS under a subtree — the descendant
 * non-split nodes (leaves and groups) in reading order. Nested split structure
 * is flattened: a `layoutMode: "master"` split lays its descendant slots out as
 * a FLAT list (the Hyprland master layout is a flat window list, not a tree).
 * The binary structure still defines slot membership + order + identity and the
 * reducers still operate on it.
 * @internal
 */
export function collectMasterSlots(node: TilingLayoutNode): ReadonlyArray<TilingLayoutNode> {
  if (node.kind === "leaf" || node.kind === "group") {
    return [node];
  }
  return [...collectMasterSlots(node.first), ...collectMasterSlots(node.second)];
}

/**
 * The representative leaf id of a slot — the id its single footprint is keyed by
 * (and the id the renderer focuses / hit-tests). A leaf is itself; a group
 * resolves to its active member id; a split slot (never produced: slots are
 * flattened to non-splits) falls back to its first descendant leaf.
 * @internal
 */
export function slotRepresentativeLeafId(node: TilingLayoutNode): string {
  if (node.kind === "leaf") {
    return node.id;
  }
  if (node.kind === "group") {
    return node.activeMemberId;
  }
  return slotRepresentativeLeafId(node.first);
}

/**
 * Resolve a master split's parameters by placement's own master clamps: the
 * count rounded and kept within `[1, slotCount]` (NaN is 1, `masterCount`), the
 * ratio clamped to `[0.05, 0.95]` (not finite: 0.5, `masterRatio`), so the
 * params agree with the master layout `layoutSplitTree` draws. @internal
 */
export function resolveMasterParams(node: TilingSplitNode, slotCount: number): MasterStackParams {
  return {
    count: masterCount(node.masterCount, slotCount),
    orientation: node.masterOrientation ?? "left",
    ratio: masterRatio(node.ratio),
  };
}

/**
 * Master/stack geometry: placement's `masterStack`
 * over the ordered `slots` — `params.count` master tiles in a master area of
 * `params.ratio` of the extent less one gap (`config.gapPx`, never the handle),
 * the rest in a stack, each area divided equally with gaps. Left and right make
 * the areas columns, top and bottom rows; right and bottom put the stack first.
 * With no stack all slots fill the container. Each slot then resolves its own
 * footprint (a group shows its active member). `masterStack` re-normalises
 * `params` itself: the count is rounded and kept within `[1, slotCount]` (NaN
 * is 1) and the ratio clamped to `[0.05, 0.95]` (not finite: 0.5), so params
 * from `resolveMasterParams` pass through unchanged.
 * @internal
 */
export function resolveMasterStackFootprints(
  slots: ReadonlyArray<TilingLayoutNode>,
  left: number,
  top: number,
  width: number,
  height: number,
  config: TilingLayoutConfig,
  params: MasterStackParams,
): ReadonlyArray<TilingLeafFootprint> {
  const rects = masterStack(
    slots.map((_slot: TilingLayoutNode, index: number): number => index),
    { x: left, y: top, width, height },
    { gap: config.gapPx, ratio: params.ratio, count: params.count, side: params.orientation },
  );
  return [...rects].flatMap(([index, rect]): ReadonlyArray<TilingLeafFootprint> =>
    collectLeafFootprints(slots[index] as TilingLayoutNode, rect.x, rect.y, rect.width, rect.height, config),
  );
}

// Probe sizes for `resolveMasterStackCssFootprints`: large enough that no
// `Math.max(0, …)` clamp in the resolver is reached.
const CSS_PROBE_BASE_PX: number = 10_000;
const CSS_PROBE_STEP_PX: number = 10_000;
const CSS_PROBE_CHECK_PX: number = 37_000;

function cssLength(perPx: number, offsetPx: number): string {
  const percent: number = Math.round(perPx * 100 * 1e4) / 1e4;
  const px: number = Math.round(offsetPx * 1e3) / 1e3;
  if (percent === 0) {
    return `${px}px`;
  }
  if (px === 0) {
    return `${percent}%`;
  }
  return `calc(${percent}% ${px < 0 ? "-" : "+"} ${Math.abs(px)}px)`;
}

/**
 * Master/stack slot boxes as CSS lengths, for a container that has no measured
 * size yet (server render, hydration). Each edge `resolveMasterStackFootprints`
 * returns is linear in one container dimension (`a * size + b`), so
 * `calc(a * 100% + b px)` lands on the same box once the container has a size:
 * a prerendered master layout paints at its real geometry and does not move
 * when it is measured. Keyed by slot representative leaf id, like the px
 * footprints. Null when a box is not linear in the container size (the
 * resolver has no such case today; this keeps a future floor from producing
 * wrong CSS).
 * @internal
 */
export function resolveMasterStackCssFootprints(
  slots: ReadonlyArray<TilingLayoutNode>,
  config: TilingLayoutConfig,
  params: MasterStackParams,
): ReadonlyMap<string, TilingCssFootprint> | null {
  const resolveAt = (widthPx: number, heightPx: number): ReadonlyMap<string, TilingPaneFootprint> =>
    footprintsByLeafId(resolveMasterStackFootprints(slots, 0, 0, widthPx, heightPx, config, params));
  const base: number = CSS_PROBE_BASE_PX;
  const step: number = CSS_PROBE_STEP_PX;
  const check: number = CSS_PROBE_CHECK_PX;
  const atBase = resolveAt(base, base);
  const wider = resolveAt(base + step, base);
  const taller = resolveAt(base, base + step);
  const atCheck = resolveAt(check, check);
  const result: Map<string, TilingCssFootprint> = new Map<string, TilingCssFootprint>();
  for (const [leafId, box] of atBase) {
    const boxWider: TilingPaneFootprint | undefined = wider.get(leafId);
    const boxTaller: TilingPaneFootprint | undefined = taller.get(leafId);
    const boxCheck: TilingPaneFootprint | undefined = atCheck.get(leafId);
    if (boxWider == null || boxTaller == null || boxCheck == null) {
      return null;
    }
    const edge = (key: keyof TilingPaneFootprint, alongWidth: boolean): string | null => {
      const grown: TilingPaneFootprint = alongWidth ? boxWider : boxTaller;
      const crossGrown: TilingPaneFootprint = alongWidth ? boxTaller : boxWider;
      if (Math.abs(crossGrown[key] - box[key]) > 0.001) {
        return null; // depends on the other dimension
      }
      const slope: number = (grown[key] - box[key]) / step;
      const offset: number = box[key] - slope * base;
      if (Math.abs(slope * check + offset - boxCheck[key]) > 0.001) {
        return null; // not linear
      }
      return cssLength(slope, offset);
    };
    const left: string | null = edge("left", true);
    const width: string | null = edge("width", true);
    const top: string | null = edge("top", false);
    const height: string | null = edge("height", false);
    if (left == null || width == null || top == null || height == null) {
      return null;
    }
    result.set(leafId, { left, top, width, height });
  }
  return result;
}
