/**
 * @jest-environment jsdom
 *
 * The mounted renderer keeps the router's promise. Over seeded command sequences (every kind, ids that exist and ids
 * that do not, no-op twins of each), in a workspace set with each capability knob off in turn, in a single layout and
 * in a folded layout:
 *
 * - `canRun`, asked just before a dispatch, is `true` exactly when the dispatch changes something the host or a pane
 *   can see (host state, a pane's move flags, the pane that holds document focus);
 * - a command `canRun` refused calls no host callback;
 * - a key is consumed (`preventDefault`) exactly when it changes something, outside move mode (which is modal);
 * - `subscribe` listeners are told on mount and after each commit that changes a router input (focus, maximize, move
 *   mode, the layout, the fold, the workspace), survive the inner renderer's remount on a workspace switch, and are not
 *   told for a re-render that changes none.
 *
 * jsdom has no layout: the viewport reports 1000×800.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { TILING_KEYMAP_DEFAULTS } from "../engine/pane-switching";
import type {
  ResolvedTilingKeyChord,
  TilingCommand,
  TilingCommandHandle,
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingRenderTileProps,
  TilingRendererMode,
  TilingTile,
} from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { ALL_COMMANDS, ALL_ON, CAPABILITY_KNOBS, withKnobOff } from "./command-gates-fixture";
import { seeded } from "./golden/cases";

type Random = () => number;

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
/** w1: A | ((B / C) | group G of D, E). */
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
const SEED: TilingWorkspaceSet = {
  activeId: "w1",
  workspaces: [
    { id: "w1", name: "One", layout: { ...W1, ratio: 0.6 } },
    { id: "w2", name: "Two", layout: leaf("F", "tf") },
  ],
};
const ROOMY: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 100 };
/** At 1000×800 no split fits two 600 px panes: the layout folds. */
const FOLDED: TilingLayoutConfig = { ...ROOMY, fold: { minPanePx: 600 } };

type PaneFlags = Record<string, Pick<TilingRenderTileProps, "isMoveSource" | "moveTargetPlacement" | "isCollapsed">>;

interface Harness {
  readonly handle: () => TilingCommandHandle;
  /** What the host and the panes see, document focus included. */
  readonly snapshot: () => string;
  /** Host callbacks called so far. */
  readonly calls: () => number;
  /** Whether a pane shows itself as the move source (move mode is open). */
  readonly moveModeOpen: () => boolean;
  readonly root: () => HTMLElement;
  readonly setConfig: (config: TilingLayoutConfig) => void;
  /** Re-render the host with the same props. */
  readonly rerender: () => void;
  /** The host replaces the workspace set it passes (workspace-set mode). */
  readonly setSet: (set: TilingWorkspaceSet) => void;
  /** The host replaces the tile map it passes. */
  readonly setTiles: (tiles: ReadonlyArray<TilingTile>) => void;
}

/** What a host does differently from the default one the other tests use. */
interface MountOptions {
  /** Mount inside `React.StrictMode`. */
  readonly strict?: boolean;
  /** The host takes this report and ignores it (the props stay as they were). */
  readonly ignore?: "set" | "layout";
  /** The workspace set the host starts with. */
  readonly set?: TilingWorkspaceSet;
  /** Pass a new, equal seed object on every render. */
  readonly inlineSeed?: boolean;
}

function quiet(caps: TilingInteractionCapabilities): TilingInteractionCapabilities {
  return {
    ...caps,
    customCursor: false,
    dragRecovery: { enable: false },
    paneSwitching: { ...caps.paneSwitching, showTabStrip: false, showSwitcherOverlay: false },
    workspaces: caps.workspaces === false ? false : { enable: true, switch: { transition: "none" } },
  };
}

function documentFocusLeaf(): string | null {
  return document.activeElement?.closest("[data-leaf-id]")?.getAttribute("data-leaf-id") ?? null;
}

