/**
 * @jest-environment jsdom
 *
 * A controlled focus or maximize the renderer cannot draw is stale: never drawn, reported once (before paint) through
 * its change callback, and an echo host (one that applies every report) sees what an uncontrolled host sees. A
 * controlled `null` is a value. A focus is stale when it names no pane on screen (a group shows one member; a maximize
 * can show a hidden one); a maximize when it names no leaf of the tree.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { createSwipeFacts } from "../react/use-workspace-swipe";
import { removeLeafTile } from "../engine/state";
import { resetWorkspaceLayout, type TilingWorkspaceSet } from "../engine/workspace-set";
import type {
  TilingCommandHandle,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingRenderTileProps,
  TilingSplitNode,
  TilingTile,
} from "../engine/types";
import { seeded } from "./golden/cases";

beforeAll((): void => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof scope.ResizeObserver === "undefined") {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});

afterEach((): void => {
  cleanup();
});

const leaf = (id: string, tileId: string = id): TilingLeafNode => ({ kind: "leaf", id, tileId });
const split = (
  id: string,
  axis: "horizontal" | "vertical",
  first: TilingLayoutNode,
  second: TilingLayoutNode,
  ratio: number = 0.5,
): TilingSplitNode => ({ kind: "split", id, axis, ratio, first, second });
const group = (id: string, activeMemberId: string, members: TilingLeafNode[]): TilingGroupNode => ({
  kind: "group",
  id,
  activeMemberId,
  members,
});

const CONFIG: TilingLayoutConfig = { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 };

function tilesFor(ids: ReadonlyArray<string>): TilingTile[] {
  return ids.map((id: string): TilingTile => ({ id, title: `title ${id}` }));
}

/** The leaf each drawn pane reports as focused and maximized, read from the pane props. */
interface Drawn {
  focused: string[];
  maximized: string[];
}

/** Read from the panes in the document (not the hidden pool): each pane writes its flags as attributes. */
function drawnFrom(container: HTMLElement): Drawn {
  const panes: HTMLElement[] = [...container.querySelectorAll<HTMLElement>("article[data-leaf-id]")].filter(
    (pane: HTMLElement): boolean => pane.closest("[data-hpt-pane-pool]") == null,
  );
  const ids = (flag: string): string[] =>
    panes
      .filter((pane: HTMLElement): boolean => pane.hasAttribute(flag))
      .map((pane: HTMLElement): string => pane.getAttribute("data-leaf-id") ?? "")
      .sort();
  return { focused: ids("data-focused"), maximized: ids("data-maximized") };
}

function paneRenderer(log: Map<string, TilingRenderTileProps>): (args: TilingRenderTileProps) => React.ReactNode {
  return (args: TilingRenderTileProps): React.ReactNode => {
    log.set(args.leafId, args);
    return (
      <article
        data-leaf-id={args.leafId}
        data-focused={args.isFocused ? "" : undefined}
        data-maximized={args.isMaximized ? "" : undefined}
        tabIndex={-1}
        onFocus={args.onFocus}
      >
        <header onPointerDown={args.onHandlePointerDown}>{args.tile.title}</header>
      </article>
    );
  };
}

interface Reports {
  focus: string[];
  maximize: Array<string | null>;
}

/** A host that holds focus and maximize; `echo` applies every report, otherwise it ignores them. */
function ControlledHost({
  layout,
  tiles,
  focus,
  maximize,
  echo,
  reports,
  log,
  inline = 0,
}: {
  layout: TilingLayoutNode;
  tiles: TilingTile[];
  focus: string | null;
  maximize: string | null;
  echo: boolean;
  reports: Reports;
  log: Map<string, TilingRenderTileProps>;
  inline?: number;
}): React.ReactElement {
  const [focused, setFocused] = React.useState<string | null>(focus);
  const [maximized, setMaximized] = React.useState<string | null>(maximize);
  log.clear();
  // `inline` only makes the host render again; each render passes new callbacks.
  void inline;
  return (
    <TilingRenderer
      layout={layout}
      tiles={tiles}
      config={CONFIG}
      onLayoutChange={(): void => {}}
      focusedLeafId={focused}
      maximizedLeafId={maximized}
      // A new function on every render, as an inline handler is.
      onFocusedLeafChange={(leafId: string): void => {
        reports.focus.push(leafId);
        if (echo) setFocused(leafId);
      }}
      onMaximizedLeafChange={(leafId: string | null): void => {
        reports.maximize.push(leafId);
        if (echo) setMaximized(leafId);
      }}
      renderTile={paneRenderer(log)}
    />
  );
}

