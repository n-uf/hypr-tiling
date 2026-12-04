import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  DEFAULT_TILING_LAYOUT_CONFIG,
  TilingRenderer,
  type TilingDragPreview,
  type TilingLayoutNode,
  type TilingRenderTileProps,
  type TilingTile,
  type TilingWorkspaceSet,
} from "@n-uf/hypr-tiling";
import "../index.css";
import { useLatestRef } from "../use-latest-ref";

/**
 * Dev-only scroll move spec scene (see scroll-move-spec.html and scripts/scroll-move-spec.mjs): a workspace set
 * (`main` and `ops`, panes of inactive workspaces kept mounted) whose panes scroll. Each pane has a scrolling body
 * (`[data-scroller="body"]`), a nested block that scrolls both ways (`[data-scroller="nested"]`) and an input. Pane
 * `c`'s body is `scroll-behavior: smooth`. Pane `b` follows its bottom: on every `__scrollLab.follow()` it scrolls its
 * body to the end in a layout effect, in the same commit as the layout change passed with it. Each pane also holds a
 * small iframe: `window.__frameLoads` counts its `load` events and `window.__paneMounts` its mounts.
 */

const LINES: ReadonlyArray<string> = Array.from(
  { length: 80 },
  (_: unknown, index: number): string => `${String(index + 1).padStart(2, "0")} The quick brown fox jumps over the lazy dog.`,
);
const WIDE: string = Array.from({ length: 40 }, (_: unknown, index: number): string => `${index}`.padStart(4, "·")).join(" ");

const TILES: ReadonlyArray<TilingTile> = [
  { id: "a", title: "alpha" },
  { id: "b", title: "bravo (follows its bottom)" },
  { id: "c", title: "charlie (smooth)" },
  { id: "d", title: "delta (ops)" },
];

const leaf = (id: string, tileId: string): TilingLayoutNode => ({ kind: "leaf", id, tileId });

const MAIN: TilingLayoutNode = {
  kind: "split",
  id: "main-root",
  axis: "horizontal",
  ratio: 0.5,
  first: leaf("leaf-a", "a"),
  second: { kind: "split", id: "main-right", axis: "vertical", ratio: 0.5, first: leaf("leaf-b", "b"), second: leaf("leaf-c", "c") },
};
const OPS: TilingLayoutNode = leaf("leaf-d", "d");

interface ScrollLab {
  readonly ready: boolean;
  set(): TilingWorkspaceSet;
  /** Replace the active workspace's layout. */
  setLayout(next: TilingLayoutNode): void;
  activate(workspaceId: string): void;
  /** Pane `b` scrolls itself to its end in a layout effect, in the commit that applies `next` (if given). */
  follow(next?: TilingLayoutNode): void;
  /** Maximize a leaf (controlled), or restore with `null`. */
  maximize(leafId: string | null): void;
  /** The drop preview drags use ("indicator" by default here). */
  setDragPreview(preview: TilingDragPreview): void;
  /** `interaction.maximize.keepGroupTabStrip` (`true` by default). */
  setKeepGroupTabStrip(keep: boolean): void;
}

declare global {
  interface Window {
    __scrollLab?: ScrollLab;
    /** Per tile: how many times its pane mounted, and how many `load` events its iframe fired. */
    __paneMounts?: Record<string, number>;
    __frameLoads?: Record<string, number>;
  }
}

function count(record: "__paneMounts" | "__frameLoads", id: string): void {
  const counts: Record<string, number> = (window[record] ??= {});
  counts[id] = (counts[id] ?? 0) + 1;
}

const FollowContext = React.createContext<number>(0);

