import { describe, expect, it } from "@jest/globals";
import {
  LAYOUT_FILL_SLACK_TOLERANCE_PX,
  assertLayoutIntegrity,
  assessLayoutTileIntegrity,
  expectedTileIdsFromHostTiles,
  layoutCoversExpectedTiles,
  measureLayoutFillSlackPx,
  normalizeLayout,
  repairLayout,
} from "../engine/layout-normalize";
import { isStaticAlongSplitAxis } from "../engine/pane-sizing";
import { removeLeafTile, tileOrderByLeafId } from "../engine/state";
import type {
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitNode,
  TilingTile,
} from "../engine/types";

const EXPECTED_ANNOTATE_TILES: ReadonlyArray<string> = [
  "cases",
  "document",
  "review",
];

// This file exercises the body-floor precedence chain (minBBoxPx →
// split.minPaneSizePx → config.minPaneSizePx); it predates and is unrelated
// to HT-RESIZE-FLOOR-DEFAULT, so it opts into "body" explicitly rather than
// picking up the library's chrome default.
const CONFIG: TilingLayoutConfig = {
  gapPx: 8,
  minPaneSizePx: 200,
  handleSizePx: 4,
  resizeFloor: "body",
};

function leaf(
  id: string,
  tileId: string,
  sizing?: TilingLeafNode["sizing"],
  minBBoxPx?: TilingLeafNode["minBBoxPx"],
): TilingLeafNode {
  const node: TilingLeafNode = { kind: "leaf", id, tileId };
  if (sizing != null) {
    node.sizing = sizing;
  }
  if (minBBoxPx != null) {
    node.minBBoxPx = minBBoxPx;
  }
  return node;
}

/**
 * Annotate-style tree: static cases | flexible document | static review.
 *
 *   root (horizontal)
 *   ├── cases (W• 256)
 *   └── main (horizontal)
 *       ├── document (flexible)
 *       └── review (W• 384)
 */
function annotateStyleLayout(
  casesPinPx: number = 256,
  reviewPinPx: number = 384,
  rootRatio: number = 0.18,
  mainRatio: number = 0.66,
): TilingSplitNode {
  return {
    kind: "split",
    id: "annotate-root",
    axis: "horizontal",
    ratio: rootRatio,
    first: leaf("leaf-cases", "cases", {
      width: "static",
      widthPx: casesPinPx,
    }),
    second: {
      kind: "split",
      id: "annotate-main",
      axis: "horizontal",
      ratio: mainRatio,
      first: leaf("leaf-document", "document"),
      second: leaf("leaf-review", "review", {
        width: "static",
        widthPx: reviewPinPx,
      }),
    },
  };
}

function findLeaf(node: TilingLayoutNode, leafId: string): TilingLeafNode | null {
  if (node.kind === "leaf") {
    return node.id === leafId ? node : null;
  }
  if (node.kind === "group") {
    return node.members.find((member) => member.id === leafId) ?? null;
  }
  return findLeaf(node.first, leafId) ?? findLeaf(node.second, leafId);
}

