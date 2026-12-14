/**
 * `assumedSize` on the server, in the node environment (no `window`, nothing measured): the HTML is laid out at the
 * assumed size, so a layout that folds there is drawn folded, one that doesn't is drawn open, and without the prop
 * every split is drawn by its stored ratio, as before.
 */
import { describe, expect, it } from "@jest/globals";
import * as React from "react";
import { renderToString } from "react-dom/server";
import * as hypr from "../index";
import type { TilingLayoutConfig, TilingLayoutNode } from "../engine/types";

const leaf = (id: string): TilingLayoutNode => ({ kind: "leaf", id, tileId: id });
const split = (id: string, ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingLayoutNode =>
  ({ kind: "split", id, axis: "horizontal", ratio, first, second }) as TilingLayoutNode;

// Three columns; a column needs 240 px before it stays open.
const ROW: TilingLayoutNode = split("s1", 1 / 3, leaf("a"), split("s2", 0.5, leaf("b"), leaf("c")));
const CONFIG: TilingLayoutConfig = { gapPx: 2, minPaneSizePx: 180, handleSizePx: 2, fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 } };

function html(assumedSize?: { width: number; height: number }): string {
  return renderToString(
    React.createElement(hypr.TilingRenderer, {
      layout: ROW,
      tiles: ["a", "b", "c"].map((id: string) => ({ id, title: `title ${id}` })),
      config: CONFIG,
      onLayoutChange: (): void => {},
      focusedLeafId: "a",
      ...(assumedSize == null ? {} : { assumedSize }),
      renderTile: (args: { tile: { id: string } }) => React.createElement("p", null, `body of ${args.tile.id}`),
    }),
  );
}

const spines = (markup: string): number => (markup.match(/data-hpt-fold-spine=/g) ?? []).length;

describe("assumedSize on the server", (): void => {
  it("has no window here", (): void => {
    expect(typeof window).toBe("undefined");
  });

  it("without it nothing folds: every split is drawn by its ratio", (): void => {
    expect(spines(html())).toBe(0);
  });

  // Which pane is open there, and hydration over this HTML: `assumed-size-hydration.test.tsx`.
  it("at a phone's size the layout is drawn folded, every pane's body in the HTML", (): void => {
    for (const width of [360, 386, 430]) {
      const markup: string = html({ width, height: 800 });
      expect(spines(markup)).toBeGreaterThan(0);
      for (const id of ["a", "b", "c"]) expect(markup).toContain(`body of ${id}`);
    }
  });

  it("at a size where every column fits, nothing folds", (): void => {
    expect(spines(html({ width: 1440, height: 900 }))).toBe(0);
  });

  it("a size with a side of 1 px or less counts as none", (): void => {
    expect(html({ width: 390, height: 0 })).toBe(html());
    expect(html({ width: 1, height: 800 })).toBe(html());
  });
});
