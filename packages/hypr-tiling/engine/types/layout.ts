import type { TilingFoldConfig } from "./fit";
import type { TilingDimension, TilingMinBBoxPx, TilingPaneSizing } from "./space";

/**
 * Orientation of a binary split. `"horizontal"` places its two children
 * side-by-side (a `flex-row`, resized by a width divider); `"vertical"` stacks
 * them (a `flex-col`, resized by a height divider).
 */
export type TilingSplitAxis = "horizontal" | "vertical";

/**
 * Arrangement of a split subtree's slots:
 *
 * - `"dwindle"` — the default recursive binary-split layout: each split
 *   distributes its two children along its `axis` by `ratio` (the original and
 *   only Phase-1/2 algorithm).
 * - `"master"` — a master-area + stack layout (the Hyprland `master` analog).
 *   The split's descendant slots (leaves / groups, flattened in reading order)
 *   are laid out as `masterCount` master tiles in a master area plus the
 *   remaining tiles in a stack; the split's `ratio` is reused as the master-area
 *   fraction and `masterOrientation` places the master area. The binary
 *   structure beneath a master split is flattened (ignored for geometry); it
 *   still defines slot membership + order + identity, and the reducers still
 *   operate on it.
 */
export type TilingLayoutMode = "dwindle" | "master";

/**
 * Where the master area sits in `layoutMode: "master"`. `left`/`right` divide
 * the container along WIDTH (master area a column, members stacked vertically);
 * `top`/`bottom` divide along HEIGHT (master area a row, members stacked
 * horizontally). The complement holds the stack.
 */
export type TilingMasterOrientation = "left" | "right" | "top" | "bottom";

/**
 * Which floor an interactive resize (pointer drag / keyboard) bounds a pane
 * to:
 *
 * - `"chrome"` (LIBRARY DEFAULT) — "size-out": the
 *   gutter may shrink all the way to the collapsed titlebar-only extent
 *   ({@link TilingLayoutConfig.collapsedExtentPx}), REPLACING the body floor
 *   for this leaf entirely (not layered on top of it). This is purely a
 *   resize-time ratio bound: it never touches `collapsed` / `collapsedRestore`
 *   (no auto-collapse, no state change from resize — only the
 *   titlebar-collapse control owns `collapsed`), and the pane stays
 *   flexible/ratio-based (re-grows with the window), never a
 *   `sizing: "static"` pin. Settle-on-release (snapping to a fixed size when
 *   released near the chrome floor) is intentionally NOT implemented.
 * - `"body"` — the ordinary content floor: the min-pane precedence chain
 *   ({@link TilingLeafNode.minBBoxPx} → {@link TilingTileSpec.minBBoxPx} →
 *   {@link TilingSplitNode.minPaneSizePx} →
 *   {@link TilingLayoutConfig.minPaneSizePx}). A resize cannot shrink the
 *   pane below its usable content size. Opt in per-leaf via
 *   {@link TilingLeafNode.resizeFloor} or library-wide via
 *   {@link TilingLayoutConfig.resizeFloor} for consumers that want the old
 *   content-floor behavior back.
 */
export type TilingResizeFloor = "body" | "chrome";

/**
 * Collapsed pane body MOUNT policy — lib-controlled,
 * not a per-consumer `renderTile` decision (see {@link TilingPaneBody}, which
 * is the ONE place this policy takes effect):
 *
 * - `"keep-mounted"` (default) — a collapsed pane's body stays mounted (its
 *   React subtree is preserved, only hidden via `display: none`), so
 *   scroll position, focus, form state, iframes, etc. inside the pane survive
 *   collapse/expand.
 * - `"unmount"` — a collapsed pane's body is removed from the tree entirely
 *   (like the content-visibility toggle turned off), trading state
 *   preservation for a lighter DOM / fewer live subtrees while collapsed.
 */
export type TilingCollapseBodyMode = "keep-mounted" | "unmount";

/**
 * A leaf slot: a single pane that renders one tile. The renderer's smallest
 * addressable layout unit — focus, drag, resize, and sizing all target a leaf
 * by its `id`.
 */
