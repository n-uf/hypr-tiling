import {
  tilingDrag,
  type LeastSize,
  type MaxSize,
  type RailOffset,
  type Rect,
  type Split,
  type SplitOptions,
  type TilingDrag,
  type TilingDragOptions,
  type TilingPart,
  type TilingStack,
  type TilingSubject,
  type TilingTree,
} from "@n-uf/placement/tiling";
import { foldDragLayoutOf, foldLayoutSplitOptions, foldSplitOf } from "../fold-layout";
import {
  extractLeafNode,
  findGroupById,
  insertGroupAdjacent,
  insertLeafAdjacent,
  mergeDraggedLeafIntoTarget,
  mergeGroupIntoTarget,
  normalizeStaticAxisFill,
  removeGroupNode,
  swapGroupWithSlot,
  swapLeafTiles,
} from "../state";
import type {
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingTileSizingSource,
} from "../types";
import {
  collapseGroupsOfOne,
  groupOfTile,
  leafOfLeafId,
  leafOfTile,
  replaceNode,
  stackOfGroup,
  withSplitRatios,
} from "./helpers";
import type { TilingDragTree } from "./types";

/** The id of the split that puts a loose node back beside the layout for a moment, so a reducer can take it out again. */
const LOOSE_SPLIT_ID: string = "hpt-drag-loose";

/**
 * `released`'s layout with its loose node put back beside it (the reducers that place a subject take it out of the
 * tree first; taking it out of this split gives `released.layout` back as it was), or null when nothing is loose.
 */
function withLoose(released: TilingDragTree): { readonly tree: TilingLayoutNode; readonly loose: TilingLeafNode | TilingGroupNode } | null {
  const loose: TilingLeafNode | TilingGroupNode | undefined = released.loose;
  if (loose == null || released.layout == null) {
    return null;
  }
  return {
    tree: { kind: "split", id: LOOSE_SPLIT_ID, axis: "horizontal", ratio: 0.5, first: released.layout, second: loose },
    loose,
  };
}

function placeLooseOnTarget(
  released: TilingDragTree,
  subject: TilingSubject<string>,
  at: string,
  onGroup: (tree: TilingLayoutNode, groupId: string, targetId: string) => TilingLayoutNode,
  onLeaf: (tree: TilingLayoutNode, leafId: string, targetId: string) => TilingLayoutNode,
): TilingDragTree {
  const back = withLoose(released);
  const target: TilingLeafNode | null = leafOfTile(released.layout, at);
  if (back == null || target == null) {
    return released;
  }
  const layout: TilingLayoutNode =
    subject.kind === "stack" && back.loose.kind === "group"
      ? onGroup(back.tree, back.loose.id, target.id)
      : onLeaf(back.tree, back.loose.id, target.id);
  return layout === back.tree ? released : { layout };
}

/** What {@link createTilingDragOps} takes. */
export interface TilingDragOpsOptions {
  /**
   * Commit-time reconciliation, part of every held place's tree but home's, after the adapter's own (a group of one,
   * which only a release leaves, becomes its bare leaf). Default: none more, so a swap's tree is exactly the swap
   * reducer's. The renderer still reconciles a committed tree (`normalizeLayout`) when it stores it.
   */
  readonly normalize?: (layout: TilingLayoutNode) => TilingLayoutNode;
  /**
   * The parts of the pane drawn as `tile` in `layout`, laid on `rect` (its rect there, container px): a group's tab
   * strip, a host drop element. Read once per drag by the drag's hit. Default: none.
   */
  readonly parts?: (layout: TilingLayoutNode, tile: string, rect: Rect) => readonly TilingPart[];
  /**
   * `grouping.groupOnDrop`. With `false` a swap keeps every pane in the group it was in, or in none: a loose pane over
   * a group's drawn member trades slots with the whole group, and a swap with no such tree (a tab torn off its group,
   * over a pane outside that group) returns `null`, so the drag withholds the place (`{ code: "withheld" }`) instead of
   * reading it as home. Default `true`.
   */
  readonly groupOnDrop?: boolean;
}

/**
 * The swap of the pane `leaf` with the drawn pane `target` that keeps every pane in the group it was in, or in none
 * (`grouping.groupOnDrop: false`): two loose panes trade places; a loose pane and a group's member trade the pane's slot
 * with the whole group's; a tab with a tab of its own group trades as usual. Null where no such swap exists: a tab torn
 * off its group, over a pane outside it.
 */
