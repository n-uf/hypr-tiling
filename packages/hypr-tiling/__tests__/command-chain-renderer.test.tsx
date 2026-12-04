/**
 * @jest-environment jsdom
 *
 * Commands in one handler build on each other in the mounted renderer: each reads the layout, focus, maximize and
 * workspace set the one before asked for, until the next commit or the end of the synchronous run. The named cases
 * run a batch (every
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
 * - after an `await` the requested state is gone: a host that answers in a later task is not chained;
 * - set mode: a command's switch reports its arrival at the switch, and the commit reports it no more; what a
 *   workspace left in the handler comes back with outlives the handler.
 *
 * The property runs seeded walks as a batch and one per commit through the real renderer and compares them within the
 * domain its own comment states.
 *
 * jsdom has no layout: the viewport reports 1000x800.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { flushSync } from "react-dom";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { LAYOUT_RECONCILE_IDLE_MS } from "../engine/layout-normalize";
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
import { seeded } from "./golden/cases";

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
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c", "d", "e", "f", "h"].map(
  (id: string): TilingTile => ({ id: `t${id}`, title: id.toUpperCase() }),
);
const SINGLE_TILES: ReadonlyArray<TilingTile> = TILES.filter(
  (tile: TilingTile): boolean => tile.id !== "tf" && tile.id !== "th",
);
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
/** F over a collapsed H. */
const W2: TilingLayoutNode = {
  kind: "split",
  id: "w2col",
  axis: "vertical",
  ratio: 0.5,
  first: leaf("F", "tf"),
  second: { ...leaf("H", "th"), collapsed: true },
};
/** w1, w2 and an empty w3. */
const SET: TilingWorkspaceSet = {
  activeId: "w1",
  workspaces: [
    { id: "w1", name: "One", layout: W1 },
    { id: "w2", name: "Two", layout: W2 },
    { id: "w3", name: "Three", layout: null },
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

/** The panes of a layout in reading order. */
function leafIds(node: TilingLayoutNode): string {
  return node.kind === "leaf"
    ? node.id
    : node.kind === "group"
      ? node.members.map(leafIds).join(",")
      : `${leafIds(node.first)},${leafIds(node.second)}`;
}

/** Each workspace's panes and signature, the active one first. */
function setSignature(set: TilingWorkspaceSet): string {
  return [
    set.activeId,
    ...set.workspaces.map((workspace): string =>
      workspace.layout == null ? `${workspace.id}[]` : `${workspace.id}[${leafIds(workspace.layout)}] ${signature(workspace.layout)}`,
    ),
  ].join(" | ");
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
  /** Set mode: the workspace on screen at the start (default w1). */
  readonly start?: string;
  /**
   * Set mode: the host applies `onWorkspacesChange` (default), ignores the first one, answers each by committing at once
   * (`flushSync`) its own set instead (the one it holds, renamed), or applies a copy of each set it gets.
   */
  readonly applySet?: "now" | "ignore-first" | "flush-own" | "rebuild";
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
  const startSet: TilingWorkspaceSet = { ...SET, activeId: options.start ?? SET.activeId };
  let setsIgnored: number = 0;
  let held = { layout: W1, set: startSet, focus: options.focus ?? "A", maximize: options.maximize ?? null } as {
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
    const [set, setSet] = React.useState<TilingWorkspaceSet>(startSet);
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
          if (options.applySet === "flush-own") {
            flushSync((): void =>
              setSet((own: TilingWorkspaceSet): TilingWorkspaceSet => ({
                ...own,
                workspaces: own.workspaces.map((workspace) => ({ ...workspace, name: `${workspace.name}.` })),
              })),
            );
          } else if (options.applySet === "ignore-first" && setsIgnored === 0) {
            setsIgnored += 1;
          } else if (options.applySet === "rebuild") {
            setSet({ ...next });
          } else {
            setSet(next);
          }
          record(`workspaces ${setSignature(next)}`);
        }}
        onWorkspaceSwitch={(event: TilingWorkspaceSwitchEvent): void =>
          record(`switch ${event.from}->${event.to} ${event.via}`)
        }
        onMoveLeaf={(leafId: string, from: string, to: string): void => record(`move ${leafId} ${from}->${to}`)}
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
      layout: mode === "workspace-set" ? setSignature(held.set) : signature(held.layout),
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

/** The single-layout rows below: each command builds on the one before. */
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

  it("an ignored layout is reported exactly once, also after the move's idle settle", async (): Promise<void> => {
    const mounted = mount({ applyLayout: false });
    const start: number = mounted.log.length;
    await act(async (): Promise<void> => {
      // A move arms the idle settle; the host keeps its layout.
      mounted.handle().dispatch({ kind: "swap-panes", sourceLeafId: "B", targetLeafId: "C" });
      await new Promise<void>((resolve: () => void): void => {
        setTimeout(resolve, LAYOUT_RECONCILE_IDLE_MS * 2);
      });
    });
    expect(mounted.log.slice(start).filter((entry: string): boolean => entry.startsWith("layout "))).toEqual([
      `layout ${START}`,
    ]);
    expect(mounted.host().layout).toBe(START);
  });

  it("the next handler's collapse reports start from the commit, not from the ignored layout", async (): Promise<void> => {
    const mounted = mount({ applyLayout: false });
    expect(
      await perCommit(mounted, [
        { kind: "set-collapsed", leafId: "B", collapsed: true },
        { kind: "set-split-ratio", splitId: "root", ratio: 0.3 },
      ]),
    ).toEqual([
      "layout root=0.4 rest=0.5 col=0.5 collapsed B",
      "collapsed B true",
      "layout root=0.3 rest=0.5 col=0.5",
    ]);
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

  it("known: a reveal's switch the host ignores still leaves the revealed pane in the workspace's memory, and its arrival is reported", async (): Promise<void> => {
    // The host ignores the reveal's set (it stays on w1); the next switch to w2 comes back with H, not with F. The
    // memory is as before. The arrival's focus is reported at the switch, whatever the host does with the set, so a
    // host that stays on w1 then gets the stale report for the focus it applied.
    const mounted = mount({ mode: "workspace-set", applySet: "ignore-first" });
    expect(
      await perCommit(mounted, [
        { kind: "reveal-tile", tileId: "th" },
        { kind: "switch-workspace", workspaceId: "w2" },
      ]),
    ).toEqual([
      `workspaces ${setSignature({ ...SET, activeId: "w2" })}`,
      "switch w1->w2 reveal",
      "focus H switch",
      // The host took the focus and not the set: H is stale on w1.
      "focus A stale",
      `workspaces ${setSignature({ ...SET, activeId: "w2" })}`,
      "switch w1->w2 command",
      "focus H switch",
    ]);
    expect(mounted.host()).toMatchObject({ active: "w2", focus: "H" });
  });

  it("known: a host that applies a copy of the set gets a switch's arrival reported again by the commit", async (): Promise<void> => {
    // The commit knows a command's set by identity: a copy is a set the host made, whose arrival the commit reports.
    const mounted = mount({ mode: "workspace-set", applySet: "rebuild", applyFocus: false });
    expect(short(await perCommit(mounted, [{ kind: "switch-workspace", workspaceId: "w2" }]))).toEqual([
      "workspaces w2",
      "switch w1->w2 command",
      "focus F switch",
      "focus F switch",
    ]);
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

// ─── Set mode ────────────────────────────────────────────────────────────────────────────────────────────────────

/** A log with each set report shortened to its active workspace (the full set is compared between the two runs). */
function short(log: ReadonlyArray<string>): ReadonlyArray<string> {
  return log.map((entry: string): string => (entry.startsWith("workspaces ") ? entry.split(" | ")[0] : entry));
}

interface SetCase {
  readonly name: string;
  readonly commands: ReadonlyArray<TilingCommand>;
  readonly log: ReadonlyArray<string>;
}

/** Set mode: a switch or a set change reads the set the commands before it asked for, and so do the ones after it. */
const SET_CASES: ReadonlyArray<SetCase> = [
  {
    name: "away and back: focus B, switch w2, switch w1 ends on w1 with B focused",
    commands: [
      { kind: "focus-pane", leafId: "B" },
      { kind: "switch-workspace", workspaceId: "w2" },
      { kind: "switch-workspace", workspaceId: "w1" },
    ],
    log: [
      "focus B input",
      "workspaces w2",
      "switch w1->w2 command",
      "focus F switch",
      "workspaces w1",
      "switch w2->w1 command",
      "focus B switch",
    ],
  },
  {
    name: "maximize B, away and back: the maximize is not carried to w2 and comes back with w1",
    commands: [
      { kind: "maximize", leafId: "B" },
      { kind: "switch-workspace", workspaceId: "w2" },
      { kind: "switch-workspace", workspaceId: "w1" },
    ],
    log: [
      "maximize B input",
      "workspaces w2",
      "switch w1->w2 command",
      "focus F switch",
      "maximize null switch",
      "workspaces w1",
      "switch w2->w1 command",
      "focus A switch",
      "maximize B switch",
    ],
  },
  {
    name: "a switch, then a focus: the arrival is reported at the switch, before the focus",
    commands: [
      { kind: "switch-workspace", workspaceId: "w2" },
      { kind: "focus-pane", leafId: "H" },
    ],
    log: ["workspaces w2", "switch w1->w2 command", "focus F switch", "focus H input"],
  },
  {
    name: "a switch, then toggle-maximize: maximizes the pane the arrival focused",
    commands: [{ kind: "switch-workspace", workspaceId: "w2" }, { kind: "toggle-maximize" }],
    log: ["workspaces w2", "switch w1->w2 command", "focus F switch", "maximize F input"],
  },
  {
    name: "a switch, then an edit of w2's split: the edit lands in w2, the switch stays",
    commands: [
      { kind: "switch-workspace", workspaceId: "w2" },
      { kind: "set-split-ratio", splitId: "w2col", ratio: 0.3 },
    ],
    log: ["workspaces w2", "switch w1->w2 command", "focus F switch", "workspaces w2"],
  },
  {
    name: "a switch, then w2's collapsed pane expanded: reported once, against w2's layout",
    commands: [
      { kind: "switch-workspace", workspaceId: "w2" },
      { kind: "set-collapsed", leafId: "H", collapsed: false },
    ],
    log: ["workspaces w2", "switch w1->w2 command", "focus F switch", "workspaces w2", "collapsed H false"],
  },
  {
    name: "two layout edits: the second keeps the first",
    commands: [
      { kind: "set-split-ratio", splitId: "root", ratio: 0.3 },
      { kind: "set-split-ratio", splitId: "col", ratio: 0.3 },
    ],
    log: ["workspaces w1", "workspaces w1"],
  },
  {
    name: "a reveal in the workspace on screen, then toggle-maximize: maximizes the revealed pane",
    commands: [{ kind: "reveal-tile", tileId: "tb" }, { kind: "toggle-maximize" }],
    log: ["focus B input", "maximize B input"],
  },
  {
    name: "the focused pane moved to w2, then focus-current-or-last",
    commands: [
      { kind: "focus-pane", leafId: "B" },
      { kind: "move-leaf-to-workspace", leafId: "B", workspaceId: "w2", follow: false },
      { kind: "focus-current-or-last" },
    ],
    log: ["focus B input", "workspaces w1", "focus A stale"],
  },
];

describe("set mode: a batch reports what one command per commit reports", (): void => {
  for (const kind of ["controlled", "uncontrolled"] as const) {
    describe(kind, (): void => {
      for (const named of SET_CASES) {
        it(named.name, async (): Promise<void> => {
          const one = mount({ mode: "workspace-set", kind });
          const batched: ReadonlyArray<string> = batch(one, named.commands);
          await settle();
          cleanup();
          const each = mount({ mode: "workspace-set", kind });
          const committed: ReadonlyArray<string> = await perCommit(each, named.commands);
          expect(short(batched)).toEqual(named.log);
          expect(batched).toEqual(committed);
          expect(one.host()).toEqual(each.host());
        });
      }
    });
  }

  it("what a workspace left in the handler comes back with outlives the handler", async (): Promise<void> => {
    for (const kind of ["controlled", "uncontrolled"] as const) {
      const mounted = mount({ mode: "workspace-set", kind });
      batch(mounted, [{ kind: "focus-pane", leafId: "B" }, { kind: "switch-workspace", workspaceId: "w2" }]);
      await settle();
      expect(short(await perCommit(mounted, [{ kind: "switch-workspace", workspaceId: "w1" }]))).toEqual([
        "workspaces w1",
        "switch w2->w1 command",
        "focus B switch",
      ]);
      cleanup();
    }
  });

  it("a host that ignores the arrival's focus gets it once, at the switch", async (): Promise<void> => {
    const one = mount({ mode: "workspace-set", applyFocus: false });
    batch(one, [{ kind: "switch-workspace", workspaceId: "w2" }]);
    await settle();
    const each = mount({ mode: "workspace-set", applyFocus: false });
    await perCommit(each, [{ kind: "switch-workspace", workspaceId: "w2" }]);
    // The commit sees the held focus A inherited and stale on w2: its rule runs, its report does not.
    expect(short(one.log)).toEqual(["workspaces w2", "switch w1->w2 command", "focus F switch"]);
    expect(one.log).toEqual(each.log);
  });

  it("a host that ignores focus and maximize gets the stale reports of a move once, at the command", async (): Promise<void> => {
    // A is focused and maximized; the move sends it to w2. The set is applied, the focus and maximize are not: the
    // commit holds A, stale on w1, and has nothing more to report.
    const options: HostOptions = { mode: "workspace-set", applyFocus: false, applyMaximize: "never", maximize: "A" };
    const commands: ReadonlyArray<TilingCommand> = [
      { kind: "move-leaf-to-workspace", leafId: "A", workspaceId: "w2", follow: false },
    ];
    const one = mount(options);
    const batched: ReadonlyArray<string> = batch(one, commands);
    await settle();
    cleanup();
    const each = mount(options);
    const committed: ReadonlyArray<string> = await perCommit(each, commands);
    await settle();
    expect(short(batched)).toEqual(["workspaces w1", "focus B stale", "maximize null stale"]);
    expect(short(committed)).toEqual(short(batched));
    expect(each.host()).toMatchObject({ active: "w1", focus: "A", maximize: "A" });
  });

  it("an empty workspace: after a switch to it in the handler, the wrapper's own route answers", (): void => {
    const mounted = mount({ mode: "workspace-set" });
    expect(
      short(
        batch(mounted, [
          { kind: "switch-workspace", workspaceId: "w3" },
          { kind: "set-split-ratio", splitId: "root", ratio: 0.3 },
          { kind: "switch-workspace", workspaceId: "w2" },
        ]),
      ),
    ).toEqual(["workspaces w3", "switch w1->w3 command", "workspaces w2", "switch w3->w2 command", "focus F switch"]);
  });

  it("an empty workspace: the wrapper's commit inside the handler clears the requested set", (): void => {
    // The host answers each set by committing its own at once: the second switch reads that commit (w3), again.
    const mounted = mount({ mode: "workspace-set", start: "w3", kind: "uncontrolled", applySet: "flush-own" });
    expect(
      short(
        batch(mounted, [
          { kind: "switch-workspace", workspaceId: "w1" },
          { kind: "switch-workspace", workspaceId: "w1" },
        ]),
      ),
    ).toEqual(["workspaces w1", "switch w3->w1 command", "focus A stale", "workspaces w1", "switch w3->w1 command", "focus A stale"]);
  });
});

/** Let every timer and effect of the last commit run. */
async function settle(): Promise<void> {
  await act(async (): Promise<void> => {
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 5);
    });
  });
}

// ─── The property: a batch against one command per commit, through the real renderer ─────────────────────────────

/*
 * The domain. Each seeded walk of 2 to 4 commands runs as one batch and as one command per commit (awaited), from
 * the same start, and the two runs are compared:
 * - always: the host's end state (the layout or the whole set, focus, maximize, active workspace), after every timer
 *   has run, and each command's `canRun` answer, asked just before it is dispatched;
 * - the ordered log: only where neither run reports a switch or a stale value (a commit applies those rules at its
 *   own moment); otherwise each callback's own sequence, with focus and maximize reports of reason `switch` or `stale`
 *   left out;
 * - never: document focus (a maximize change or a switch moves it at the commit, and the panes of a new workspace
 *   mount only there).
 * Commands left out by name, with why, are in `LEFT_OUT`.
 */
const LEFT_OUT: Readonly<Record<string, string>> = {
  "set-sizing": "reads the committed DOM by design (fixed sizes are measured)",
  "acquire-space": "reads the committed DOM by design (it measures)",
  "focus-direction": "reads the committed geometry",
  "enter-move-mode, move-aim, commit-move-mode, cancel-move-mode":
    "move commands read `folded` from the commit, so after a layout edit in the handler they read the old fold",
  "a pane command after leaving an empty workspace in the handler": "no renderer is mounted there until the commit",
  "focus-pane, focus-jump, focus-cycle, focus-current-or-last after a command that changes the panes on screen":
    "each also moves document focus and is refused where it is there already or cannot go, which the committed DOM " +
    "decides (a pane the commit would show or hide); the named cases cover a focus after a maximize or a switch",
  "maximize, toggle-maximize, restore, swap-panes in the default-tile arms":
    "a maximize change or a swap moves document focus at the commit, and the default tile reports that focus as a " +
    "choice",
  "a walk in which one command per commit heals a stale focus or maximize before a later command":
    "the renderer heals a value a layout change left stale at its commit (a maximized group member hides the focused " +
    "one); in a batch a later command reads the stale value. Counted, and held under a tenth of the walks",
};

type Random = () => number;
const pick = <T,>(random: Random, values: ReadonlyArray<T>): T => values[Math.floor(random() * values.length)];

interface PropertyArm {
  readonly name: string;
  readonly mode: "single-layout" | "workspace-set";
  readonly kind: Kind;
  readonly defaultTile?: boolean;
  /** Start on the empty workspace: only workspace navigation (see `LEFT_OUT`). */
  readonly emptyStart?: boolean;
}

const PROPERTY_ARMS: ReadonlyArray<PropertyArm> = [
  { name: "single, controlled", mode: "single-layout", kind: "controlled" },
  { name: "single, uncontrolled", mode: "single-layout", kind: "uncontrolled" },
  { name: "set, controlled", mode: "workspace-set", kind: "controlled" },
  { name: "set, uncontrolled", mode: "workspace-set", kind: "uncontrolled" },
  { name: "single, controlled, default tile", mode: "single-layout", kind: "controlled", defaultTile: true },
  { name: "set, uncontrolled, default tile", mode: "workspace-set", kind: "uncontrolled", defaultTile: true },
  { name: "set, uncontrolled, from the empty workspace", mode: "workspace-set", kind: "uncontrolled", emptyStart: true },
];

const SINGLE_PANES = ["A", "B", "C", "D", "E"] as const;
const SET_PANES = ["A", "B", "C", "D", "E", "F", "H"] as const;
const WORKSPACES = ["w1", "w2", "w3"] as const;

/** One command of the arm's domain. */
function randomCommand(random: Random, arm: PropertyArm): TilingCommand {
  const panes: ReadonlyArray<string> = arm.mode === "workspace-set" ? SET_PANES : SINGLE_PANES;
  const navigation: ReadonlyArray<() => TilingCommand> = [
    (): TilingCommand => ({ kind: "switch-workspace", workspaceId: pick(random, WORKSPACES) }),
    (): TilingCommand => ({ kind: "cycle-workspace", direction: pick(random, ["next", "previous"] as const) }),
    (): TilingCommand => ({ kind: "reveal-tile", tileId: `t${pick(random, SET_PANES).toLowerCase()}` }),
  ];
  if (arm.emptyStart === true) {
    return pick(random, navigation)();
  }
  const pane = (): string => pick(random, panes);
  const splits: ReadonlyArray<string> = arm.mode === "workspace-set" ? ["root", "rest", "col", "w2col"] : ["root", "rest", "col"];
  const own: ReadonlyArray<() => TilingCommand> = [
    (): TilingCommand => ({ kind: "focus-pane", leafId: pane() }),
    (): TilingCommand => ({ kind: "focus-cycle", direction: pick(random, ["next", "previous"] as const) }),
    (): TilingCommand => ({ kind: "focus-jump", paneNumber: 1 + Math.floor(random() * 4) }),
    (): TilingCommand => ({ kind: "focus-current-or-last" }),
    (): TilingCommand => ({ kind: "toggle-maximize" }),
    (): TilingCommand => ({ kind: "maximize", leafId: pane() }),
    (): TilingCommand => ({ kind: "restore" }),
    (): TilingCommand => ({ kind: "set-split-ratio", splitId: pick(random, splits), ratio: pick(random, [0.3, 0.6]) }),
    (): TilingCommand => ({ kind: "toggle-split-axis", splitId: pick(random, splits) }),
    (): TilingCommand => ({ kind: "set-collapsed", leafId: pane(), collapsed: random() < 0.6 }),
    (): TilingCommand => ({ kind: "toggle-collapse", leafId: pane() }),
    (): TilingCommand => ({ kind: "group-tab-cycle", groupId: "G", direction: "next" }),
    (): TilingCommand => ({ kind: "swap-panes", sourceLeafId: pane(), targetLeafId: pane() }),
  ];
  const set: ReadonlyArray<() => TilingCommand> = [
    ...navigation,
    (): TilingCommand => ({
      kind: "move-leaf-to-workspace",
      leafId: pane(),
      workspaceId: pick(random, WORKSPACES),
      follow: random() < 0.5,
    }),
  ];
  return arm.mode === "workspace-set" && random() < 0.4 ? pick(random, set)() : pick(random, own)();
}

/** Walks in which an earlier command changes what a later one does: half the walks start from one of these. */
function templateWalk(random: Random, arm: PropertyArm): ReadonlyArray<TilingCommand> {
  if (arm.emptyStart === true) {
    const to: string = pick(random, ["w1", "w2"]);
    return pick(random, [
      [{ kind: "switch-workspace", workspaceId: to }],
      [{ kind: "reveal-tile", tileId: pick(random, ["th", "tc", "te"]) }],
      [{ kind: "switch-workspace", workspaceId: to }, { kind: "switch-workspace", workspaceId: "w3" }],
      [{ kind: "cycle-workspace", direction: "next" }, { kind: "cycle-workspace", direction: "next" }],
    ] as ReadonlyArray<ReadonlyArray<TilingCommand>>);
  }
  const panes: ReadonlyArray<string> = arm.mode === "workspace-set" ? SET_PANES : SINGLE_PANES;
  const x: string = pick(random, panes);
  const y: string = pick(random, panes);
  const shared: ReadonlyArray<ReadonlyArray<TilingCommand>> = [
    [{ kind: "focus-pane", leafId: x }, { kind: "toggle-maximize" }],
    [{ kind: "maximize", leafId: x }, { kind: "focus-pane", leafId: y }],
    [{ kind: "maximize", leafId: x }, { kind: "restore" }],
    [{ kind: "focus-pane", leafId: x }, { kind: "focus-pane", leafId: y }, { kind: "focus-current-or-last" }],
    [
      { kind: "set-split-ratio", splitId: "root", ratio: 0.3 },
      { kind: "set-split-ratio", splitId: pick(random, ["col", "rest"]), ratio: 0.6 },
    ],
    [{ kind: "set-collapsed", leafId: x, collapsed: true }, { kind: "set-split-ratio", splitId: "root", ratio: 0.3 }],
    [{ kind: "set-collapsed", leafId: x, collapsed: true }, { kind: "set-collapsed", leafId: x, collapsed: false }],
  ];
  const away: string = pick(random, ["w2", "w3"]);
  // A maximize left behind and found again: the rarest arrival report, so drawn more often.
  const maximizeAway: ReadonlyArray<TilingCommand> = [
    { kind: "maximize", leafId: x },
    { kind: "switch-workspace", workspaceId: away },
    { kind: "switch-workspace", workspaceId: "w1" },
  ];
  const set: ReadonlyArray<ReadonlyArray<TilingCommand>> = [
    [{ kind: "switch-workspace", workspaceId: "w2" }, randomCommand(random, arm)],
    [{ kind: "focus-pane", leafId: x }, { kind: "switch-workspace", workspaceId: away }, { kind: "switch-workspace", workspaceId: "w1" }],
    maximizeAway,
    maximizeAway,
    maximizeAway,
    [{ kind: "switch-workspace", workspaceId: "w2" }, { kind: "set-collapsed", leafId: "H", collapsed: false }],
    [{ kind: "move-leaf-to-workspace", leafId: x, workspaceId: "w2", follow: random() < 0.5 }, { kind: "focus-current-or-last" }],
    [{ kind: "reveal-tile", tileId: `t${y.toLowerCase()}` }, { kind: "toggle-maximize" }],
    [{ kind: "switch-workspace", workspaceId: "w2" }, { kind: "maximize", leafId: "F" }, { kind: "switch-workspace", workspaceId: "w1" }],
  ];
  return pick(random, arm.mode === "workspace-set" ? [...shared, ...set, ...set] : shared);
}

/** Focus commands: each also moves document focus, and is refused where it is there already or cannot go. */
const FOCUS_KINDS: ReadonlyArray<TilingCommand["kind"]> = ["focus-pane", "focus-jump", "focus-cycle", "focus-current-or-last"];
/** Commands that change which panes are on screen, or where (the commit draws it; document focus follows it). */
const ON_SCREEN_KINDS: ReadonlyArray<TilingCommand["kind"]> = [
  "maximize",
  "toggle-maximize",
  "restore",
  "group-tab-cycle",
  "set-collapsed",
  "toggle-collapse",
  "swap-panes",
  "switch-workspace",
  "cycle-workspace",
  "move-leaf-to-workspace",
  "reveal-tile",
];

/** Whether `command` may follow `before` in a walk of the arm (see `LEFT_OUT`). */
function inArm(arm: PropertyArm, before: ReadonlyArray<TilingCommand>, command: TilingCommand): boolean {
  if (arm.defaultTile === true && ["maximize", "toggle-maximize", "restore", "swap-panes"].includes(command.kind)) {
    return false;
  }
  return !(
    FOCUS_KINDS.includes(command.kind) &&
    before.some((earlier: TilingCommand): boolean => ON_SCREEN_KINDS.includes(earlier.kind))
  );
}

function randomWalk(random: Random, arm: PropertyArm): ReadonlyArray<TilingCommand> {
  const walk: TilingCommand[] = [];
  const add = (command: TilingCommand): void => {
    if (inArm(arm, walk, command)) {
      walk.push(command);
    }
  };
  if (random() < 0.5) {
    templateWalk(random, arm).forEach(add);
  }
  const length: number = Math.max(walk.length, 2 + Math.floor(random() * 3));
  for (let tries = 0; walk.length < length && tries < 40; tries += 1) {
    add(randomCommand(random, arm));
  }
  return walk.slice(0, 4);
}

interface WalkRun {
  readonly log: ReadonlyArray<string>;
  readonly verdicts: ReadonlyArray<boolean>;
  readonly host: ReturnType<Mounted["host"]>;
  /** One per commit: the stale reports a commit made before the walk's last command. */
  readonly healedBefore: ReadonlyArray<string>;
}

function optionsOf(arm: PropertyArm): HostOptions {
  return {
    mode: arm.mode,
    kind: arm.kind,
    defaultTile: arm.defaultTile,
    ...(arm.emptyStart === true ? { start: "w3" } : {}),
  };
}

async function runBatched(arm: PropertyArm, walk: ReadonlyArray<TilingCommand>): Promise<WalkRun> {
  const mounted = mount(optionsOf(arm));
  const start: number = mounted.log.length;
  const verdicts: boolean[] = [];
  act((): void => {
    for (const command of walk) {
      verdicts.push(mounted.handle().canRun(command));
      mounted.handle().dispatch(command);
    }
  });
  await settle();
  return { log: mounted.log.slice(start), verdicts, host: mounted.host(), healedBefore: [] };
}

async function runEach(arm: PropertyArm, walk: ReadonlyArray<TilingCommand>): Promise<WalkRun> {
  const mounted = mount(optionsOf(arm));
  const start: number = mounted.log.length;
  const verdicts: boolean[] = [];
  const healedBefore: string[] = [];
  for (let index = 0; index < walk.length; index += 1) {
    const from: number = mounted.log.length;
    await act(async (): Promise<void> => {
      verdicts.push(mounted.handle().canRun(walk[index]));
      mounted.handle().dispatch(walk[index]);
      await Promise.resolve();
    });
    if (index < walk.length - 1) {
      healedBefore.push(...mounted.log.slice(from).filter((entry: string): boolean => entry.endsWith(" stale")));
    }
  }
  await settle();
  return { log: mounted.log.slice(start), verdicts, host: mounted.host(), healedBefore };
}

/** A report's kind: the callback, and for focus and maximize the reason. */
function reportKind(entry: string): string {
  const words: ReadonlyArray<string> = entry.split(" ");
  return words[0] === "focus" || words[0] === "maximize" ? `${words[0]} ${words[words.length - 1]}` : words[0];
}

/** Each callback's own reports, without the focus and maximize a commit's rules made. */
function perCallback(log: ReadonlyArray<string>): Record<string, ReadonlyArray<string>> {
  const groups: Record<string, string[]> = {};
  for (const entry of log) {
    if (/^(focus|maximize) .* (switch|stale)$/.test(entry)) {
      continue;
    }
    const callback: string = entry.split(" ")[0];
    (groups[callback] ??= []).push(entry);
  }
  return groups;
}

const CHAIN_WALKS: number = Number(process.env.CHAIN_WALKS ?? 32);
const CHAIN_SEED: number = Number(process.env.CHAIN_SEED ?? 1974);
/** Walks per report kind, over every arm's batches. */
const kindCounts: Map<string, number> = new Map<string, number>();

/**
 * Floors per report kind, over all arms at the default walks and seed: about half the measured counts (printed with
 * `CHAIN_COUNTS=1`).
 */
const KIND_FLOORS: Readonly<Record<string, number>> = {
  layout: 35,
  workspaces: 60,
  switch: 49,
  collapsed: 21,
  "focus input": 33,
  "focus switch": 37,
  "focus stale": 16,
  "maximize input": 28,
  "maximize switch": 4,
};

describe("the property: a batch ends where one command per commit ends", (): void => {
  PROPERTY_ARMS.forEach((arm: PropertyArm, armIndex: number): void => {
    it(arm.name, async (): Promise<void> => {
      const problems: string[] = [];
      let healedWalks: number = 0;
      for (let index = 0; index < CHAIN_WALKS; index += 1) {
        const random: Random = seeded(CHAIN_SEED + armIndex * 1000 + index);
        const walk: ReadonlyArray<TilingCommand> = randomWalk(random, arm);
        const batched: WalkRun = await runBatched(arm, walk);
        cleanup();
        const each: WalkRun = await runEach(arm, walk);
        cleanup();
        for (const kind of new Set<string>(batched.log.map(reportKind))) {
          kindCounts.set(kind, (kindCounts.get(kind) ?? 0) + 1);
        }
        const label = `walk ${index} ${JSON.stringify(walk)}`;
        if (each.healedBefore.some((entry: string): boolean => !batched.log.includes(entry))) {
          healedWalks += 1; // left out by name (`LEFT_OUT`)
          continue;
        }
        if (JSON.stringify(batched.host) !== JSON.stringify(each.host)) {
          problems.push(`${label}\n  end state ${JSON.stringify(batched.host)}\n  per commit ${JSON.stringify(each.host)}`);
        }
        if (batched.verdicts.join() !== each.verdicts.join()) {
          problems.push(`${label}\n  canRun ${batched.verdicts.join()} per commit ${each.verdicts.join()}`);
        }
        const ruled: boolean = [...batched.log, ...each.log].some(
          (entry: string): boolean => entry.startsWith("switch ") || / (switch|stale)$/.test(entry),
        );
        const same: boolean = ruled
          ? JSON.stringify(perCallback(batched.log)) === JSON.stringify(perCallback(each.log))
          : batched.log.join("\n") === each.log.join("\n");
        if (!same) {
          problems.push(`${label}\n  batch ${JSON.stringify(batched.log)}\n  per commit ${JSON.stringify(each.log)}`);
        }
      }
      expect(problems).toEqual([]);
      expect(healedWalks).toBeLessThan(Math.max(2, CHAIN_WALKS / 10));
    }, 60_000);
  });

  it("floors: each report kind is met in enough walks", (): void => {
    if (process.env.CHAIN_COUNTS === "1") {
      console.log(JSON.stringify({ counts: Object.fromEntries(kindCounts), leftOut: LEFT_OUT }, null, 2));
    }
    if (CHAIN_WALKS < 32) {
      return;
    }
    const short: string[] = Object.entries(KIND_FLOORS)
      .filter(([kind, floor]: [string, number]): boolean => (kindCounts.get(kind) ?? 0) < floor)
      .map(([kind, floor]: [string, number]): string => `${kind}: ${kindCounts.get(kind) ?? 0} < ${floor}`);
    expect(short).toEqual([]);
  });
});
