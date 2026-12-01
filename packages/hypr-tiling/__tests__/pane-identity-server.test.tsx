/**
 * The server render of `paneIdentity: "auto"`, in the node environment, so `window` is really absent: the HTML carries
 * every drawn pane's body, and it is the HTML `"slot"` renders, byte for byte. The switch to stable happens on the
 * client only (`pane-identity-hydration.test.tsx`).
 */
import { describe, expect, it } from "@jest/globals";
import * as React from "react";
import { renderToString } from "react-dom/server";
import * as hypr from "../index";
import type { TilingLayoutNode, TilingPaneIdentityMode } from "../engine/types";
import { insertLeafAdjacent, swapLeafTiles } from "../engine/state";
import { seeded } from "./golden/cases";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- the scene is plain CommonJS, shared with a child process
const { scene, defaultLayout } = require("./fixtures/hydration-scene.cjs") as {
  scene: (
    react: typeof React,
    lib: typeof hypr,
    options?: { layout?: TilingLayoutNode; paneIdentity?: TilingPaneIdentityMode },
  ) => React.ReactElement;
  defaultLayout: () => TilingLayoutNode;
};

function layouts(): TilingLayoutNode[] {
  const r: () => number = seeded(53);
  const out: TilingLayoutNode[] = [defaultLayout()];
  let layout: TilingLayoutNode = defaultLayout();
  for (let step: number = 0; step < 8; step += 1) {
    layout =
      r() < 0.5
        ? swapLeafTiles(layout, "a", "b")
        : insertLeafAdjacent(layout, r() < 0.5 ? "a" : "b", "c", r() < 0.5 ? "bottom" : "right");
    out.push(layout);
  }
  return out;
}

describe("paneIdentity \"auto\" on the server", (): void => {
  it("has no window here", (): void => {
    expect(typeof window).toBe("undefined");
  });

  it("puts every drawn pane's body in the HTML", (): void => {
    for (const layout of layouts()) {
      const html: string = renderToString(scene(React, hypr, { layout }));
      for (const tileId of ["a", "b", "c"]) {
        expect(html).toContain(`body of ${tileId}`);
      }
      // The hidden group member is not drawn.
      expect(html).not.toContain("body of d");
    }
  });

  it("with a pane maximized, the HTML carries only the maximized pane: no hidden tree", (): void => {
    for (const paneIdentity of ["auto", "slot"] as const) {
      const html: string = renderToString(
        React.createElement(hypr.TilingRenderer, {
          layout: defaultLayout(),
          tiles: ["a", "b", "c", "d"].map((id: string) => ({ id, title: `title ${id}` })),
          config: { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 },
          onLayoutChange: (): void => {},
          maximizedLeafId: "a",
          onMaximizedLeafChange: (): void => {},
          paneIdentity,
          renderTile: (args: { tile: { id: string }; leafId: string }) =>
            React.createElement("p", { key: args.tile.id, "data-leaf-id": args.leafId }, `body of ${args.tile.id}`),
        }),
      );
      expect(html).toContain("body of a");
      for (const tileId of ["b", "c", "d"]) {
        expect(html).not.toContain(`body of ${tileId}`);
      }
      // The tree's own element is there, empty: none of the tree under it (the group, its tabs).
      expect(html).not.toContain('data-group-id="g"');
      expect(html).not.toContain("data-hpt-group-member");
    }
  });

  it("renders the HTML \"slot\" renders, byte for byte", (): void => {
    for (const layout of layouts()) {
      expect(renderToString(scene(React, hypr, { layout }))).toBe(
        renderToString(scene(React, hypr, { layout, paneIdentity: "slot" })),
      );
    }
  });
});
