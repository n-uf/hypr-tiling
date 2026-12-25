/**
 * Tags every golden case that changed between two recordings with what moved it.
 *
 * The anchor is commit 8a9cd2e (release 26.12.1): the fixtures it recorded are the OLD answers; the layout that takes
 * placement's split decision (`decideSplit`) gives the NEW ones. The classifier reads the NEW layout's own facts
 * (`layoutDecisions`: each split's step, its sides' needs and fixed lengths, the rects it laid out) and compares them
 * with the OLD fixture's recorded numbers. It holds no copy of any old rule, so a tag says "the new layout shows this,
 * and the old answer sat where the tag's rule says it would have".
 *
 * A case gets every tag it matches. The tags:
 * - `squeezed`: a split's new step is `squeezed` and the old rects had its two sides equal (the old fallback, 0.5);
 * - `short room by needs`: a split whose step is `squeezed` (its two needs do not fit) whose sides now each land at or
 *   under their own need, where the old rects had them in the proportion of the two needs. A short room shares by what
 *   each need leaves the other (the stored ratio decides between those bounds), not in proportion to the needs;
 * - `pin cut for sibling`: a side with a fixed length lands under it because its sibling is held above its own need,
 *   where the old rects had the sibling at its need and the pin at the room that left. A pin is cut to what the
 *   sibling's least size (`min`) leaves, not to what its need leaves; and where the two least sizes do not fit the
 *   room, the room above the needs is shared in proportion to each side's least less its need (placement's rule:
 *   needs 40 and 40, least sizes 96 and 96 in a room of 127.08 px: 56:56, so 63.54 each). Facts only: the tag does not
 *   say which of the two held the sibling;
 * - `pin yields`: a side with a fixed length lands under it, and the old rects had it at the pin;
 * - `floor lands`: a side with no fixed length lands at or above its need (the net's 5 % included where the net applies)
 *   and the old rect was off it by what the old landing could miss: under it by at most {@link OLD_SHORTFALL_GUTTERS}
 *   gutter plus {@link OLD_SHORTFALL_PX} px (half a gutter of landing shortfall, half a gutter more beside a nested
 *   split, a 2 px lift), or under it with the old sides equal (the old layout fell back to halves because its larger
 *   need did not fit), or above it by that much with the new rect exactly on it (the old landing stopped short of the
 *   floor by its lift);
 * - `cross cut`: a pin across is larger than its box, the old rect exceeded the box and the new one is cut to it;
 * - `kept exact`: a kept pair (a split whose step is `kept`) whose old rects ran past its box;
 * - `unit square`: a `focus` case where a split's own gap, a pin or a collapsed pane, which the old unit square read,
 *   reaches the pane focus starts from or a target that changed ({@link unitSquareReasons}). Directional focus now
 *   reads the tree's halves and nothing else; a change no sized reason reaches stays unexplained;
 * - `1 px guard`: a side whose need is the 1 px guard (its panes have a floor of 0 along the split) lands at exactly
 *   1 px where the old rect was not 1 px;
 * - `pin need`: a pane pinned along a split's axis under the floor it has unpinned now counts at its pin, so the side
 *   holding it needs less, by at most what such pins give back (each pin's floor less the pin, summed over the side;
 *   a collapsed pane's title bar in the dimension it collapsed in gives nothing back). The old rects sat where the
 *   larger need put them: a `squeezed` split's old sides in the ratio of its needs with that side's need raised by
 *   more than 0 and at most that much; at any other step the old side at its need raised by that much, and the new
 *   side shorter. Rects only;
 * - `group floor`: under `resizeFloor: "body"`, a direct-child or descendant tab group now takes `Math.max` of its
 *   members' `minBBoxPx` along the split instead of falling back to the split or config floor, raising that side's
 *   need so the side grows from its old length up to at most its effective need. Rects only;
 * - `repair`: a `normalize` or `edits` case whose stored ratio changed for a split whose step is `ratio`, or `squeezed`
 *   with a divider, or a master split (a fixed or kept length decides the others, and the repair keeps their stored
 *   ratio).
 * - `swap carries`: a case whose only change is which leaf shows each tile: the old answer, with every leaf replaced
 *   by the leaf that shows its tile in the new answer (a group's active member by the leaf that shows the same tile),
 *   is the new answer, and every other field is unchanged. A swap used to trade the tiles between two leaves that
 *   stayed put; it now trades the leaves whole, so each tile keeps its own leaf (id, floors, pin, collapse) and every
 *   place and split is where it was ({@link swapCarries}).
 * - `breaks no pane`: a move case (`drops`, `edits`, `drop-boundary`, the drag fixtures) whose every change is a
 *   verdict that flipped at the same place, a committed tree equal to the old one apart from its split ratios, a hold
 *   that follows a flip, or a rect that moved with them ({@link breaksNoPane}). A drop is now refused only where it
 *   would leave a pane under its least size and smaller than it is now, the room rule is withdrawn, and the panes give
 *   way so that what can fit does. Facts only: whether each verdict is right is the property "a drop breaks no pane"
 *   over the golden trees, which judges every place on hypr-tiling's own layout.
 * - `facing band`: a `drag-home` or `drag-home-return` case whose every change is a step that now reads home where it
 *   read something else, at a point in the facing band of a run neighbor of the dragged pane on that step's basis, or
 *   within the hold's 6 px edge measure of it ({@link facingBandHome}). Placement made that band home: on a pane next
 *   to the dragged one in its run, with the same bounds across, the end facing it (the centre's 56 % across, the
 *   pane's edge band deep and at most a quarter of the pane along the run) is one place with the lift rect. The run
 *   neighbor is read off the tree as placement reads it: a whole pane next to the dragged one in a same-axis run that
 *   is not a master split, never a pane that merely lines up across a master split or a split across. The edge
 *   measure is placement's: 6 px, at most a quarter of the band per axis, round at the corners.
 * - `ratio kept`: a `drops`, `edits`, `drag-home`, or `drag-home-return` case whose every non-shape field (`valid`,
 *   `landing` to `1e-9`, step labels, hit/release prefixes) is identical, whose differing tree shapes are byte-identical
 *   once split ratios are stripped (with at least one ratio differing), and where re-laying out both parsed trees
 *   through `resolveLayoutGeometry` proves identical drawn pane rects (`<= 1e-6` px). `layOutChange` now skips writing
 *   ratios on splits whose `decideSplit` result is already unchanged, keeping the stored ratio.
 * - `corner tie`: a `drag-home` case of a tab lifted out of its stack, whose first point, the exact bottom-right corner
 *   of the slot, was held as `bottom` of the stack that stays and is now held as `right` of it, on both bases
 *   ({@link cornerTie}). The corner is as deep in the one side as in the other. Placement used to compare the depths of
 *   the point's offset from the pane's origin, where float error (`(y + height) - y` a hair over the height, or
 *   `(x + width) - x` a hair under the width) put `bottom` ahead; it now reads the zones' own vertices, which meet
 *   exactly there, and a tie goes to the first side in its order (top, right, bottom, left). The next point, 1 px past
 *   the right edge, then keeps `right` by the hold rule, where it had left `bottom`. Both whole answers, old and new,
 *   are worked out again from the drag's own layouts and must match field for field.
 *
 * How strong the match is depends on what the fixture records, and every case says which it got (`basis`):
 * - `rects`: the old fixture holds rects (`layouts`; `drag-stage` through the `layouts` entry of the same tree and
 *   area; the odd stored ratios of `drop-boundary`): every tag above is tested against the old numbers. Strongest.
 * - `landing`: `drops` records only the dropped pane's own landing rect. The tags are tested on the committed tree's
 *   split that holds the dropped pane, with the other side's old length taken as the box less that pane and the
 *   gutter (the box is the new one: the parents are assumed not to have moved). A split above it has no old side
 *   lengths: its tags rest on the new facts alone, and a case that gets a tag only from such a split counts as
 *   `facts only`.
 * - `ratios`: `normalize` and `edits` record shapes: the old stored ratios are compared with the new ones, split by
 *   split, and the new layout (or for the grow reducer its own extent, gutter and pane minimum) says what the split
 *   is and where each side lands.
 * - `relabel`: `swap carries` alone: the whole old answer, relabelled, is the new one, field for field. Exact.
 * - `facts only` (WEAKER): `drag-home`, `drag-home-return`, `drop-boundary`'s drop verdicts, `drops`' verdicts and the
 *   `focus` cases record ids and verdict codes, not rects, so there are no old rects to compare. They are matched on the
 *   new layout's facts alone: the tag stands if the new layout of the case shows its condition (a split squeezed, a
 *   fixed side landed under its pin, a side landed at its need, ...), without the old half of the test. What the new
 *   answer must show for each kind: a `drops` verdict that flipped to taken must meet placement's room rule (the
 *   target in the base layout at least `2 * min` plus the gutter along the split and `min` across) and its fit rule
 *   (the dropped pane and the target at least `min` in the layout the place makes), and one that flipped to refused
 *   must break one of them, with the tags of the splits around the pane that breaks it (a refusal whose target
 *   lands exactly on the room limit a bit under it by float error counts as a floor that lands); a `drop-boundary`
 *   verdict must be one placement lays out with no split squeezed, short of the need by at most its 1e-9 fit
 *   tolerance; `drag-home` and `drag-home-return` cases take the tags of the tree's layout and of the layout with the
 *   lifted pane out (the drag's base) at the default config, which is the weakest match. Per-fixture counts of cases
 *   matched this way are part of the printed summary, so a reader sees which fixtures rest on the weaker test.
 *
 * `classifyGolden` takes the old and new answers of every section and returns the tagged cases; `unmatched` must be
 * empty. `formatClassification` prints the counts.
 */
import { layoutSplitTree, type Split } from "@n-uf/placement/tiling";
import { layoutDecisions, resolveLayoutGeometry, type TilingRect } from "../../engine/leaf-geometry";
import { findLeafByTileId } from "../../engine/drag-landing";
import { TILING_GROUP_MEMBER_DROPPED_FIELDS, findLeafById, growLeafToward, readLeafNodeIds, removeLeafTile } from "../../engine/state";
import { resolveAlongAxisFloor, resolveAlongAxisMinPaneSizePx } from "../../engine/pane-sizing";
import type { TilingGroupNode, TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingSplitNode } from "../../engine/types";
import { AREAS, CONFIGS, DROP_ZONES, GROW_CONSTRAINTS, NORMALIZE_AREA, dropCommit, dropTrees, goldenTrees, healedTree, layoutDrag, shape } from "./cases";

export type GoldenTag =
  | "squeezed"
  | "short room by needs"
  | "pin cut for sibling"
  | "pin yields"
  | "floor lands"
  | "cross cut"
  | "kept exact"
  | "pin need"
  | "group floor"
  | "unit square"
  | "1 px guard"
  | "repair"
  | "swap carries"
  | "breaks no pane"
  | "facing band"
  | "ratio kept"
  | "corner tie";

export const GOLDEN_TAGS: readonly GoldenTag[] = [
  "squeezed",
  "short room by needs",
  "pin cut for sibling",
  "pin yields",
  "floor lands",
  "cross cut",
  "kept exact",
  "pin need",
  "group floor",
  "unit square",
  "1 px guard",
  "repair",
  "swap carries",
  "breaks no pane",
  "facing band",
  "ratio kept",
  "corner tie",
];

/** How a case was matched; see the header. */
export type GoldenBasis = "rects" | "landing" | "ratios" | "facts only" | "relabel";

export interface ClassifiedCase {
  readonly fixture: string;
  readonly key: string;
  readonly tags: readonly GoldenTag[];
  readonly basis: GoldenBasis;
  /** Why the tags stand, or for an unmatched case what its facts were. */
  readonly facts: string;
}

