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

  it("renders the HTML \"slot\" renders, byte for byte", (): void => {
    for (const layout of layouts()) {
      expect(renderToString(scene(React, hypr, { layout }))).toBe(
        renderToString(scene(React, hypr, { layout, paneIdentity: "slot" })),
      );
    }
  });
});
