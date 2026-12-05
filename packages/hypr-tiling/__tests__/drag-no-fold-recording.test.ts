/**
 * The drag without `config.fold`, against a recording made before folds reached the drag: for each golden tree, the
 * lift, the base, the place at every point of a grid and every place's `after` (refusal, rects and tree), as one
 * string, hashed. A fold order passed with no fold changes nothing.
 *
 * Re-record (only to accept a change on purpose): `RECORD_DRAG_NO_FOLD=1 npx jest __tests__/drag-no-fold-recording`.
 * This file reads only what the drag offered before folds (`createLayoutTilingDrag` with a layout, a container, a
 * config and `min`), so the recording can be made on that code.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@jest/globals";
import { readLeafNodeIds } from "../engine/state";
import { createLayoutTilingDrag } from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode } from "../engine/types";
import { goldenTrees } from "./golden/cases";

const FIXTURE: string = join(__dirname, "golden", "fixtures", "drag-no-fold.json");
const AREA = { width: 1280, height: 800 };
const CONFIG: TilingLayoutConfig = { gapPx: 6, minPaneSizePx: 96, handleSizePx: 4 };
const SIDES = ["left", "right", "top", "bottom"] as const;

const grid: Array<{ x: number; y: number }> = [];
for (let x = 5; x < AREA.width; x += 50) for (let y = 5; y < AREA.height; y += 50) grid.push({ x, y });

type Drag = NonNullable<ReturnType<typeof createLayoutTilingDrag>>;
type Held = Parameters<Drag["after"]>[0];

/** Every place and its after, as one string. */
function print(drag: Drag): string {
  const hit = drag.hit("base");
  const places: Held[] = [{ kind: "home" }];
  for (const at of drag.base.layout.keys()) {
    places.push({ kind: "swap", at }, ...SIDES.map((side): Held => ({ kind: "beside", at, side })), { kind: "join", at });
  }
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

/** Each golden tree's print, hashed, dragging each of its first two panes; `withOrder` passes a fold order too. */
function record(withOrder: boolean): Record<string, string> {
  const out: Record<string, string> = {};
  for (const { name, tree } of goldenTrees()) {
    for (const leafId of readLeafNodeIds(tree).slice(0, 2)) {
      const params: Parameters<typeof createLayoutTilingDrag>[0] = { layout: tree, sourceLeafId: leafId, container: AREA, config: CONFIG, min: CONFIG.minPaneSizePx };
      const order: { foldOrder: string[] } = { foldOrder: ["x", ...tilesOf(tree)] };
      const drag = createLayoutTilingDrag(withOrder ? Object.assign({}, params, order) : params);
      if (drag == null) continue;
      out[`${name}/${leafId}`] = createHash("sha256").update(print(drag)).digest("hex");
    }
  }
  return out;
}

function tilesOf(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.tileId];
  if (node.kind === "group") return node.members.map((member) => member.tileId);
  return [...tilesOf(node.first), ...tilesOf(node.second)];
}

describe("the drag without a fold is the drag before folds reached it", () => {
  it("every place over a grid and every after, byte for byte the recording, with or without a fold order", () => {
    if (process.env.RECORD_DRAG_NO_FOLD === "1") {
      writeFileSync(FIXTURE, `${JSON.stringify(record(false), null, 2)}\n`);
    }
    const recorded = JSON.parse(readFileSync(FIXTURE, "utf8")) as Record<string, string>;
    expect(Object.keys(recorded).length).toBeGreaterThan(100);
    expect(record(false)).toEqual(recorded);
    expect(record(true)).toEqual(recorded);
  });
});
