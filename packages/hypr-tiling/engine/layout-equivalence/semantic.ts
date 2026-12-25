import { collectMasterSlots, resolveMasterParams } from "../leaf-geometry";
import { positivePx } from "../least-size";
import { isStaticInDimension, resolveSizingMode } from "../pane-sizing";
import type {
  TilingLayoutNode,
  TilingLeafNode,
  TilingMasterOrientation,
  TilingPaneSizing,
} from "../types";

const KEY_SEP: string = "\u001f";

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

export interface TreeSummary {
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

export function pushGrouped<V>(map: Map<string, V[]>, key: string, value: V): void {
  const existing: V[] | undefined = map.get(key);
  if (existing != null) {
    existing.push(value);
  } else {
    map.set(key, [value]);
  }
}

export function summarizeTree(root: TilingLayoutNode): TreeSummary {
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

export function semanticStateEquivalent(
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
