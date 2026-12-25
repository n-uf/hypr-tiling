/** What a drag's hit session is built from and what it holds. */
import type { DragIntent } from "@n-uf/motion/drag";
import type {
  RailOffset,
  TilingBasis,
  TilingDrag,
  TilingHit,
  TilingHitTarget,
  TilingLaidOut,
} from "@n-uf/placement/tiling";
import type { DragSubject } from "../../engine/drag-machine";
import type { TilingRect } from "../../engine/leaf-geometry";
import type { FrozenTileSizingMap } from "../../engine/least-size";
import type { TilingDragPartGeometry, TilingDragTree } from "../../engine/tiling-drag-tree";
import type {
  ResolvedTilingDropHitZoneGeometryCapability,
  TilingDragPreview,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingPaneFit,
  TilingPaneFootprint,
  TilingTileSizingSource,
} from "../types";

/** What a drag's hit is built from, as the render last saw it. @internal */
export interface DragHitInputs {
  readonly layout: TilingLayoutNode;
  readonly config: TilingLayoutConfig;
  /** Optional live per-tile minimum/maximum bounding boxes (frozen on lift in {@link createDragHitSession}). */
  readonly tiles?: TilingTileSizingSource;
  readonly width: number;
  readonly height: number;
  readonly basis: TilingBasis;
  /** The drop preview: like the basis, the drag keeps the one it was lifted with. Omitted: the indicator. */
  readonly preview?: TilingDragPreview;
  readonly geometry: ResolvedTilingDropHitZoneGeometryCapability;
  readonly gated: ReadonlySet<string>;
  /** Whether grouping is on: with it off no tab strip or host drop element takes a join, so no part is measured. */
  readonly grouping: boolean;
  /**
   * `grouping.groupOnDrop`: with `false` no part forms or joins a group; only a dragged tab's own strip takes it back
   * (a reorder). Absent: `true`.
   */
  readonly groupOnDrop?: boolean;
  /** Every pane's slot at the lift (viewport layout px), by leaf id. */
  readonly footprints: ReadonlyMap<string, TilingPaneFootprint>;
  /**
   * With `config.fold`, the order the lift is laid out with (tile ids, keep-open first): the order `layout` is drawn
   * with for a pickup, Open first for a pane carried in. Like the basis, the drag keeps the one it was lifted with.
   */
  readonly foldOrder: ReadonlyArray<string>;
  /** Each rail's scroll offset as drawn, read at every hit read (`TilingDragOptions.railOffset`). */
  readonly railOffset?: RailOffset<string>;
  /** For a pane carried in, the tiles it carries. */
  readonly carried?: ReadonlyArray<string> | null;
  /** How many spines a park opened during this drag before this session (default 0). */
  readonly opens?: number;
  /** The lift before any open, kept across opens (default: this session's own lift). */
  readonly arrival?: DragLiftOrder;
  /** After an open: the segment the pointer parked on, until it leaves it (default: none). */
  readonly settle?: DragSettle | null;
  /**
   * Where the hit's hold starts: `"home"` for a pickup (the lift is on screen; placement starts from nothing held when
   * the drag has no home). Left out for a session made in mid-drag (an open, a rebuild, an arrival), which starts from
   * nothing held and reads at once.
   */
  readonly start?: "home";
}

/** A lift's fold order and the panes it draws open. @internal */
export interface DragLiftOrder {
  readonly order: ReadonlyArray<string>;
  readonly open: ReadonlySet<string>;
}

/**
 * The settle after an open: the pane opened (the key the dwell fired on) and the box of its segment as painted when the
 * open fired. Until the pointer first leaves the box, nothing is held, the frame is the rebuilt base and no dwell runs.
 * @internal
 */
export interface DragSettle {
  readonly key: string;
  readonly box: TilingRect;
}

/** One drag's hit: built at the lift, with the intent the pointer goes through, and whether it holds home now. @internal */
export interface DragHitSession {
  readonly layout: TilingLayoutNode;
  readonly config: TilingLayoutConfig;
  /** Normalized lift-time snapshot of live per-tile minimum/maximum bounding boxes, frozen for this drag session. */
  readonly tiles: FrozenTileSizingMap | undefined;
  readonly sourceLeafId: string;
  readonly subject: DragSubject | undefined;
  readonly basis: TilingBasis;
  /** The lift's fold order (see {@link DragHitInputs.foldOrder}), kept for the drag. */
  readonly foldOrder: ReadonlyArray<string>;
  /** The rail offsets the hit reads, kept for the drag. */
  readonly railOffset: RailOffset<string> | undefined;
  /** For a pane carried in, the tiles it carries (its lift is laid out Open first); else null. */
  readonly carried: ReadonlyArray<string> | null;
  /** The drop preview at the lift: what the frame draws (the pane settled in a slot, the indicator's mark, the wash). */
  readonly preview: TilingDragPreview;
  readonly width: number;
  readonly height: number;
  /** The parts as measured once at the lift: a rebuild during the drag lays them on its new rects, reading no DOM. */
  readonly parts: TilingDragPartGeometry;
  readonly drag: TilingDrag<TilingDragTree, string>;
  readonly hit: TilingHit<TilingDragTree, string>;
  readonly intent: DragIntent<TilingHitTarget<string>>;
  atHome: boolean;
  /** The pane whose spine segment the last read found under the pointer (placement's `folded`), else null. */
  folded: string | null;
  /** The frame the last read draws (`hit.drawn(read)`), else null before the first read. */
  frame: TilingLaidOut<TilingDragTree, string> | null;
  /** How many spines a park opened during this drag, this session's own open included. */
  readonly opens: number;
  /** The lift before any open: a cancelled carry ends on it. */
  readonly arrival: DragLiftOrder;
  /** Whether the drag ended by a release (not Escape or another cancel): set as the release is dispatched. */
  released: boolean;
  /** The last read's refusal for want of room (the pane it would squeeze), else null. Reported on a release only. */
  refusedFit: TilingPaneFit | null;
  /** The settle after this session's open, until the pointer leaves its box; else null. */
  settle: DragSettle | null;
}