export interface GoldenClassification {
  readonly cases: readonly ClassifiedCase[];
  readonly unmatched: readonly ClassifiedCase[];
  /** Cases per tag (a case with two tags counts under both). */
  readonly byTag: Readonly<Record<string, number>>;
  /** Per fixture: its changed cases, those with each tag, and how each was matched. */
  readonly byFixture: Readonly<Record<string, { changed: number; tags: Record<string, number>; basis: Record<string, number> }>>;
}

/** What the old landing could miss a need by, in gutters (half a gutter of landing shortfall, and half a gutter beside a nested split). */
export const OLD_SHORTFALL_GUTTERS = 1;
/** And in px (the lift that kept a pane off the zero-area line). */
export const OLD_SHORTFALL_PX = 2;

const EPS = 1e-6;
/** placement's fit tolerance. */
const FIT = 1e-9;

// ---------------------------------------------------------------- what changed

type Json = unknown;

function differs(a: Json, b: Json): boolean {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) > FIT;
  if (Array.isArray(a) && Array.isArray(b)) return a.length !== b.length || a.some((x, i) => differs(x, b[i]));
  if (a != null && b != null && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) if (differs((a as Record<string, Json>)[k], (b as Record<string, Json>)[k])) return true;
    return false;
  }
  return a !== b;
}

// ---------------------------------------------------------------- a swap carries the pane

/** A leaf in a `shape` print: `L[id:tile|fields]` (no leaf field holds a `]`). */
const LEAF_TOKEN = /L\[([^:\]]+):([^|\]]+)((?:\|[^\]]*)?)\]/g;
/** A group's head in a `shape` print: `G[id|active|`. */
const GROUP_HEAD = /G\[([^|\]]+)\|([^|\]]*)\|/g;

/**
 * Whether the tree print `next` is `old` with every leaf replaced by the leaf that shows the same tile in `next`, and a
 * group's active member by the leaf that shows its old active member's tile. Null when a tile shows in more than one
 * leaf (nothing to say which went where).
 */
function relabelsTo(old: string, next: string): boolean | null {
  const leafOfTile = new Map<string, string>();
  const idOfTile = new Map<string, string>();
  const fieldsOfId = new Map<string, string>();
  for (const [token, id, tile, fields] of next.matchAll(LEAF_TOKEN)) {
    if (leafOfTile.has(tile!)) return null;
    leafOfTile.set(tile!, token);
    idOfTile.set(tile!, id!);
    fieldsOfId.set(id!, fields ?? "");
  }
  const members = groupMemberIds(next);
  const tileOfOldId = new Map<string, string>();
  for (const [, id, tile, fields] of old.matchAll(LEAF_TOKEN)) {
    tileOfOldId.set(id!, tile!);
    // The leaf keeps its own fields wherever it went; a collapsed pane's dimension and title-bar pin are its place's,
    // and a pane in a group gives up its slot state there.
    const now = fieldsOfId.get(id!);
    const was = fields ?? "";
    const kept = now == null || now === was || (members.has(id!) && now === memberFields(was)) || (placeFree(now) === placeFree(was) && now.includes("collapsed=true"));
    if (!kept) return false;
  }
  const relabelled = old
    .replace(LEAF_TOKEN, (token: string, _id: string, tile: string): string => leafOfTile.get(tile) ?? token)
    .replace(GROUP_HEAD, (head: string, id: string, active: string): string => {
      const tile = tileOfOldId.get(active);
      const now = tile == null ? undefined : idOfTile.get(tile);
      return now == null ? head : `G[${id}|${now}|`;
    });
  return relabelled === next;
}

/** The ids of the leaves that are group members in a tree print (a group's members hold no parentheses). */
function groupMemberIds(print: string): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const [, body] of print.matchAll(/G\[[^\]]*\]\(([^()]*)\)/g)) {
    for (const [, id] of body!.matchAll(LEAF_TOKEN)) ids.add(id!);
  }
  return ids;
}

/** A leaf's printed fields as a group member keeps them: without `TILING_GROUP_MEMBER_DROPPED_FIELDS`. */
const memberFields = (fields: string): string =>
  fields
    .split("|")
    .filter((field) => !TILING_GROUP_MEMBER_DROPPED_FIELDS.some((dropped) => field.startsWith(`${dropped}=`)))
    .join("|");

/** Whether a leaf that changed place between two tree prints carries a field the layout reads (a pin or a floor). */
function movedPaneSizes(old: string, next: string): boolean {
  const order = (print: string): string[] => [...print.matchAll(LEAF_TOKEN)].map((m) => m[1]!);
  const before = order(old);
  const after = order(next);
  return [...old.matchAll(LEAF_TOKEN)].some(([, id, , fields]) => before.indexOf(id!) !== after.indexOf(id!) && /\|(sizing|minBBoxPx|resizeFloor)=/.test(fields ?? ""));
}

/** A leaf's printed fields without the ones a collapsed pane's place decides (`collapsedDimension`, `sizing`). */
const placeFree = (fields: string): string =>
  fields
    .split("|")
    .filter((field) => !field.startsWith("collapsedDimension=") && !field.startsWith("sizing="))
    .join("|");

/**
 * Whether every difference between `old` and `next` is a tree print that {@link relabelsTo} explains, at least one
 * such difference exists, and nothing else (a number, a verdict, a key) moved.
 */
export function swapCarries(old: Json, next: Json): boolean {
  let explained = 0;
  const walk = (a: Json, b: Json): boolean => {
    if (!differs(a, b)) return true;
    if (typeof a === "string" && typeof b === "string") {
      if (relabelsTo(a, b) !== true) return false;
      explained++;
      return true;
    }
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => walk(x, b[i]));
    if (a != null && b != null && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const k of keys) if (!walk((a as Record<string, Json>)[k], (b as Record<string, Json>)[k])) return false;
      return true;
    }
    return false;
  };
  return walk(old, next) && explained > 0;
}

// ---------------------------------------------------------------- old rects

