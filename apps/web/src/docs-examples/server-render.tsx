import { useState, useSyncExternalStore, type ReactElement, type ReactNode } from "react";
import {
  DEFAULT_TILING_LAYOUT_CONFIG,
  TilingRenderer,
  type TilingLayoutNode,
  type TilingPaneIdentityMode,
  type TilingRenderTileProps,
  type TilingTile,
} from "@n-uf/hypr-tiling";

// A server-rendered page. "auto", the default, renders each pane's body in
// its slot while the renderer hydrates server markup, so the HTML carries the
// content and hydration matches it ("slot" mode). "stable" keeps one instance
// per tile through every layout change (a drag keeps a pane's state), but its
// HTML carries empty slots. So render "auto" on the server and while
// hydrating, and "stable" from the render right after hydration: at the switch
// each pane mounts once more, before the first input.

const tiles: TilingTile[] = [
  { id: "doc", title: "Document" },
  { id: "outline", title: "Outline" },
];

const bodies: Record<string, string> = {
  doc: "The first chapter starts here.",
  outline: "1. Introduction",
};

const initialLayout: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.7,
  first: { kind: "leaf", id: "doc", tileId: "doc" },
  second: { kind: "leaf", id: "outline", tileId: "outline" },
};

// False on the server and while hydrating, true from the next render on (and
// at once on a page that was never server-rendered).
const noChange = (): (() => void) => (): void => {};
function useHydrated(): boolean {
  return useSyncExternalStore(noChange, (): boolean => true, (): boolean => false);
}

export function ServerRenderExample(): ReactElement {
  const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);
  const identity: TilingPaneIdentityMode = useHydrated() ? "stable" : "auto";

  return (
    <TilingRenderer
      layout={layout}
      onLayoutChange={setLayout}
      tiles={tiles}
      config={DEFAULT_TILING_LAYOUT_CONFIG}
      paneIdentity={identity}
      renderTile={({ tile }: TilingRenderTileProps): ReactNode => (
        <div style={{ padding: 12, fontSize: 13 }}>{bodies[tile.id]}</div>
      )}
    />
  );
}
