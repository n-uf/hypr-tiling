/** The controller's snapshot: what a view draws, sharing every part that did not change with the snapshot before. */
import { activeDragSourceLeafId, type DragMachineState } from "../drag-machine";
import type { TilingRect } from "../leaf-geometry";
import { isResizeAxisEnabled } from "../interaction-capabilities";
import { splitAxisDimension } from "../pane-sizing";
import { findGroupContainingLeaf } from "../state";
import type {
  ResolvedTilingInteractionCapabilities,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMoveModeState,
  TilingSplitAxis,
} from "../types";
import { boundedRatio, type Stage, type StageDivider } from "./stage";
import type {
  TilingDragView,
  TilingDropView,
  TilingHandle,
  TilingSeat,
  TilingSnapshot,
  TilingSpine,
  TilingViewSize,
} from "./types";

/** What a snapshot is built from. */
export interface SnapshotParts {
  readonly layout: TilingLayoutNode;
  readonly size: TilingViewSize | null;
  /** `null` until the viewport is measured. */
  readonly stage: Stage | null;
  readonly capabilities: ResolvedTilingInteractionCapabilities;
  readonly focusedLeafId: string | null;
  readonly maximizedLeafId: string | null;
  readonly moveMode: TilingMoveModeState | null;
  readonly dragState: DragMachineState;
  readonly drag: TilingDragView | null;
  readonly drop: TilingDropView | null;
  readonly resizingHandleId: string | null;
}

const isPlain = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;

/**
 * `next` with every part that equals `previous`'s replaced by it: the same value all over is `previous` itself, so a
 * listener compares by identity. Reads plain objects, arrays and maps (their order counts).
 */
function shareEqualParts<T>(previous: T, next: T): T {
  if (Object.is(previous, next)) return previous;
  if (previous instanceof Map && next instanceof Map) {
    const before: ReadonlyArray<[unknown, unknown]> = [...(previous as Map<unknown, unknown>)];
    let same: boolean = previous.size === next.size;
    const out: Map<unknown, unknown> = new Map<unknown, unknown>();
    let index: number = 0;
    for (const [key, value] of next as Map<unknown, unknown>) {
      const shared: unknown = previous.has(key) ? shareEqualParts((previous as Map<unknown, unknown>).get(key), value) : value;
      const at: [unknown, unknown] | undefined = before[index++];
      same = same && at != null && Object.is(at[0], key) && Object.is(at[1], shared);
      out.set(key, shared);
    }
    return same ? previous : (out as T);
  }
  if (Array.isArray(previous) && Array.isArray(next)) {
    const out: ReadonlyArray<unknown> = next.map((value: unknown, i: number): unknown => shareEqualParts<unknown>(previous[i], value));
    return previous.length === out.length && out.every((value: unknown, i: number): boolean => Object.is(value, previous[i])) ? previous : (out as T);
  }
  if (isPlain(previous) && isPlain(next)) {
    const keys: ReadonlyArray<string> = Object.keys(next);
    const out: Record<string, unknown> = {};
    for (const key of keys) out[key] = shareEqualParts(previous[key], next[key]);
    const same: boolean =
      keys.length === Object.keys(previous).length && keys.every((key: string): boolean => key in previous && Object.is(out[key], previous[key]));
    return same ? previous : (out as T);
  }
  return next;
}

/** Every leaf of `layout` in reading order, group members included, each with its group and the axis it lies along. */
function* leavesOf(
  node: TilingLayoutNode,
  axis: TilingSplitAxis = "vertical",
): Generator<{ leaf: TilingLeafNode; groupId: string | null; shownId: string; axis: TilingSplitAxis }> {
  if (node.kind === "leaf") {
    yield { leaf: node, groupId: null, shownId: node.id, axis };
  } else if (node.kind === "group") {
    for (const leaf of node.members) yield { leaf, groupId: node.id, shownId: node.activeMemberId, axis };
  } else {
    yield* leavesOf(node.first, node.axis);
    yield* leavesOf(node.second, node.axis);
  }
}

