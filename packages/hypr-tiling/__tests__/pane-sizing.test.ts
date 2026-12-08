import { describe, expect, it } from "@jest/globals";
import { decideSplit } from "@n-uf/placement/tiling";
import {
  crossAxisDimension,
  isStaticAlongSplitAxis,
  isStaticInDimension,
  isStaticOnCrossAxis,
  layoutContainsStaticPane,
  measuredStaticSizing,
  pinPx,
  resolveAlongAxisFloor,
  resolveAlongAxisMinPaneSizePx,
  resolveSizingMode,
  splitAxisDimension,
  splitBoundaryGutterPx,
  titleBarSizingModeId,
} from "../engine/pane-sizing";
import { TILING_DEFAULT_COLLAPSED_EXTENT_PX } from "../engine/types";
import type {
  TilingLayoutConfig,
  TilingLeafNode,
  TilingLayoutNode,
  TilingMinBBoxPx,
  TilingPaneSizing,
} from "../engine/types";

function leaf(
  id: string,
  sizing?: TilingPaneSizing,
  minBBoxPx?: TilingMinBBoxPx,
  resizeFloor?: "body" | "chrome",
): TilingLeafNode {
  const node: TilingLeafNode = { kind: "leaf", id, tileId: id, sizing };
  if (minBBoxPx != null) {
    node.minBBoxPx = minBBoxPx;
  }
  if (resizeFloor != null) {
    node.resizeFloor = resizeFloor;
  }
  return node;
}

function split(axis: "horizontal" | "vertical", first: TilingLayoutNode, second: TilingLayoutNode, minPaneSizePx?: number): TilingLayoutNode {
  return { kind: "split", id: `${axis}-${first.id}-${second.id}`, axis, ratio: 0.5, first, second, minPaneSizePx };
}

const CONFIG: TilingLayoutConfig = { gapPx: 8, minPaneSizePx: 96, handleSizePx: 4 };

describe("split-axis → dimension mapping", () => {
  it("maps horizontal split (flex-row, side-by-side) to width main axis", () => {
    expect(splitAxisDimension("horizontal")).toBe("width");
    expect(crossAxisDimension("horizontal")).toBe("height");
  });

  it("maps vertical split (flex-col, stacked) to height main axis", () => {
    expect(splitAxisDimension("vertical")).toBe("height");
    expect(crossAxisDimension("vertical")).toBe("width");
  });
});

describe("resolveSizingMode (undefined defaults to flexible)", () => {
  it("returns flexible for undefined sizing and undefined dimensions", () => {
    expect(resolveSizingMode(undefined, "width")).toBe("flexible");
    expect(resolveSizingMode({}, "height")).toBe("flexible");
    expect(resolveSizingMode({ width: "static" }, "height")).toBe("flexible");
  });

  it("returns the declared mode for a present dimension", () => {
    expect(resolveSizingMode({ width: "static" }, "width")).toBe("static");
    expect(resolveSizingMode({ height: "flexible" }, "height")).toBe("flexible");
  });
});

