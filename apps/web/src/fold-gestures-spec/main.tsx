import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  TilingRenderer,
  type TilingInteractionCapabilities,
  type TilingLayoutConfig,
  type TilingLayoutNode,
  type TilingLeafNode,
  type TilingRenderTileProps,
  type TilingTile,
  type TilingWorkspaceSet,
} from "@n-uf/hypr-tiling";
import {
  TilingWorkspaceSwipeScope,
  useWorkspaceSwipe,
  type TilingWorkspaceSwipeSnapshot,
} from "@n-uf/hypr-tiling/workspaces";
import "../index.css";

/**
 * Dev-only scene for scripts/fold-gestures-spec.mjs (see fold-gestures-spec.html), also the page to try a fold gesture
 * on: two workspaces, `one` folding to three places at a phone's width (`a`, then `b` over `e`, then `c`). Each pane
 * has a body that scrolls down (`[data-scroller="body"]`), a block that scrolls sideways (`[data-scroller="wide"]`), a
 * line of text and an input. The query sets the options:
 * - `wheel=0`: `folds.wheelSwipe` off (on otherwise);
 * - `modifier=meta|alt|shift`: the key a trackpad swipe needs;
 * - `idle=<ms>`: how long a trackpad run rests before it ends (`swipe.wheelIdleMs`; the spec takes it longer, so a busy
 *   laptop's late samples don't cut a run in two);
 * - `drag=0`: a finger moves no pane (`touchDrag` off);
 * - `tabs=1`: the first place is a tab group of `a`, `f` and `g`;
 * - `full=1`: the whole window instead of a 390 × 844 frame.
 */

interface GestureSpec {
  ready: boolean;
  focused: string | null;
  workspace: string;
  layoutChanges: number;
  /** The active workspace's tiles, in the order of its tree. */
  order: string;
  /** The workspace swipe's phases, each with the side it heads to. */
  phases: string[];
}

declare global {
  interface Window {
    __gestureSpec: GestureSpec;
  }
}

const query: URLSearchParams = new URLSearchParams(window.location.search);
const modifier: string | null = query.get("modifier");
const full: boolean = query.get("full") === "1";
const idle: string | null = query.get("idle");
const tabs: boolean = query.get("tabs") === "1";

const CONFIG: TilingLayoutConfig = {
  gapPx: 8,
  minPaneSizePx: 120,
  handleSizePx: 4,
  fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 },
};

const INTERACTION: TilingInteractionCapabilities = {
  swipe: {
    modifier: modifier === "meta" || modifier === "alt" || modifier === "shift" ? modifier : null,
    ...(idle != null ? { wheelIdleMs: Number(idle) } : {}),
  },
  folds: { wheelSwipe: query.get("wheel") !== "0" },
  touchDrag: { enable: query.get("drag") !== "0" },
  maximize: { titleBarDoubleClick: true },
  grouping: { swipeTabs: true },
  workspaces: { switch: { wheelSwipe: true, touchSwipe: true, transition: "slide" } },
};

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const ONE: TilingLayoutNode = {
  kind: "split",
  id: "left",
  axis: "horizontal",
  ratio: 0.34,
  first: tabs ? { kind: "group", id: "g", activeMemberId: "a", members: [leaf("a"), leaf("f"), leaf("g")] } : leaf("a"),
  second: {
    kind: "split",
    id: "right",
    axis: "horizontal",
    ratio: 0.5,
    first: { kind: "split", id: "stack", axis: "vertical", ratio: 0.5, first: leaf("b"), second: leaf("e") },
    second: leaf("c"),
  },
};

const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c", "d", "e", "f", "g"].map((id: string): TilingTile => ({ id, title: `Pane ${id}` }));
const LINES: ReadonlyArray<string> = Array.from({ length: 60 }, (_: unknown, i: number): string => `${i + 1}. A line of plain text to read, scroll and select.`);
const WIDE: string = Array.from({ length: 60 }, (_: unknown, i: number): string => `col${i}`).join("  ");

window.__gestureSpec = { ready: false, focused: null, workspace: "one", layoutChanges: 0, order: "", phases: [] };