describe("normalizeLayout", (): void => {
  it("keeps an unfit outer pin: placement lays the split out by its ratio until the room comes back", (): void => {
    // pin 900 + gutter 12 cannot fit in a 500px viewport: placement doesn't honour it, so dropping it gains nothing.
    const input: TilingLayoutNode = annotateStyleLayout(900, 120, 0.9, 0.5);
    const normalized: TilingLayoutNode = normalizeLayout(input, {
      containerWidthPx: 500,
      containerHeightPx: 800,
      config: CONFIG,
    });
    const cases: TilingLeafNode | null = findLeaf(normalized, "leaf-cases");
    expect(cases).not.toBeNull();
    expect(isStaticAlongSplitAxis(cases!, "horizontal")).toBe(true);
    // At a size where it fits, the same pin decides the split again.
    const wide: TilingLayoutNode = normalizeLayout(normalized, { containerWidthPx: 1600, containerHeightPx: 800, config: CONFIG });
    expect(isStaticAlongSplitAxis(findLeaf(wide, "leaf-cases")!, "horizontal")).toBe(true);
  });

  it("keeps an unfit nested pin in the fill region (review in tight middle)", (): void => {
    // Outer cases pin fits (256 + 12 < 1000). Inner fill ≈ 1000 - 256 - 12 = 732.
    // Review pin 720 + 12 = 732 does not fit (placement needs pin + gutter < extent), so the inner split is laid out
    // by its ratio and the pin is kept for when the room comes back.
    const input: TilingLayoutNode = annotateStyleLayout(256, 720, 0.18, 0.9);
    const normalized: TilingLayoutNode = normalizeLayout(input, {
      containerWidthPx: 1000,
      containerHeightPx: 800,
      config: CONFIG,
    });
    const review: TilingLeafNode | null = findLeaf(normalized, "leaf-review");
    expect(review).not.toBeNull();
    expect(isStaticAlongSplitAxis(review!, "horizontal")).toBe(true);
    const cases: TilingLeafNode | null = findLeaf(normalized, "leaf-cases");
    expect(cases).not.toBeNull();
    expect(isStaticAlongSplitAxis(cases!, "horizontal")).toBe(true);
  });

  it("keeps fitting multi-static + flexible middle pins after normalize", (): void => {
    const input: TilingLayoutNode = annotateStyleLayout(256, 384, 0.18, 0.66);
    const normalized: TilingLayoutNode = normalizeLayout(input, {
      containerWidthPx: 1400,
      containerHeightPx: 900,
      config: CONFIG,
    });
    expect(isStaticAlongSplitAxis(findLeaf(normalized, "leaf-cases")!, "horizontal")).toBe(
      true,
    );
    expect(isStaticAlongSplitAxis(findLeaf(normalized, "leaf-review")!, "horizontal")).toBe(
      true,
    );
    expect(findLeaf(normalized, "leaf-document")?.sizing).toBeUndefined();
  });

  it("post-commit fill slack is below tolerance for annotate-style layout", (): void => {
    const input: TilingLayoutNode = annotateStyleLayout(256, 384, 0.05, 0.95);
    const normalized: TilingLayoutNode = normalizeLayout(input, {
      containerWidthPx: 1200,
      containerHeightPx: 800,
      config: CONFIG,
    });
    const slackPx: number = measureLayoutFillSlackPx(normalized, {
      containerWidthPx: 1200,
      containerHeightPx: 800,
      config: CONFIG,
    });
    expect(slackPx).toBeLessThan(LAYOUT_FILL_SLACK_TOLERANCE_PX);
  });

  it("is idempotent when the tree already fills the container", (): void => {
    const input: TilingLayoutNode = annotateStyleLayout();
    const once: TilingLayoutNode = normalizeLayout(input, {
      containerWidthPx: 1400,
      containerHeightPx: 900,
      config: CONFIG,
    });
    const twice: TilingLayoutNode = normalizeLayout(once, {
      containerWidthPx: 1400,
      containerHeightPx: 900,
      config: CONFIG,
    });
    expect(twice).toBe(once);
  });

  it("clamps extreme flexible ratios against min-pane + full gutter", (): void => {
    const input: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.99,
      first: leaf("A", "a"),
      second: leaf("B", "b"),
    };
    const normalized = normalizeLayout(input, {
      containerWidthPx: 1000,
      containerHeightPx: 600,
      config: CONFIG,
    }) as TilingSplitNode;
    expect(normalized.kind).toBe("split");
    // available = 1000 - 12 = 988; min ratio = 200/988 ≈ 0.202
    expect(normalized.ratio).toBeGreaterThanOrEqual(0.2);
    expect(normalized.ratio).toBeLessThan(0.99);
  });

  it("HT-MIN-BBOX-PX: reconciliation clamps against a leaf's own minBBoxPx floor, not just config.minPaneSizePx", (): void => {
    const input: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.99,
      first: leaf("A", "a"),
      second: leaf("B", "b", undefined, { widthPx: 400 }),
    };
    const normalized = normalizeLayout(input, {
      containerWidthPx: 1000,
      containerHeightPx: 600,
      config: CONFIG,
    }) as TilingSplitNode;
    // B's own 400px floor (stronger than CONFIG's 200) bounds the upper ratio:
    // available = 1000 - 12 = 988; boundedMax = 1 - 400/988 ≈ 0.595.
    expect(normalized.ratio).toBeLessThanOrEqual(0.596);
    expect(normalized.ratio).toBeGreaterThan(0.5);
  });

  it("HT-MIN-BBOX-PX: falls back to split.minPaneSizePx (over config) when no leaf floor is declared", (): void => {
    const input: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.99,
      minPaneSizePx: 350,
      first: leaf("A", "a"),
      second: leaf("B", "b"),
    };
    const normalized = normalizeLayout(input, {
      containerWidthPx: 1000,
      containerHeightPx: 600,
      config: CONFIG,
    }) as TilingSplitNode;
    // split override 350 (not config's 200): available 988, boundedMax = 1 - 350/988 ≈ 0.646.
    expect(normalized.ratio).toBeLessThanOrEqual(0.647);
  });

  it("measures an unfit declared pin as drawn: laid out by its ratio, so no slack", (): void => {
    // Placement doesn't honour a pin that doesn't fit with its gutter; it lays the split out by its ratio, which
    // fills the container. The slack walk judges the split as placement draws it.
    const input: TilingLayoutNode = annotateStyleLayout(990, 100, 0.9, 0.5);
    const slackPx: number = measureLayoutFillSlackPx(input, {
      containerWidthPx: 1000,
      containerHeightPx: 800,
      config: CONFIG,
    });
    expect(slackPx).toBeLessThan(LAYOUT_FILL_SLACK_TOLERANCE_PX);
  });

  it("rebuilds when a duplicate tileId leaves another expected tile unplaced", (): void => {
    const input: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: leaf("leaf-cases", "cases", { width: "static", widthPx: 256 }),
      second: {
        kind: "split",
        id: "main",
        axis: "horizontal",
        ratio: 0.5,
        // Duplicate "cases" — document missing → void slot class.
        first: leaf("leaf-dup", "cases"),
        second: leaf("leaf-review", "review", {
          width: "static",
          widthPx: 384,
        }),
      },
    };
    const integrity = assessLayoutTileIntegrity(input, {
      expectedTileIds: EXPECTED_ANNOTATE_TILES,
    });
    expect(integrity.requiresRebuild).toBe(true);
    expect(integrity.duplicateTileIds).toContain("cases");
    expect(integrity.missingTileIds).toContain("document");

    const normalized: TilingLayoutNode = normalizeLayout(input, {
      containerWidthPx: 1400,
      containerHeightPx: 900,
      config: CONFIG,
      expectedTileIds: EXPECTED_ANNOTATE_TILES,
    });
    const order: ReadonlyArray<string> = tileOrderByLeafId(normalized);
    expect(new Set(order)).toEqual(new Set(EXPECTED_ANNOTATE_TILES));
    expect(order).toHaveLength(EXPECTED_ANNOTATE_TILES.length);
    expect(
      assessLayoutTileIntegrity(normalized, {
        expectedTileIds: EXPECTED_ANNOTATE_TILES,
      }).requiresRebuild,
    ).toBe(false);
  });

  it("a rebuilt layout keeps every field the pane owns", (): void => {
    // Every field of a leaf, set: `Required` makes a new leaf field fail to compile here until it is listed.
    const owned: Required<TilingLeafNode> = {
      kind: "leaf",
      id: "leaf-review",
      tileId: "review",
      sizing: { height: "static", heightPx: 40 },
      minBBoxPx: { widthPx: 210, heightPx: 130 },
      resizeFloor: "body",
      collapsed: true,
      collapsedRestore: { width: "static", widthPx: 384 },
      collapsedDimension: "height",
    };
    const input: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "vertical",
      ratio: 0.5,
      first: leaf("leaf-cases", "cases"),
      // "document" is missing: the layout is rebuilt.
      second: owned,
    };
    expect(assessLayoutTileIntegrity(input, { expectedTileIds: EXPECTED_ANNOTATE_TILES }).requiresRebuild).toBe(true);
    const normalized: TilingLayoutNode = normalizeLayout(input, {
      containerWidthPx: 1400,
      containerHeightPx: 900,
      config: CONFIG,
      expectedTileIds: EXPECTED_ANNOTATE_TILES,
    });
    const find = (node: TilingLayoutNode): TilingLeafNode | null =>
      node.kind === "leaf" ? (node.tileId === "review" ? node : null) : node.kind === "group" ? (node.members.find((m) => m.tileId === "review") ?? null) : (find(node.first) ?? find(node.second));
    const out: TilingLeafNode = find(normalized)!;
    const fields = Object.keys(owned).filter((k) => k !== "kind" && k !== "id" && k !== "tileId") as (keyof TilingLeafNode)[];
    expect(fields.filter((k) => out[k] === undefined)).toEqual([]);
    // What normalize does not derive from the new place comes out as it went in.
    expect({ minBBoxPx: out.minBBoxPx, resizeFloor: out.resizeFloor, collapsed: out.collapsed, collapsedRestore: out.collapsedRestore }).toEqual({
      minBBoxPx: owned.minBBoxPx,
      resizeFloor: owned.resizeFloor,
      collapsed: owned.collapsed,
      collapsedRestore: owned.collapsedRestore,
    });
  });

  it("rebuilds via fallbackLayout when an expected tile is missing", (): void => {
    const input: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.4,
      first: leaf("leaf-cases", "cases"),
      second: leaf("leaf-review", "review"),
    };
    const fallback: TilingLayoutNode = annotateStyleLayout();
    const normalized: TilingLayoutNode = normalizeLayout(input, {
      containerWidthPx: 1400,
      containerHeightPx: 900,
      config: CONFIG,
      expectedTileIds: EXPECTED_ANNOTATE_TILES,
      fallbackLayout: fallback,
    });
    expect([...tileOrderByLeafId(normalized)].sort()).toEqual(
      [...EXPECTED_ANNOTATE_TILES].sort(),
    );
    expect(findLeaf(normalized, "leaf-document")).not.toBeNull();
    expect(
      isStaticAlongSplitAxis(findLeaf(normalized, "leaf-cases")!, "horizontal"),
    ).toBe(true);
  });

  it("heals a collapsed ratio empty branch without dropping tiles", (): void => {
    const input: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.001,
      first: leaf("A", "a"),
      second: {
        kind: "split",
        id: "main",
        axis: "horizontal",
        ratio: 0.999,
        first: leaf("B", "b"),
        second: leaf("C", "c"),
      },
    };
    const integrity = assessLayoutTileIntegrity(input, {
      expectedTileIds: ["a", "b", "c"],
    });
    expect(integrity.hasCollapsedRatio).toBe(true);
    expect(integrity.requiresRebuild).toBe(false);

    const normalized = normalizeLayout(input, {
      containerWidthPx: 1200,
      containerHeightPx: 800,
      config: CONFIG,
      expectedTileIds: ["a", "b", "c"],
    }) as TilingSplitNode;
    expect(normalized.kind).toBe("split");
    expect(normalized.ratio).toBeGreaterThanOrEqual(0.05);
    expect(normalized.ratio).toBeLessThanOrEqual(0.95);
    const main = normalized.second as TilingSplitNode;
    expect(main.kind).toBe("split");
    expect(main.ratio).toBeGreaterThanOrEqual(0.05);
    expect(main.ratio).toBeLessThanOrEqual(0.95);
    expect(tileOrderByLeafId(normalized)).toEqual(["a", "b", "c"]);
  });

  it("detects a gone tile (missing from tree while still expected by host)", (): void => {
    const gone: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: leaf("leaf-cases", "cases"),
      second: leaf("leaf-review", "review"),
    };
    const integrity = assertLayoutIntegrity(gone, {
      expectedTileIds: EXPECTED_ANNOTATE_TILES,
    });
    expect(integrity.missingTileIds).toContain("document");
    expect(integrity.requiresRebuild).toBe(true);
    expect(layoutCoversExpectedTiles(gone, EXPECTED_ANNOTATE_TILES)).toBe(false);

    const repaired: TilingLayoutNode = repairLayout(gone, {
      containerWidthPx: 1400,
      containerHeightPx: 900,
      config: CONFIG,
      expectedTileIds: EXPECTED_ANNOTATE_TILES,
      fallbackLayout: annotateStyleLayout(),
    });
    expect(layoutCoversExpectedTiles(repaired, EXPECTED_ANNOTATE_TILES)).toBe(
      true,
    );
    expect(
      assertLayoutIntegrity(repaired, {
        expectedTileIds: EXPECTED_ANNOTATE_TILES,
        containerWidthPx: 1400,
        containerHeightPx: 900,
        config: CONFIG,
      }).ok,
    ).toBe(true);
  });

  it("detects empty tileId slots and rebuilds to expected coverage", (): void => {
    const emptySlot: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: leaf("leaf-empty", ""),
      second: {
        kind: "split",
        id: "main",
        axis: "horizontal",
        ratio: 0.5,
        first: leaf("leaf-document", "document"),
        second: leaf("leaf-review", "review"),
      },
    };
    const integrity = assertLayoutIntegrity(emptySlot, {
      expectedTileIds: EXPECTED_ANNOTATE_TILES,
    });
    expect(integrity.hasEmptyTileId).toBe(true);
    expect(integrity.requiresRebuild).toBe(true);

    const repaired: TilingLayoutNode = repairLayout(emptySlot, {
      containerWidthPx: 1400,
      containerHeightPx: 900,
      config: CONFIG,
      expectedTileIds: EXPECTED_ANNOTATE_TILES,
    });
    expect([...tileOrderByLeafId(repaired)].sort()).toEqual(
      [...EXPECTED_ANNOTATE_TILES].sort(),
    );
  });

  it("flags zero-area leaf geometry as integrity failure and heals it", (): void => {
    // Extreme stored ratio → first leaf footprint collapses below 1px.
    const collapsed: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.00001,
      first: leaf("A", "a"),
      second: leaf("B", "b"),
    };
    const pre = assertLayoutIntegrity(collapsed, {
      expectedTileIds: ["a", "b"],
      containerWidthPx: 1000,
      containerHeightPx: 600,
      config: { gapPx: 0, minPaneSizePx: 0, handleSizePx: 0 },
    });
    expect(pre.hasZeroAreaLeaf || pre.hasCollapsedRatio).toBe(true);

    const repaired: TilingLayoutNode = repairLayout(collapsed, {
      containerWidthPx: 1000,
      containerHeightPx: 600,
      config: CONFIG,
      expectedTileIds: ["a", "b"],
    });
    const post = assertLayoutIntegrity(repaired, {
      expectedTileIds: ["a", "b"],
      containerWidthPx: 1000,
      containerHeightPx: 600,
      config: CONFIG,
    });
    expect(post.requiresRebuild).toBe(false);
    expect(post.hasZeroAreaLeaf).toBe(false);
    expect(post.hasOverlappingLeaves).toBe(false);
    expect(layoutCoversExpectedTiles(repaired, ["a", "b"])).toBe(true);
  });

  it("keeps a tree that doesn't fit the window, collapse axis included, and gives it back when the window grows", (): void => {
    // A stack laid out across the short side of a long, low window: its panes come out under 1 px while the default
    // row would fit. The repair keeps the stack; it used to swap in the row and collapse D sideways.
    const site: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8 };
    const collapsedD: TilingLeafNode = {
      ...leaf("D", "d", { height: "static", heightPx: 40 }),
      collapsed: true,
      collapsedDimension: "height",
      collapsedRestore: { height: "flexible" },
    };
    const stack: TilingSplitNode = {
      kind: "split",
      id: "s0",
      axis: "vertical",
      ratio: 0.7,
      first: {
        kind: "split",
        id: "s1",
        axis: "vertical",
        ratio: 0.5,
        first: leaf("A", "a"),
        second: { kind: "split", id: "s2", axis: "vertical", ratio: 0.5, first: leaf("B", "b"), second: leaf("C", "c") },
      },
      second: collapsedD,
    };
    const low = { containerWidthPx: 1440, containerHeightPx: 60, config: site };
    const report = assertLayoutIntegrity(stack, low);
    expect([report.hasZeroAreaLeaf, report.requiresRebuild, report.requiresRepair, report.ok]).toEqual([true, false, false, false]);
    const repaired: TilingLayoutNode = repairLayout(stack, low);
    expect(repaired).toBe(stack);
    expect(repairLayout(stack, { ...low, fallbackLayout: leaf("X", "x") })).toBe(stack);
    expect(repairLayout(repaired, { containerWidthPx: 1440, containerHeightPx: 900, config: site })).toBe(stack);
  });

  it("keeps a pinned split's ratio as the layout reads it, so the neighbour comes back where it was", (): void => {
    // Ratios as a loaded layout may carry them: the layout reads "0.3" as 0.3, Infinity as 1 and a missing ratio as
    // 0.5; the repair keeps that, not 0.5 for every ratio that is not a finite number.
    const cases: ReadonlyArray<[unknown, number]> = [["0.3", 0.3], [Infinity, 1], [-Infinity, 0], [2, 1], [undefined, 0.5]];
    for (const [stored, kept] of cases) {
      const pinned = {
        kind: "split",
        id: "root",
        axis: "horizontal",
        ratio: stored,
        first: leaf("A", "a", { width: "static", widthPx: 300 }),
        second: leaf("B", "b"),
      } as unknown as TilingSplitNode;
      const repaired = normalizeLayout(pinned, { containerWidthPx: 1000, containerHeightPx: 600, config: CONFIG }) as TilingSplitNode;
      expect([stored, repaired.ratio]).toEqual([stored, kept]);
    }
  });

  it("heals both-static pin clash without dropping tiles", (): void => {
    const bothStatic: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: leaf("A", "a", { width: "static", widthPx: 900 }),
      second: leaf("B", "b", { width: "static", widthPx: 900 }),
    };
    const repaired: TilingLayoutNode = repairLayout(bothStatic, {
      containerWidthPx: 1000,
      containerHeightPx: 600,
      config: CONFIG,
      expectedTileIds: ["a", "b"],
    });
    const post = assertLayoutIntegrity(repaired, {
      expectedTileIds: ["a", "b"],
      containerWidthPx: 1000,
      containerHeightPx: 600,
      config: CONFIG,
    });
    expect(post.requiresRebuild).toBe(false);
    expect(post.hasOverlappingLeaves).toBe(false);
    expect(layoutCoversExpectedTiles(repaired, ["a", "b"])).toBe(true);
  });

  it("both-collapsed siblings (HT-PANE-COLLAPSE-VOID): normalize preserves the pair, each own pin, no rebuild/void-heal", (): void => {
    const bothCollapsed: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: {
        kind: "leaf",
        id: "A",
        tileId: "a",
        collapsed: true,
        collapsedDimension: "width",
        sizing: { width: "static", widthPx: 40 },
      },
      second: {
        kind: "leaf",
        id: "B",
        tileId: "b",
        collapsed: true,
        collapsedDimension: "width",
        sizing: { width: "static", widthPx: 40 },
      },
    };
    const normalized: TilingLayoutNode = normalizeLayout(bothCollapsed, {
      containerWidthPx: 1000,
      containerHeightPx: 600,
      config: { gapPx: 0, minPaneSizePx: 0, handleSizePx: 0 },
      expectedTileIds: ["a", "b"],
    }) as TilingSplitNode;
    const a: TilingLeafNode | null = findLeaf(normalized, "A");
    const b: TilingLeafNode | null = findLeaf(normalized, "B");
    expect(a?.collapsed).toBe(true);
    expect(b?.collapsed).toBe(true);
    expect(a?.sizing?.widthPx).toBe(40);
    expect(b?.sizing?.widthPx).toBe(40);
  });

  it("both-collapsed siblings' leftover axis space is NOT counted as fill slack (it is an intentional void)", (): void => {
    const bothCollapsed: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: {
        kind: "leaf",
        id: "A",
        tileId: "a",
        collapsed: true,
        collapsedDimension: "width",
        sizing: { width: "static", widthPx: 40 },
      },
      second: {
        kind: "leaf",
        id: "B",
        tileId: "b",
        collapsed: true,
        collapsedDimension: "width",
        sizing: { width: "static", widthPx: 40 },
      },
    };
    // 1000 - 40 - 40 = 920px of leftover space would read as fill slack under
    // the general both-static rule; the both-collapsed exemption must report 0.
    const slackPx: number = measureLayoutFillSlackPx(bothCollapsed, {
      containerWidthPx: 1000,
      containerHeightPx: 600,
      config: { gapPx: 0, minPaneSizePx: 0, handleSizePx: 0 },
    });
    expect(slackPx).toBe(0);
  });

  it("derives expected tile ids from a host tile registry", (): void => {
    const tiles: ReadonlyArray<TilingTile> = [
      { id: "cases", title: "Cases" },
      { id: "document", title: "Document" },
      { id: "review", title: "Review" },
    ];
    expect(expectedTileIdsFromHostTiles(tiles)).toEqual([
      "cases",
      "document",
      "review",
    ]);
    const asMap = new Map(tiles.map((tile) => [tile.id, tile]));
    expect(expectedTileIdsFromHostTiles(asMap)).toEqual([
      "cases",
      "document",
      "review",
    ]);
  });

  it("refuses gap-closed rearrange candidates that drop a host tile", (): void => {
    const full: TilingLayoutNode = annotateStyleLayout();
    const gapClosed: TilingLayoutNode = removeLeafTile(full, "leaf-document");
    expect(layoutCoversExpectedTiles(full, EXPECTED_ANNOTATE_TILES)).toBe(true);
    expect(layoutCoversExpectedTiles(gapClosed, EXPECTED_ANNOTATE_TILES)).toBe(
      false,
    );
    // repair recovers coverage rather than persisting the void.
    const repaired: TilingLayoutNode = repairLayout(gapClosed, {
      containerWidthPx: 1400,
      containerHeightPx: 900,
      config: CONFIG,
      expectedTileIds: EXPECTED_ANNOTATE_TILES,
      fallbackLayout: ANNOTATE_DEFAULT_AS_FALLBACK(),
    });
    expect(layoutCoversExpectedTiles(repaired, EXPECTED_ANNOTATE_TILES)).toBe(
      true,
    );
  });
});

function ANNOTATE_DEFAULT_AS_FALLBACK(): TilingLayoutNode {
  return annotateStyleLayout();
}
