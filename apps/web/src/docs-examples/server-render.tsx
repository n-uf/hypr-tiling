import { useEffect, useState, useSyncExternalStore, type ReactElement, type ReactNode } from "react";
import {
  DEFAULT_TILING_LAYOUT_CONFIG,
  TilingRenderer,
  type TilingLayoutNode,
  type TilingRenderTileProps,
  type TilingTile,
} from "@n-uf/hypr-tiling";

// A server-rendered page needs no paneIdentity prop. The default, "auto",
// renders each pane's body in its slot on the server and while hydrating, so
// the HTML carries the content and hydration matches it. Inside the hydration
// commit, before paint and before any input, it switches to stable identity,
// so from then on a drag keeps a pane's state.
//
// The cost: each pane mounts twice at load. Its effects run twice, and what a
// visitor did inside a pane before the script loaded (a scroll offset, typed
// text, a selection) is lost at the switch. Keyboard focus inside a pane is
// kept. A pane that must not do its work twice waits for the second mount:
// the hook below reads false in the server-rendered mount and true in the one
// that stays.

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

const noChange = (): (() => void) => (): void => {};
function useHydrated(): boolean {
  return useSyncExternalStore(noChange, (): boolean => true, (): boolean => false);
}

function Pane({ tileId }: { tileId: string }): ReactElement {
  const hydrated: boolean = useHydrated();
  const [loads, setLoads] = useState<number>(0);
  useEffect((): void => {
    if (!hydrated) {
      return; // the server-rendered mount: the one that goes at the switch
    }
    // Load once, in the mount that stays (a fetch, a subscription, an iframe).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- stands in for the result of a load
    setLoads((count: number): number => count + 1);
  }, [hydrated]);
  return (
    <div style={{ padding: 12, fontSize: 13 }}>
      {bodies[tileId]}
      <div style={{ opacity: 0.6 }}>loaded {loads} time(s)</div>
    </div>
  );
}

export function ServerRenderExample(): ReactElement {
  const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);
  return (
    <TilingRenderer
      layout={layout}
      onLayoutChange={setLayout}
      tiles={tiles}
      config={DEFAULT_TILING_LAYOUT_CONFIG}
      renderTile={({ tile }: TilingRenderTileProps): ReactNode => <Pane tileId={tile.id} />}
    />
  );
}
