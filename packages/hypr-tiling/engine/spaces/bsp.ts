import type { Rect } from "@n-uf/placement";
import type { PlacementContext, PlacementSolver, PlacementSubject } from "@n-uf/placement/solver";
import {
  splitSolver,
  type SplitPlace,
  type SplitPlacementLayout,
  type TilingDragOptions,
  type TilingRefusal,
} from "@n-uf/placement/tiling";
import { groupOfTile, leafOfTile, stackOfGroup } from "../drag-tree/helpers";
import { createTilingDragOps } from "../drag-tree/ops";
import type { TilingDragTree } from "../drag-tree/types";
import { fitLayoutToContent } from "../fit-layout";
import { foldDragLayoutOf, foldLayoutSplitOptions, treeLeastSize } from "../fold-layout";
import { boundedRatio, layOutStage, type StageDivider } from "../headless/stage";
import { readStoredLayoutNode } from "../persisted-shared";
import {
  collectGroups,
  collectSplitNodes,
  findLeafByDirection,
  insertLeafInto,
  isStructurallyValidLayout,
  mergeDraggedLeafIntoTarget,
  mergeGroupIntoTarget,
  normalizeStaticAxisFill,
  updateSplitRatio,
} from "../state";
import { asGroupMember } from "../split/internal-slot";
import type {
  TilingFocusDirection,
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitNode,
  TilingWorkspacePlacement,
} from "../types";
import { layoutsEqual } from "../workspaces/equality";
import { collectLeaves, removeLeafFromTree } from "../workspaces/internal";
import type { SpaceArrival, SpaceCargo, SpaceContext, SpaceDriver, SpaceHandle, SpaceSeat, SpaceStack } from "./driver";
import { freeId, leafOfSeat, seatOfLeaf } from "./seat";

/** A place of a split-tree drag: a swap, a side of a pane, or a join. */
export type BspPlace = SplitPlace<string>;
type Layout = SplitPlacementLayout<string>;
type Refusal = TilingRefusal<string>;
type Model = TilingLayoutNode | null;
type Context<S> = PlacementContext<S, string, Layout>;

const VERSION: number = 1;

/** Cargo as the slot it fills. A group is the slot, so its members bring no sizing or collapse of their own. */
function slotOf(cargo: SpaceCargo, tree: TilingLayoutNode | null): TilingLeafNode | TilingGroupNode {
  if (cargo.kind === "pane") {
    return leafOfSeat(cargo.seat);
  }
  const members: ReadonlyArray<TilingLeafNode> = cargo.seats.map(leafOfSeat);
  if (members.length === 1) {
    return members[0];
  }
  const taken: ReadonlySet<string> = new Set<string>(
    tree == null ? [] : collectGroups(tree).map((group: TilingGroupNode): string => group.id),
  );
  return {
    kind: "group",
    id: freeId(cargo.id, taken),
    members: members.map(asGroupMember),
    activeMemberId: (cargo.seats.find((seat: SpaceSeat): boolean => seat.tileId === cargo.activeTileId) ?? cargo.seats[0]).leafId,
    ...(cargo.sizing != null ? { sizing: cargo.sizing } : {}),
  };
}

/** The tree's own placement for an arrival. A tile that is a hidden tab stands for its whole group. */
function placementOf(tree: TilingLayoutNode, at: SpaceArrival): TilingWorkspacePlacement {
  if (at.kind === "beside") {
    const target: string | undefined = groupOfTile(tree, at.tileId)?.activeMemberId ?? leafOfTile(tree, at.tileId)?.id;
    if (target != null) {
      return { kind: "adjacent", targetLeafId: target, placement: at.side };
    }
  }
  return { kind: "root", side: at.kind === "start" ? "first" : "second" };
}

/**
 * `tree` with the split just made around the slot `slotId` renamed where `taken` has its id: the reducers name a split
 * after the pane, and a pane that left and came back can find the split it was once named for still standing.
 */
function withOwnSplitId(tree: TilingLayoutNode, slotId: string, taken: ReadonlySet<string>): TilingLayoutNode {
  if (tree.kind !== "split") {
    return tree;
  }
  if (tree.first.id === slotId || tree.second.id === slotId) {
    return taken.has(tree.id) ? { ...tree, id: freeId(tree.id, taken) } : tree;
  }
  const first: TilingLayoutNode = withOwnSplitId(tree.first, slotId, taken);
  const second: TilingLayoutNode = withOwnSplitId(tree.second, slotId, taken);
  return first === tree.first && second === tree.second ? tree : { ...tree, first, second };
}