export interface TilingLeafNode {
  /** Node discriminant. Always `"leaf"`. */
  kind: "leaf";
  /** Stable node identity, unique within the layout tree. */
  id: string;
  /** The `TilingTile.id` this leaf renders. */
  tileId: string;
  /** Per-dimension static/flexible sizing. Undefined dimensions are flexible. */
  sizing?: TilingPaneSizing;
  /**
   * Leaf-scoped resize floor (CSS px) — a per-pane along-axis minimum that
   * TRAVELS WITH the pane across rearrange (a swap, a drop beside and a join
   * all move the leaf whole), because it is stored on the leaf node itself
   * rather than on a split boundary. When this leaf sits as a
   * DIRECT child of a split, the component that runs ALONG that split's axis
   * (`widthPx` for a `"horizontal"` split, `heightPx` for a `"vertical"`
   * split) is the effective floor for that boundary — resolved with this
   * precedence (most specific wins):
   *
   * 1. `leaf.minBBoxPx[alongDimension]` (this field) — travels with the pane.
   * 2. {@link TilingTileSpec.minBBoxPx} — live per-tile floor read off `tiles`.
   * 3. {@link TilingSplitNode.minPaneSizePx} — pinned to that split boundary.
   * 4. {@link TilingLayoutConfig.minPaneSizePx} — the library-wide default.
   *
   * An undefined or non-positive per-dimension value falls through to the
   * next precedence level.
   *
   * Both components are the pane's least size, which every move (a drag, a
   * keyboard move, an expand) reads: a move is refused only where it would
   * leave the pane under this box and smaller than it is now, and the other
   * panes give way so that it fits where it can. The cross-axis component is
   * read by moves, not by a resize. Under `resizeFloor: "chrome"` a person's
   * own resize may still take the pane past the box; a move does not.
   * Persisted alongside `sizing` so `createPersistedTilingLayout` round-trips
   * it.
   */
  minBBoxPx?: TilingMinBBoxPx;
  /**
   * Per-leaf override of which floor an interactive resize bounds this pane
   * to — wins over {@link TilingLayoutConfig.resizeFloor}.
   * Undefined falls through to the config default, itself defaulting to
   * `"chrome"`. Set `"body"` here to opt this leaf
   * back into the content floor. See {@link TilingResizeFloor} for the two
   * modes.
   */
  resizeFloor?: TilingResizeFloor;
  /**
   * Whether this leaf is COLLAPSED to titlebar-only (axis-aware). A collapsed leaf is pinned STATIC, to the chrome/titlebar
   * extent (`collapsedExtentPx`, see {@link TilingLayoutConfig}), in the
   * dimension that runs ALONG its immediate PARENT split's axis:
   *
   * - parent `vertical` (stacked) → pins `height`; its flexible sibling
   *   reclaims the freed height.
   * - parent `horizontal` (side-by-side) → pins `width`; its flexible sibling
   *   reclaims the freed width.
   *
   * This mirrors the split's own along-axis/cross-axis convention
   * (`isStaticAlongSplitAxis`) rather than always pinning `height`, so a
   * side-by-side collapse actually narrows the pane instead of leaving its full
   * column width reserved. Its body is not painted. Undefined → expanded (the
   * default). Persisted in the layout tree alongside `sizing`, so
   * `createPersistedTilingLayout` round-trips it and integrity stays sensible.
   */
  collapsed?: boolean;
  /**
   * The pre-collapse {@link TilingPaneSizing} snapshot, captured when the leaf
   * is collapsed and restored verbatim on expand (so the leaf returns to its
   * exact prior flexible/static contribution). Undefined when the leaf was
   * flexible before collapse (expand then clears the pin → flexible) or when the
   * leaf is not collapsed. Only meaningful while `collapsed === true`. It goes
   * with the pane: a collapsed pane swapped or dropped elsewhere expands to
   * its own snapshot there (each pin read along the split it lies along), and
   * the place gives the rest by its ratio.
   */
  collapsedRestore?: TilingPaneSizing;
  /**
   * Which dimension `collapsed` pinned — the along-axis dimension of the
   * immediate parent split: set when this leaf collapses, and set again when
   * the collapsed pane moves (a swap, a drop beside) under a split of the
   * other axis, where it stays collapsed along that split. Recorded
   * explicitly (rather than re-derived from `sizing` at read time) so a
   * consumer can render axis-appropriate chrome
   * (e.g. a narrow vertical titlebar for a `"width"` collapse vs. a short
   * horizontal one for `"height"`) without guessing from pixel values, which
   * would be ambiguous if an unrelated cross-axis static pin happens to equal
   * `collapsedExtentPx`. Cleared on expand. Only meaningful while
   * `collapsed === true`; exposed to custom `renderTile` panes as
   * {@link TilingRenderTileProps.collapsedDimension}.
   */
  collapsedDimension?: TilingDimension;
}