describe("per-dimension static predicates across vertical vs horizontal parents", () => {
  it("static-height-only: along-axis in a VERTICAL split, cross-axis in a HORIZONTAL split", () => {
    const node = leaf("a", { height: "static" });
    expect(isStaticInDimension(node, "height")).toBe(true);
    expect(isStaticInDimension(node, "width")).toBe(false);

    // Vertical parent → main axis is height → static-height runs ALONG the axis.
    expect(isStaticAlongSplitAxis(node, "vertical")).toBe(true);
    expect(isStaticOnCrossAxis(node, "vertical")).toBe(false);

    // Horizontal parent → main axis is width → static-height is the CROSS axis.
    expect(isStaticAlongSplitAxis(node, "horizontal")).toBe(false);
    expect(isStaticOnCrossAxis(node, "horizontal")).toBe(true);
  });

  it("static-width-only: along-axis in a HORIZONTAL split, cross-axis in a VERTICAL split", () => {
    const node = leaf("a", { width: "static" });

    expect(isStaticAlongSplitAxis(node, "horizontal")).toBe(true);
    expect(isStaticOnCrossAxis(node, "horizontal")).toBe(false);

    expect(isStaticAlongSplitAxis(node, "vertical")).toBe(false);
    expect(isStaticOnCrossAxis(node, "vertical")).toBe(true);
  });

  it("both: static along the axis AND cross axis for either parent orientation", () => {
    const node = leaf("a", { width: "static", height: "static" });

    expect(isStaticAlongSplitAxis(node, "vertical")).toBe(true);
    expect(isStaticOnCrossAxis(node, "vertical")).toBe(true);
    expect(isStaticAlongSplitAxis(node, "horizontal")).toBe(true);
    expect(isStaticOnCrossAxis(node, "horizontal")).toBe(true);
  });

  it("flexible (no sizing): never static in either dimension", () => {
    const node = leaf("a");
    expect(isStaticAlongSplitAxis(node, "vertical")).toBe(false);
    expect(isStaticOnCrossAxis(node, "vertical")).toBe(false);
    expect(isStaticAlongSplitAxis(node, "horizontal")).toBe(false);
    expect(isStaticOnCrossAxis(node, "horizontal")).toBe(false);
  });
});

describe("layoutContainsStaticPane (whole-tree drag gate)", () => {
  it("returns false for an all-flexible tree", () => {
    const tree: TilingLayoutNode = {
      kind: "split",
      id: "s",
      axis: "vertical",
      ratio: 0.5,
      first: leaf("a"),
      second: leaf("b"),
    };
    expect(layoutContainsStaticPane(tree)).toBe(false);
  });

  it("returns true when any nested leaf is static in any dimension", () => {
    const tree: TilingLayoutNode = {
      kind: "split",
      id: "s",
      axis: "vertical",
      ratio: 0.5,
      first: leaf("a"),
      second: {
        kind: "split",
        id: "s2",
        axis: "horizontal",
        ratio: 0.5,
        first: leaf("b", { height: "static" }),
        second: leaf("c"),
      },
    };
    expect(layoutContainsStaticPane(tree)).toBe(true);
  });

  it("returns true when a split node itself declares static sizing", () => {
    const tree: TilingLayoutNode = {
      kind: "split",
      id: "s",
      axis: "vertical",
      ratio: 0.5,
      sizing: { height: "static" },
      first: leaf("a"),
      second: leaf("b"),
    };
    expect(layoutContainsStaticPane(tree)).toBe(true);
  });
});

describe("splitBoundaryGutterPx", () => {
  it("boundary gutter is gapPx + handleSizePx (flexible and static share the same total)", () => {
    expect(splitBoundaryGutterPx(8, 4)).toBe(12);
    expect(splitBoundaryGutterPx(0, 4)).toBe(4);
    expect(splitBoundaryGutterPx(8, 0)).toBe(8);
    expect(splitBoundaryGutterPx(-2, -3)).toBe(0);
  });
});

describe("pinPx (a static pin placement can use)", () => {
  it("reads a static pin along the dimension, finite and above 0", () => {
    expect(pinPx(leaf("a", { width: "static", widthPx: 256 }), "width")).toBe(256);
    expect(pinPx(leaf("a", { width: "static", widthPx: 0.5 }), "width")).toBe(0.5);
  });

  it("is null for a flexible dimension, a missing pin and a pin that is not above 0 or not finite", () => {
    expect(pinPx(leaf("a"), "width")).toBeNull();
    expect(pinPx(leaf("a", { width: "static" }), "width")).toBeNull();
    expect(pinPx(leaf("a", { width: "static", widthPx: 0 }), "width")).toBeNull();
    expect(pinPx(leaf("a", { width: "static", widthPx: -4 }), "width")).toBeNull();
    expect(pinPx(leaf("a", { width: "static", widthPx: Number.NaN }), "width")).toBeNull();
    expect(pinPx(leaf("a", { width: "static", widthPx: Number.POSITIVE_INFINITY }), "width")).toBeNull();
    expect(pinPx(leaf("a", { width: "flexible", widthPx: 200 }), "width")).toBeNull();
  });

  it("reads only its own dimension", () => {
    const node = leaf("a", { height: "static", heightPx: 120 });
    expect(pinPx(node, "height")).toBe(120);
    expect(pinPx(node, "width")).toBeNull();
  });
});

