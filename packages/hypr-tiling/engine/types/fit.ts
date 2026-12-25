import type { TilingSpringLoadCapability } from "../workspace-spring-load";
import type { TilingDimension, TilingTileSpec } from "./space";

/**
 * React-free, DOM-free lookup of live per-tile minimum and maximum
 * bounding-box constraints accepted by pure `./engine` geometry, fold,
 * normalize, equivalence, persistence, and integrity helpers. Any
 * `ReadonlyArray<TilingTile>` or `ReadonlyMap<string, TilingTile>` passes
 * directly with zero conversion.
 */
export type TilingTileSizingSource =
  | ReadonlyArray<Pick<TilingTileSpec, "id" | "minBBoxPx" | "maxBBoxPx">>
  | ReadonlyMap<string, Pick<TilingTileSpec, "minBBoxPx" | "maxBBoxPx">>;

/**
 * Backwards-compatible alias for {@link TilingTileSizingSource}.
 *
 * @deprecated Use {@link TilingTileSizingSource}.
 */
export type TilingTileMinBBoxSource = TilingTileSizingSource;

/**
 * Per-axis fold floor (CSS px): a pane narrower than `width` (side by side) or
 * shorter than `height` (stacked) folds.
 */
export interface TilingFoldMinPanePx {
  /** Minimum width (CSS px) a pane keeps beside a sibling before the split folds. */
  width: number;
  /** Minimum height (CSS px) a pane keeps above or below a sibling before the split folds. */
  height: number;
}

/**
 * How a layout folds where it doesn't fit ({@link TilingLayoutConfig.fold}).
 */
export interface TilingFoldConfig {
  /**
   * The floor each pane needs along a split's axis while folding is on, as
   * one value for both axes or per axis. A split folds only when folding
   * keeps more panes on their floors than keeping it, counting what the
   * splits inside it can fold. Each pane's floor, most specific first: a
   * static child's px pin along the axis (a collapsed leaf's title bar), a
   * leaf's own {@link TilingLeafNode.minBBoxPx}, its live
   * {@link TilingTileSpec.minBBoxPx}, the split's
   * {@link TilingSplitNode.minPaneSizePx}, this value, then
   * {@link TilingLayoutConfig.minPaneSizePx} (a direct-child tab group takes
   * the largest floor across all its members; a group with no active member
   * keeps its floor too). The fold floor is its own: `resizeFloor` and
   * `collapsedExtentPx`, which bound a resize, don't enter it (resize floors
   * larger than these can still hold a divider back). A split that stays
   * open but whose drawn ratio leaves a side short is laid out with its
   * boundary moved from where it is drawn just far enough.
   */
  minPanePx?: number | TilingFoldMinPanePx;
  /**
   * Thickness (CSS px) of the spine a folded side becomes, across the split's
   * axis. Undefined → {@link TILING_DEFAULT_FOLD_SPINE_PX}.
   */
  spineSizePx?: number;
  /**
   * How a rail shares its length when it holds many spines:
   * - `"shrink"` (default): the segments share the rail equally, however short
   *   each gets; the rail never scrolls, so every segment is drawn and hit
   *   where it is.
   * - `"scroll"`: no segment is shorter than {@link TilingFoldConfig.spineSegmentMinPx} (nor
   *   than the rail): where they would be, every segment of that rail is that
   *   long and the rail scrolls natively along its length. A drag over the
   *   rail reads the pane drawn under the pointer at the rail's scroll
   *   offset. When the rail's content changes (a fold opens, a pane comes or
   *   goes), the browser keeps the offset where the new content still reaches
   *   it and clamps it to the new end where it does not; content that fits
   *   the rail again resets it to 0, and it is not restored when the content
   *   grows again. A rail across the layout scrolls left to right on a
   *   right-to-left page too.
   *
   * Either way a label longer than its segment ends in an ellipsis; the full
   * title is the segment's tooltip and accessible name. Only segments change:
   * no open pane, fold or order does.
   */
  spineSegments?: "shrink" | "scroll";
  /**
   * The least length (CSS px) of a spine segment along its rail under
   * `spineSegments: "scroll"` (a touch target); read only there. Undefined →
   * 44.
   */
  spineSegmentMinPx?: number;
  /**
   * Parking a held pane on a spine opens it. While a pane is dragged, holding
   * it on a spine segment drawn on screen for `dwellMs` opens that segment's
   * pane, as a click on the segment would; it stays open for the rest of the
   * drag, and a drop lands with the held pane first and the opened pane
   * second. A rail under `spineSegments: "scroll"` also scrolls while the
   * held pointer is near either of its ends. The same shape as the tab
   * gesture's `interaction.workspaces.springLoad`, but on by default:
   * undefined → `{ dwellMs: 500 }`; an object overrides `dwellMs` (nullish
   * keeps 500, a negative value reads 0); `false` or `null` → off. Off, a
   * pane drawn folded is reached only through a frame that draws it open.
   */
  springLoad?: TilingSpringLoadCapability | null;
}

