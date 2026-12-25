/** Where a pane sits and how big it may be: sizing, placement, the tile it shows, and hovers outside the board. */

/** The two layout dimensions a pane can be sized along, independent of split axis. */
export type TilingDimension = "width" | "height";

/**
 * Per-dimension sizing mode for a node placed inside a split.
 *
 * - `"flexible"` — the node shares space by ratio along the split axis and
 *   stretches/reflows along the cross axis (the default for every dimension).
 * - `"static"` — the node is sized to its INTRINSIC/CONTENT extent along that
 *   dimension; it is excluded from ratio distribution and resize dividers when
 *   the static dimension runs ALONG the parent split axis, and simply
 *   content-sizes (no stretch) when the static dimension is the CROSS axis.
 */
export type TilingPaneSizingMode = "static" | "flexible";

/**
 * Per-dimension sizing declaration for a node. Each dimension is independent:
 * a pane can be static in `height`, in `width`, or in both. An undefined
 * dimension defaults to `"flexible"`.
 *
 * The object shape is chosen over an axis list (e.g. `staticAxes: ("width" |
 * "height")[]`) because it is explicit per-dimension, self-documenting at the
 * call site (`sizing: { height: "static" }`), and lets a dimension be stated
 * `"flexible"` explicitly rather than only inferred from absence.
 */
export interface TilingPaneSizing {
  /** Sizing mode for the WIDTH dimension. Undefined → `"flexible"`. */
  width?: TilingPaneSizingMode;
  /** Sizing mode for the HEIGHT dimension. Undefined → `"flexible"`. */
  height?: TilingPaneSizingMode;
  /**
   * Pinned WIDTH in CSS px, captured from the pane's measured bounding box at the
   * moment the user freezes the pane via the title-bar STATIC W / BOTH control.
   * Only meaningful when `width === "static"`. When present, the pane is drawn
   * at this pixel extent (a measured bbox FREEZE) as far as its box allows: along
   * a split it gives way only as far as its neighbour needs and comes back when
   * the box grows; across a split it is drawn no wider than the split's box. A
   * collapsed pane's pin (its title bar) is kept exactly. Undefined → no usable
   * pin: the split lays the pane out by its ratio.
   */
  widthPx?: number;
  /**
   * Pinned HEIGHT in CSS px, captured from the pane's measured bounding box at the
   * moment the user freezes the pane via the title-bar STATIC H / BOTH control.
   * Only meaningful when `height === "static"`. See `widthPx`.
   */
  heightPx?: number;
}

/**
 * The four title-bar sizing actions a pane offers for ITSELF (no target-pane
 * indirection — the pane the control lives in is the target):
 *
 * - `"flexible"` — clear any pinned dimension and return the pane to ratio
 *   distribution (FLEX).
 * - `"static-height"` — freeze the pane's height to its measured bbox px.
 * - `"static-width"` — freeze the pane's width to its measured bbox px.
 * - `"static-both"` — freeze both dimensions to the measured bbox.
 */
export type TilingTitleBarSizingMode = "flexible" | "static-height" | "static-width" | "static-both";

/** Pane cycle direction for the reading-order ring (next / previous, wraparound). */
export type TilingPaneCycleDirection = "next" | "previous";

/**
 * Per-pane identity accent. A closed, typed palette so a consumer can drive a
 * picker from the enumerable `TILING_TILE_ACCENTS` list (exported from the
 * renderer) with exhaustive type-checking — adding a member here forces every
 * accent theme map to cover it.
 */
export type TilingTileAccent =
  | "cyan"
  | "sky"
  | "violet"
  | "indigo"
  | "emerald"
  | "amber"
  | "rose"
  | "pink";

/**
 * Closed set of built-in visual theme ids for the renderer. A theme bundles the
 * class-string tokens for every surface (pane shell, header, focus frame,
 * drag chrome, dividers, root, tab strip) plus the accent-composition resolvers. The
 * token interfaces + registry live in `./theme`; this union is the central
 * contract a consumer types its `themeId` state against.
 */
export type TilingThemeId = "neon-terminal" | "clean-flat" | "mosaic";

