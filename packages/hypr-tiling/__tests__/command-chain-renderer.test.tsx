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
   * Set mode: the host applies `onWorkspacesChange` (default), ignores the first one, or answers each by committing
   * at once (`flushSync`) its own set instead: the one it holds, renamed.
   */
  readonly applySet?: "now" | "ignore-first" | "flush-own";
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

  it("known and unchanged: a reveal's switch the host ignores still leaves the revealed pane in the workspace's memory", async (): Promise<void> => {
    // The host ignores the reveal's set (it stays on w1); the next switch to w2 comes back with H, not with F.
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
