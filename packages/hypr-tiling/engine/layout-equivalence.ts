import { masterStack } from "@n-uf/placement/tiling";
import {
  collectMasterSlots,
  resolveLeafRects,
  resolveMasterParams,
  storedRatio,
  type TilingRect,
} from "./leaf-geometry";
import { positivePx } from "./least-size";
import { isStaticInDimension, resolveSizingMode } from "./pane-sizing";
import type {
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMasterOrientation,
  TilingPaneSizing,
  TilingTileSizingSource,
} from "./types";

const DEFAULT_EQUIVALENCE_LAYOUT_CONFIG: TilingLayoutConfig = {
  gapPx: 6,
  minPaneSizePx: 96,
  handleSizePx: 4,
};

const DEFAULT_EQUIVALENCE_TOLERANCE_PX: number = 2;
const DEFAULT_UNIT_RATIO_TOLERANCE: number = 0.002;
const MIN_DERIVED_RATIO_TOLERANCE: number = 1e-4;
const MAX_DERIVED_RATIO_TOLERANCE: number = 0.01;
const KEY_SEP: string = "\u001f";

/** Options for {@link layoutsEquivalent}. */
export interface TilingLayoutEquivalenceOptions {
  /**
   * Optional container dimensions (CSS px) at which drawn leaf rects are
   * compared. Degenerate (`<= 1` or non-finite) values are ignored; semantic
   * state and unclamped unit-box ratios are still checked.
   */
  readonly container?: { readonly width: number; readonly height: number };
  /**
   * Layout geometry config for drawn-rect comparison (used when `container` is
   * finite with `width > 1 && height > 1`). Defaults to
   * `{ gapPx: 6, minPaneSizePx: 96, handleSizePx: 4 }`.
   */
  readonly config?: TilingLayoutConfig;
  /**
   * Maximum allowed difference in CSS px on each edge (`x`, `y`, `width`,
   * `height`) of every shown pane, static pin extents, and tree-stored
   * `minBBoxPx`. Values `<= 0` require an exact match (`0`). Default: `2`.
   */
  readonly tolerancePx?: number;
  /**
   * Maximum allowed difference on each edge (`x`, `y`, `width`, `height`) of
   * every shown pane in the unclamped `[0, 1] × [0, 1]` unit-box ratio layout.
   * Default: `0` when `tolerancePx <= 0`, else
   * `clamp(tolerancePx / Math.max(container.width, container.height), 1e-4, 0.01)`
   * when `container` is finite `> 1 × > 1`, or `0.002` otherwise.
   */
  readonly ratioTolerance?: number;
  /**
   * Optional live per-tile minimum/maximum bounding boxes forwarded to
   * `resolveLeafRects` when `container` is non-degenerate.
   */
  readonly tiles?: TilingTileSizingSource;
}

interface GroupSummary {
  readonly memberTileIds: ReadonlyArray<string>;
  readonly activeTileId: string | null;
  readonly sizing: TilingPaneSizing | undefined;
}

interface SplitSemanticSummary {
  readonly hasStaticSizing: boolean;
  readonly sizing: TilingPaneSizing | undefined;
  readonly isMaster: boolean;
  readonly masterCount: number | undefined;
  readonly masterOrientation: TilingMasterOrientation | undefined;
}

interface TreeSummary {
  readonly leavesByTileId: Map<string, TilingLeafNode[]>;
  readonly leafIdToTileId: Map<string, string>;
  readonly groupsByKey: Map<string, GroupSummary[]>;
  readonly splitsByLeafSetKey: Map<string, SplitSemanticSummary>;
}

function optionalPositivePxEquivalent(
  a: number | undefined,
  b: number | undefined,
  tolerancePx: number,
): boolean {
  const aPx: number | undefined = positivePx(a);
  const bPx: number | undefined = positivePx(b);
  if (aPx == null || bPx == null) {
    return aPx === bPx;
  }
  return Math.abs(aPx - bPx) <= tolerancePx;
}