function seatsOf(parts: SnapshotParts): ReadonlyMap<string, TilingSeat> {
  const { layout, stage, size, maximizedLeafId } = parts;
  const source: string | null = activeDragSourceLeafId(parts.dragState);
  const seats: Map<string, TilingSeat> = new Map<string, TilingSeat>();
  for (const { leaf, groupId, shownId, axis } of leavesOf(layout)) {
    const maximized: boolean = leaf.id === maximizedLeafId;
    const atRest: TilingRect | null = stage?.plan.leaves.get(shownId) ?? null;
    seats.set(leaf.id, {
      leafId: leaf.id,
      tileId: leaf.tileId,
      groupId,
      rect: maximized && size != null ? { x: 0, y: 0, width: size.width, height: size.height } : atRest,
      hidden: maximizedLeafId != null ? !maximized : shownId !== leaf.id || atRest == null,
      focused: leaf.id === parts.focusedLeafId,
      maximized,
      collapsed: leaf.collapsed === true ? (leaf.collapsedDimension ?? splitAxisDimension(axis)) : null,
      held: leaf.id === source,
    });
  }
  return seats;
}

function handlesOf(parts: SnapshotParts): ReadonlyArray<TilingHandle> {
  if (parts.stage == null || parts.maximizedLeafId != null) return [];
  return [...parts.stage.dividers.values()].map(
    (divider: StageDivider): TilingHandle => ({
      id: divider.split.id,
      axis: divider.split.axis,
      rect: divider.rect,
      ratio: divider.ratio,
      minRatio: boundedRatio(divider, 0),
      maxRatio: boundedRatio(divider, 1),
      interactive: isResizeAxisEnabled(parts.capabilities.resize, divider.split.axis),
      visible: parts.capabilities.resizeHandlesVisible,
    }),
  );
}

/** Move mode's aim, marked as the half of the target pane the moved one takes. */
function aimOf(moveMode: TilingMoveModeState | null, seats: ReadonlyMap<string, TilingSeat>): TilingDropView | null {
  const { targetLeafId = null, placement = null } = moveMode ?? {};
  const rect: TilingRect | null = targetLeafId == null ? null : (seats.get(targetLeafId)?.rect ?? null);
  if (targetLeafId == null || placement == null || rect == null) return null;
  const sideways: boolean = placement === "left" || placement === "right";
  const width: number = sideways ? rect.width / 2 : rect.width;
  const height: number = sideways ? rect.height : rect.height / 2;
  return {
    leafId: targetLeafId,
    action: "edge-insert",
    side: placement,
    rect: {
      x: placement === "right" ? rect.x + width : rect.x,
      y: placement === "bottom" ? rect.y + height : rect.y,
      width,
      height,
    },
  };
}

/** The snapshot of `parts`: `previous` itself when nothing a view draws has changed. */
export function nextSnapshot(previous: TilingSnapshot | null, parts: SnapshotParts): TilingSnapshot {
  const { layout, stage } = parts;
  const seats: ReadonlyMap<string, TilingSeat> = seatsOf(parts);
  const spines: ReadonlyArray<TilingSpine> =
    stage == null || parts.maximizedLeafId != null
      ? []
      : stage.spines.map((spine): TilingSpine => ({ ...spine, tileId: seats.get(spine.leafId)?.tileId ?? "" }));
  const drawn = {
    size: parts.size,
    focusedLeafId: parts.focusedLeafId,
    maximizedLeafId: parts.maximizedLeafId,
    seats,
    handles: handlesOf(parts),
    spines,
    drag: parts.drag,
    drop: parts.drop ?? aimOf(parts.moveMode, seats),
    resizingHandleId: parts.resizingHandleId,
    moveMode: parts.moveMode,
  };
  if (previous == null) return { revision: 1, layout, ...drawn };
  const { revision, layout: layoutBefore, ...drawnBefore } = previous;
  const shared = shareEqualParts<typeof drawn>(drawnBefore, drawn);
  // The layout is the host's object, or the one reported to it: kept as it is, never merged.
  return shared === drawnBefore && layoutBefore === layout ? previous : { revision: revision + 1, layout, ...shared };
}

/** Whether `leafId`'s group has another member, so its grip moves the whole group. */
export function movesAsGroup(layout: TilingLayoutNode, leafId: string): boolean {
  return (findGroupContainingLeaf(layout, leafId)?.members.length ?? 0) > 1;
}
