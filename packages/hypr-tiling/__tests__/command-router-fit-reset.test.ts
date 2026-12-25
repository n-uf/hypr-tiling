/**
 * The two commands a host opts into with a prop: `fit-to-content` (`fitToContent`) and `reset-layout`
 * (`defaultLayout`).
 *
 * - Each is refused with `gate` until its prop is there, and no capability or default key turns it on.
 * - `fit-to-content` is a request: the router gives the same lone step whatever the layout, so asking (`canRun`)
 *   measures no pane. The renderer's fit gate and solver take it from there; here they run on the step's layout.
 * - `reset-layout` proposes the default layout, as `reset-workspace` proposes its seed: a step only where it differs.
 */
import { describe, expect, it, jest } from "@jest/globals";
import {
  canRunTilingCommand,
  routeTilingCommand,
  routeTilingCommandVerdict,
  type TilingCommandState,
} from "../engine/command-router";
import { stepTilingCommand, tilingReports } from "../engine/command-step";
import {
  commandRequiredCapability,
  isCommandEnabled,
  isWorkspaceNavigationCommand,
  resolveCommandGates,
  type TilingCommandGates,
} from "../engine/commands";
import { fitLayoutToContent } from "../engine/fit-layout";
import { canRunFitToContent, firstShortLeafId, fitStep } from "../engine/fit-step";
import { resolveInteractionCapabilities } from "../engine/interaction-capabilities";
import { WORKSPACE_KEY_BINDINGS } from "../engine/keybindings";
import { defaultPaneShortLabel } from "../engine/pane-short";
import type {
  TilingCommand,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingPaneShortEvent,
  TilingRendererMode,
} from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import type { TilingFitAxes, TilingFitToContent } from "../index";
import type { TilingRendererProps, TilingRendererWorkspaceSetProps } from "../react/types";
import { ALL_ON } from "./command-gates-fixture";

const FIT: TilingCommand = { kind: "fit-to-content" };
const RESET: TilingCommand = { kind: "reset-layout" };
const MODES: ReadonlyArray<TilingRendererMode> = ["single-layout", "workspace-set"];

const leaf = (id: string): TilingLayoutNode => ({ kind: "leaf", id, tileId: `t${id}` });
const column = (ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingLayoutNode => ({
  kind: "split",
  id: "col",
  axis: "vertical",
  ratio,
  first,
  second,
});
const LIVE: TilingLayoutNode = column(0.5, leaf("A"), leaf("B"));
const DEFAULT: TilingLayoutNode = column(0.7, leaf("A"), leaf("B"));
const SET: TilingWorkspaceSet = { activeId: "w1", workspaces: [{ id: "w1", name: "One", layout: LIVE }] };
const CONFIG: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 100 };
const CAPABILITY_GATES: TilingCommandGates = resolveCommandGates(resolveInteractionCapabilities(ALL_ON), "single-layout");

interface Options {
  readonly fit?: boolean;
  readonly defaultLayout?: TilingLayoutNode;
  readonly set?: TilingWorkspaceSet;
  readonly state?: Partial<TilingCommandState>;
}

/** A renderer's state with the props it was given: each gate is "the prop is there", as the renderer supplies it. */
function stateOf({ fit = false, defaultLayout, set, state = {} }: Options = {}): TilingCommandState {
  return {
    gates: { ...CAPABILITY_GATES, hasFitToContent: fit, hasDefaultLayout: defaultLayout != null },
    folded: false,
    layout: LIVE,
    ...(defaultLayout != null ? { defaultLayout } : {}),
    focusedLeafId: "A",
    maximizedLeafId: null,
    focusHistory: { entries: ["A"] },
    moveMode: null,
    domFocusLeafId: null,
    stage: { width: 1000, height: 800 },
    config: CONFIG,
    expectedTileIds: [],
    collapsedExtentPx: 28,
    measure: { paneSize: () => null, viewport: () => null, paneFocusable: () => true },
    workspaces: set != null ? { set, defaults: undefined, followMovedLeaf: false } : null,
    ...state,
  };
}

describe("the gates of fit-to-content and reset-layout", (): void => {
  it("each command requires its own prop's gate, and is no workspace command", (): void => {
    expect(commandRequiredCapability(FIT)).toBe("hasFitToContent");
    expect(commandRequiredCapability(RESET)).toBe("hasDefaultLayout");
    expect(isWorkspaceNavigationCommand(FIT)).toBe(false);
    expect(isWorkspaceNavigationCommand(RESET)).toBe(false);
  });

  it("no capability turns them on, in either mode: an absent gate reads as false", (): void => {
    for (const mode of MODES) {
      const gates: TilingCommandGates = resolveCommandGates(resolveInteractionCapabilities(ALL_ON), mode);
      expect(isCommandEnabled(FIT, gates)).toBe(false);
      expect(isCommandEnabled(RESET, gates)).toBe(false);
    }
  });

  it("each gate enables its command and not the other", (): void => {
    const fitOnly: TilingCommandGates = { ...CAPABILITY_GATES, hasFitToContent: true };
    const resetOnly: TilingCommandGates = { ...CAPABILITY_GATES, hasDefaultLayout: true };
    expect([isCommandEnabled(FIT, fitOnly), isCommandEnabled(RESET, fitOnly)]).toEqual([true, false]);
    expect([isCommandEnabled(FIT, resetOnly), isCommandEnabled(RESET, resetOnly)]).toEqual([false, true]);
  });

  it("no default key binding targets them", (): void => {
    const { bindings } = resolveInteractionCapabilities(ALL_ON).keyBindings;
    const kinds: ReadonlyArray<string> = [...bindings, ...WORKSPACE_KEY_BINDINGS].map((binding) => binding.command.kind);
    expect(kinds).not.toContain("fit-to-content");
    expect(kinds).not.toContain("reset-layout");
  });
});

