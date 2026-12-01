/**
 * @jest-environment jsdom
 *
 * At rest the swipe cues draw nothing: with a stage mounted (`transition: "slide"` and `"fade"`), the set-mode
 * renderer's markup equals a recording made at the renderer before the cues existed (26.11.14), for every option.
 */
import { afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import type { TilingLayoutNode, TilingLeafNode, TilingRenderTileProps, TilingSplitNode, TilingTile } from "../engine/types";
import { withoutLayoutWrappers } from "./helpers/layout-wrappers";

beforeAll((): void => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (scope.ResizeObserver === undefined) {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});

afterEach((): void => {
  cleanup();
});

const FIXTURE: string = join(__dirname, "golden", "fixtures", "workspace-stage-rest.json");
const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id: `leaf:${id}`, tileId: id });
const split = (id: string, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis: "horizontal",
  ratio: 0.5,
  first,
  second,
});
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c"].map((id: string): TilingTile => ({ id, title: `tile-${id}` }));
const SET: TilingWorkspaceSet = {
  workspaces: [
    { id: "main", name: "Main", layout: split("main-root", leaf("a"), leaf("b")) },
    { id: "ops", name: "Ops", layout: split("ops-root", leaf("a"), leaf("c")) },
  ],
  activeId: "main",
};

function markup(transition: "slide" | "fade", cues: Record<string, string> | undefined): string {
  const { container } = render(
    React.createElement(TilingRenderer, {
      workspaces: SET,
      onWorkspacesChange: (): void => undefined,
      tiles: TILES,
      config: { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 },
      paneIdentity: "stable",
      interaction: {
        dragRecovery: { enable: false },
        // `cues` is read by a renderer that has it; an older one ignores the field.
        workspaces: { switch: { wheelSwipe: true, touchSwipe: true, transition, ...(cues == null ? {} : { cues }) } },
      } as never,
      renderTile: (args: TilingRenderTileProps): React.ReactNode =>
        React.createElement("article", { "data-tile-id": args.tile.id, "data-leaf-id": args.leafId }, args.tile.title),
    }),
  );
  // The fixture's panes carry their root attribute; the recording predates it, and it is the fixture's own markup,
  // not the renderer's, so only that one attribute on the fixture's article is left out of the comparison.
  // The recording also predates the tree's `display: contents` wrapper (see the helper).
  const html: string = withoutLayoutWrappers(container).innerHTML.replace(/(<article data-tile-id="[^"]*") data-leaf-id="[^"]*"/g, "$1");
  cleanup();
  return html;
}

describe("swipe cues at rest", () => {
  const recorded = JSON.parse(readFileSync(FIXTURE, "utf8")) as Record<string, string>;

  it.each(["slide", "fade"] as const)("%s: the markup at rest is the recording's, under every option", (transition) => {
    const plain: string = markup(transition, undefined);
    if (process.env.RECORD_STAGE_REST === "1") {
      recorded[transition] = plain;
      writeFileSync(FIXTURE, `${JSON.stringify(recorded, null, 1)}\n`);
    }
    expect(plain).toBe(recorded[transition]);
    for (const between of ["none", "gap", "label", "cards"]) {
      for (const ends of ["band", "hatch", "wall"]) {
        expect(markup(transition, { between, ends })).toBe(recorded[transition]);
      }
    }
  });
});