function paneSizingEquivalent(
  a: TilingPaneSizing | undefined,
  b: TilingPaneSizing | undefined,
  tolerancePx: number,
): boolean {
  const aWidthMode = resolveSizingMode(a, "width");
  const bWidthMode = resolveSizingMode(b, "width");
  if (aWidthMode !== bWidthMode) {
    return false;
  }
  const aHeightMode = resolveSizingMode(a, "height");
  const bHeightMode = resolveSizingMode(b, "height");
  if (aHeightMode !== bHeightMode) {
    return false;
  }
  if (aWidthMode === "static" && !optionalPositivePxEquivalent(a?.widthPx, b?.widthPx, tolerancePx)) {
    return false;
  }
  if (aHeightMode === "static" && !optionalPositivePxEquivalent(a?.heightPx, b?.heightPx, tolerancePx)) {
    return false;
  }
  return true;
}

function leafSemanticEquivalent(
  a: TilingLeafNode,
  b: TilingLeafNode,
  tolerancePx: number,
): boolean {
  const aCollapsed: boolean = a.collapsed === true;
  const bCollapsed: boolean = b.collapsed === true;
  if (aCollapsed !== bCollapsed) {
    return false;
  }
  if (aCollapsed) {
    if (a.collapsedDimension !== b.collapsedDimension) {
      return false;
    }
    if (!paneSizingEquivalent(a.collapsedRestore, b.collapsedRestore, tolerancePx)) {
      return false;
    }
  }
  if (!paneSizingEquivalent(a.sizing, b.sizing, tolerancePx)) {
    return false;
  }
  if (a.resizeFloor !== b.resizeFloor) {
    return false;
  }
  if (
    !optionalPositivePxEquivalent(a.minBBoxPx?.widthPx, b.minBBoxPx?.widthPx, tolerancePx) ||
    !optionalPositivePxEquivalent(a.minBBoxPx?.heightPx, b.minBBoxPx?.heightPx, tolerancePx)
  ) {
    return false;
  }
  return true;
}

function pushGrouped<V>(map: Map<string, V[]>, key: string, value: V): void {
  const existing: V[] | undefined = map.get(key);
  if (existing != null) {
    existing.push(value);
  } else {
    map.set(key, [value]);
  }
}

function summarizeTree(root: TilingLayoutNode): TreeSummary {
  const leavesByTileId = new Map<string, TilingLeafNode[]>();
  const leafIdToTileId = new Map<string, string>();
  const groupsByKey = new Map<string, GroupSummary[]>();
  const splitsByLeafSetKey = new Map<string, SplitSemanticSummary>();

  const walk = (node: TilingLayoutNode): string[] => {
    if (node.kind === "leaf") {
      pushGrouped(leavesByTileId, node.tileId, node);
      leafIdToTileId.set(node.id, node.tileId);
      return [node.tileId];
    }
    if (node.kind === "group") {
      const memberTileIds: string[] = [];
      let activeTileId: string | null = null;
      for (const member of node.members) {
        pushGrouped(leavesByTileId, member.tileId, member);
        leafIdToTileId.set(member.id, member.tileId);
        memberTileIds.push(member.tileId);
        if (activeTileId === null && member.id === node.activeMemberId) {
          activeTileId = member.tileId;
        }
      }
      pushGrouped(groupsByKey, memberTileIds.join(KEY_SEP), {
        memberTileIds,
        activeTileId,
        sizing: node.sizing,
      });
      return memberTileIds;
    }
    const leftIds: string[] = walk(node.first);
    const rightIds: string[] = walk(node.second);
    const allIds: string[] = [...leftIds, ...rightIds];
    const hasStaticSizing: boolean =
      isStaticInDimension(node, "width") || isStaticInDimension(node, "height");
    const isMaster: boolean = node.layoutMode === "master";
    if (hasStaticSizing || isMaster) {
      const leafSetKey: string = [...allIds].sort().join(KEY_SEP);
      let masterCount: number | undefined;
      let masterOrientation: TilingMasterOrientation | undefined;
      if (isMaster) {
        const params = resolveMasterParams(node, collectMasterSlots(node).length);
        masterCount = params.count;
        masterOrientation = params.orientation;
      }
      splitsByLeafSetKey.set(leafSetKey, {
        hasStaticSizing,
        sizing: node.sizing,
        isMaster,
        masterCount,
        masterOrientation,
      });
    }
    return allIds;
  };

  walk(root);
  return { leavesByTileId, leafIdToTileId, groupsByKey, splitsByLeafSetKey };
}