function mount(
  mode: TilingRendererMode,
  caps: TilingInteractionCapabilities,
  config: TilingLayoutConfig,
  options: MountOptions = {},
): Harness {
  const ref = React.createRef<TilingCommandHandle>();
  const container = document.createElement("div");
  document.body.appendChild(container);
  const flags: PaneFlags = {};
  const startSet: TilingWorkspaceSet = options.set ?? SET;
  let state = { set: startSet, layout: W1, focused: "A" as string | null, maximized: null as string | null };
  let calls = 0;
  let setConfigOut: (config: TilingLayoutConfig) => void = (): void => undefined;
  let tickOut: () => void = (): void => undefined;
  let setSetOut: (set: TilingWorkspaceSet) => void = (): void => undefined;
  let setTilesOut: (tiles: ReadonlyArray<TilingTile>) => void = (): void => undefined;
  const interaction: TilingInteractionCapabilities = quiet(caps);

  const renderTile = (args: TilingRenderTileProps): React.ReactNode => {
    flags[args.leafId] = {
      isMoveSource: args.isMoveSource,
      moveTargetPlacement: args.moveTargetPlacement,
      isCollapsed: args.isCollapsed,
    };
    return (
      <article data-leaf-id={args.leafId} tabIndex={-1}>
        {args.tile.title}
      </article>
    );
  };

  function Host(): React.ReactElement {
    const [set, setSet] = React.useState<TilingWorkspaceSet>(startSet);
    const [tiles, setTiles] = React.useState<ReadonlyArray<TilingTile>>(
      mode === "workspace-set" ? TILES : SINGLE_TILES,
    );
    setSetOut = setSet;
    setTilesOut = setTiles;
    const [layout, setLayout] = React.useState<TilingLayoutNode>(W1);
    const [focused, setFocused] = React.useState<string | null>("A");
    const [maximized, setMaximized] = React.useState<string | null>(null);
    const [liveConfig, setLiveConfig] = React.useState<TilingLayoutConfig>(config);
    const [, setTick] = React.useState<number>(0);
    state = { set, layout, focused, maximized };
    setConfigOut = setLiveConfig;
    tickOut = (): void => setTick((tick: number): number => tick + 1);
    const counted =
      <T,>(setter: (value: T) => void) =>
      (value: T): void => {
        calls += 1;
        setter(value);
      };
    const onFocused = React.useMemo(() => counted(setFocused), []);
    const onMaximized = React.useMemo(() => counted(setMaximized), []);
    const onSet = React.useMemo(() => counted(options.ignore === "set" ? (): void => undefined : setSet), []);
    const onLayout = React.useMemo(() => counted(options.ignore === "layout" ? (): void => undefined : setLayout), []);
    const common = {
      ref,
      tiles,
      config: liveConfig,
      interaction,
      focusedLeafId: focused,
      onFocusedLeafChange: onFocused,
      maximizedLeafId: maximized,
      onMaximizedLeafChange: onMaximized,
      renderTile,
    };
    return mode === "workspace-set" ? (
      <TilingRenderer
        {...common}
        workspaces={set}
        onWorkspacesChange={onSet}
        workspaceDefaults={options.inlineSeed === true ? { ...SEED } : SEED}
      />
    ) : (
      <TilingRenderer {...common} layout={layout} onLayoutChange={onLayout} />
    );
  }

  render(
    options.strict === true ? (
      <React.StrictMode>
        <Host />
      </React.StrictMode>
    ) : (
      <Host />
    ),
    { container },
  );
  return {
    handle: (): TilingCommandHandle => ref.current!,
    snapshot: (): string => JSON.stringify({ state, flags, documentFocus: documentFocusLeaf() }),
    calls: (): number => calls,
    moveModeOpen: (): boolean => Object.values(flags).some((flag): boolean => flag.isMoveSource === true),
    root: (): HTMLElement => container,
    setConfig: (next: TilingLayoutConfig): void => {
      act((): void => setConfigOut(next));
    },
    rerender: (): void => {
      act((): void => tickOut());
    },
    setSet: (next: TilingWorkspaceSet): void => {
      act((): void => setSetOut(next));
    },
    setTiles: (next: ReadonlyArray<TilingTile>): void => {
      act((): void => setTilesOut(next));
    },
  };
}

// --- Seeded commands -----------------------------------------------------------------------------------------------

