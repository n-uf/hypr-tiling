/**
 * The first hold after an open, over the golden trees (a recording, no guard). For each drag (both phone configs, five
 * stages, the first three panes picked up) and each pane drawn on a strip at the lift: the pointer parks at the strip's
 * centre from home, the drag is laid out again with that pane first (the open), and the new hit reads the pointer there
 * from nothing held, as the renderer reads it in the commit that paints the open. Recorded: the place held (beside the
 * opened pane on the strip's side, another place of it, a place of another pane, home, nothing) and whether the frame
 * drawn for it shows the opened pane under the pointer. It runs only with `RECORD=1` (about 30 s), and prints the tally.
 */
import { describe, expect, it } from "@jest/globals";
import { paintedSpines, type Rect, type TilingHeld, type TilingHit, type TilingLaidOut } from "@n-uf/placement/tiling";
import { foldOrderToFront } from "../engine/fold-order";
import { readLeafNodeIds } from "../engine/state";
import { createLayoutTilingDrag, type TilingDragTree } from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig } from "../engine/types";
import { goldenTrees } from "./golden/cases";

const PHONE: TilingLayoutConfig = { gapPx: 2, minPaneSizePx: 180, handleSizePx: 2, fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 } };
const DESKTOP: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: 180, spineSizePx: 20 } };
const SIZES = [
  { width: 390, height: 844 },
  { width: 360, height: 740 },
  { width: 844, height: 390 },
  { width: 740, height: 360 },
  { width: 820, height: 274 },
];

const mid = (r: Rect): { x: number; y: number } => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const inRect = (r: Rect | undefined, p: { x: number; y: number }): boolean => r != null && p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

/** The side of `pane` its strip lay on: the strip's centre against the pane's rect once open. */
function stripSide(open: Rect, strip: Rect): "left" | "right" | "top" | "bottom" {
  const s = mid(strip);
  const o = mid(open);
  const dx = (s.x - o.x) / Math.max(1, open.width);
  const dy = (s.y - o.y) / Math.max(1, open.height);
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "left" : "right") : dy < 0 ? "top" : "bottom";
}

/** The hit's read at `p` from nothing held, with the target under `p` shown. */
function readFresh(hit: TilingHit<TilingDragTree, string>, p: { x: number; y: number }) {
  hit.read({ shown: null }, { x: -1e5, y: -1e5 });
  return hit.read({ shown: hit.targets.find((t) => hit.placeOf(t, p) !== null) ?? null }, p);
}

const recording = process.env.RECORD === "1" ? it : it.skip;

