import { useState, type ReactElement } from "react";
import {
  DEFAULT_TILING_LAYOUT_CONFIG,
  TilingRenderer,
  tilingStyleVariables,
  type TilingGroupTabStripTheme,
  type TilingLayoutNode,
  type TilingTile,
} from "@n-uf/hypr-tiling";
import { resolveTilingTheme, type TilingTheme } from "@n-uf/hypr-tiling/themes";

// Your own look, through the three channels the renderer takes:
//   1. a theme: class strings (Tailwind's here) for panes, headers, dividers
//      and focus;
//   2. a strip theme: CSS values for the group and pane tab strips;
//   3. CSS custom properties, typed by tilingStyleVariables, for what the
//      library draws with no pane or tab of yours to borrow from: the swap
//      mark and the workspace swipe's band, name pill and card. Give the pill
//      your active workspace tab's look.
// Make the theme by spreading a built-in one and replacing what you want.

const base: TilingTheme = resolveTilingTheme("clean-flat");

const paper: TilingTheme = {
  ...base,
  id: "paper",
  label: "Paper",
  paneShell: {
    surface: "relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-md border border-stone-300 bg-stone-50",
    bodyText: "min-h-0 flex-1 overflow-auto px-3 py-2 text-[13px] leading-6 text-stone-700",
    subtitleText: "text-stone-500",
    invalidDropRing: "ring-2 ring-red-500/60",
  },
  paneHeader: {
    ...base.paneHeader,
    base: "flex min-h-[36px] shrink-0 items-center justify-between border-b border-stone-200 bg-white px-3",
    focused: "bg-amber-50",
    titleText: "truncate text-[12px] font-semibold text-stone-800",
  },
  divider: {
    ...base.divider,
    visibleInteractive: "bg-stone-200 hover:bg-amber-400",
  },
  resolveFocusFrame: (): string => "border-amber-500",
};

const strip: TilingGroupTabStripTheme = {
  background: "#fafaf9",
  borderColor: "#e7e5e4",
  tabColor: "#78716c",
  tabActiveColor: "#1c1917",
  tabActiveBackground: "#fef3c7",
  accent: "#f59e0b",
  radius: "4px",
};

const look = tilingStyleVariables({
  swapColor: "#f59e0b",
  swipeCardSurface: "#fafaf9",
  swipeCardText: "#44403c",
  swipeChipColor: "#fef3c7",
  swipeChipText: "#1c1917",
});

// No renderTile: the renderer draws each pane with the theme, around
// `tile.content`.
const tiles: TilingTile[] = [
  { id: "a", title: "Draft", content: "The opening paragraph." },
  { id: "b", title: "Sources", content: "Three links." },
];

const initialLayout: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.6,
  first: { kind: "leaf", id: "a", tileId: "a" },
  second: { kind: "leaf", id: "b", tileId: "b" },
};

export function CustomThemeExample(): ReactElement {
  const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);

  return (
    <div style={look}>
      <TilingRenderer
        layout={layout}
        onLayoutChange={setLayout}
        tiles={tiles}
        config={DEFAULT_TILING_LAYOUT_CONFIG}
        theme={paper}
        interaction={{
          grouping: { groupTabStrip: { theme: strip } },
          paneSwitching: { tabStrip: { theme: strip } },
        }}
      />
    </div>
  );
}