const LEAF_IDS = ["A", "B", "C", "D", "E", "F", "ZZ"] as const;
const SPLIT_IDS = ["root", "rest", "col", "ZZ"] as const;
const GROUP_IDS = ["G", "ZZ"] as const;
const WORKSPACE_IDS = ["w1", "w2", "wZ"] as const;
const TILE_IDS = ["ta", "tb", "tc", "td", "te", "tf", "tz"] as const;
const SIDES = ["left", "right", "up", "down"] as const;
const TURNS = ["next", "previous"] as const;

function pick<T>(random: Random, values: ReadonlyArray<T>): T {
  return values[Math.floor(random() * values.length)];
}

/**
 * A command of a random kind: the sample of that kind with its ids, numbers and directions redrawn, so a run meets
 * ids that exist and ids that do not, edges, no-op twins (the value already set) and real changes.
 */
function randomCommand(random: Random): TilingCommand {
  const sample: Record<string, unknown> = { ...pick(random, ALL_COMMANDS) };
  if (random() < 0.25) {
    return sample as unknown as TilingCommand;
  }
  for (const key of Object.keys(sample)) {
    const value: unknown = sample[key];
    if (key === "leafId" || key === "sourceLeafId" || key === "targetLeafId" || key === "memberId") {
      sample[key] = pick(random, LEAF_IDS);
    } else if (key === "leafIds") {
      sample[key] = [pick(random, LEAF_IDS), pick(random, LEAF_IDS)];
    } else if (key === "splitId") {
      sample[key] = pick(random, SPLIT_IDS);
    } else if (key === "groupId") {
      sample[key] = pick(random, GROUP_IDS);
    } else if (key === "workspaceId") {
      sample[key] = pick(random, WORKSPACE_IDS);
    } else if (key === "tileId") {
      sample[key] = pick(random, TILE_IDS);
    } else if (key === "direction") {
      sample[key] = (SIDES as ReadonlyArray<unknown>).includes(value) ? pick(random, SIDES) : pick(random, TURNS);
    } else if (key === "ratio") {
      sample[key] = pick(random, [0.3, 0.4, 0.5]);
    } else if (key === "count" || key === "paneNumber" || key === "memberNumber") {
      sample[key] = 1 + Math.floor(random() * 6);
    } else if (key === "delta") {
      sample[key] = typeof value === "number" && value < 1 ? pick(random, [-0.1, 0.1]) : pick(random, [-1, 1]);
    } else if (key === "collapsed") {
      sample[key] = random() < 0.5;
    }
  }
  return sample as unknown as TilingCommand;
}

interface Arm {
  readonly name: string;
  readonly mode: TilingRendererMode;
  readonly caps: TilingInteractionCapabilities;
  readonly config: TilingLayoutConfig;
}

const ARMS: ReadonlyArray<Arm> = [
  { name: "workspace set, all on", mode: "workspace-set", caps: ALL_ON, config: ROOMY },
  { name: "single layout, all on", mode: "single-layout", caps: ALL_ON, config: ROOMY },
  { name: "workspace set, folded", mode: "workspace-set", caps: ALL_ON, config: FOLDED },
  ...CAPABILITY_KNOBS.map(
    (knob): Arm => ({ name: `workspace set, ${knob.name} off`, mode: "workspace-set", caps: withKnobOff(knob.name), config: ROOMY }),
  ),
];

/** Steps per arm; `PREDICATE_STEPS` and `PREDICATE_SEED` run a deeper or different sweep by hand. */
const STEPS: number = Number(process.env.PREDICATE_STEPS ?? 45);
const RANDOM_SEED: number = Number(process.env.PREDICATE_SEED ?? 672);

