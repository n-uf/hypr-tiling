import { useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from "react";
import {
  DEFAULT_TILING_LAYOUT_CONFIG,
  TilingRenderer,
  type TilingCommand,
  type TilingCommandHandle,
  type TilingLayoutNode,
  type TilingRenderTileProps,
  type TilingTile,
} from "@n-uf/hypr-tiling";

// Drive the layout from YOUR OWN buttons. Take the renderer's imperative handle
// with a ref, then dispatch typed TilingCommand values — the same command set the
// keyboard and drag layers use. Great for toolbars, context menus, or a
// "reset layout" button. A command targeting a disabled capability is a safe
// no-op, so you never have to guard the happy path.

const tiles: TilingTile[] = [
  { id: "left-tile", title: "Left" },
  { id: "right-tile", title: "Right" },
];

const initialLayout: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "leaf", id: "left", tileId: "left-tile" },
  second: { kind: "leaf", id: "right", tileId: "right-tile" },
};

const containerStyle: CSSProperties = { display: "flex", flexDirection: "column", gap: 8, height: "100%" };
const renderPane = ({ tile }: TilingRenderTileProps): ReactNode => (
  <div style={{ padding: 12, fontSize: 13 }}>{tile.title}</div>
);

export function CommandsExample(): ReactElement {
  const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);
  const commands = useRef<TilingCommandHandle>(null);
  const run = (command: TilingCommand): void => commands.current?.dispatch(command);

  return (
    <div style={containerStyle}>
      <div style={{ display: "flex", gap: 6 }}>
        <button type="button" onClick={(): void => run({ kind: "set-split-ratio", splitId: "root", ratio: 0.7 })}>
          Widen left
        </button>
        <button type="button" onClick={(): void => run({ kind: "toggle-split-axis", splitId: "root" })}>
          Flip axis
        </button>
        <button type="button" onClick={(): void => run({ kind: "group-leaves", leafIds: ["left", "right"] })}>
          Group both
        </button>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <TilingRenderer
          ref={commands}
          layout={layout}
          tiles={tiles}
          config={DEFAULT_TILING_LAYOUT_CONFIG}
          onLayoutChange={setLayout}
          renderTile={renderPane}
        />
      </div>
    </div>
  );
}
