import { useState, type ReactElement, type ReactNode } from "react";
import {
  DEFAULT_TILING_LAYOUT_CONFIG,
  TilingRenderer,
  type TilingRenderTileProps,
  type TilingTile,
} from "@n-uf/hypr-tiling";
import {
  createPersistedTilingWorkspaceSet,
  type TilingWorkspace,
  type TilingWorkspaceSet,
} from "@n-uf/hypr-tiling/engine";
import { useTilingWorkspaceSetController } from "@n-uf/hypr-tiling/workspaces";

// A workspace set is plain JSON too. createPersistedTilingWorkspaceSet loads
// it once and saves every commit. load() never throws and never writes: it
// returns the saved set (repaired when needed, with the reasons), or your
// defaults when nothing usable is saved. The controller saves the last edit
// when the page is hidden or closed, so there is no listener to add.

const tiles: TilingTile[] = [
  { id: "editor", title: "Editor" },
  { id: "terminal", title: "Terminal" },
  { id: "metrics", title: "Metrics" },
];

const defaults: TilingWorkspaceSet = {
  activeId: "code",
  workspaces: [
    {
      id: "code",
      name: "Code",
      layout: {
        kind: "split",
        id: "code-root",
        axis: "horizontal",
        ratio: 0.6,
        first: { kind: "leaf", id: "editor-pane", tileId: "editor" },
        second: { kind: "leaf", id: "terminal-pane", tileId: "terminal" },
      },
    },
    { id: "ops", name: "Ops", layout: { kind: "leaf", id: "metrics-pane", tileId: "metrics" } },
  ],
};

// Your key and version; bump the version when an old saved set should not
// come back. "ignore": a tile someone closed stays closed.
const saved = createPersistedTilingWorkspaceSet({
  storageKey: "my-app.workspaces",
  version: 1,
  defaults,
  expectedTileIds: tiles.map((tile: TilingTile): string => tile.id),
  orphanTiles: "ignore",
});

export function SaveRestoreSetExample(): ReactElement {
  // A client-only app loads on the first render. A server-rendered one starts
  // from `defaults` and loads in an effect, so the first render matches the HTML.
  const [set, setSet] = useState<TilingWorkspaceSet>(() => saved.load().set);
  const controller = useTilingWorkspaceSetController({
    value: set,
    onCommit: (next: TilingWorkspaceSet): void => {
      setSet(next);
      saved.commit(next);
    },
    nextWorkspaceName: (existing: ReadonlyArray<TilingWorkspace>): string =>
      `Workspace ${existing.length + 1}`,
    defaults,
  });

  return (
    <TilingRenderer
      workspaces={controller.set}
      onWorkspacesChange={controller.onWorkspacesChange}
      tiles={tiles}
      config={DEFAULT_TILING_LAYOUT_CONFIG}
      renderTile={({ tile }: TilingRenderTileProps): ReactNode => (
        <div style={{ padding: 12, fontSize: 13 }}>{tile.title}</div>
      )}
    />
  );
}