function insert(tree: TilingLayoutNode | null, cargo: SpaceCargo, at: SpaceArrival): TilingLayoutNode {
  const slot: TilingLeafNode | TilingGroupNode = slotOf(cargo, tree);
  if (tree == null) {
    return slot;
  }
  const taken: ReadonlySet<string> = new Set<string>(collectSplitNodes(tree).map((split: TilingSplitNode): string => split.id));
  const seated: TilingLayoutNode = withOwnSplitId(insertLeafInto(tree, slot, placementOf(tree, at)), slot.id, taken);
  const host: TilingLeafNode | null = at.kind === "into" ? leafOfTile(tree, at.tileId) : null;
  if (host == null) {
    return seated;
  }
  // The merge reducers take the slot out of where it was just seated, so the rest of the tree is as it was.
  return slot.kind === "group"
    ? mergeGroupIntoTarget(seated, slot.id, host.id)
    : mergeDraggedLeafIntoTarget(seated, slot.id, host.id);
}

function remove(tree: TilingLayoutNode, tileIds: ReadonlyArray<string>): TilingLayoutNode | null {
  let next: TilingLayoutNode | null = tree;
  for (const tileId of tileIds) {
    const leaf: TilingLeafNode | null = leafOfTile(next, tileId);
    next = leaf == null ? next : removeLeafFromTree(next, leaf.id);
  }
  return next;
}

/** A tree of equal shares: each half of the seats on one side, the axes in turn, so its depth stays small. */
function build(seats: ReadonlyArray<SpaceSeat>): TilingLayoutNode | null {
  const half = (from: number, to: number, axis: "horizontal" | "vertical"): TilingLayoutNode => {
    if (to - from === 1) {
      return leafOfSeat(seats[from]);
    }
    const middle: number = from + Math.ceil((to - from) / 2);
    const across: "horizontal" | "vertical" = axis === "horizontal" ? "vertical" : "horizontal";
    return {
      kind: "split",
      id: `built:${from}-${to}`,
      axis,
      ratio: (middle - from) / (to - from),
      first: half(from, middle, across),
      second: half(middle, to, across),
    };
  };
  return seats.length === 0 ? null : normalizeStaticAxisFill(half(0, seats.length, "horizontal"));
}

function stacks(tree: TilingLayoutNode): ReadonlyArray<SpaceStack> {
  return collectGroups(tree).map((group: TilingGroupNode): SpaceStack => ({
    ...stackOfGroup(group),
    ...(group.sizing != null ? { sizing: group.sizing } : {}),
  }));
}

/**
 * placement's split solver over this engine's own drag adapter, with a plain layout tree as its state. The adapter's
 * state also carries the node a release took out (`TilingDragTree.loose`), which a drag's changes put back: it is
 * worked out again from the lift, so a host never holds it.
 */