describe("a fixed pin in placement's decision (the split a static pane sits in)", () => {
  it("static-first: the pin is exact, the gutter is reserved, the other side fills the rest", () => {
    const d = decideSplit(1000, 14, 0.5, { fixed: { length: 200 } }, {});
    expect(d.a).toBe(200);
    expect(d.b).toBe(786);
    expect(d.step).toBe("fixed");
    expect(d.divider).toBe(false);
  });

  it("static-second: the other side fills the leading remainder after the pin and the gutter", () => {
    const d = decideSplit(1000, 12, 0.5, {}, { fixed: { length: 384 } });
    expect(d.a).toBe(1000 - 384 - 12);
    expect(d.b).toBe(384);
    expect(d.step).toBe("fixed");
  });

  it("a pin that leaves the other side under its need is cut so both sides keep their needs", () => {
    // pin 990 + gutter 14 does not fit 1000 beside a 96 px sibling: the pin gives way.
    const d = decideSplit(1000, 14, 0.5, { fixed: { length: 990 }, need: 96 }, { need: 96 });
    expect(d.a + d.b + 14).toBeCloseTo(1000, 6);
    expect(d.b).toBeGreaterThanOrEqual(96 - 1e-6);
    expect(d.a).toBeLessThan(990);
  });

  it("a kept length is kept whatever its sibling needs, up to the room", () => {
    const d = decideSplit(330, 12, 0.5, { need: 96 }, { fixed: { length: 320, keep: true }, need: 96 });
    expect(d.step).toBe("kept");
    expect(d.b).toBe(318);
    expect(d.a).toBe(0);
  });

  it("two kept lengths keep their own, and the rest stays empty", () => {
    const d = decideSplit(1000, 0, 0.5, { fixed: { length: 40, keep: true } }, { fixed: { length: 40, keep: true } });
    expect(d.step).toBe("kept");
    expect(d.a).toBe(40);
    expect(d.b).toBe(40);
    expect(d.divider).toBe(false);
  });
});

describe("measuredStaticSizing (title-bar bbox freeze — pure set/clear)", () => {
  it("FLEX clears the sizing (returns undefined)", () => {
    expect(measuredStaticSizing("flexible", 412, 318)).toBeUndefined();
  });

  it("STATIC H pins height only to the measured px", () => {
    expect(measuredStaticSizing("static-height", 412, 318)).toEqual({
      height: "static",
      heightPx: 318,
    });
  });

  it("STATIC W pins width only to the measured px", () => {
    expect(measuredStaticSizing("static-width", 412, 318)).toEqual({
      width: "static",
      widthPx: 412,
    });
  });

  it("BOTH pins width and height to the measured px", () => {
    expect(measuredStaticSizing("static-both", 412, 318)).toEqual({
      width: "static",
      height: "static",
      widthPx: 412,
      heightPx: 318,
    });
  });

  it("captures the exact measured value verbatim (no rounding inside the pure helper)", () => {
    expect(measuredStaticSizing("static-both", 100.5, 200.25)).toEqual({
      width: "static",
      height: "static",
      widthPx: 100.5,
      heightPx: 200.25,
    });
  });

  // Zero/negative-px guard (locks the §5 collapse amplifier): a non-positive
  // measured dimension must NEVER produce a `*Px:0` static pin — that pin +
  // flexShrink:0 collapses the pane and opens the reported dead-space gap.
  it("BOTH with a 0×0 measurement yields NO static pin (returns undefined)", () => {
    expect(measuredStaticSizing("static-both", 0, 0)).toBeUndefined();
  });

  it("STATIC H with a 0 height measurement yields NO height pin (returns undefined)", () => {
    expect(measuredStaticSizing("static-height", 412, 0)).toBeUndefined();
  });

  it("STATIC W with a 0 width measurement yields NO width pin (returns undefined)", () => {
    expect(measuredStaticSizing("static-width", 0, 318)).toBeUndefined();
  });

  it("negative measured px never becomes a static pin", () => {
    expect(measuredStaticSizing("static-both", -10, -20)).toBeUndefined();
    expect(measuredStaticSizing("static-height", 412, -1)).toBeUndefined();
    expect(measuredStaticSizing("static-width", -1, 318)).toBeUndefined();
  });

  it("BOTH with one non-positive dimension pins only the positive one (no zero pin)", () => {
    expect(measuredStaticSizing("static-both", 412, 0)).toEqual({
      width: "static",
      widthPx: 412,
    });
    expect(measuredStaticSizing("static-both", 0, 318)).toEqual({
      height: "static",
      heightPx: 318,
    });
  });
});