function swapKeepingGroups(layout: TilingLayoutNode, leaf: TilingLeafNode, target: TilingLeafNode): TilingLayoutNode | null {
  const from: TilingGroupNode | null = groupOfTile(layout, leaf.tileId);
  const to: TilingGroupNode | null = groupOfTile(layout, target.tileId);
  if (from == null) {
    return to == null ? swapLeafTiles(layout, leaf.id, target.id) : swapGroupWithSlot(layout, to.id, leaf.id);
  }
  return to != null && to.id === from.id ? swapLeafTiles(layout, leaf.id, target.id) : null;
}

/**
 * hypr-tiling's `TilingTree` adapter over {@link TilingDragTree}, keyed by tile id:
 * - `split`: the layout as the renderer maps it, a group standing in it as its active member's tile;
 * - `stackOf`: the group a tile is a member of;
 * - `release`: a pane leaves its slot or its group (`extractLeafNode`), a whole group leaves its slot
 *   (`removeGroupNode`); both close the gap as `detachDragSubject` does, and the node taken out is kept loose. A tab
 *   torn off a group of two leaves the group standing with its last member (a group of one, as placement's reference
 *   adapter keeps a stack of one), so a join back at the tab's own index gives the lift's tree back, which the drag
 *   reads as home;
 * - `swap`: `swapLeafTiles` for a pane (the two leaves trade places whole, in a group or not), `swapGroupWithSlot` for a
 *   whole group (it trades slots with the slot `at` is drawn in); with `groupOnDrop: false`, a pane's swap keeps every
 *   pane in its group or in none (`swapKeepingGroups`), and where it has no such swap returns `null` so the drag
 *   withholds the place (`{ code: "withheld" }`);
 * - `beside`: `insertLeafAdjacent` / `insertGroupAdjacent` of the loose node on `at`'s side, half and half, the axis
 *   the side's;
 * - `join`: `mergeDraggedLeafIntoTarget` / `mergeGroupIntoTarget` of the loose node into `at`'s group (made one
 *   when `at` is alone), at `index`;
 * - `ratios`: the splits named, by split id, given the ratios their panes gave way to (`layOutChange`);
 * - `normalize`: a group of one becomes its bare leaf, then the option's.
 *
 * @internal
 */