/**
 * A binary split node: divides its region between two child subtrees along
 * `axis` by `ratio`. In `layoutMode: "master"` the binary structure defines
 * slot membership/order while the master resolver drives geometry.
 */
export interface TilingSplitNode {
  /** Node discriminant. Always `"split"`. */
  kind: "split";
  /** Stable node identity, unique within the layout tree. */
  id: string;
  /** Split orientation (`"horizontal"` = side-by-side, `"vertical"` = stacked). */
  axis: TilingSplitAxis;
  /** Fraction `[0, 1]` of the region allotted to `first` along `axis`. */
  ratio: number;
  /** The first (top/left) child subtree. */
  first: TilingLayoutNode;
  /** The second (bottom/right) child subtree. */
  second: TilingLayoutNode;
  /** Optional per-split gap override (CSS px) between the two children. */
  gapPx?: number;
  /**
   * Optional per-split minimum pane extent (CSS px) enforced on resize. Sits
   * in the MIDDLE of the min-pane precedence chain: a direct child leaf's own
   * {@link TilingLeafNode.minBBoxPx} and {@link TilingTileSpec.minBBoxPx}
   * (along-axis component) win over this; this wins over
   * {@link TilingLayoutConfig.minPaneSizePx}. Unlike `minBBoxPx`, this floor
   * is pinned to THIS split boundary and does not travel with either child
   * across rearrange.
   */
  minPaneSizePx?: number;
  /** Per-dimension static/flexible sizing. Undefined dimensions are flexible. */
  sizing?: TilingPaneSizing;
  /**
   * Arrangement of this subtree's slots. Undefined → `"dwindle"` (the binary
   * split layout — every hand-authored tree + the test baseline is unchanged).
   * `"master"` lays the subtree's descendant slots out as master area + stack.
   */
  layoutMode?: TilingLayoutMode;
  /**
   * `layoutMode: "master"` only — number of slots in the master area. Undefined
   * → `1`. Clamped to `[1, slotCount]` by the resolver / reducers.
   */
  masterCount?: number;
  /**
   * `layoutMode: "master"` only — where the master area sits. Undefined →
   * `"left"`. In master mode the split's `ratio` is reused as the master-area
   * fraction along this orientation's primary axis.
   */
  masterOrientation?: TilingMasterOrientation;
}

/**
 * A group/member slot: N leaves share ONE layout slot
 * as a stacked group with a tab strip — only `activeMemberId` renders / is
 * hit-tested, the tabs switch the active member. A group is a SLOT (like a leaf),
 * so a slot in either dwindle or master layout can hold a group. Members are
 * leaves only (no nested split/group — a group of one is degenerate and collapses
 * back to a bare leaf).
 */
export interface TilingGroupNode {
  /** Node discriminant. Always `"group"`. */
  kind: "group";
  /** Stable node identity, unique within the layout tree. */
  id: string;
  /** ≥1 member; array order is the tab order. */
  members: ReadonlyArray<TilingLeafNode>;
  /** Always one of `members[].id` — the single rendered/hit-tested member. */
  activeMemberId: string;
  /** A group can be static like a leaf (per-dimension static/flexible sizing). */
  sizing?: TilingPaneSizing;
}