function semanticStateEquivalent(
  a: TreeSummary,
  b: TreeSummary,
  tolerancePx: number,
): boolean {
  if (a.leavesByTileId.size !== b.leavesByTileId.size) {
    return false;
  }
  for (const [tileId, leavesA] of a.leavesByTileId) {
    const leavesB: TilingLeafNode[] | undefined = b.leavesByTileId.get(tileId);
    if (leavesB == null || leavesA.length !== leavesB.length) {
      return false;
    }
    for (let i: number = 0; i < leavesA.length; i += 1) {
      if (!leafSemanticEquivalent(leavesA[i]!, leavesB[i]!, tolerancePx)) {
        return false;
      }
    }
  }

  if (a.groupsByKey.size !== b.groupsByKey.size) {
    return false;
  }
  for (const [key, groupsA] of a.groupsByKey) {
    const groupsB: GroupSummary[] | undefined = b.groupsByKey.get(key);
    if (groupsB == null || groupsA.length !== groupsB.length) {
      return false;
    }
    for (let i: number = 0; i < groupsA.length; i += 1) {
      const groupA: GroupSummary = groupsA[i]!;
      const groupB: GroupSummary = groupsB[i]!;
      if (
        groupA.activeTileId !== groupB.activeTileId ||
        !paneSizingEquivalent(groupA.sizing, groupB.sizing, tolerancePx)
      ) {
        return false;
      }
    }
  }

  if (a.splitsByLeafSetKey.size !== b.splitsByLeafSetKey.size) {
    return false;
  }
  for (const [key, splitA] of a.splitsByLeafSetKey) {
    const splitB: SplitSemanticSummary | undefined = b.splitsByLeafSetKey.get(key);
    if (splitB == null) {
      return false;
    }
    if (splitA.hasStaticSizing !== splitB.hasStaticSizing) {
      return false;
    }
    if (splitA.hasStaticSizing && !paneSizingEquivalent(splitA.sizing, splitB.sizing, tolerancePx)) {
      return false;
    }
    if (splitA.isMaster !== splitB.isMaster) {
      return false;
    }
    if (
      splitA.isMaster &&
      (splitA.masterCount !== splitB.masterCount || splitA.masterOrientation !== splitB.masterOrientation)
    ) {
      return false;
    }
  }

  return true;
}

