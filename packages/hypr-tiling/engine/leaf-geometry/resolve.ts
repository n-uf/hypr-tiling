import { decideSplit, type SplitDecision, type SplitGeometry, type SplitSide } from "@n-uf/placement/tiling";
import type {
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneFootprint,
  TilingSplitNode,
  TilingTileSizingSource,
} from "../types";
import { footprintsOf, layOut, splitSidesOf, storedRatio } from "./split-tree";
import type {
  TilingLayoutGeometry,
  TilingLeafFootprint,
  TilingPaneKey,
  TilingRect,
  TilingSplitDecisionInputs,
  TilingSplitGeometry,
} from "./types";

/** Host global the development check reads: the engine compiles without the library that declares it. */
declare const process: { readonly env?: { readonly NODE_ENV?: string } } | undefined;

// ============================================================================
// Public (engine entry): the layout's geometry in px, by the renderer's own math
// ============================================================================

const toRect = (box: TilingPaneFootprint): TilingRect => ({ x: box.left, y: box.top, width: box.width, height: box.height });

/**
 * Where every pane of `layout` sits in `container`, in CSS px: the renderer's own leaf geometry (the one pass that
 * also drives hit-testing, overlays and directional focus), so a host that places windows by it lands exactly where
 * the renderer would.
 *
 * - A binary split is decided by placement (`decideSplit`): its first child gets `ratio` of the extent less half the
 *   gutter (`gapPx` + `handleSizePx`, a split's own `gapPx` first) and its second child the rest less the other half,
 *   with the stored ratio moved as far as each side needs. A side's need is its floor, or for a nested split the needs
 *   of what it holds plus its gutters. Where both needs fit, each side gets at least its need exactly; where they
 *   don't, both are squeezed in proportion to them. Under the default `resizeFloor: "chrome"` a pane's floor is the
 *   collapsed title bar (`collapsedExtentPx`) and the 5–95% net is off; for a minimum pane size pass
 *   `resizeFloor: "body"` with `minPaneSizePx` (a leaf's `minBBoxPx` and a split's `minPaneSizePx` win over it), and
 *   the 5–95% net applies. A pane's floor is at least 1 px.
 * - A child pinned along the split (`sizing` with a px size) takes its pin, giving way only as far as its sibling
 *   needs; a collapsed child keeps its title bar exactly (two collapsed siblings leave the room between them empty). A
 *   child pinned across the split takes its pin, cut to the split's box.
 * - A `layoutMode: "master"` split lays its descendants out as a flat list: `masterCount` tiles in a master area of
 *   `ratio` (clamped 0.05–0.95) of the extent less one gap, the rest in a stack, each area divided equally with
 *   gaps. Its nested splits are not reported.
 * - A group shows its active member in the whole slot.
 * - Nothing is rounded: rects are fractional px, as the renderer lays them out. A split box narrower than its gutter
 *   gives both sides zero size (never negative), inside the box.
 *
 * `splits` reports each laid-out split once, with its box and the ratio in effect (a static child's boundary as a
 * ratio of the extent).
 */
export function resolveLayoutGeometry(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): TilingLayoutGeometry {
  const { mapped, laid } = layOut(layout, container.x, container.y, container.width, container.height, config, tiles);
  const leaves: Map<string, TilingRect> = new Map<string, TilingRect>(
    footprintsOf(mapped, laid).map((footprint: TilingLeafFootprint): [string, TilingRect] => [footprint.leafId, toRect(footprint)]),
  );
  const splits: Map<string, TilingSplitGeometry> = new Map<string, TilingSplitGeometry>();
  for (const [mappedId, geometry] of laid.splits) {
    const split: TilingSplitNode | undefined = mapped.splits.get(mappedId);
    if (split != null) {
      splits.set(split.id, { rect: { ...geometry.rect }, ratio: geometry.ratio });
    }
  }
  return { leaves, splits };
}

/** Each shown leaf's rect in `container`, in CSS px, keyed by leaf id: {@link resolveLayoutGeometry}'s `leaves`. */
export function resolveLeafRects(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): ReadonlyMap<string, TilingRect> {
  return resolveLayoutGeometry(layout, container, config, tiles).leaves;
}

/**
 * Every binary split of `layout` in `container` (master splits aside), keyed by split id, from one placement layout:
 * the split's geometry and its two sides, each with its need as the layout measured it (`SplitGeometry.needs`), its
 * net and its fixed length ({@link splitSidesOf}). A host that decides a split at a candidate ratio (a divider drag)
 * calls placement's `decideSplit` with these sides: a need is the subtree's and does not depend on the box. A split as
 * the layout drew it is {@link layoutSplitDecisions}'. A repeated split id keeps the one laid out last.
 * @internal
 */
