import type { SplitSide } from "@n-uf/placement/tiling";
import type { TilingLeafNode, TilingSplitAxis } from "./layout";
import type { TilingClientPoint, TilingExternalDragHover, TilingPaneFootprint } from "./space";

/**
 * Drag-to-rearrange feedback mode — how a pending move is shown WHILE dragging,
 * before it is committed on drop.
 *
 * - `"preview"` — non-committing preview. The pending result is shown via the
 *   translucent PROJECTED landing overlays (S' / T' / successor) painted over
 *   the unchanged layout; the layout tree is NOT mutated until drop.
 * - `"live"` (default) — Hyprland-faithful drag. Past the pickup threshold the
 *   REAL pane is lifted out of the layout and held 1:1 under the pointer; the
 *   drop preview ({@link TilingRendererCommonProps.dragPreview}) shows where it
 *   will land.
 *
 * Either way the drop is committed exactly ONCE on release, against the
 * original layout: the tree `@n-uf/placement`'s tiling drag gives for the held
 * place (`after(place)`), the same tree the overlays or the preview drew. A
 * refused place commits nothing. The prop tree is never mutated pre-commit, so
 * cancel / Escape / a release over the pane's own place restores the layout
 * exactly.
 *
 * NOTE on vocabulary: "projected" names the RENDERING TECHNIQUE for the preview
 * overlays (projected geometry, S' / T' / successor). "preview" vs "live" is the
 * interaction MODE. The mode is never called "projected".
 */
export type TilingDragMode = "preview" | "live";

/**
 * Touch-drag hardening configuration. The drag FSM runs on Pointer Events, so it
 * already covers touch uniformly with mouse/pen — this capability tunes the
 * touch-only choreography that must differ from mouse:
 *
 * - `enable` — when `false`, a touch press on the drag handle never starts a
 *   drag (touch is reserved for tap/scroll); mouse/pen drag is unaffected.
 *   Default `true`.
 * - `longPressMs` — how long a finger must be held before the press becomes a
 *   drag pickup (the tap/scroll-vs-drag disambiguator). A pre-long-press
 *   scroll-axis flick releases to the page; mouse/pen skip this delay entirely.
 *   While the layout folds the hold is the only touch pickup: any travel before
 *   it is the fold swipe's. Default `220`.
 */
export interface TilingTouchDragCapability {
  /**
   * Allow touch pointers to start a drag. Default `true`. With `false` no touch picks a pane up; while the layout folds
   * the title bar is then free for swipes and scrolling, and where nothing folds it still takes no scroll.
   */
  enable?: boolean;
  /** Long-press delay (ms) before a held touch becomes a drag. Default `220`. */
  longPressMs?: number;
}

/** Fully-resolved touch-drag configuration (no optional fields). */
export interface ResolvedTilingTouchDragCapability {
  /** Resolved touch-drag enable flag. */
  enable: boolean;
  /** Resolved long-press delay (ms) before a held touch becomes a drag. */
  longPressMs: number;
}

/**
 * Drag self-healing recovery configuration. Hardens the live drag (not the
 * FSM, which is already un-wedgeable) against frame starvation —
 * background-tab `requestAnimationFrame` suspension, CPU throttling, long
 * tasks, dropped/late pointer events. The recovery primitives live in
 * `drag-recovery.ts`; this is their typed knob surface. Only meaningful in
 * `dragMode: "live"`.
 *
 * - `enable` — master gate for the recovery layer (idle watchdog +
 *   idempotent style teardown). Default `true`.
 * - `maxDraggingIdleMs` — the drag idle-watchdog deadline: `armed` / `dragging`
 *   with no `POINTER_MOVE` / `TARGET_RESOLVED` progress for longer than this
 *   (measured MONOTONICALLY, so throttle-robust) is checked. A drag whose root
 *   no longer holds pointer capture (its release was lost) is reconciled to
 *   `idle` via the existing `POINTER_CANCEL` edge, unless a drop is seated or
 *   latched. A drag whose root still holds capture is live (the button is
 *   down) and is never ended by the deadline, however long it is held still;
 *   the cost: a terminal event lost while capture is still held waits for the
 *   next pointer input or Escape. Default `5100` ms.
 */
