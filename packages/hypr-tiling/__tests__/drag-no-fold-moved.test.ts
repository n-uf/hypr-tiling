/**
 * Why 16 of the drag-no-fold recordings moved when `min` became per tree (a pane is owed its least size in the place it
 * lands, `treeLeastSize`), case by case. The fixture `golden/fixtures/drag-no-fold-moved.json` holds, for each case that
 * moved: the hash the recording had before (the lift tree's least size for every place), and every place whose verdict or
 * landing tree changed, with the verdict before and now and the panes whose least size differs between the tree the
 * drag starts from and the tree the place makes (the reason: a pane that gives way, or does not, because it owes more or
 * less where it lands).
 *
 * The test replays the drag with the lift tree's least size as `min` (the rule before) and asserts, for every golden
 * case: the print hashes to what was recorded before, byte for byte, so that rule is the only difference; the 16 are
 * exactly the cases whose hash differs; each differing place has a reason; and every place taken by the new rule leaves
 * every pane what it is owed in the place it lands (the property "a drop breaks no pane", `least-size.test.ts`, judged
 * here on these cases' places).
 *
 * Re-record (only to accept a change on purpose): `RECORD_DRAG_NO_FOLD_MOVED=1 npx jest __tests__/drag-no-fold-moved`.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@jest/globals";
import { paneLeastSize } from "../engine/least-size";
import { resolveLeafRects, type TilingRect } from "../engine/leaf-geometry";
import { findLeafById, readLeafNodeIds } from "../engine/state";
import { createLayoutTilingDrag } from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode } from "../engine/types";
import { goldenTrees } from "./golden/cases";

const MOVED: string = join(__dirname, "golden", "fixtures", "drag-no-fold-moved.json");
const CURRENT: string = join(__dirname, "golden", "fixtures", "drag-no-fold.json");
const AREA = { width: 1280, height: 800 };
const CONFIG: TilingLayoutConfig = { gapPx: 6, minPaneSizePx: 96, handleSizePx: 4 };
const SIDES = ["left", "right", "top", "bottom"] as const;
const EPS = 1e-6;

const grid: Array<{ x: number; y: number }> = [];
for (let x = 5; x < AREA.width; x += 50) for (let y = 5; y < AREA.height; y += 50) grid.push({ x, y });

type Drag = NonNullable<ReturnType<typeof createLayoutTilingDrag>>;
type Held = Parameters<Drag["after"]>[0];

/** Every place and its after, as `drag-no-fold-recording.test.ts` prints it. */
function print(drag: Drag, places: Held[]): string {
  const hit = drag.hit("base");
  return JSON.stringify({
    lift: [...drag.lift.layout],
    base: [...drag.base.layout],
    places: grid.map((p) => hit.placeAt(p)),
    afters: places.map((held) => {
      const after = drag.after(held);
      return [after.refusal?.code ?? null, [...after.layout], JSON.stringify(after.tree.layout)];
    }),
  });
}

const hash = (text: string): string => createHash("sha256").update(text).digest("hex");

function placesOf(drag: Drag): Held[] {
  const places: Held[] = [{ kind: "home" }];
  for (const at of drag.base.layout.keys()) places.push({ kind: "swap", at }, ...SIDES.map((side): Held => ({ kind: "beside", at, side })), { kind: "join", at });
  return places;
}

function tilesOf(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.tileId];
  if (node.kind === "group") return node.members.map((member) => member.tileId);
  return [...tilesOf(node.first), ...tilesOf(node.second)];
}

const verdict = (after: ReturnType<Drag["after"]>): string => {
  const r = after.refusal as ({ code: string; pane?: string; dimension?: string; needs?: number; gets?: number } | null);
  if (r == null) return "taken";
  return r.code === "fit" ? `fit: ${r.pane} ${r.dimension} needs ${r.needs} gets ${Math.round((r.gets ?? 0) * 100) / 100}` : r.code;
};

/** Each drawn pane's rect by tile, as hypr-tiling lays `tree` out. */
function rectsByTile(tree: TilingLayoutNode, area: TilingRect): Map<string, TilingRect> {
  const out = new Map<string, TilingRect>();
  for (const [id, r] of resolveLeafRects(tree, area, CONFIG)) {
    const tile = findLeafById(tree, id)?.tileId;
    if (tile != null) out.set(tile, r);
  }
  return out;
}

