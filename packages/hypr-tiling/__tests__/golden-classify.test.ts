/**
 * The golden classifier (`golden/classify.ts`) on layouts of its own making: each tag matches a change it names and
 * leaves a change that nothing explains untagged, so an empty `unmatched` list at a recording means something.
 */
import { describe, expect, it } from "@jest/globals";
import { classifyGolden, tagLayoutEntry } from "./golden/classify";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode } from "../engine/types";

const leaf = (id: string, extra: Partial<TilingLeafNode> = {}): TilingLeafNode => ({ kind: "leaf", id, tileId: id, ...extra });
const pair = (a: TilingLayoutNode, b: TilingLayoutNode, ratio: number, axis: "horizontal" | "vertical" = "horizontal"): TilingLayoutNode => ({
  kind: "split",
  id: "s",
  axis,
  ratio,
  first: a,
  second: b,
});
const config = (extra: Partial<TilingLayoutConfig> = {}): TilingLayoutConfig => ({ gapPx: 0, handleSizePx: 0, minPaneSizePx: 100, resizeFloor: "body", ...extra });
const area = (width: number, height: number) => ({ x: 0, y: 0, width, height });
/** An old `layouts` entry: leaves `[id, x, y, w, h]` and the split `[id, x, y, w, h, ratio]`. */
const entry = (leaves: ReadonlyArray<readonly [string, number, number, number, number]>, split: readonly [number, number, number, number, number]) => ({
  leaves: leaves.map((l) => [...l]),
  splits: [["s", ...split]],
});

describe("golden classifier", () => {
  it("squeezed: a split that does not fit, which the old rects halved", () => {
    const tree = pair(leaf("A", { minBBoxPx: { widthPx: 150, heightPx: 0 } }), leaf("B"), 0.3);
    const halved = entry([["A", 0, 0, 100, 100], ["B", 100, 0, 100, 100]], [0, 0, 200, 100, 0.5]);
    expect(tagLayoutEntry(tree, area(200, 100), config(), halved)).toContain("squeezed");
    const kept = entry([["A", 0, 0, 60, 100], ["B", 60, 0, 140, 100]], [0, 0, 200, 100, 0.3]);
    expect(tagLayoutEntry(tree, area(200, 100), config(), kept)).not.toContain("squeezed");
  });

  it("floor lands: a pane the old rects left under its floor by what the old landing could miss", () => {
    const tree = pair(leaf("A"), leaf("B"), 0.95);
    const under = entry([["A", 0, 0, 895, 100], ["B", 905, 0, 95, 100]], [0, 0, 1000, 100, 0.95]);
    expect(tagLayoutEntry(tree, area(1000, 100), config({ gapPx: 10 }), under)).toContain("floor lands");
    const far = entry([["A", 0, 0, 950, 100], ["B", 960, 0, 40, 100]], [0, 0, 1000, 100, 0.95]);
    expect(tagLayoutEntry(tree, area(1000, 100), config({ gapPx: 10 }), far)).not.toContain("floor lands");
  });

  it("pin yields: a pin that now gives way to its neighbour, which the old rects drew at the pin", () => {
    const tree = pair(leaf("A"), leaf("B", { sizing: { width: "static", widthPx: 300 } }), 0.5);
    const atPin = entry([["A", 0, 0, 50, 100], ["B", 50, 0, 300, 100]], [0, 0, 350, 100, 1 / 7]);
    expect(tagLayoutEntry(tree, area(350, 100), config(), atPin)).toContain("pin yields");
    const elsewhere = entry([["A", 0, 0, 200, 100], ["B", 200, 0, 150, 100]], [0, 0, 350, 100, 0.5]);
    expect(tagLayoutEntry(tree, area(350, 100), config(), elsewhere)).not.toContain("pin yields");
  });

  it("cross cut: a pin across larger than its box, which the old rects let overflow it", () => {
    const tree = pair(leaf("A", { sizing: { width: "static", widthPx: 500 } }), leaf("B"), 0.5, "vertical");
    const overflow = entry([["A", 0, 0, 500, 200], ["B", 0, 200, 300, 200]], [0, 0, 300, 400, 0.5]);
    expect(tagLayoutEntry(tree, area(300, 400), config(), overflow)).toContain("cross cut");
    const cut = entry([["A", 0, 0, 300, 190], ["B", 0, 200, 300, 200]], [0, 0, 300, 400, 0.5]);
    expect(tagLayoutEntry(tree, area(300, 400), config(), cut)).not.toContain("cross cut");
  });

  it("kept exact: a kept pair whose old rects ran past its box", () => {
    const collapsed = (id: string): TilingLeafNode =>
      leaf(id, { collapsed: true, collapsedDimension: "width", sizing: { width: "static", widthPx: 40 } });
    const tree = pair(collapsed("A"), collapsed("B"), 0.5);
    const past = entry([["A", 0, 0, 40, 100], ["B", 40, 0, 40, 100]], [0, 0, 50, 100, 0.5]);
    expect(tagLayoutEntry(tree, area(50, 100), config(), past)).toContain("kept exact");
    const inside = entry([["A", 0, 0, 40, 100], ["B", 40, 0, 10, 100]], [0, 0, 50, 100, 0.5]);
    expect(tagLayoutEntry(tree, area(50, 100), config(), inside)).not.toContain("kept exact");
  });

  it("1 px guard: a pane with a floor of 0 lands at 1 px, where the old rects had it at 0", () => {
    const tree = pair(leaf("A"), leaf("B", { sizing: { width: "static", widthPx: 138 } }), 0.5);
    const zero = entry([["A", 0, 0, 0, 100], ["B", 0, 0, 100, 100]], [0, 0, 100, 100, 0]);
    expect(tagLayoutEntry(tree, area(100, 100), config({ minPaneSizePx: 0 }), zero)).toContain("1 px guard");
  });

  it("a change nothing explains gets no tag", () => {
    const tree = pair(leaf("A"), leaf("B"), 0.5);
    const odd = entry([["A", 0, 0, 490, 100], ["B", 490, 0, 510, 100]], [0, 0, 1000, 100, 0.49]);
    expect(tagLayoutEntry(tree, area(1000, 100), config(), odd)).toEqual([]);
  });

  it("unit square: a focus change is explained only in a tree the old unit square read a size in", () => {
    const moved = (key: string) => classifyGolden({ focus: { [key]: "L-A" } }, { focus: { [key]: "L-B" } });
    // A plain tree has nothing sized: its unit square was halves before too.
    const plain = moved("plain-1/L-C");
    expect(plain.unmatched.map((c) => c.key)).toEqual(["plain-1/L-C"]);
    // A rich tree has gaps, pins or collapsed panes.
    const rich = moved("rich-104/L-A");
    expect(rich.unmatched).toEqual([]);
    expect(rich.byTag["unit square"]).toBe(1);
  });
});