/** Default spine thickness (CSS px) when {@link TilingFoldConfig.spineSizePx} is undefined. */
export const TILING_DEFAULT_FOLD_SPINE_PX: number = 30;

/**
 * The payload of {@link TilingRendererCommonProps.onPaneCollapsedChange}: which leaf
 * changed collapse state and its NEW state. Emitted after the collapse edit is
 * reported via `onLayoutChange`, so a host reacting here (e.g. retitling the
 * pane) reads a consistent post-edit world.
 */
export interface TilingPaneCollapsedChangeEvent {
  /** The leaf node id whose collapse state changed. */
  readonly leafId: string;
  /** The leaf's new collapse state — `true` collapsed to titlebar-only, `false` expanded. */
  readonly collapsed: boolean;
}

/**
 * Which split axes a fit to content may write ratios for (default `"both"`).
 * `"vertical"` writes only vertical splits (leaving horizontal splits untouched);
 * `"horizontal"` writes only horizontal splits (leaving vertical splits untouched).
 */
export type TilingFitAxes = "both" | "vertical" | "horizontal";

/**
 * What each pane asks for when computing start ratios for a layout tree.
 * Read only while a fit runs.
 */
export interface TilingFitToContent {
  /** A tile's natural size in CSS px, title bar and borders included (same box as its least size). `0` asks for nothing. */
  readonly natural: (tileId: string) => { readonly width: number; readonly height: number };
  /** Whether a tile absorbs spare room along a dimension. Default: no tile grows. */
  readonly grows?: (tileId: string, dimension: TilingDimension) => boolean;
  /** Which split axes to fit. Default: `"both"`. */
  readonly axes?: TilingFitAxes;
}

/**
 * A pane that comes up smaller than what it is owed: its least size, or its size before the change where that is
 * smaller. Reported by {@link TilingPaneShortEvent}.
 */
export interface TilingPaneFit {
  /** Always `"fit"`: the shortfall is one of room. */
  readonly code: "fit";
  /** The pane that comes up short: its tile id (`TilingLeafNode.tileId`), not its leaf id. */
  readonly pane: string;
  /** `"width"` or `"height"`: the dimension it is short along, width first where both fall short. */
  readonly dimension: "width" | "height";
  /** What the pane is owed in that dimension, px. */
  readonly needs: number;
  /** What the change's layout gives it there, px. */
  readonly gets: number;
}

/**
 * The payload of {@link TilingRendererCommonProps.onPaneShort}: a pane came up
 * short of its least size, once per request.
 *
 * - `cause: "expand"`: an expand (the title-bar control, a key, a `dispatch`,
 *   or the divider between two collapsed panes, which may report both) where
 *   the pane opened under its least size (`applied: true`) or stayed collapsed
 *   because it would get no more than its title bar (`applied: false`).
 * - `cause: "drop"`: a drop released where it would leave a pane under what it
 *   is owed, so nothing changed (`applied` is always `false`). Reported on the
 *   release only, never while the pane is held.
 * - `cause: "fit-to-content"`: a `fit-to-content` command whose layout leaves
 *   one or more panes under their least size. The fit is committed all the
 *   same (`applied` is always `true`), and only the first such pane is
 *   reported.
 *
 * `leafId` is the pane acted on (the one expanded, or the one dragged; for a
 * fit, the first short leaf in tree reading order);
 * `short.pane` is the tile that comes up short, with the `dimension` it is
 * short along, what it `needs` and what it `gets` (px). Never reported for an
 * expand that gets its least size, an accepted drop, a drop refused for a
 * reason other than room, or a fit that changes no ratio.
 */
export interface TilingPaneShortEvent {
  /** What asked for the change. */
  readonly cause: "expand" | "drop" | "fit-to-content";
  /**
   * The leaf acted on: the one expanded, or the one dragged. For
   * `"fit-to-content"`: the first short leaf in tree reading order.
   */
  readonly leafId: string;
  /** `true` where the change was made and the pane is cramped; `false` where nothing changed. */
  readonly applied: boolean;
  /** The pane that comes up short (a tile id), along which dimension, and by how much. */
  readonly short: TilingPaneFit;
}