describe("static-switch layout-sum invariant (no zero/collapsed pin, no dead space)", () => {
  // Composes the pure core the renderer uses on a STATIC switch: a flexible leaf
  // is measured (>0) and pinned, its sibling resolves to `fill`, and the pinned
  // px + fill px reconstruct the container with no gap. Replicates the renderer's
  // `childMainPx` fill math (fill child absorbs `container − pinnedPx`).
  it("static-along-axis leaf pins >0, sibling fills, pinned + fill ≈ container", () => {
    const containerPx: number = 800;
    const measuredHeightPx: number = 318;
    const sizing: TilingPaneSizing | undefined = measuredStaticSizing(
      "static-height",
      412,
      measuredHeightPx,
    );
    expect(sizing).toEqual({ height: "static", heightPx: 318 });
    const pinnedPx: number = sizing?.heightPx ?? 0;
    expect(pinnedPx).toBeGreaterThan(0);

    // The pinned leaf is static-along-axis (height) in a vertical split: placement
    // decides it as a fixed length, and the sibling fills the rest.
    const gutterPx: number = 12;
    const d = decideSplit(containerPx, gutterPx, 0.5, { fixed: { length: pinnedPx } }, {});
    expect(d.a).toBe(pinnedPx);
    expect(d.b).toBeGreaterThan(0);
    expect(d.a + d.b + gutterPx).toBeCloseTo(containerPx, 9);
  });

  it("a missed measurement (0 px) yields no pin, so the leaf stays flexible (no collapse)", () => {
    const sizing: TilingPaneSizing | undefined = measuredStaticSizing("static-height", 412, 0);
    expect(sizing).toBeUndefined();
    // With no static pin the leaf remains flexible-along-axis; placement decides the
    // split by its ratio and the two sides plus the gutter reconstruct the container.
    const d = decideSplit(800, 12, 0.5, {}, {});
    expect(d.step).toBe("ratio");
    expect(d.a).toBeCloseTo(d.b, 9);
    expect(d.a + d.b + 12).toBeCloseTo(800, 9);
  });
});

describe("titleBarSizingModeId (active control state from resolved modes)", () => {
  it("flexible when both dimensions are flexible", () => {
    expect(titleBarSizingModeId("flexible", "flexible")).toBe("flexible");
  });

  it("static-height when only height is static", () => {
    expect(titleBarSizingModeId("flexible", "static")).toBe("static-height");
  });

  it("static-width when only width is static", () => {
    expect(titleBarSizingModeId("static", "flexible")).toBe("static-width");
  });

  it("static-both when both dimensions are static", () => {
    expect(titleBarSizingModeId("static", "static")).toBe("static-both");
  });
});

