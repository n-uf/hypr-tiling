import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "@jest/globals";
import type { TilingInteractionCapabilities, TilingTile, TilingWorkspaceSet } from "@n-uf/hypr-tiling";
import { HOME_WORKSPACE_SEED } from "../home-workspaces";
import { READ_OMITTED_TILE_IDS, ReadStackMobile, readSectionId } from "./read-stack";

// Read mode stacks the active workspace's panes as sections, in the layout's
// reading order (every member of a tab group too), each under a thin title
// strip with its place in the workspace. The library's linear view orders them;
// the site leaves out the panes that need the renderer.

const tile = (id: string): TilingTile => ({
  id,
  title: `title ${id}`,
  accent: "amber",
  content: React.createElement("p", null, `body ${id}`),
});

/** Every tile id the seed holds, plus one no workspace seats. */
const POOL: ReadonlyArray<TilingTile> = [
  ...new Set(
    HOME_WORKSPACE_SEED.workspaces.flatMap((workspace): string[] => {
      const ids: string[] = [];
      const walk = (node: unknown): void => {
        const n = node as { kind?: string; tileId?: string; members?: unknown[]; first?: unknown; second?: unknown } | null;
        if (n == null) return;
        if (n.kind === "leaf" && n.tileId != null) ids.push(n.tileId);
        if (n.kind === "group") for (const member of n.members ?? []) walk(member);
        if (n.kind === "split") {
          walk(n.first);
          walk(n.second);
        }
      };
      walk(workspace.layout);
      return ids;
    }),
  ),
  "controls",
]
  .reverse()
  .map(tile);

const INTERACTION: TilingInteractionCapabilities = { workspaces: { switch: { touchSwipe: true, transition: "slide" } } };

function sectionsOf(activeId: string): string[] {
  const workspaces: TilingWorkspaceSet = { workspaces: HOME_WORKSPACE_SEED.workspaces, activeId };
  const markup: string = renderToStaticMarkup(
    React.createElement(ReadStackMobile, {
      tiles: POOL,
      workspaces,
      onWorkspacesChange: (): void => {},
      interaction: INTERACTION,
      theme: undefined,
      themeId: "mosaic",
      skin: "mosaic",
    }),
  );
  return [...markup.matchAll(/<section id="section-([^"]+)"/g)].map((match): string => match[1] as string);
}

describe("Read's sections", (): void => {
  it("Home reads hero, proof, SEO + LLM, features, install, use cases: the hero group's members in tab order", (): void => {
    expect(sectionsOf("ws-home")).toEqual(["intro", "proof", "discoverability", "features", "install", "usecases"]);
  });

  it("Workspaces and Changelog read their own panes", (): void => {
    expect(sectionsOf("ws-workspaces")).toEqual(["workspaces", "set-inspector", "swipe-meter"]);
    expect(sectionsOf("ws-changelog")).toEqual(["release-timeline", "latest-release", "breaking-changes", "version-install"]);
  });

  it("leaves out Scenarios (it needs the renderer) in every workspace, and lists every other pane once", (): void => {
    expect(READ_OMITTED_TILE_IDS).toEqual(["scenarios"]);
    for (const workspace of HOME_WORKSPACE_SEED.workspaces) {
      const ids: string[] = sectionsOf(workspace.id);
      expect(ids).not.toContain("scenarios");
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});

describe("ReadStackMobile", (): void => {
  const workspaces: TilingWorkspaceSet = { workspaces: HOME_WORKSPACE_SEED.workspaces, activeId: "ws-home" };
  const markup: string = renderToStaticMarkup(
    React.createElement(ReadStackMobile, {
      tiles: POOL,
      workspaces,
      onWorkspacesChange: (): void => {},
      interaction: INTERACTION,
      theme: undefined,
      themeId: "mosaic",
      skin: "mosaic",
    }),
  );
  const ids: string[] = sectionsOf("ws-home");

  it("gives each section its id, and no pane the workspace doesn't hold", (): void => {
    expect([...markup.matchAll(/<section id="([^"]+)"/g)].map((match) => match[1])).toEqual(ids.map(readSectionId));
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

  it("shows an empty workspace in the site's words", (): void => {
    const empty: string = renderToStaticMarkup(
      React.createElement(ReadStackMobile, {
        tiles: POOL,
        workspaces: { workspaces: [{ id: "new", name: "Notes", layout: null }], activeId: "new" },
        onWorkspacesChange: (): void => {},
        interaction: INTERACTION,
        theme: undefined,
        themeId: "mosaic",
        skin: "mosaic",
      }),
    );
    expect(empty).toContain("Notes has no panes yet.");
  });
});