// a | (b / c)
const ABC: TilingLayoutNode = split("root", "horizontal", leaf("a"), split("right", "vertical", leaf("b"), leaf("c")));
const ABC_TILES: TilingTile[] = tilesFor(["a", "b", "c"]);

describe("a stale controlled focus or maximize", (): void => {
  it("is reported once, even across re-renders with new inline callbacks and a host that ignores the report", async () => {
    const reports: Reports = { focus: [], maximize: [] };
    const log: Map<string, TilingRenderTileProps> = new Map();
    const props = { tiles: ABC_TILES, focus: "c", maximize: "c", echo: false, reports, log };
    const view = render(<ControlledHost {...props} layout={ABC} />);
    await act(async (): Promise<void> => undefined);
    expect(reports).toEqual({ focus: [], maximize: [] });

    const withoutC: TilingLayoutNode = removeLeafTile(ABC, "c");
    view.rerender(<ControlledHost {...props} layout={withoutC} />);
    await act(async (): Promise<void> => undefined);
    for (let round: number = 1; round <= 5; round += 1) {
      view.rerender(<ControlledHost {...props} layout={withoutC} inline={round} />);
      await act(async (): Promise<void> => undefined);
    }
    expect(reports).toEqual({ focus: ["a"], maximize: [null] });
    // Never drawn while stale.
    expect(drawnFrom(view.container)).toEqual({ focused: [], maximized: [] });
  });

  it("reports again when the same stale id arrives in a remounted renderer", async () => {
    const reports: Reports = { focus: [], maximize: [] };
    const log: Map<string, TilingRenderTileProps> = new Map();
    const withoutC: TilingLayoutNode = removeLeafTile(ABC, "c");
    const props = { tiles: ABC_TILES, focus: "c", maximize: "c", echo: false, reports, log, layout: withoutC };
    const view = render(<ControlledHost {...props} />);
    await act(async (): Promise<void> => undefined);
    view.unmount();
    render(<ControlledHost {...props} />);
    await act(async (): Promise<void> => undefined);
    expect(reports).toEqual({ focus: ["a", "a"], maximize: [null, null] });
  });

  it("reports again when the same id goes stale after it was live once more, naming the pane first now", async () => {
    const reports: Reports = { focus: [], maximize: [] };
    const log: Map<string, TilingRenderTileProps> = new Map();
    const props = { tiles: ABC_TILES, focus: "c", maximize: null, echo: false, reports, log };
    const view = render(<ControlledHost {...props} layout={ABC} />);
    await act(async (): Promise<void> => undefined);
    view.rerender(<ControlledHost {...props} layout={removeLeafTile(ABC, "c")} />);
    await act(async (): Promise<void> => undefined);
    expect(reports.focus).toEqual(["a"]);
    // Live again: the report is done with.
    view.rerender(<ControlledHost {...props} layout={ABC} />);
    await act(async (): Promise<void> => undefined);
    // Stale again, in a layout whose first pane is `b`.
    view.rerender(<ControlledHost {...props} layout={split("root", "horizontal", leaf("b"), leaf("a"))} />);
    await act(async (): Promise<void> => undefined);
    expect(reports.focus).toEqual(["a", "b"]);
  });

  it("never reports a live value", async () => {
    const reports: Reports = { focus: [], maximize: [] };
    const log: Map<string, TilingRenderTileProps> = new Map();
    const view = render(<ControlledHost tiles={ABC_TILES} focus="b" maximize="b" echo={false} reports={reports} log={log} layout={ABC} />);
    await act(async (): Promise<void> => undefined);
    view.rerender(
      <ControlledHost
        tiles={ABC_TILES}
        focus="b"
        maximize="b"
        echo={false}
        reports={reports}
        log={log}
        layout={removeLeafTile(ABC, "c")}
      />,
    );
    await act(async (): Promise<void> => undefined);
    expect(reports).toEqual({ focus: [], maximize: [] });
    expect(drawnFrom(view.container)).toEqual({ focused: ["b"], maximized: ["b"] });
  });
});

