import {
  createPersistedTilingWorkspaceSet,
  type PersistedTilingWorkspaceSet,
  type TilingLayoutConfig,
  type TilingLayoutContainerSize,
  type TilingLayoutNode,
  type TilingLayoutStorage,
  type TilingWorkspace,
  type TilingWorkspaceSet,
} from "@n-uf/hypr-tiling";

// Seed workspace set for the docs homepage. Workspace 1 (Home) is active on
// SSR / first paint. Home is four columns: intro over discoverability in the
// left stack, then features, install, and use cases at full height. The
// intro slot is a hypr-tiling | Proof | Scenarios tab group with intro active,
// so first paint shows the same four tiles as the plain seed plus a tab strip
// above the hero header. Column widths are tuned for the four-column home
// grid at 1440×900; the left stack seats discoverability under intro
// (0.675/0.325). Workspaces seats the workspaces copy (left, wider) beside
// the set-inspector / swipe-meter dogfood pair. Changelog is a four-widget
// dashboard: tall release timeline beside latest / breaking / version. Doc
// tile ids match `DOC_PANES`; widget tile ids live in `changelog-widgets.tsx`.
// Leaf id equals tile id.
//
// Storage key and version move together. The page saves and loads the set with
// the library's `createPersistedTilingWorkspaceSet`; a set saved with another
// version loads as "outdated" and the visit starts from this seed.

export const HOME_WORKSPACE_STORAGE_KEY: string =
  "hypr-tiling-home-workspaces-v9";

export const HOME_WORKSPACE_STORAGE_VERSION: number = 9;

export const HOME_HERO_GROUP_ID: string = "home-hero";

export const HOME_WORKSPACE_ID_HOME: string = "ws-home";
export const HOME_WORKSPACE_ID_WORKSPACES: string = "ws-workspaces";
export const HOME_WORKSPACE_ID_CHANGELOG: string = "ws-changelog";

export const HOME_WORKSPACE_NAME_HOME: string = "Home";
export const HOME_WORKSPACE_NAME_WORKSPACES: string = "Workspaces";
export const HOME_WORKSPACE_NAME_CHANGELOG: string = "Changelog";

// Root fractions: left column 0.26 (intro 0.675 / discoverability 0.325 of that
// column), features 0.27 (0.365 of the remaining 0.74), install 0.275
// (0.585 of what remains after features), use cases 0.195. Features gives up
// width to use cases; install keeps its share.
const HOME_LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "home-root",
  axis: "horizontal",
  ratio: 0.26,
  first: {
    kind: "split",
    id: "home-intro-stack",
    axis: "vertical",
    ratio: 0.675,
    first: {
      kind: "group",
      id: HOME_HERO_GROUP_ID,
      activeMemberId: "intro",
      members: [
        { kind: "leaf", id: "intro", tileId: "intro" },
        { kind: "leaf", id: "proof", tileId: "proof" },
        { kind: "leaf", id: "scenarios", tileId: "scenarios" },
      ],
    },
    second: {
      kind: "leaf",
      id: "discoverability",
      tileId: "discoverability",
    },
  },
  second: {
    kind: "split",
    id: "home-features-rest",
    axis: "horizontal",
    ratio: 0.365,
    first: { kind: "leaf", id: "features", tileId: "features" },
    second: {
      kind: "split",
      id: "home-install-uses",
      axis: "horizontal",
      ratio: 0.585,
      first: { kind: "leaf", id: "install", tileId: "install" },
      second: { kind: "leaf", id: "usecases", tileId: "usecases" },
    },
  },
};

const WORKSPACES_LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "workspaces-root",
  axis: "horizontal",
  ratio: 0.62,
  first: { kind: "leaf", id: "workspaces", tileId: "workspaces" },
  second: {
    kind: "split",
    id: "workspaces-dogfood",
    axis: "vertical",
    ratio: 0.62,
    first: { kind: "leaf", id: "set-inspector", tileId: "set-inspector" },
    second: { kind: "leaf", id: "swipe-meter", tileId: "swipe-meter" },
  },
};

const CHANGELOG_LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "changelog-root",
  axis: "horizontal",
  ratio: 0.38,
  first: { kind: "leaf", id: "release-timeline", tileId: "release-timeline" },
  second: {
    kind: "split",
    id: "changelog-right",
    axis: "vertical",
    ratio: 0.42,
    first: { kind: "leaf", id: "latest-release", tileId: "latest-release" },
    second: {
      kind: "split",
      id: "changelog-bottom",
      axis: "horizontal",
      ratio: 0.56,
      first: {
        kind: "leaf",
        id: "breaking-changes",
        tileId: "breaking-changes",
      },
      second: {
        kind: "leaf",
        id: "version-install",
        tileId: "version-install",
      },
    },
  },
};

export function createHomeWorkspaceSet(): TilingWorkspaceSet {
  return {
    activeId: HOME_WORKSPACE_ID_HOME,
    workspaces: [
      {
        id: HOME_WORKSPACE_ID_HOME,
        name: HOME_WORKSPACE_NAME_HOME,
        layout: HOME_LAYOUT,
      },
      {
        id: HOME_WORKSPACE_ID_WORKSPACES,
        name: HOME_WORKSPACE_NAME_WORKSPACES,
        layout: WORKSPACES_LAYOUT,
      },
      {
        id: HOME_WORKSPACE_ID_CHANGELOG,
        name: HOME_WORKSPACE_NAME_CHANGELOG,
        layout: CHANGELOG_LAYOUT,
      },
    ],
  };
}

/** Seed set the homepage resets to. Stable reference for `defaults` / `workspaceDefaults`. */
export const HOME_WORKSPACE_SEED: TilingWorkspaceSet = createHomeWorkspaceSet();

/** The most workspaces the homepage holds: the seed's three and one a visitor adds. */
export const HOME_MAX_WORKSPACES: number = 4;

/**
 * The size a saved set's split sizes are fitted to on load: the four-column
 * grid the seed is tuned for. Fixed, so a phone visit never fits a desktop
 * layout to its own width.
 */
export const HOME_LAYOUT_FIT_SIZE: TilingLayoutContainerSize = {
  containerWidthPx: 1440,
  containerHeightPx: 900,
};

/**
 * How the home page saves its set. A tile the visitor closed stays closed
 * (`orphanTiles: "ignore"`); a saved seat of a tile the page no longer has is
 * removed.
 */
export function createHomeWorkspaceStore(
  tileIds: ReadonlyArray<string>,
  config: TilingLayoutConfig,
  storage?: TilingLayoutStorage,
): PersistedTilingWorkspaceSet {
  return createPersistedTilingWorkspaceSet({
    storageKey: HOME_WORKSPACE_STORAGE_KEY,
    version: HOME_WORKSPACE_STORAGE_VERSION,
    defaults: HOME_WORKSPACE_SEED,
    expectedTileIds: tileIds,
    orphanTiles: "ignore",
    geometry: { config, resolveContainerSize: (): TilingLayoutContainerSize => HOME_LAYOUT_FIT_SIZE },
    storage,
  });
}

export function nextHomeWorkspaceName(
  existing: ReadonlyArray<TilingWorkspace>,
): string {
  return `Workspace ${existing.length + 1}`;
}
