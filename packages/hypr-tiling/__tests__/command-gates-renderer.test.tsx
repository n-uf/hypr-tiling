/**
 * @jest-environment jsdom
 *
 * The renderer runs exactly the commands `resolveCommandGates` allows. The fixture gives every command kind
 * something to do, so "no effect" means "refused":
 *
 * - control: with every capability on, every kind has an effect;
 * - one knob off at a time, and single-layout mode: a kind has an effect exactly when
 *   `isCommandEnabled(command, resolveCommandGates(capabilities, mode))` says so, in both directions;
 * - a folded layout refuses all six move kinds;
 * - an equal but new `interaction` object keeps the renderer's command wiring (no new gates).
 *
 * The expected answer always comes from the function; no test here says which knob feeds which gate.
 * jsdom has no layout: the viewport reports 1000×800.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { commandRequiredCapability, isCommandEnabled, resolveCommandGates } from "../engine/commands";
import { resolveInteractionCapabilities } from "../engine/interaction-capabilities";
import type {
  TilingCommand,
  TilingCommandHandle,
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingRenderTileProps,
  TilingRendererMode,
  TilingTile,
} from "../react/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { ALL_ON, CAPABILITY_KNOBS, COMMAND_SAMPLES, PROP_GATED_KINDS, withKnobOff } from "./command-gates-fixture";

const CONTAINER = { width: 1000, height: 800 };
const originals: Array<[string, PropertyDescriptor | undefined]> = [];

beforeAll((): void => {
  // offsetWidth/Height give `set-sizing` a pane size to pin (jsdom lays nothing out).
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
/** The seed differs from the live set, so both resets have something to do. */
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

/** What a pane is told about itself, per leaf: the effects that live in the renderer, not the host's state. */
type PaneFlags = Record<string, Pick<TilingRenderTileProps, "isMoveSource" | "moveTargetPlacement" | "isCollapsed" | "isMultiSelected">>;

interface Harness {
  readonly handle: () => TilingCommandHandle;
  /** Select a pane (its group, for a member) in the multi-selection, as its header control would. */
  readonly select: (leafId: string) => void;
  readonly snapshot: () => string;
  readonly setConfig: (config: TilingLayoutConfig) => void;
  readonly setInteraction: (interaction: TilingInteractionCapabilities) => void;
}

/** The knobs, plus quiet settings that keep jsdom away from overlays, recovery timers and transitions. */
function quiet(caps: TilingInteractionCapabilities): TilingInteractionCapabilities {
  return {
    ...caps,
    customCursor: false,
    dragRecovery: { enable: false },
    paneSwitching: { ...caps.paneSwitching, showTabStrip: false, showSwitcherOverlay: false },
    workspaces: caps.workspaces === false ? false : { enable: true, switch: { transition: "none" } },
  };
}

function mount(
  mode: TilingRendererMode,
  caps: TilingInteractionCapabilities,
  config: TilingLayoutConfig,
  initialMaximized: string | null = null,
): Harness {
  const ref = React.createRef<TilingCommandHandle>();
  const flags: PaneFlags = {};
  const toggles: Record<string, () => void> = {};
  let state ={ set: SET, layout: W1, focused: "A" as string | null, maximized: initialMaximized };
  let setConfigOut: (config: TilingLayoutConfig) => void = (): void => undefined;
  let setInteractionOut: (interaction: TilingInteractionCapabilities) => void = (): void => undefined;

  const renderTile = (args: TilingRenderTileProps): React.ReactNode => {
    flags[args.leafId] = {
      isMoveSource: args.isMoveSource,
      moveTargetPlacement: args.moveTargetPlacement,
      isCollapsed: args.isCollapsed,
      isMultiSelected: args.isMultiSelected,
    };
    toggles[args.leafId] = args.onToggleMultiSelect;
    return <article data-leaf-id={args.leafId}>{args.tile.title}</article>;
  };

  function Host(): React.ReactElement {
    const [set, setSet] = React.useState<TilingWorkspaceSet>(SET);
    const [layout, setLayout] = React.useState<TilingLayoutNode>(W1);
    const [focused, setFocused] = React.useState<string | null>("A");
    const [maximized, setMaximized] = React.useState<string | null>(initialMaximized);
    const [liveConfig, setLiveConfig] = React.useState<TilingLayoutConfig>(config);
    const [interaction, setInteraction] = React.useState<TilingInteractionCapabilities>(quiet(caps));
    state = { set, layout, focused, maximized };
    setConfigOut = setLiveConfig;
    setInteractionOut = setInteraction;
    const common = {
      ref,
      // A single layout gets only the tiles it holds (F lives in w2).
      tiles: mode === "workspace-set" ? TILES : SINGLE_TILES,
      config: liveConfig,
      interaction,
      focusedLeafId: focused,
      onFocusedLeafChange: setFocused,
      maximizedLeafId: maximized,
      onMaximizedLeafChange: setMaximized,
      renderTile,
    };
    return mode === "workspace-set" ? (
      <TilingRenderer {...common} workspaces={set} onWorkspacesChange={setSet} workspaceDefaults={SEED} />
    ) : (
      <TilingRenderer {...common} layout={layout} onLayoutChange={setLayout} />
    );
  }

  render(<Host />);
  return {
    handle: (): TilingCommandHandle => ref.current!,
    select: (leafId: string): void => {
      act((): void => toggles[leafId]?.());
    },
    snapshot: (): string => JSON.stringify({ state, flags }),
    setConfig: (next: TilingLayoutConfig): void => {
      act((): void => setConfigOut(next));
    },
    setInteraction: (next: TilingInteractionCapabilities): void => {
      act((): void => setInteractionOut(next));
    },
  };
}