function collectUnitBoxRects(
  node: TilingLayoutNode,
  rect: TilingRect,
  into: Map<string, TilingRect[]>,
): void {
  if (node.kind === "leaf") {
    pushGrouped(into, node.tileId, rect);
    return;
  }
  if (node.kind === "group") {
    const activeMember: TilingLeafNode | undefined = node.members.find(
      (member: TilingLeafNode): boolean => member.id === node.activeMemberId,
    );
    if (activeMember != null) {
      pushGrouped(into, activeMember.tileId, rect);
    }
    return;
  }
  if (node.layoutMode === "master") {
    const slots: ReadonlyArray<TilingLayoutNode> = collectMasterSlots(node);
    if (slots.length === 0) {
      return;
    }
    const params = resolveMasterParams(node, slots.length);
    const rects: ReadonlyMap<number, TilingRect> = masterStack(
      slots.map((_slot: TilingLayoutNode, index: number): number => index),
      rect,
      { gap: 0, ratio: params.ratio, count: params.count, side: params.orientation },
    );
    for (const [index, slotRect] of rects) {
      const slot: TilingLayoutNode | undefined = slots[index];
      if (slot != null) {
        collectUnitBoxRects(slot, slotRect, into);
      }
    }
    return;
  }
  const rawRatio: number = storedRatio(node.ratio);
  const ratio: number = Number.isNaN(rawRatio) ? 0.5 : rawRatio;
  if (node.axis === "horizontal") {
    const firstWidth: number = rect.width * ratio;
    const secondWidth: number = rect.width - firstWidth;
    collectUnitBoxRects(
      node.first,
      { x: rect.x, y: rect.y, width: firstWidth, height: rect.height },
      into,
    );
    collectUnitBoxRects(
      node.second,
      { x: rect.x + firstWidth, y: rect.y, width: secondWidth, height: rect.height },
      into,
    );
  } else {
    const firstHeight: number = rect.height * ratio;
    const secondHeight: number = rect.height - firstHeight;
    collectUnitBoxRects(
      node.first,
      { x: rect.x, y: rect.y, width: rect.width, height: firstHeight },
      into,
    );
    collectUnitBoxRects(
      node.second,
      { x: rect.x, y: rect.y + firstHeight, width: rect.width, height: secondHeight },
      into,
    );
  }
}

function rectsClose(a: TilingRect, b: TilingRect, tolerance: number): boolean {
  return (
    Math.abs(a.x - b.x) <= tolerance &&
    Math.abs(a.y - b.y) <= tolerance &&
    Math.abs(a.width - b.width) <= tolerance &&
    Math.abs(a.height - b.height) <= tolerance
  );
}

function rectMapsEquivalent(
  a: ReadonlyMap<string, ReadonlyArray<TilingRect>>,
  b: ReadonlyMap<string, ReadonlyArray<TilingRect>>,
  tolerance: number,
): boolean {
  if (a.size !== b.size) {
    return false;
  }
  for (const [tileId, rectsA] of a) {
    const rectsB: ReadonlyArray<TilingRect> | undefined = b.get(tileId);
    if (rectsB == null || rectsA.length !== rectsB.length) {
      return false;
    }
    for (let i: number = 0; i < rectsA.length; i += 1) {
      if (!rectsClose(rectsA[i]!, rectsB[i]!, tolerance)) {
        return false;
      }
    }
  }
  return true;
}

function rekeyDrawnRectsByTileId(
  rectsByLeafId: ReadonlyMap<string, TilingRect>,
  leafIdToTileId: ReadonlyMap<string, string>,
): Map<string, TilingRect[]> {
  const byTileId = new Map<string, TilingRect[]>();
  for (const [leafId, rect] of rectsByLeafId) {
    const tileId: string | undefined = leafIdToTileId.get(leafId);
    if (tileId !== undefined) {
      pushGrouped(byTileId, tileId, rect);
    }
  }
  return byTileId;
}

function resolveTolerancePx(raw: number | undefined): number {
  if (raw === undefined) {
    return DEFAULT_EQUIVALENCE_TOLERANCE_PX;
  }
  if (!Number.isFinite(raw)) {
    return raw <= 0 ? 0 : DEFAULT_EQUIVALENCE_TOLERANCE_PX;
  }
  return raw <= 0 ? 0 : raw;
}

function resolveRatioTolerance(
  explicit: number | undefined,
  tolerancePx: number,
  container: { readonly width: number; readonly height: number } | null,
): number {
  if (explicit !== undefined && Number.isFinite(explicit)) {
    return explicit <= 0 ? 0 : explicit;
  }
  if (tolerancePx <= 0) {
    return 0;
  }
  if (container != null) {
    const derived: number = tolerancePx / Math.max(container.width, container.height);
    return Math.min(MAX_DERIVED_RATIO_TOLERANCE, Math.max(MIN_DERIVED_RATIO_TOLERANCE, derived));
  }
  return DEFAULT_UNIT_RATIO_TOLERANCE;
}

