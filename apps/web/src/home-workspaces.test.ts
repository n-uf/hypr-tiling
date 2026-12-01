import { describe, expect, it } from "@jest/globals";
import {
  createWorkspace,
  setWorkspaceLayout,
  switchWorkspace,
  type TilingLayoutNode,
  type TilingLayoutStorage,
  type TilingWorkspaceSet,
} from "@n-uf/hypr-tiling";
import { isStructurallyValidLayout } from "@n-uf/hypr-tiling/engine";
import {
  createHomeWorkspaceStore,
  HOME_HERO_GROUP_ID,
  HOME_WORKSPACE_SEED,
  HOME_WORKSPACE_STORAGE_KEY,
  HOME_WORKSPACE_STORAGE_VERSION,
} from "./home-workspaces";

const HOME_TILE_IDS: ReadonlyArray<string> = [
  "intro",
  "discoverability",
  "features",
  "install",
  "usecases",
  "proof",
  "scenarios",
  "workspaces",
  "set-inspector",
  "swipe-meter",
  "release-timeline",
  "latest-release",
  "breaking-changes",
  "version-install",
];

const HOME_CONFIG = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8 };

/** A storage holding one saved value, as a visitor's browser holds it. */
function storageWith(raw: string): TilingLayoutStorage {
  const map = new Map<string, string>([[HOME_WORKSPACE_STORAGE_KEY, raw]]);
  return {
    getItem: (key: string): string | null => map.get(key) ?? null,
    setItem: (key: string, value: string): void => void map.set(key, value),
    removeItem: (key: string): void => void map.delete(key),
  };
}

/** What this page saved before the library's helper: the same `{ version, set }` text. */
function savedByThePage(set: TilingWorkspaceSet): string {
  return JSON.stringify({ version: 9, set });
}

/** A visitor's set: the root divider dragged, Proof's tab chosen in the hero group, a fourth workspace. */
function editedHomeSet(): TilingWorkspaceSet {
  const home: TilingLayoutNode = HOME_WORKSPACE_SEED.workspaces[0].layout as TilingLayoutNode;
  if (home.kind !== "split" || home.first.kind !== "split" || home.first.first.kind !== "group") {
    throw new Error("unexpected seed shape");
  }
  const dragged: TilingLayoutNode = {
    ...home,
    ratio: 0.31,
    first: { ...home.first, first: { ...home.first.first, activeMemberId: "proof" } },
  };
  const withEdit: TilingWorkspaceSet = setWorkspaceLayout(HOME_WORKSPACE_SEED, "ws-home", dragged);
  const withFourth: TilingWorkspaceSet = createWorkspace(withEdit, { id: "ws-fourth", name: "Workspace 4", activate: false });
  return switchWorkspace(withFourth, "ws-changelog");
}

function findNode(
  node: TilingLayoutNode | null,
  id: string,
): TilingLayoutNode | null {
  if (node == null) {
    return null;
  }
  if (node.id === id) {
    return node;
  }
  if (node.kind === "leaf") {
    return null;
  }
  if (node.kind === "group") {
    for (const member of node.members) {
      const found: TilingLayoutNode | null = findNode(member, id);
      if (found != null) {
        return found;
      }
    }
    return null;
  }
  return findNode(node.first, id) ?? findNode(node.second, id);
}

function homeLayout(set: TilingWorkspaceSet): TilingLayoutNode {
  const layout: TilingLayoutNode | null = set.workspaces[0]?.layout ?? null;
  if (layout == null) {
    throw new Error("home workspace has no layout");
  }
  return layout;
}

describe("home workspace seed", () => {
  it("stores version 9 under the v9 key", () => {
    expect(HOME_WORKSPACE_STORAGE_VERSION).toBe(9);
    expect(HOME_WORKSPACE_STORAGE_KEY).toBe("hypr-tiling-home-workspaces-v9");
  });

  it("a set this page saved before keeps loading: the seed, and a visitor's edited set, come back sound", () => {
    const seedElsewhere: TilingWorkspaceSet = switchWorkspace(HOME_WORKSPACE_SEED, "ws-workspaces");
    const edited: TilingWorkspaceSet = editedHomeSet();
    for (const saved of [seedElsewhere, edited]) {
      const store = createHomeWorkspaceStore(HOME_TILE_IDS, HOME_CONFIG, storageWith(savedByThePage(saved)));
      const loaded = store.load();
      expect(loaded.status).toBe("sound");
      expect(loaded.set).toEqual(saved);
    }
  });

  it("a visitor's closed tile stays closed", () => {
    const home: TilingLayoutNode = HOME_WORKSPACE_SEED.workspaces[0].layout as TilingLayoutNode;
    if (home.kind !== "split") {
      throw new Error("unexpected seed shape");
    }
    // Use cases closed: the root's right side keeps features and install only.
    const closed: TilingWorkspaceSet = setWorkspaceLayout(
      switchWorkspace(HOME_WORKSPACE_SEED, "ws-workspaces"),
      "ws-home",
      { ...home, second: { kind: "split", id: "home-features-rest", axis: "horizontal", ratio: 0.5, first: { kind: "leaf", id: "features", tileId: "features" }, second: { kind: "leaf", id: "install", tileId: "install" } } },
    );
    const loaded = createHomeWorkspaceStore(HOME_TILE_IDS, HOME_CONFIG, storageWith(savedByThePage(closed))).load();
    expect(loaded.status).toBe("sound");
    expect(JSON.stringify(loaded.set)).not.toContain("usecases");
  });

  it("keeps the column ratios and seats hypr-tiling | Proof | Scenarios on the hero slot", () => {
    const layout: TilingLayoutNode = homeLayout(HOME_WORKSPACE_SEED);
    const root: TilingLayoutNode | null = findNode(layout, "home-root");
    const intro: TilingLayoutNode | null = findNode(layout, "home-intro-stack");
    const features: TilingLayoutNode | null = findNode(layout, "home-features-rest");
    const install: TilingLayoutNode | null = findNode(layout, "home-install-uses");
    const group: TilingLayoutNode | null = findNode(layout, HOME_HERO_GROUP_ID);
    expect(root?.kind).toBe("split");
    expect(intro?.kind).toBe("split");
    expect(features?.kind).toBe("split");
    expect(install?.kind).toBe("split");
    if (root?.kind === "split") {
      expect(root.ratio).toBe(0.26);
    }
    if (intro?.kind === "split") {
      expect(intro.ratio).toBe(0.675);
    }
    if (features?.kind === "split") {
      expect(features.ratio).toBe(0.365);
    }
    if (install?.kind === "split") {
      expect(install.ratio).toBe(0.585);
    }
    expect(group?.kind).toBe("group");
    if (group?.kind === "group") {
      expect(group.activeMemberId).toBe("intro");
      expect(group.members.map((member) => member.id)).toEqual([
        "intro",
        "proof",
        "scenarios",
      ]);
    }
    if (intro?.kind === "split") {
      expect(intro.first.id).toBe(HOME_HERO_GROUP_ID);
      expect(intro.second.id).toBe("discoverability");
    }
    if (install?.kind === "split") {
      expect(install.first.id).toBe("install");
      expect(install.second.id).toBe("usecases");
    }
    expect(isStructurallyValidLayout(layout)).toBe(true);
  });
});