export interface TilingDragRecoveryCapability {
  /** Enable the self-healing recovery layer. Default `true`. */
  enable?: boolean;
  /** Idle-watchdog deadline (ms): it ends only a drag whose root no longer holds the pointer. Default `5100`. */
  maxDraggingIdleMs?: number;
}

/** Fully-resolved drag-recovery configuration (no optional fields). */
export interface ResolvedTilingDragRecoveryCapability {
  /** Resolved self-healing recovery enable flag. */
  enable: boolean;
  /** Resolved idle-watchdog deadline (ms). */
  maxDraggingIdleMs: number;
}

/**
 * Adjustable drag-drop HIT-ZONE GEOMETRY. These knobs shape the five-region
 * partition every pane uses to map a cursor position to a drop intent: one
 * central SWAP rectangle plus four directional INSERT trapezoids (top / right /
 * bottom / left) formed by the diagonals from each pane corner to the nearest
 * center-rectangle corner (see `drop-intent-resolver.ts`). The partition tiles
 * the full pane with no gaps; the same geometry drives both resolution and the
 * visual overlay, so the drawn zone is exactly the resolved zone.
 *
 * The model is SYMMETRIC: a single `centerRatio` sizes the center rectangle on
 * BOTH axes, which means the directional edge band depth is fully derived from
 * it as `(1 - centerRatio) / 2` per axis (there is no independent edge-band
 * knob, and no separate horizontal/vertical asymmetry — the diagonal-trapezoid
 * construction uses one ratio). CORNERS are not a distinct zone: a corner
 * resolves to whichever edge trapezoid contains it, with a deterministic
 * tie-break order (top → right → bottom → left) on an exact diagonal.
 *
 * Every field is optional; an `undefined` field resolves to the documented
 * default (which equals today's `TILING_DROP_INTENT_CONFIG`), so omitting this
 * object leaves drop-zone behavior exactly as it was.
 */
export interface TilingDropHitZoneGeometryCapability {
  /**
   * Fraction of each pane axis spanned by the central SWAP rectangle. The
   * directional INSERT edge band depth is the complement, `(1 - centerRatio) /
   * 2`. Clamped to `[0.05, 0.95]` by the resolver. Default `0.34`. Acts as the
   * SYMMETRIC convenience: it sets BOTH axes unless a per-axis override
   * (`centerRatioX` / `centerRatioY`) is supplied for that axis.
   */
  centerRatio?: number;
  /**
   * Per-axis HORIZONTAL (width) swap-zone fraction override. When set, it sizes
   * the center rectangle's X extent independently of `centerRatio`, letting a
   * non-square pane carry an axis-specific swap-zone proportion. Falls back to
   * `centerRatio` then the default `0.34`. Clamped to `[0.05, 0.95]`.
   */
  centerRatioX?: number;
  /**
   * Per-axis VERTICAL (height) swap-zone fraction override. When set, it sizes
   * the center rectangle's Y extent independently of `centerRatio`. Falls back
   * to `centerRatio` then the default `0.34`. Clamped to `[0.05, 0.95]`.
   */
  centerRatioY?: number;
  /**
   * Floor (CSS px) for the center rectangle's extent on each axis, so tiny panes
   * keep a swap zone of at least that size even when `width * centerRatio`
   * would collapse it. It sizes the zone of the pane body only: a group tab
   * strip or a title bar's drop element is a join target that wins over the
   * body, so on a tiny pane the point of the centre such a part covers reads
   * as a join, not a swap, whatever this floor is. Default `24`.
   */
  centerMinPx?: number;
}

/**
 * Fully-resolved drop hit-zone geometry (no optional fields). `centerRatio` is
 * retained as the symmetric/representative value (equals `centerRatioX` when no
 * per-axis override diverges them) for telemetry + the single-knob
 * display; `centerRatioX` / `centerRatioY` are the per-axis values the resolver
 * actually consumes.
 */