/**
 * A node in the layout tree: a leaf (single pane), a split (two subtrees), or a
 * group (tabbed leaves in one slot). The recursive union you own in state and
 * feed to `TilingRenderer` via the `layout` prop.
 */
export type TilingLayoutNode = TilingLeafNode | TilingSplitNode | TilingGroupNode;

/** Global geometry configuration for the renderer (the `config` prop). */
export interface TilingLayoutConfig {
  /** Gap (CSS px) painted in the gutters between panes. */
  gapPx: number;
  /**
   * Library-wide default minimum pane extent (CSS px) a resize divider will
   * not shrink a pane below — the LAST-resort fallback in the min-pane
   * precedence chain, behind a direct child's own
   * {@link TilingLeafNode.minBBoxPx}, its live {@link TilingTileSpec.minBBoxPx}
   * (along-axis component), and {@link TilingSplitNode.minPaneSizePx}.
   */
  minPaneSizePx: number;
  /**
   * Resize-handle chrome thickness (CSS px). The interactive hit-target spans
   * the full boundary gutter (`gapPx + handleSizePx`); this value is the painted
   * center strip when `resizeHandlesVisible` is on.
   */
  handleSizePx: number;
  /**
   * Collapsed titlebar-only extent (CSS px) — the along-parent-split-axis
   * extent a leaf is pinned to when COLLAPSED: `height`
   * under a stacked (vertical) parent, `width` under a side-by-side
   * (horizontal) parent (see {@link TilingLeafNode.collapsed}). Sized to the
   * pane's chrome/header extent so a collapsed pane shows just its title bar.
   * Undefined → {@link TILING_DEFAULT_COLLAPSED_EXTENT_PX}. Set it to match
   * your custom header extent when it differs from the default.
   */
  collapsedExtentPx?: number;
  /**
   * Library-wide default for which floor an interactive resize bounds a pane
   * to — a direct-child leaf's own
   * {@link TilingLeafNode.resizeFloor} wins over this. Undefined →
   * `"chrome"` (size-out to the collapsed titlebar
   * extent). Set `"body"` here to restore the old content-floor behavior
   * library-wide. See {@link TilingResizeFloor} for the two modes.
   */
  resizeFloor?: TilingResizeFloor;
  /**
   * Collapsed pane body mount policy — see
   * {@link TilingCollapseBodyMode}. Undefined → `"keep-mounted"`.
   */
  collapseBodyMode?: TilingCollapseBodyMode;
  /**
   * Folding: what a split does when its panes can't all have their
   * minimum along its axis (a phone, a narrow side panel). Undefined or
   * `false` → off: the split lays out as it always has. With a
   * {@link TilingFoldConfig} the layout keeps open the most panes it can
   * guarantee, whichever pane is focused: a split folds only when that
   * shows more panes than keeping it (counting what the splits inside it
   * can fold), and on a tie it stays open. A folded split keeps the side
   * holding focus open; the other becomes a spine on the edge where it
   * sits. A layout whose panes can all be given their fold floors is laid
   * out with nothing folded, its dividers drawn moved as far as that needs.
   * What folds depends on the layout and the container only; focus chooses
   * which side of a fold shows. Folds are never written into the layout.
   * See `resolveFoldPlan` (`./engine`).
   */
  fold?: false | TilingFoldConfig;
}

/**
 * Default collapsed titlebar-only extent (CSS px) when
 * {@link TilingLayoutConfig.collapsedExtentPx} is undefined — sized to the
 * built-in pane header height so a collapsed pane shows just its title bar.
 */
export const TILING_DEFAULT_COLLAPSED_EXTENT_PX: number = 40;