describe("routing fit-to-content", (): void => {
  it("is refused with `gate` without the prop", (): void => {
    expect(routeTilingCommandVerdict(stateOf(), FIT)).toEqual({ refused: "gate" });
    expect(canRunTilingCommand(stateOf(), FIT)).toBe(false);
  });

  it("gives one lone request, in a single layout and in a set, folded or not, for any layout", (): void => {
    const states: ReadonlyArray<TilingCommandState> = [
      stateOf({ fit: true }),
      stateOf({ fit: true, set: SET }),
      stateOf({ fit: true, state: { folded: true } }),
      stateOf({ fit: true, state: { layout: leaf("A") } }),
      stateOf({ fit: true, state: { stage: { width: 0, height: 0 } } }),
    ];
    for (const state of states) {
      expect(routeTilingCommandVerdict(state, FIT)).toEqual({ step: { fitToContent: true } });
      expect(canRunTilingCommand(state, FIT)).toBe(canRunFitToContent(true));
    }
  });

  it("no other command's step asks for a fit", (): void => {
    const state: TilingCommandState = stateOf({ fit: true, defaultLayout: DEFAULT });
    expect(routeTilingCommand(state, RESET)).not.toHaveProperty("fitToContent");
    expect(routeTilingCommand(state, { kind: "focus-pane", leafId: "B" })).not.toHaveProperty("fitToContent");
  });

  it("asking and routing measure nothing: no `natural`, no `grows`, no measure port read", (): void => {
    const natural = jest.fn((): { width: number; height: number } => ({ width: 0, height: 300 }));
    const grows = jest.fn((): boolean => true);
    const fitToContent: TilingFitToContent = { natural, grows };
    const measure = {
      paneSize: jest.fn((): null => null),
      viewport: jest.fn((): null => null),
      paneFocusable: jest.fn((): boolean => true),
    };
    const state: TilingCommandState = stateOf({ fit: true, state: { measure } });
    expect(canRunTilingCommand(state, FIT)).toBe(true);
    expect(routeTilingCommand(state, FIT)).toEqual({ fitToContent: true });
    for (const read of [natural, grows, measure.paneSize, measure.viewport, measure.paneFocusable]) {
      expect(read).not.toHaveBeenCalled();
    }
    // The probe is live: running the fit does read them.
    fitLayoutToContent(state.layout, state.stage, state.config, fitToContent);
    expect(natural).toHaveBeenCalled();
    expect(grows).toHaveBeenCalled();
  });

  it("the request alone changes no state and makes no report: the fit's own commit does", (): void => {
    const state: TilingCommandState = stateOf({ fit: true });
    const result = stepTilingCommand(state, FIT);
    if (!result.ran) {
      throw new Error("the fit was refused");
    }
    expect(result.next.layout).toBe(state.layout);
    expect(tilingReports(state, result.next, result.cause)).toEqual([]);
  });

  it("the step drives the fit gate: run when it is open, held while a pane is dragged", (): void => {
    const open = { measured: true, paneDrag: false, springLoadRearming: false, dividerDrag: false, settled: true };
    const asked: boolean = routeTilingCommand(stateOf({ fit: true }), FIT)?.fitToContent === true;
    expect(fitStep(asked, open, true).action).toBe("run");
    expect(fitStep(asked, { ...open, paneDrag: true }, true).action).toBe("hold");
    const refused: boolean = routeTilingCommand(stateOf(), FIT)?.fitToContent === true;
    expect(fitStep(refused, open, true).action).toBe("idle");
  });
});