interface R {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The old answer's rects: a leaf's, a split's box, and the split's old ratio where it was recorded. */
interface OldRects {
  leaf(id: string): R | undefined;
  split(id: string): R | undefined;
  ratio(id: string): number | undefined;
}

const toR = (row: readonly Json[]): R => ({ x: Number(row[1]), y: Number(row[2]), width: Number(row[3]), height: Number(row[4]) });

/** The rects of a `layouts` entry (`leaves`: `[id, x, y, w, h]`, `splits`: `[id, x, y, w, h, ratio]`). */
function oldFromEntry(entry: Json): OldRects {
  const e = (entry ?? {}) as { leaves?: Json[][]; splits?: Json[][] };
  const leaves = new Map((e.leaves ?? []).map((row) => [String(row[0]), toR(row)] as const));
  const splits = new Map((e.splits ?? []).map((row) => [String(row[0]), { rect: toR(row), ratio: Number(row[5]) }] as const));
  return { leaf: (id) => leaves.get(id), split: (id) => splits.get(id)?.rect, ratio: (id) => splits.get(id)?.ratio };
}

const shownLeaves = (node: TilingLayoutNode): string[] =>
  node.kind === "leaf" ? [node.id] : node.kind === "group" ? [node.activeMemberId] : [...shownLeaves(node.first), ...shownLeaves(node.second)];

const bbox = (rects: readonly (R | undefined)[]): R | undefined => {
  const all = rects.filter((r): r is R => r != null);
  if (all.length === 0 || all.length !== rects.length) return undefined;
  const x = Math.min(...all.map((r) => r.x));
  const y = Math.min(...all.map((r) => r.y));
  return { x, y, width: Math.max(...all.map((r) => r.x + r.width)) - x, height: Math.max(...all.map((r) => r.y + r.height)) - y };
};

/** A node's rect: a leaf's, a group's active member's, a split's box (a master split: its leaves' bounding box). */
function rectOfNode(node: TilingLayoutNode, rects: OldRects): R | undefined {
  if (node.kind === "leaf") return rects.leaf(node.id);
  if (node.kind === "group") return rects.leaf(node.activeMemberId);
  const box = node.layoutMode === "master" ? undefined : rects.split(node.id);
  return box ?? bbox(shownLeaves(node).map((id) => rects.leaf(id)));
}

const dimOf = (axis: "horizontal" | "vertical"): "width" | "height" => (axis === "horizontal" ? "width" : "height");
const crossOf = (axis: "horizontal" | "vertical"): "width" | "height" => (axis === "horizontal" ? "height" : "width");
const startOf = (r: R, dim: "width" | "height"): number => (dim === "width" ? r.x : r.y);

/** A node's pin along `dim`: static in it with a finite px above 0, else null. */
function pinOf(node: TilingLayoutNode, dim: "width" | "height"): number | null {
  const sizing = node.sizing;
  const px = dim === "width" ? sizing?.widthPx : sizing?.heightPx;
  return sizing?.[dim] === "static" && px != null && Number.isFinite(px) && px > 0 ? px : null;
}

/**
 * What the panes inside `node` pinned along `dim` under their own floor give back to its need: each one's floor (by
 * `resolveAlongAxisFloor`, measured by the nearest split along `dim`, at least 1 px) less its pin of at least 1 px,
 * summed. A collapsed pane's title bar in the dimension it collapsed in gives nothing back.
 */
function pinGiveBack(node: TilingLayoutNode, dim: "width" | "height", measuring: TilingSplitNode, config: TilingLayoutConfig): number {
  if (node.kind === "split" && node.layoutMode !== "master") {
    const next = dimOf(node.axis) === dim ? node : measuring;
    return pinGiveBack(node.first, dim, next, config) + pinGiveBack(node.second, dim, next, config);
  }
  const pin = pinOf(node, dim);
  if (pin == null || pin < 1) return 0;
  if (node.kind === "leaf" && node.collapsed === true && (node.collapsedDimension ?? dim) === dim) return 0;
  const floor = Math.max(resolveAlongAxisFloor(node, dim === "width" ? "horizontal" : "vertical", measuring.minPaneSizePx, config).floorPx, 1);
  return Math.max(0, floor - pin);
}

/**
 * What tab groups inside `node` add to its need along `dim` under `resizeFloor: "body"`: each non-empty group's
 * `Math.max` member floor (`resolveAlongAxisMinPaneSizePx`, at least 1 px) less the split/config fallback (at least
 * 1 px), summed along same-axis binary splits and taken as `Math.max` across cross-axis ones.
 */
function groupFloorLift(
  node: TilingLayoutNode,
  dim: "width" | "height",
  measuring: TilingSplitNode,
  config: TilingLayoutConfig,
): number {
  if ((config.resizeFloor ?? "chrome") !== "body") return 0;
  if (node.kind === "split" && node.layoutMode !== "master") {
    if (dimOf(node.axis) === dim) {
      return groupFloorLift(node.first, dim, node, config) + groupFloorLift(node.second, dim, node, config);
    }
    return Math.max(groupFloorLift(node.first, dim, measuring, config), groupFloorLift(node.second, dim, measuring, config));
  }
  if (node.kind === "group" && node.members.length > 0) {
    const splitFloor =
      measuring.minPaneSizePx != null && Number.isFinite(measuring.minPaneSizePx) && measuring.minPaneSizePx >= 0
        ? measuring.minPaneSizePx
        : undefined;
    const fallback = splitFloor ?? config.minPaneSizePx;
    const floor = resolveAlongAxisMinPaneSizePx(
      node,
      dim === "width" ? "horizontal" : "vertical",
      measuring.minPaneSizePx,
      config.minPaneSizePx,
    );
    return Math.max(0, Math.max(floor, 1) - Math.max(fallback, 1));
  }
  return 0;
}

// ---------------------------------------------------------------- the tags of one layout

interface SplitFinding {
  readonly id: string;
  readonly tags: Set<GoldenTag>;
  /** True where the tags rest on the new layout's facts alone (no old rects were compared for this split). */
  readonly weak: boolean;
  readonly leaves: readonly string[];
  readonly note: string;
}

interface Measure {
  readonly tree: TilingLayoutNode;
  readonly area: TilingRect;
  readonly config: TilingLayoutConfig;
  /** The old rects; absent where the fixture records none (the tags then rest on the new layout alone). */
  readonly old?: OldRects;
  /** `drops`: the old rect of the one pane that was recorded, and the leaf it is. The other side is taken as the box less this one and the gutter. */
  readonly landing?: { readonly leafId: string };
}

const gutterOf = (split: TilingSplitNode, config: TilingLayoutConfig): number =>
  Math.max(0, split.gapPx ?? config.gapPx) + Math.max(0, config.handleSizePx);

/** Every non-master split of the layout, with the tags its facts show. */
function splitFindings(m: Measure): SplitFinding[] {
  const decisions = layoutDecisions(m.tree, m.area, m.config);
  const geometry = resolveLayoutGeometry(m.tree, m.area, m.config);
  const now: OldRects = {
    leaf: (id) => geometry.leaves.get(id),
    split: (id) => geometry.splits.get(id)?.rect,
    ratio: (id) => geometry.splits.get(id)?.ratio,
  };
  const findings: SplitFinding[] = [];
  for (const [id, d] of decisions) {
    const split = d.split;
    const dim = dimOf(split.axis);
    const cross = crossOf(split.axis);
    const box = d.geometry.rect;
    const extent = box[dim];
    const g = gutterOf(split, m.config);
    const step = d.geometry.step;
    const tags = new Set<GoldenTag>();
    const notes: string[] = [];
    const nodes = [split.first, split.second] as const;
    const sides = [d.a, d.b] as const;
    const newRects = nodes.map((n) => rectOfNode(n, now));
    const newLen = newRects.map((r) => r?.[dim] ?? Number.NaN);
    const known = m.landing != null ? shownLeaves(split.first).concat(shownLeaves(split.second)) : [];
    // The old rects of the two sides; with only the landing recorded, the side holding the dropped pane is its rect and the other the rest of the box.
    let oldRects: (R | undefined)[] = [undefined, undefined];
    if (m.old != null) {
      oldRects = nodes.map((n) => rectOfNode(n, m.old!));
      if (m.landing != null) {
        const holds = nodes.map((n) => shownLeaves(n).length === 1 && shownLeaves(n)[0] === m.landing!.leafId);
        const at = holds.findIndex((h) => h);
        if (at < 0 || !known.includes(m.landing.leafId)) oldRects = [undefined, undefined];
        else {
          const own = oldRects[at]!;
          const rest = Math.max(0, extent - g - own[dim]);
          const other = newRects[1 - at]!;
          const fake: R = dim === "width" ? { ...other, width: rest } : { ...other, height: rest };
          oldRects = at === 0 ? [own, fake] : [fake, own];
        }
      }
    }
    const oldLen = oldRects.map((r) => r?.[dim] ?? Number.NaN);
    const haveOld = oldRects.every((r) => r != null);
    // With only a landing recorded, a split that does not hold the dropped pane itself has no old side lengths: facts alone.
    const weak = m.old == null || (m.landing != null && !haveOld);
    const moved = haveOld && (Math.abs(oldLen[0]! - newLen[0]!) > EPS || Math.abs(oldLen[1]! - newLen[1]!) > EPS);

    // squeezed
    if (step === "squeezed" && (weak || (moved && Math.abs(oldLen[0]! - oldLen[1]!) <= EPS))) {
      tags.add("squeezed");
      notes.push(`${id}: squeezed, sides ${fmt(newLen)}${haveOld ? ` (old ${fmt(oldLen)})` : ""}`);
    }
    // short room by needs: each side lands at or under its need where the old sides were in the proportion of the needs
    if (step === "squeezed") {
      const underNeed = sides.every((s, i) => newLen[i]! <= (s.need ?? 0) + EPS);
      const needA = sides[0].need ?? 0;
      const needB = sides[1].need ?? 0;
      const proportional = haveOld && Math.abs(oldLen[0]! * needB - oldLen[1]! * needA) <= 1e-6 * Math.max(1, needA * needB);
      if (underNeed && (weak || (moved && proportional))) {
        tags.add("short room by needs");
        notes.push(`${id}: short room, sides ${fmt(newLen)} under needs ${fmt([needA, needB])}${haveOld ? ` (old ${fmt(oldLen)}, in the proportion of the needs)` : ""}`);
      }
    }
    // pin cut for sibling: the pin lands under its length because the sibling stands above its need
    sides.forEach((side, i) => {
      const fixed = side.fixed;
      const otherNeed = sides[1 - i]!.need ?? 0;
      if (fixed == null || fixed.keep === true || (step !== "fixed" && step !== "squeezed")) return;
      if (!(newLen[i]! < fixed.length - EPS && newLen[1 - i]! > otherNeed + EPS)) return;
      const slack = OLD_SHORTFALL_GUTTERS * g + OLD_SHORTFALL_PX + EPS;
      const wasAtNeed = haveOld && Math.abs(oldLen[1 - i]! - otherNeed) <= slack && oldLen[1 - i]! < newLen[1 - i]! - EPS;
      if (weak || wasAtNeed) {
        tags.add("pin cut for sibling");
        notes.push(`${id}: side ${i} pin ${fixed.length} lands ${newLen[i]!.toFixed(3)}, sibling ${newLen[1 - i]!.toFixed(3)} over its need ${otherNeed.toFixed(3)}${haveOld ? ` (old sibling ${oldLen[1 - i]!.toFixed(3)})` : ""}`);
      }
    });
    // pin yields, floor lands, 1 px guard, cross cut, per side
    const netOn = sides[0].net !== false && sides[1].net !== false;
    sides.forEach((side, i) => {
      const node = nodes[i]!;
      const len = newLen[i]!;
      const fixed = side.fixed;
      if (fixed != null && fixed.keep !== true && (step === "fixed" || step === "squeezed") && len < fixed.length - EPS && (weak || (haveOld && Math.abs(oldLen[i]! - fixed.length) <= EPS))) {
        tags.add("pin yields");
        notes.push(`${id}: side ${i} pin ${fixed.length} lands ${len.toFixed(3)}${haveOld ? ` (old ${oldLen[i]!.toFixed(3)})` : ""}`);
      }
      const need = side.need ?? 0;
      const needEff = step === "ratio" && netOn ? Math.max(need, 0.05 * extent - g / 2) : need;
      if (fixed == null && step !== "squeezed" && step !== "no-room" && len >= needEff - EPS && Number.isFinite(len)) {
        const slack = OLD_SHORTFALL_GUTTERS * g + OLD_SHORTFALL_PX + EPS;
        const landsOld = (): boolean => {
          const was = oldLen[i]!;
          // (a) the old rect was under its need by what the old landing could miss; (b) the old layout fell back to equal
          // halves because its own (larger) need did not fit, at any shortfall; (c) the old rect stopped above the need by the
          // lift and the new one lands exactly on it.
          return (
            (was < needEff - EPS && needEff - was <= slack) ||
            (was < needEff - EPS && Math.abs(oldLen[0]! - oldLen[1]!) <= EPS) ||
            (Math.abs(len - needEff) <= EPS && was > needEff + EPS && was - needEff <= slack)
          );
        };
        if (weak ? Math.abs(len - needEff) <= EPS : haveOld && landsOld()) {
          tags.add("floor lands");
          notes.push(`${id}: side ${i} need ${needEff.toFixed(3)} lands ${len.toFixed(3)}${haveOld ? ` (old ${oldLen[i]!.toFixed(3)})` : ""}`);
        }
      }
      // A side whose need is the 1 px guard (its panes have a floor of 0 along the split) lands exactly on it.
      if (need <= 1 + FIT && Math.abs(len - 1) <= EPS && (weak || (haveOld && Math.abs(oldLen[i]! - 1) > EPS))) {
        tags.add("1 px guard");
        notes.push(`${id}: side ${i} lands 1 px at floor ${need}${haveOld ? ` (old ${oldLen[i]!.toFixed(3)})` : ""}`);
      }
      const pin = pinOf(node, cross);
      const boxCross = box[cross];
      const newCross = newRects[i]?.[cross];
      const oldCross = oldRects[i]?.[cross];
      if (pin != null && pin > boxCross + EPS && newCross != null && Math.abs(newCross - boxCross) <= EPS && (weak || (oldCross != null && oldCross > boxCross + EPS))) {
        tags.add("cross cut");
        notes.push(`${id}: side ${i} pin across ${pin} cut to ${boxCross.toFixed(3)}${oldCross != null ? ` (old ${oldCross.toFixed(3)})` : ""}`);
      }
    });
    // pin need: a side holding panes pinned under their floors needs less by at most what those pins give back.
    if (haveOld && !weak && moved && m.landing == null) {
      sides.forEach((side, i) => {
        const back = pinGiveBack(nodes[i]!, dim, split, m.config);
        const need = side.need ?? 0;
        const otherNeed = sides[1 - i]!.need ?? 0;
        if (back <= EPS) return;
        const raised =
          step === "squeezed"
            ? oldLen[1 - i]! > EPS && otherNeed > 0
              ? (oldLen[i]! * otherNeed) / oldLen[1 - i]! - need
              : Number.NaN
            : newLen[i]! < oldLen[i]! - EPS
              ? oldLen[i]! - need
              : Number.NaN;
        if (raised > EPS && raised <= back + EPS) {
          tags.add("pin need");
          notes.push(`${id}: side ${i} need ${need.toFixed(3)} was ${(need + raised).toFixed(3)} (pins under their floors give back ${back.toFixed(3)})`);
        }
      });
      sides.forEach((side, i) => {
        const lift = groupFloorLift(nodes[i]!, dim, split, m.config);
        if (lift <= EPS) return;
        const need = side.need ?? 0;
        const needEff = step === "ratio" && netOn ? Math.max(need, 0.05 * extent - g / 2) : need;
        if (newLen[i]! > oldLen[i]! + EPS && newLen[i]! <= needEff + EPS) {
          tags.add("group floor");
          notes.push(`${id}: side ${i} grew ${oldLen[i]!.toFixed(3)} → ${newLen[i]!.toFixed(3)} to need ${needEff.toFixed(3)} (group floor lift ${lift.toFixed(3)})`);
        }
      });
    }
    // kept exact
    if (step === "kept") {
      const boxEnd = startOf(box, dim) + extent;
      const oldBox = m.old?.split(split.id);
      const oldEnd = oldBox != null ? startOf(oldBox, dim) + oldBox[dim] : boxEnd;
      const ran = oldRects.some((r) => r != null && startOf(r, dim) + r[dim] > oldEnd + EPS);
      if (weak || ran) {
        tags.add("kept exact");
        notes.push(`${id}: kept, sides ${fmt(newLen)}${ran ? ` (old ran past the box ${fmt(oldLen)})` : ""}`);
      }
    }
    findings.push({ id, tags, weak, leaves: shownLeaves(split), note: notes.join("; ") });
  }
  return findings;
}

const fmt = (values: readonly number[]): string => `[${values.map((v) => v.toFixed(3)).join(", ")}]`;

const tagsOf = (findings: readonly SplitFinding[]): Set<GoldenTag> => {
  const out = new Set<GoldenTag>();
  for (const f of findings) for (const t of f.tags) out.add(t);
  return out;
};

const factsOf = (findings: readonly SplitFinding[]): string => findings.filter((f) => f.tags.size > 0).map((f) => f.note).join("; ");

/** What a case's layout shows when no old rects are compared: the tags of the layout and of the layout with `leafId` lifted out. */
function weakFindings(tree: TilingLayoutNode, leafId: string | null, config: TilingLayoutConfig, area: TilingRect): SplitFinding[] {
  const out = splitFindings({ tree, area, config });
  if (leafId != null) {
    const base = removeLeafTile(tree, leafId);
    if (base != null) out.push(...splitFindings({ tree: base, area, config }));
  }
  return out;
}

// ---------------------------------------------------------------- shapes

/** Every split's stored ratio in a `shape()` line, by split id, in reading order. */
function shapeRatios(shape: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of shape.matchAll(/S\[([^|\]]+)\|[hv]\|([^|\]]+)/g)) out.set(m[1]!, Number(m[2]));
  return out;
}