export function layoutDecisions(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): ReadonlyMap<string, TilingSplitDecisionInputs> {
  const { mapped, laid } = layOut(layout, container.x, container.y, container.width, container.height, config, tiles);
  const out: Map<string, TilingSplitDecisionInputs> = new Map<string, TilingSplitDecisionInputs>();
  for (const [mappedId, geometry] of laid.splits) {
    const split: TilingSplitNode | undefined = mapped.splits.get(mappedId);
    if (split == null || split.layoutMode === "master" || geometry.needs == null) continue;
    const sides = splitSidesOf(split, config, geometry.needs, tiles, geometry.caps);
    out.set(split.id, { split, geometry, a: sides.a, b: sides.b });
  }
  return out;
}

/**
 * A binary split's two sides with their needs and caps, as `decideSplit` reads them for this split wherever it is drawn:
 * a need and cap are the subtree's own (they do not depend on the box or on what lies above the split), so the split is
 * laid out alone in an empty box, from the memo after the first call. The renderer decides each split it draws with these.
 * @internal
 */
export function splitDecisionSides(
  split: TilingSplitNode,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): { a: SplitSide; b: SplitSide } {
  if (split.layoutMode === "master") return splitSidesOf(split, config, undefined, tiles);
  // The root split is mapped first: its id is "0", whatever ids the splits under it repeat.
  const geometry: SplitGeometry | undefined = layOut(split, 0, 0, 0, 0, config, tiles).laid.splits.get("0");
  return splitSidesOf(split, config, geometry?.needs ?? undefined, tiles, geometry?.caps);
}

/**
 * Every binary split of `layout` in `container` as placement's layout decided it (with `min` and `max`), keyed by split
 * id: the lengths of its two sides (the extent of each child's box along the split), the ratio in effect, the step and
 * whether it has a divider. No `decideSplit` of our own: what is drawn is what the layout laid out. Master splits are left out.
 * @internal
 */
export function layoutSplitDecisions(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): ReadonlyMap<string, SplitDecision> {
  const { mapped, laid } = layOut(layout, container.x, container.y, container.width, container.height, config, tiles);
  const idOf: Map<TilingLayoutNode, string> = new Map<TilingLayoutNode, string>();
  for (const [mappedId, node] of mapped.splits) idOf.set(node, mappedId);
  const keyOf: Map<TilingLayoutNode, TilingPaneKey> = new Map<TilingLayoutNode, TilingPaneKey>();
  mapped.slots.forEach((slot: TilingLeafNode | TilingGroupNode, key: number): void => void keyOf.set(slot, key));
  const boxOf = (node: TilingLayoutNode): { readonly width: number; readonly height: number } | undefined => {
    if (node.kind !== "split") {
      const key: TilingPaneKey | undefined = keyOf.get(node);
      return key == null ? undefined : laid.panes.get(key);
    }
    const id: string | undefined = idOf.get(node);
    return id == null ? undefined : laid.splits.get(id)?.rect;
  };
  const out: Map<string, SplitDecision> = new Map<string, SplitDecision>();
  for (const [mappedId, geometry] of laid.splits) {
    const split: TilingSplitNode | undefined = mapped.splits.get(mappedId);
    if (split == null || split.layoutMode === "master") continue;
    const first = boxOf(split.first);
    const second = boxOf(split.second);
    if (first == null || second == null) continue;
    const along = (box: { readonly width: number; readonly height: number }): number => (split.axis === "horizontal" ? box.width : box.height);
    out.set(split.id, { a: along(first), b: along(second), ratio: geometry.ratio, step: geometry.step, divider: geometry.divider != null });
  }
  return out;
}

/** How often a drawn split was decided alone from its sides, by the step that decided it (development only; see {@link drawnSplitDecision}). */
const ALONE: Map<string, number> = new Map<string, number>();

/** The ids of the splits behind each count of {@link ALONE}, by the same key (development only). */
const ALONE_IDS: Map<string, Set<string>> = new Map<string, Set<string>>();

/** The splits decided alone since the last reset, by step. @internal */
export function drawnSplitsDecidedAlone(): Readonly<Record<string, number>> {
  return Object.fromEntries(ALONE);
}

/** The ids of the splits decided alone since the last reset, sorted, by the same keys as {@link drawnSplitsDecidedAlone}. @internal */
export function drawnSplitIdsDecidedAlone(): Readonly<Record<string, ReadonlyArray<string>>> {
  return Object.fromEntries([...ALONE_IDS].map(([key, ids]: [string, Set<string>]): [string, string[]] => [key, [...ids].sort()]));
}

/** Forget the counts of {@link drawnSplitsDecidedAlone} and the ids of {@link drawnSplitIdsDecidedAlone}. @internal */
export function resetDrawnSplitsDecidedAlone(): void {
  ALONE.clear();
  ALONE_IDS.clear();
}

/** The split ids already reported by {@link drawnSplitDecision}. */
const REPORTED_ALONE: Set<string> = new Set<string>();