/**
 * Whether `a` and `b` represent the same layout, matched by `tileId` rather
 * than generated `leafId` / `splitId` / `groupId`. Runs three checks:
 *
 * 1. **Semantic state (always):** exact same `tileId` set; exact same tab-group
 *    partition, member `tileId` order, active member `tileId`, and normalized
 *    group `sizing`; per `tileId` (including hidden group members), matching
 *    `collapsed` (plus `collapsedDimension` and `collapsedRestore` when
 *    collapsed), normalized `sizing` modes and static `widthPx`/`heightPx`
 *    (within `tolerancePx`), `resizeFloor`, and tree-stored `minBBoxPx`
 *    (positive components, within `tolerancePx`); and per subtree leaf-`tileId`
 *    set, matching static split `sizing` (within `tolerancePx`) and non-default
 *    `layoutMode` (`"master"`), `masterCount`, and `masterOrientation`.
 * 2. **Unclamped unit-box ratio geometry (always):** lays out both trees'
 *    flexible split ratios in a `[0, 1] × [0, 1]` box (zero gap, zero floors,
 *    pins ignored), keyed by `tileId` (active member for groups), within
 *    `ratioTolerance`. Invariant to binary re-association of same-axis flexible
 *    runs and small ratio drift, while catching clamped stored ratios and
 *    staying `leafId`-invariant when `container` is omitted or `<= 1`.
 * 3. **Drawn leaf rects (when `container` is finite with `width > 1 && height > 1`):**
 *    compares `resolveLeafRects(a, ...)` and `resolveLeafRects(b, ...)` (with
 *    `config` and optional live `tiles`), re-keyed by `tileId`, within
 *    `tolerancePx`.
 *
 * Reflexive and symmetric for all inputs.
 */
export function layoutsEquivalent(
  a: TilingLayoutNode,
  b: TilingLayoutNode,
  options?: TilingLayoutEquivalenceOptions,
): boolean {
  if (a === b) {
    return true;
  }

  const tolerancePx: number = resolveTolerancePx(options?.tolerancePx);
  const rawContainer = options?.container;
  const validContainer: { readonly width: number; readonly height: number } | null =
    rawContainer != null &&
    Number.isFinite(rawContainer.width) &&
    Number.isFinite(rawContainer.height) &&
    rawContainer.width > 1 &&
    rawContainer.height > 1
      ? rawContainer
      : null;
  const ratioTolerance: number = resolveRatioTolerance(
    options?.ratioTolerance,
    tolerancePx,
    validContainer,
  );

  const summaryA: TreeSummary = summarizeTree(a);
  const summaryB: TreeSummary = summarizeTree(b);

  if (!semanticStateEquivalent(summaryA, summaryB, tolerancePx)) {
    return false;
  }

  const unitRect: TilingRect = { x: 0, y: 0, width: 1, height: 1 };
  const unitRectsA = new Map<string, TilingRect[]>();
  const unitRectsB = new Map<string, TilingRect[]>();
  collectUnitBoxRects(a, unitRect, unitRectsA);
  collectUnitBoxRects(b, unitRect, unitRectsB);
  if (!rectMapsEquivalent(unitRectsA, unitRectsB, ratioTolerance)) {
    return false;
  }

  if (validContainer != null) {
    const config: TilingLayoutConfig = options?.config ?? DEFAULT_EQUIVALENCE_LAYOUT_CONFIG;
    const containerRect: TilingRect = {
      x: 0,
      y: 0,
      width: validContainer.width,
      height: validContainer.height,
    };
    const drawnA = rekeyDrawnRectsByTileId(
      resolveLeafRects(a, containerRect, config, options?.tiles),
      summaryA.leafIdToTileId,
    );
    const drawnB = rekeyDrawnRectsByTileId(
      resolveLeafRects(b, containerRect, config, options?.tiles),
      summaryB.leafIdToTileId,
    );
    if (!rectMapsEquivalent(drawnA, drawnB, tolerancePx)) {
      return false;
    }
  }

  return true;
}