describe("the first hold after an open (recorded, no guard)", () => {
  recording("over the golden trees: the place held at the open and whether its frame leaves the opened pane under the pointer", () => {
    const tally = new Map<string, number>();
    const examples = new Map<string, string>();
    let opens = 0;
    for (const config of [PHONE, DESKTOP]) {
      for (const { name, tree } of goldenTrees()) {
        for (const container of SIZES) {
          for (const leafId of readLeafNodeIds(tree).slice(0, 3)) {
            const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: leafId, container, config, min: 180 });
            if (drag == null) continue;
            const subjectPanes = new Set(drag.subject.kind === "pane" ? [drag.subject.pane] : drag.subject.stack.members);
            for (const [pane, strip] of paintedSpines(drag.lift)) {
              if (subjectPanes.has(pane)) continue;
              const p = mid(strip);
              // Parked from home: the read there names the strip.
              const before = drag.hit("base");
              before.read({ shown: null }, { x: -1e5, y: -1e5 });
              const home = before.read({ shown: null }, mid(drag.lift.layout.get([...subjectPanes][0]!) ?? strip));
              if (home.held?.kind !== "home") continue;
              const there = before.read({ shown: before.targets.find((t) => before.placeOf(t, p) !== null) ?? null }, p);
              if (there.folded?.pane !== pane) continue;
              const opened = createLayoutTilingDrag({ layout: tree, sourceLeafId: leafId, container, config, min: 180, foldOrder: foldOrderToFront(drag.lift.order, pane) })!;
              const read = readFresh(opened.hit("base"), p);
              const held: TilingHeld<string> | null = read.held;
              const frame: TilingLaidOut<TilingDragTree, string> = held == null ? opened.base : held.kind === "home" ? opened.lift : opened.after(held);
              const openRect = opened.lift.layout.get(pane);
              const side = openRect == null ? null : stripSide(openRect, strip);
              const kind =
                held == null
                  ? "nothing"
                  : held.kind === "home"
                    ? "home"
                    : held.at !== pane
                      ? "a place of another pane"
                      : held.kind === "beside" && held.side === side
                        ? "beside it, on the strip's side"
                        : `${held.kind} it${held.kind === "beside" ? " (another side)" : ""}`;
              const key = `${kind} | ${inRect(frame.layout.get(pane), p) ? "under the pointer" : frame.layout.has(pane) ? "open, not under the pointer" : "folded again"}`;
              tally.set(key, (tally.get(key) ?? 0) + 1);
              if (!examples.has(key)) examples.set(key, `${name} ${container.width}x${container.height} ${config === PHONE ? "phone" : "wide"}, ${leafId} held, opens ${pane}`);
              opens++;
            }
          }
        }
      }
    }
    const rows = [...tally].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${String(n).padStart(6)}  ${k}  (e.g. ${examples.get(k)})`);
    process.stdout.write(`opens: ${opens}\n${rows.join("\n")}\n`);
    expect(opens).toBeGreaterThan(500);
    expect([...tally.values()].reduce((a, b) => a + b, 0)).toBe(opens);
  });

  recording("over the golden trees, with the settle: the frame drawn while the pointer stays on the segment", () => {
    // The renderer settles after an open: while the pointer stays in the segment's box nothing is held and the frame
    // is the rebuilt base. Recorded: whether that frame draws the opened pane open, and under the pointer.
    const tally = new Map<string, number>();
    let opens = 0;
    for (const config of [PHONE, DESKTOP]) {
      for (const { tree } of goldenTrees()) {
        for (const container of SIZES) {
          for (const leafId of readLeafNodeIds(tree).slice(0, 3)) {
            const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: leafId, container, config, min: 180 });
            if (drag == null) continue;
            const subjectPanes = new Set(drag.subject.kind === "pane" ? [drag.subject.pane] : drag.subject.stack.members);
            for (const [pane, strip] of paintedSpines(drag.lift)) {
              if (subjectPanes.has(pane)) continue;
              const p = mid(strip);
              const before = drag.hit("base");
              before.read({ shown: null }, { x: -1e5, y: -1e5 });
              const home = before.read({ shown: null }, mid(drag.lift.layout.get([...subjectPanes][0]!) ?? strip));
              if (home.held?.kind !== "home") continue;
              const there = before.read({ shown: before.targets.find((t) => before.placeOf(t, p) !== null) ?? null }, p);
              if (there.folded?.pane !== pane) continue;
              const opened = createLayoutTilingDrag({ layout: tree, sourceLeafId: leafId, container, config, min: 180, foldOrder: foldOrderToFront(drag.lift.order, pane) })!;
              const frame: TilingLaidOut<TilingDragTree, string> = opened.base;
              const key = `nothing | ${inRect(frame.layout.get(pane), p) ? "under the pointer" : frame.layout.has(pane) ? "open, not under the pointer" : "folded again"}`;
              tally.set(key, (tally.get(key) ?? 0) + 1);
              opens++;
            }
          }
        }
      }
    }
    const rows = [...tally].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${String(n).padStart(6)}  ${k}`);
    process.stdout.write(`opens (settle): ${opens}\n${rows.join("\n")}\n`);
    expect(opens).toBeGreaterThan(500);
  });

  recording("over the golden trees: a pointer held still for 2 s after an open, the opens that follow", () => {
    // A still pointer sends no samples: after each open the renderer reads once at the pointer (the rebuilt hit, from
    // nothing held), and a strip named there (not the held pane's) fires 500 ms later, and so on.
    const perPark = new Map<number, number>();
    const examples = new Map<number, string>();
    let parks = 0;
    let backToP = 0;
    for (const config of [PHONE, DESKTOP]) {
      for (const { name, tree } of goldenTrees()) {
        for (const container of SIZES) {
          for (const leafId of readLeafNodeIds(tree).slice(0, 3)) {
            const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: leafId, container, config, min: 180 });
            if (drag == null) continue;
            const subjectPanes = new Set(drag.subject.kind === "pane" ? [drag.subject.pane] : drag.subject.stack.members);
            for (const [pane, strip] of paintedSpines(drag.lift)) {
              if (subjectPanes.has(pane)) continue;
              const p = mid(strip);
              const before = drag.hit("base");
              before.read({ shown: null }, { x: -1e5, y: -1e5 });
              const home = before.read({ shown: null }, mid(drag.lift.layout.get([...subjectPanes][0]!) ?? strip));
              if (home.held?.kind !== "home") continue;
              const there = before.read({ shown: before.targets.find((t) => before.placeOf(t, p) !== null) ?? null }, p);
              if (there.folded?.pane !== pane) continue;
              parks++;
              let order = foldOrderToFront(drag.lift.order, pane);
              const opened: string[] = [pane];
              // Fires at 500, 1000, 1500 and 2000 ms after the first.
              for (let fire = 1; fire <= 4; fire++) {
                const now = createLayoutTilingDrag({ layout: tree, sourceLeafId: leafId, container, config, min: 180, foldOrder: order })!;
                const next = readFresh(now.hit("base"), p).folded?.pane ?? null;
                if (next == null || subjectPanes.has(next)) break;
                opened.push(next);
                order = foldOrderToFront(now.lift.order, next);
              }
              const extra = opened.length - 1;
              perPark.set(extra, (perPark.get(extra) ?? 0) + 1);
              if (opened.slice(1).includes(pane)) backToP++;
              if (!examples.has(extra)) examples.set(extra, `${name} ${container.width}x${container.height} ${config === PHONE ? "phone" : "wide"}, ${leafId} held: ${opened.join(" → ")}`);
            }
          }
        }
      }
    }
    const rows = [...perPark].sort((a, b) => a[0] - b[0]).map(([n, c]) => `${String(c).padStart(6)}  ${n} more open(s) in 2 s  (e.g. ${examples.get(n)})`);
    process.stdout.write(`parks: ${parks}, of which the opened pane opens again: ${backToP}\n${rows.join("\n")}\n`);
    expect(parks).toBeGreaterThan(500);
  });
});