/**
 * A pickable accent paired with a human label and a solid Tailwind background
 * class for rendering a swatch dot — the generic metadata a palette control
 * (e.g. a host accent picker) iterates to offer accent selection.
 */
export interface TilingTileAccentSwatch {
  /** The accent this swatch selects. */
  accent: TilingTileAccent;
  /** Human-readable label for the swatch (e.g. in a picker). */
  label: string;
  /** Tailwind background class rendering the solid swatch dot. */
  swatchClassName: string;
}

/**
 * A tile as the engine reads it: identity, title, accent and size limits, with no view content. The React tile
 * (`TilingTile`) extends it with what the pane draws. Only `id` and `title` are required.
 */
export interface TilingTileSpec {
  /** Stable tile identity; leaf nodes reference a tile by this `id`. */
  id: string;
  /** Title shown in the pane header / tab. */
  title: string;
  /** Optional one-line description surfaced by the default tile chrome. */
  description?: string;
  /** Optional per-tile identity accent. Falls back to `"cyan"` when omitted. */
  accent?: TilingTileAccent;
  /** Optional text rows for the default tile body. Falls back to `[]`. */
  rows?: ReadonlyArray<string>;
  /**
   * How this pane looks while it is held in a drag. When set, it beats the
   * renderer's {@link TilingRendererCommonProps.heldLook} for this pane
   * (`"auto"` included); omit it to follow the renderer. Under the snap
   * preview a `"fade"` falls back to `"auto"`, as the renderer's does. See
   * {@link TilingHeldLook}.
   */
  heldLook?: TilingHeldLook;
  /**
   * Live per-tile minimum bounding box (CSS px), read off `tiles` without
   * writing into {@link TilingLayoutNode} or persisting to storage. Never
   * emits `onLayoutChange` at rest.
   *
   * Resolved independently per dimension with this precedence (most specific
   * wins):
   * 1. {@link TilingLeafNode.minBBoxPx} — an explicit floor stored on the leaf.
   * 2. `tile.minBBoxPx` (this field) — the tile's live minimum.
   * 3. {@link TilingSplitNode.minPaneSizePx} — pinned to the boundary split (`>= 0`).
   * 4. {@link TilingFoldConfig.minPanePx} — while folding is on (least size and fold floors).
   * 5. {@link TilingLayoutConfig.minPaneSizePx} — the library-wide default.
   *
   * An `undefined`, non-positive, or non-finite component falls through
   * independently per dimension. Read by moves (drag, keyboard move mode,
   * move commands), collapsed-pane expands, non-kept static pin give-way,
   * folding ({@link TilingLayoutConfig.fold}), and interactive resize under
   * `resizeFloor: "body"`; a direct-child tab group takes the largest floor
   * across all its members. Under the default `resizeFloor: "chrome"` a
   * person's own resize may still take the pane past this box; a move or
   * expand does not.
   *
   * Changing an active-layout tile's positive `minBBoxPx` at rest updates
   * drawn geometry, folding, `canRun`, and `canToggleCollapse` and tells
   * {@link TilingCommandHandle.subscribe} once per commit without emitting
   * `onLayoutChange`. While a pane drag is in flight, the drag freezes the
   * tile minimums captured at lift so mid-drag reflow never resets the hold;
   * updated minimums take effect once the drag ends (or on an external
   * layout, viewport, or config rebuild).
   */
  minBBoxPx?: TilingMinBBoxPx;
  /**
   * Live per-tile maximum bounding-box cap (CSS px) along splits, read off
   * `tiles` without writing into {@link TilingLayoutNode} or persisting to
   * storage. Never emits `onLayoutChange` at rest.
   *
   * Undefined, non-positive, or non-finite components mean uncapped in that
   * dimension. Minimums ({@link TilingLeafNode.minBBoxPx},
   * {@link TilingTileSpec.minBBoxPx}, split/fold/config floors) and explicit
   * static or collapsed pins always take precedence over `maxBBoxPx`.
   *
   * Along a split, user sizes smaller than the cap are kept untouched; growing
   * the container stops the pane at its cap and routes surplus to flexible
   * siblings without mutating stored split ratios. When both sides of a split
   * are capped and have surplus room, neither drops below its cap and the
   * divider stays usable across the surplus with zero dead space. A tab group
   * takes `Math.max` per dimension across all its members (uncapped =
   * `Infinity`), so switching tabs never jumps the layout.
   *
   * Changing an active-layout tile's positive `maxBBoxPx` at rest updates
   * drawn geometry, folding, `canRun`, and `canToggleCollapse` and tells
   * {@link TilingCommandHandle.subscribe} once per commit without emitting
   * `onLayoutChange`. While a pane drag is in flight, the drag freezes the
   * tile caps captured at lift so mid-drag reflow never resets the hold;
   * updated caps take effect once the drag ends (or on an external layout,
   * viewport, or config rebuild).
   */
  maxBBoxPx?: TilingMaxBBoxPx;
}