export function createTilingDragOps(options: TilingDragOpsOptions = {}): TilingTree<TilingDragTree, string> {
  const placeOptions = { preserveParentSplitAxis: false, splitRatio: 0.5 };
  const normalize = options.normalize;
  const parts = options.parts;
  const groupsOnDrop: boolean = options.groupOnDrop !== false;
  const ops: TilingTree<TilingDragTree, string> = {
    ...(parts != null
      ? {
          parts: (tree: TilingDragTree, pane: string, rect: Rect): readonly TilingPart[] =>
            tree.layout == null ? [] : parts(tree.layout, pane, rect),
        }
      : {}),
    split: (tree: TilingDragTree): Split<string> | null => (tree.layout == null ? null : foldSplitOf(tree.layout)),
    ratios: (tree: TilingDragTree, ratios: ReadonlyMap<Split<string>, number>): TilingDragTree => {
      const byId = new Map<string, number>();
      for (const [node, ratio] of ratios) {
        if (!("pane" in node) && node.id != null) byId.set(node.id, ratio);
      }
      if (tree.layout == null || byId.size === 0) {
        return tree;
      }
      const layout: TilingLayoutNode = withSplitRatios(tree.layout, byId);
      return layout === tree.layout ? tree : { ...tree, layout };
    },
    stackOf: (tree: TilingDragTree, pane: string): TilingStack<string> | null => {
      const group: TilingGroupNode | null = groupOfTile(tree.layout, pane);
      return group == null ? null : stackOfGroup(group);
    },
    release(tree: TilingDragTree, subject: TilingSubject<string>): TilingDragTree {
      const layout: TilingLayoutNode | null = tree.layout;
      if (layout == null) {
        return tree;
      }
      if (subject.kind === "stack") {
        const group: TilingGroupNode | null = findGroupById(layout, subject.stack.id);
        if (group == null) {
          return tree;
        }
        return layout === group ? { layout: null, loose: group } : { layout: removeGroupNode(layout, group.id), loose: group };
      }
      const leaf: TilingLeafNode | null = leafOfTile(layout, subject.pane);
      if (leaf == null) {
        return tree;
      }
      const group: TilingGroupNode | null = groupOfTile(layout, subject.pane);
      const rest: TilingLeafNode | undefined =
        group != null && group.members.length === 2 ? group.members.find((member: TilingLeafNode): boolean => member.id !== leaf.id) : undefined;
      if (group != null && rest != null) {
        // A group of two keeps standing with its last member until normalize (see the adapter's doc).
        const kept: TilingGroupNode = { ...group, members: [rest], activeMemberId: rest.id };
        return { layout: normalizeStaticAxisFill(replaceNode(layout, group, kept)), loose: leaf };
      }
      const extraction = extractLeafNode(layout, leaf.id);
      if (extraction.extractedLeaf == null) {
        return tree;
      }
      return {
        layout: extraction.nextNode == null ? null : normalizeStaticAxisFill(extraction.nextNode),
        loose: extraction.extractedLeaf,
      };
    },
    beside(released: TilingDragTree, subject: TilingSubject<string>, at: string, side): TilingDragTree {
      return placeLooseOnTarget(
        released,
        subject,
        at,
        (tree, groupId, targetId) => insertGroupAdjacent(tree, groupId, targetId, side, placeOptions),
        (tree, leafId, targetId) => insertLeafAdjacent(tree, leafId, targetId, side, placeOptions),
      );
    },
    swap(tree: TilingDragTree, subject: TilingSubject<string>, at: string): TilingDragTree | null {
      const layout: TilingLayoutNode | null = tree.layout;
      const target: TilingLeafNode | null = leafOfTile(layout, at);
      if (layout == null || target == null) {
        return tree;
      }
      if (subject.kind === "stack") {
        return { layout: swapGroupWithSlot(layout, subject.stack.id, target.id) };
      }
      const leaf: TilingLeafNode | null = leafOfTile(layout, subject.pane);
      if (leaf == null) {
        return tree;
      }
      if (!groupsOnDrop) {
        // No swap that keeps the groups: withhold the place (`{ code: "withheld" }`) so the drag shows it as refused, not home.
        const kept: TilingLayoutNode | null = swapKeepingGroups(layout, leaf, target);
        return kept == null ? null : { layout: kept };
      }
      return { layout: swapLeafTiles(layout, leaf.id, target.id) };
    },
    join(released: TilingDragTree, subject: TilingSubject<string>, at: string, index?: number): TilingDragTree {
      return placeLooseOnTarget(
        released,
        subject,
        at,
        (tree, groupId, targetId) => mergeGroupIntoTarget(tree, groupId, targetId, index),
        (tree, leafId, targetId) => mergeDraggedLeafIntoTarget(tree, leafId, targetId, index),
      );
    },
  };
  ops.normalize = (tree: TilingDragTree): TilingDragTree => {
    if (tree.layout == null) {
      return tree;
    }
    const single: TilingLayoutNode = collapseGroupsOfOne(tree.layout);
    const layout: TilingLayoutNode = normalize != null ? normalize(single) : single;
    return layout === tree.layout ? tree : { ...tree, layout };
  };
  return ops;
}

/**
 * The layout options of a tiling drag over {@link createTilingDragOps}'s trees under `config`: the gap and handle,
 * and each mapped child's fixed lengths and floors, as the renderer lays the same tree out.
 * @internal
 */
export function tilingDragSplitOptions(
  config: TilingLayoutConfig,
  layout?: TilingLayoutNode | null,
  tiles?: TilingTileSizingSource,
): SplitOptions<string> {
  return foldLayoutSplitOptions(config, layout, tiles);
}

/**
 * The drag subject for a drag of `sourceLeafId`: its whole group for a group drag (`subject: "group"` on a member of
 * one), else the pane (its tile). Null when the leaf is not in `layout`.
 * @internal
 */
