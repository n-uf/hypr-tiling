import { useState, type ReactElement, type ReactNode } from "react";
import {
  TilingRenderer,
  TilingPaneRoot,
  TilingDragHandle,
  TilingPaneBody,
  DEFAULT_TILING_LAYOUT_CONFIG,
  type TilingLayoutNode,
  type TilingTile,
  type TilingRenderTileProps,
} from "@n-uf/hypr-tiling";

// renderTile paints the BODY and chrome of every pane — it's how you render your
// own content. The renderer still owns layout, splits, resize and drag; your job
// is to draw one pane and hand it the pane's wiring. The pane primitives do the
// wiring for you:
//   • TilingPaneRoot is the pane's root: it carries data-leaf-id (the renderer
//     finds the pane by it for the drag, the focus and the measure) and the
//     focus and hover handlers
//   • TilingDragHandle is the drag pickup (the header)
//   • TilingPaneBody renders the body only when the pane shows its content
// Everything else in TilingRenderTileProps (isFocused, isMaximized, the tile
// payload, …) is presentation state you style from.

const tiles: TilingTile[] = [
  { id: "chart", title: "Revenue", content: <strong>$1.2M</strong> },
  { id: "log", title: "Activity", content: <span>3 new events</span> },
];

const initialLayout: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "leaf", id: "a", tileId: "chart" },
  second: { kind: "leaf", id: "b", tileId: "log" },
};

const frame = (focused: boolean) => ({
  display: "flex",
  flexDirection: "column" as const,
  height: "100%",
  border: focused ? "1px solid #fbbf24" : "1px solid #ffffff1a",
  borderRadius: 8,
  background: "#121316",
  overflow: "hidden",
});
const headerStyle = { cursor: "grab", padding: "6px 10px", fontSize: 11, color: "#d6d3d1" };
const bodyStyle = { padding: 10, fontSize: 13, color: "#e7e5e4" };

function Pane(args: TilingRenderTileProps): ReactElement {
  return (
    <TilingPaneRoot pane={args} style={frame(args.isFocused)}>
      <TilingDragHandle pane={args} style={headerStyle}>
        {args.tile.title}
      </TilingDragHandle>
      <TilingPaneBody pane={args} style={bodyStyle}>
        {args.tile.content}
      </TilingPaneBody>
    </TilingPaneRoot>
  );
}

// The same pane wired by hand, for when you need more control than the
// primitives give: any element can be the root, as long as it carries
// data-leaf-id and the handlers. In development the renderer warns once for a
// pane whose root it can't find.
export function RawPane(args: TilingRenderTileProps): ReactElement {
  return (
    <article
      data-leaf-id={args.leafId}
      tabIndex={-1}
      onFocus={args.onFocus}
      onClick={args.onFocus}
      onPointerMove={args.onPointerMove}
      onPointerLeave={args.onPointerLeave}
      style={frame(args.isFocused)}
    >
      <header onPointerDown={args.onHandlePointerDown} style={{ ...headerStyle, touchAction: "none" }}>
        {args.tile.title}
      </header>
      {args.paneBodyRenderMode === "render-content" ? <div style={bodyStyle}>{args.tile.content}</div> : null}
    </article>
  );
}

export function RenderTileExample(): ReactElement {
  const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);
  return (
    <TilingRenderer
      layout={layout}
      tiles={tiles}
      config={DEFAULT_TILING_LAYOUT_CONFIG}
      onLayoutChange={setLayout}
      renderTile={(args: TilingRenderTileProps): ReactNode => <Pane {...args} />}
    />
  );
}