/**
 * Per-pane minimum bounding-box floor (CSS px), one optional component per
 * dimension. Used on {@link TilingLeafNode.minBBoxPx} (persisted on the tree)
 * and {@link TilingTileSpec.minBBoxPx} (live, off the tree). See
 * {@link TilingTileSpec.minBBoxPx} for the per-dimension precedence chain.
 */
export interface TilingMinBBoxPx {
  /** Minimum width (CSS px) this pane must retain. Non-positive or non-finite values fall through. */
  widthPx?: number;
  /** Minimum height (CSS px) this pane must retain. Non-positive or non-finite values fall through. */
  heightPx?: number;
}

/**
 * Live maximum bounding-box cap (CSS px), one optional component per
 * dimension. Passed on {@link TilingTileSpec.maxBBoxPx} (never written into
 * {@link TilingLayoutNode} or persisted to storage).
 */
export interface TilingMaxBBoxPx {
  /** Maximum width (CSS px) along a horizontal split when a sibling can absorb surplus. Non-positive or non-finite values mean uncapped. */
  widthPx?: number;
  /** Maximum height (CSS px) along a vertical split when a sibling can absorb surplus. Non-positive or non-finite values mean uncapped. */
  heightPx?: number;
}

/** Which edge of a target pane an inserted/moved pane lands on. */
export type TilingMovePlacement = "left" | "right" | "top" | "bottom";
/** A directional focus / move target relative to the current pane. */
export type TilingFocusDirection = "left" | "right" | "up" | "down";

/**
 * Where a leaf is seated when it enters a tree — the placement vocabulary the
 * workspace-set ops (`moveLeafToWorkspace`, `showInWorkspace`, orphan repair)
 * and the engine's `insertLeafInto` share. Each variant maps onto one existing
 * tree reducer's insert half:
 *
 * - `root` — a new root-level split on the current root's axis, the leaf on
 *   `side` (`moveLeafToRoot`). The one placement that exists in every tree;
 *   the default is `{ kind: "root", side: "second" }` (reading order: last).
 * - `adjacent` — beside `targetLeafId` on `placement`'s side, wrapping both in
 *   a new split (`insertLeafAdjacent`).
 * - `split-container` — into the existing split `splitId` on `side`
 *   (`moveLeafToSplitContainer`).
 * - `group` — appended as the active member of group `groupId`
 *   (`addLeafToGroup`).
 * - `region` — beside the reading-order first (`start`) or last (`end`) leaf
 *   of the destination tree: `left` of the first / `right` of the last, via
 *   the same path `adjacent` uses (`insertLeafAdjacent`). Reading order is
 *   the flatten `queryWorkspaceSet(set).leafIds(workspaceId)` returns (group
 *   members in tab order). When that neighbour is a group member, the group
 *   itself is the seat neighbour — wrap the group, do not enter it.
 *
 * A placement whose target (leaf / split / group id) is absent from the
 * destination tree falls back to `{ kind: "root", side: "second" }`; a `null`
 * destination becomes the bare leaf. `TILING_DEFAULT_WORKSPACE_PLACEMENT`
 * stays `{ kind: "root", side: "second" }`.
 */