describe("canRun, asked before a dispatch, says whether the dispatch changes anything", (): void => {
  for (const [index, arm] of ARMS.entries()) {
    it(arm.name, (): void => {
      const random: Random = seeded(RANDOM_SEED + index);
      const harness: Harness = mount(arm.mode, arm.caps, arm.config);
      const disagreements: string[] = [];
      let ran = 0;
      let refused = 0;
      for (let step = 0; step < STEPS; step += 1) {
        const command: TilingCommand = randomCommand(random);
        const predicted: boolean = harness.handle().canRun(command);
        const before: string = harness.snapshot();
        const callsBefore: number = harness.calls();
        act((): void => {
          harness.handle().dispatch(command);
        });
        const changed: boolean = harness.snapshot() !== before;
        if (predicted !== changed) {
          disagreements.push(`#${step} ${JSON.stringify(command)}: canRun ${predicted}, changed ${changed}`);
        }
        if (!predicted && harness.calls() !== callsBefore) {
          disagreements.push(`#${step} ${JSON.stringify(command)}: refused, yet a host callback ran`);
        }
        if (predicted) {
          ran += 1;
        } else {
          refused += 1;
        }
      }
      expect(disagreements).toEqual([]);
      // The arm is not empty either way.
      expect(ran).toBeGreaterThan(0);
      expect(refused).toBeGreaterThan(0);
    });
  }
});

// --- Keys ----------------------------------------------------------------------------------------------------------

interface Key {
  readonly code: string;
  readonly alt: boolean;
  readonly ctrl: boolean;
  readonly meta: boolean;
  readonly shift: boolean;
}

const KEYS: ReadonlyArray<Key> = [
  ...Object.values(TILING_KEYMAP_DEFAULTS).flatMap((chord: ResolvedTilingKeyChord | Omit<ResolvedTilingKeyChord, "code">): Key[] =>
    "code" in chord ? [chord] : ["Digit1", "Digit2", "Digit5", "Digit9"].map((code: string): Key => ({ ...chord, code })),
  ),
  { code: "KeyQ", alt: false, ctrl: false, meta: false, shift: false },
  { code: "Tab", alt: false, ctrl: false, meta: false, shift: false },
];

function press(key: Key): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    code: key.code,
    key: key.code,
    altKey: key.alt,
    ctrlKey: key.ctrl,
    metaKey: key.meta,
    shiftKey: key.shift,
    bubbles: true,
    cancelable: true,
  });
  act((): void => {
    (document.activeElement ?? document.body).dispatchEvent(event);
  });
  return event;
}

describe("a key is consumed exactly when it changes something", (): void => {
  for (const arm of ARMS.slice(0, 3)) {
    it(arm.name, (): void => {
      const random: Random = seeded(RANDOM_SEED + 1000);
      const harness: Harness = mount(arm.mode, arm.caps, arm.config);
      const disagreements: string[] = [];
      let consumed = 0;
      let leftAlone = 0;
      for (let step = 0; step < 80; step += 1) {
        // Keep the instance engaged: document focus inside it.
        if (!harness.root().contains(document.activeElement)) {
          act((): void => {
            harness.root().querySelector<HTMLElement>("[data-leaf-id]")?.focus();
          });
        }
        const modal: boolean = harness.moveModeOpen();
        const key: Key = pick(random, KEYS);
        const before: string = harness.snapshot();
        const event: KeyboardEvent = press(key);
        const changed: boolean = harness.snapshot() !== before;
        if (modal) {
          continue; // move mode is modal: it may keep a key that changes nothing
        }
        if (event.defaultPrevented !== changed) {
          disagreements.push(`#${step} ${JSON.stringify(key)}: consumed ${event.defaultPrevented}, changed ${changed}`);
        }
        if (event.defaultPrevented) {
          consumed += 1;
        } else {
          leftAlone += 1;
        }
      }
      expect(disagreements).toEqual([]);
      expect(consumed).toBeGreaterThan(0);
      expect(leftAlone).toBeGreaterThan(0);
    });
  }
});

// --- Notifications -------------------------------------------------------------------------------------------------

