import type { TilingRect } from "../../engine/leaf-geometry";
import { EMPTY_FOCUS_HISTORY, pushFocusHistory, type FocusHistory } from "../../engine/focus-history";
import type { TilingLayoutConfig, TilingLayoutNode } from "../../engine/types";
import { randomTree, seeded, tilesOf } from "../golden/cases";

// The fold suite's population: seeded trees and the fired families, each at its configs and sizes, with a focus
// history per case. The folded layout's recorded plans (fold-layout.test.ts) and placement's golden corpus of folded
// layouts are made from it, case by case.

/** Every leaf of a tree, group members included, in reading order. */
export function leafIdsOf(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.id];
  if (node.kind === "group") return node.members.map((member) => member.id);
  return [...leafIdsOf(node.first), ...leafIdsOf(node.second)];
}

export const SITE: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: 180, spineSizePx: 20 } };
export const SITE_PHONE: TilingLayoutConfig = { gapPx: 2, minPaneSizePx: 180, handleSizePx: 2, fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 } };
export const TESTS: TilingLayoutConfig = { gapPx: 8, handleSizePx: 6, minPaneSizePx: 96, fold: { minPanePx: { width: 220, height: 200 } } };
export const CONFIGS: ReadonlyArray<TilingLayoutConfig> = [SITE, SITE_PHONE, TESTS];
export const box = (width: number, height: number): TilingRect => ({ x: 0, y: 0, width, height });
export const SIZES: ReadonlyArray<TilingRect> = [box(390, 844), box(360, 740), box(844, 390), box(740, 360), box(768, 1024), box(1440, 900)];
/** The phone sizes among {@link SIZES}. */
export const PHONE_SIZES: ReadonlyArray<TilingRect> = SIZES.slice(0, 4);

export const L = (id: string, extra: object = {}): TilingLayoutNode => ({ kind: "leaf", id, tileId: id, ...extra }) as TilingLayoutNode;
export const S = (id: string, axis: "horizontal" | "vertical", ratio: number, first: TilingLayoutNode, second: TilingLayoutNode, extra: object = {}): TilingLayoutNode =>
  ({ kind: "split", id, axis, ratio, first, second, ...extra }) as TilingLayoutNode;

/** Shapes the generator never makes: a pinned split, a group with no active member, a split floor of 0. */
export function enrich(r: () => number, node: TilingLayoutNode): TilingLayoutNode {
  if (node.kind === "group") return r() < 0.3 ? { ...node, activeMemberId: "none" } : node;
  if (node.kind !== "split") return node;
  let out: TilingLayoutNode = { ...node, first: enrich(r, node.first), second: enrich(r, node.second) };
  const roll = r();
  if (roll < 0.08) out = { ...out, sizing: node.axis === "horizontal" ? { height: "static", heightPx: Math.round(120 + r() * 300) } : { width: "static", widthPx: Math.round(150 + r() * 400) } } as TilingLayoutNode;
  else if (roll < 0.16) out = { ...out, sizing: node.axis === "horizontal" ? { width: "static", widthPx: Math.round(200 + r() * 400) } : { height: "static", heightPx: Math.round(200 + r() * 300) } } as TilingLayoutNode;
  else if (roll < 0.22) out = { ...out, minPaneSizePx: 0 } as TilingLayoutNode;
  return out;
}

/** The seeded trees (2 to 7 panes; every third with pins, body floors, master splits; half of those enriched). */
export function seededTrees(count: number): Array<{ tree: TilingLayoutNode; plain: boolean }> {
  const out: Array<{ tree: TilingLayoutNode; plain: boolean }> = [];
  for (let seed = 0; seed < count; seed += 1) {
    const r = seeded(92_000 + seed);
    const rich = seed % 3 === 0;
    const tree = randomTree(r, tilesOf(2 + Math.floor(r() * 6)), rich);
    out.push({ tree: rich && seed % 2 === 0 ? enrich(r, tree) : tree, plain: !rich });
  }
  return out;
}