export type TilingWorkspacePlacement =
  | { readonly kind: "root"; readonly side: "first" | "second" }
  | {
      readonly kind: "adjacent";
      readonly targetLeafId: string;
      readonly placement: TilingMovePlacement;
    }
  | {
      readonly kind: "split-container";
      readonly splitId: string;
      readonly side: "first" | "second";
    }
  | { readonly kind: "group"; readonly groupId: string }
  | { readonly kind: "region"; readonly region: "start" | "end" };

/** Options controlling how `insertLeafAdjacent` places an inserted leaf. */
export interface TilingInsertionOptions {
  /** When `true`, reuse the parent split's axis instead of the placement axis. */
  preserveParentSplitAxis: boolean;
  /** Ratio `[0, 1]` allotted to the inserted leaf in the new split. */
  splitRatio: number;
}

/** A measured pane rectangle in client coordinates (CSS px). */
export interface TilingPaneFootprint {
  /** Left edge (client X). */
  left: number;
  /** Top edge (client Y). */
  top: number;
  /** Width (CSS px). */
  width: number;
  /** Height (CSS px). */
  height: number;
}

/**
 * How a held pane looks for the whole drag, from the lift until it lands, so
 * it never hides what it is over — see
 * {@link TilingRendererCommonProps.heldLook}.
 *
 * - `"auto"` — `"title-bar"` when the pane draws a title bar, else `"thumbnail"`.
 * - `"title-bar"` — the pane folds to its own title bar at the pointer.
 * - `"thumbnail"` — the pane scales down to about 40 % around the grab point.
 * - `"fade"` — the pane stays full size at about 45 % opacity, under the drop
 *   indicator; under the snap preview it falls back to `"auto"`.
 * - `"none"` — the pane stays full size and solid.
 */
export type TilingHeldLook = "auto" | "title-bar" | "thumbnail" | "fade" | "none";

/** Window-client point (CSS px) the host reports for an external hover / drop. */
export interface TilingClientPoint {
  /** Horizontal window-client coordinate (CSS px). */
  readonly x: number;
  /** Vertical window-client coordinate (CSS px). */
  readonly y: number;
}

/**
 * Host-reported "pointer is over an external drop target" the ENGINE cannot
 * settle itself (a chat panel, a sidebar — anything outside the tiling tree
 * that is not a workspace tab). The host claims the leaf on release through
 * {@link TilingRendererCommonProps.onExternalDrop}. `kind` may be omitted —
 * a bare `{ targetId, point }` literal is this variant.
 */
export interface TilingExternalDropHover {
  /** Discriminant; omitted on a bare literal. */
  readonly kind?: "external";
  /** The host target's id (what `onExternalDrop` receives). */
  readonly targetId: string;
  /** Pointer position over the target (window-client CSS px). */
  readonly point: TilingClientPoint;
}

/**
 * "Pointer is over a WORKSPACE TAB" — the engine-settled external target.
 * In workspace-set mode the renderer applies `moveLeafToWorkspace(leafId,
 * workspaceId, placement)` on release and reports the next set through
 * `onWorkspacesChange` (claim-before-settle: nothing settles home, no host
 * hit-test). In single-layout mode it behaves like
 * {@link TilingExternalDropHover} — the host's `onExternalDrop` claims.
 * `targetId` is the tab's own id.
 */
export interface TilingWorkspaceTabDragHover {
  /** Discriminant. */
  readonly kind: "workspace-tab";
  /** The tab's own id. */
  readonly targetId: string;
  /** Pointer position over the tab (window-client CSS px). */
  readonly point: TilingClientPoint;
  /** The workspace the tab stands for — the `moveLeafToWorkspace` destination. */
  readonly workspaceId: string;
  /** Where in the destination tree the leaf lands. Undefined → root, second side. */
  readonly placement?: TilingWorkspacePlacement;
}

/**
 * Host-reported "pointer is over an external drop target" (a workspace tab,
 * a chat panel — anything outside the tiling tree). The engine does not
 * hit-test host chrome; the host (or `useTilingWorkspaceTabs`) drives this
 * from its own `over` state. Discriminated on `kind`; a plain
 * `{ targetId, point }` literal is the {@link TilingExternalDropHover} variant.
 */
export type TilingExternalDragHover =
  | TilingExternalDropHover
  | TilingWorkspaceTabDragHover;
