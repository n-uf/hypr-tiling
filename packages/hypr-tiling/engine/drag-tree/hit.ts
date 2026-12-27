import type {
  Rect,
  TilingAfter,
  TilingDrag,
  TilingHeld,
  TilingMark,
  TilingPart,
} from "@n-uf/placement/tiling";
import type { TilingDropIntentState, TilingEdgeZone } from "../drop-intent-resolver";
import type {
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
} from "../types";
import {
  groupOfTile,
  leafOfLeafId,
  leafOfTile,
  shownTileOf,
} from "./helpers";
import type { TilingDragTree } from "./types";

/**
 * Where a drag's parts sit in a pane, measured once at the lift (container px), so the hit lays them on any rect the
 * pane is drawn at: a group's tab strip (its band from the slot's top, where its first tab starts, the gap between
 * tabs, and each tab's width by tile), per group in `strips` (by group id), `strip` for a group not measured; and host
 * drop elements (bands as insets from the slot's left, top and right), by tile, and by group id for whichever member a
 * group draws (after a torn tab its next member is drawn, and had no element of its own at the lift).
 * @internal
 */
export interface TilingDragPartGeometry {
  readonly strip?: TilingDragStripGeometry;
  readonly strips?: ReadonlyMap<string, TilingDragStripGeometry>;
  readonly bands?: ReadonlyMap<string, ReadonlyArray<{ readonly left: number; readonly top: number; readonly right: number; readonly height: number }>>;
}

/** What {@link tilingDragParts} takes besides the geometry. @internal */
export interface TilingDragPartsOptions {
  /** `grouping.groupOnDrop`: with `false` no part forms or joins a group (default `true`). */
  readonly groupOnDrop?: boolean;
  /** The group the dragged tab belongs to, if any: its own strip still takes it back (a reorder). */
  readonly ownGroupId?: string | null;
}

/** A group's tab strip as measured at the lift. @internal */
export interface TilingDragStripGeometry {
  readonly top: number;
  readonly height: number;
  readonly left: number;
  readonly gap: number;
  readonly widths: ReadonlyMap<string, number>;
}

/**
 * The parts of a pane, from {@link TilingDragPartGeometry}: a group of two or more members has its strip (a join), a
 * slot per member left to right, each its tab's width and the gap after it (a member with no measured width takes the
 * mean); a tile with host bands has one part per band (a join, no index).
 *
 * With `options.groupOnDrop: false` (`grouping.groupOnDrop`) the join is withheld here, at the source: no band, and no
 * strip but the dragged tab's own group's (`options.ownGroupId`, measured), where a join puts the tab back in its own
 * group (a reorder). A pointer over any other strip is then over that pane's body.
 * @internal
 */
export function tilingDragParts(
  geometry: TilingDragPartGeometry,
  options: TilingDragPartsOptions = {},
): (layout: TilingLayoutNode, tile: string, rect: Rect) => readonly TilingPart[] {
  const joins: boolean = options.groupOnDrop !== false;
  return (layout: TilingLayoutNode, tile: string, rect: Rect): readonly TilingPart[] => {
    const out: TilingPart[] = [];
    const group: TilingGroupNode | null = groupOfTile(layout, tile);
    const own: boolean = group != null && group.id === options.ownGroupId;
    const strip: TilingDragStripGeometry | undefined = joins
      ? ((group != null ? geometry.strips?.get(group.id) : undefined) ?? geometry.strip)
      : own && group != null
        ? geometry.strips?.get(group.id)
        : undefined;
    if (strip != null && group != null && group.members.length >= 2) {
      const band: Rect = { x: rect.x, y: rect.y + strip.top, width: rect.width, height: Math.max(0, Math.min(strip.height, rect.height - strip.top)) };
      const known: number[] = [...strip.widths.values()];
      const mean: number = known.length > 0 ? known.reduce((s: number, w: number): number => s + w, 0) / known.length : 120;
      const slots: Rect[] = [];
      let x: number = band.x + strip.left;
      for (const member of group.members) {
        const width: number = Math.max(0, Math.min((strip.widths.get(member.tileId) ?? mean) + strip.gap, band.x + band.width - x));
        slots.push({ x, y: band.y, width, height: band.height });
        x += width;
      }
      out.push({ key: "strip", rect: band, slots });
    }
    if (!joins) {
      return out;
    }
    for (const b of geometry.bands?.get(tile) ?? (group != null ? geometry.bands?.get(group.id) : undefined) ?? []) {
      out.push({ key: "band", rect: { x: rect.x + b.left, y: rect.y + b.top, width: Math.max(0, rect.width - b.left - b.right), height: b.height } });
    }
    return out;
  };
}