/** The split ids whose stored ratio differs between two shapes, and whether everything else in them is the same. */
function ratioChanges(oldShape: string, newShape: string): { ids: string[]; sameApartFromRatios: boolean } {
  const a = shapeRatios(oldShape);
  const b = shapeRatios(newShape);
  const ids = [...b.keys()].filter((id) => a.has(id) && Math.abs(a.get(id)! - b.get(id)!) > FIT);
  const strip = (s: string): string => s.replace(/(S\[[^|\]]+\|[hv]\|)[^|\]]+/g, "$1");
  return { ids, sameApartFromRatios: strip(oldShape) === strip(newShape) };
}

// ---------------------------------------------------------------- the fixtures

type Sections = Readonly<Record<string, unknown>>;

interface Verdict {
  readonly tags: GoldenTag[];
  readonly basis: GoldenBasis;
  readonly facts: string;
}

const goldenTree = (name: string): TilingLayoutNode | undefined => goldenTrees().find((t) => t.name === name)?.tree;
const configNamed = (name: string): TilingLayoutConfig | undefined => CONFIGS[name];

/**
 * The tags the old entry of a layout (`leaves` rows `[id, x, y, w, h]`, `splits` rows `[id, x, y, w, h, ratio]`) gets
 * against the layout of `tree` in `area` now. What `layouts` cases go through, exported so the classifier can be tried
 * on a layout of its own making.
 */
export function tagLayoutEntry(tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig, oldEntry: unknown): GoldenTag[] {
  return [...tagsOf(splitFindings({ tree, area, config, old: oldFromEntry(oldEntry) }))];
}

/**
 * The sized reasons in `tree` that reach one of `panes`: what the old unit square read a size from, and only where it
 * could move one of them. A split's own gap reaches the panes of that split; a pin (along or across) and a collapsed
 * pane reach the panes of the split they are a side of (the whole tree for the root). A master split and a pane's
 * `minBBoxPx` are not reasons: the old unit square laid a master split out by its stored ratio as now, and a px floor
 * cannot fit a 1-unit box, so its split fell back to halves as now.
 */
export function unitSquareReasons(tree: TilingLayoutNode, panes: ReadonlySet<string>): string[] {
  const out = new Set<string>();
  const reaches = (scope: TilingLayoutNode): boolean => readLeafNodeIds(scope).some((id) => panes.has(id));
  const walk = (node: TilingLayoutNode, scope: TilingLayoutNode): void => {
    if (node.kind === "split") {
      if (node.gapPx != null && node.gapPx > 0 && reaches(node)) out.add(`split gap ${node.id}`);
      walk(node.first, node);
      walk(node.second, node);
      return;
    }
    if (node.kind === "group") node.members.forEach((member) => walk(member, scope));
    if ((pinOf(node, "width") != null || pinOf(node, "height") != null) && reaches(scope)) out.add(`pin ${node.id}`);
    if (node.kind === "leaf" && node.collapsed === true && reaches(scope)) out.add(`collapsed ${node.id}`);
  };
  walk(tree, tree);
  return [...out];
}

/**
 * A `focus` case: `old` and `next` are the recorded neighbours (`left right up down`, `-` for none) of `from`. Tagged
 * `unit square` only where a sized reason reaches the pane focus starts from or a target that changed (old or new);
 * otherwise no tag, so the case stays unmatched.
 */
export function tagFocusCase(tree: TilingLayoutNode, from: string, old: string, next: string): { tags: GoldenTag[]; facts: string } {
  const was = old.split(" ");
  const now = next.split(" ");
  const panes = new Set<string>([from]);
  now.forEach((id, i) => {
    if (id === was[i]) return;
    for (const target of [id, was[i]]) if (target != null && target !== "-") panes.add(target);
  });
  const reasons = unitSquareReasons(tree, panes);
  return {
    tags: reasons.length > 0 ? ["unit square"] : [],
    facts: `directional focus moved: ${old} to ${next} (sized reasons reaching ${[...panes].join(", ")}: ${reasons.join(", ") || "none"})`,
  };
}

function classifyLayouts(key: string, old: Json): Verdict | null {
  const [name, cname, ai] = key.split("/");
  const tree = goldenTree(name ?? "");
  const config = configNamed(cname ?? "");
  const area = AREAS[Number(ai)];
  if (tree == null || config == null || area == null) return null;
  const findings = splitFindings({ tree, area, config, old: oldFromEntry(old) });
  return { tags: [...tagsOf(findings)], basis: "rects", facts: factsOf(findings) };
}

function classifyDragStage(key: string, oldSections: Sections): Verdict | null {
  const [name, size, leafId] = key.split("/");
  const area = AREAS.findIndex((a) => `${a.width}x${a.height}` === size);
  const tree = goldenTree(name ?? "");
  const oldLayout = oldSections.layouts as Record<string, Json> | undefined;
  if (tree == null || area < 0 || oldLayout == null || leafId == null) return null;
  const findings = splitFindings({ tree, area: AREAS[area]!, config: CONFIGS.default!, old: oldFromEntry(oldLayout[`${name}/default/${area}`]) }).filter((f) => f.leaves.includes(leafId));
  return { tags: [...tagsOf(findings)], basis: "rects", facts: factsOf(findings) };
}

function classifyDropLanding(key: string, oldEntry: { landing: number[] | null }, newEntry: { landing: number[] | null }): Verdict | null {
  const [name, pair, zone] = key.split("/");
  const [s, t] = (pair ?? "").split(">");
  const tree = dropTrees().find((x) => x.name === name)?.tree;
  if (tree == null || s == null || t == null || !DROP_ZONES.includes(zone as (typeof DROP_ZONES)[number]) || oldEntry.landing == null || newEntry.landing == null) return null;
  const { committed } = dropCommit(tree, s, t, zone as (typeof DROP_ZONES)[number]);
  const tile = findLeafById(tree, s)?.tileId;
  // The landing is the rect of the dropped pane's tile in the tree the release commits (a swap puts it in the target's leaf).
  const landed = committed == null || tile == null ? null : findLeafByTileId(committed, tile);
  if (committed == null || landed == null) return null;
  const old: OldRects = {
    leaf: (id) => (id === landed.id ? { x: oldEntry.landing![0]!, y: oldEntry.landing![1]!, width: oldEntry.landing![2]!, height: oldEntry.landing![3]! } : undefined),
    split: () => undefined,
    ratio: () => undefined,
  };
  const findings = splitFindings({ tree: committed, area: { x: 0, y: 0, width: 1280, height: 800 }, config: CONFIGS.default!, old, landing: { leafId: landed.id } }).filter((f) => f.leaves.includes(landed.id));
  return { tags: [...tagsOf(findings)], basis: findings.some((f) => f.tags.size > 0 && f.weak) ? "facts only" : "landing", facts: factsOf(findings) };
}

const DROP_VALID_CASES: readonly { readonly label: string; readonly config: "default" | "body"; readonly area: 0 | 2 }[] = [
  { label: "default 1280x800", config: "default", area: 0 },
  { label: "default 320x240", config: "default", area: 2 },
  { label: "body 1280x800", config: "body", area: 0 },
  { label: "body 320x240", config: "body", area: 2 },
];

/**
 * `drops`: the verdicts (`valid`). Facts only. The drag's hit refuses a place for one of two reasons, judged on the new
 * layouts: `room-along` / `room-across` (in the base layout, with the dropped pane lifted out, the target is under
 * `2 * min` plus the gutter along the split, or under `min` across it) and `fit` (in the layout the place makes, the
 * dropped pane or its target is under `min` wide or high, to within 1e-6: placement's `dropFits`). A place that flips to
 * taken must show both rules met, with a pane landing on a limit exactly (a floor that lands) or else the tags of the
 * splits that hold it; a place that flips to refused must show the rule it was refused by broken, and the tags of the
 * splits around the pane that breaks it (squeezed, a pin that yields, ...).
 */
function classifyDropVerdicts(key: string, oldEntry: { valid: number[]; tree: string }, newEntry: { valid: number[]; tree: string }): Verdict | null {
  const [name, pair, zone] = key.split("/");
  const [s, t] = (pair ?? "").split(">");
  const tree = dropTrees().find((x) => x.name === name)?.tree;
  if (tree == null || s == null || t == null || !DROP_ZONES.includes(zone as (typeof DROP_ZONES)[number])) return null;
  const { place } = dropCommit(tree, s, t, zone as (typeof DROP_ZONES)[number]);
  const draggedTile = findLeafById(tree, s)?.tileId;
  const atTile = place.kind === "swap" || place.kind === "beside" ? place.at : null;
  const tags = new Set<GoldenTag>();
  const notes: string[] = [];
  let unexplained = false;
  newEntry.valid.forEach((v, i) => {
    if (v === oldEntry.valid[i] || v < 0 || oldEntry.valid[i]! < 0) return;
    const c = DROP_VALID_CASES[i]!;
    const area = AREAS[c.area]!;
    const config = CONFIGS[c.config]!;
    const min = config.minPaneSizePx;
    const gutter = config.gapPx + config.handleSizePx;
    const drag = layoutDrag(tree, s, area, config);
    // A refused place's layout is the lift's; the layout the change makes is the one a drag with no minimum records.
    const change = layoutDrag(tree, s, area, { ...config, minPaneSizePx: 0 })?.after(place).tree.layout ?? null;
    const code = drag?.after(place).refusal?.code ?? null;
    const atBase = atTile != null ? drag?.base.layout.get(atTile) : undefined;
    if (drag == null || change == null || draggedTile == null || atTile == null || atBase == null) {
      unexplained = true;
      notes.push(`${c.label}: verdict ${oldEntry.valid[i]} to ${v}, nothing to read`);
      return;
    }
    const sideways = place.kind === "beside" && (place.side === "left" || place.side === "right");
    const along = sideways ? atBase.width : atBase.height;
    const across = sideways ? atBase.height : atBase.width;
    const roomRule = place.kind === "beside";
    const roomAlongOk = !roomRule || along >= 2 * min + gutter - EPS;
    const roomAcrossOk = !roomRule || across >= min - EPS;
    const rects = resolveLayoutGeometry(change, area, config).leaves;
    const panes = [draggedTile, atTile].flatMap((tile) => {
      const leaf = findLeafByTileId(change, tile);
      const r = leaf == null ? undefined : rects.get(leaf.id);
      return leaf == null || r == null ? [] : [{ id: leaf.id, least: Math.min(r.width, r.height) }];
    });
    if (panes.length < 2) {
      unexplained = true;
      notes.push(`${c.label}: verdict ${oldEntry.valid[i]} to ${v}, a pane of the change is not drawn`);
      return;
    }
    const smallest = panes.reduce((a, b) => (b.least < a.least ? b : a));
    const fitOk = smallest.least >= min - EPS;
    const holding = (layout: TilingLayoutNode, id: string): SplitFinding[] => splitFindings({ tree: layout, area, config }).filter((f) => f.leaves.includes(id) && f.tags.size > 0);
    const atLeaf = findLeafByTileId(tree, atTile);
    if (v === 1) {
      const lands = (roomRule && (Math.abs(along - (2 * min + gutter)) <= EPS || Math.abs(across - min) <= EPS)) || Math.abs(smallest.least - min) <= EPS;
      const around = [...holding(change, smallest.id), ...(atLeaf != null ? holding(tree, atLeaf.id) : [])];
      if (!(roomAlongOk && roomAcrossOk && fitOk && code == null)) unexplained = true;
      else if (lands) tags.add("floor lands");
      else if (around.length > 0) around.forEach((f) => f.tags.forEach((tag) => tags.add(tag)));
      else unexplained = true;
      notes.push(`${c.label}: now taken, target ${along.toFixed(3)} x ${across.toFixed(3)} in the base (needs ${(2 * min + gutter).toFixed(3)} x ${min}), smallest pane of the change ${smallest.least.toFixed(3)}`);
    } else {
      const around = !roomAlongOk || !roomAcrossOk ? (atLeaf != null ? holding(tree, atLeaf.id) : []) : holding(change, smallest.id);
      const shown = !roomAlongOk || !roomAcrossOk || !fitOk;
      // The target lands exactly on the limit the room rule asks for (its floor), a hair under it by float error, and the room
      // rule compares without a tolerance: a floor that lands, refused by the last bit.
      const strict = code != null && code.startsWith("room") && roomRule && (Math.abs(along - (2 * min + gutter)) <= EPS || Math.abs(across - min) <= EPS) && (along < 2 * min + gutter || across < min);
      if (strict) {
        tags.add("floor lands");
        notes.push(`${c.label}: the target lands on the room limit and the room rule has no tolerance (float noise)`);
      } else if (!shown || code == null || around.length === 0) unexplained = true;
      else around.forEach((f) => f.tags.forEach((tag) => tags.add(tag)));
      notes.push(`${c.label}: now refused (${String(code)}), target ${along.toFixed(3)} x ${across.toFixed(3)} in the base, smallest pane of the change ${smallest.least.toFixed(3)}${around.length > 0 ? `, ${factsOf(around)}` : ""}`);
    }
  });
  if (unexplained) tags.clear();
  return { tags: [...tags], basis: "facts only", facts: notes.join("; ") };
}