describe("subscribe tells when an answer may have changed", (): void => {
  function watch(harness: Harness): { count: () => number; version: () => number } {
    let count = 0;
    harness.handle().subscribe((): void => {
      count += 1;
    });
    return { count: (): number => count, version: (): number => harness.handle().version() };
  }

  function dispatch(harness: Harness, command: TilingCommand): void {
    act((): void => {
      harness.handle().dispatch(command);
    });
  }

  it("the version has moved by the time a host first reads it (told on mount)", (): void => {
    const harness: Harness = mount("workspace-set", ALL_ON, ROOMY);
    expect(harness.handle().version()).toBeGreaterThan(0);
  });

  it("each router input a commit changes tells the listeners once and moves the version once", (): void => {
    const harness: Harness = mount("workspace-set", ALL_ON, ROOMY);
    const watched = watch(harness);
    const changes: ReadonlyArray<[string, () => void]> = [
      ["focus", (): void => dispatch(harness, { kind: "focus-pane", leafId: "B" })],
      ["maximize", (): void => dispatch(harness, { kind: "maximize", leafId: "B" })],
      ["restore", (): void => dispatch(harness, { kind: "restore" })],
      ["move mode", (): void => dispatch(harness, { kind: "enter-move-mode", leafId: "A" })],
      ["move mode closed", (): void => dispatch(harness, { kind: "cancel-move-mode" })],
      ["layout", (): void => dispatch(harness, { kind: "set-split-ratio", splitId: "root", ratio: 0.3 })],
      ["fold", (): void => harness.setConfig(FOLDED)],
      ["unfold", (): void => harness.setConfig(ROOMY)],
      // A pane's minimum decides which moves fit: the config is a router input like the layout.
      ["config", (): void => harness.setConfig({ ...ROOMY, minPaneSizePx: 390 })],
      ["config back", (): void => harness.setConfig(ROOMY)],
      ["workspace", (): void => dispatch(harness, { kind: "switch-workspace", workspaceId: "w2" })],
      // The inner renderer remounted for w2: the listener still hears it.
      ["after the switch", (): void => dispatch(harness, { kind: "switch-workspace", workspaceId: "w1" })],
    ];
    const silent: string[] = [];
    for (const [name, change] of changes) {
      const count: number = watched.count();
      const version: number = watched.version();
      change();
      if (watched.count() - count !== 1 || watched.version() - version !== 1) {
        silent.push(name);
      }
    }
    expect(silent).toEqual([]);
  });

  it("a re-render that changes no router input tells no one", (): void => {
    for (const mode of ["workspace-set", "single-layout"] as const) {
      const harness: Harness = mount(mode, ALL_ON, ROOMY);
      const watched = watch(harness);
      const version: number = watched.version();
      harness.rerender();
      harness.rerender();
      expect({ mode, count: watched.count(), version: watched.version() }).toEqual({ mode, count: 0, version });
      cleanup();
    }
  });

  it("an unsubscribed listener is not told", (): void => {
    const harness: Harness = mount("single-layout", ALL_ON, ROOMY);
    let count = 0;
    const unsubscribe: () => void = harness.handle().subscribe((): void => {
      count += 1;
    });
    unsubscribe();
    dispatch(harness, { kind: "focus-pane", leafId: "B" });
    expect(count).toBe(0);
  });
});

// --- One notification per commit -----------------------------------------------------------------------------------

