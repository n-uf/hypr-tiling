import { paneOwnedFields } from "../state";
import type {
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingTileSizingSource,
} from "../types";
import { assessGeometryIntegrity } from "./geometry-internal";
import { buildDefaultDwindleLayout } from "./integrity";
import {
  LAYOUT_COLLAPSED_RATIO_EPS,
  type AssessLayoutTileIntegrityOptions,
  type LayoutTileIntegrityReport,
  type NormalizeLayoutOptions,
} from "./types";

function collectTileIds(node: TilingLayoutNode, out: string[]): void {
  if (node.kind === "leaf") {
    out.push(node.tileId);
    return;
  }
  if (node.kind === "group") {
    for (const member of node.members) {
      out.push(member.tileId);
    }
    return;
  }
  collectTileIds(node.first, out);
  collectTileIds(node.second, out);
}

function hasCollapsedRatioSplit(node: TilingLayoutNode): boolean {
  if (node.kind === "leaf" || node.kind === "group") {
    return false;
  }
  if (node.layoutMode !== "master") {
    const ratio: number = node.ratio;
    if (
      !Number.isFinite(ratio) ||
      ratio <= LAYOUT_COLLAPSED_RATIO_EPS ||
      ratio >= 1 - LAYOUT_COLLAPSED_RATIO_EPS
    ) {
      return true;
    }
  }
  return hasCollapsedRatioSplit(node.first) || hasCollapsedRatioSplit(node.second);
}

/** The container size and config of an assessment, when both are given and the size is above 1 px. */
export function sizedGeometry(
  options: AssessLayoutTileIntegrityOptions,
): {
  containerWidthPx: number;
  containerHeightPx: number;
  config: TilingLayoutConfig;
  readonly tiles?: TilingTileSizingSource;
} | null {
  const { containerWidthPx, containerHeightPx, config, tiles } = options;
  return containerWidthPx != null && containerHeightPx != null && config != null && containerWidthPx > 1 && containerHeightPx > 1
    ? { containerWidthPx, containerHeightPx, config, ...(tiles != null ? { tiles } : {}) }
    : null;
}

/**
 * The integrity report without {@link LayoutTileIntegrityReport.requiresRepair} (always false here): what the repair
 * itself assesses with, so the public check, which runs the repair, never recurses.
 */
export function assessIntegrityCore(
  node: TilingLayoutNode,
  options: AssessLayoutTileIntegrityOptions,
): LayoutTileIntegrityReport {
  const tileIds: string[] = [];
  collectTileIds(node, tileIds);

  const counts = new Map<string, number>();
  let hasEmptyTileId: boolean = false;
  for (const tileId of tileIds) {
    if (tileId.length === 0) {
      hasEmptyTileId = true;
      continue;
    }
    counts.set(tileId, (counts.get(tileId) ?? 0) + 1);
  }

  const duplicateTileIds: string[] = [];
  for (const [tileId, count] of counts) {
    if (count > 1) {
      duplicateTileIds.push(tileId);
    }
  }
  duplicateTileIds.sort();

  const expected: ReadonlyArray<string> | undefined = options.expectedTileIds;
  const missingTileIds: string[] = [];
  const unknownTileIds: string[] = [];
  if (expected != null) {
    const expectedSet = new Set(expected);
    const present = new Set(
      tileIds.filter((tileId: string): boolean => tileId.length > 0),
    );
    for (const tileId of expected) {
      if (!present.has(tileId)) {
        missingTileIds.push(tileId);
      }
    }
    for (const tileId of present) {
      if (!expectedSet.has(tileId)) {
        unknownTileIds.push(tileId);
      }
    }
    unknownTileIds.sort();
  }

  const hasCollapsedRatio: boolean = hasCollapsedRatioSplit(node);

  let hasZeroAreaLeaf: boolean = false;
  let hasOverlappingLeaves: boolean = false;
  let hasFillSlack: boolean = false;
  const widthPx: number | undefined = options.containerWidthPx;
  const heightPx: number | undefined = options.containerHeightPx;
  const config: TilingLayoutConfig | undefined = options.config;
  if (
    widthPx != null &&
    heightPx != null &&
    config != null &&
    widthPx > 1 &&
    heightPx > 1
  ) {
    const geometry = assessGeometryIntegrity(node, widthPx, heightPx, config, options.tiles);
    hasZeroAreaLeaf = geometry.hasZeroAreaLeaf;
    hasOverlappingLeaves = geometry.hasOverlappingLeaves;
    hasFillSlack = geometry.hasFillSlack;
  }

  const tileSlotBroken: boolean =
    hasEmptyTileId ||
    duplicateTileIds.length > 0 ||
    missingTileIds.length > 0 ||
    unknownTileIds.length > 0;
  // The repair rebuilds a tree for its tiles only. A zero-area or overlapping pane (the tree doesn't fit this size)
  // makes it not `ok`, and the repair keeps it.
  const requiresRebuild: boolean = tileSlotBroken;
  const withSize: boolean = sizedGeometry(options) != null;

  return {
    ok: withSize
      ? !requiresRebuild && !hasZeroAreaLeaf && !hasOverlappingLeaves && !hasFillSlack
      : !requiresRebuild && !hasCollapsedRatio,
    requiresRebuild,
    requiresRepair: false,
    duplicateTileIds,
    missingTileIds,
    unknownTileIds,
    hasEmptyTileId,
    hasCollapsedRatio,
    hasZeroAreaLeaf,
    hasOverlappingLeaves,
    hasFillSlack,
  };
}