function solver(context: SpaceContext): PlacementSolver<Model, string, BspPlace, Layout, Refusal> {
  const { area, config, tiles, keepOpen = [] } = context;
  type Inner = PlacementSolver<TilingDragTree, string, BspPlace, Layout, Refusal>;
  const ops = createTilingDragOps();
  const make = (options: Omit<TilingDragOptions<TilingDragTree, string>, "ops" | "area">): Inner =>
    splitSolver<TilingDragTree, string>({ ...options, ops, area });
  const nothing: TilingDragTree = { layout: null };
  const empty: Inner = make({ ...foldLayoutSplitOptions(config, null, tiles), min: treeLeastSize(config, null, tiles) });

  // A fold and the live sizes are read off one tree, so each tree has its solver; one object per tree keeps its memos.
  const inners: WeakMap<TilingLayoutNode, { readonly tree: TilingDragTree; readonly inner: Inner }> = new WeakMap();
  const of = (model: Model): { readonly tree: TilingDragTree; readonly inner: Inner } => {
    if (model == null) {
      return { tree: nothing, inner: empty };
    }
    let found = inners.get(model);
    if (found == null) {
      const { options, fold, min } = foldDragLayoutOf(model, config, keepOpen, tiles);
      found = { tree: { layout: model }, inner: make({ ...options, min, ...(fold != null ? { fold } : {}) }) };
      inners.set(model, found);
    }
    return found;
  };

  const drags: WeakMap<Context<Model>, Context<TilingDragTree>> = new WeakMap();
  const within = (drag: Context<Model>): Context<TilingDragTree> => {
    let found: Context<TilingDragTree> | undefined = drags.get(drag);
    if (found == null) {
      const { tree } = of(drag.lift.state);
      found = {
        subject: drag.subject,
        area: drag.area,
        home: drag.home,
        lift: { state: tree, layout: drag.lift.layout },
        base: { state: ops.release(tree, drag.subject), layout: drag.base.layout },
      };
      drags.set(drag, found);
    }
    return found;
  };

  return {
    solve: (model: Model, stage: Rect, first?: ReadonlyArray<string>): Layout => {
      const { tree, inner } = of(model);
      return inner.solve(tree, stage, first);
    },
    candidates: (drag, basis) => of(drag.lift.state).inner.candidates(within(drag), basis),
    preview(drag, place) {
      const seen = of(drag.lift.state).inner.preview(within(drag), place);
      if (seen == null) {
        return null;
      }
      return { ...seen, state: seen.refusal != null ? drag.lift.state : seen.state.layout };
    },
    release: (model: Model, subject: PlacementSubject<string>): Model => ops.release(of(model).tree, subject).layout,
    subjects: (model: Model) => empty.subjects(of(model).tree),
    placeKey: (place: BspPlace): string => empty.placeKey(place),
    arrangement: (model: Model): string => empty.arrangement(of(model).tree),
    stackOf: (model: Model, tileId: string) => ops.stackOf?.(of(model).tree, tileId) ?? null,
  };
}

function dividersOf(tree: TilingLayoutNode, context: SpaceContext): ReadonlyMap<string, StageDivider> {
  const { area, config, keepOpen = [], tiles = [] } = context;
  return layOutStage(tree, area, config, keepOpen, tiles).dividers;
}

/**
 * The split tree as a kind of space: its model is the `layout` tree hosts already hold, and every member is the tree's
 * own reducer, geometry or reader. Handles are split ids.
 */
export const bspSpaceDriver: SpaceDriver<TilingLayoutNode, BspPlace, Layout, Refusal> = {
  kind: "split",
  version: VERSION,
  seats: (tree: TilingLayoutNode): ReadonlyArray<SpaceSeat> => collectLeaves(tree).map(seatOfLeaf),
  stacks,
  insert,
  remove,
  build,
  sound: isStructurallyValidLayout,
  solver,
  write: (tree: TilingLayoutNode): unknown => tree,
  read: (value: unknown, version: number): TilingLayoutNode | null => (version === VERSION ? readStoredLayoutNode(value) : null),
  same: layoutsEqual,
  resize: {
    handles: (tree: TilingLayoutNode, _layout: Layout, context: SpaceContext): ReadonlyArray<SpaceHandle> =>
      [...dividersOf(tree, context)].map(([id, { rect, split }]): SpaceHandle => ({
        id,
        rect: { ...rect, x: rect.x + context.area.x, y: rect.y + context.area.y },
        axis: split.axis === "horizontal" ? "x" : "y",
      })),
    drag(tree: TilingLayoutNode, handleId: string, deltaPx: number, context: SpaceContext): TilingLayoutNode {
      if (!Number.isFinite(deltaPx) || deltaPx === 0) {
        return tree;
      }
      const divider: StageDivider | undefined = dividersOf(tree, context).get(handleId);
      if (divider == null || !(divider.extentPx > 0)) {
        return tree;
      }
      return updateSplitRatio(tree, handleId, boundedRatio(divider, divider.ratio + deltaPx / divider.extentPx));
    },
  },
  fit(tree, fit, { area, config, tiles }) {
    const { layout, short } = fitLayoutToContent(tree, area, config, fit, { tiles });
    return { model: layout, short };
  },
  neighbor(tree: TilingLayoutNode, _layout: Layout, from: string, direction: TilingFocusDirection): string | null {
    // The tree's own focus rule: by shape, whatever the ratios. A hidden tab looks from its group.
    const fromLeaf: string | undefined = groupOfTile(tree, from)?.activeMemberId ?? leafOfTile(tree, from)?.id;
    const to: string | null = fromLeaf == null ? null : findLeafByDirection(tree, fromLeaf, direction);
    return collectLeaves(tree).find((leaf: TilingLeafNode): boolean => leaf.id === to)?.tileId ?? null;
  },
};
