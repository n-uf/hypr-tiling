/**
 * @jest-environment jsdom
 *
 * Commands in one handler build on each other in the mounted renderer: each reads the layout, focus and maximize the
 * one before asked for, until the next commit or the end of the synchronous run. The named cases run a batch (every
 * command in one handler) and the same commands one per commit (each in its own awaited handler, so the requested
 * state is gone between them), against a host that applies every report (controlled) and against the renderer's own
 * state (uncontrolled), and assert both report logs exactly.
 *
 * Also pinned:
 * - the report points request a value before they report it, so a host that dispatches from inside a report builds
 *   on it;
 * - the default tile's own focus handler, which runs when a focus command moves document focus, reports nothing
 *   more;
 * - a commit clears the requested state before any layout effect, so a `subscribe` listener reads the commit;
 * - a host that ignores a report: the next handler builds on the commit (the known exceptions are pinned as they are);
 * - after an `await` the requested state is gone: a host that answers in a later task is not chained.
 *
 * jsdom has no layout: the viewport reports 1000x800.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { flushSync } from "react-dom";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type {
  TilingCommand,
  TilingCommandHandle,
  TilingControlledChangeReason,
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingPaneCollapsedChangeEvent,
  TilingRenderTileProps,
  TilingTile,
  TilingWorkspaceSwitchEvent,
} from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { ALL_ON } from "./command-gates-fixture";

const CONTAINER = { width: 1000, height: 800 };
const originals: Array<[string, PropertyDescriptor | undefined]> = [];

beforeAll((): void => {
  for (const [name, value] of [
    ["clientWidth", CONTAINER.width],
    ["clientHeight", CONTAINER.height],
    ["offsetWidth", 300],
    ["offsetHeight", 300],
  ] as const) {
    originals.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: (): number => value });
  }
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof globalScope.ResizeObserver === "undefined") {
    globalScope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
  if (typeof window.requestAnimationFrame !== "function") {
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      window.setTimeout((): void => callback(Date.now()), 0) as unknown as number;
    window.cancelAnimationFrame = (handle: number): void => window.clearTimeout(handle);
  }
});

afterAll((): void => {
  for (const [name, descriptor] of originals) {
    if (descriptor != null) {
      Object.defineProperty(HTMLElement.prototype, name, descriptor);
    }
  }
});

afterEach((): void => {
  cleanup();
});

const leaf = (id: string, tileId: string) => ({ kind: "leaf" as const, id, tileId });
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c", "d", "e", "f"].map(
  (id: string): TilingTile => ({ id: `t${id}`, title: id.toUpperCase() }),
);
const SINGLE_TILES: ReadonlyArray<TilingTile> = TILES.filter((tile: TilingTile): boolean => tile.id !== "tf");
/** A | ((B / C) | group G of D, E). */
const W1: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.4,
  first: leaf("A", "ta"),
  second: {
    kind: "split",
    id: "rest",
    axis: "horizontal",
    ratio: 0.5,
    first: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("B", "tb"), second: leaf("C", "tc") },
    second: { kind: "group", id: "G", activeMemberId: "D", members: [leaf("D", "td"), leaf("E", "te")] },
  },
};
const SET: TilingWorkspaceSet = {
  activeId: "w1",
  workspaces: [
    { id: "w1", name: "One", layout: W1 },
    { id: "w2", name: "Two", layout: leaf("F", "tf") },
  ],
};
const ROOMY: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 100 };

const INTERACTION: TilingInteractionCapabilities = {
  ...ALL_ON,
  customCursor: false,
  dragRecovery: { enable: false },
  paneSwitching: { ...ALL_ON.paneSwitching, showTabStrip: false, showSwitcherOverlay: false },
  workspaces: { enable: true, switch: { transition: "none" } },
};

/** The split ratios and collapsed panes of a layout, in reading order. */
function signature(node: TilingLayoutNode): string {
  const splits: string[] = [];
  const collapsed: string[] = [];
  const walk = (current: TilingLayoutNode): void => {
    if (current.kind === "split") {
      splits.push(`${current.id}=${current.ratio}`);
      walk(current.first);
      walk(current.second);
    } else if (current.kind === "group") {
      current.members.forEach(walk);
    } else if (current.collapsed === true) {
      collapsed.push(current.id);
    }
  };
  walk(node);
  return collapsed.length > 0 ? `${splits.join(" ")} collapsed ${collapsed.join(",")}` : splits.join(" ");
}