function uniquePresentTileIds(node: TilingLayoutNode): string[] {
  const tileIds: string[] = [];
  collectTileIds(node, tileIds);
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const tileId of tileIds) {
    if (tileId.length === 0 || seen.has(tileId)) {
      continue;
    }
    seen.add(tileId);
    unique.push(tileId);
  }
  return unique;
}

function findLeafByTileId(
  node: TilingLayoutNode,
  tileId: string,
): TilingLeafNode | null {
  if (node.kind === "leaf") {
    return node.tileId === tileId ? node : null;
  }
  if (node.kind === "group") {
    return node.members.find((member) => member.tileId === tileId) ?? null;
  }
  return (
    findLeafByTileId(node.first, tileId) ?? findLeafByTileId(node.second, tileId)
  );
}

/**
 * A rebuilt leaf keeps everything its pane owns ({@link paneOwnedFields}: its sizing, floors, resize floor and collapse;
 * every field but the leaf's identity), so a field added to the leaf later is kept too. The collapse pin is re-pinned
 * to the axis of its new parent by `normalizeStaticAxisFill`.
 */
function withPriorState(leaf: TilingLeafNode, source: TilingLayoutNode): TilingLeafNode {
  const prior: TilingLeafNode | null = findLeafByTileId(source, leaf.tileId);
  if (prior == null) {
    return leaf;
  }
  const owned: Partial<TilingLeafNode> = paneOwnedFields(prior);
  return Object.keys(owned).length === 0 ? leaf : { ...leaf, ...owned };
}

function preserveLeafSizingByTileId(
  source: TilingLayoutNode,
  target: TilingLayoutNode,
): TilingLayoutNode {
  if (target.kind === "leaf") {
    return withPriorState(target, source);
  }
  if (target.kind === "group") {
    return {
      ...target,
      members: target.members.map((member: TilingLeafNode): TilingLeafNode => withPriorState(member, source)),
    };
  }
  return {
    ...target,
    first: preserveLeafSizingByTileId(source, target.first),
    second: preserveLeafSizingByTileId(source, target.second),
  };
}

export function rebuildForIntegrityFailure(
  source: TilingLayoutNode,
  options: NormalizeLayoutOptions,
  expectedTileIds: ReadonlyArray<string> | undefined,
): TilingLayoutNode {
  if (options.fallbackLayout != null) {
    return options.fallbackLayout;
  }
  const rebuildIds: ReadonlyArray<string> =
    expectedTileIds != null && expectedTileIds.length > 0
      ? expectedTileIds
      : uniquePresentTileIds(source);
  if (rebuildIds.length === 0) {
    return source;
  }
  return preserveLeafSizingByTileId(
    source,
    buildDefaultDwindleLayout(rebuildIds),
  );
}