describe("a controlled null", (): void => {
  it("means nothing is focused or maximized, and is never reported", async () => {
    const reports: Reports = { focus: [], maximize: [] };
    const log: Map<string, TilingRenderTileProps> = new Map();
    const view = render(
      <ControlledHost tiles={ABC_TILES} focus={null} maximize={null} echo={false} reports={reports} log={log} layout={ABC} />,
    );
    await act(async (): Promise<void> => undefined);
    expect(reports).toEqual({ focus: [], maximize: [] });
    expect(drawnFrom(view.container)).toEqual({ focused: [], maximized: [] });
  });
});

describe("each report says why", (): void => {
  it("a press and a command are input; a value that left the layout is stale", async () => {
    const calls: string[] = [];
    const handle: React.RefObject<TilingCommandHandle | null> = React.createRef<TilingCommandHandle | null>();
    function Host({ layout }: { layout: TilingLayoutNode }): React.ReactElement {
      const [focused, setFocused] = React.useState<string | null>("a");
      const [maximized, setMaximized] = React.useState<string | null>(null);
      return (
        <TilingRenderer
          ref={handle}
          layout={layout}
          tiles={ABC_TILES}
          config={CONFIG}
          onLayoutChange={(): void => {}}
          focusedLeafId={focused}
          maximizedLeafId={maximized}
          onFocusedLeafChange={(leafId: string, reason): void => {
            calls.push(`focus ${leafId} ${reason}`);
            setFocused(leafId);
          }}
          onMaximizedLeafChange={(leafId: string | null, reason): void => {
            calls.push(`maximize ${leafId ?? "none"} ${reason}`);
            setMaximized(leafId);
          }}
          renderTile={paneRenderer(new Map())}
        />
      );
    }
    const view = render(<Host layout={ABC} />);
    await act(async (): Promise<void> => undefined);
    await act(async (): Promise<void> => {
      fireEvent.focus(view.container.querySelector('[data-leaf-id="c"]') as HTMLElement);
    });
    await act(async (): Promise<void> => {
      handle.current?.dispatch({ kind: "toggle-maximize", leafId: "c" });
    });
    view.rerender(<Host layout={removeLeafTile(ABC, "c")} />);
    await act(async (): Promise<void> => undefined);
    // (A maximize hands DOM focus to the pane, which reports the same focus again.)
    expect([...new Set(calls)]).toEqual(["focus c input", "maximize c input", "focus a stale", "maximize none stale"]);
  });
});

describe("the report comes before paint", (): void => {
  it("runs in the layout phase: before a passive effect that sits ahead of the renderer in the same commit", async () => {
    const order: string[] = [];
    function Marker({ layout }: { layout: TilingLayoutNode }): null {
      React.useEffect((): void => {
        order.push(`passive ${layout === ABC ? "abc" : "ab"}`);
      }, [layout]);
      return null;
    }
    function Host({ layout }: { layout: TilingLayoutNode }): React.ReactElement {
      return (
        <>
          <Marker layout={layout} />
          <TilingRenderer
            layout={layout}
            tiles={ABC_TILES}
            config={CONFIG}
            onLayoutChange={(): void => {}}
            focusedLeafId="c"
            onFocusedLeafChange={(leafId: string): void => {
              order.push(`report ${leafId}`);
            }}
          />
        </>
      );
    }
    const view = render(<Host layout={ABC} />);
    await act(async (): Promise<void> => undefined);
    view.rerender(<Host layout={removeLeafTile(ABC, "c")} />);
    await act(async (): Promise<void> => undefined);
    expect(order).toEqual(["passive abc", "report a", "passive ab"]);
  });
});

