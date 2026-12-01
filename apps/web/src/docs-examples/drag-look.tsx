import { useState, type ReactElement, type ReactNode } from "react";
import {
  DEFAULT_TILING_LAYOUT_CONFIG,
  TilingRenderer,
  heldLookForPreview,
  type TilingDragPreview,
  type TilingHeldLook,
  type TilingLayoutNode,
  type TilingRenderTileProps,
  type TilingTile,
} from "@n-uf/hypr-tiling";

// Two choices about a drag. `dragPreview` is where the layout shows the drop:
// "snap" moves the other panes out of the way as you drag, "indicator" draws
// a box where the pane will land. `heldLook` is how the pane under the pointer
// looks. heldLookForPreview gives the look a preview can show: a faded pane
// shows the drop box under it, and "snap" draws none, so under "snap" the
// fade falls back to "auto".

const tiles: TilingTile[] = [
  { id: "a", title: "Chart" },
  { id: "b", title: "Table" },
  { id: "c", title: "Notes" },
];

const initialLayout: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "leaf", id: "a", tileId: "a" },
  second: {
    kind: "split",
    id: "right",
    axis: "vertical",
    ratio: 0.5,
    first: { kind: "leaf", id: "b", tileId: "b" },
    second: { kind: "leaf", id: "c", tileId: "c" },
  },
};

const PREVIEWS: ReadonlyArray<TilingDragPreview> = ["snap", "indicator"];
const LOOKS: ReadonlyArray<TilingHeldLook> = ["auto", "title-bar", "thumbnail", "fade", "none"];

export function DragLookExample(): ReactElement {
  const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);
  const [preview, setPreview] = useState<TilingDragPreview>("snap");
  const [look, setLook] = useState<TilingHeldLook>("auto");

  return (
    <>
      <select value={preview} onChange={(event) => setPreview(event.target.value as TilingDragPreview)}>
        {PREVIEWS.map((value) => <option key={value}>{value}</option>)}
      </select>
      <select value={look} onChange={(event) => setLook(event.target.value as TilingHeldLook)}>
        {LOOKS.map((value) => <option key={value}>{value}</option>)}
      </select>
      <TilingRenderer
        layout={layout}
        onLayoutChange={setLayout}
        tiles={tiles}
        config={DEFAULT_TILING_LAYOUT_CONFIG}
        dragPreview={preview}
        heldLook={heldLookForPreview(look, preview)}
        renderTile={({ tile }: TilingRenderTileProps): ReactNode => (
          <div style={{ padding: 12, fontSize: 13 }}>{tile.title}</div>
        )}
      />
    </>
  );
}