interface MovedPlace {
  readonly place: string;
  readonly before: string;
  readonly now: string;
  /** The panes whose least size differs between the lift tree and the tree the place makes, by tile: `before -> after`. */
  readonly because: string[];
}
interface MovedCase {
  /** The recording's hash before the least size was asked per tree. */
  readonly recordedBefore: string;
  readonly places: MovedPlace[];
}

describe("the drag-no-fold recordings that moved when min became per tree", () => {
  it("the lift tree's least size reproduces every recording; the moved cases are exactly those the new rule changes, each place with a reason, none breaking a pane", () => {
    const current = JSON.parse(readFileSync(CURRENT, "utf8")) as Record<string, string>;
    const computed: Record<string, MovedCase> = {};
    let compared = 0;
    for (const { name, tree } of goldenTrees()) {
      for (const leafId of readLeafNodeIds(tree).slice(0, 2)) {
        const key = `${name}/${leafId}`;
        const base = { layout: tree, sourceLeafId: leafId, container: AREA, config: CONFIG };
        const drag = createLayoutTilingDrag(base);
        if (drag == null) continue;
        const least = paneLeastSize(tree, CONFIG);
        // The rule before: every pane's least size is the tree the drag started from's.
        const lift = createLayoutTilingDrag({ ...base, min: (pane: string) => least(pane) })!;
        const none = createLayoutTilingDrag({ ...base, min: () => ({ width: 0, height: 0 }) })!;
        const places: Held[] = placesOf(drag);
        const nowHash = hash(print(drag, places));
        expect(nowHash).toBe(current[key]);
        const liftHash = hash(print(lift, places));
        compared++;
        if (liftHash === nowHash) continue;
        const moved: MovedPlace[] = [];
        for (const held of places) {
          const was = lift.after(held);
          const now = drag.after(held);
          if (verdict(was) === verdict(now) && JSON.stringify(was.tree.layout) === JSON.stringify(now.tree.layout) && JSON.stringify([...was.layout]) === JSON.stringify([...now.layout])) continue;
          // The tree the place makes (laid out with no least size asked: the change's own structure).
          const landing: TilingLayoutNode = none.after(held).tree.layout ?? tree;
          const landed = paneLeastSize(landing, CONFIG);
          const because: string[] = tilesOf(tree)
            .filter((tile) => {
              const a = least(tile);
              const b = landed(tile);
              return a.width !== b.width || a.height !== b.height;
            })
            .map((tile) => `${tile}: ${least(tile).width}x${least(tile).height} -> ${landed(tile).width}x${landed(tile).height}`);
          moved.push({ place: JSON.stringify(held), before: verdict(was), now: verdict(now), because });
          // A drop breaks no pane: a place taken leaves every pane what it is owed where it lands, or its size now where that is smaller.
          if (now.refusal == null && now.tree.layout != null) {
            const here = rectsByTile(tree, { x: 0, y: 0, ...AREA });
            const owed = paneLeastSize(now.tree.layout, CONFIG);
            for (const [tile, r] of rectsByTile(now.tree.layout, { x: 0, y: 0, ...AREA })) {
              const o = owed(tile);
              const h = here.get(tile);
              expect(r.width).toBeGreaterThanOrEqual(Math.min(o.width, h?.width ?? o.width) - EPS);
              expect(r.height).toBeGreaterThanOrEqual(Math.min(o.height, h?.height ?? o.height) - EPS);
            }
          }
        }
        computed[key] = { recordedBefore: liftHash, places: moved };
      }
    }
    expect(compared).toBeGreaterThan(100);
    if (process.env.RECORD_DRAG_NO_FOLD_MOVED === "1") writeFileSync(MOVED, `${JSON.stringify(computed, null, 2)}\n`);
    const recorded = JSON.parse(readFileSync(MOVED, "utf8")) as Record<string, MovedCase>;
    expect(computed).toEqual(recorded);
    expect(Object.keys(recorded)).toHaveLength(16);
    for (const [key, entry] of Object.entries(recorded)) {
      expect({ key, differing: entry.places.length }).not.toEqual({ key, differing: 0 });
      // Each differing place has a reason: some pane owes a different least size where it lands than in the tree it left.
      for (const place of entry.places) expect({ key, place: place.place, reason: place.because.length > 0 }).toEqual({ key, place: place.place, reason: true });
    }
  });
});
