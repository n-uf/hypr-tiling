import { useState, type ReactElement, type ReactNode } from "react";
import {
  TilingRenderer,
  TilingThemeProvider,
  useTilingTheme,
  DEFAULT_TILING_LAYOUT_CONFIG,
  type TilingLayoutNode,
  type TilingTile,
  type TilingRenderTileProps,
} from "@n-uf/hypr-tiling";
import { resolveTilingTheme, type TilingThemeId } from "@n-uf/hypr-tiling/themes";

// Two ways to theme:
//   1. Pick a built-in theme with the `themeId` prop ("neon-terminal" |
//      "clean-flat" | "mosaic"). Switching is live — no remount.
//   2. Give a pane its own per-tile accent via `tile.accent` (one of eight hues).
// Inside a pane you can read the active theme with useTilingTheme() — wrap a
// subtree in TilingThemeProvider to supply it (resolveTilingTheme maps an id to
// the token object).

const tiles: TilingTile[] = [
  { id: "signals", title: "Signals", accent: "emerald" },
  { id: "alerts", title: "Alerts", accent: "rose" },
];

const initialLayout: TilingLayoutNode = {
  kind: "split",
  id: "theme-root",
  axis: "horizontal",
  ratio: 0.55,
  first: { kind: "leaf", id: "signals-pane", tileId: "signals" },
  second: { kind: "leaf", id: "alerts-pane", tileId: "alerts" },
};

// A pane body that reads the live theme id from context.
function ThemedBody({ title }: { title: string }): ReactElement {
  const theme = useTilingTheme();
  return (
    <div style={{ padding: 12, fontSize: 13 }}>
      {title} · theme: {theme.id}
    </div>
  );
}

export function ThemingExample(): ReactElement {
  const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);
  const [themeId, setThemeId] = useState<TilingThemeId>("neon-terminal");

  return (
    <TilingThemeProvider theme={resolveTilingTheme(themeId)}>
      <button type="button" onClick={(): void => setThemeId("clean-flat")}>
        Use clean-flat
      </button>
      <TilingRenderer
        layout={layout}
        tiles={tiles}
        config={DEFAULT_TILING_LAYOUT_CONFIG}
        themeId={themeId}
        onLayoutChange={setLayout}
        onThemeChange={setThemeId}
        renderTile={({ tile }: TilingRenderTileProps): ReactNode => (
          <ThemedBody title={tile.title} />
        )}
      />
    </TilingThemeProvider>
  );
}