type Kind = "controlled" | "uncontrolled";

interface HostOptions {
  readonly mode?: "single-layout" | "workspace-set";
  /** Focus and maximize held by the host (applied on report) or left to the renderer. */
  readonly kind?: Kind;
  /** The host's starting focus and maximize (controlled only). */
  readonly focus?: string;
  readonly maximize?: string | null;
  /** The default tile (no `renderTile`). */
  readonly defaultTile?: boolean;
  /** The host applies `onLayoutChange` (default) or ignores it. */
  readonly applyLayout?: boolean;
  /** The host applies focus reports (default) or ignores them (controlled only). */
  readonly applyFocus?: boolean;
  /** The host applies maximize reports: now (default), never, or in a later task. */
  readonly applyMaximize?: "now" | "never" | "later";
  /** Called with each report as it is logged, with the handle (a host that dispatches from a report). */
  readonly onReport?: (entry: string, handle: TilingCommandHandle) => void;
  /** A maximize report makes the host commit at once (`flushSync`) a focus on that pane instead. */
  readonly maximizeAsFlushedFocus?: boolean;
}

interface Mounted {
  readonly handle: () => TilingCommandHandle;
  readonly log: string[];
  /** What the host holds now (controlled values; the renderer's own are not visible to the host). */
  readonly host: () => { layout: string; focus: string | null; maximize: string | null; active: string };
}

function mount(options: HostOptions = {}): Mounted {
  const mode = options.mode ?? "single-layout";
  const kind: Kind = options.kind ?? "controlled";
  const ref = React.createRef<TilingCommandHandle>();
  const log: string[] = [];
  let held = { layout: W1, set: SET, focus: options.focus ?? "A", maximize: options.maximize ?? null } as {
    layout: TilingLayoutNode;
    set: TilingWorkspaceSet;
    focus: string | null;
    maximize: string | null;
  };
  const record = (entry: string): void => {
    log.push(entry);
    if (ref.current != null) {
      options.onReport?.(entry, ref.current);
    }
  };
  const renderTile = (args: TilingRenderTileProps): React.ReactNode => (
    <article data-leaf-id={args.leafId} tabIndex={-1}>
      {args.tile.title}
    </article>
  );

  function Host(): React.ReactElement {
    const [layout, setLayout] = React.useState<TilingLayoutNode>(W1);
    const [set, setSet] = React.useState<TilingWorkspaceSet>(SET);
    const [focus, setFocus] = React.useState<string | null>(options.focus ?? "A");
    const [maximize, setMaximize] = React.useState<string | null>(options.maximize ?? null);
    held = { layout, set, focus, maximize };
    const onFocus = (leafId: string, reason: TilingControlledChangeReason): void => {
      if (options.applyFocus !== false) {
        setFocus(leafId);
      }
      record(`focus ${leafId} ${reason}`);
    };
    const onMaximize = (leafId: string | null, reason: TilingControlledChangeReason): void => {
      if (options.maximizeAsFlushedFocus === true && leafId != null) {
        flushSync((): void => setFocus(leafId));
      } else if (options.applyMaximize === "later") {
        setTimeout((): void => setMaximize(leafId), 0);
      } else if (options.applyMaximize !== "never") {
        setMaximize(leafId);
      }
      record(`maximize ${leafId} ${reason}`);
    };
    const controlled =
      kind === "controlled"
        ? { focusedLeafId: focus, onFocusedLeafChange: onFocus, maximizedLeafId: maximize, onMaximizedLeafChange: onMaximize }
        : { onFocusedLeafChange: onFocus, onMaximizedLeafChange: onMaximize };
    const common = {
      ref,
      config: ROOMY,
      interaction: INTERACTION,
      ...controlled,
      onPaneCollapsedChange: (event: TilingPaneCollapsedChangeEvent): void =>
        record(`collapsed ${event.leafId} ${event.collapsed}`),
      ...(options.defaultTile === true ? {} : { renderTile }),
    };
    return mode === "workspace-set" ? (
      <TilingRenderer
        {...common}
        tiles={TILES}
        workspaces={set}
        onWorkspacesChange={(next: TilingWorkspaceSet): void => {
          setSet(next);
          record(`workspaces ${next.activeId} ${signature(next.workspaces[0].layout as TilingLayoutNode)}`);
        }}
        onWorkspaceSwitch={(event: TilingWorkspaceSwitchEvent): void =>
          record(`switch ${event.from}->${event.to} ${event.via}`)
        }
      />
    ) : (
      <TilingRenderer
        {...common}
        tiles={SINGLE_TILES}
        layout={layout}
        onLayoutChange={(next: TilingLayoutNode): void => {
          if (options.applyLayout !== false) {
            setLayout(next);
          }
          record(`layout ${signature(next)}`);
        }}
      />
    );
  }

  const container = document.createElement("div");
  document.body.appendChild(container);
  render(<Host />, { container });
  return {
    handle: (): TilingCommandHandle => ref.current!,
    log,
    host: () => ({
      layout: signature(mode === "workspace-set" ? (held.set.workspaces[0].layout as TilingLayoutNode) : held.layout),
      focus: held.focus,
      maximize: held.maximize,
      active: held.set.activeId,
    }),
  };
}