/**
 * The decision a split is drawn with: the layout's (placement's, with `min`), read where the split is drawn at the box
 * the layout gave it (`laid`: the fold plan's for a kept split, else a layout of the tree at the viewport), or else
 * placement's `decideSplit` of the split alone, from its stored ratio and its sides.
 *
 * **A split that is seen and measured is drawn from the layout's decision. The renderer decides alone only before the
 * viewport is measured, for a split that is not seen, or for a split on the way to a maximized pane, which draws no
 * sides of its own.**
 *
 * **The layout's is used** where its two sides and the gutter fill the box the split is drawn in, and for a split with
 * no room or with two kept lengths whatever the box (they do not depend on it). Anything else is **decided alone**.
 *
 * **What puts a split that is seen and measured on this path.** Over the suites, 218 splits were decided alone while
 * seen and measured; every one is on the way to a maximized pane (`onMaximizePath`), none has a fold plan entry
 * (`kept`), and all but a handful are on the ratio step. The renderer draws such a split's sides at the *rest* box the
 * parent passes down (what the node had before the maximize; under a fold config, the fold plan's open box or preview),
 * not at the box the layout gave the split, so the layout's sides never fill it. The split draws nothing of its own
 * there: the side holding the maximized pane takes the whole box and the other is hidden; its decision only sizes the
 * rest boxes of what the maximized pane covers. Routing those splits through the layout's decision whatever the box was
 * tried and breaks "a maximize moves no pane widths: ... a folded layout", because under a fold the rest widths are the
 * fold plan's, which has no entry for a split on that path; so they stay on this path and are counted apart
 * (`maximize path <step>`), not checked as seen.
 *
 * **What a split decided alone reads, and why it is not a second path for the least size.** Placement reads a pane's
 * least size (`SplitSide.least`) in exactly one step of `decideSplit`: a fixed length that is *not kept* decides the
 * split (step `fixed`: the length is honoured only after the sibling has its least size). The other steps (no room, a
 * kept length, the ratio, a squeeze) never read it. The sides here carry no `least`, so a split decided alone is the
 * layout's wherever it stays off the `fixed` step. Where it lands on `fixed` it would read no least size where the
 * layout reads one: `readsLeast` is true, and development builds say so (once per split id) for a split that is seen
 * and not on the way to a maximized pane. A split in a subtree that is not seen (`shown` false: a fold's folded side, a
 * group's inactive tab, what a maximized pane covers) draws nothing anyone sees, so its decision is not checked
 * (counted apart, `hidden <step>`); nor is one drawn before the viewport is measured (`measured` false: the sides are
 * empty, nothing to read, `unmeasured <step>`). The suites count every split decided alone by kind and step and
 * require none seen, measured and off that path (`split-drawn.test.tsx`), and `drawn-split-decision.test.ts` shows the
 * other steps read no `least` and that this one does.
 * @internal
 */
export function drawnSplitDecision(input: {
  readonly splitId: string;
  readonly laid: SplitDecision | undefined;
  readonly extentPx: number;
  readonly gutterPx: number;
  readonly storedRatio: unknown;
  readonly measured: boolean;
  /** False where the subtree the split is in is not seen. */
  readonly shown: boolean;
  /** True for a split on the way to the maximized pane: it draws no sides of its own; its sides are sized at rest, not in the box it is drawn in. */
  readonly onMaximizePath: boolean;
  readonly a: SplitSide;
  readonly b: SplitSide;
}): { readonly decision: SplitDecision; readonly source: "layout" | "alone"; readonly readsLeast: boolean } {
  const { laid } = input;
  if (laid != null && (laid.step === "no-room" || laid.step === "kept" || Math.abs(laid.a + laid.b + input.gutterPx - input.extentPx) < 0.01)) {
    return { decision: laid, source: "layout", readsLeast: false };
  }
  const decision: SplitDecision = decideSplit(input.extentPx, input.gutterPx, storedRatio(input.storedRatio), input.measured ? input.a : {}, input.measured ? input.b : {});
  const readsLeast: boolean = decision.step === "fixed";
  if (typeof process !== "undefined" && process.env != null && process.env.NODE_ENV !== "production") {
    const key: string = `${input.shown ? "" : "hidden "}${input.onMaximizePath ? "maximize path " : ""}${input.measured ? "" : "unmeasured "}${decision.step}`;
    ALONE.set(key, (ALONE.get(key) ?? 0) + 1);
    const ids: Set<string> = ALONE_IDS.get(key) ?? new Set<string>();
    ids.add(input.splitId);
    ALONE_IDS.set(key, ids);
    if (readsLeast && input.shown && !input.onMaximizePath && !REPORTED_ALONE.has(input.splitId)) {
      REPORTED_ALONE.add(input.splitId);
      // A development check: a split seen must not be decided alone where the layout would read a least size.
      (globalThis as { readonly console?: { error(message: string): void } }).console?.error(
        `[hypr-tiling] split "${input.splitId}" is decided alone on a fixed length: the layout reads a least size there, this does not ` +
          `(layout: ${laid == null ? "none" : `${laid.step} ${laid.a} + ${laid.b}`}; box ${input.extentPx} less gutter ${input.gutterPx}; alone: ${decision.a} + ${decision.b}).`,
      );
    }
  }
  return { decision, source: "alone", readsLeast };
}