export function tilingDragSubjectOf(
  layout: TilingLayoutNode,
  sourceLeafId: string,
  subject?: "pane" | "group",
): TilingSubject<string> | null {
  const leaf: TilingLeafNode | null = leafOfLeafId(layout, sourceLeafId);
  if (leaf == null) {
    return null;
  }
  const group: TilingGroupNode | null = subject === "group" ? groupOfTile(layout, leaf.tileId) : null;
  return group == null ? { kind: "pane", pane: leaf.tileId } : { kind: "stack", stack: stackOfGroup(group) };
}

/** What {@link createLayoutTilingDrag} takes. */
export interface LayoutTilingDragParams {
  readonly layout: TilingLayoutNode;
  readonly sourceLeafId: string;
  readonly subject?: "pane" | "group";
  /** The stage the layout is laid out in (the renderer's viewport, at the origin). */
  readonly container: { readonly width: number; readonly height: number };
  readonly config: TilingLayoutConfig;
  /** Optional live per-tile minimum/maximum bounding boxes. */
  readonly tiles?: TilingTileSizingSource;
  /**
   * Each pane's least size (`tilingDrag`'s `min`): a change is refused only where it leaves a pane under it and smaller
   * than it is now, and laid out so that what can fit does. Default: `paneLeastSize` of the tree being laid out
   * (the place the pane lands in) under `config` and `tiles`, as placement asks it per tree (`treeLeastSize`).
   */
  readonly min?: LeastSize<string>;
  /**
   * Optional override for each pane's live maximum cap (`tilingDrag`'s `max`).
   * Default: derived from `tiles` via `foldDragLayoutOf`.
   */
  readonly max?: MaxSize<string>;
  /** Tiles whose panes take no drop (a statically gated leaf's). */
  readonly still?: (tile: string) => boolean;
  /** The panes' parts, as {@link TilingDragOpsOptions.parts}. */
  readonly parts?: TilingDragOpsOptions["parts"];
  /** `grouping.groupOnDrop`, as {@link TilingDragOpsOptions.groupOnDrop}. Default `true`. */
  readonly groupOnDrop?: boolean;
  /**
   * With `config.fold` on, the panes the lift keeps open first, by tile id (`fold.order` of the lift): the order the
   * renderer draws `layout` with, so the lift is the drawn layout. Default none.
   */
  readonly foldOrder?: ReadonlyArray<string>;
  /** With `config.fold` on, each rail's scroll offset in the frame drawn for the hold, keyed by the fold's `id` (`TilingDragOptions.railOffset`). Default 0. */
  readonly railOffset?: RailOffset<string>;
}

/**
 * The tiling drag of `sourceLeafId` in `layout` through `@n-uf/placement/tiling`'s `tilingDrag`, over hypr-tiling's
 * adapter: `after(held).tree.layout` is the layout tree a release on `held` commits, and `after(held).layout` its
 * panes' rects by tile id. With `config.fold` on, every layout of the drag is laid out with the fold the renderer
 * draws with (the lift with `foldOrder`), folded or not, so its rects are the drawn ones; `after(held).order` is the
 * order its layout was made with, which the renderer keeps when it commits that tree. Null when the source is not in
 * the layout.
 * @internal
 */
export function createLayoutTilingDrag(params: LayoutTilingDragParams): TilingDrag<TilingDragTree, string> | null {
  const subject: TilingSubject<string> | null = tilingDragSubjectOf(params.layout, params.sourceLeafId, params.subject);
  if (subject == null) {
    return null;
  }
  const area: Rect = { x: 0, y: 0, width: Math.max(0, params.container.width), height: Math.max(0, params.container.height) };
  const laid = foldDragLayoutOf(params.layout, params.config, params.foldOrder ?? [], params.tiles);
  const options: TilingDragOptions<TilingDragTree, string> = {
    ...laid.options,
    ...(laid.fold != null ? { fold: laid.fold } : {}),
    ops: createTilingDragOps({
      ...(params.parts != null ? { parts: params.parts } : {}),
      ...(params.groupOnDrop === false ? { groupOnDrop: false } : {}),
    }),
    area,
    min: params.min ?? laid.min,
    ...(params.max != null ? { max: params.max } : {}),
    ...(params.still != null ? { still: params.still } : {}),
    ...(params.railOffset != null ? { railOffset: params.railOffset } : {}),
  };
  return tilingDrag<TilingDragTree, string>({ layout: params.layout }, subject, options);
}