function dropStateBase(leafId: string, devicePixelRatio: number): TilingDropIntentState {
  return {
    leafId,
    zone: "center",
    action: "none",
    dominantEdge: "top",
    finalEdge: null,
    fallbackReason: null,
    blockedReason: null,
    axisPath: [],
    edgeThresholdRatio: 0,
    centerRectWidthPx: 0,
    centerRectHeightPx: 0,
    centerDistancePx: 0,
    nearestEdgeDistancePx: 0,
    paneLocalX: 0,
    paneLocalY: 0,
    targetSplitId: null,
    targetSplitPlacement: null,
    selectedSplitZone: null,
    selectedSplitDistancePx: null,
    rejectedSplitReasons: [],
    tuning: { centerRatio: 0, edgeThresholdRatio: 0, devicePixelRatio },
  };
}

function dropIntentSeed(
  layout: TilingLayoutNode,
  place: Exclude<TilingHeld<string>, { kind: "home" }>,
  devicePixelRatio: number,
): { readonly base: TilingDropIntentState; readonly side: TilingEdgeZone | null } | null {
  const leaf: TilingLeafNode | null = leafOfTile(layout, place.at);
  if (leaf == null) {
    return null;
  }
  const side: TilingEdgeZone | null = place.kind === "beside" ? place.side : null;
  return {
    side,
    base: { ...dropStateBase(leaf.id, devicePixelRatio), zone: side ?? "center", dominantEdge: side ?? "top" },
  };
}

/**
 * The drop state of a held place of the drag hit (`place`, keyed by tile id) on `layout` (the lift tree), with its
 * Indicator mark: the leaf the place names (`at`'s leaf), its zone and action, a join's member index.
 * @internal
 */
export function tilingDropStateOf(
  layout: TilingLayoutNode,
  place: Exclude<TilingHeld<string>, { kind: "home" }>,
  mark: TilingMark<string> | null,
  devicePixelRatio: number,
): TilingDropIntentState | null {
  const seed = dropIntentSeed(layout, place, devicePixelRatio);
  if (seed == null) {
    return null;
  }
  return {
    ...seed.base,
    action: place.kind === "swap" ? "swap" : place.kind === "beside" ? "edge-insert" : "group-merge",
    finalEdge: seed.side,
    fallbackReason: place.kind === "join" ? "pane-part" : null,
    ...(place.kind === "join" && place.index !== undefined ? { memberInsertIndex: place.index } : {}),
    place,
    mark,
  };
}

/**
 * The drop state of a refused place under the pointer (`after(place).refusal`): no drop (`action: "none"`), its code
 * as the blocked reason, so the cursor says it takes nothing there.
 * @internal
 */
export function tilingRefusedDropStateOf(
  layout: TilingLayoutNode,
  place: Exclude<TilingHeld<string>, { kind: "home" }>,
  code: string,
  devicePixelRatio: number,
): TilingDropIntentState | null {
  const seed = dropIntentSeed(layout, place, devicePixelRatio);
  return seed == null ? null : { ...seed.base, blockedReason: code };
}

/**
 * Each region of the pane drawn on `leafId` as a place of `drag`: its refusal code, or null when a release there
 * commits (`after(place).refusal`), for the debug overlay. Null when the leaf is not drawn in the drag's base.
 * @internal
 */
export function tilingDragZoneRefusals(
  drag: TilingDrag<TilingDragTree, string> | null,
  leafId: string,
): Readonly<Record<"center" | TilingEdgeZone, string | null>> | null {
  const lift: TilingLayoutNode | null = drag?.lift.tree.layout ?? null;
  const leaf: TilingLeafNode | null = lift == null ? null : leafOfLeafId(lift, leafId);
  if (drag == null || leaf == null) {
    return null;
  }
  const at: string = leaf.tileId;
  const code = (held: TilingHeld<string>): string | null => drag.after(held).refusal?.code ?? null;
  return {
    center: code({ kind: "swap", at }),
    top: code({ kind: "beside", at, side: "top" }),
    right: code({ kind: "beside", at, side: "right" }),
    bottom: code({ kind: "beside", at, side: "bottom" }),
    left: code({ kind: "beside", at, side: "left" }),
  };
}

