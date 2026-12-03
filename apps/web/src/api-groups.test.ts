import { describe, expect, it } from "@jest/globals";
import { API_REFERENCE_SECTIONS } from "./api-reference/generated";
import { apiGroupOf } from "./api-groups";
import { API_GROUP_IDS, type ApiGroupId } from "./docs-pages";

describe("API reference pages by subject", (): void => {
  const counts = new Map<ApiGroupId, number>(API_GROUP_IDS.map((group): [ApiGroupId, number] => [group, 0]));
  for (const section of API_REFERENCE_SECTIONS) {
    const group = apiGroupOf(section.name);
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }

  it("puts every symbol on exactly one of the five pages", (): void => {
    const total = [...counts.values()].reduce((sum, count): number => sum + count, 0);
    expect(total).toBe(API_REFERENCE_SECTIONS.length);
  });

  it("leaves no page thin or swollen", (): void => {
    for (const [group, count] of counts) {
      expect([group, count >= 10]).toEqual([group, true]);
      expect([group, count <= API_REFERENCE_SECTIONS.length / 2]).toEqual([group, true]);
    }
  });

  it("files the core symbols and a few by-name ones where a reader looks for them", (): void => {
    expect(apiGroupOf("TilingRenderer")).toBe("renderer");
    expect(apiGroupOf("TilingPaneRoot()")).toBe("renderer");
    expect(apiGroupOf("queryTilingLayout()")).toBe("layout");
    expect(apiGroupOf("createPersistedTilingLayout()")).toBe("layout");
    expect(apiGroupOf("useTilingTheme()")).toBe("theming");
    expect(apiGroupOf("tilingStyleVariables()")).toBe("theming");
    expect(apiGroupOf("TilingCommandHandle")).toBe("interaction");
    expect(apiGroupOf("isCommandEnabled()")).toBe("interaction");
    expect(apiGroupOf("TILING_DASHBOARD_PRESET")).toBe("interaction");
    expect(apiGroupOf("createPersistedTilingWorkspaceSet()")).toBe("workspaces");
    expect(apiGroupOf("useTilingWorkspaceTabs()")).toBe("workspaces");
    expect(apiGroupOf("TilingWorkspacePageStage()")).toBe("workspaces");
  });
});