export const TWO_ROWS_CONFIG: TilingLayoutConfig = { gapPx: 10, handleSizePx: 0, minPaneSizePx: 10, fold: { minPanePx: 10, spineSizePx: 20 } };
const twoRowsSide = (a: string, b: string, c: string, id: string): TilingLayoutNode =>
  S(`${id}0`, "horizontal", 0.5, L(a, { minBBoxPx: { widthPx: 100 } }), S(`${id}1`, "horizontal", 0.5, L(b, { minBBoxPx: { widthPx: 100 } }), L(c, { minBBoxPx: { widthPx: 50 } })));
/** Two rows of three: at 350 px folding the root shows three panes where keeping it shows two. */
export const TWO_ROWS: TilingLayoutNode = S("root", "horizontal", 0.5, twoRowsSide("a", "b", "c", "x"), twoRowsSide("d", "e", "f", "y"));

export interface Case {
  /** The case's place in the population: its focus history and its recorded plans are keyed by it. */
  readonly index: number;
  readonly tree: TilingLayoutNode;
  readonly plain: boolean;
  readonly configs: ReadonlyArray<TilingLayoutConfig>;
  readonly sizes: ReadonlyArray<TilingRect>;
  readonly family: string;
}

/** 180 seeded trees and the fired families. */
export function population(): Case[] {
  const out: Array<Omit<Case, "index">> = seededTrees(180).map(({ tree, plain }) => ({ tree, plain, configs: CONFIGS, sizes: SIZES, family: "seeded" }));
  const row3 = (ratio: number): TilingLayoutNode => S("r", "horizontal", ratio, L("A"), S("s", "horizontal", 0.5, L("B"), L("C")));
  // A row of three at three floors and two gutters, ratio 0.5: every pane fits once the boundary moves (all fits).
  out.push({ tree: row3(0.5), plain: true, configs: [SITE], sizes: [box(3 * 180 + 2 * 22, 800)], family: "all-fit" });
  // The outer split that moves its boundary for one floor and, under an earlier rule, squeezes the folded inner
  // split (squeeze).
  out.push({ tree: row3(0.2), plain: true, configs: [SITE], sizes: [box(2 * 180 + 22 + 60, 800), box(500, 800)], family: "outer-squeeze" });
  // A row of three at the two-pane width, both orientations: the inner split folds, the outer stays (fold gain).
  out.push({ tree: row3(0.5), plain: true, configs: [SITE], sizes: [box(2 * 180 + 22 + 50, 800)], family: "row-of-three" });
  out.push({ tree: S("r", "horizontal", 0.5, S("s", "horizontal", 0.5, L("A"), L("B")), L("C")), plain: true, configs: [SITE], sizes: [box(2 * 180 + 22 + 50, 800)], family: "row-of-three" });
  // Nested folds on one edge: rails joined (flip, rails).
  out.push({ tree: S("r", "horizontal", 0.5, L("A"), S("s", "horizontal", 0.5, L("B"), S("t", "horizontal", 0.5, L("C"), L("D")))), plain: true, configs: [SITE, SITE_PHONE], sizes: [box(390, 844), box(844, 390)], family: "one-rail" });
  // Two rows of three: this rule folds the root and shows three panes; a rule that stays open whenever it fits shows two.
  out.push({ tree: TWO_ROWS, plain: false, configs: [TWO_ROWS_CONFIG], sizes: [box(330, 400), box(350, 400), box(400, 400), box(410, 400)], family: "two-rows" });
  return out.map((each, index) => ({ ...each, index }));
}

/** Case `index`'s focus history: four seeded focuses. */
export function historyOf(tree: TilingLayoutNode, index: number): FocusHistory {
  const r = seeded(7_000 + index);
  const ids = leafIdsOf(tree);
  let history: FocusHistory = EMPTY_FOCUS_HISTORY;
  for (let i = 0; i < 4; i += 1) history = pushFocusHistory(history, ids[Math.floor(r() * ids.length)]!);
  return history;
}

/** One measured plan's place in the population: the case, its config and its size, by index. */
export const caseKey = (index: number, configIndex: number, sizeIndex: number): string => `${index}/${configIndex}/${sizeIndex}`;