/** Every command in one handler. */
function batch(mounted: Mounted, commands: ReadonlyArray<TilingCommand>): ReadonlyArray<string> {
  const start: number = mounted.log.length;
  act((): void => {
    for (const command of commands) {
      mounted.handle().dispatch(command);
    }
  });
  return mounted.log.slice(start);
}

/** Each command in its own handler, awaited, so the requested state is gone before the next. */
async function perCommit(mounted: Mounted, commands: ReadonlyArray<TilingCommand>): Promise<ReadonlyArray<string>> {
  const start: number = mounted.log.length;
  for (const command of commands) {
    await act(async (): Promise<void> => {
      mounted.handle().dispatch(command);
      await Promise.resolve();
    });
  }
  return mounted.log.slice(start);
}

interface NamedCase {
  readonly name: string;
  readonly focus?: string;
  readonly maximize?: string | null;
  readonly commands: ReadonlyArray<TilingCommand>;
  readonly log: ReadonlyArray<string>;
}

const START = "root=0.4 rest=0.5 col=0.5";

/** The fault table's single-layout rows: each command builds on the one before. */
const NAMED: ReadonlyArray<NamedCase> = [
  {
    name: "focus B, then focus C, from C: both reported, ends on C",
    focus: "C",
    commands: [
      { kind: "focus-pane", leafId: "B" },
      { kind: "focus-pane", leafId: "C" },
    ],
    log: ["focus B input", "focus C input"],
  },
  {
    name: "focus B, then focus A, from A: both reported, ends on A",
    commands: [
      { kind: "focus-pane", leafId: "B" },
      { kind: "focus-pane", leafId: "A" },
    ],
    log: ["focus B input", "focus A input"],
  },
  {
    name: "maximize B, then restore",
    commands: [{ kind: "maximize", leafId: "B" }, { kind: "restore" }],
    log: ["maximize B input", "maximize null input"],
  },
  {
    name: "restore, then maximize A, from A maximized",
    maximize: "A",
    commands: [{ kind: "restore" }, { kind: "maximize", leafId: "A" }],
    log: ["maximize null input", "maximize A input"],
  },
  {
    name: "maximize B, then focus C: the maximize moves with the focus",
    commands: [
      { kind: "maximize", leafId: "B" },
      { kind: "focus-pane", leafId: "C" },
    ],
    log: ["maximize B input", "focus C input", "maximize C input"],
  },
  {
    name: "focus B, then toggle-maximize: maximizes B",
    commands: [{ kind: "focus-pane", leafId: "B" }, { kind: "toggle-maximize" }],
    log: ["focus B input", "maximize B input"],
  },
  {
    name: "two ratio edits: the second keeps the first",
    commands: [
      { kind: "set-split-ratio", splitId: "root", ratio: 0.3 },
      { kind: "set-split-ratio", splitId: "col", ratio: 0.3 },
    ],
    log: ["layout root=0.3 rest=0.5 col=0.5", "layout root=0.3 rest=0.5 col=0.3"],
  },
  {
    name: "collapse B, then a ratio edit: B stays collapsed, reported once",
    commands: [
      { kind: "set-collapsed", leafId: "B", collapsed: true },
      { kind: "set-split-ratio", splitId: "root", ratio: 0.3 },
    ],
    log: [`layout ${START} collapsed B`, "collapsed B true", "layout root=0.3 rest=0.5 col=0.5 collapsed B"],
  },
];