function dispatch(harness: Harness, command: TilingCommand): void {
  act((): void => {
    harness.handle().dispatch(command);
  });
}

/** What a command needs before it can do anything: focus history, a maximized pane, move mode. */
const SETUP: Partial<Record<TilingCommand["kind"], ReadonlyArray<TilingCommand>>> = {
  "focus-current-or-last": [
    { kind: "focus-pane", leafId: "B" },
    { kind: "focus-pane", leafId: "C" },
  ],
  restore: [{ kind: "maximize", leafId: "A" }],
  "move-aim": [{ kind: "enter-move-mode", leafId: "A" }],
  "commit-move-mode": [
    { kind: "enter-move-mode", leafId: "A" },
    { kind: "move-aim", direction: "right" },
  ],
  "cancel-move-mode": [{ kind: "enter-move-mode", leafId: "A" }],
};

/** The panes a command needs selected first (the multi-selection's own command). */
const SELECTED: Partial<Record<TilingCommand["kind"], ReadonlyArray<string>>> = {
  "group-multi-selection": ["B", "C"],
  "clear-multi-selection": ["B"],
};

/**
 * A maximized pane for the pane-switching kinds: with `focus` off they still move the maximized pane, so the
 * fixture gives them one (with nothing maximized and focus off they have nothing to do; see the state test below).
 */
const INITIAL_MAXIMIZED: Partial<Record<TilingCommand["kind"], string>> = {
  "focus-cycle": "A",
  "focus-jump": "A",
};

/** Mount, run the setup, then report whether `command` changed anything the host or a pane can see. */
function hasEffect(
  mode: TilingRendererMode,
  caps: TilingInteractionCapabilities,
  command: TilingCommand,
  options: { foldBeforeCommand?: boolean } = {},
): boolean {
  const harness: Harness = mount(mode, caps, ROOMY, INITIAL_MAXIMIZED[command.kind] ?? null);
  for (const step of SETUP[command.kind] ?? []) {
    dispatch(harness, step);
  }
  for (const leafId of SELECTED[command.kind] ?? []) {
    harness.select(leafId);
  }
  if (options.foldBeforeCommand === true) {
    harness.setConfig(FOLDED);
  }
  const before: string = harness.snapshot();
  dispatch(harness, command);
  const after: string = harness.snapshot();
  cleanup();
  return before !== after;
}

function allowed(caps: TilingInteractionCapabilities, mode: TilingRendererMode, command: TilingCommand): boolean {
  return isCommandEnabled(command, resolveCommandGates(resolveInteractionCapabilities(caps), mode));
}

const KINDS = Object.keys(COMMAND_SAMPLES) as Array<TilingCommand["kind"]>;