describe("resolveAlongAxisMinPaneSizePx (HT-MIN-BBOX-PX precedence)", () => {
  it("falls through to config.minPaneSizePx when neither leaf.minBBoxPx nor split.minPaneSizePx are set", () => {
    expect(resolveAlongAxisMinPaneSizePx(leaf("A"), "horizontal", undefined, 96)).toBe(96);
  });

  it("split.minPaneSizePx wins over config.minPaneSizePx", () => {
    expect(resolveAlongAxisMinPaneSizePx(leaf("A"), "horizontal", 40, 96)).toBe(40);
  });

  it("leaf.minBBoxPx (along-axis component) wins over split.minPaneSizePx and config.minPaneSizePx", () => {
    const withFloor = leaf("A", undefined, { widthPx: 300 });
    expect(resolveAlongAxisMinPaneSizePx(withFloor, "horizontal", 40, 96)).toBe(300);
  });

  it("reads widthPx for a horizontal split and heightPx for a vertical split", () => {
    const withBoth = leaf("A", undefined, { widthPx: 300, heightPx: 150 });
    expect(resolveAlongAxisMinPaneSizePx(withBoth, "horizontal", undefined, 96)).toBe(300);
    expect(resolveAlongAxisMinPaneSizePx(withBoth, "vertical", undefined, 96)).toBe(150);
  });

  it("the CROSS-axis component does not leak into the along-axis floor", () => {
    // Only heightPx set — irrelevant to a horizontal split's along-axis (width).
    const crossOnly = leaf("A", undefined, { heightPx: 300 });
    expect(resolveAlongAxisMinPaneSizePx(crossOnly, "horizontal", 40, 96)).toBe(40);
  });

  it("ignores a non-positive or non-finite leaf floor (falls through)", () => {
    expect(resolveAlongAxisMinPaneSizePx(leaf("A", undefined, { widthPx: 0 }), "horizontal", 40, 96)).toBe(40);
    expect(resolveAlongAxisMinPaneSizePx(leaf("A", undefined, { widthPx: -10 }), "horizontal", 40, 96)).toBe(40);
    expect(
      resolveAlongAxisMinPaneSizePx(leaf("A", undefined, { widthPx: Number.NaN }), "horizontal", 40, 96),
    ).toBe(40);
  });

  it("a nested split/group child has no leaf floor at this boundary (falls through)", () => {
    const nested = split("vertical", leaf("X"), leaf("Y"));
    expect(resolveAlongAxisMinPaneSizePx(nested, "horizontal", 40, 96)).toBe(40);
  });
});

describe("decideSplit ratio step (independent per-side needs)", () => {
  it("a single need on both sides clamps both ends symmetrically", () => {
    // extent 1000, no gutter, need 100 → ratio within 0.1..0.9.
    const at = (ratio: number) => decideSplit(1000, 0, ratio, { need: 100 }, { need: 100 }).ratio;
    expect(at(0.5)).toBeCloseTo(0.5);
    expect(at(0.02)).toBeCloseTo(0.1);
    expect(at(0.98)).toBeCloseTo(0.9);
  });

  it("clamps each side independently when the two needs differ", () => {
    // extent 1000, no gutter: first need 300 → lower bound 0.3; second need 100 → upper bound 0.9.
    const at = (ratio: number) => decideSplit(1000, 0, ratio, { need: 300 }, { need: 100 }).ratio;
    expect(at(0.05)).toBeCloseTo(0.3);
    expect(at(0.95)).toBeCloseTo(0.9);
    expect(at(0.5)).toBeCloseTo(0.5);
  });

  it("shares a short room by what each need leaves the other, the stored ratio deciding within those bounds, when the two needs cannot both be satisfied", () => {
    // room 500, needs 400 and 400: each side holds between 100 (what the other's need leaves) and its own need 400.
    const at = (ratio: number) => decideSplit(500, 0, ratio, { need: 400 }, { need: 400 });
    for (const [ratio, a, b] of [[0.9, 400, 100], [0.5, 250, 250], [0.1, 100, 400]] as const) {
      const d = at(ratio);
      expect(d.step).toBe("squeezed");
      expect(d.a).toBeCloseTo(a);
      expect(d.b).toBeCloseTo(b);
      expect(d.ratio).toBeCloseTo(a / 500);
    }
  });

  it("the 5% net raises a tiny real need", () => {
    // extent 100000, need 40 → real fraction 0.0004, raised to the 5% bound.
    expect(decideSplit(100000, 0, 0, { need: 40 }, { need: 40 }).ratio).toBeCloseTo(0.05);
  });

  it("net: false on a side reflects only the real per-side px need", () => {
    expect(decideSplit(100000, 0, 0, { need: 40, net: false }, { need: 40 }).ratio).toBeCloseTo(0.0004);
  });
});