describe("named cases: a batch reports what one command per commit reports", (): void => {
  for (const kind of ["controlled", "uncontrolled"] as const) {
    describe(kind, (): void => {
      for (const named of NAMED) {
        // An uncontrolled renderer starts on its own focus and maximize: only the cases from the default start.
        if (kind === "uncontrolled" && (named.focus != null || named.maximize != null)) {
          continue;
        }
        it(named.name, async (): Promise<void> => {
          const one = mount({ kind, focus: named.focus, maximize: named.maximize });
          expect(batch(one, named.commands)).toEqual(named.log);
          cleanup();
          const each = mount({ kind, focus: named.focus, maximize: named.maximize });
          expect(await perCommit(each, named.commands)).toEqual(named.log);
        });
      }
    });
  }

  it("uncontrolled from a pane focused by a command: focus B, then focus A", async (): Promise<void> => {
    const mounted = mount({ kind: "uncontrolled" });
    await perCommit(mounted, [{ kind: "focus-pane", leafId: "C" }]);
    expect(batch(mounted, [{ kind: "focus-pane", leafId: "B" }, { kind: "focus-pane", leafId: "C" }])).toEqual([
      "focus B input",
      "focus C input",
    ]);
  });

  it("set mode: focus B, then toggle-maximize maximizes B through the wrapper's requested state", (): void => {
    for (const kind of ["controlled", "uncontrolled"] as const) {
      const mounted = mount({ mode: "workspace-set", kind });
      expect(batch(mounted, [{ kind: "focus-pane", leafId: "B" }, { kind: "toggle-maximize" }])).toEqual([
        "focus B input",
        "maximize B input",
      ]);
      cleanup();
    }
  });

  it("the host's state after a batch is the state after one command per commit", async (): Promise<void> => {
    for (const named of NAMED) {
      const one = mount({ focus: named.focus, maximize: named.maximize });
      batch(one, named.commands);
      const batched = one.host();
      cleanup();
      const each = mount({ focus: named.focus, maximize: named.maximize });
      await perCommit(each, named.commands);
      expect(batched).toEqual(each.host());
      cleanup();
    }
  });
});

describe("the default tile", (): void => {
  for (const kind of ["controlled", "uncontrolled"] as const) {
    it(`${kind}: a focus command is reported once, though the tile's own focus handler runs too`, async (): Promise<void> => {
      const one = mount({ kind, defaultTile: true });
      expect(batch(one, [{ kind: "focus-pane", leafId: "B" }])).toEqual(["focus B input"]);
      expect(batch(one, [{ kind: "focus-pane", leafId: "C" }, { kind: "focus-pane", leafId: "B" }])).toEqual([
        "focus C input",
        "focus B input",
      ]);
      cleanup();
      const each = mount({ kind, defaultTile: true });
      expect(await perCommit(each, [{ kind: "focus-pane", leafId: "B" }, { kind: "focus-pane", leafId: "C" }])).toEqual([
        "focus B input",
        "focus C input",
      ]);
    });
  }
});