/**
 * Pane identity binding — WHICH React instance renders a tile, and whether it
 * survives the tile's slot moving in the split tree.
 *
 * - `"slot"` — a pane is rendered in place at its leaf's tree position. React
 *   reconciles the recursive split tree POSITIONALLY, so any edit that moves a
 *   leaf to a different branch (an insert drop, a group fold, a master-stack
 *   reorder) unmounts the pane at the old position and mounts a fresh instance
 *   at the new one; a swap keeps both instances but hands each the OTHER tile's
 *   props. Host content re-initializes (the "loading flash" after a drop). This
 *   is the legacy behavior and the only SSR-faithful one (server HTML carries
 *   the pane content in-slot).
 * - `"stable"` — panes are rendered ONCE each in a hidden, tile-keyed pool and
 *   their DOM node is RELOCATED into whichever slot currently shows their tile
 *   (a layout-effect `insertBefore`, never a React re-parent). The React
 *   instance — hooks, state, refs, subscriptions — is the same object through
 *   drag → drop → settle and every other tree edit; only the DOM parent
 *   changes. The browser resets the scroll offset of a node that is removed and
 *   inserted again, so the renderer reads the offsets of the pane's scrollers
 *   (its root and any scrollable descendant) before each commit and writes back,
 *   before paint and instantly, every offset the move reset; the write fires
 *   `scroll` events at those scrollers like any scroll. An offset the pane set
 *   itself is left alone, except a scroller it scrolls to 0 in a layout effect
 *   in a commit that rearranges panes (it gets its earlier offset back; scroll
 *   in `useEffect` instead). The pane's own layout effects in that commit read
 *   0. Not kept: scrollers inside a shadow root or an iframe; a scroller
 *   scrolled by code in the same frame as the move (a scroller is known from
 *   its `scroll` events); a scroller hidden by a `display: none` of its own
 *   when the pane moves. Where the browser has `Element.moveBefore` (Chrome and
 *   Edge 133+, Firefox 144+, and their current Android versions) every move the
 *   renderer makes uses it, and a pane is taken out
 *   of an element React is about to delete before it is deleted, so an iframe in
 *   the pane keeps its page and keyboard focus inside it stays. Not a reorder of
 *   keyed siblings React makes itself (a master-stack reorder): the iframe
 *   reloads there in every browser. Without `moveBefore` (Safari, every browser
 *   on iOS) a moved iframe reloads; focus falls to the body and the renderer
 *   puts it back on the same element after the commit (a touch drag: on the
 *   pane root). Feature detection, not an option. Measured in Chromium. During a live drag the same node moves into the
 *   lifted wrapper the pointer holds and back into the tree on the drop.
 *   A pane the frame doesn't show (another pane maximized, a group's inactive
 *   tab, a folded side) stays mounted in its own place, hidden by display, so
 *   nothing moves and nothing reloads; `isHidden` tells it (see
 *   {@link TilingRenderTileProps.isHidden}). It unmounts only when its tile
 *   leaves the layout; a pane never shown is not mounted.
 *   Passed explicitly to a server-rendered renderer, its server HTML carries
 *   EMPTY slots (content is placed on the client).
 * - `"auto"` (default) — `"stable"` on a client-only mount (and for a
 *   renderer mounted later on a hydrated page). On a server-rendered page it
 *   is `"slot"` on the server and in the hydration render, so the HTML carries
 *   every pane's body and hydration matches it, and switches to `"stable"`
 *   inside the hydration commit, before paint and before any input event.
 *   The cost: each pane mounts twice at load. Its effects run twice (a fetch
 *   on mount is sent twice, an iframe loads twice), and what the visitor did
 *   inside a pane before the script loaded (a scroll offset, typed text in an
 *   uncontrolled input, a selection) is lost at the switch. Keyboard focus
 *   inside a pane moves to the new pane's root when that root can take focus
 *   (it has a `tabIndex`, as `TilingPaneRoot`'s does). A pane can tell the two
 *   mounts apart: `useSyncExternalStore(subscribe, () => true, () => false)`
 *   reads `false` in the server-rendered mount and `true` in the one that
 *   stays. A pane that suspends during the switch render shows its nearest
 *   Suspense fallback for that render.
 *
 * A change of the mode at run time is honoured and remounts every pane once.
 */
export type TilingPaneIdentityMode = "auto" | "stable" | "slot";
