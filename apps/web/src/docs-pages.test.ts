import { describe, expect, it } from "@jest/globals";
import {
  API_GROUP_IDS,
  DOCS_HUB_PATH,
  DOCS_PAGES,
  apiGroupPath,
  docsPageByPath,
  isDocsPath,
  movedDocsAnchorTarget,
} from "./docs-pages";

// The ids of the single-page /docs as it was live on 2026-12-03 (the `api-*`
// symbol ids aside: api-groups.test.ts covers those against the generated
// reference). Every one of them must still lead somewhere after the split.
const OLD_SECTION_IDS: ReadonlyArray<string> = [
  "overview", "quickstart", "howto", "howto-initial-layout", "howto-render-tile",
  "howto-custom-chrome", "howto-theming", "howto-custom-theme", "howto-styling-contract",
  "howto-capabilities", "howto-save-restore", "howto-save-restore-set", "howto-workspaces",
  "howto-commands", "howto-command-bar", "howto-group-split-maximize", "howto-drag-look",
  "howto-phone", "howto-server-render", "howto-page-stage", "concepts", "concept-tree",
  "concept-interactions", "concept-capabilities", "examples", "examples-dashboard",
  "examples-terminal", "examples-site-source", "changelog", "changelog-unreleased",
  "changelog-26-12-2", "changelog-26-11-13", "changelog-26-9-6", "changelog-26-7-0",
  "reference", "reference-renderer", "reference-layout", "reference-theming",
  "reference-commands", "reference-advanced",
];

/** Ids the hub keeps as its own sections (they don't move). */
const HUB_IDS: ReadonlyArray<string> = ["overview", "howto"];

describe("docs page registry", (): void => {
  it("has one page per path, the hub first, every path under /docs without a trailing slash", (): void => {
    const paths = DOCS_PAGES.map((page): string => page.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths[0]).toBe(DOCS_HUB_PATH);
    for (const path of paths) {
      expect(isDocsPath(path)).toBe(true);
      expect(path.endsWith("/")).toBe(false);
    }
  });

  it("keeps titles within 60 characters and descriptions within 120 to 155", (): void => {
    for (const page of DOCS_PAGES) {
      expect([page.path, page.title.length <= 60]).toEqual([page.path, true]);
      expect([page.path, page.description.length >= 120 && page.description.length <= 155]).toEqual([
        page.path,
        true,
      ]);
    }
  });

  it("gives every page a distinct title, description and h1", (): void => {
    for (const field of ["title", "description", "h1"] as const) {
      const values = DOCS_PAGES.map((page): string => page[field]);
      expect(new Set(values).size).toBe(values.length);
    }
  });

  it("has a page for each API group", (): void => {
    for (const group of API_GROUP_IDS) {
      expect(docsPageByPath(apiGroupPath(group))?.kind).toBe("api-group");
    }
  });

  it("claims each old id on at most one page", (): void => {
    const all = DOCS_PAGES.flatMap((page): ReadonlyArray<string> => page.oldIds);
    expect(new Set(all).size).toBe(all.length);
  });

  it("sends every old /docs id to a page of the registry, except the hub's own sections", (): void => {
    for (const id of OLD_SECTION_IDS) {
      const target = movedDocsAnchorTarget(id);
      if (HUB_IDS.includes(id)) {
        expect([id, target]).toEqual([id, null]);
        continue;
      }
      expect([id, target == null]).toEqual([id, false]);
      const path = (target ?? "").split("#")[0];
      expect([id, docsPageByPath(path) != null]).toEqual([id, true]);
    }
  });

  it("keeps a moved release, concept, example or symbol on its id", (): void => {
    expect(movedDocsAnchorTarget("changelog-26-9-6")).toBe("/docs/changelog#changelog-26-9-6");
    expect(movedDocsAnchorTarget("concept-tree")).toBe("/docs/concepts#concept-tree");
    expect(movedDocsAnchorTarget("examples-terminal")).toBe("/docs/examples#examples-terminal");
    expect(movedDocsAnchorTarget("api-tilingrenderer")).toBe("/docs/api#api-tilingrenderer");
    expect(movedDocsAnchorTarget("howto-save-restore")).toBe("/docs/save-restore-layout");
    expect(movedDocsAnchorTarget("reference-commands")).toBe("/docs/api/interaction");
    expect(movedDocsAnchorTarget("nope")).toBeNull();
    expect(movedDocsAnchorTarget("changelog-")).toBeNull();
  });

  it("treats /docs and anything below it as a docs path, and nothing else", (): void => {
    expect(isDocsPath("/docs")).toBe(true);
    expect(isDocsPath("/docs/nope")).toBe(true);
    expect(isDocsPath("/docsx")).toBe(false);
    expect(isDocsPath("/")).toBe(false);
  });
});
