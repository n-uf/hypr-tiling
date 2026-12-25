import type {
  TilingAfter,
  TilingDrag,
  TilingHeld,
  TilingRefusal,
} from "@n-uf/placement/tiling";
import type { DragResolvedTarget, DragSubject } from "../drag-machine";
import { crossAxisDimension, isStaticInDimension } from "../pane-sizing";
import { findGroupContainingLeaf } from "../state";
import type {
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMovePlacement,
  TilingSplitAxis,
  TilingTileSizingSource,
} from "../types";
import { leafOfLeafId } from "./helpers";
import { createLayoutTilingDrag } from "./ops";
import { sameLayoutTree, type TilingDragTree } from "./types";

/** What {@link deriveDropCommit} reads. @internal */
export interface DropCommitParams {
  readonly layout: TilingLayoutNode;
  readonly sourceLeafId: string;
  readonly target: DragResolvedTarget | null;
  readonly subject?: DragSubject;
  readonly container: { readonly width: number; readonly height: number };
  readonly config: TilingLayoutConfig;
  /** Optional live (or lift-frozen) per-tile minimum/maximum bounding boxes for a drag made here. */
  readonly tiles?: TilingTileSizingSource;
  /** The drag the frame drew the held place with: used when it lifted `layout` itself. */
  readonly drag?: TilingDrag<TilingDragTree, string> | null;
  readonly still?: (tile: string) => boolean;
  /** The lift's fold order for a drag made here (see {@link LayoutTilingDragParams.foldOrder}). */
  readonly foldOrder?: ReadonlyArray<string>;
  /** `grouping.groupOnDrop` for a drag made here (see {@link LayoutTilingDragParams.groupOnDrop}). */
  readonly groupOnDrop?: boolean;
}

/**
 * The layout tree a release on `target` commits: the drag hit's held place's `after(place).tree` (what its frame drew),
 * from the very drag the frame drew it with (`drag`, with its `min`, still panes and parts) when it is this drag's;
 * else from a drag made here on the same options (`min`, `still`). Null when the release commits nothing: no held
 * place, home, the pane's own place, or a place `after(place)` refuses.
 * @internal
 */
export function deriveDropCommitTree(params: DropCommitParams): TilingLayoutNode | null {
  return deriveDropCommit(params)?.tree.layout ?? null;
}

/**
 * What a release on `target` commits, as {@link deriveDropCommitTree} finds it: the held place's `after(place)`, with
 * its tree (`tree.layout`) and the order its layout was made with (`order`, by tile: under a fold, the order the
 * renderer keeps with the committed tree). Null when the release commits nothing.
 * @internal
 */
export function deriveDropCommit(params: DropCommitParams): TilingAfter<TilingDragTree, string> | null {
  const { layout, sourceLeafId, target, subject } = params;
  const place: TilingHeld<string> | undefined = target?.place;
  if (target == null || place == null || place.kind === "home" || target.leafId === sourceLeafId) {
    return null;
  }
  const drag =
    params.drag != null && params.drag.lift.tree.layout != null && sameLayoutTree(params.drag.lift.tree.layout, layout)
      ? params.drag
      : createLayoutTilingDrag({
          layout,
          sourceLeafId,
          subject,
          container: params.container,
          config: params.config,
          ...(params.tiles != null ? { tiles: params.tiles } : {}),
          ...(params.still != null ? { still: params.still } : {}),
          ...(params.foldOrder != null ? { foldOrder: params.foldOrder } : {}),
          ...(params.groupOnDrop === false ? { groupOnDrop: false } : {}),
        });
  const after: TilingAfter<TilingDragTree, string> | null = drag?.after(place) ?? null;
  return after != null && after.refusal == null && after.tree.layout != null ? after : null;
}

/**
 * The layout tree `dragMode: "preview"`'s overlays draw for `target`: the tree a release on it commits
 * ({@link deriveDropCommitTree}'s `after(place).tree`, from the same drag), or null when a release there commits
 * nothing, so nothing is drawn.
 * @internal
 */
export function deriveDropPreviewTree(
  params: Omit<Parameters<typeof deriveDropCommitTree>[0], "sourceLeafId"> & { readonly sourceLeafId: string | null },
): TilingLayoutNode | null {
  const sourceLeafId: string | null = params.sourceLeafId;
  return sourceLeafId == null ? null : deriveDropCommitTree({ ...params, sourceLeafId });
}

/**
 * The still panes of `layout`: the leaf ids that take part in no move (neither a moved subject nor a place's target),
 * by a drag, the keyboard or a command. The drag takes their tiles as its `still` panes ({@link tilingStillTiles}).
 *
 * A pane is still iff it is itself statically sized: a leaf static in either dimension, or a group static in either
 * dimension by its own sizing (marked on its active member). A collapsed leaf's collapse-forced along-axis pin is a
 * known extent, not a content size, so only its cross dimension counts.
 *
 * No split stills the panes under it, its own sizing included: the layout lays every split out, a child static along
 * the split without a pixel size as a ratio side (`resolveLayoutGeometry`), so whatever it lays out a move may
 * take.
 * @internal
 */
export function collectStaticGatedLeafIds(layout: TilingLayoutNode): ReadonlySet<string> {
  const gated = new Set<string>();

  function walk(node: TilingLayoutNode, parentAxis: TilingSplitAxis | undefined): void {
    if (node.kind === "leaf") {
      const selfStatic: boolean =
        node.collapsed === true && parentAxis != null
          ? isStaticInDimension(node, crossAxisDimension(parentAxis))
          : isStaticInDimension(node, "width") || isStaticInDimension(node, "height");
      if (selfStatic) {
        gated.add(node.id);
      }
      return;
    }
    if (node.kind === "group") {
      if (isStaticInDimension(node, "width") || isStaticInDimension(node, "height")) {
        gated.add(node.activeMemberId);
      }
      return;
    }
    walk(node.first, node.axis);
    walk(node.second, node.axis);
  }

  walk(layout, undefined);
  return gated;
}