describe("resolveAlongAxisFloor (HT-RESIZE-FLOOR: body vs chrome size-out)", () => {
  it("defaults to chrome mode (HT-RESIZE-FLOOR-DEFAULT) when neither the leaf nor config declare a floor", () => {
    // A leaf's own minBBoxPx is IGNORED under the chrome default — it only
    // matters once a consumer opts back into "body" (see below).
    const withMin = leaf("A", undefined, { widthPx: 300 });
    const resolved = resolveAlongAxisFloor(withMin, "horizontal", 40, CONFIG);
    expect(resolved).toEqual({
      floorPx: TILING_DEFAULT_COLLAPSED_EXTENT_PX,
      isChromeFloor: true,
    });
  });

  it("body opt-in via config.resizeFloor: \"body\" restores resolveAlongAxisMinPaneSizePx behavior library-wide", () => {
    const withMin = leaf("A", undefined, { widthPx: 300 });
    const resolved = resolveAlongAxisFloor(withMin, "horizontal", 40, {
      ...CONFIG,
      resizeFloor: "body",
    });
    expect(resolved).toEqual({ floorPx: 300, isChromeFloor: false });
  });

  it("body opt-in via a leaf's own resizeFloor: \"body\" restores resolveAlongAxisMinPaneSizePx for just that leaf", () => {
    const withMin = leaf("A", undefined, { widthPx: 300 }, "body");
    const resolved = resolveAlongAxisFloor(withMin, "horizontal", 40, CONFIG);
    expect(resolved).toEqual({ floorPx: 300, isChromeFloor: false });
  });

  it("a leaf's own resizeFloor: \"chrome\" replaces the body floor chain with the config chrome extent", () => {
    const chromeLeaf = leaf("A", undefined, { widthPx: 300 }, "chrome");
    const resolved = resolveAlongAxisFloor(chromeLeaf, "horizontal", 40, {
      ...CONFIG,
      collapsedExtentPx: 35,
    });
    // minBBoxPx (300) is IGNORED — chrome mode is an explicit opt-in, not layered.
    expect(resolved).toEqual({ floorPx: 35, isChromeFloor: true });
  });

  it("falls back to TILING_DEFAULT_COLLAPSED_EXTENT_PX (40) when config.collapsedExtentPx is unset", () => {
    const chromeLeaf = leaf("A", undefined, undefined, "chrome");
    const resolved = resolveAlongAxisFloor(chromeLeaf, "horizontal", 40, CONFIG);
    expect(resolved).toEqual({ floorPx: 40, isChromeFloor: true });
  });

  it("config.resizeFloor: \"chrome\" applies to a leaf with no per-leaf override", () => {
    const plainLeaf = leaf("A");
    const resolved = resolveAlongAxisFloor(plainLeaf, "horizontal", undefined, {
      ...CONFIG,
      resizeFloor: "chrome",
      collapsedExtentPx: 35,
    });
    expect(resolved).toEqual({ floorPx: 35, isChromeFloor: true });
  });

  it("a leaf's own resizeFloor: \"body\" wins over config.resizeFloor: \"chrome\"", () => {
    const bodyLeaf = leaf("A", undefined, undefined, "body");
    const resolved = resolveAlongAxisFloor(bodyLeaf, "horizontal", 40, {
      ...CONFIG,
      resizeFloor: "chrome",
    });
    expect(resolved).toEqual({ floorPx: 40, isChromeFloor: false });
  });

  it("a nested split/group child is never in chrome mode (no leaf to carry the override)", () => {
    const nested = split("vertical", leaf("X"), leaf("Y"));
    const resolved = resolveAlongAxisFloor(nested, "horizontal", 40, {
      ...CONFIG,
      resizeFloor: "chrome",
    });
    // config.resizeFloor still applies (it is not leaf-scoped) — only a
    // per-leaf OVERRIDE requires a bare leaf.
    expect(resolved.isChromeFloor).toBe(true);
  });
});