describe("which ids are stale", (): void => {
  // a | group(b shown, c hidden)
  const GROUPED: TilingLayoutNode = split("root", "horizontal", leaf("a"), group("g", "b", [leaf("b"), leaf("c")]));

  it("a focused hidden tab is stale and replaced; a maximized hidden tab is drawn", async () => {
    const reports: Reports = { focus: [], maximize: [] };
    const log: Map<string, TilingRenderTileProps> = new Map();
    render(<ControlledHost tiles={ABC_TILES} focus="c" maximize={null} echo={false} reports={reports} log={log} layout={GROUPED} />);
    await act(async (): Promise<void> => undefined);
    expect(reports.focus).toEqual(["a"]);

    cleanup();
    const reports2: Reports = { focus: [], maximize: [] };
    const log2: Map<string, TilingRenderTileProps> = new Map();
    const view = render(
      <ControlledHost tiles={ABC_TILES} focus="a" maximize="c" echo={false} reports={reports2} log={log2} layout={GROUPED} />,
    );
    await act(async (): Promise<void> => undefined);
    expect(reports2).toEqual({ focus: [], maximize: [] });
    expect(drawnFrom(view.container).maximized).toEqual(["c"]);
  });

  it("a focus on the hidden member a maximize shows is live", async () => {
    const reports: Reports = { focus: [], maximize: [] };
    const log: Map<string, TilingRenderTileProps> = new Map();
    const view = render(
      <ControlledHost tiles={ABC_TILES} focus="c" maximize="c" echo={false} reports={reports} log={log} layout={GROUPED} />,
    );
    await act(async (): Promise<void> => undefined);
    expect(reports).toEqual({ focus: [], maximize: [] });
    expect(drawnFrom(view.container)).toEqual({ focused: ["c"], maximized: ["c"] });
  });
});

/** A seeded layout over 3-6 tiles; some leaves are two-member groups. */
function randomLayout(r: () => number): { layout: TilingLayoutNode; tiles: string[] } {
  const count: number = 3 + Math.floor(r() * 4);
  const tiles: string[] = Array.from({ length: count }, (_: unknown, index: number): string => `t${index}`);
  let seq: number = 0;
  const build = (ids: string[]): TilingLayoutNode => {
    if (ids.length === 1) {
      return leaf(ids[0]!);
    }
    if (ids.length === 2 && r() < 0.3) {
      return group(`g${seq++}`, r() < 0.5 ? ids[0]! : ids[1]!, [leaf(ids[0]!), leaf(ids[1]!)]);
    }
    const cut: number = 1 + Math.floor(r() * (ids.length - 1));
    return split(`s${seq++}`, r() < 0.5 ? "horizontal" : "vertical", build(ids.slice(0, cut)), build(ids.slice(cut)));
  };
  return { layout: build(tiles), tiles };
}

function visibleLeaves(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.id];
  if (node.kind === "group") return [node.activeMemberId];
  return [...visibleLeaves(node.first), ...visibleLeaves(node.second)];
}

describe("an echo host sees what an uncontrolled host sees", (): void => {
  it("for random layouts, removals and a re-add: the same drawn focus and maximize after every step", async () => {
    const r: () => number = seeded(83);
    for (let round: number = 0; round < 8; round += 1) {
      const { layout: start, tiles } = randomLayout(r);
      const tileList: TilingTile[] = tilesFor(tiles);
      const shown: string[] = visibleLeaves(start);
      const focus: string = shown[Math.floor(r() * shown.length)]!;
      const maximize: string = shown[Math.floor(r() * shown.length)]!;
      const steps: TilingLayoutNode[] = [];
      let current: TilingLayoutNode = start;
      for (const leafId of [maximize, focus]) {
        const next: TilingLayoutNode = removeLeafTile(current, leafId);
        if (next !== current) {
          current = next;
          steps.push(current);
        }
      }
      steps.push(start); // the removed panes come back

      // The uncontrolled renderer gets its focus and maximize from a press and a command; the echo host starts
      // from what it reported.
      const freeLog: Map<string, TilingRenderTileProps> = new Map();
      const handle: React.RefObject<TilingCommandHandle | null> = React.createRef<TilingCommandHandle | null>();
      const freeState: { focus: string | null; maximize: string | null } = { focus: null, maximize: null };
      function Free({ layout }: { layout: TilingLayoutNode }): React.ReactElement {
        freeLog.clear();
        return (
          <TilingRenderer
            ref={handle}
            layout={layout}
            tiles={tileList}
            config={CONFIG}
            onLayoutChange={(): void => {}}
            onFocusedLeafChange={(leafId: string): void => {
              freeState.focus = leafId;
            }}
            onMaximizedLeafChange={(leafId: string | null): void => {
              freeState.maximize = leafId;
            }}
            renderTile={paneRenderer(freeLog)}
          />
        );
      }
      const free = render(<Free layout={start} />);
      await act(async (): Promise<void> => undefined);
      await act(async (): Promise<void> => {
        fireEvent.focus(free.container.querySelector(`[data-leaf-id="${focus}"]`) as HTMLElement);
      });
      await act(async (): Promise<void> => {
        handle.current?.dispatch({ kind: "toggle-maximize", leafId: maximize });
      });

      const echoLog: Map<string, TilingRenderTileProps> = new Map();
      const echoReports: Reports = { focus: [], maximize: [] };
      const echoProps = { tiles: tileList, focus: freeState.focus, maximize: freeState.maximize, echo: true, reports: echoReports, log: echoLog };
      const echo = render(<ControlledHost {...echoProps} layout={start} />);
      await act(async (): Promise<void> => undefined);
      expect(drawnFrom(free.container)).toEqual(drawnFrom(echo.container));

      for (const step of steps) {
        echo.rerender(<ControlledHost {...echoProps} layout={step} />);
        free.rerender(<Free layout={step} />);
        await act(async (): Promise<void> => undefined);
        expect(drawnFrom(free.container)).toEqual(drawnFrom(echo.container));
      }
      cleanup();
    }
  });
});