function Pane(args: TilingRenderTileProps): React.ReactElement {
  const { groupDropTargetRef } = args;
  const id: string = args.tile.id;
  const follow: number = React.useContext(FollowContext);
  const bodyRef = React.useRef<HTMLDivElement | null>(null);
  React.useLayoutEffect((): void => {
    const body: HTMLDivElement | null = bodyRef.current;
    if (id === "b" && follow > 0 && body != null) body.scrollTop = body.scrollHeight;
  }, [id, follow]);
  React.useEffect((): void => {
    count("__paneMounts", id);
  }, [id]);
  return (
    <article
      data-leaf-id={args.leafId}
      data-pane={id}
      // A pane root takes focus (as `TilingPaneRoot` does), so the renderer can hand it focus.
      tabIndex={-1}
      onFocus={args.onFocus}
      style={{
        boxSizing: "border-box",
        height: "100%",
        width: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        borderRadius: 10,
        border: "1px solid rgba(255,255,255,0.14)",
        background: "#151a22",
        color: "#e2e8f0",
        font: "13px/1.5 ui-sans-serif, system-ui, sans-serif",
      }}
    >
      <header
        ref={groupDropTargetRef}
        onPointerDown={args.onHandlePointerDown}
        data-handle={id}
        style={{ padding: "8px 12px", fontWeight: 600, touchAction: "none", cursor: "grab", userSelect: "none" }}
      >
        {args.tile.title}
      </header>
      <div
        ref={bodyRef}
        data-scroller="body"
        style={{ flex: 1, minHeight: 0, overflow: "auto", padding: "0 12px", scrollBehavior: id === "c" ? "smooth" : "auto" }}
      >
        <input data-input={id} defaultValue={`typed in ${id}`} style={{ margin: "6px 0" }} />
        <iframe
          data-frame={id}
          title={`frame ${id}`}
          srcDoc={`<p style="margin:0;font:12px sans-serif;color:#94a3b8">frame ${id}</p>`}
          onLoad={(): void => count("__frameLoads", id)}
          style={{ display: "block", height: 28, width: "100%", border: 0 }}
        />
        <pre data-scroller="nested" style={{ height: 90, overflow: "auto", margin: "6px 0", background: "#0c0f14" }}>
          {LINES.slice(0, 30).map((line: string): string => `${line} ${WIDE}`).join("\n")}
        </pre>
        {LINES.map((line: string): React.ReactElement => (
          <p key={line} style={{ margin: "0 0 4px" }}>
            {line}
          </p>
        ))}
      </div>
    </article>
  );
}

function setLayoutOf(set: TilingWorkspaceSet, layout: TilingLayoutNode): TilingWorkspaceSet {
  return {
    ...set,
    workspaces: set.workspaces.map((workspace) => (workspace.id === set.activeId ? { ...workspace, layout } : workspace)),
  };
}

function ScrollScene(): React.ReactElement {
  const [set, setSet] = React.useState<TilingWorkspaceSet>({
    workspaces: [
      { id: "main", name: "Main", layout: MAIN },
      { id: "ops", name: "Ops", layout: OPS },
    ],
    activeId: "main",
  });
  const [follow, setFollow] = React.useState<number>(0);
  const [maximizedLeafId, setMaximizedLeafId] = React.useState<string | null>(null);
  const [dragPreview, setDragPreview] = React.useState<TilingDragPreview>("indicator");
  const [keepGroupTabStrip, setKeepGroupTabStrip] = React.useState<boolean>(true);
  // Only the non-default strip setting is passed: every other case renders with no `interaction` prop.
  const interaction = React.useMemo(
    () => (keepGroupTabStrip ? undefined : { maximize: { keepGroupTabStrip: false } }),
    [keepGroupTabStrip],
  );
  const setRef = useLatestRef<TilingWorkspaceSet>(set);

  React.useEffect((): void => {
    window.__scrollLab = {
      ready: true,
      set: (): TilingWorkspaceSet => setRef.current,
      setLayout: (next: TilingLayoutNode): void => setSet((current) => setLayoutOf(current, next)),
      activate: (workspaceId: string): void => setSet((current) => ({ ...current, activeId: workspaceId })),
      follow: (next?: TilingLayoutNode): void => {
        setFollow((count: number): number => count + 1);
        if (next != null) setSet((current) => setLayoutOf(current, next));
      },
      maximize: (leafId: string | null): void => setMaximizedLeafId(leafId),
      setDragPreview: (preview: TilingDragPreview): void => setDragPreview(preview),
      setKeepGroupTabStrip: (keep: boolean): void => setKeepGroupTabStrip(keep),
    };
  }, [setRef]);

  return (
    <div style={{ height: "100%", padding: 16, boxSizing: "border-box" }}>
      <FollowContext.Provider value={follow}>
        <TilingRenderer
          workspaces={set}
          onWorkspacesChange={setSet}
          inactiveWorkspaces="keep-mounted"
          tiles={TILES}
          config={DEFAULT_TILING_LAYOUT_CONFIG}
          dragPreview={dragPreview}
          interaction={interaction}
          maximizedLeafId={maximizedLeafId}
          onMaximizedLeafChange={setMaximizedLeafId}
          renderTile={(args: TilingRenderTileProps): React.ReactNode => <Pane {...args} />}
        />
      </FollowContext.Provider>
    </div>
  );
}

const container: HTMLElement | null = document.getElementById("root");
if (container != null) {
  createRoot(container).render(<ScrollScene />);
}