function orderOf(node: TilingLayoutNode): string {
  if (node.kind === "leaf") return node.tileId;
  return node.kind === "group" ? node.members.map(orderOf).join("") : orderOf(node.first) + orderOf(node.second);
}

function Pane({ tile, onFocus, groupDropTargetRef, onHandlePointerDown, isTouchRearrangeEnabled, isMaximized }: TilingRenderTileProps): React.ReactElement {
  const id: string = tile.id;
  return (
    <article
      data-pane={id}
      data-maximized={isMaximized ? "" : undefined}
      tabIndex={-1}
      onFocus={onFocus}
      className="flex h-full w-full flex-col overflow-hidden rounded-lg border border-white/15 bg-[#151a22] text-[13px] leading-6 text-slate-200"
    >
      <header
        ref={groupDropTargetRef}
        onPointerDown={onHandlePointerDown}
        data-handle={id}
        className="cursor-grab select-none px-3 py-2 font-semibold"
        style={{ touchAction: isTouchRearrangeEnabled === true ? "pinch-zoom" : "manipulation" }}
      >
        {tile.title}
      </header>
      <div data-scroller="body" className="min-h-0 flex-1 overflow-y-auto px-3">
        <input data-input={id} aria-label={`Input in pane ${id}`} defaultValue={`typed in ${id}`} className="mb-2 w-full bg-black/40 px-2" />
        <pre data-scroller="wide" className="mb-2 overflow-x-auto bg-black/40 p-2">
          {WIDE}
        </pre>
        {LINES.map((line: string, i: number): React.ReactElement => (
          <p key={line} data-line={i}>
            {line}
          </p>
        ))}
      </div>
    </article>
  );
}

/** Logs each phase the workspace swipe goes through, for a check that fails to say where it stopped. */
function SwipeLog(): null {
  const swipe: TilingWorkspaceSwipeSnapshot = useWorkspaceSwipe();
  React.useEffect((): void => {
    const last: string | undefined = window.__gestureSpec.phases.at(-1);
    const now: string = `${swipe.phase}:${swipe.target ?? "none"}`;
    if (last !== now) window.__gestureSpec.phases.push(now);
  }, [swipe]);
  return null;
}

function Scene(): React.ReactElement {
  const [set, setSet] = React.useState<TilingWorkspaceSet>({
    workspaces: [
      { id: "one", name: "One", layout: ONE },
      { id: "two", name: "Two", layout: leaf("d") },
    ],
    activeId: "one",
  });
  const [focused, setFocused] = React.useState<string | null>("a");
  React.useEffect((): void => {
    const layout: TilingLayoutNode | null = set.workspaces.find((workspace): boolean => workspace.id === set.activeId)?.layout ?? null;
    Object.assign(window.__gestureSpec, { ready: true, focused, workspace: set.activeId, order: layout == null ? "" : orderOf(layout) });
  }, [focused, set]);
  return (
    <div className="flex h-full items-center justify-center gap-10">
      <div className={full ? "h-full w-full" : "h-full max-h-[844px] w-full max-w-[390px]"} data-frame="">
        <TilingRenderer
          workspaces={set}
          onWorkspacesChange={(next: TilingWorkspaceSet): void => {
            window.__gestureSpec.layoutChanges += 1;
            setSet(next);
          }}
          tiles={TILES}
          config={CONFIG}
          focusedLeafId={focused}
          onFocusedLeafChange={setFocused}
          interaction={INTERACTION}
          renderTile={(args: TilingRenderTileProps): React.ReactNode => <Pane {...args} />}
        />
      </div>
      {full ? null : (
        <p data-note="" className="hidden max-w-xs text-sm leading-6 text-slate-300 lg:block">
          Workspace {set.activeId}, pane {focused ?? "none"}. Swipe sideways on the trackpad over the frame: each swipe
          opens the next folded pane, and past the last one the next workspace.
          {modifier != null ? ` Hold ${modifier === "meta" ? "Cmd" : modifier} while you swipe.` : ""}
        </p>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <TilingWorkspaceSwipeScope>
    <SwipeLog />
    <Scene />
  </TilingWorkspaceSwipeScope>,
);