/** `drop-boundary`'s drop verdicts: the pair after the place, laid out by placement at the stage's size. */
function classifyDropBoundary(key: string, oldVerdicts: Json[], newVerdicts: Json[]): Verdict | null {
  const [, gapText, handleText, minText] = key.split("/");
  const gap = Number(gapText);
  const handle = Number(handleText);
  const min = Number(minText);
  const need = min * 2 + (gap + handle);
  const zones = ["left", "top", "center"] as const;
  const deltas = [0, 1e-12, -1e-12, 1e-9, -1e-9];
  const tags = new Set<GoldenTag>();
  const notes: string[] = [];
  oldVerdicts.forEach((was, i) => {
    const now = newVerdicts[i];
    if (was === now) return;
    const zone = zones[Math.floor(i / 10)]!;
    const delta = deltas[Math.floor((i % 10) / 2)]!;
    const stage = i % 2;
    const along = need + delta;
    const across = min + delta;
    const size =
      zone === "top"
        ? stage === 0 ? { width: 300, height: along } : { width: across, height: along }
        : stage === 0 ? { width: along, height: 300 } : { width: along, height: across };
    // The pair after the place: left and top put A first, a swap puts B first.
    const tree: Split<string> = { id: "p", a: { pane: zone === "center" ? "B" : "A" }, b: { pane: zone === "center" ? "A" : "B" }, axis: zone === "top" ? "y" : "x", ratio: 0.5 };
    const laid = layoutSplitTree(tree, { x: 0, y: 0, ...size }, { gap, handle, floor: () => ({ min, net: false }) });
    const g = laid.splits.get("p")!;
    const shortBy = need - along;
    if (now === 1 && g.step !== "squeezed" && shortBy <= FIT + EPS * 0) {
      tags.add("floor lands");
      notes.push(`${zone} ${delta}: need ${need.toFixed(12)} extent ${along.toFixed(12)} fits within ${FIT}, step ${g.step}`);
    } else notes.push(`${zone} ${delta}: ${String(was)} to ${String(now)}, step ${g.step}, short by ${shortBy}`);
  });
  return { tags: [...tags], basis: "facts only", facts: [...new Set(notes)].slice(0, 4).join("; ") };
}

/** `drop-boundary`'s odd stored ratios: the case's own tree, with rects. */
function classifyOddRatio(key: string, old: Json): Verdict | null {
  const [, name, cname, kind] = key.split("/");
  const L = (id: string): TilingLayoutNode => ({ kind: "leaf", id, tileId: `t-${id}` });
  const layout: TilingLayoutNode = {
    kind: "split",
    id: "s",
    axis: "horizontal",
    ratio: 0.5,
    first: L("A"),
    second: { kind: "split", id: "t", axis: "vertical", ratio: 0.5, first: L("B"), second: L("C") },
  };
  const ratios: Record<string, unknown> = { inf: Number.POSITIVE_INFINITY, "-inf": Number.NEGATIVE_INFINITY, null: null, string: "0.3", true: true };
  const config = configNamed(cname ?? "");
  if (config == null || name == null || !(name in ratios) || kind !== "binary") return null;
  const tree = { ...layout, ratio: ratios[name] } as unknown as TilingLayoutNode;
  const findings = splitFindings({ tree, area: AREAS[0]!, config, old: oldFromEntry(old) });
  return { tags: [...tagsOf(findings)], basis: "rects", facts: factsOf(findings) };
}

function classifyNormalize(key: string, oldShape: string, newShape: string): Verdict | null {
  const [n, corruption, cname] = key.split("/");
  if (n == null || corruption == null || (cname !== "default" && cname !== "body")) return null;
  return classifyStoredRatios(healedTree(Number(n), corruption, cname), NORMALIZE_AREA, CONFIGS[cname]!, oldShape, newShape);
}

/** A split of `tree` by id. */
function splitById(tree: TilingLayoutNode, id: string): TilingSplitNode | undefined {
  if (tree.kind === "split") return tree.id === id ? tree : splitById(tree.first, id) ?? splitById(tree.second, id);
  return undefined;
}

/** What the grow reducer measures a split against, whatever its box: one extent, one gutter, and the pane minimum on both sides. */
interface GrowMeasure {
  readonly extent: number;
  readonly gap: number;
  readonly min: number;
}

/**
 * A case recorded as a shape: the stored ratios that changed, each judged by the split's decision in the new tree (`repair`:
 * a split a ratio decides, a master split included), and, where the new ratio lands a side exactly at its need and the old
 * one left it off by what the old landing could miss, `floor lands`. The need is the layout's (the repair), or for the grow
 * reducer its own measure (`grow`).
 */
function classifyStoredRatios(tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig, oldShape: string, newShape: string, grow?: GrowMeasure): Verdict {
  const { ids, sameApartFromRatios } = ratioChanges(oldShape, newShape);
  const decisions = layoutDecisions(tree, area, config);
  const tags = new Set<GoldenTag>();
  const notes: string[] = [];
  if (!sameApartFromRatios) notes.push("the tree differs apart from ratios");
  for (const id of ids) {
    const d = decisions.get(id);
    const node = splitById(tree, id);
    if (node == null) {
      notes.push(`${id}: not a split of the new tree`);
      continue;
    }
    const master = node.layoutMode === "master";
    const oldRatio = shapeRatios(oldShape).get(id)!;
    const newRatio = shapeRatios(newShape).get(id)!;
    // A master split is laid out by its ratio; a binary split by the step placement took.
    const step = master ? "ratio" : d?.geometry.step;
    const decidedByRatio = master || step === "ratio" || (step === "squeezed" && d?.geometry.divider != null);
    if (decidedByRatio && sameApartFromRatios) {
      tags.add("repair");
      notes.push(`${id}: ${master ? "master" : step}, stored ${oldRatio.toFixed(6)} to ${newRatio.toFixed(6)}`);
    }
    const g = grow != null ? grow.gap : gutterOf(node, config);
    const e = grow != null ? grow.extent : (d?.geometry.rect[dimOf(node.axis)] ?? Number.NaN);
    const need = grow != null ? [grow.min, grow.min] : [d?.a.need ?? 0, d?.b.need ?? 0];
    const netOn = grow != null || (d != null && d.a.net !== false && d.b.net !== false);
    const needEff = need.map((nd) => (netOn ? Math.max(nd, 0.05 * e - g / 2) : nd));
    const lens = (r: number): number[] => [r * e - g / 2, (1 - r) * e - g / 2];
    const was = lens(oldRatio);
    const now = lens(newRatio);
    for (let i = 0; i < 2; i++) {
      if (now[i]! >= needEff[i]! - EPS && was[i]! < needEff[i]! - EPS && needEff[i]! - was[i]! <= OLD_SHORTFALL_GUTTERS * g + OLD_SHORTFALL_PX + EPS && Math.abs(now[i]! - needEff[i]!) <= EPS) {
        tags.add("floor lands");
        notes.push(`${id}: side ${i} lands at its need ${needEff[i]!.toFixed(3)} (old ${was[i]!.toFixed(3)})`);
      }
    }
  }
  return { tags: [...tags], basis: "ratios", facts: notes.join("; ") };
}

function classifyGrow(key: string, oldShape: string, newShape: string): Verdict | null {
  const [, name, dir] = key.split("/");
  const tree = goldenTree(name ?? "");
  if (tree == null || (dir !== "left" && dir !== "right" && dir !== "up" && dir !== "down")) return null;
  const grown = growLeafToward(tree, readLeafNodeIds(tree)[0]!, dir, GROW_CONSTRAINTS);
  // The grow reducer measures every split against its own extent, gutter and the pane minimum, not against the split's box.
  return classifyStoredRatios(grown, { x: 0, y: 0, width: 1280, height: 800 }, CONFIGS.default!, oldShape, newShape, {
    extent: GROW_CONSTRAINTS.containerSizePx,
    gap: GROW_CONSTRAINTS.gapPx,
    min: GROW_CONSTRAINTS.minPaneSizePx,
  });
}

/** The tile a pane shows: a leaf's, or its group's active member's (the first member's, when none is active). */
const shownTile = (node: TilingLeafNode | TilingGroupNode): string =>
  node.kind === "leaf" ? node.tileId : ((node.members.find((m) => m.id === node.activeMemberId) ?? node.members[0])?.tileId ?? "");

/**
 * The run neighbors of `leafId`'s pane in `tree`, as placement reads them (`goneSides`): the run is a split's same-axis
 * splits flattened (a master split is never part of one, and a split across ends it); a neighbor is the whole pane (a
 * leaf or a group) just before or after the dragged pane in that run. Each comes with the side of it that faces the
 * dragged pane. A pane past a nested split across, a master split's other side, or a pane two places along is none.
 */
function runNeighbors(tree: TilingLayoutNode, leafId: string): Array<{ readonly tile: string; readonly axis: "x" | "y"; readonly facing: "top" | "bottom" | "left" | "right" }> {
  const isPane = (n: TilingLayoutNode): n is TilingLeafNode | TilingGroupNode => n.kind !== "split";
  const holds = (n: TilingLayoutNode): boolean => (n.kind === "leaf" ? n.id === leafId : n.kind === "group" && n.members.some((m) => m.id === leafId));
  const runOf = (n: TilingLayoutNode, axis: TilingSplitNode["axis"]): TilingLayoutNode[] =>
    n.kind !== "split" || n.layoutMode === "master" || n.axis !== axis ? [n] : [...runOf(n.first, axis), ...runOf(n.second, axis)];
  const find = (n: TilingLayoutNode): { axis: TilingSplitNode["axis"]; run: TilingLayoutNode[]; i: number } | null => {
    if (n.kind !== "split") return null;
    if (n.layoutMode === "master") return find(n.first) ?? find(n.second);
    const run = runOf(n, n.axis);
    const i = run.findIndex((e) => isPane(e) && holds(e));
    if (i >= 0) return { axis: n.axis, run, i };
    for (const e of run) {
      const f = find(e);
      if (f != null) return f;
    }
    return null;
  };
  const found = find(tree);
  if (found == null) return [];
  const x = found.axis === "horizontal";
  const out: Array<{ tile: string; axis: "x" | "y"; facing: "top" | "bottom" | "left" | "right" }> = [];
  for (const [j, facing] of [
    [found.i - 1, x ? "right" : "bottom"],
    [found.i + 1, x ? "left" : "top"],
  ] as const) {
    const e = found.run[j];
    if (e != null && isPane(e)) out.push({ tile: shownTile(e), axis: x ? "x" : "y", facing });
  }
  return out;
}