describe("set mode", (): void => {
  function workspaceSet(activeId: string): TilingWorkspaceSet {
    return {
      activeId,
      workspaces: [
        { id: "A", name: "A", layout: split("ra", "horizontal", leaf("x"), leaf("a1")) },
        { id: "B", name: "B", layout: split("rb", "horizontal", leaf("b1"), leaf("b2")) },
        { id: "C", name: "C", layout: split("rc", "horizontal", leaf("c1"), leaf("c2")) },
      ],
    };
  }
  const SET_TILES: TilingTile[] = tilesFor(["x", "a1", "b1", "b2", "c1", "c2"]);

  function SetHost({
    activeId,
    echo,
    reports,
    log,
    start = "x",
  }: {
    activeId: string;
    echo: boolean;
    reports: Reports;
    log: Map<string, TilingRenderTileProps>;
    start?: string;
  }): React.ReactElement {
    const [focused, setFocused] = React.useState<string | null>(start);
    const [maximized, setMaximized] = React.useState<string | null>(start);
    log.clear();
    return (
      <TilingRenderer
        workspaces={workspaceSet(activeId)}
        onWorkspacesChange={(): void => {}}
        tiles={SET_TILES}
        config={CONFIG}
        focusedLeafId={focused}
        maximizedLeafId={maximized}
        onFocusedLeafChange={(leafId: string): void => {
          reports.focus.push(leafId);
          if (echo) setFocused(leafId);
        }}
        onMaximizedLeafChange={(leafId: string | null): void => {
          reports.maximize.push(leafId);
          if (echo) setMaximized(leafId);
        }}
        renderTile={paneRenderer(log)}
      />
    );
  }

  it("a host id stale in each workspace switched to is reported once there, for both kinds", async () => {
    const reports: Reports = { focus: [], maximize: [] };
    const log: Map<string, TilingRenderTileProps> = new Map();
    const view = render(<SetHost activeId="A" echo={false} reports={reports} log={log} />);
    await act(async (): Promise<void> => undefined);
    expect(reports).toEqual({ focus: [], maximize: [] });
    for (const activeId of ["B", "B", "C", "C"]) {
      view.rerender(<SetHost activeId={activeId} echo={false} reports={reports} log={log} />);
      await act(async (): Promise<void> => undefined);
    }
    expect(reports).toEqual({ focus: ["b1", "c1"], maximize: [null, null] });
  });

  it("coming back to a workspace, a controlled host gets back what it drew there (see workspace-memory.test.tsx)", async () => {
    const reports: Reports = { focus: [], maximize: [] };
    const log: Map<string, TilingRenderTileProps> = new Map();
    const view = render(<SetHost activeId="A" echo reports={reports} log={log} start="a1" />);
    await act(async (): Promise<void> => undefined);
    expect(drawnFrom(view.container)).toEqual({ focused: ["a1"], maximized: ["a1"] });
    view.rerender(<SetHost activeId="B" echo reports={reports} log={log} start="a1" />);
    await act(async (): Promise<void> => undefined);
    view.rerender(<SetHost activeId="A" echo reports={reports} log={log} start="a1" />);
    await act(async (): Promise<void> => undefined);
    // A comes back as it was left: a1 focused and maximized (not A's first pane, x).
    expect(drawnFrom(view.container)).toEqual({ focused: ["a1"], maximized: ["a1"] });
  });
});