export interface ResolvedTilingDropHitZoneGeometryCapability {
  /** Resolved symmetric/representative center swap-zone fraction. */
  centerRatio: number;
  /** Resolved per-axis HORIZONTAL swap-zone fraction the resolver consumes. */
  centerRatioX: number;
  /** Resolved per-axis VERTICAL swap-zone fraction the resolver consumes. */
  centerRatioY: number;
  /** Resolved floor (CSS px) for the center rectangle extent. */
  centerMinPx: number;
}

/** The five drop regions of a pane: a central swap zone plus four insert edges. */
export type TilingLeafDropZone = "center" | "left" | "right" | "top" | "bottom";
/**
 * Resolved pane-body render decision:
 * - `"render-content"` — paint the tile body. Also resolved for a COLLAPSED
 *   pane under the default `collapseBodyMode: "keep-mounted"`
 *   — {@link TilingPaneBody} still visually hides it via its own independent
 *   `display: none` gate.
 * - `"render-empty"` — body removed from the tree (content toggle off, OR a
 *   collapsed pane under `collapseBodyMode: "unmount"`).
 * - `"render-reservation"` — the empty place a held pane keeps in the tree
 *   during a live drag (the renderer paints it itself; a `renderTile` never
 *   receives it).
 */
export type TilingPaneBodyRenderMode =
  | "render-content"
  | "render-empty"
  | "render-reservation";

/** Which side of a preview a shadow represents (drag source vs drop target). */
export type TilingLeafPreviewRole = "drag-source-landing-shadow" | "drop-target-result-shadow";
/** Whether a preview depicts a swap, an edge-insert, or a group-merge result. */
export type TilingLeafPreviewMode = "swap" | "edge-insert" | "group-merge";
/**
 * The `"split-container-insert"` member of {@link TilingDropAction}.
 *
 * @deprecated No drop produces it. It stays in {@link TilingDropAction} until
 * the next breaking release removes it; code that branches on it can drop the
 * branch now.
 */
export type TilingDropActionSplitContainerInsert = "split-container-insert";

/**
 * The outcome a drop resolves to: exchange tiles (`"swap"`), insert at an edge
 * (`"edge-insert"`), merge into a tabbed group (`"group-merge"`), or no valid
 * action (`"none"`).
 *
 * `"split-container-insert"` ({@link TilingDropActionSplitContainerInsert}) is
 * deprecated: no drop produces it.
 */
export type TilingDropAction =
  | "swap"
  | "edge-insert"
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- the deprecated member stays in the union until a major release removes it
  | TilingDropActionSplitContainerInsert
  | "group-merge"
  | "none";

/** A projected landing/result preview shown on a pane during a drag. */
export interface TilingLeafDropPreview {
  /** Whether this preview is the drag-source landing or the drop-target result. */
  role: TilingLeafPreviewRole;
  /** Whether the preview depicts a swap, an edge-insert, or a group-merge. */
  mode: TilingLeafPreviewMode;
  /** The drop zone the preview corresponds to. */
  zone: TilingLeafDropZone;
  /** The other leaf involved (swap counterpart or insert neighbor). */
  partnerLeafId: string;
}

/**
 * Projected-overlay subject taxonomy.
 *
 * - `source` — the dragged pane; projected landing `S'` is where the source
 *   content lands. On a SWAP this is the cell UNDER THE CURSOR (the target
 *   leaf's cell), where `swapLeafTiles` puts the source's own leaf; on an
 *   edge-insert it is the relocated source cell. Either way the overlay names
 *   the source's leaf.
 * - `target` — the pane under the cursor / drop site; projected landing `T'` is
 *   where the target content lands. Only displaced on a SWAP (it lands in the
 *   source's old cell); a pure insert/move produces no `target` overlay.
 * - `successor` — the source's former sibling subtree, promoted into the
 *   source's VACATED cell on an insert/move as it absorbs the released space.
 * @internal
 */
export type TilingProjectedLandingSubject = "source" | "target" | "successor";