/**
 * The facing bands of the run neighbors of `leafId`'s pane on a basis ({@link runNeighbors}, placement's `goneSides`):
 * a whole pane next to the dragged one in its non-master same-axis run, with the same bounds across as the lift rect
 * (±0.5 px), and on it the end facing the lift rect, laid out on the basis's rect: the centre's 56 % across (24 px at
 * least), the pane's edge band deep (what the centre's 34 % along, 24 px at least, leaves on each side) and at most a
 * quarter of the pane along.
 */
export function facingBands(tree: TilingLayoutNode, leafId: string, drag: NonNullable<ReturnType<typeof layoutDrag>>, basis: "lift" | "base"): TilingRect[] {
  const home = drag.home;
  if (home == null) return [];
  const same = (a: number, b: number): boolean => Math.abs(a - b) <= 0.5;
  const out: TilingRect[] = [];
  for (const { tile, axis, facing } of runNeighbors(tree, leafId)) {
    const at = drag.lift.layout.get(tile);
    const r = (basis === "lift" ? drag.lift : drag.base).layout.get(tile);
    if (at == null || r == null) continue;
    if (axis === "y" ? !same(at.x, home.x) || !same(at.width, home.width) : !same(at.y, home.y) || !same(at.height, home.height)) continue;
    const alongY = facing === "top" || facing === "bottom";
    const along = alongY ? r.height : r.width;
    const across = alongY ? r.width : r.height;
    const depth = Math.min((along - Math.max(0.34 * along, Math.min(24, along))) / 2, along / 4);
    const wide = Math.max(0.56 * across, Math.min(24, across));
    const from = (alongY ? r.x : r.y) + (across - wide) / 2;
    if (facing === "top") out.push({ x: from, y: r.y, width: wide, height: depth });
    else if (facing === "bottom") out.push({ x: from, y: r.y + r.height - depth, width: wide, height: depth });
    else if (facing === "left") out.push({ x: r.x, y: from, width: depth, height: wide });
    else out.push({ x: r.x + r.width - depth, y: from, width: depth, height: wide });
  }
  return out;
}

/**
 * A `drag-home` or `drag-home-return` case whose every change is a step that now reads home where it read something
 * else, at a point (as `cases.ts` takes it) in a facing band of that basis or within the hold's 6 px edge measure of
 * one. Null when any change is something else.
 */
function facingBandHome(fixture: string, key: string, old: Json, next: Json): string | null {
  if (fixture !== "drag-home" && fixture !== "drag-home-return") return null;
  const [name, leafId] = key.split("/");
  const tree = goldenTree(name ?? "");
  if (tree == null || leafId == null) return null;
  return tagFacingBand(tree, leafId, fixture, old, next);
}

/**
 * {@link facingBandHome} on any tree: the dragged leaf `leafId`'s `drag-home` or `drag-home-return` answers, old and
 * new, in the first golden area at the default config. The facts when every change is a step now home in a facing band
 * (or within the edge measure of one), else null.
 */
export function tagFacingBand(tree: TilingLayoutNode, leafId: string, fixture: "drag-home" | "drag-home-return", old: Json, next: Json): string | null {
  const area = AREAS[0]!;
  const r = resolveLayoutGeometry(tree, area, CONFIGS.default!).leaves.get(leafId);
  const drag = layoutDrag(tree, leafId, area, CONFIGS.default!);
  if (r == null || drag == null) return null;
  const c = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  const atBottom = r.y + r.height + 1 > area.y + area.height;
  const edge = atBottom ? r.y : r.y + r.height;
  const sign = atBottom ? -1 : 1;
  const points: Record<string, { x: number; y: number }> =
    fixture === "drag-home"
      ? { "0": { x: r.x + r.width, y: r.y + r.height }, "1": { x: r.x + r.width + 1, y: c.y }, "2": { x: r.x + r.width + 7, y: c.y }, "3": c }
      : { lift: { x: c.x + 10, y: c.y }, away: { x: c.x, y: edge + sign }, gone: { x: c.x, y: edge + sign * 30 }, back: { x: c.x, y: r.y + 8 } };
  // The hold's edge measure: 6 px, at most a quarter of the band's extent per axis, round at the corners.
  const near = (b: TilingRect, p: { x: number; y: number }): boolean => {
    const ex = Math.min(6, 0.25 * b.width);
    const ey = Math.min(6, 0.25 * b.height);
    const dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.width));
    const dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.height));
    if (dx === 0 && dy === 0) return true;
    if ((dx > 0 && ex <= 0) || (dy > 0 && ey <= 0)) return false;
    return (ex > 0 ? (dx / ex) ** 2 : 0) + (ey > 0 ? (dy / ey) ** 2 : 0) <= 1;
  };
  const o = old as Record<string, string[] | null> | undefined;
  const n = next as Record<string, string[] | null> | undefined;
  let moved = 0;
  for (const basis of ["lift", "base"] as const) {
    const was = o?.[basis];
    const now = n?.[basis];
    if (was == null || now == null) {
      if (was !== now) return null;
      continue;
    }
    if (was.length !== now.length) return null;
    const bands = facingBands(tree, leafId, drag, basis);
    for (let i = 0; i < now.length; i++) {
      if (was[i] === now[i]) continue;
      const split = fixture === "drag-home" ? null : /^(\w+): (.*)$/.exec(now[i]!);
      const wasRead = fixture === "drag-home" ? was[i]! : (/^\w+: (.*)$/.exec(was[i]!)?.[1] ?? "");
      const nowRead = split == null ? now[i]! : split[2]!;
      const p = points[split == null ? String(i) : split[1]!];
      if (p == null || !nowRead.startsWith("home /") || wasRead.startsWith("home /")) return null;
      if (!bands.some((b) => near(b, p))) return null;
      moved++;
    }
  }
  return moved > 0 ? `${moved} step${moved === 1 ? "" : "s"} now home, each in a run neighbor's facing band (or within the 6 px edge measure of it)` : null;
}

/**
 * A `drag-home` case of a tab torn out of its stack whose every change is a pointer on the exact bottom-right corner of
 * the stack's slot that now reads the `right` of the stack that stays where it read its `bottom`, and the hold that
 * follows 1 px past the right edge (it read nothing there). Both answers are worked out from the drag: what each side
 * of that stack commits, and the drag's base where nothing is held. Null when the stack does not stand in the lifted
 * tab's slot, or any field is something else.
 */
function cornerTie(fixture: string, key: string, old: Json, next: Json): string | null {
  if (fixture !== "drag-home") return null;
  const [name, leafId] = key.split("/");
  const tree = goldenTree(name ?? "");
  if (tree == null || leafId == null) return null;
  const area = AREAS[0]!;
  const r = resolveLayoutGeometry(tree, area, CONFIGS.default!).leaves.get(leafId);
  const drag = layoutDrag(tree, leafId, area, CONFIGS.default!);
  if (r == null || drag == null) return null;
  const o = old as Record<string, string[] | null>;
  const n = next as Record<string, string[] | null>;
  const panes = new Set<string>();
  for (const basis of ["lift", "base"] as const) {
    const [was, now] = [o[basis], n[basis]];
    const at = /^bottom of (\S+) \/ /.exec(was?.[0] ?? "")?.[1];
    // The lift draws the lifted tab in the slot; the base draws the tab that takes its place there.
    const rect = at == null ? undefined : drag.base.layout.get(at);
    if (was == null || now == null || at == null || rect == null) return null;
    if (Math.abs(rect.x + rect.width - (r.x + r.width)) > EPS || Math.abs(rect.y + rect.height - (r.y + r.height)) > EPS) return null;
    // Indicator's basis draws the lift whatever is held; Snap's draws the held place's own layout.
    const drawn = (held: { readonly tree: { readonly layout: TilingLayoutNode | null } }): string => (basis === "lift" ? "lift" : shape(held.tree.layout));
    const bottom = `bottom of ${at} / ${drawn(drag.after({ kind: "beside", at, side: "bottom" }))}`;
    const right = `right of ${at} / ${drawn(drag.after({ kind: "beside", at, side: "right" }))}`;
    const rest = was.slice(2);
    if (differs(was, [bottom, `- / ${drawn(drag.base)}`, ...rest]) || differs(now, [right, right, ...rest])) return null;
    panes.add(at);
  }
  return `the bottom-right corner of ${[...panes].join(" and ")}: a tie between its bottom and its right, which right now takes and holds 1 px past the edge`;
}

function classifyDragHome(key: string): Verdict | null {
  const [name, leafId] = key.split("/");
  const tree = goldenTree(name ?? "");
  if (tree == null || leafId == null) return null;
  const findings = weakFindings(tree, leafId, CONFIGS.default!, AREAS[0]!);
  return { tags: [...tagsOf(findings)], basis: "facts only", facts: factsOf(findings) };
}

/** Whether a leaf carries a field the layout reads: a pin, a floor or a resize floor. */
const sizes = (leaf: { sizing?: unknown; minBBoxPx?: unknown; resizeFloor?: unknown } | null | undefined): boolean =>
  leaf != null && (leaf.sizing != null || leaf.minBBoxPx != null || leaf.resizeFloor != null);

/**
 * A swap's verdict that flipped because a pane now takes its own pin or floor to the place it swaps into, which the
 * fit rule's laid-out change reads: a `drops` centre place (a swap), or a `drag-home` / `drag-home-return` step that
 * swaps (`swap X` or `refused swap X <code>` on both sides, the same partner), where the dragged pane or its partner
 * carries a pin, a floor or a resize floor in the case's tree. Facts only: the old half (the pin left behind) is not
 * recomputed. Null when the case is not such a swap.
 */
function sizedSwapFlip(fixture: string, key: string, old: Json, next: Json): string | null {
  if (fixture === "drops") {
    const [name, pair, zone] = key.split("/");
    const [s, t] = (pair ?? "").split(">");
    const tree = dropTrees().find((x) => x.name === name)?.tree;
    if (zone !== "center" || tree == null || s == null || t == null) return null;
    const moved = [findLeafById(tree, s), findLeafById(tree, t)].filter(sizes).map((leaf) => leaf!.id);
    return moved.length > 0 ? `a swap whose pane ${moved.join(" and ")} takes its own pin or floor along; the fit rule judges it there` : null;
  }
  if (fixture !== "drag-home" && fixture !== "drag-home-return") return null;
  const [name, leafId] = key.split("/");
  const tree = goldenTree(name ?? "");
  if (tree == null || leafId == null) return null;
  const partners = new Set<string>();
  let swapDiffers = false;
  const walk = (a: Json, b: Json): boolean => {
    if (!differs(a, b)) return true;
    if (typeof a === "string" && typeof b === "string") {
      const step = /^(\w+): (?:refused )?swap (\S+)/;
      const ma = step.exec(a);
      const mb = step.exec(b);
      if (ma == null || mb == null || ma[1] !== mb[1] || ma[2] !== mb[2]) return false;
      partners.add(ma[2]!);
      swapDiffers = true;
      return true;
    }
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => walk(x, b[i]));
    if (a != null && b != null && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
      return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => walk((a as Record<string, Json>)[k], (b as Record<string, Json>)[k]));
    }
    return false;
  };
  if (!walk(old, next) || !swapDiffers || partners.size !== 1) return null;
  const partner = findLeafByTileId(tree, [...partners][0]!);
  const moved = [findLeafById(tree, leafId), partner].filter(sizes).map((leaf) => leaf!.id);
  return moved.length > 0 ? `a swap whose pane ${moved.join(" and ")} takes its own pin or floor along; the fit rule judges it there` : null;
}

// ---------------------------------------------------------------- ratio kept (decision-equivalent stored ratios)

const RATIO_KEPT_FIXTURES: ReadonlySet<string> = new Set(["drops", "edits", "drag-home", "drag-home-return"]);

