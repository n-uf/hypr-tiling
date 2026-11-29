import { describe, expect, it } from "@jest/globals";
import type { TilingFold, TilingFoldPlan, TilingFoldSide } from "../engine/fold-plan";
import { outermostFlippedFolds } from "../react/fold-flip-capture";

// Which folds the flip slide animates: those whose open side changed, but not
// one nested in another that changed (it turns inside the moving strip).

const RECT = { x: 0, y: 0, width: 390, height: 800 };

function fold(splitId: string, openSide: TilingFoldSide, parentSplitId: string | null): TilingFold {
  return {
    splitId,
    axis: "horizontal",
    openSide,
    spineEdge: openSide === "first" ? "right" : "left",
    rect: RECT,
    spineRect: RECT,
    openRect: RECT,
    railSplitId: splitId,
    railRect: RECT,
    leafIds: [],
    targetLeafId: null,
    parentSplitId,
  } as TilingFold;
}

function plan(...folds: TilingFold[]): TilingFoldPlan {
  return { folds } as unknown as TilingFoldPlan;
}

const ids = (folds: ReadonlyArray<TilingFold>): string[] => folds.map((f) => f.splitId);

describe("outermostFlippedFolds", () => {
  it("nothing turned: nothing to slide", () => {
    const same = plan(fold("root", "first", null));
    expect(outermostFlippedFolds(same, plan(fold("root", "first", null)))).toEqual([]);
  });

  it("a fold that appears or goes away isn't a flip", () => {
    expect(outermostFlippedFolds(null, plan(fold("root", "first", null)))).toEqual([]);
    expect(outermostFlippedFolds(plan(fold("root", "first", null)), null)).toEqual([]);
  });

  it("the outer fold turned with a nested one: only the outer slides", () => {
    const before = plan(fold("root", "first", null), fold("inner", "first", "root"));
    const after = plan(fold("root", "second", null), fold("inner", "second", "root"));
    expect(ids(outermostFlippedFolds(before, after))).toEqual(["root"]);
  });

  it("only a nested fold turned: it slides", () => {
    const before = plan(fold("root", "second", null), fold("inner", "first", "root"));
    const after = plan(fold("root", "second", null), fold("inner", "second", "root"));
    expect(ids(outermostFlippedFolds(before, after))).toEqual(["inner"]);
  });

  it("a fold two levels in, under a turned outer fold, doesn't slide on its own", () => {
    const before = plan(fold("a", "first", null), fold("b", "second", "a"), fold("c", "first", "b"));
    const after = plan(fold("a", "second", null), fold("b", "second", "a"), fold("c", "second", "b"));
    expect(ids(outermostFlippedFolds(before, after))).toEqual(["a"]);
  });
});