/** The drag's still panes (they take no drop): the tiles of the still leaves `gated` of `layout`. @internal */
export function tilingStillTiles(layout: TilingLayoutNode, gated: ReadonlySet<string>): (tile: string) => boolean {
  const tiles: Set<string> = new Set<string>();
  for (const id of gated) {
    const tile: string | undefined = leafOfLeafId(layout, id)?.tileId;
    if (tile != null) {
      tiles.add(tile);
    }
  }
  return (tile: string): boolean => tiles.has(tile);
}

/**
 * A user move that is not a pointer drag, by leaf ids. Each is the drag of a subject to one place, and commits what
 * that drag's release there commits ({@link resolveTilingMove}):
 * - `swap-panes`: the source pane swaps with the target (the drag's swap onto the target);
 * - `insert-adjacent`: the source pane goes beside the target on `placement`'s side;
 * - `move-mode`: keyboard move mode's commit, beside the target on `placement`'s side; a pane of a tab group of two or
 *   more moves its whole group, as its title bar drags it.
 * @internal
 */
export type TilingKeyboardMove =
  | { readonly kind: "swap-panes"; readonly sourceLeafId: string; readonly targetLeafId: string }
  | {
      readonly kind: "insert-adjacent" | "move-mode";
      readonly sourceLeafId: string;
      readonly targetLeafId: string;
      readonly placement: TilingMovePlacement;
    };

/** The drag a {@link TilingKeyboardMove} is: its source, its subject and its place (keyed by tile id). @internal */
export interface TilingMovePlace {
  readonly sourceLeafId: string;
  readonly subject?: "group";
  readonly place: Exclude<TilingHeld<string>, { kind: "home" }>;
}

/**
 * The drag a keyboard or command move is: the subject (a pane, or for move mode a pane's group of two or more) and the
 * place on the target leaf's tile. Null when the source or the target is not in `layout`.
 * @internal
 */
export function tilingMovePlaceOf(layout: TilingLayoutNode, move: TilingKeyboardMove): TilingMovePlace | null {
  const source: TilingLeafNode | null = leafOfLeafId(layout, move.sourceLeafId);
  const target: TilingLeafNode | null = leafOfLeafId(layout, move.targetLeafId);
  if (source == null || target == null) {
    return null;
  }
  const at: string = target.tileId;
  const place: Exclude<TilingHeld<string>, { kind: "home" }> =
    move.kind === "swap-panes" ? { kind: "swap", at } : { kind: "beside", at, side: move.placement };
  const group: TilingGroupNode | null = move.kind === "move-mode" ? findGroupContainingLeaf(layout, source.id) : null;
  return group != null && group.members.length >= 2
    ? { sourceLeafId: source.id, subject: "group", place }
    : { sourceLeafId: source.id, place };
}

/** A keyboard or command move's verdict: the tree it commits, or why it commits nothing. @internal */
export type TilingMoveResult =
  | { readonly layout: TilingLayoutNode; readonly refusal: null }
  | { readonly layout: null; readonly refusal: TilingRefusal<string> };

/**
 * The one move rule for a keyboard or command move: the tree a pointer drag of the same subject to the same place
 * commits (`after(place).tree` of placement's `tilingDrag`, on the same stage, `min` and still panes), and its
 * refusal when that place is refused (`fit`, `still`, `self`, `missing`). A still source
 * is refused `still`, as a drag never lifts it; a source or target not in `layout` is refused `missing`. The caller
 * reconciles the tree as a drop's commit does (`normalizeLayout`).
 * @internal
 */
export function resolveTilingMove(params: {
  readonly layout: TilingLayoutNode;
  readonly move: TilingKeyboardMove;
  readonly container: { readonly width: number; readonly height: number };
  readonly config: TilingLayoutConfig;
  /** Optional live per-tile minimum/maximum bounding boxes. */
  readonly tiles?: TilingTileSizingSource;
  /** The still leaves ({@link collectStaticGatedLeafIds}); computed from `layout` when left out. */
  readonly gated?: ReadonlySet<string>;
}): TilingMoveResult {
  const { layout, move } = params;
  const gated: ReadonlySet<string> = params.gated ?? collectStaticGatedLeafIds(layout);
  const found: TilingMovePlace | null = tilingMovePlaceOf(layout, move);
  if (found == null) {
    return { layout: null, refusal: { code: "missing" } };
  }
  if (gated.has(found.sourceLeafId)) {
    return { layout: null, refusal: { code: "still" } };
  }
  const drag: TilingDrag<TilingDragTree, string> | null = createLayoutTilingDrag({
    layout,
    sourceLeafId: found.sourceLeafId,
    ...(found.subject != null ? { subject: found.subject } : {}),
    container: params.container,
    config: params.config,
    ...(params.tiles != null ? { tiles: params.tiles } : {}),
    still: tilingStillTiles(layout, gated),
  });
  if (drag == null) {
    return { layout: null, refusal: { code: "missing" } };
  }
  const after: TilingAfter<TilingDragTree, string> = drag.after(found.place);
  if (after.refusal != null) {
    return { layout: null, refusal: after.refusal };
  }
  return after.tree.layout == null ? { layout: null, refusal: { code: "missing" } } : { layout: after.tree.layout, refusal: null };
}