/** A pane's center (swap) zone, pane-local px. @internal */
export interface TilingPaneCenterZone {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * The center (swap) zone of the pane drawn at `rect`, as `hit`'s zone map has it (pane-local px): placement's regions,
 * with a run neighbor's swap across the run and the strips of the sides it has no more. Read on the pane's midlines,
 * since the center is a rectangle through the pane's middle; an edge within 1 px of the pane's is the pane's. Null when
 * the middle holds no swap (home, a refused swap). For the debug overlay.
 * @internal
 */
export function tilingHitPaneCenter(hit: { placeAt(point: { x: number; y: number }): string | null; heldOf(id: string): TilingHeld<string> | null }, rect: Rect): TilingPaneCenterZone | null {
  const mid = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  const id: string | null = hit.placeAt(mid);
  if (id == null || hit.heldOf(id)?.kind !== "swap") {
    return null;
  }
  const at = (dx: number, dy: number, by: number): boolean => hit.placeAt({ x: mid.x + dx * by, y: mid.y + dy * by }) === id;
  // How far from the middle the zone runs along (dx, dy), up to `span`: it is convex, so one crossing.
  const reach = (dx: number, dy: number, span: number): number => {
    if (at(dx, dy, span - 0.5)) {
      return span;
    }
    let [inner, outer] = [0, span];
    while (outer - inner > 0.25) {
      const m: number = (inner + outer) / 2;
      if (at(dx, dy, m)) inner = m;
      else outer = m;
    }
    return span - inner <= 1 ? span : inner;
  };
  const [hw, hh] = [rect.width / 2, rect.height / 2];
  return { left: hw - reach(-1, 0, hw), right: hw + reach(1, 0, hw), top: hh - reach(0, -1, hh), bottom: hh + reach(0, 1, hh) };
}

/** A swap as a frame holding it draws it, and as its release commits it. @internal */
export interface TilingSwapPreview {
  /** The layout tree the release commits (`after(swap).tree`): the frame draws it. */
  readonly layout: TilingLayoutNode;
  /** The partner: the tile drawn where the drop is held, which lands in the subject's old place. */
  readonly partnerTileId: string;
  /** Where the partner lands (`after(swap).layout`), container px: its wash is drawn here. */
  readonly partnerRect: Rect;
  /** Where the subject lands (`after(swap).landing`), container px. */
  readonly landing: Rect;
  /** The library's answer, for a caller that reads more of it (`moved`, `splits`). */
  readonly after: TilingAfter<TilingDragTree, string>;
}

/**
 * The swap of the drag `drag` onto the pane drawn on `targetLeafId` (a loose leaf, or a group's active member), as
 * `tilingDrag` lays it out: the subject's old place reopened with the partner landed there, and the subject in the
 * partner's place. Null when there is no such pane or the library refuses the swap.
 * @internal
 */
export function resolveTilingSwapPreview(
  drag: TilingDrag<TilingDragTree, string> | null,
  targetLeafId: string,
): TilingSwapPreview | null {
  const lift: TilingLayoutNode | null = drag?.lift.tree.layout ?? null;
  if (drag == null || lift == null) {
    return null;
  }
  const target: TilingLeafNode | null = leafOfLeafId(lift, targetLeafId);
  if (target == null) {
    return null;
  }
  const after: TilingAfter<TilingDragTree, string> = drag.after({ kind: "swap", at: target.tileId });
  // The partner's landing is the slot it is drawn in: its own, or the group it lands in as a tab (a tab torn off a
  // group leaves the partner in its place there, behind the group's active tab).
  const partnerGroup: TilingGroupNode | null = groupOfTile(after.tree.layout, target.tileId);
  const partnerRect: Rect | undefined = after.layout.get(partnerGroup == null ? target.tileId : shownTileOf(partnerGroup));
  if (after.refusal != null || after.tree.layout == null || after.landing == null || partnerRect == null) {
    return null;
  }
  return { layout: after.tree.layout, partnerTileId: target.tileId, partnerRect, landing: after.landing, after };
}