describe("a chrome floor in placement's decision (the 5%/95% net is off when either side is chrome)", () => {
  // Both sides opt into "body" explicitly — the chrome LIBRARY DEFAULT
  // (HT-RESIZE-FLOOR-DEFAULT) would otherwise make every bare leaf chrome.
  const sideOf = (floor: { floorPx: number; isChromeFloor: boolean }) => ({
    need: floor.floorPx,
    net: !floor.isChromeFloor,
  });

  it("keeps the 5% net when neither side is chrome", () => {
    const first = resolveAlongAxisFloor(leaf("A", undefined, undefined, "body"), "horizontal", undefined, CONFIG);
    const second = resolveAlongAxisFloor(leaf("B", undefined, undefined, "body"), "horizontal", undefined, CONFIG);
    const d = decideSplit(2000, 0, 0.99, sideOf(first), sideOf(second));
    expect(d.b).toBeCloseTo(100);
  });

  it("takes the net off when the FIRST side is chrome", () => {
    const first = resolveAlongAxisFloor(leaf("A", undefined, undefined, "chrome"), "horizontal", undefined, CONFIG);
    const second = resolveAlongAxisFloor(leaf("B", undefined, undefined, "body"), "horizontal", undefined, CONFIG);
    const d = decideSplit(2000, 0, 0.01, sideOf(first), sideOf(second));
    expect(d.a).toBeCloseTo(TILING_DEFAULT_COLLAPSED_EXTENT_PX);
  });

  it("takes the net off when the SECOND side is chrome", () => {
    const first = resolveAlongAxisFloor(leaf("A", undefined, undefined, "body"), "horizontal", undefined, CONFIG);
    const second = resolveAlongAxisFloor(leaf("B", undefined, undefined, "chrome"), "horizontal", undefined, CONFIG);
    const d = decideSplit(2000, 0, 0.99, sideOf(first), sideOf(second));
    expect(d.b).toBeCloseTo(TILING_DEFAULT_COLLAPSED_EXTENT_PX);
  });

  it("end-to-end: a chrome-floor side can shrink well below the default 5% ratio floor", () => {
    // container 2000, gap 0: a 35px chrome floor is 1.75% — under the default
    // 5% net (which would raise it to 100px). With the net off it stays at 35.
    // "document" opts into "body" so this stays a mixed chrome/body boundary
    // rather than both sides picking up the chrome default.
    const chromeLeaf = leaf("review", undefined, undefined, "chrome");
    const config: TilingLayoutConfig = { ...CONFIG, collapsedExtentPx: 35 };
    const first = resolveAlongAxisFloor(leaf("document", undefined, undefined, "body"), "horizontal", undefined, config);
    const second = resolveAlongAxisFloor(chromeLeaf, "horizontal", undefined, config);
    const d = decideSplit(2000, 0, 0.99, sideOf(first), sideOf(second));
    expect(d.ratio).toBeCloseTo(1 - 35 / 2000);
    expect(d.b).toBeCloseTo(35);
  });

  it("a chrome-floor pane NEVER auto-sets collapsed — resolveAlongAxisFloor touches no collapse fields", () => {
    const chromeLeaf = leaf("review", undefined, undefined, "chrome");
    resolveAlongAxisFloor(chromeLeaf, "horizontal", undefined, CONFIG);
    expect(chromeLeaf.collapsed).toBeUndefined();
    expect(chromeLeaf.sizing).toBeUndefined();
  });
});
