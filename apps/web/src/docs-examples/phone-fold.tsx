import { useState, useSyncExternalStore, type ReactElement, type ReactNode } from "react";
import {
  TilingRenderer,
  type TilingLayoutConfig,
  type TilingLayoutNode,
  type TilingRenderTileProps,
  type TilingTile,
} from "@n-uf/hypr-tiling";

// One layout at every width. With `fold`, a split that can't give both
// sides their minimum folds: the side with focus stays open and the other
// becomes a thin spine on its edge (tap or swipe it to open it). Folds come
// from the container size and focus only; the layout you store never changes.
// The breakpoint, the gutters and the minimums are yours: tune them to your
// content.

const tiles: TilingTile[] = [
  { id: "list", title: "List" },
  { id: "detail", title: "Detail" },
  { id: "log", title: "Log" },
];

const initialLayout: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.35,
  first: { kind: "leaf", id: "list", tileId: "list" },
  second: {
    kind: "split",
    id: "right",
    axis: "vertical",
    ratio: 0.7,
    first: { kind: "leaf", id: "detail", tileId: "detail" },
    second: { kind: "leaf", id: "log", tileId: "log" },
  },
};

const DESKTOP: TilingLayoutConfig = {
  gapPx: 12,
  handleSizePx: 6,
  minPaneSizePx: 180,
  fold: { minPanePx: 180, spineSizePx: 20 },
};

// On a phone: thin gutters (on a coarse pointer a divider thinner than 32 px
// gets a 32 px hit area, so a finger can still grab it), a wider floor side by
// side so an open pane stays readable, and a thinner spine.
const PHONE: TilingLayoutConfig = {
  ...DESKTOP,
  gapPx: 2,
  handleSizePx: 2,
  fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 },
};

const PHONE_QUERY: string = "(max-width: 640px)";

function useIsPhone(): boolean {
  return useSyncExternalStore(
    (onChange: () => void): (() => void) => {
      const query: MediaQueryList = window.matchMedia(PHONE_QUERY);
      query.addEventListener("change", onChange);
      return (): void => query.removeEventListener("change", onChange);
    },
    (): boolean => window.matchMedia(PHONE_QUERY).matches,
    // A server render can't measure the screen: it lays out the desktop
    // config, and the page folds once it hydrates.
    (): boolean => false,
  );
}

export function PhoneFoldExample(): ReactElement {
  const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);
  const isPhone: boolean = useIsPhone();

  return (
    <TilingRenderer
      layout={layout}
      onLayoutChange={setLayout}
      tiles={tiles}
      config={isPhone ? PHONE : DESKTOP}
      // Dragging panes into tab groups needs room a phone doesn't have.
      interaction={{ grouping: { enable: !isPhone } }}
      renderTile={({ tile }: TilingRenderTileProps): ReactNode => (
        <div style={{ padding: 12, fontSize: 13 }}>{tile.title}</div>
      )}
    />
  );
}
