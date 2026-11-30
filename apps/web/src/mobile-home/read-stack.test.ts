import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "@jest/globals";
import type { TilingLayoutNode, TilingTile, TilingWorkspaceSetController } from "@n-uf/hypr-tiling";
import { tileOrderByLeafId } from "@n-uf/hypr-tiling/engine";
import { HOME_WORKSPACE_SEED } from "../home-workspaces";
import { ReadStackMobile, readSectionId, readTileIds } from "./read-stack";

// Read mode stacks the active workspace's panes as sections, in the layout's
// reading order (every member of a tab group too), each under a thin title
// strip with its place in the workspace.

const tile = (id: string): TilingTile => ({
  id,
  title: `title ${id}`,
  accent: "amber",
  content: React.createElement("p", null, `body ${id}`),
});

const layoutOf = (id: string): TilingLayoutNode | null =>
  HOME_WORKSPACE_SEED.workspaces.find((workspace) => workspace.id === id)?.layout ?? null;

describe("readTileIds", (): void => {
  it("Home reads hero, proof, SEO + LLM, features, install, use cases: the hero group's members in tab order", (): void => {
    expect(readTileIds(layoutOf("ws-home"))).toEqual(["intro", "proof", "discoverability", "features", "install", "usecases"]);
  });

  it("Workspaces and Changelog read their own panes", (): void => {
    expect(readTileIds(layoutOf("ws-workspaces"))).toEqual(["workspaces", "set-inspector", "swipe-meter"]);
    expect(readTileIds(layoutOf("ws-changelog"))).toEqual([
      "release-timeline",
      "latest-release",
      "breaking-changes",
      "version-install",
    ]);
  });

  it("is the library's reading order, every pane once, less Scenarios (it needs the renderer)", (): void => {
    for (const workspace of HOME_WORKSPACE_SEED.workspaces) {
      if (workspace.layout == null) continue;
      const ids: ReadonlyArray<string> = readTileIds(workspace.layout);
      expect(ids).toEqual(tileOrderByLeafId(workspace.layout).filter((id: string): boolean => id !== "scenarios"));
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(readTileIds({ kind: "leaf", id: "scenarios", tileId: "scenarios" })).toEqual([]);
  });

  it("an empty workspace reads nothing", (): void => {
    expect(readTileIds(null)).toEqual([]);
  });
});

describe("ReadStackMobile", (): void => {
  const ids: ReadonlyArray<string> = readTileIds(layoutOf("ws-home"));
  const tiles: ReadonlyArray<TilingTile> = [...ids].reverse().concat("controls").map(tile);
  const controller = {
    set: { workspaces: HOME_WORKSPACE_SEED.workspaces, activeId: "ws-home" },
    onWorkspacesChange: (): void => {},
  } as unknown as TilingWorkspaceSetController;
  const markup: string = renderToStaticMarkup(React.createElement(ReadStackMobile, { tiles, controller, skin: "mosaic" }));

  it("renders the workspace's panes in reading order, and no other pane", (): void => {
    const sections = [...markup.matchAll(/<section id="([^"]+)"/g)].map((match) => match[1]);
    expect(sections).toEqual(ids.map(readSectionId));
    expect(markup).not.toContain("body controls");
  });

  it("titles each section with the pane's title and its n/N", (): void => {
    expect(markup).toContain("title intro");
    expect(markup).toContain(`1/${ids.length}`);
    expect(markup).toContain(`${ids.length}/${ids.length}`);
  });

  it("has no per-pane links any more", (): void => {
    expect(markup).not.toContain("<a href=");
  });
});