/** Split a `shape()` header's `|`-delimited fields without splitting inside JSON strings/objects/arrays. */
function splitHeaderFields(header: string): string[] {
  const fields: string[] = [];
  let start = 0;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < header.length; i++) {
    const ch = header[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") depth--;
    else if (ch === "|" && depth === 0) {
      fields.push(header.slice(start, i));
      start = i + 1;
    }
  }
  fields.push(header.slice(start));
  return fields;
}

/**
 * Losslessly parse a `shape()` string (`cases.ts`) back into a `TilingLayoutNode`, verifying exact round-trip
 * `shape(parsed) === text`. Returns `null` on `"∅"` or any malformed input.
 */
export function parseShape(text: string): TilingLayoutNode | null {
  if (text === "∅" || text.length === 0) return null;
  let pos = 0;
  const readBracket = (): string | null => {
    if (text[pos] !== "[") return null;
    pos++;
    const start = pos;
    let depth = 0;
    let inString = false;
    let escaped = false;
    while (pos < text.length) {
      const ch = text[pos]!;
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
        pos++;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === "{" || ch === "[") depth++;
      else if (ch === "}") depth--;
      else if (ch === "]") {
        if (depth === 0) {
          const inner = text.slice(start, pos);
          pos++;
          return inner;
        }
        depth--;
      }
      pos++;
    }
    return null;
  };
  const applyExtras = (target: Record<string, unknown>, extras: readonly string[]): boolean => {
    for (const pair of extras) {
      const eq = pair.indexOf("=");
      if (eq <= 0) return false;
      const key = pair.slice(0, eq);
      try {
        target[key] = JSON.parse(pair.slice(eq + 1));
      } catch {
        return false;
      }
    }
    return true;
  };
  const readNode = (): TilingLayoutNode | null => {
    const tag = text[pos++];
    if (tag === "L") {
      const inner = readBracket();
      if (inner == null) return null;
      const fields = splitHeaderFields(inner);
      const colon = fields[0]!.indexOf(":");
      if (colon <= 0) return null;
      const leaf: Record<string, unknown> = {
        kind: "leaf",
        id: fields[0]!.slice(0, colon),
        tileId: fields[0]!.slice(colon + 1),
      };
      if (!applyExtras(leaf, fields.slice(1))) return null;
      return leaf as unknown as TilingLeafNode;
    }
    if (tag === "G") {
      const inner = readBracket();
      if (inner == null || text[pos] !== "(") return null;
      pos++;
      const fields = splitHeaderFields(inner);
      if (fields.length !== 3) return null;
      const members: TilingLeafNode[] = [];
      while (pos < text.length && text[pos] !== ")") {
        const member = readNode();
        if (member == null || member.kind !== "leaf") return null;
        members.push(member);
        if (text[pos] === ",") pos++;
        else if (text[pos] !== ")") return null;
      }
      if (text[pos] !== ")") return null;
      pos++;
      const group: Record<string, unknown> = { kind: "group", id: fields[0]!, activeMemberId: fields[1]!, members };
      if (fields[2] !== "") {
        try {
          group.sizing = JSON.parse(fields[2]!);
        } catch {
          return null;
        }
      }
      return group as unknown as TilingGroupNode;
    }
    if (tag === "S") {
      const inner = readBracket();
      if (inner == null || text[pos] !== "(") return null;
      pos++;
      const fields = splitHeaderFields(inner);
      if (fields.length < 3) return null;
      const axis = fields[1] === "h" ? "horizontal" : fields[1] === "v" ? "vertical" : null;
      const ratio = Number(fields[2]);
      if (axis == null || !Number.isFinite(ratio)) return null;
      const first = readNode();
      if (first == null || text[pos] !== ",") return null;
      pos++;
      const second = readNode();
      if (second == null || text[pos] !== ")") return null;
      pos++;
      const split: Record<string, unknown> = { kind: "split", id: fields[0]!, axis, ratio, first, second };
      if (!applyExtras(split, fields.slice(3))) return null;
      return split as unknown as TilingSplitNode;
    }
    return null;
  };
  const parsed = readNode();
  if (parsed == null || pos !== text.length) return null;
  return shape(parsed) === text ? parsed : null;
}