/** @internal */
export interface TilingProjectedLandingOverlay {
  subject: TilingProjectedLandingSubject;
  leafId: string;
  footprint: TilingPaneFootprint;
}

/**
 * How a live drag previews where the held pane will land — see
 * {@link TilingRendererCommonProps.dragPreview}.
 *
 * `"snap"` (default): the pane itself settles into the slot under the pointer
 * and the others make room. `"indicator"`: a drop indicator marks the exact
 * landing rect.
 */
export type TilingDragPreview = "indicator" | "snap";

/**
 * What a claim hands over: the one dragged pane, or the whole tab group when
 * the drag moved a group (grabbed by its title bar or the empty part of its
 * strip). Passed as the 5th argument of {@link TilingOnExternalDrop}; a host
 * that ignores it still receives the active pane's leaf id first, as before.
 */
export type TilingExternalDropSubject =
  | {
      /** One pane (an ungrouped pane, or a tab torn off its group). */
      readonly kind: "pane";
      /** A single pane has no group. */
      readonly groupId: null;
      /** Just the dragged leaf. */
      readonly members: readonly [TilingLeafNode] | readonly [];
      /** The dragged leaf: the `leafId` argument. */
      readonly activeLeafId: string;
    }
  | {
      /** The whole tab group. */
      readonly kind: "group";
      /** The group handed over. */
      readonly groupId: string;
      /** Every member, in tab order. */
      readonly members: ReadonlyArray<TilingLeafNode>;
      /** The group's active tab: the `leafId` argument. */
      readonly activeLeafId: string;
    };

/**
 * Fired on release while {@link TilingRendererCommonProps.externalDragHover} is
 * non-null, **before** the drag FSM settles, so the host can claim the leaf
 * synchronously. Return `false` to DECLINE the claim (the target refused the
 * leaf): the release then cancels and the pane settles home. `void` / `true`
 * claims.
 *
 * `leafId` is the dragged pane (a dragged group's active tab). `subject` says
 * what the claim hands over: for a dragged group every member, in tab order
 * (`subject.members`); the host takes them all, and the renderer shows the
 * whole group gone until the host's layout lands. A host that took only some
 * of the members would see the rest flash out and back while the claim
 * settles. `removeGroupNode` (imported from `@n-uf/hypr-tiling/engine`) takes a
 * group out of a tree:
 *
 * ```ts
 * onExternalDrop={(leafId, targetId, point, hover, subject) => {
 *   if (subject.kind === "group") {
 *     const groupId = subject.groupId;
 *     setLayout((tree) => removeGroupNode(tree, groupId));
 *   }
 *   // take every subject.members entry ...
 * }}
 * ```
 */
export type TilingOnExternalDrop = (
  leafId: string,
  targetId: string,
  point: TilingClientPoint,
  hover: TilingExternalDragHover,
  subject: TilingExternalDropSubject,
) => void | boolean;

/**
 * Engine-driven external hover resolution: called with the pointer's window-
 * client position (once per processed drag frame and synchronously at
 * release) while a leaf is being dragged; returns the external target under
 * the pointer or `null`. Lets the renderer own the hit-test — the host's tab
 * strip only registers rects (`useTilingWorkspaceTabs` supplies one).
 */
export type TilingExternalDragHoverResolver = (
  point: TilingClientPoint,
  leafId: string,
) => TilingExternalDragHover | null;

/**
 * Live pointer/keyboard resize gesture state for one split divider. A candidate
 * ratio goes through placement's `decideSplit` with the two sides' needs and
 * nets only: a divider exists only where no fixed length decides its split, and
 * the void between two collapsed panes un-collapses them on a press instead of
 * starting a drag.
 */
export interface TilingSplitResizeState {
  splitId: string;
  axis: TilingSplitAxis;
  containerSizePx: number;
  startPointerPx: number;
  startRatio: number;
  /** The split's gutter: its gap plus the handle. */
  gapPx: number;
  /** The first side's need and net, as the layout measured them. */
  first: SplitSide;
  /** The second side's need and net, as the layout measured them. */
  second: SplitSide;
}
