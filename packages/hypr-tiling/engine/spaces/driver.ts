import type { PlacementLayout, PlacementRefusal, PlacementSolver, PlacementStack } from "@n-uf/placement/solver";
import type { TilingRect } from "../leaf-geometry/types";
import type {
  TilingDimension,
  TilingFitToContent,
  TilingFocusDirection,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingMinBBoxPx,
  TilingMovePlacement,
  TilingPaneFit,
  TilingPaneSizing,
  TilingResizeFloor,
  TilingTileSizingSource,
} from "../types";

/**
 * What belongs to a pane and goes with it from place to place: every field of a `TilingLeafNode` but its ids. A driver
 * that has no use for one keeps it, so a pane comes back from any kind of space as it went in.
 */
export interface SpaceSeatTraits {
  readonly sizing?: TilingPaneSizing;
  readonly minBBoxPx?: TilingMinBBoxPx;
  readonly resizeFloor?: TilingResizeFloor;
  readonly collapsed?: boolean;
  /** What a collapsed pane expands to: without it a pin set before the collapse is lost on the way. */
  readonly collapsedRestore?: TilingPaneSizing;
  readonly collapsedDimension?: TilingDimension;
}

/** One pane's seat in one workspace. Its key in every layout, drag and arrival is its tile id. */
export interface SpaceSeat {
  readonly leafId: string;
  readonly tileId: string;
  readonly traits: SpaceSeatTraits;
}

/** A tab group: its members are tile ids in tab order. */
export interface SpaceStack extends PlacementStack<string> {
  /** The pin of the slot the group fills. */
  readonly sizing?: TilingPaneSizing;
}

/** What moves between spaces: one pane, or a whole tab group with its seats in tab order (at least one). */
export type SpaceCargo =
  | { readonly kind: "pane"; readonly seat: SpaceSeat }
  | {
      readonly kind: "stack";
      readonly id: string;
      readonly seats: ReadonlyArray<SpaceSeat>;
      readonly activeTileId: string;
      readonly sizing?: TilingPaneSizing;
    };

/**
 * Where cargo arrives. Every driver takes every arrival: a tile that is not there reads as `end`, and a side or a stack
 * the kind has no form of reads as the nearest place it does have.
 */
export type SpaceArrival =
  | { readonly kind: "start" }
  | { readonly kind: "end" }
  | { readonly kind: "beside"; readonly tileId: string; readonly side: TilingMovePlacement }
  /** Stacked with that tile, last and shown. */
  | { readonly kind: "into"; readonly tileId: string };

/** What a space is laid out in. Its solver reads it once: take a new solver when any of it changes. */
export interface SpaceContext {
  /** The stage, px. */
  readonly area: TilingRect;
  readonly config: TilingLayoutConfig;
  /** Live least and most sizes, by tile. */
  readonly tiles?: TilingTileSizingSource;
  /** Tile ids to keep open first, for a kind that folds. */
  readonly keepOpen?: ReadonlyArray<string>;
}

/** A divider or an edge a pointer or a key can drag. */
export interface SpaceHandle {
  readonly id: string;
  /** In content coordinates, as the layout's panes. */
  readonly rect: TilingRect;
  /** The axis it moves along. */
  readonly axis: "x" | "y";
}

/** A model after a change, and the first pane the change leaves under its least size. */
export interface SpaceChange<TModel> {
  readonly model: TModel;
  readonly short: TilingPaneFit | null;
}

/** Resizing by handle. A kind without it has no handles. */
export interface SpaceResize<TModel, TLayout> {
  handles(model: TModel, layout: TLayout, context: SpaceContext): ReadonlyArray<SpaceHandle>;
  /** `model` with the handle moved `deltaPx` along its axis from where `model` draws it, each side stopping at its bounds. */
  drag(model: TModel, handleId: string, deltaPx: number, context: SpaceContext): TModel;
}

/**
 * One kind of workspace space: how its model lists, takes and gives up seats, how it is laid out and dragged (through
 * placement's solver), and how it is stored. Every function is pure. `null` stands for an empty model throughout.
 *
 * The workspace set calls only the seat and storage members, so a new kind needs no change there.
 */
export interface SpaceDriver<
  TModel,
  TPlace = unknown,
  TLayout extends PlacementLayout<string> = PlacementLayout<string>,
  TRefusal extends PlacementRefusal = PlacementRefusal,
> {
  /** The kind's name, as stored. Unique in a registry. */
  readonly kind: string;
  /** The version of what `write` gives. */
  readonly version: number;

  /** Every seat in reading order, a stack's members in tab order. */
  seats(model: TModel): ReadonlyArray<SpaceSeat>;
  /** The stacks, in reading order. A kind without them gives none, and takes a stack as loose panes in tab order. */
  stacks(model: TModel): ReadonlyArray<SpaceStack>;
  /** `model` with `cargo` at `at`. Never refuses. None of the cargo's tiles may be in `model`. */
  insert(model: TModel | null, cargo: SpaceCargo, at: SpaceArrival): TModel;
  /** `model` without those tiles, `null` when nothing is left. The same object when it holds none of them. */
  remove(model: TModel, tileIds: ReadonlyArray<string>): TModel | null;
  /** A model that shows `seats` in that order with fair shares, `null` for none: what a broken space is rebuilt as. */
  build(seats: ReadonlyArray<SpaceSeat>): TModel | null;
  /** Whether `model` is well formed: ids there and unique, sizes in range. */
  sound(model: TModel): boolean;

  /** Layout, hit test and drops, for placement's `placementDrag`. */
  solver(context: SpaceContext): PlacementSolver<TModel | null, string, TPlace, TLayout, TRefusal>;

  /** `model` as JSON-ready data. */
  write(model: TModel): unknown;
  /** What `write` gave at `version`, type-checked, or `null` when it can't be read. */
  read(value: unknown, version: number): TModel | null;
  /** Whether two models are the same, sizes and traits included. */
  same(a: TModel, b: TModel): boolean;

  readonly resize?: SpaceResize<TModel, TLayout>;
  /** Sizes from what each pane asks for. A kind without it keeps its sizes. */
  fit?(model: TModel, fit: TilingFitToContent, context: SpaceContext): SpaceChange<TModel>;
  /** The tile focus moves to. Default: placement's `neighbor` over the layout's panes. */
  neighbor?(model: TModel, layout: TLayout, from: string, direction: TilingFocusDirection): string | null;
}

/** A driver whose model type is not known here. A model must only ever be given to the driver of its own kind. */
export type AnySpaceDriver = SpaceDriver<unknown>;

/** The kinds a host works with. */
export interface SpaceRegistry {
  /** The driver of a workspace stored as a `layout` tree; an unreadable space is rebuilt with it. */
  readonly layout: SpaceDriver<TilingLayoutNode>;
  readonly kinds: ReadonlyArray<string>;
  /** The driver of `kind`, or `null` for a kind this host doesn't know. */
  get(kind: string): AnySpaceDriver | null;
}