describe("a stale focus does not move the layout", (): void => {
  // The site's home tree at a phone size, where the fold plan opens one pane: the focused one, else the most recent.
  const VIEWPORT: { width: number; height: number } = { width: 390, height: 844 };
  const saved: Array<[string, PropertyDescriptor | undefined]> = [];
  const savedMatchMedia: { value: typeof window.matchMedia | undefined } = { value: undefined };
  beforeAll((): void => {
    for (const [name, read] of [
      ["clientWidth", (): number => VIEWPORT.width],
      ["clientHeight", (): number => VIEWPORT.height],
    ] as const) {
      saved.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
      Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: read });
    }
    // eslint-disable-next-line @typescript-eslint/unbound-method -- saved to put back as it was
    savedMatchMedia.value = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: (): void => undefined,
      removeEventListener: (): void => undefined,
      addListener: (): void => undefined,
      removeListener: (): void => undefined,
    })) as unknown as typeof window.matchMedia;
  });
  afterAll((): void => {
    for (const [name, descriptor] of saved) {
      if (descriptor != null) Object.defineProperty(HTMLElement.prototype, name, descriptor);
    }
    if (savedMatchMedia.value != null) window.matchMedia = savedMatchMedia.value;
  });

  const HOME: TilingLayoutNode = split(
    "home-root",
    "horizontal",
    split("home-intro-stack", "vertical", leaf("intro"), leaf("discoverability"), 0.675),
    split(
      "home-features-rest",
      "horizontal",
      leaf("features"),
      split("home-install-uses", "horizontal", leaf("install"), leaf("usecases"), 0.585),
      0.365,
    ),
    0.26,
  );
  const HOME_TILES: TilingTile[] = tilesFor(["intro", "discoverability", "features", "install", "usecases"]);
  const FOLD: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: { width: 220, height: 200 } } };

  /** Which panes the fold shows open and which it folds onto spines. */
  function foldShape(container: HTMLElement): { open: string[]; folded: string[] } {
    return {
      open: [...container.querySelectorAll<HTMLElement>('[data-hpt-fold-side="open"] [data-leaf-id]')]
        .filter((element: HTMLElement): boolean => element.closest('[data-hpt-fold-side="folded"]') == null)
        .map((element: HTMLElement): string => element.getAttribute("data-leaf-id") ?? ""),
      folded: [...container.querySelectorAll<HTMLElement>("[data-hpt-fold-spine-leaf]")].map(
        (element: HTMLElement): string => element.getAttribute("data-hpt-fold-spine-leaf") ?? "",
      ),
    };
  }

  it("the panes drawn while the focus is stale are the panes drawn once the report is applied", async () => {
    const echo: { on: boolean } = { on: true };
    const reports: string[] = [];
    // `applied` stands in for the host applying the report at last.
    function Host({ layout, applied }: { layout: TilingLayoutNode; applied?: string }): React.ReactElement {
      const [focused, setFocused] = React.useState<string>("intro");
      return (
        <TilingRenderer
          layout={layout}
          tiles={HOME_TILES}
          config={FOLD}
          interaction={{ dragRecovery: { enable: false }, customCursor: false }}
          onLayoutChange={(): void => {}}
          focusedLeafId={applied ?? focused}
          onFocusedLeafChange={(leafId: string): void => {
            reports.push(leafId);
            if (echo.on) setFocused(leafId);
          }}
          renderTile={(args: TilingRenderTileProps): React.ReactNode => (
            <article data-leaf-id={args.leafId} tabIndex={-1} onFocus={args.onFocus}>
              {args.tile.title}
            </article>
          )}
        />
      );
    }
    const view = render(<Host layout={HOME} />);
    await act(async (): Promise<void> => undefined);
    // Open Features, then Install, from their spine segments: the focus history is now Features, Install.
    for (const leafId of ["features", "install"]) {
      await act(async (): Promise<void> => {
        fireEvent.click(view.container.querySelector(`[data-hpt-fold-spine-leaf="${leafId}"]`) as HTMLElement);
      });
    }
    expect(foldShape(view.container).open).toContain("install");

    echo.on = false;
    const withoutInstall: TilingLayoutNode = removeLeafTile(HOME, "install");
    view.rerender(<Host layout={withoutInstall} />);
    await act(async (): Promise<void> => undefined);
    const stale = foldShape(view.container);
    expect(reports[reports.length - 1]).toBe("intro");

    view.rerender(<Host layout={withoutInstall} applied="intro" />);
    await act(async (): Promise<void> => undefined);
    expect(foldShape(view.container)).toEqual(stale);
  });

  it("while the same id stays stale, the fold opens the pane reported for it, not the pane first now", async () => {
    const reports: string[] = [];
    // A host that never applies the report: the focus stays on an id no pane has.
    function Host({ layout }: { layout: TilingLayoutNode }): React.ReactElement {
      return (
        <TilingRenderer
          layout={layout}
          tiles={HOME_TILES}
          config={FOLD}
          interaction={{ dragRecovery: { enable: false }, customCursor: false }}
          onLayoutChange={(): void => {}}
          focusedLeafId="gone"
          onFocusedLeafChange={(leafId: string): void => {
            reports.push(leafId);
          }}
          renderTile={(args: TilingRenderTileProps): React.ReactNode => (
            <article data-leaf-id={args.leafId} tabIndex={-1} onFocus={args.onFocus}>
              {args.tile.title}
            </article>
          )}
        />
      );
    }
    const view = render(<Host layout={HOME} />);
    await act(async (): Promise<void> => undefined);
    // Reported once, with the pane first in reading order then; the fold opens it.
    expect(reports).toEqual(["intro"]);
    expect(foldShape(view.container).open).toContain("intro");
    expect(foldShape(view.container).folded).toContain("features");

    // The same tree with its two sides swapped: Features is first in reading order now, Intro still on screen.
    if (HOME.kind !== "split") {
      throw new Error("the home tree is a split");
    }
    const swapped: TilingLayoutNode = { ...HOME, first: HOME.second, second: HOME.first, ratio: 1 - HOME.ratio };
    view.rerender(<Host layout={swapped} />);
    await act(async (): Promise<void> => undefined);
    // Nothing more is reported, and the fold still opens the pane the report named.
    expect(reports).toEqual(["intro"]);
    const shape: { open: string[]; folded: string[] } = foldShape(view.container);
    expect(shape.open).toContain("intro");
    expect(shape.open).not.toContain("features");
    expect(shape.folded).toContain("features");
  });
});

describe("rules that were already documented", (): void => {
  it("a swipe's position is a number in every non-idle phase and absent at idle", (): void => {
    const facts = createSwipeFacts();
    const base = { progress: 0.25, target: "next", outcome: "commit", input: "touch", origin: { x: 0, y: 0 }, travel: 10, cross: 0, last: 10 };
    expect(facts({ ...base, phase: "idle", lastWheel: null, claimed: false } as never, 1, 3, false)).toBeUndefined();
    for (const phase of ["armed", "tracking", "settling", "lockout"]) {
      const result = facts({ ...base, phase } as never, 1, 3, false);
      expect(typeof result?.position).toBe("number");
    }
    expect(facts({ ...base, phase: "idle", lastWheel: null, claimed: false } as never, 1, 3, false)).toBeUndefined();
  });

  it("resetWorkspaceLayout returns the same set when the workspace is at its defaults", (): void => {
    const set: TilingWorkspaceSet = {
      activeId: "A",
      workspaces: [{ id: "A", name: "A", layout: ABC }],
    };
    expect(resetWorkspaceLayout(set, set, "A")).toBe(set);
    expect(resetWorkspaceLayout(set, set)).toBe(set);
  });
});

afterAll((): void => undefined);