describe("the renderer runs exactly what resolveCommandGates allows", (): void => {
  it("control: with every capability on, every kind but the prop-gated ones has an effect in a workspace set", (): void => {
    const idle: string[] = KINDS.filter((kind): boolean => !hasEffect("workspace-set", ALL_ON, COMMAND_SAMPLES[kind]));
    // Without their props (this host gives none) the prop-gated kinds do nothing.
    expect(idle).toEqual(PROP_GATED_KINDS);
  });

  for (const knob of CAPABILITY_KNOBS) {
    it(`with ${knob.name} off, a kind has an effect exactly when the function allows it`, (): void => {
      const caps: TilingInteractionCapabilities = withKnobOff(knob.name);
      const disagreements: string[] = [];
      for (const kind of KINDS) {
        const command: TilingCommand = COMMAND_SAMPLES[kind];
        const ran: boolean = hasEffect("workspace-set", caps, command);
        if (ran !== allowed(caps, "workspace-set", command)) {
          disagreements.push(`${kind}: renderer ${ran ? "ran" : "refused"}`);
        }
      }
      expect(disagreements).toEqual([]);
    });
  }

  it("single-layout mode: a kind has an effect exactly when the function allows it (no workspace kind)", (): void => {
    const disagreements: string[] = [];
    for (const kind of KINDS) {
      const command: TilingCommand = COMMAND_SAMPLES[kind];
      const ran: boolean = hasEffect("single-layout", ALL_ON, command);
      if (ran !== allowed(ALL_ON, "single-layout", command)) {
        disagreements.push(`${kind}: renderer ${ran ? "ran" : "refused"}`);
      }
    }
    expect(disagreements).toEqual([]);
    // The arm is not empty: some kinds ran and the workspace kinds did not.
    expect(KINDS.some((kind): boolean => allowed(ALL_ON, "single-layout", COMMAND_SAMPLES[kind]))).toBe(true);
    expect(allowed(ALL_ON, "single-layout", COMMAND_SAMPLES["switch-workspace"])).toBe(false);
  });
});

describe("state the gates do not see", (): void => {
  it("with focus off and nothing maximized, pane switching has nothing to move, though its gate is on", (): void => {
    const caps: TilingInteractionCapabilities = withKnobOff("focus");
    for (const kind of ["focus-cycle", "focus-jump"] as const) {
      expect(allowed(caps, "workspace-set", COMMAND_SAMPLES[kind])).toBe(true);
      const harness: Harness = mount("workspace-set", caps, ROOMY);
      const before: string = harness.snapshot();
      dispatch(harness, COMMAND_SAMPLES[kind]);
      expect(harness.snapshot()).toBe(before);
      cleanup();
    }
  });
});

describe("a folded layout refuses the move commands", (): void => {
  const MOVE_KINDS = KINDS.filter((kind): boolean => commandRequiredCapability(COMMAND_SAMPLES[kind]) === "rearrangeEnabled");

  it("covers all six move kinds", (): void => {
    expect(MOVE_KINDS.sort()).toEqual(
      ["cancel-move-mode", "commit-move-mode", "enter-move-mode", "insert-adjacent", "move-aim", "swap-panes"].sort(),
    );
  });

  it("each move kind runs unfolded and does nothing once the layout folds, though its gate is on", (): void => {
    const refusedWhileFolded: string[] = [];
    for (const kind of MOVE_KINDS) {
      const command: TilingCommand = COMMAND_SAMPLES[kind];
      expect(allowed(ALL_ON, "workspace-set", command)).toBe(true);
      expect(hasEffect("workspace-set", ALL_ON, command)).toBe(true);
      if (!hasEffect("workspace-set", ALL_ON, command, { foldBeforeCommand: true })) {
        refusedWhileFolded.push(kind);
      }
    }
    expect(refusedWhileFolded.sort()).toEqual([...MOVE_KINDS].sort());
  });
});

describe("the renderer's command wiring keeps its identity", (): void => {
  it("an equal but new interaction object keeps the gates, and the command handle built on them", (): void => {
    // The single-layout handle is memoised on the command router, which depends on the gates.
    const harness: Harness = mount("single-layout", ALL_ON, ROOMY);
    const before: TilingCommandHandle = harness.handle();
    harness.setInteraction(quiet({ ...ALL_ON }));
    expect(harness.handle()).toBe(before);
    // The probe is live: a real gate change does make a new handle.
    harness.setInteraction(quiet(withKnobOff("maximize")));
    expect(harness.handle()).not.toBe(before);
  });
});
