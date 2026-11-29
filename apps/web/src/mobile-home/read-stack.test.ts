import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "@jest/globals";
import type { TilingLayoutNode, TilingTile } from "@n-uf/hypr-tiling";
import { HOME_WORKSPACE_SEED } from "../home-workspaces";
import { ReadStackMobile, readSectionId, readTileIds } from "./read-stack";

// Read mode stacks the active workspace's panes as sections, in the order its
// layout holds them (a tab group as its active member), each under a thin
// title strip with its place in the workspace.

const tile = (id: string): TilingTile => ({
  id,
  title: `title ${id}`,
  accent: "amber",
  content: React.createElement("p", null, `body ${id}`),
});

const layoutOf = (id: string): TilingLayoutNode | null =>
  HOME_WORKSPACE_SEED.workspaces.find((workspace) => workspace.id === id)?.layout ?? null;

describe("readTileIds", (): void => {
  it("Home reads hero, SEO + LLM, features, install, use cases; the hero group as its active pane", (): void => {
    expect(readTileIds(layoutOf("ws-home"))).toEqual(["intro", "discoverability", "features", "install", "usecases"]);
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

  it("Scenarios (it needs the renderer) is never read: its group reads its first other pane", (): void => {
    const group: TilingLayoutNode = {
      kind: "group",
      id: "g",
      activeMemberId: "scenarios",
      members: [
        { kind: "leaf", id: "intro", tileId: "intro" },
        { kind: "leaf", id: "scenarios", tileId: "scenarios" },
      ],
    };
    expect(readTileIds(group)).toEqual(["intro"]);
    expect(readTileIds({ kind: "leaf", id: "scenarios", tileId: "scenarios" })).toEqual([]);
  });

  it("an empty workspace reads nothing", (): void => {
    expect(readTileIds(null)).toEqual([]);
  });
});

describe("ReadStackMobile", (): void => {
  const ids: ReadonlyArray<string> = readTileIds(layoutOf("ws-home"));
  const tiles: ReadonlyArray<TilingTile> = [...ids].reverse().concat("controls").map(tile);
  const markup: string = renderToStaticMarkup(
    React.createElement(ReadStackMobile, { tiles, layout: layoutOf("ws-home"), skin: "mosaic" }),
  );

  it("renders the workspace's panes in layout order, and no other pane", (): void => {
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