describe("routing reset-layout", (): void => {
  it("is refused with `gate` without the prop", (): void => {
    expect(routeTilingCommandVerdict(stateOf(), RESET)).toEqual({ refused: "gate" });
    expect(canRunTilingCommand(stateOf(), RESET)).toBe(false);
  });

  it("gives the default layout itself, and only that", (): void => {
    const state: TilingCommandState = stateOf({ defaultLayout: DEFAULT });
    expect(routeTilingCommandVerdict(state, RESET)).toEqual({ step: { layout: DEFAULT } });
    expect(routeTilingCommand(state, RESET)?.layout).toBe(DEFAULT);
    expect(canRunTilingCommand(state, RESET)).toBe(true);
  });

  it("changes nothing where the layout already equals the default, by structure", (): void => {
    const equal: TilingLayoutNode = JSON.parse(JSON.stringify(LIVE)) as TilingLayoutNode;
    const state: TilingCommandState = stateOf({ defaultLayout: equal });
    expect(routeTilingCommandVerdict(state, RESET)).toEqual({ refused: "no-change" });
    expect(canRunTilingCommand(state, RESET)).toBe(false);
  });

  it("does nothing in a workspace set, which has `reset-workspace`", (): void => {
    const verdict = routeTilingCommandVerdict(stateOf({ defaultLayout: DEFAULT, set: SET }), RESET);
    expect(verdict).toEqual({ refused: "rule" });
  });

  it("does nothing where the gate is on and there is no default layout", (): void => {
    const state: TilingCommandState = stateOf();
    const verdict = routeTilingCommandVerdict({ ...state, gates: { ...state.gates, hasDefaultLayout: true } }, RESET);
    expect(verdict).toEqual({ refused: "rule" });
  });

  it("refuses a malformed default layout, as a workspace seed is refused", (): void => {
    const malformed: ReadonlyArray<TilingLayoutNode> = [
      column(0.5, leaf("A"), leaf("A")),
      column(Number.NaN, leaf("A"), leaf("B")),
      column(1.5, leaf("A"), leaf("B")),
      leaf(""),
    ];
    for (const defaultLayout of malformed) {
      const state: TilingCommandState = stateOf({ defaultLayout });
      expect(routeTilingCommandVerdict(state, RESET)).toEqual({ refused: "rule" });
      expect(canRunTilingCommand(state, RESET)).toBe(false);
    }
  });

  it("reports one layout change, and moves a focus the default layout does not hold", (): void => {
    const state: TilingCommandState = stateOf({ defaultLayout: column(0.5, leaf("B"), leaf("C")) });
    const result = stepTilingCommand(state, RESET);
    if (!result.ran) {
      throw new Error("the reset was refused");
    }
    expect(tilingReports(state, result.next, result.cause)).toEqual([
      { kind: "layout", layout: state.defaultLayout },
      { kind: "focus", leafId: "B", reason: "stale" },
    ]);
  });

  it("a fit after a reset in one handler reads the default layout", (): void => {
    const state: TilingCommandState = stateOf({ fit: true, defaultLayout: DEFAULT });
    const reset = stepTilingCommand(state, RESET);
    if (!reset.ran) {
      throw new Error("the reset was refused");
    }
    const fit = stepTilingCommand(reset.next, FIT);
    if (!fit.ran) {
      throw new Error("the fit was refused");
    }
    expect(fit.step).toEqual({ fitToContent: true });
    expect(fit.next.layout).toBe(DEFAULT);
  });
});

describe("the report of a fit that leaves panes short", (): void => {
  /** Three panes that each want 300 px of a 400 px column, none under 200: every one comes up short. */
  const LAYOUT: TilingLayoutNode = {
    kind: "split",
    id: "outer",
    axis: "vertical",
    ratio: 0.3,
    first: leaf("A"),
    second: column(0.5, leaf("B"), leaf("C")),
  };

  it("names the first short leaf in tree reading order, applied, with the words for a fit", (): void => {
    const { layout, short } = fitLayoutToContent(
      LAYOUT,
      { width: 1000, height: 400 },
      { ...CONFIG, minPaneSizePx: 200, resizeFloor: "body" },
      { natural: () => ({ width: 0, height: 300 }) },
    );
    if (short == null) {
      throw new Error("no pane came up short");
    }
    const leafId: string | null = firstShortLeafId(layout, short);
    expect(leafId).toBe("A");
    const event: TilingPaneShortEvent = { cause: "fit-to-content", leafId: leafId!, applied: true, short };
    expect(event.short).toMatchObject({ code: "fit", pane: "tA", dimension: "height" });
    expect(defaultPaneShortLabel(event, "Logs")).toBe("Not enough height for Logs.");
  });
});

/** Compile-time checks, run by `pnpm typecheck`: each name is what a host writes, and each wrong use is refused. */
describe("the public types", (): void => {
  it("the pane-short causes are exactly three", (): void => {
    const words: Record<TilingPaneShortEvent["cause"], true> = { expand: true, drop: true, "fit-to-content": true };
    expect(Object.keys(words)).toHaveLength(3);
  });

  it("both modes take `fitToContent`; only a single layout takes `defaultLayout`", (): void => {
    const axes: TilingFitAxes = "vertical";
    const fitToContent: TilingFitToContent = { natural: () => ({ width: 0, height: 10 }), axes };
    const single: Pick<TilingRendererProps, "fitToContent" | "defaultLayout"> = { fitToContent, defaultLayout: DEFAULT };
    const set: Pick<TilingRendererWorkspaceSetProps, "fitToContent"> = { fitToContent };
    // @ts-expect-error a workspace set resets from `workspaceDefaults`
    const wrong: keyof TilingRendererWorkspaceSetProps = "defaultLayout";
    expect([single.fitToContent, set.fitToContent, wrong]).toEqual([fitToContent, fitToContent, "defaultLayout"]);
  });
});
