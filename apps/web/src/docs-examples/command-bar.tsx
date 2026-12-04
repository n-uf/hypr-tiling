import {
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  TilingRenderer,
  DEFAULT_TILING_LAYOUT_CONFIG,
  type TilingCommand,
  type TilingCommandHandle,
  type TilingLayoutNode,
  type TilingTile,
  type TilingRenderTileProps,
} from "@n-uf/hypr-tiling";

// ADVANCED: build your own command bar / keyboard shortcuts. The handle's
// canRun(command) says whether dispatching it now would change anything: the
// same router dispatch runs, so it covers the capabilities AND the layout's
// state (no neighbour, nothing maximized, a folded layout). subscribe/version
// tell the bar when to ask again. Use it to disable dead buttons and to keep a
// key browser-graceful: preventDefault only when the command runs.

interface BarEntry {
  readonly label: string;
  readonly key: string;
  readonly command: TilingCommand;
}

const ENTRIES: ReadonlyArray<BarEntry> = [
  { label: "Next pane", key: "]", command: { kind: "focus-cycle", direction: "next" } },
  { label: "Maximize", key: "m", command: { kind: "maximize" } },
  { label: "Restore", key: "r", command: { kind: "restore" } },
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

  // Re-render whenever an answer may have changed (-1 until the renderer mounts).
  const subscribe = useCallback(
    (onChange: () => void) => handle.current?.subscribe(onChange) ?? (() => undefined),
    [],
  );
  const version: number = useSyncExternalStore(
    subscribe,
    () => handle.current?.version() ?? -1,
    () => -1,
  );
  const canRun = (command: TilingCommand): boolean =>
    version >= 0 && (handle.current?.canRun(command) ?? false);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const match = ENTRIES.find((entry): boolean => entry.key === event.key);
    // Leave the key to the browser when the command would do nothing.
    if (match != null && canRun(match.command)) {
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
        {/* eslint-disable-next-line react-hooks/refs -- canRun asks the handle, an external store; `version` re-renders when an answer changes */}
        {ENTRIES.map((entry): ReactElement => (
          <button
            key={entry.label}
            type="button"
            title={`shortcut: ${entry.key}`}
            disabled={!canRun(entry.command)}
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
