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

function mount(mode: TilingRendererMode, caps: TilingInteractionCapabilities, config: TilingLayoutConfig): Harness {
  const ref = React.createRef<TilingCommandHandle>();
  const container = document.createElement("div");
  document.body.appendChild(container);
  const flags: PaneFlags = {};
  let state = { set: SET, layout: W1, focused: "A" as string | null, maximized: null as string | null };
  let calls = 0;
  let setConfigOut: (config: TilingLayoutConfig) => void = (): void => undefined;
  let tickOut: () => void = (): void => undefined;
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
    const [set, setSet] = React.useState<TilingWorkspaceSet>(SET);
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
    const onSet = React.useMemo(() => counted(setSet), []);
    const onLayout = React.useMemo(() => counted(setLayout), []);
    const common = {
      ref,
      tiles: mode === "workspace-set" ? TILES : SINGLE_TILES,
      config: liveConfig,
      interaction,
      focusedLeafId: focused,
      onFocusedLeafChange: onFocused,
      maximizedLeafId: maximized,
      onMaximizedLeafChange: onMaximized,
      renderTile,
    };
    return mode === "workspace-set" ? (
      <TilingRenderer {...common} workspaces={set} onWorkspacesChange={onSet} workspaceDefaults={SEED} />
    ) : (
      <TilingRenderer {...common} layout={layout} onLayoutChange={onLayout} />
    );
  }

  render(<Host />, { container });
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

  it("each router input a commit changes tells the listeners and moves the version", (): void => {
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
      ["workspace", (): void => dispatch(harness, { kind: "switch-workspace", workspaceId: "w2" })],
      // The inner renderer remounted for w2: the listener still hears it.
      ["after the switch", (): void => dispatch(harness, { kind: "switch-workspace", workspaceId: "w1" })],
    ];
    const silent: string[] = [];
    for (const [name, change] of changes) {
      const count: number = watched.count();
      const version: number = watched.version();
      change();
      if (watched.count() === count || watched.version() === version) {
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