describe("a commit tells its listeners once", (): void => {
  const RATIO: TilingCommand = { kind: "set-split-ratio", splitId: "root", ratio: 0.3 };
  const FOCUS: TilingCommand = { kind: "focus-pane", leafId: "B" };
  const MAXIMIZE: TilingCommand = { kind: "maximize", leafId: "C" };
  const SWITCH: TilingCommand = { kind: "switch-workspace", workspaceId: "w2" };
  const MOVE: TilingCommand = { kind: "move-leaf-to-workspace", leafId: "B", workspaceId: "w2" };
  const SET_WITH_EMPTY: TilingWorkspaceSet = {
    ...SET,
    workspaces: [...SET.workspaces, { id: "w3", name: "Three", layout: null }],
  };
  const MODES = ["workspace-set", "single-layout"] as const;
  const STRICTNESS = [false, true] as const;

  /** What one change told: the listener calls and the move of `version()`. */
  interface Told {
    readonly calls: number;
    readonly version: number;
  }

  function observe(harness: Harness): (change: () => void) => Told {
    let calls = 0;
    harness.handle().subscribe((): void => {
      calls += 1;
    });
    return (change: () => void): Told => {
      const callsBefore: number = calls;
      const versionBefore: number = harness.handle().version();
      change();
      return { calls: calls - callsBefore, version: harness.handle().version() - versionBefore };
    };
  }

  function run(harness: Harness, ...commands: ReadonlyArray<TilingCommand>): void {
    act((): void => {
      for (const command of commands) {
        harness.handle().dispatch(command);
      }
    });
  }

  const ONCE: Told = { calls: 1, version: 1 };
  const NEVER: Told = { calls: 0, version: 0 };

  describe("in a workspace set, a commit that changes the layout and the set", (): void => {
    for (const strict of STRICTNESS) {
      for (const [name, command] of [
        ["a layout edit", RATIO],
        ["a switch", SWITCH],
        ["a pane moved to another workspace", MOVE],
      ] as const) {
        it(`${name} tells once${strict ? " (StrictMode)" : ""}`, (): void => {
          const harness: Harness = mount("workspace-set", ALL_ON, ROOMY, { strict });
          const told = observe(harness);
          expect(told((): void => run(harness, command))).toEqual(ONCE);
        });
      }
    }
  });

  it("a layout edit, a focus and a maximize in one handler tell once, in both modes", (): void => {
    for (const mode of MODES) {
      for (const strict of STRICTNESS) {
        const harness: Harness = mount(mode, ALL_ON, ROOMY, { strict });
        const told = observe(harness);
        expect({ mode, strict, ...told((): void => run(harness, RATIO, FOCUS, MAXIMIZE)) }).toEqual({
          mode,
          strict,
          ...ONCE,
        });
        cleanup();
      }
    }
  });

  it("a host's equal set or seed is not a change", (): void => {
    const set = mount("workspace-set", ALL_ON, ROOMY);
    const told = observe(set);
    // The same workspaces in a new set object, their layouts the host's own objects.
    expect(told((): void => set.setSet({ ...SET, workspaces: [...SET.workspaces] }))).toEqual(NEVER);
    cleanup();
    const seeded = mount("workspace-set", ALL_ON, ROOMY, { inlineSeed: true });
    const toldSeeded = observe(seeded);
    expect(toldSeeded((): void => seeded.rerender())).toEqual(NEVER);
    expect(toldSeeded((): void => seeded.rerender())).toEqual(NEVER);
  });

  it("a set whose layouts are new objects tells once (the renderer's layout is compared by identity)", (): void => {
    const harness: Harness = mount("workspace-set", ALL_ON, ROOMY);
    const told = observe(harness);
    const cloned: TilingWorkspaceSet = JSON.parse(JSON.stringify(SET)) as TilingWorkspaceSet;
    expect(told((): void => harness.setSet(cloned))).toEqual(ONCE);
  });

  it("a config with the same values is not a change; a different minimum is one, in both modes", (): void => {
    for (const mode of MODES) {
      const harness: Harness = mount(mode, ALL_ON, ROOMY);
      const told = observe(harness);
      expect({ mode, ...told((): void => harness.setConfig({ ...ROOMY })) }).toEqual({ mode, ...NEVER });
      expect({ mode, ...told((): void => harness.setConfig({ ...ROOMY, minPaneSizePx: 390 })) }).toEqual({
        mode,
        ...ONCE,
      });
      cleanup();
    }
  });

  it("the tiles the layout is expected to seat are an input; the same ids in a new array are not a change", (): void => {
    // The host ignores the layout report that heals the layout to the new tiles, so only the tile commit is left.
    const harness: Harness = mount("single-layout", ALL_ON, ROOMY, { ignore: "layout" });
    const told = observe(harness);
    expect(told((): void => harness.setTiles([...SINGLE_TILES]))).toEqual(NEVER);
    expect(told((): void => harness.setTiles([...SINGLE_TILES, { id: "tz", title: "Z" }]))).toEqual(ONCE);
    expect(told((): void => harness.setTiles([...SINGLE_TILES, { id: "tz", title: "Z" }]))).toEqual(NEVER);
  });

  describe("every other kind of commit tells once, or not at all", (): void => {
    it("a single layout tells once for focus, maximize, a layout edit and move mode", (): void => {
      for (const strict of STRICTNESS) {
        const harness: Harness = mount("single-layout", ALL_ON, ROOMY, { strict });
        const told = observe(harness);
        const seen: Told[] = [
          told((): void => run(harness, FOCUS)),
          told((): void => run(harness, RATIO)),
          told((): void => run(harness, { kind: "enter-move-mode", leafId: "A" })),
          told((): void => run(harness, { kind: "cancel-move-mode" })),
          told((): void => run(harness, MAXIMIZE)),
        ];
        expect({ strict, seen }).toEqual({ strict, seen: seen.map((): Told => ONCE) });
        cleanup();
      }
    });

    it("a workspace set tells once for focus, maximize, move mode, a fold and an edit to another workspace", (): void => {
      for (const strict of STRICTNESS) {
        const harness: Harness = mount("workspace-set", ALL_ON, ROOMY, { strict });
        const told = observe(harness);
        const seen: Told[] = [
          told((): void => run(harness, FOCUS)),
          told((): void => run(harness, { kind: "enter-move-mode", leafId: "A" })),
          told((): void => run(harness, { kind: "cancel-move-mode" })),
          told((): void => run(harness, MAXIMIZE)),
          told((): void => harness.setConfig(FOLDED)),
          told((): void => harness.setConfig(ROOMY)),
          told((): void =>
            harness.setSet({ ...SET, workspaces: [SET.workspaces[0], { id: "w2", name: "Two", layout: leaf("F2", "tf") }] }),
          ),
        ];
        expect({ strict, seen }).toEqual({ strict, seen: seen.map((): Told => ONCE) });
        cleanup();
      }
    });

    it("a host that ignores a report is told nothing for it, and once for a report it takes", (): void => {
      for (const [mode, ignore] of [
        ["workspace-set", "set"],
        ["single-layout", "layout"],
      ] as const) {
        const ignored = mount(mode, ALL_ON, ROOMY, { ignore });
        const toldIgnored = observe(ignored);
        expect({ mode, ...toldIgnored((): void => run(ignored, RATIO)) }).toEqual({ mode, ...NEVER });
        cleanup();
        const mixed = mount(mode, ALL_ON, ROOMY, { ignore });
        const toldMixed = observe(mixed);
        expect({ mode, ...toldMixed((): void => run(mixed, RATIO, FOCUS)) }).toEqual({ mode, ...ONCE });
        cleanup();
      }
    });

    it("an empty workspace tells once; the way back tells for its commit and once for the remounted renderer's first measure", (): void => {
      for (const strict of STRICTNESS) {
        const harness: Harness = mount("workspace-set", ALL_ON, ROOMY, { strict, set: SET_WITH_EMPTY });
        const told = observe(harness);
        const seen: Told[] = [
          told((): void => run(harness, { kind: "switch-workspace", workspaceId: "w3" })),
          told((): void => run(harness, { kind: "switch-workspace", workspaceId: "w1" })),
        ];
        expect({ strict, seen }).toEqual({ strict, seen: [ONCE, { calls: 2, version: 2 }] });
        cleanup();
      }
    });

    it("a re-render with the same props tells no one, StrictMode included", (): void => {
      for (const mode of MODES) {
        const harness: Harness = mount(mode, ALL_ON, ROOMY, { strict: true });
        const told = observe(harness);
        expect({ mode, ...told((): void => harness.rerender()) }).toEqual({ mode, ...NEVER });
        cleanup();
      }
    });

    it("a mount moves the version once, and the first measure of a sized container once more, StrictMode included", (): void => {
      for (const mode of MODES) {
        for (const strict of STRICTNESS) {
          const harness: Harness = mount(mode, ALL_ON, ROOMY, { strict });
          expect({ mode, strict, version: harness.handle().version() }).toEqual({ mode, strict, version: 2 });
          cleanup();
        }
      }
    });

    it("a command a listener dispatches is run, and the commit it makes is told too", (): void => {
      const harness: Harness = mount("workspace-set", ALL_ON, ROOMY);
      let calls = 0;
      harness.handle().subscribe((): void => {
        calls += 1;
        if (calls === 1) {
          harness.handle().dispatch({ kind: "maximize", leafId: "C" });
        }
      });
      act((): void => harness.handle().dispatch(FOCUS));
      expect(calls).toBe(2);
    });
  });

  describe("inside a notification, canRun answers for the commit just made", (): void => {
    /** The answers of every command kind, and the pane that holds document focus when they were read. */
    function read(harness: Harness): { readonly answers: ReadonlyArray<boolean> | null; readonly focus: string | null } {
      const handle: TilingCommandHandle | null = harness.handle() ?? null;
      return {
        answers: handle == null ? null : ALL_COMMANDS.map((command: TilingCommand): boolean => handle.canRun(command)),
        focus: documentFocusLeaf(),
      };
    }

    /** Commands that place document focus: where it moved after the notification, their answer may differ. */
    const PLACES_FOCUS = new Set<string>([
      "focus-pane",
      "focus-direction",
      "focus-cycle",
      "focus-jump",
      "focus-current-or-last",
    ]);

    /**
     * Commands that read a measured size or the drawn pane: a pane that mounts in this commit is measured and drawn
     * after it, and such a move is not reported (the handle's doc says so), so a commit that mounts panes leaves them out.
     */
    const READS_MEASURES = new Set<string>(["focus-pane", "enter-move-mode", "insert-adjacent", "set-sizing"]);

    function answersInsideMatchAfter(harness: Harness, change: () => void, mountsPanes: boolean = false): string[] {
      const inside: Array<ReturnType<typeof read>> = [];
      harness.handle().subscribe((): void => {
        inside.push(read(harness));
      });
      change();
      const after = read(harness);
      const problems: string[] = [];
      // A renderer that mounts measures its container after its first commit: that commit, and the measure's, each
      // tell once (the viewport's size is an input of `canRun`).
      const expectedTells: number = mountsPanes ? 2 : 1;
      if (inside.length !== expectedTells) {
        problems.push(`told ${inside.length} times`);
      }
      for (const [round, seen] of inside.entries()) {
        if (seen.answers == null) {
          problems.push(`#${round}: no handle`);
          continue;
        }
        for (const [index, command] of ALL_COMMANDS.entries()) {
          if (seen.focus !== after.focus && PLACES_FOCUS.has(command.kind)) {
            continue;
          }
          if (mountsPanes && READS_MEASURES.has(command.kind)) {
            continue;
          }
          if (seen.answers[index] !== after.answers![index]) {
            problems.push(`#${round}: ${command.kind} said ${String(seen.answers[index])}, after ${String(after.answers![index])}`);
          }
        }
      }
      return problems;
    }

    for (const strict of STRICTNESS) {
      it(`in a single layout${strict ? " (StrictMode)" : ""}`, (): void => {
        const harness: Harness = mount("single-layout", ALL_ON, ROOMY, { strict });
        const problems: string[] = [];
        for (const command of [FOCUS, MAXIMIZE, { kind: "restore" }, RATIO, { kind: "enter-move-mode", leafId: "A" }] as const) {
          for (const problem of answersInsideMatchAfter(harness, (): void => run(harness, command))) {
            problems.push(`${command.kind}: ${problem}`);
          }
        }
        expect(problems).toEqual([]);
      });

      it(`in a workspace set, an inner-only commit, a set commit and the remount from an empty workspace${strict ? " (StrictMode)" : ""}`, (): void => {
        const harness: Harness = mount("workspace-set", ALL_ON, ROOMY, { strict, set: SET_WITH_EMPTY });
        const problems: string[] = [];
        for (const [command, mountsPanes] of [
          [FOCUS, false],
          [{ kind: "enter-move-mode", leafId: "A" }, false],
          [{ kind: "cancel-move-mode" }, false],
          [RATIO, false],
          [MAXIMIZE, false],
          [{ kind: "restore" }, false],
          [SWITCH, false],
          [{ kind: "switch-workspace", workspaceId: "w3" }, false],
          // The inner renderer remounts from the empty workspace.
          [{ kind: "switch-workspace", workspaceId: "w1" }, true],
        ] as const) {
          for (const problem of answersInsideMatchAfter(harness, (): void => run(harness, command), mountsPanes)) {
            problems.push(`${command.kind}: ${problem}`);
          }
        }
        expect(problems).toEqual([]);
      });
    }
  });
});