describe("a host that dispatches from inside a report", (): void => {
  it("builds on the value reported: maximize from inside the focus report maximizes the pane just focused", (): void => {
    let asked = false;
    const mounted = mount({
      onReport: (entry: string, handle: TilingCommandHandle): void => {
        if (!asked && entry.startsWith("focus ")) {
          asked = true;
          handle.dispatch({ kind: "toggle-maximize" });
        }
      },
    });
    expect(batch(mounted, [{ kind: "focus-pane", leafId: "B" }])).toEqual(["focus B input", "maximize B input"]);
    expect(mounted.host().maximize).toBe("B");
  });

  it("builds on the layout reported: an edit from inside onLayoutChange keeps the edit before it", (): void => {
    let asked = false;
    const mounted = mount({
      onReport: (entry: string, handle: TilingCommandHandle): void => {
        if (!asked && entry.startsWith("layout ")) {
          asked = true;
          handle.dispatch({ kind: "set-split-ratio", splitId: "col", ratio: 0.3 });
        }
      },
    });
    expect(batch(mounted, [{ kind: "set-split-ratio", splitId: "root", ratio: 0.3 }])).toEqual([
      "layout root=0.3 rest=0.5 col=0.5",
      "layout root=0.3 rest=0.5 col=0.3",
    ]);
    expect(mounted.host().layout).toBe("root=0.3 rest=0.5 col=0.3");
  });
});

describe("a commit clears the requested state before any layout effect", (): void => {
  it("a subscribe listener told by a commit inside the handler reads the commit, and so does the next command", (): void => {
    // The host answers a maximize with a focus it commits at once (flushSync), and never applies the maximize.
    const mounted = mount({ maximizeAsFlushedFocus: true });
    const seen: boolean[] = [];
    // The handle the host holds (the ref is detached while the commit re-attaches a new one).
    const handle: TilingCommandHandle = mounted.handle();
    const unsubscribe = handle.subscribe((): void => {
      seen.push(handle.canRun({ kind: "restore" }));
    });
    const start: number = mounted.log.length;
    act((): void => {
      handle.dispatch({ kind: "maximize", leafId: "B" });
      mounted.handle().dispatch({ kind: "restore" });
    });
    expect(mounted.log.slice(start)).toEqual(["maximize B input"]);
    // Told once, by the flushed commit: nothing is maximized there, so restore has nothing to do.
    expect(seen).toEqual([false]);
    expect(mounted.host()).toMatchObject({ focus: "B", maximize: null });
    unsubscribe();
  });
});

describe("a host that ignores a report", (): void => {
  it("the next handler builds on the commit, not on the ignored layout", async (): Promise<void> => {
    const mounted = mount({ applyLayout: false });
    expect(
      await perCommit(mounted, [
        { kind: "set-split-ratio", splitId: "root", ratio: 0.3 },
        { kind: "set-split-ratio", splitId: "col", ratio: 0.3 },
      ]),
    ).toEqual(["layout root=0.3 rest=0.5 col=0.5", "layout root=0.4 rest=0.5 col=0.3"]);
    expect(mounted.host().layout).toBe(START);
  });

  it("the next handler builds on the commit, not on the ignored maximize", async (): Promise<void> => {
    const mounted = mount({ applyMaximize: "never" });
    expect(await perCommit(mounted, [{ kind: "maximize", leafId: "B" }, { kind: "restore" }])).toEqual([
      "maximize B input",
    ]);
  });

  it("known and unchanged: an ignored focus still enters the focus history, so the next toggle goes back to it", async (): Promise<void> => {
    const mounted = mount({ applyFocus: false });
    expect(
      await perCommit(mounted, [{ kind: "focus-pane", leafId: "B" }, { kind: "focus-current-or-last" }]),
    ).toEqual(["focus B input", "focus B input"]);
    expect(mounted.host().focus).toBe("A");
  });
});

describe("the limit: one synchronous run", (): void => {
  it("after an await the requested state is gone: a host that answers in a later task is not chained", async (): Promise<void> => {
    const mounted = mount({ applyMaximize: "later" });
    const start: number = mounted.log.length;
    await act(async (): Promise<void> => {
      mounted.handle().dispatch({ kind: "maximize", leafId: "B" });
      await Promise.resolve();
      // The host has not answered yet: restore reads the commit, where nothing is maximized.
      mounted.handle().dispatch({ kind: "restore" });
      await new Promise<void>((resolve: () => void): void => {
        setTimeout(resolve, 5);
      });
    });
    expect(mounted.log.slice(start)).toEqual(["maximize B input"]);
    expect(mounted.host().maximize).toBe("B");
  });
});