/** Whether two laid-out leaf maps have the exact same leaf ids and rects within `EPS` (1e-6 px). */
function sameDrawnRects(a: ReadonlyMap<string, TilingRect>, b: ReadonlyMap<string, TilingRect>): boolean {
  if (a.size !== b.size) return false;
  for (const [id, ra] of a) {
    const rb = b.get(id);
    if (rb == null) return false;
    if (
      Math.abs(ra.x - rb.x) > EPS ||
      Math.abs(ra.y - rb.y) > EPS ||
      Math.abs(ra.width - rb.width) > EPS ||
      Math.abs(ra.height - rb.height) > EPS
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Check that two `shape()` strings differ ONLY in split ratios (byte-identical once split ratio numbers are stripped,
 * with >= 1 ratio differing) AND that re-laying out both parsed trees on `(area, config)` produces identical drawn
 * pane rects (`<= 1e-6` px). Returns the changed split ids, or `null` if any condition fails.
 */
function ratioKeptShapePair(oldShape: string, newShape: string, area: TilingRect, config: TilingLayoutConfig): string[] | null {
  if (oldShape === newShape || oldShape === "∅" || newShape === "∅") return null;
  const { ids, sameApartFromRatios } = ratioChanges(oldShape, newShape);
  if (!sameApartFromRatios || ids.length === 0) return null;
  const oldTree = parseShape(oldShape);
  const newTree = parseShape(newShape);
  if (oldTree == null || newTree == null) return null;
  const oldLeaves = resolveLayoutGeometry(oldTree, area, config).leaves;
  const newLeaves = resolveLayoutGeometry(newTree, area, config).leaves;
  if (!sameDrawnRects(oldLeaves, newLeaves)) return null;
  return ids;
}

/**
 * Strict `"ratio kept"` classifier for `drops`, `edits`, `drag-home`, and `drag-home-return`:
 * matches ONLY IF:
 * 1. every non-shape field (`valid`, `landing` to `1e-9`, step labels, hit/release prefixes) is identical;
 * 2. every differing tree shape is byte-identical once split ratios are stripped, with >= 1 split ratio changed; AND
 * 3. re-laying out `before` vs `after` on `(area, config)` produces identical drawn pane rects (`<= 1e-6` px).
 */
export function tagRatioKept(
  fixture: string,
  old: Json,
  next: Json,
  area: TilingRect = AREAS[0]!,
  config: TilingLayoutConfig = CONFIGS.default!,
): string | null {
  if (!RATIO_KEPT_FIXTURES.has(fixture)) return null;
  const changedSplits = new Set<string>();
  let pairs = 0;

  if (fixture === "drops") {
    if (old == null || next == null || typeof old !== "object" || typeof next !== "object" || Array.isArray(old) || Array.isArray(next)) return null;
    const oe = old as Record<string, Json>;
    const ne = next as Record<string, Json>;
    const keys = new Set([...Object.keys(oe), ...Object.keys(ne)]);
    for (const k of keys) {
      if (k === "tree") continue;
      if (!(k in oe) || !(k in ne) || differs(oe[k], ne[k])) return null;
    }
    if (typeof oe.tree !== "string" || typeof ne.tree !== "string") return null;
    const ids = ratioKeptShapePair(oe.tree, ne.tree, area, config);
    if (ids == null) return null;
    ids.forEach((id) => changedSplits.add(id));
    pairs = 1;
  } else if (fixture === "edits") {
    if (typeof old !== "string" || typeof next !== "string") return null;
    const ids = ratioKeptShapePair(old, next, area, config);
    if (ids == null) return null;
    ids.forEach((id) => changedSplits.add(id));
    pairs = 1;
  } else {
    // drag-home / drag-home-return: `{ lift: string[] | null, base: string[] | null }`
    if (old == null || next == null || typeof old !== "object" || typeof next !== "object" || Array.isArray(old) || Array.isArray(next)) return null;
    const o = old as Record<string, Json>;
    const n = next as Record<string, Json>;
    const keys = new Set([...Object.keys(o), ...Object.keys(n)]);
    for (const basis of keys) {
      if (!(basis in o) || !(basis in n)) return null;
      const was = o[basis];
      const now = n[basis];
      if (was === now) continue;
      if (!Array.isArray(was) || !Array.isArray(now) || was.length !== now.length) return null;
      const wasArr = was as readonly Json[];
      const nowArr = now as readonly Json[];
      for (let i = 0; i < nowArr.length; i++) {
        const a: Json = wasArr[i];
        const b: Json = nowArr[i];
        if (a === b) continue;
        if (typeof a !== "string" || typeof b !== "string") return null;
        let shapeA: string;
        let shapeB: string;
        if (a.startsWith("release: commit ") && b.startsWith("release: commit ")) {
          shapeA = a.slice("release: commit ".length);
          shapeB = b.slice("release: commit ".length);
        } else {
          const at = a.indexOf(" / ");
          const bt = b.indexOf(" / ");
          if (at < 0 || bt < 0 || a.slice(0, at) !== b.slice(0, bt)) return null;
          shapeA = a.slice(at + 3);
          shapeB = b.slice(bt + 3);
        }
        const ids = ratioKeptShapePair(shapeA, shapeB, area, config);
        if (ids == null) return null;
        ids.forEach((id) => changedSplits.add(id));
        pairs++;
      }
    }
  }

  if (pairs === 0 || changedSplits.size === 0) return null;
  return `${pairs} decision-equivalent shape${pairs === 1 ? "" : "s"} (${[...changedSplits].sort().join(", ")} kept stored ratio; identical drawn rects <= 1e-6 px)`;
}

// ---------------------------------------------------------------- a drop breaks no pane

/** The fixtures that record a move's verdicts and commits. */
const MOVE_FIXTURES: ReadonlySet<string> = new Set(["drops", "edits", "drop-boundary", "drag-home", "drag-home-return", "drag-home-column", "drag-forward-column"]);
/** The refusals the fit rule replaced or keeps. */
const FIT_CODE = /^(room-along|room-across|fit)$/;
/** A tree print, or the empty tree. */
const TREE_PRINT = /^(?:[SLG]\[|∅$)/;
/** A tree print with each split's ratio left out. */
const ratioFree = (print: string): string => print.replace(/S\[([^|\]]+)\|([hv])\|[^\]]*\]/g, "S[$1|$2]");
/** A step's head with its verdict left out: "over-b: refused swap b fit" → "over-b: swap b". */
const placeOfStep = (head: string): string => head.replace(/(^|: )refused (.+) (room-along|room-across|fit)$/, "$1$2");

interface MoveCounts {
  /** Verdicts that flipped at the same place, by what they were. */
  room: number;
  fit: number;
  refused: number;
  /** Committed trees equal to the old ones apart from the ratios their panes gave way to. */
  ratios: number;
  /** Holds that follow a flip: the hit now holds a place where the old rule held nothing or a refused place. */
  held: number;
  /** Rects and other numbers that moved with them. */
  numbers: number;
}

/** Whether `a` → `b`, two strings of a move fixture, is a verdict flip at the same place or a change of ratios only. */
function moveString(a: string, b: string, c: MoveCounts): boolean {
  if (TREE_PRINT.test(a) && TREE_PRINT.test(b)) {
    if (a !== "∅" && b !== "∅") {
      if (ratioFree(a) !== ratioFree(b)) return false;
      c.ratios++;
      return true;
    }
    if (a === "∅") c.fit++;
    else c.refused++;
    return true;
  }
  const refusedA = /^refused (\S+)$/.exec(a);
  const refusedB = /^refused (\S+)$/.exec(b);
  if (refusedA != null && FIT_CODE.test(refusedA[1]!) && (TREE_PRINT.test(b) || b === "refused fit")) {
    if (refusedA[1]!.startsWith("room")) c.room++;
    else c.fit++;
    return true;
  }
  if (refusedB != null && refusedB[1] === "fit" && TREE_PRINT.test(a)) {
    c.refused++;
    return true;
  }
  if ((a === "valid" || FIT_CODE.test(a)) && (b === "valid" || b === "fit")) {
    if (a.startsWith("room")) c.room++;
    else if (a === "fit") c.fit++;
    else c.refused++;
    return true;
  }
  // A release on a place the old rule refused now commits, or the other way.
  if ((a === "release: cancel" && b.startsWith("release: commit ")) || (a.startsWith("release: commit ") && b === "release: cancel")) {
    if (a === "release: cancel") c.fit++;
    else c.refused++;
    return true;
  }
  const at = a.indexOf(" / ");
  const bt = b.indexOf(" / ");
  if (at < 0 || bt < 0) return false;
  const [headA, frameA, headB, frameB] = [a.slice(0, at), a.slice(at + 3), b.slice(0, bt), b.slice(bt + 3)];
  if (placeOfStep(headA) !== placeOfStep(headB)) {
    // The hold that follows a flip: where the old rule held nothing ("-") or a refused place, the hit now holds one.
    const was = headA.replace(/^[^:]*: /, "");
    if (was === "-" || / (room-along|room-across|fit)$/.test(was)) {
      c.held++;
      return true;
    }
    return false;
  }
  if (headA === headB) {
    if (ratioFree(frameA) !== ratioFree(frameB)) return false;
    c.ratios++;
    return true;
  }
  if (/ room-(along|across)$/.test(headA)) c.room++;
  else if (headA.startsWith("refused ") || headA.includes(": refused ")) c.fit++;
  else c.refused++;
  return true;
}

/** Whether `a` → `b` changes only verdicts at the same places, the ratios a commit writes, and the numbers that follow. */
function moveOnly(a: Json, b: Json, c: MoveCounts): boolean {
  if (!differs(a, b)) return true;
  if (typeof a === "string" && typeof b === "string") return moveString(a, b, c);
  if (typeof a === "number" && typeof b === "number") {
    // A `drops` verdict (`valid`: 1 taken, 0 refused) flips; any other number is a rect that moved with one.
    if (a === 0 && b === 1) c.fit++;
    else if (a === 1 && b === 0) c.refused++;
    else c.numbers++;
    return true;
  }
  // A drop-boundary verdict: a refusal code where a taken place records 1, or the other way.
  if ((typeof a === "string" && FIT_CODE.test(a) && typeof b === "number") || (typeof a === "number" && b === "fit")) {
    if (typeof a === "string" && a.startsWith("room")) c.room++;
    else if (typeof a === "string") c.fit++;
    else c.refused++;
    return true;
  }
  // A landing that appears or goes with its verdict.
  if ((a === null && Array.isArray(b)) || (Array.isArray(a) && b === null)) {
    c.numbers++;
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => moveOnly(x, b[i]!, c));
  if (a != null && b != null && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const ra = a as Record<string, Json>;
    const rb = b as Record<string, Json>;
    const keys = new Set([...Object.keys(ra), ...Object.keys(rb)]);
    return [...keys].every((k) => k in ra && k in rb && moveOnly(ra[k]!, rb[k]!, c));
  }
  return false;
}

/**
 * A move case that changed only because a drop now breaks no pane (placement's fit rule and give-way): every
 * difference is a verdict that flipped at the same place (a room refusal withdrawn, a fit refusal now taken because
 * the pane is owed only its size now and the panes give way, or a place now refused for a pane it would make smaller
 * than it is now and under its least size), a committed tree equal to the old one apart from the ratios its panes
 * gave way to, or a rect that moved with them. Facts only: the verdicts themselves are checked by the property "a
 * drop breaks no pane" over the golden trees (`least-size.test.ts`), not here. Null when the case changed anything
 * else.
 */
function breaksNoPane(fixture: string, old: Json, next: Json): string | null {
  if (!MOVE_FIXTURES.has(fixture)) return null;
  const c: MoveCounts = { room: 0, fit: 0, refused: 0, ratios: 0, held: 0, numbers: 0 };
  if (!moveOnly(old, next, c) || c.room + c.fit + c.refused + c.ratios + c.held === 0) return null;
  const parts: string[] = [];
  if (c.room > 0) parts.push(`${c.room} room refusal${c.room === 1 ? "" : "s"} withdrawn`);
  if (c.fit > 0) parts.push(`${c.fit} fit refusal${c.fit === 1 ? "" : "s"} now taken`);
  if (c.refused > 0) parts.push(`${c.refused} now refused for a pane made smaller than it is now`);
  if (c.ratios > 0) parts.push(`${c.ratios} commit${c.ratios === 1 ? "" : "s"} with ratios given way`);
  if (c.held > 0) parts.push(`${c.held} hold${c.held === 1 ? "" : "s"} that follow a flip`);
  return `at the same places: ${parts.join(", ")}`;
}

// ---------------------------------------------------------------- the whole answer

/** Classifies every changed case of every section in `next` against `old`. */
export function classifyGolden(old: Sections, next: Sections): GoldenClassification {
  const cases: ClassifiedCase[] = [];
  for (const fixture of Object.keys(next)) {
    const o = (old[fixture] ?? {}) as Record<string, Json>;
    const n = next[fixture] as Record<string, Json>;
    for (const key of new Set([...Object.keys(o), ...Object.keys(n)])) {
      if (!differs(o[key], n[key])) continue;
      let verdict: Verdict | null = null;
      if (swapCarries(o[key], n[key])) {
        cases.push({ fixture, key, tags: ["swap carries"], basis: "relabel", facts: "each tile keeps its own leaf; places, splits and verdicts unchanged" });
        continue;
      }
      const band = o[key] !== undefined && n[key] !== undefined ? facingBandHome(fixture, key, o[key], n[key]) : null;
      if (band != null) {
        cases.push({ fixture, key, tags: ["facing band"], basis: "facts only", facts: band });
        continue;
      }
      const tie = o[key] !== undefined && n[key] !== undefined ? cornerTie(fixture, key, o[key], n[key]) : null;
      if (tie != null) {
        cases.push({ fixture, key, tags: ["corner tie"], basis: "facts only", facts: tie });
        continue;
      }
      const keptRatio = o[key] !== undefined && n[key] !== undefined ? tagRatioKept(fixture, o[key], n[key]) : null;
      if (keptRatio != null) {
        cases.push({ fixture, key, tags: ["ratio kept"], basis: "rects", facts: keptRatio });
        continue;
      }
      const move = o[key] !== undefined && n[key] !== undefined ? breaksNoPane(fixture, o[key], n[key]) : null;
      if (move != null) {
        cases.push({ fixture, key, tags: ["breaks no pane"], basis: "facts only", facts: move });
        continue;
      }
      const flip = sizedSwapFlip(fixture, key, o[key], n[key]);
      if (flip != null) {
        cases.push({ fixture, key, tags: ["swap carries"], basis: "facts only", facts: flip });
        continue;
      }
      if (fixture === "drops") {
        // The tree relabels, the verdicts hold, and the dropped pane's landing moved because a pane that changed place
        // took its own pin or floor with it.
        const oe = o[key] as { landing: number[] | null; valid: number[]; tree: string } | undefined;
        const ne = n[key] as { landing: number[] | null; valid: number[]; tree: string } | undefined;
        if (oe != null && ne != null && !differs(oe.valid, ne.valid) && relabelsTo(oe.tree, ne.tree) === true && movedPaneSizes(oe.tree, ne.tree)) {
          cases.push({ fixture, key, tags: ["swap carries"], basis: "facts only", facts: "each tile keeps its own leaf; the landing moved with a pane's own pin or floor" });
          continue;
        }
      }
      switch (fixture) {
        case "layouts":
          verdict = classifyLayouts(key, o[key]);
          break;
        case "drag-stage":
          verdict = classifyDragStage(key, old);
          break;
        case "drops": {
          const oe = o[key] as { landing: number[] | null; valid: number[]; tree: string };
          const ne = n[key] as { landing: number[] | null; valid: number[]; tree: string };
          const landing = differs(oe.landing, ne.landing) ? classifyDropLanding(key, oe, ne) : null;
          const verdicts = differs(oe.valid, ne.valid) || oe.tree !== ne.tree ? classifyDropVerdicts(key, oe, ne) : null;
          const tags = [...new Set([...(landing?.tags ?? []), ...(verdicts?.tags ?? [])])];
          // A case that moved a rect and a verdict is as strong as its weakest half.
          verdict = {
            tags,
            basis: verdicts != null ? "facts only" : "landing",
            facts: [landing?.facts, verdicts?.facts].filter((f) => f != null && f !== "").join(" | "),
          };
          // A half that matched nothing leaves the case unmatched: both halves must tag.
          if ((landing != null && landing.tags.length === 0) || (verdicts != null && verdicts.tags.length === 0)) verdict = { ...verdict, tags: [] };
          break;
        }
        case "edits":
          verdict = key.startsWith("grow/") ? classifyGrow(key, o[key] as string, n[key] as string) : null;
          break;
        case "normalize":
          verdict = classifyNormalize(key, o[key] as string, n[key] as string);
          break;
        case "focus": {
          // Explained only where a sized reason the old unit square read reaches a pane the move involves.
          const [name, from] = key.split("/");
          const tree = goldenTree(name ?? "");
          const focus = tree != null && from != null && typeof o[key] === "string" && typeof n[key] === "string" ? tagFocusCase(tree, from, o[key], n[key]) : null;
          verdict = focus != null ? { ...focus, basis: "facts only" } : null;
          break;
        }
        case "drop-boundary":
          verdict = key.startsWith("drop/") ? classifyDropBoundary(key, o[key] as Json[], n[key] as Json[]) : classifyOddRatio(key, o[key]);
          break;
        case "drag-home":
        case "drag-home-return":
          verdict = classifyDragHome(key);
          break;
        default:
          verdict = null;
      }
      cases.push({ fixture, key, tags: verdict?.tags ?? [], basis: verdict?.basis ?? "facts only", facts: verdict?.facts ?? "no classifier for this fixture or key" });
    }
  }
  const unmatched = cases.filter((c) => c.tags.length === 0);
  const byTag: Record<string, number> = {};
  const byFixture: Record<string, { changed: number; tags: Record<string, number>; basis: Record<string, number> }> = {};
  for (const c of cases) {
    const f = (byFixture[c.fixture] ??= { changed: 0, tags: {}, basis: {} });
    f.changed++;
    f.basis[c.basis] = (f.basis[c.basis] ?? 0) + 1;
    for (const t of c.tags) {
      byTag[t] = (byTag[t] ?? 0) + 1;
      f.tags[t] = (f.tags[t] ?? 0) + 1;
    }
  }
  return { cases, unmatched, byTag, byFixture };
}

/** The counts as text: per tag, per fixture (with how each fixture's cases were matched), and the unmatched cases with their facts. */
export function formatClassification(c: GoldenClassification): string {
  const lines: string[] = [`changed cases: ${c.cases.length}, unmatched: ${c.unmatched.length}`, "", "per tag (a case counts under every tag it has):"];
  for (const t of GOLDEN_TAGS) lines.push(`  ${t.padEnd(12)} ${c.byTag[t] ?? 0}`);
  lines.push("", "per fixture (changed; tags; matched by):");
  for (const [fixture, f] of Object.entries(c.byFixture)) {
    const tags = Object.entries(f.tags).map(([t, k]) => `${t} ${k}`).join(", ");
    const basis = Object.entries(f.basis).map(([b, k]) => `${b} ${k}`).join(", ");
    lines.push(`  ${fixture.padEnd(18)} ${String(f.changed).padStart(4)}  [${tags}]  by ${basis}`);
  }
  if (c.unmatched.length > 0) {
    lines.push("", "unmatched:");
    for (const u of c.unmatched.slice(0, 60)) lines.push(`  ${u.fixture} ${u.key}: ${u.facts}`);
    if (c.unmatched.length > 60) lines.push(`  ... ${c.unmatched.length - 60} more`);
  }
  return lines.join("\n");
}
