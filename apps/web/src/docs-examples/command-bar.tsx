import { useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import {
  TilingRenderer,
  resolveCommandGates,
  resolveInteractionCapabilities,
  isCommandEnabled,
  DEFAULT_TILING_LAYOUT_CONFIG,
  type TilingCommand,
  type TilingCommandGates,
  type TilingCommandHandle,
  type TilingLayoutNode,
  type TilingTile,
  type TilingRenderTileProps,
} from "@n-uf/hypr-tiling";

// ADVANCED: build your own command bar / keyboard shortcuts. resolveCommandGates
// gives the gates the renderer itself checks before every dispatch, from your
// resolved capabilities and the renderer's mode; isCommandEnabled then says
// whether the capabilities allow a command. Use it to hide dead buttons and to
// keep a keyboard binding browser-graceful (only preventDefault when the command
// runs). Gates are necessary, not sufficient: the layout's state can still make
// a command a no-op (no neighbour, nothing maximized).

// This bar sits beside a single-layout renderer (a `layout` prop, no workspace set).
const gates: TilingCommandGates = resolveCommandGates(
  resolveInteractionCapabilities(undefined),
  "single-layout",
);

interface BarEntry {
  readonly label: string;
  readonly key: string;
  readonly command: TilingCommand;
}

const ENTRIES: ReadonlyArray<BarEntry> = [
  { label: "Next pane", key: "]", command: { kind: "focus-cycle", direction: "next" } },
  { label: "Maximize", key: "m", command: { kind: "toggle-maximize" } },
  { label: "Master layout", key: "l", command: { kind: "cycle-layout-mode" } },
];

const tiles: TilingTile[] = [
  { id: "a", title: "One" },
  { id: "b", title: "Two" },
];

const initialLayout: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "leaf", id: "l", tileId: "a" },
  second: { kind: "leaf", id: "r", tileId: "b" },
};

export function CommandBarExample(): ReactElement {
  const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);
  const handle = useRef<TilingCommandHandle>(null);

  // Only surface commands that are actually enabled right now.
  const available: ReadonlyArray<BarEntry> = ENTRIES.filter((entry): boolean =>
    isCommandEnabled(entry.command, gates),
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const match = available.find((entry): boolean => entry.key === event.key);
    if (match != null) {
      event.preventDefault();
      handle.current?.dispatch(match.command);
    }
  };

  return (
    <div
      onKeyDown={onKeyDown}
      tabIndex={0}
      style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%", outline: "none" }}
    >
      <div style={{ display: "flex", gap: 6 }}>
        {available.map((entry): ReactElement => (
          <button
            key={entry.label}
            type="button"
            title={`shortcut: ${entry.key}`}
            onClick={(): void => handle.current?.dispatch(entry.command)}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <TilingRenderer
          ref={handle}
          layout={layout}
          tiles={tiles}
          config={DEFAULT_TILING_LAYOUT_CONFIG}
          onLayoutChange={setLayout}
          renderTile={({ tile }: TilingRenderTileProps): ReactNode => (
            <div style={{ padding: 12, fontSize: 13 }}>{tile.title}</div>
          )}
        />
      </div>
    </div>
  );
}
