/**
 * @jest-environment jsdom
 *
 * The pane title-bar controls run their commands. Maximize, collapse, the sizing modes and the acquire-space arrows
 * each do exactly what dispatching their command does: the same effect, the same reports, nothing where `canRun` is
 * false (their capability is off, or the press would change nothing), and they build on what the same handler asked
 * for earlier. The default tile's header buttons and a custom `renderTile`'s callbacks are the same commands.
 *
 * The expected command of each control, and its effect, are written out literally below: the oracle never reads the
 * renderer's own control table.
 *
 * jsdom has no layout: the viewport reports 1000×800 and every pane 300×300 (its offset size and its rect).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import * as paneControls from "../engine/pane-controls";
import type { TilingPaneControlsAvailability, TilingPaneControlsInputs } from "../engine/pane-controls";
import {
  annexDirection,
  collectGroups,
  findGroupContainingLeaf,
  findLeafById,
  readLeafNodeIds,
  setLeafCollapsed,
  setLeafSizing,
} from "../engine/state";
import { layoutsEqual } from "../engine/workspace-set";
import { DEAD_CONTROL_DIM, TILING_THEME_REGISTRY } from "../react/theme";
import type { TilingTheme } from "../react/theme";
import { CONFIGS, randomTree, seeded, tilesOf } from "./golden/cases";
import { classDeclaration, parseSheet, type SheetRule, themeToken } from "./helpers/css-cascade";
import type {
  TilingCommand,
  TilingCommandHandle,
  TilingFocusDirection,
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingRenderTileProps,
  TilingTile,
  TilingTitleBarSizingMode,
} from "../react/types";

/** The refused look the library gives where a theme names none: the `not-allowed` cursor. */
const REFUSED: string = "hpt-pane-control-refused";
/** A class that lights a control up under the pointer: a host's variant, or the library's own live classes. */
const LIGHTS_UP: RegExp = /(^|\s)(hover:|hpt-(arrow-key|pane-control)-live(\s|$))/;

/** The dim's rules, in the chrome stylesheet the renderer mounted. */
function dimRules(): ReadonlyArray<SheetRule> {
  const css: string | null | undefined = document.querySelector('style[data-hpt-style-id="hypr-tiling-chrome-cursor"]')?.textContent;
  return parseSheet(css ?? "").filter(({ selector }: SheetRule): boolean => selector.includes(DEAD_CONTROL_DIM));
}

const VIEWPORT = { width: 1000, height: 800 };
const PANE = 300;
const originals: Array<[object, string, PropertyDescriptor | undefined]> = [];

function rect(width: number, height: number): DOMRect {
  return {
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    toJSON: (): unknown => ({}),
  } as DOMRect;
}

beforeAll((): void => {
  for (const [name, value] of [
    ["clientWidth", VIEWPORT.width],
    ["clientHeight", VIEWPORT.height],
    ["offsetWidth", PANE],
    ["offsetHeight", PANE],
  ] as const) {
    originals.push([HTMLElement.prototype, name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: (): number => value });
  }
  originals.push([
    Element.prototype,
    "getBoundingClientRect",
    Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect"),
  ]);
  Object.defineProperty(Element.prototype, "getBoundingClientRect", {
    configurable: true,
    value(this: Element): DOMRect {
      return this.hasAttribute("data-leaf-id") ? rect(PANE, PANE) : rect(VIEWPORT.width, VIEWPORT.height);
    },
  });
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown; PointerEvent?: typeof PointerEvent };
  if (typeof globalScope.PointerEvent === "undefined") {
    class StubPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
        this.pointerType = init.pointerType ?? "mouse";
      }
    }
    globalScope.PointerEvent = StubPointerEvent as unknown as typeof PointerEvent;
  }
  if (typeof globalScope.ResizeObserver === "undefined") {
    globalScope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});

afterAll((): void => {
  for (const [owner, name, descriptor] of originals) {
    if (descriptor != null) {
      Object.defineProperty(owner, name, descriptor);
    }
  }
});

afterEach((): void => {
  cleanup();
  jest.restoreAllMocks();
});

const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId });
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "d", "e"].map(
  (id: string): TilingTile => ({ id: `t${id}`, title: id.toUpperCase() }),
);
/** A | (B / group G of D, E); B is pinned 200 px high. */
const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: leaf("A", "ta"),
  second: {
    kind: "split",
    id: "col",
    axis: "vertical",
    ratio: 0.5,
    first: { ...leaf("B", "tb"), sizing: { height: "static", heightPx: 200 } },
    second: { kind: "group", id: "G", activeMemberId: "D", members: [leaf("D", "td"), leaf("E", "te")] },
  },
};
const CONFIG: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 100 };
const ALL_ON: TilingInteractionCapabilities = {
  customCursor: false,
  dragRecovery: { enable: false },
  paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
  paneTitleBarControls: { sizing: true, acquireSpace: true, collapse: true },
};

interface Host {
  readonly handle: () => TilingCommandHandle;
  /** The render args each pane got last. */
  readonly args: Record<string, TilingRenderTileProps>;
  /** The render args each pane got first. */
  readonly firstArgs: Record<string, TilingRenderTileProps>;
  readonly layout: () => TilingLayoutNode;
  readonly maximized: () => string | null;
  readonly layoutReports: () => number;
  readonly maximizeReports: () => ReadonlyArray<string | null>;
  /** Each pane the host was told took focus. */
  readonly focusReports: () => ReadonlyArray<string | null>;
  /** Re-render the mounted host with other capabilities. */
  readonly setInteraction: (next: TilingInteractionCapabilities) => void;
  readonly container: HTMLElement;
}

interface MountOptions {
  readonly interaction?: TilingInteractionCapabilities;
  /** `false`: the default tile draws the panes. */
  readonly custom?: boolean;
  readonly maximized?: string | null;
  readonly layout?: TilingLayoutNode;
  readonly tiles?: ReadonlyArray<TilingTile>;
  readonly config?: TilingLayoutConfig;
  /** The theme the panes are drawn with (a full theme, as a host injects it). */
  readonly theme?: TilingTheme;
}

function mount(options: MountOptions = {}): Host {
  const ref = React.createRef<TilingCommandHandle>();
  const args: Record<string, TilingRenderTileProps> = {};
  const firstArgs: Record<string, TilingRenderTileProps> = {};
  const state = {
    layout: options.layout ?? LAYOUT,
    maximized: options.maximized ?? null,
    layoutReports: 0,
    setInteraction: (_next: TilingInteractionCapabilities): void => undefined,
  };
  const maximizeReports: Array<string | null> = [];
  const focusReports: Array<string | null> = [];
  const renderTile = (tileArgs: TilingRenderTileProps): React.ReactNode => {
    args[tileArgs.leafId] = tileArgs;
    firstArgs[tileArgs.leafId] ??= tileArgs;
    return (
      <article data-leaf-id={tileArgs.leafId} tabIndex={-1}>
        {tileArgs.tile.title}
      </article>
    );
  };
  function HostComponent(): React.ReactElement {
    const [layout, setLayout] = React.useState<TilingLayoutNode>(options.layout ?? LAYOUT);
    const [maximized, setMaximized] = React.useState<string | null>(options.maximized ?? null);
    const [interaction, setInteraction] = React.useState<TilingInteractionCapabilities>(options.interaction ?? ALL_ON);
    state.layout = layout;
    state.maximized = maximized;
    state.setInteraction = setInteraction;
    return (
      <TilingRenderer
        ref={ref}
        tiles={options.tiles ?? TILES}
        config={options.config ?? CONFIG}
        interaction={interaction}
        {...(options.theme == null ? {} : { theme: options.theme })}
        onFocusedLeafChange={(id: string | null): void => {
          focusReports.push(id);
        }}
        layout={layout}
        onLayoutChange={(next: TilingLayoutNode): void => {
          state.layoutReports += 1;
          setLayout(next);
        }}
        maximizedLeafId={maximized}
        onMaximizedLeafChange={(id: string | null): void => {
          maximizeReports.push(id);
          setMaximized(id);
        }}
        {...(options.custom === false ? {} : { renderTile })}
      />
    );
  }
  const { container } = render(<HostComponent />);
  return {
    handle: (): TilingCommandHandle => ref.current!,
    args,
    firstArgs,
    layout: (): TilingLayoutNode => state.layout,
    maximized: (): string | null => state.maximized,
    layoutReports: (): number => state.layoutReports,
    maximizeReports: (): ReadonlyArray<string | null> => maximizeReports,
    focusReports: (): ReadonlyArray<string | null> => focusReports,
    setInteraction: (next: TilingInteractionCapabilities): void => {
      act((): void => state.setInteraction(next));
    },
    container,
  };
}

function leafOf(layout: TilingLayoutNode, id: string): TilingLeafNode {
  const found: TilingLeafNode | null = findLeafById(layout, id);
  if (found == null) {
    throw new Error(`no leaf ${id}`);
  }
  return found;
}

function annexed(leafId: string, direction: TilingFocusDirection, from: TilingLayoutNode = LAYOUT): TilingLayoutNode {
  const horizontal: boolean = direction === "left" || direction === "right";
  return annexDirection(from, leafId, direction, {
    containerSizePx: horizontal ? VIEWPORT.width : VIEWPORT.height,
    gapPx: CONFIG.gapPx,
    minPaneSizePx: CONFIG.minPaneSizePx,
    crossSizePx: horizontal ? VIEWPORT.height : VIEWPORT.width,
  });
}

/** What the host sees after a press: compared between the control and `dispatch`. */
function hostView(host: Host): string {
  return JSON.stringify({
    layout: host.layout(),
    maximized: host.maximized(),
    layoutReports: host.layoutReports(),
    maximizeReports: host.maximizeReports(),
  });
}

interface Row {
  readonly name: string;
  readonly leafId: string;
  /** The control, as a custom tile presses it. */
  readonly press: (args: TilingRenderTileProps) => void;
  /** The default tile's header button for it (its accessible name). */
  readonly label: RegExp;
  readonly maximized?: string | null;
  readonly command: TilingCommand;
  readonly effect: (host: Host) => void;
}

const sizingRow = (leafId: string, mode: TilingTitleBarSizingMode, label: RegExp, effect: (host: Host) => void): Row => ({
  name: `sizing ${mode} on ${leafId}`,
  leafId,
  press: (args: TilingRenderTileProps): void => args.onSetSizingMode(mode),
  label,
  command: { kind: "set-sizing", leafId, mode },
  effect,
});

const arrowRow = (leafId: string, direction: TilingFocusDirection, label: RegExp): Row => ({
  name: `acquire ${direction} on ${leafId}`,
  leafId,
  press: (args: TilingRenderTileProps): void => args.onAcquireSpace(direction),
  label,
  command: { kind: "acquire-space", leafId, direction },
  effect: (host: Host): void => {
    const expected: TilingLayoutNode = annexed(leafId, direction);
    const changes: boolean = !layoutsEqual(expected, LAYOUT);
    expect(host.layoutReports()).toBe(changes ? 1 : 0);
    expect(layoutsEqual(host.layout(), changes ? expected : LAYOUT)).toBe(true);
  },
});

const ROWS: ReadonlyArray<Row> = [
  {
    name: "maximize on A",
    leafId: "A",
    press: (args: TilingRenderTileProps): void => args.onToggleMaximize(),
    label: /^maximize pane A$/,
    command: { kind: "toggle-maximize", leafId: "A" },
    effect: (host: Host): void => {
      expect(host.maximizeReports()).toEqual(["A"]);
      expect(host.layoutReports()).toBe(0);
    },
  },
  {
    name: "maximize on the maximized pane restores",
    leafId: "A",
    maximized: "A",
    press: (args: TilingRenderTileProps): void => args.onToggleMaximize(),
    label: /^restore pane A$/,
    command: { kind: "toggle-maximize", leafId: "A" },
    effect: (host: Host): void => {
      expect(host.maximizeReports()).toEqual([null]);
    },
  },
  {
    name: "collapse on A",
    leafId: "A",
    press: (args: TilingRenderTileProps): void => args.onToggleCollapse(),
    label: /^collapse pane A to titlebar$/,
    command: { kind: "toggle-collapse", leafId: "A" },
    effect: (host: Host): void => {
      expect(host.layoutReports()).toBe(1);
      expect(leafOf(host.layout(), "A").collapsed).toBe(true);
      expect(leafOf(host.layout(), "A").collapsedDimension).toBe("width");
    },
  },
  sizingRow("A", "static-width", /^Static width .*\(pane A\)$/, (host: Host): void => {
    expect(host.layoutReports()).toBe(1);
    expect(leafOf(host.layout(), "A").sizing).toEqual({ width: "static", widthPx: PANE });
  }),
  sizingRow("A", "static-height", /^Static height .*\(pane A\)$/, (host: Host): void => {
    expect(host.layoutReports()).toBe(1);
    expect(leafOf(host.layout(), "A").sizing).toEqual({ height: "static", heightPx: PANE });
  }),
  sizingRow("A", "static-both", /^Static both .*\(pane A\)$/, (host: Host): void => {
    expect(host.layoutReports()).toBe(1);
    expect(leafOf(host.layout(), "A").sizing).toEqual({
      width: "static",
      widthPx: PANE,
      height: "static",
      heightPx: PANE,
    });
  }),
  sizingRow("A", "flexible", /^Flexible .*\(pane A\)$/, (host: Host): void => {
    // A is flexible already: nothing to report.
    expect(host.layoutReports()).toBe(0);
  }),
  sizingRow("B", "flexible", /^Flexible .*\(pane B\)$/, (host: Host): void => {
    expect(host.layoutReports()).toBe(1);
    expect(leafOf(host.layout(), "B").sizing).toBeUndefined();
  }),
  arrowRow("A", "right", /^Acquire space to the right .*\(pane A\)$/),
  arrowRow("A", "left", /^Acquire space to the left .*\(pane A\)$/),
  arrowRow("A", "up", /^Acquire space upward .*\(pane A\)$/),
  arrowRow("A", "down", /^Acquire space downward .*\(pane A\)$/),
  arrowRow("B", "left", /^Acquire space to the left .*\(pane B\)$/),
  arrowRow("D", "up", /^Acquire space upward .*\(pane D\)$/),
];

describe("each title-bar control runs its command", () => {
  for (const row of ROWS) {
    it(`${row.name}: the effect written out, and what dispatching the command does`, () => {
      const viaControl: Host = mount({ maximized: row.maximized ?? null });
      act((): void => row.press(viaControl.args[row.leafId]));
      row.effect(viaControl);
      const controlView: string = hostView(viaControl);
      cleanup();
      const viaDispatch: Host = mount({ maximized: row.maximized ?? null });
      act((): void => {
        viaDispatch.handle().dispatch(row.command);
      });
      expect(hostView(viaDispatch)).toBe(controlView);
    });
  }

  it("every button in the default tile's header is a control of the table, and presses as its command", () => {
    const probe: Host = mount({ custom: false });
    const header: Element | null = probe.container.querySelector('[data-leaf-id="A"] header');
    expect(header).not.toBeNull();
    const labels: ReadonlyArray<string> = [...header!.querySelectorAll("button")].map(
      (button: HTMLButtonElement): string => button.getAttribute("aria-label") ?? "",
    );
    cleanup();
    expect(labels.length).toBe(10);
    for (const label of labels) {
      const row: Row | undefined = ROWS.find((candidate: Row): boolean => candidate.label.test(label));
      expect([label, row != null]).toEqual([label, true]);
      const viaButton: Host = mount({ custom: false, maximized: row!.maximized ?? null });
      const button: HTMLButtonElement | undefined = [
        ...viaButton.container.querySelectorAll<HTMLButtonElement>('[data-leaf-id="A"] header button'),
      ].find((candidate: HTMLButtonElement): boolean => candidate.getAttribute("aria-label") === label);
      act((): void => {
        fireEvent.click(button!);
      });
      row!.effect(viaButton);
      const buttonView: string = hostView(viaButton);
      cleanup();
      const viaDispatch: Host = mount({ custom: false, maximized: row!.maximized ?? null });
      act((): void => {
        viaDispatch.handle().dispatch(row!.command);
      });
      expect([label, hostView(viaDispatch)]).toEqual([label, buttonView]);
      cleanup();
    }
  });
});

describe("a control that would change nothing reports nothing", () => {
  it("FLEX on a flexible pane", () => {
    const host: Host = mount();
    expect(host.handle().canRun({ kind: "set-sizing", leafId: "A", mode: "flexible" })).toBe(false);
    act((): void => host.args.A.onSetSizingMode("flexible"));
    expect(host.layoutReports()).toBe(0);
  });

  it("the same pin twice", () => {
    const host: Host = mount();
    act((): void => host.args.A.onSetSizingMode("static-both"));
    expect(host.layoutReports()).toBe(1);
    act((): void => host.args.A.onSetSizingMode("static-both"));
    expect(host.layoutReports()).toBe(1);
  });

  it("an arrow toward an edge the pane already touches", () => {
    const host: Host = mount();
    expect(host.handle().canRun({ kind: "acquire-space", leafId: "A", direction: "left" })).toBe(false);
    act((): void => host.args.A.onAcquireSpace("left"));
    expect(host.layoutReports()).toBe(0);
  });

  it("collapse on a pane in a tab group", () => {
    const host: Host = mount();
    expect(host.handle().canRun({ kind: "toggle-collapse", leafId: "D" })).toBe(false);
    act((): void => host.args.D.onToggleCollapse());
    expect(host.layoutReports()).toBe(0);
  });
});

describe("a control follows its capability", () => {
  it("sizing off: onSetSizingMode does nothing", () => {
    const host: Host = mount({
      interaction: { ...ALL_ON, paneTitleBarControls: { sizing: false, acquireSpace: true, collapse: true } },
    });
    expect(host.handle().canRun({ kind: "set-sizing", leafId: "A", mode: "static-width" })).toBe(false);
    act((): void => host.args.A.onSetSizingMode("static-width"));
    expect(host.layoutReports()).toBe(0);
  });

  it("acquire-space off: onAcquireSpace does nothing", () => {
    const host: Host = mount({
      interaction: { ...ALL_ON, paneTitleBarControls: { sizing: true, acquireSpace: false, collapse: true } },
    });
    expect(host.handle().canRun({ kind: "acquire-space", leafId: "A", direction: "right" })).toBe(false);
    act((): void => host.args.A.onAcquireSpace("right"));
    expect(host.layoutReports()).toBe(0);
  });

  it("collapse off: onToggleCollapse does nothing", () => {
    const host: Host = mount({
      interaction: { ...ALL_ON, paneTitleBarControls: { sizing: true, acquireSpace: true, collapse: false } },
    });
    act((): void => host.args.A.onToggleCollapse());
    expect(host.layoutReports()).toBe(0);
  });

  it("maximize off: onToggleMaximize does nothing", () => {
    const host: Host = mount({ interaction: { ...ALL_ON, maximize: { enable: false } } });
    act((): void => host.args.A.onToggleMaximize());
    expect(host.maximizeReports()).toEqual([]);
  });
});

describe("a control builds on what the same handler asked for", () => {
  it("maximize after a maximize earlier in the handler restores, as dispatching the toggle does", () => {
    const viaControl: Host = mount();
    act((): void => {
      viaControl.handle().dispatch({ kind: "maximize", leafId: "B" });
      viaControl.args.B.onToggleMaximize();
    });
    expect(viaControl.maximizeReports()).toEqual(["B", null]);
    expect(viaControl.maximized()).toBe(null);
  });

  it("acquire-space after an edit earlier in the handler annexes the edited layout", () => {
    const host: Host = mount();
    act((): void => {
      host.handle().dispatch({ kind: "set-sizing", leafId: "B", mode: "flexible" });
      host.args.A.onAcquireSpace("right");
    });
    expect(host.layoutReports()).toBe(2);
    const expected: TilingLayoutNode = annexed("A", "right", setLeafSizing(LAYOUT, "B", undefined));
    expect(layoutsEqual(expected, annexed("A", "right"))).toBe(false);
    expect(layoutsEqual(host.layout(), expected)).toBe(true);
  });
});

describe("a callback held across renders acts on the layout of now", () => {
  it("a sizing callback from the first render keeps a host edit made since", () => {
    const host: Host = mount();
    const held: TilingRenderTileProps = host.firstArgs.A;
    act((): void => {
      host.handle().dispatch({ kind: "set-split-ratio", splitId: "root", ratio: 0.3 });
    });
    const edited: TilingLayoutNode = host.layout();
    expect(edited.kind === "split" && edited.ratio).toBe(0.3);
    act((): void => held.onSetSizingMode("static-width"));
    const after: TilingLayoutNode = host.layout();
    expect(after.kind === "split" && after.ratio).toBe(0.3);
    expect(leafOf(after, "A").sizing).toEqual({ width: "static", widthPx: PANE });
  });

  it("a collapse callback from the first render keeps a host edit made since", () => {
    const host: Host = mount();
    const held: TilingRenderTileProps = host.firstArgs.A;
    act((): void => {
      host.handle().dispatch({ kind: "set-split-ratio", splitId: "root", ratio: 0.3 });
    });
    act((): void => held.onToggleCollapse());
    const after: TilingLayoutNode = host.layout();
    expect(after.kind === "split" && after.ratio).toBe(0.3);
    expect(leafOf(after, "A").collapsed).toBe(true);
  });

  it("a maximize callback from the first render toggles from the maximize of now", () => {
    const host: Host = mount();
    const held: TilingRenderTileProps = host.firstArgs.A;
    act((): void => held.onToggleMaximize());
    expect(host.maximized()).toBe("A");
    act((): void => held.onToggleMaximize());
    expect(host.maximized()).toBe(null);
  });
});

// ---------------------------------------------------------------- the default tile draws what the router says

const ARROWS: ReadonlyArray<{ readonly direction: TilingFocusDirection; readonly label: RegExp }> = [
  { direction: "left", label: /^Acquire space to the left/ },
  { direction: "up", label: /^Acquire space upward/ },
  { direction: "down", label: /^Acquire space downward/ },
  { direction: "right", label: /^Acquire space to the right/ },
];

type Switch = "sizing" | "acquireSpace" | "collapse";

/** All three title-bar switches on, except `off`. */
function interactionWithout(off: Switch | null): TilingInteractionCapabilities {
  return {
    ...ALL_ON,
    paneTitleBarControls: { sizing: off !== "sizing", acquireSpace: off !== "acquireSpace", collapse: off !== "collapse" },
  };
}

/** A header button of the default tile, by its accessible name. */
function headerButton(container: HTMLElement, leafId: string, label: RegExp): HTMLButtonElement | null {
  return (
    [...container.querySelectorAll<HTMLButtonElement>(`[data-leaf-id="${leafId}"] header button`)].find(
      (button: HTMLButtonElement): boolean => label.test(button.getAttribute("aria-label") ?? ""),
    ) ?? null
  );
}

const collapseLabel = (leafId: string): RegExp => new RegExp(`^(collapse pane ${leafId} to titlebar|expand pane ${leafId})$`);

/**
 * The router never refuses a loose pane's collapse or expand, so no layout draws a dimmed collapse. This makes the
 * availability say `disabled` for the collapse of `leafIds` (the rest of its answer stays), so the renderer's dimmed
 * collapse is drawn; the spy is restored after each test.
 */
function refuseCollapseOf(...leafIds: ReadonlyArray<string>): void {
  const real = paneControls.paneControlsAvailability;
  jest.spyOn(paneControls, "paneControlsAvailability").mockImplementation(
    (inputs: TilingPaneControlsInputs): ReadonlyMap<string, TilingPaneControlsAvailability> =>
      new Map(
        [...real(inputs)].map(([leafId, availability]): [string, TilingPaneControlsAvailability] => [
          leafId,
          leafIds.includes(leafId) ? { ...availability, collapse: "disabled" } : availability,
        ]),
      ),
  );
}

/** One control the default tile can draw for a pane: its command, and how to find its button. */
interface DrawnControl {
  readonly name: string;
  readonly leafId: string;
  readonly command: TilingCommand;
  readonly label: RegExp;
}

function controlsOf(leafId: string): ReadonlyArray<DrawnControl> {
  return [
    ...ARROWS.map(
      (arrow): DrawnControl => ({
        name: `${leafId} ${arrow.direction}`,
        leafId,
        command: { kind: "acquire-space", leafId, direction: arrow.direction },
        label: arrow.label,
      }),
    ),
    { name: `${leafId} collapse`, leafId, command: { kind: "toggle-collapse", leafId }, label: collapseLabel(leafId) },
  ];
}

const isGateOff = (control: DrawnControl, off: Switch | null): boolean =>
  control.command.kind === "toggle-collapse" ? off === "collapse" : off === "acquireSpace";

/** The tile of every leaf, a group's hidden tabs included. */
function tileIdsOf(node: TilingLayoutNode): ReadonlyArray<string> {
  if (node.kind === "leaf") {
    return [node.tileId];
  }
  if (node.kind === "group") {
    return node.members.map((member: TilingLeafNode): string => member.tileId);
  }
  return [...tileIdsOf(node.first), ...tileIdsOf(node.second)];
}

const tilesOfLayout = (layout: TilingLayoutNode): ReadonlyArray<TilingTile> =>
  tileIdsOf(layout).map((id: string): TilingTile => ({ id, title: id }));

const PROPERTY_CONFIGS: ReadonlyArray<TilingLayoutConfig> = [CONFIGS.default!, CONFIGS.body!, CONFIGS.wide!];

/** Seeds of the generated layouts: the first six hold a tab group, the rest do not. */
const PROPERTY_SEEDS: ReadonlyArray<number> = [1, 9, 14, 16, 17, 33, 2, 3, 4, 7];

/** How a generated case differs from the plain one: a pane maximized, a pane collapsed, a configured fold. */
type Variant = "plain" | "max-member" | "max-loose" | "collapsed" | "fold";

const FOLDING: TilingLayoutConfig = { ...CONFIGS.default!, fold: { minPanePx: { width: 400, height: 300 } } };

/** The case of a seed under a variant, or `null` when the layout has no pane to vary (no group for a hidden tab). */
function propertyCase(seed: number, variant: Variant, off: Switch | null): MountOptions | null {
  const layout0: TilingLayoutNode = randomTree(seeded(seed * 7919), tilesOf(2 + (seed % 5)), true);
  const loose: string | undefined = readLeafNodeIds(layout0).find((id: string): boolean => findGroupContainingLeaf(layout0, id) == null);
  const group = collectGroups(layout0)[0];
  const hiddenTab: string | undefined = group?.members.find((member: TilingLeafNode): boolean => member.id !== group.activeMemberId)?.id;
  if ((variant === "max-member" && hiddenTab == null) || (variant !== "plain" && variant !== "max-member" && variant !== "fold" && loose == null)) {
    return null;
  }
  const layout: TilingLayoutNode = variant === "collapsed" ? setLeafCollapsed(layout0, loose!, true, 40) : layout0;
  return {
    custom: false,
    layout,
    tiles: tilesOfLayout(layout),
    config: variant === "fold" ? FOLDING : PROPERTY_CONFIGS[seed % PROPERTY_CONFIGS.length]!,
    interaction: interactionWithout(off),
    ...(variant === "max-member" ? { maximized: hiddenTab! } : variant === "max-loose" ? { maximized: loose! } : {}),
  };
}

describe("the default tile draws each control as the router answers for its command", () => {
  const tally = { live: 0, disabled: 0, hidden: 0, groupMember: 0, pressedLive: 0, pressedDisabled: 0, hiddenTabDrawn: 0, expand: 0, collapseDisabled: 0 };
  const VARIANTS: ReadonlyArray<Variant> = ["plain", "max-member", "max-loose", "collapsed", "fold"];

  for (const seed of PROPERTY_SEEDS) {
    for (const variant of VARIANTS) {
      for (const off of [null, "sizing", "acquireSpace", "collapse"] as const) {
        const options: MountOptions | null = propertyCase(seed, variant, off);
        if (options == null) {
          continue;
        }
        it(`seed ${seed}, ${variant}, switch off: ${off ?? "none"}`, () => {
        const layout: TilingLayoutNode = options.layout!;
        const host: Host = mount(options);
        const before: string = hostView(host);
        const drawn: Array<{ control: DrawnControl; button: HTMLButtonElement | null }> = [];
        // The panes are the ones the DOM draws, not the ones the code under test walks.
        const drawnIds: ReadonlyArray<string> = [
          ...new Set(
            [...host.container.querySelectorAll("[data-leaf-id]")].map((element: Element): string => element.getAttribute("data-leaf-id")!),
          ),
        ];
        expect(drawnIds.length).toBeGreaterThan(0);
        if (options.maximized != null) {
          expect(drawnIds).toContain(options.maximized);
        }
        for (const leafId of drawnIds) {
          const member: boolean = findGroupContainingLeaf(layout, leafId) != null;
          if (member && options.maximized === leafId) {
            tally.hiddenTabDrawn += 1;
          }
          for (const control of controlsOf(leafId)) {
            const button: HTMLButtonElement | null = headerButton(host.container, leafId, control.label);
            const runs: boolean = host.handle().canRun(control.command);
            const hiddenExpected: boolean = isGateOff(control, off) || (control.command.kind === "toggle-collapse" && member);
            // Hidden is exactly a gate refusal, or collapse on a group member.
            expect([control.name, button == null]).toEqual([control.name, hiddenExpected]);
            if (member) {
              tally.groupMember += 1;
            }
            if (button == null) {
              tally.hidden += 1;
              continue;
            }
            // A drawn control is enabled exactly when the router would run its command.
            expect([control.name, button.getAttribute("aria-disabled")]).toEqual([control.name, runs ? null : "true"]);
            expect(button.disabled).toBe(false);
            tally[runs ? "live" : "disabled"] += 1;
            if (!runs) {
              // A dead control never lights up: no hover class, and the dimmed look instead.
              expect([control.name, LIGHTS_UP.test(button.className)]).toEqual([control.name, false]);
              expect([control.name, button.className.includes(DEAD_CONTROL_DIM)]).toEqual([control.name, true]);
              if (control.command.kind === "toggle-collapse") {
                tally.collapseDisabled += 1;
              }
            }
            if (control.command.kind === "toggle-collapse" && /^expand /.test(button.getAttribute("aria-label") ?? "")) {
              tally.expand += 1;
            }
            drawn.push({ control, button });
          }
        }
        // The acquire-space group is not drawn when its switch is off, and the sizing group not when its switch is.
        for (const leafId of drawnIds) {
          const sizingGroup = host.container.querySelector(`[data-leaf-id="${leafId}"] [role="group"][aria-label="pane ${leafId} sizing"]`);
          expect([leafId, sizingGroup == null]).toEqual([leafId, off === "sizing"]);
        }
        // A press: an enabled control changes the layout as `dispatch` of its command does; a disabled one changes
        // nothing and reports nothing.
        const enabled = drawn.filter(({ button }): boolean => button!.getAttribute("aria-disabled") == null);
        const dead = drawn.filter(({ button }): boolean => button!.getAttribute("aria-disabled") === "true");
        const picks = [enabled[0], enabled[enabled.length - 1], dead[0], dead[dead.length - 1]].filter(
          (pick, index, all): boolean => pick != null && all.indexOf(pick) === index,
        );
        for (const pick of picks) {
          const press: Host = mount(options);
          const button: HTMLButtonElement = headerButton(press.container, pick!.control.leafId, pick!.control.label)!;
          act((): void => {
            fireEvent.click(button);
          });
          if (pick!.button!.getAttribute("aria-disabled") === "true") {
            tally.pressedDisabled += 1;
            expect([pick!.control.name, hostView(press)]).toEqual([pick!.control.name, before]);
            expect(press.layoutReports()).toBe(0);
          } else {
            tally.pressedLive += 1;
            const twin: Host = mount(options);
            act((): void => {
              twin.handle().dispatch(pick!.control.command);
            });
            expect([pick!.control.name, hostView(press)]).toEqual([pick!.control.name, hostView(twin)]);
            expect(press.layoutReports()).toBeGreaterThan(0);
          }
        }
        });
      }
    }
  }

  it("the cases above drew live, disabled and hidden controls, group members, a maximized hidden tab and an expand button, and no collapse dimmed", () => {
    expect(tally.live).toBeGreaterThan(20);
    expect(tally.disabled).toBeGreaterThan(5);
    expect(tally.hidden).toBeGreaterThan(20);
    expect(tally.groupMember).toBeGreaterThan(0);
    expect(tally.hiddenTabDrawn).toBeGreaterThan(0);
    expect(tally.expand).toBeGreaterThan(0);
    // A loose pane can always collapse or expand: beside a pinned sibling too, so no generated layout dims it.
    expect(tally.collapseDisabled).toBe(0);
    expect(tally.pressedLive).toBeGreaterThan(10);
    expect(tally.pressedDisabled).toBeGreaterThan(5);
  });
});

describe("the three approved cases of the default tile", () => {
  const sizingGroup = (host: Host, leafId: string): Element | null =>
    host.container.querySelector(`[data-leaf-id="${leafId}"] [role="group"][aria-label="pane ${leafId} sizing"]`);
  const acquireGroup = (host: Host, leafId: string): Element | null =>
    host.container.querySelector(`[data-leaf-id="${leafId}"] [role="group"][aria-label="pane ${leafId} acquire space"]`);

  it("sizing off: the FLEX / H / W / BOTH group is not drawn; the arrows and collapse are", () => {
    const on: Host = mount({ custom: false });
    expect(sizingGroup(on, "A")?.querySelectorAll("button").length).toBe(4);
    cleanup();
    const off: Host = mount({ custom: false, interaction: interactionWithout("sizing") });
    expect(sizingGroup(off, "A")).toBeNull();
    expect(sizingGroup(off, "B")).toBeNull();
    expect(acquireGroup(off, "A")?.querySelectorAll("button").length).toBe(4);
    expect(headerButton(off.container, "A", collapseLabel("A"))).not.toBeNull();
  });

  it("an arrow the router refuses stays in place, dimmed, `aria-disabled` and not `disabled`; the others stay live", () => {
    const host: Host = mount({ custom: false });
    const buttons: ReadonlyArray<HTMLButtonElement> = [
      ...acquireGroup(host, "A")!.querySelectorAll<HTMLButtonElement>("button"),
    ];
    // In place: the same four arrows in the same order as with every arrow live.
    expect(buttons.map((button: HTMLButtonElement): string => button.textContent ?? "")).toEqual(["←", "↑", "↓", "→"]);
    // A is the whole left column: it already reaches the left, top and bottom edges.
    for (const [index, direction] of ["left", "up", "down", "right"].entries()) {
      const button: HTMLButtonElement = buttons[index]!;
      const dead: boolean = direction !== "right";
      expect(host.handle().canRun({ kind: "acquire-space", leafId: "A", direction: direction as TilingFocusDirection })).toBe(!dead);
      expect(button.getAttribute("aria-disabled")).toBe(dead ? "true" : null);
      expect(button.disabled).toBe(false);
      expect(button.classList.contains(REFUSED)).toBe(dead);
      expect(button.className.includes(DEAD_CONTROL_DIM)).toBe(dead);
      // The dimmed look stands in for the hover classes: a dead arrow never lights up.
      expect(LIGHTS_UP.test(button.className)).toBe(!dead);
    }
  });

  it("a dead arrow swallows the press: its click changes nothing and reports nothing", () => {
    const host: Host = mount({ custom: false });
    const before: string = hostView(host);
    const left: HTMLButtonElement = headerButton(host.container, "A", ARROWS[0]!.label)!;
    expect(left.getAttribute("aria-disabled")).toBe("true");
    act((): void => {
      fireEvent.click(left);
    });
    expect(hostView(host)).toBe(before);
    expect(host.layoutReports()).toBe(0);
    // The same press on a live arrow changes the layout.
    act((): void => {
      fireEvent.click(headerButton(host.container, "A", ARROWS[3]!.label)!);
    });
    expect(host.layoutReports()).toBe(1);
  });

  it("after a press the arrows follow the new layout: the edge A has just reached is dimmed", () => {
    const host: Host = mount({ custom: false });
    const right = (): HTMLButtonElement => headerButton(host.container, "A", ARROWS[3]!.label)!;
    expect(right().getAttribute("aria-disabled")).toBeNull();
    act((): void => {
      fireEvent.click(right());
    });
    expect(host.handle().canRun({ kind: "acquire-space", leafId: "A", direction: "right" })).toBe(false);
    expect(right().getAttribute("aria-disabled")).toBe("true");
    expect(right().className).toContain(REFUSED);
  });

  it("acquire-space off: all four arrows and their group are gone, none left dimmed", () => {
    const host: Host = mount({ custom: false, interaction: interactionWithout("acquireSpace") });
    expect(acquireGroup(host, "A")).toBeNull();
    expect(host.container.querySelectorAll('[aria-disabled="true"]').length).toBe(0);
    expect(sizingGroup(host, "A")).not.toBeNull();
  });

  it("collapse is not drawn for a pane in a tab group, and is for a loose pane", () => {
    const host: Host = mount({ custom: false });
    // D is the shown tab of group G (E is its hidden one).
    expect(host.container.querySelector('[data-leaf-id="D"]')).not.toBeNull();
    expect(headerButton(host.container, "D", collapseLabel("D"))).toBeNull();
    expect(headerButton(host.container, "D", ARROWS[0]!.label)).not.toBeNull();
    for (const leafId of ["A", "B"]) {
      const collapse: HTMLButtonElement | null = headerButton(host.container, leafId, collapseLabel(leafId));
      expect(collapse).not.toBeNull();
      expect(collapse!.getAttribute("aria-disabled")).toBeNull();
    }
  });

  it("a hidden tab of a group, maximized, is drawn with its own answer: no collapse, arrows as canRun says", () => {
    const host: Host = mount({ custom: false, maximized: "E" });
    expect(host.container.querySelector('[data-leaf-id="E"]')).not.toBeNull();
    expect(headerButton(host.container, "E", collapseLabel("E"))).toBeNull();
    for (const control of controlsOf("E").filter((candidate: DrawnControl): boolean => candidate.command.kind === "acquire-space")) {
      const button: HTMLButtonElement | null = headerButton(host.container, "E", control.label);
      expect(button).not.toBeNull();
      expect([control.name, button!.getAttribute("aria-disabled")]).toEqual([
        control.name,
        host.handle().canRun(control.command) ? null : "true",
      ]);
    }
    // The group's drawn tab answers the same way once E is no longer the maximized one.
    expect(host.handle().canRun({ kind: "acquire-space", leafId: "E", direction: "down" })).toBe(false);
    expect(headerButton(host.container, "E", ARROWS[2]!.label)!.getAttribute("aria-disabled")).toBe("true");
  });

  it("the capability switches reach the controls of a mounted host, off and back on", () => {
    const host: Host = mount({ custom: false });
    const drawnAfter = (): { arrows: number; collapse: number } => ({
      arrows: ARROWS.filter((arrow): boolean => headerButton(host.container, "A", arrow.label) != null).length,
      collapse: headerButton(host.container, "A", collapseLabel("A")) == null ? 0 : 1,
    });
    expect(drawnAfter()).toEqual({ arrows: 4, collapse: 1 });
    host.setInteraction(interactionWithout("acquireSpace"));
    expect(drawnAfter()).toEqual({ arrows: 0, collapse: 1 });
    host.setInteraction(interactionWithout(null));
    expect(drawnAfter()).toEqual({ arrows: 4, collapse: 1 });
    host.setInteraction(interactionWithout("collapse"));
    expect(drawnAfter()).toEqual({ arrows: 4, collapse: 0 });
    host.setInteraction(interactionWithout(null));
    expect(drawnAfter()).toEqual({ arrows: 4, collapse: 1 });
  });

  it("the static sizing modes stay live, the active one included", () => {
    const host: Host = mount({ custom: false });
    const buttons: ReadonlyArray<HTMLButtonElement> = [...sizingGroup(host, "A")!.querySelectorAll<HTMLButtonElement>("button")];
    expect(buttons.length).toBe(4);
    for (const button of buttons) {
      expect([button.getAttribute("aria-label"), button.getAttribute("aria-disabled")]).toEqual([button.getAttribute("aria-label"), null]);
    }
    expect(buttons[0]!.getAttribute("aria-pressed")).toBe("true");
  });

  it("a press on the sizing mode shown pressed unpins the pane; it never stores the length the pane is drawn at", () => {
    const host: Host = mount({ custom: false });
    // B is pinned 200 px tall, so its H is shown pressed.
    const height: HTMLButtonElement = [...sizingGroup(host, "B")!.querySelectorAll<HTMLButtonElement>("button")][1]!;
    expect(height.getAttribute("aria-pressed")).toBe("true");
    act((): void => {
      fireEvent.click(height);
    });
    expect(leafOf(host.layout(), "B").sizing).toBeUndefined();
    expect(host.layoutReports()).toBe(1);
    // FLEX is now the pressed mode, and a press on it changes nothing.
    const flex: HTMLButtonElement = [...sizingGroup(host, "B")!.querySelectorAll<HTMLButtonElement>("button")][0]!;
    expect(flex.getAttribute("aria-pressed")).toBe("true");
    act((): void => {
      fireEvent.click(flex);
    });
    expect(host.layoutReports()).toBe(1);
  });
});

function pointer(target: EventTarget, type: string, x: number, y: number): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: x,
      clientY: y,
    }),
  );
}

const wait = (ms: number): Promise<void> =>
  new Promise<void>((resolve): void => {
    setTimeout(resolve, ms);
  });

const dragHeld = (host: Host): string | null =>
  host.container.querySelector("[data-hpt-viewport]")?.getAttribute("data-hpt-drag-held") ?? null;

describe("a press on a title-bar control never arms a drag", () => {
  /** Press `target`, move the pointer past the pickup threshold, and say what the viewport holds meanwhile. */
  async function pressAndMove(host: Host, target: Element): Promise<{ held: string | null }> {
    await act(async (): Promise<void> => {
      pointer(target, "pointerdown", 100, 20);
      await wait(10);
    });
    await act(async (): Promise<void> => {
      pointer(window, "pointermove", 140, 70);
      await wait(30);
    });
    const held: string | null = dragHeld(host);
    await act(async (): Promise<void> => {
      pointer(window, "pointerup", 140, 70);
      await wait(10);
    });
    return { held };
  }

  it("a press on the title bar itself picks the pane up (the control for the rest)", async () => {
    const host: Host = mount({ custom: false });
    const header: Element = host.container.querySelector('[data-leaf-id="A"] header')!;
    const result = await pressAndMove(host, header);
    expect(result.held).not.toBeNull();
  });

  it("a press on a dead arrow arms no drag", async () => {
    const host: Host = mount({ custom: false });
    const dead: HTMLButtonElement = headerButton(host.container, "A", ARROWS[1]!.label)!;
    expect(dead.getAttribute("aria-disabled")).toBe("true");
    const result = await pressAndMove(host, dead);
    expect(result.held).toBeNull();
    expect(host.layoutReports()).toBe(0);
  });

  it("nor does a press on a live arrow, or on collapse", async () => {
    for (const label of [ARROWS[3]!.label, collapseLabel("A")]) {
      const host: Host = mount({ custom: false });
      const button: HTMLButtonElement = headerButton(host.container, "A", label)!;
      expect(button.getAttribute("aria-disabled")).toBeNull();
      const result = await pressAndMove(host, button);
      expect(result.held).toBeNull();
      cleanup();
    }
  });
});

describe("the availability is asked when the layout or its inputs change, never per drag frame or focus move", () => {
  it("no verdict is asked across 30 drag frames, a focus move and a maximize; a layout commit asks once", async () => {
    const host: Host = mount({ custom: false });
    const asked = jest.spyOn(paneControls, "paneControlsAvailability");
    try {
      const header: Element = host.container.querySelector('[data-leaf-id="A"] header')!;
      await act(async (): Promise<void> => {
        pointer(header, "pointerdown", 100, 20);
        await wait(10);
      });
      for (let frame = 0; frame < 30; frame++) {
        await act(async (): Promise<void> => {
          pointer(window, "pointermove", 110 + frame * 4, 30 + frame * 3);
          await wait(2);
        });
      }
      expect(dragHeld(host)).not.toBeNull();
      await act(async (): Promise<void> => {
        pointer(window, "pointerup", 230, 120);
        await wait(10);
      });
      expect(asked).toHaveBeenCalledTimes(0);
      act((): void => {
        host.handle().dispatch({ kind: "focus-pane", leafId: "B" });
      });
      act((): void => {
        host.handle().dispatch({ kind: "maximize", leafId: "B" });
      });
      act((): void => {
        host.handle().dispatch({ kind: "restore" });
      });
      expect(asked).toHaveBeenCalledTimes(0);
      const reportsBefore: number = host.layoutReports();
      act((): void => {
        fireEvent.click(headerButton(host.container, "A", ARROWS[3]!.label)!);
      });
      expect(host.layoutReports()).toBe(reportsBefore + 1);
      expect(asked).toHaveBeenCalledTimes(1);
    } finally {
      asked.mockRestore();
    }
  });
});

describe("the disabled look is the theme's token, with a fallback", () => {
  const withToken = (controlDisabled: string | undefined): TilingTheme => {
    const base: TilingTheme = TILING_THEME_REGISTRY["neon-terminal"];
    const header: Record<string, string> = { ...base.paneHeader } as Record<string, string>;
    delete header.controlDisabled;
    return {
      ...base,
      id: "own-theme",
      paneHeader: { ...(header as unknown as TilingTheme["paneHeader"]), ...(controlDisabled == null ? {} : { controlDisabled }) },
    };
  };

  it("a theme's own token is applied to a dead arrow, in place of the fallback and of the hover classes", () => {
    const host: Host = mount({ custom: false, theme: withToken("own-dead-arrow") });
    const dead: HTMLButtonElement = headerButton(host.container, "A", ARROWS[0]!.label)!;
    expect(dead.getAttribute("aria-disabled")).toBe("true");
    expect(dead.className).toContain("own-dead-arrow");
    expect(dead.className).not.toContain(REFUSED);
    expect(dead.className).not.toMatch(LIGHTS_UP);
    expect(headerButton(host.container, "A", ARROWS[3]!.label)!.className).not.toContain("own-dead-arrow");
  });

  it("a theme without the token gets the not-allowed cursor and the dim, which leaves the element's own opacity alone", () => {
    const host: Host = mount({ custom: false, theme: withToken(undefined) });
    const dead: HTMLButtonElement = headerButton(host.container, "A", ARROWS[0]!.label)!;
    expect(dead.className).toContain(`${REFUSED} ${DEAD_CONTROL_DIM}`);
    expect(classDeclaration(REFUSED, "cursor")).toBe("not-allowed");
    expect(dead.className).not.toMatch(/(^|\s)opacity-/);
  });
});

describe("a collapse beside a pinned pane is live", () => {
  // Seed 4: the loose pane L-C is collapsed, the second child of a split whose first child, L-B, is pinned 190 px wide.
  const seedFour = (): MountOptions => propertyCase(4, "plain", null)!;
  const collapseOf = (host: Host, leafId: string): HTMLButtonElement => headerButton(host.container, leafId, collapseLabel(leafId))!;

  it("both panes' buttons are live, and L-C expands and collapses again with L-B's pin kept throughout", () => {
    const host: Host = mount(seedFour());
    expect(leafOf(host.layout(), "L-C").collapsed).toBe(true);
    for (const leafId of ["L-B", "L-C"]) {
      const collapse: HTMLButtonElement = collapseOf(host, leafId);
      expect(host.handle().canRun({ kind: "toggle-collapse", leafId })).toBe(true);
      expect(collapse.getAttribute("aria-disabled")).toBeNull();
      expect(collapse.className).not.toContain(DEAD_CONTROL_DIM);
    }
    const pin = leafOf(host.layout(), "L-B").sizing;
    expect(pin).toEqual({ width: "static", widthPx: 190 });
    act((): void => {
      fireEvent.click(collapseOf(host, "L-C"));
    });
    expect(leafOf(host.layout(), "L-C").collapsed).not.toBe(true);
    expect(leafOf(host.layout(), "L-B").sizing).toEqual(pin);
    act((): void => {
      fireEvent.click(collapseOf(host, "L-C"));
    });
    expect(leafOf(host.layout(), "L-C").collapsed).toBe(true);
    expect(leafOf(host.layout(), "L-B").sizing).toEqual(pin);
    expect(host.layoutReports()).toBe(2);
  });

  it("a collapse the availability refuses is drawn dimmed like a dead arrow, and its neighbour's live collapse is not", () => {
    // The router never refuses a loose pane's collapse; the stub makes the verdict `disabled` for L-C alone.
    refuseCollapseOf("L-C");
    const host: Host = mount(seedFour());
    const dimmed: HTMLButtonElement = collapseOf(host, "L-C");
    expect(dimmed.getAttribute("aria-disabled")).toBe("true");
    expect(dimmed.disabled).toBe(false);
    expect(dimmed.className).toContain(`${REFUSED} ${DEAD_CONTROL_DIM}`);
    expect(dimmed.className).not.toMatch(LIGHTS_UP);
    // L-C is drawn collapsed, so its resting classes are the theme's active ones.
    expect(dimmed.className).toContain("hpt-pane-control-active");
    const live: HTMLButtonElement = collapseOf(host, "L-B");
    expect(live.getAttribute("aria-disabled")).toBeNull();
    expect(live.className).toMatch(LIGHTS_UP);
    expect(live.className).not.toContain(DEAD_CONTROL_DIM);
  });
});

describe("the renderer chooses between a theme's looks; it never edits one", () => {
  /** A theme with no `controlDisabled`, so the fallback look really is what the dead control gets. */
  const NEUTRAL: TilingTheme = ((): TilingTheme => {
    const base: TilingTheme = TILING_THEME_REGISTRY["neon-terminal"];
    const header: Record<string, string> = { ...base.paneHeader } as Record<string, string>;
    delete header.controlDisabled;
    return { ...base, id: "own-theme", paneHeader: header as unknown as TilingTheme["paneHeader"] };
  })();
  const own: TilingTheme = {
    ...NEUTRAL,
    paneHeader: { ...NEUTRAL.paneHeader, controlDisabled: "own-dead-look" },
  };

  describe("by property: every header control of generated layouts, with a theme whose every token is marked", () => {
    // Each token is a run of classes no other token holds: variant chains a theme may write (hover, press, a named
    // group, a bracketed variant, a device query, `aria-disabled:`, the `!` marker), each on a utility of its own.
    const WRAPPERS: ReadonlyArray<string> = ["", "dark:", "md:", "supports-[hover:hover]:", "[@media(hover:hover)]:"];
    const CHAINS: ReadonlyArray<string> = ["", "hover:", "active:", "group-hover/x:", "peer-hover:", "[&:hover_*]:", "has-[:active]:", "aria-disabled:", "group-hover:"];
    const marked = (name: string, extra: ReadonlyArray<string>): string => {
      const classes: string[] = [...extra];
      let serial = 0;
      for (const wrapper of WRAPPERS) {
        for (const chain of CHAINS) {
          serial += 1;
          const utility = `${name}-u${serial}`;
          const forms: ReadonlyArray<string> = [utility, `!${utility}`, `${utility}!`];
          classes.push(`${wrapper}${chain}${forms[serial % forms.length]!}`);
        }
      }
      return classes.join(" ");
    };
    // A real class per token too, none setting what another token applied with it sets. The focus token carries the
    // ring, which every header control takes from it, whatever its kind and state.
    const TOKENS = {
      controlFocus: marked("focus", ["focus-visible:ring-2", "dark:focus-visible:ring-sky-400"]),
      controlIdle: marked("idle", ["border-white/20"]),
      controlIdleEnabled: marked("idle-live", ["cursor-pointer", "hover:bg-red-500"]),
      controlActive: marked("active", ["bg-cyan-400/15"]),
      controlActiveEnabled: marked("active-live", ["cursor-pointer", "hover:bg-cyan-400/30"]),
      controlDisabled: marked("refused", ["cursor-not-allowed", "[--hpt-control-dim:0.5]"]),
    } as const;
    const MARKED: TilingTheme = { ...NEUTRAL, id: "marked", paneHeader: { ...NEUTRAL.paneHeader, ...TOKENS } };
    const classesOf = (token: string): string[] => token.split(/\s+/);

    type Kind = "arrow" | "collapse" | "maximize" | "sizing";
    const kindOf = (button: HTMLButtonElement): Kind => {
      const label: string = button.getAttribute("aria-label") ?? "";
      if (/^Acquire space/.test(label)) {
        return "arrow";
      }
      if (/^(collapse|expand) pane/.test(label)) {
        return "collapse";
      }
      if (/^(maximize|restore) pane/.test(label)) {
        return "maximize";
      }
      return "sizing";
    };

    const tally = { refusedArrow: 0, liveArrow: 0, refusedCollapse: 0, liveCollapse: 0, refusedPressed: 0, livePressed: 0, maximize: 0, sizing: 0 };
    const VARIANTS: ReadonlyArray<Variant> = ["plain", "collapsed", "max-loose"];

    for (const seed of PROPERTY_SEEDS) {
      for (const variant of VARIANTS) {
        const options: MountOptions | null = propertyCase(seed, variant, null);
        if (options == null) {
          continue;
        }
        it(`seed ${seed}, ${variant}`, () => {
          // Every other pane's collapse is refused, so a refused and a live collapse are drawn side by side.
          const refusedCollapse: ReadonlyArray<string> = readLeafNodeIds(options.layout!).filter((_id: string, index: number): boolean => index % 2 === 0);
          refuseCollapseOf(...refusedCollapse);
          const host: Host = mount({ ...options, theme: MARKED });
          const buttons: HTMLButtonElement[] = [...host.container.querySelectorAll<HTMLButtonElement>("[data-leaf-id] header button")];
          expect(buttons.length).toBeGreaterThan(0);
          for (const button of buttons) {
            const leafId: string = button.closest("[data-leaf-id]")!.getAttribute("data-leaf-id")!;
            const kind: Kind = kindOf(button);
            const label: string = button.getAttribute("aria-label") ?? "";
            const arrow = ARROWS.find((candidate): boolean => candidate.label.test(label));
            // Refused: what the router (for an arrow) or the availability (for a collapse) says, read apart from the DOM.
            const refused: boolean =
              kind === "arrow"
                ? !host.handle().canRun({ kind: "acquire-space", leafId, direction: arrow!.direction })
                : kind === "collapse" && refusedCollapse.includes(leafId);
            const pressed: boolean = button.getAttribute("aria-pressed") === "true";
            const name = `${leafId} ${label}`;
            const has: Set<string> = new Set(button.className.split(/\s+/));
            // (d) `aria-disabled="true"` exactly on a refused control.
            expect([name, button.getAttribute("aria-disabled")]).toEqual([name, refused ? "true" : null]);
            if (button.getAttribute("aria-disabled") === "true") {
              // A refused control holds elements only: while it has keyboard focus the dim moves to its child
              // elements, and bare text would be drawn at full strength.
              const bareText: string[] = [...button.childNodes]
                .filter((node: ChildNode): boolean => node.nodeType !== Node.ELEMENT_NODE && (node.textContent ?? "").trim() !== "")
                .map((node: ChildNode): string => node.textContent ?? "");
              expect([name, bareText]).toEqual([name, []]);
            }
            // The tokens the renderer should have applied, and the ones it must not have.
            const themed: boolean = kind === "collapse" || kind === "maximize";
            const stateToken: string = pressed ? TOKENS.controlActive : TOKENS.controlIdle;
            const liveToken: string = pressed ? TOKENS.controlActiveEnabled : TOKENS.controlIdleEnabled;
            // (a) covers `controlFocus` on every control: the arrows, the sizing keys and refused ones included.
            const applied: string[] = [TOKENS.controlFocus];
            const absent: string[] = [];
            if (themed) {
              applied.push(stateToken);
            } else {
              // The arrows and the sizing keys take no state token: only `controlFocus`, and on a refused arrow the
              // disabled token and the dim.
              absent.push(TOKENS.controlIdle, TOKENS.controlActive);
            }
            if (refused) {
              // (b) a refused control gets the disabled token and the dim, not the live-only token.
              applied.push(TOKENS.controlDisabled, DEAD_CONTROL_DIM);
              absent.push(TOKENS.controlIdleEnabled, TOKENS.controlActiveEnabled);
            } else {
              // (c) a live control gets the live-only token of its state (the arrows and the sizing keys draw none of
              // the theme's resting classes, so none), and neither the disabled token nor the dim.
              if (themed) {
                applied.push(liveToken);
              }
              absent.push(TOKENS.controlDisabled, DEAD_CONTROL_DIM);
              if (!themed) {
                absent.push(TOKENS.controlIdleEnabled, TOKENS.controlActiveEnabled);
              }
            }
            // (a) the renderer never edits a token: every class of every token it applied is on the element, verbatim.
            const missing: string[] = applied.flatMap(classesOf).filter((token: string): boolean => !has.has(token));
            expect([name, missing]).toEqual([name, []]);
            const leaked: string[] = absent.flatMap(classesOf).filter((token: string): boolean => has.has(token));
            expect([name, leaked]).toEqual([name, []]);
            if (kind === "arrow") {
              tally[refused ? "refusedArrow" : "liveArrow"] += 1;
            } else if (kind === "collapse") {
              tally[refused ? "refusedCollapse" : "liveCollapse"] += 1;
              if (pressed) {
                tally[refused ? "refusedPressed" : "livePressed"] += 1;
              }
            } else {
              tally[kind] += 1;
            }
          }
        });
      }
    }

    it("the cases above drew refused and live arrows and collapses, collapses pressed both ways, maximize and the sizing keys", () => {
      expect(tally.refusedArrow).toBeGreaterThan(10);
      expect(tally.liveArrow).toBeGreaterThan(10);
      expect(tally.refusedCollapse).toBeGreaterThan(5);
      expect(tally.liveCollapse).toBeGreaterThan(5);
      expect(tally.refusedPressed).toBeGreaterThan(0);
      expect(tally.livePressed).toBeGreaterThan(0);
      expect(tally.maximize).toBeGreaterThan(10);
      expect(tally.sizing).toBeGreaterThan(10);
    });

    it("the selection's Group control, always drawn pressed and live: the focus token, the pressed token and its live-only token", () => {
      const host: Host = mount({ custom: false, theme: MARKED });
      for (const leafId of ["A", "B"]) {
        fireEvent.click(host.container.querySelector(`[data-leaf-id="${leafId}"] header`)!, { altKey: true });
      }
      const groups: HTMLButtonElement[] = [...host.container.querySelectorAll<HTMLButtonElement>("[data-leaf-id] header button")].filter(
        (button: HTMLButtonElement): boolean => /^group \S+ with the selected panes$/.test(button.getAttribute("aria-label") ?? ""),
      );
      expect(groups.length).toBeGreaterThan(0);
      for (const button of groups) {
        const has: Set<string> = new Set(button.className.split(/\s+/));
        const applied: string[] = [TOKENS.controlFocus, TOKENS.controlActive, TOKENS.controlActiveEnabled];
        const absent: string[] = [TOKENS.controlIdle, TOKENS.controlIdleEnabled, TOKENS.controlDisabled, DEAD_CONTROL_DIM];
        expect(applied.flatMap(classesOf).filter((token: string): boolean => !has.has(token))).toEqual([]);
        // A class two tokens share (`cursor-pointer`) is no leak.
        const wanted: Set<string> = new Set(applied.flatMap(classesOf));
        expect(absent.flatMap(classesOf).filter((token: string): boolean => has.has(token) && !wanted.has(token))).toEqual([]);
        expect(button.getAttribute("aria-disabled")).toBeNull();
      }
    });
  });

  describe("a theme that reveals its controls on the header's hover: dimmed and live controls are hidden and shown together", () => {
    // The reveal is written on the control itself: hidden at rest, shown while the pane header (the `group`) is hovered.
    const REVEAL =
      "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto border-slate-500 bg-slate-700 text-white focus-visible:ring-2";
    /** What only a live control does: in the live-only tokens, or, for a theme that changes nothing, in the shared ones. */
    const LIVE = "hover:bg-red-500 active:bg-red-500";
    /** Filter utilities of a theme, one in each place the dim could be lost: plain, behind `dark:` and a breakpoint, behind a state. */
    const FILTERS: ReadonlyArray<string> = ["drop-shadow-lg", "grayscale", "dark:brightness-110", "md:blur-sm", "focus-visible:brightness-110"];
    /** The class sets that decide how much of a control shows: each `opacity-*` layer (the last wins), the layer behind a
     * header hover, and the dim of a `filter: opacity()` that multiplies whatever the element's own opacity is. */
    const shownOf = (button: HTMLButtonElement, headerHovered: boolean): number => {
      const value = (word: string): number => (word.startsWith("[") ? Number(word.slice(1, -1)) : Number(word) / 100);
      const classes: string[] = button.className.split(/\s+/);
      let own = 1;
      for (const layer of headerHovered ? ["", "group-hover:"] : [""]) {
        for (const name of classes) {
          if (name.startsWith(`${layer}opacity-`) && !name.slice(layer.length + 8).includes(":")) {
            own = value(name.slice(layer.length + 8));
          }
        }
      }
      const dimmed: boolean = button.className.includes(DEAD_CONTROL_DIM);
      const amount = /(?:^|\s)\[--hpt-control-dim:([\d.]+)\](?:\s|$)/.exec(button.className);
      return own * (dimmed ? Number(amount?.[1] ?? 0.38) : 1);
    };
    const withReveal = (theme: TilingTheme, token: string | undefined, filters: boolean, split: boolean): TilingTheme => {
      const shared: string = [REVEAL, ...(filters ? FILTERS : []), ...(split ? [] : [LIVE])].join(" ");
      const header: Record<string, string> = { ...theme.paneHeader, controlIdle: shared, controlActive: shared } as unknown as Record<string, string>;
      if (split) {
        header.controlIdleEnabled = LIVE;
        header.controlActiveEnabled = LIVE;
      } else {
        delete header.controlIdleEnabled;
        delete header.controlActiveEnabled;
      }
      if (token == null) {
        delete header.controlDisabled;
      } else if (token !== "") {
        header.controlDisabled = token;
      }
      return { ...theme, id: "own-theme", paneHeader: header as unknown as TilingTheme["paneHeader"] };
    };
    // [name, theme, the amount the dim should show at (0.38 unless a token sets `--hpt-control-dim`), filters, split]
    const THEMES: ReadonlyArray<readonly [name: string, theme: TilingTheme, amount: number, filters: boolean, split: boolean]> = (
      ["neon-terminal", "clean-flat", "mosaic"] as const
    ).flatMap((id): Array<readonly [string, TilingTheme, number, boolean, boolean]> => [
      [`${id}, its own token`, withReveal(TILING_THEME_REGISTRY[id], "", false, true), 0.38, false, true],
      [`${id}, the fallback`, withReveal(TILING_THEME_REGISTRY[id], undefined, false, true), 0.38, false, true],
      [`${id}, with drop-shadow, grayscale, dark: and md: filters`, withReveal(TILING_THEME_REGISTRY[id], "", true, true), 0.38, true, true],
      [`${id}, a token that sets the amount`, withReveal(TILING_THEME_REGISTRY[id], "cursor-not-allowed [--hpt-control-dim:0.5]", true, true), 0.5, true, true],
      [`${id}, a token that turns the dim off`, withReveal(TILING_THEME_REGISTRY[id], "cursor-not-allowed [--hpt-control-dim:1]", false, true), 1, false, true],
      [`${id}, a theme that changes nothing`, withReveal(TILING_THEME_REGISTRY[id], undefined, false, false), 0.38, false, false],
    ]);

    it("the dim is one class, whose rule reads the theme's amount and no filter class of the theme undoes", () => {
      mount({ custom: false });
      const rule: SheetRule | undefined = dimRules().find(({ selector }: SheetRule): boolean => selector === `.hpt-root .${DEAD_CONTROL_DIM}`);
      expect(rule?.declarations.size).toBe(1);
      expect(rule?.declarations.get("filter")).toEqual({ value: "opacity(var(--hpt-control-dim, 0.38))", important: true });
    });

    it.each(THEMES)("%s", (_name: string, theme: TilingTheme, amount: number, filters: boolean, split: boolean): void => {
      refuseCollapseOf("L-C");
      const host: Host = mount({ ...propertyCase(4, "plain", null)!, theme });
      const live: HTMLButtonElement = headerButton(host.container, "L-B", collapseLabel("L-B"))!;
      const dead: HTMLButtonElement = headerButton(host.container, "L-C", collapseLabel("L-C"))!;
      expect([live.getAttribute("aria-disabled"), dead.getAttribute("aria-disabled")]).toEqual([null, "true"]);
      // At rest both are hidden; on the header's hover both are shown, the reveal on the control itself included.
      expect([shownOf(live, false), shownOf(dead, false)]).toEqual([0, 0]);
      expect(shownOf(live, true)).toBeGreaterThan(0);
      expect(shownOf(dead, true)).toBe(amount);
      expect(dead.classList.contains("group-hover:opacity-100")).toBe(true);
      // The dimmed one is shown dimmer than the live one, never brighter, unless its token turns the dim off.
      expect(shownOf(dead, true)).toBeLessThanOrEqual(shownOf(live, true));
      expect(shownOf(dead, true) < shownOf(live, true)).toBe(amount < 1);
      // It lights up under its own pointer only where the theme kept that in the shared token: as written, never edited.
      expect(/(^|\s)(hover|active):/.test(dead.className)).toBe(!split);
      expect(live.className).toMatch(/(^|\s)hover:bg-red-500/);
      // A press on the hidden control passes through to the header until the header's hover arms it, as on a live one.
      for (const button of [live, dead]) {
        const classes: string[] = button.className.split(/\s+/);
        expect(classes).toEqual(expect.arrayContaining(["pointer-events-none", "group-hover:pointer-events-auto"]));
      }
      // The dim is the last class and the theme's filter classes are all still there: the renderer takes none out.
      expect(dead.className.endsWith(DEAD_CONTROL_DIM)).toBe(true);
      expect(live.className).not.toContain(DEAD_CONTROL_DIM);
      if (filters) {
        for (const name of FILTERS) {
          expect([name, dead.classList.contains(name)]).toEqual([name, true]);
        }
      }
    });
  });

  describe("a theme that changes nothing: its hover and press classes stay in the shared tokens", () => {
    const RESTING = "group-hover/x:bg-red-500 [&:hover]:bg-red-500 active:bg-red-500 focus-visible:ring-2";
    const themed: TilingTheme = ((): TilingTheme => {
      const header: Record<string, string> = {
        ...own.paneHeader,
        controlIdle: `${own.paneHeader.controlIdle} ${RESTING}`,
        controlActive: RESTING,
      } as unknown as Record<string, string>;
      delete header.controlIdleEnabled;
      delete header.controlActiveEnabled;
      return { ...own, paneHeader: header as unknown as TilingTheme["paneHeader"] };
    })();
    const seedFour = (): MountOptions => ({ ...propertyCase(4, "plain", null)!, theme: themed });

    it("a refused collapse keeps reacting, as written; it is marked `aria-disabled` and dimmed, and a live one is not", () => {
      refuseCollapseOf("L-C");
      const host: Host = mount(seedFour());
      const dead: HTMLButtonElement = headerButton(host.container, "L-C", collapseLabel("L-C"))!;
      expect(dead.getAttribute("aria-disabled")).toBe("true");
      expect(dead.classList.contains("own-dead-look")).toBe(true);
      expect(dead.className).toContain(DEAD_CONTROL_DIM);
      const live: HTMLButtonElement = headerButton(host.container, "L-B", collapseLabel("L-B"))!;
      expect(live.getAttribute("aria-disabled")).toBeNull();
      expect(live.className).not.toContain(DEAD_CONTROL_DIM);
      for (const token of ["group-hover/x:bg-red-500", "[&:hover]:bg-red-500", "active:bg-red-500", "focus-visible:ring-2"]) {
        expect([token, dead.classList.contains(token), live.classList.contains(token)]).toEqual([token, true, true]);
      }
    });

    it("a dead arrow carries none of the three (the arrows draw no resting classes of the theme); a live arrow is not dimmed", () => {
      const host: Host = mount({ custom: false, theme: themed });
      const dead: HTMLButtonElement = headerButton(host.container, "A", ARROWS[0]!.label)!;
      expect(dead.getAttribute("aria-disabled")).toBe("true");
      expect(dead.classList.contains("own-dead-look")).toBe(true);
      for (const token of ["group-hover/x:bg-red-500", "[&:hover]:bg-red-500", "active:bg-red-500"]) {
        expect([token, dead.classList.contains(token)]).toEqual([token, false]);
      }
      expect(dead.className).not.toMatch(/hover:|active:|-live(\s|$)/);
      const live: HTMLButtonElement = headerButton(host.container, "A", ARROWS[3]!.label)!;
      expect(live.getAttribute("aria-disabled")).toBeNull();
      expect(live.classList.contains("own-dead-look")).toBe(false);
      expect(live.className).toMatch(LIGHTS_UP);
    });
  });
});

describe("every header control shows keyboard focus with its theme's ring, dimmed or live", () => {
  // The ring each built-in theme's divider draws on keyboard focus, written out: the header controls share its width and
  // colour. The chrome stylesheet removes the browser's outline, so without a ring a control shows nothing.
  const RINGS: Readonly<Record<"neon-terminal" | "clean-flat" | "mosaic", string>> = {
    "neon-terminal": "0 0 0 2px rgba(103, 232, 249, 0.6)",
    "clean-flat": "0 0 0 2px rgba(148, 163, 184, 0.6)",
    mosaic: "0 0 0 2px rgba(252, 211, 77, 0.55)",
  };
  const IDS = ["neon-terminal", "clean-flat", "mosaic"] as const;
  /** The class whose `:focus-visible` rule draws the ring. */
  const FOCUS: string = "hpt-pane-control-focus";

  it.each(IDS)("%s: the divider draws the ring written above; the header controls' focus token is that ring, and no other token has one", (id): void => {
    const header: TilingTheme["paneHeader"] = TILING_THEME_REGISTRY[id].paneHeader;
    expect([themeToken(id, "--hpt-divider-focus-ring"), themeToken(id, "--hpt-control-focus-ring")]).toEqual([RINGS[id], RINGS[id]]);
    expect(classDeclaration("hpt-divider", "box-shadow", ":focus-visible")).toBe("var(--hpt-divider-focus-ring)");
    expect(header.controlFocus).toBe(FOCUS);
    expect(classDeclaration(FOCUS, "box-shadow", ":focus-visible")).toBe("var(--hpt-control-focus-ring)");
    for (const token of [header.controlIdle, header.controlIdleEnabled, header.controlActive, header.controlActiveEnabled, header.controlDisabled]) {
      expect((token ?? "").split(" ").map((name: string) => classDeclaration(name, "box-shadow", ":focus-visible")).filter(Boolean)).toEqual([]);
    }
  });

  it.each(IDS)("%s: a live maximize, a pressed one, a sizing key, a live arrow, a dimmed arrow and a dimmed collapse carry it", (id): void => {
    refuseCollapseOf("B");
    const theme: TilingTheme = TILING_THEME_REGISTRY[id];
    const drawn: Array<[string, HTMLButtonElement | null, boolean]> = [];
    const host: Host = mount({ custom: false, theme });
    drawn.push(["live maximize", headerButton(host.container, "A", /^maximize pane A$/), false]);
    drawn.push(["sizing key", host.container.querySelector<HTMLButtonElement>('[data-leaf-id="A"] [role="group"][aria-label="pane A sizing"] button'), false]);
    drawn.push(["live arrow", headerButton(host.container, "A", ARROWS[3]!.label), false]);
    drawn.push(["dimmed arrow", headerButton(host.container, "A", ARROWS[0]!.label), true]);
    drawn.push(["dimmed collapse", headerButton(host.container, "B", collapseLabel("B")), true]);
    const pressed: Host = mount({ custom: false, theme, maximized: "A" });
    drawn.push(["pressed maximize", headerButton(pressed.container, "A", /^restore pane A$/), false]);
    for (const [name, button, dimmed] of drawn) {
      expect([name, button == null]).toEqual([name, false]);
      expect([name, button!.getAttribute("aria-disabled") === "true"]).toEqual([name, dimmed]);
      expect([name, button!.className.includes(DEAD_CONTROL_DIM)]).toEqual([name, dimmed]);
      // The classes the renderer put on the element, not the theme's strings.
      expect([name, button!.classList.contains(FOCUS)]).toEqual([name, true]);
    }
  });

  it("a refused control with keyboard focus draws its ring outside the dim: the dim moves to its content", () => {
    // jsdom applies no stylesheet: the rule is read from the stylesheet the renderer mounts, and matched against the
    // elements it draws (without `:focus-visible`, which jsdom does not track).
    const host: Host = mount({ custom: false });
    const control = `.hpt-root .${DEAD_CONTROL_DIM}:focus-visible`;
    const rules = dimRules()
      .filter(({ selector }: SheetRule): boolean => selector.startsWith(control))
      .map(({ selector, declarations }: SheetRule) => [selector, declarations.get("filter")]);
    expect(rules).toEqual([
      [control, { value: "none", important: true }],
      [`${control} > *`, { value: "opacity(var(--hpt-control-dim, 0.38))", important: false }],
    ]);
    const atRest: string = control.replace(":focus-visible", "");
    const refused: HTMLButtonElement = headerButton(host.container, "A", ARROWS[0]!.label)!;
    const live: HTMLButtonElement = headerButton(host.container, "A", ARROWS[3]!.label)!;
    expect([refused.getAttribute("aria-disabled"), refused.matches(atRest)]).toEqual(["true", true]);
    expect([live.getAttribute("aria-disabled"), live.matches(atRest)]).toEqual([null, false]);
    expect(refused.children.length).toBeGreaterThan(0);
  });

  it("a theme that omits the focus token: its idle classes, ring included, reach the controls that take them, as written; the arrows, the sizing keys and pressed controls get none of them", () => {
    const base: TilingTheme = TILING_THEME_REGISTRY["neon-terminal"];
    const ring: string[] = ["focus-visible:ring-2", "dark:focus-visible:ring-sky-400", "group-focus-visible:opacity-100"];
    const header: Record<string, string> = {
      ...base.paneHeader,
      controlIdle: [base.paneHeader.controlIdle, ...ring].join(" "),
    } as unknown as Record<string, string>;
    delete header.controlFocus;
    const theme: TilingTheme = { ...base, id: "own-theme", paneHeader: header as unknown as TilingTheme["paneHeader"] };
    refuseCollapseOf("B");
    const host: Host = mount({ custom: false, theme });
    const takesIdle: HTMLButtonElement[] = [
      headerButton(host.container, "A", /^maximize pane A$/)!,
      headerButton(host.container, "A", collapseLabel("A"))!,
      headerButton(host.container, "B", collapseLabel("B"))!,
    ];
    expect(takesIdle[2]!.getAttribute("aria-disabled")).toBe("true");
    for (const button of takesIdle) {
      const classes: string[] = button.className.split(/\s+/);
      expect(ring.filter((token: string): boolean => !classes.includes(token))).toEqual([]);
    }
    const takesNone: HTMLButtonElement[] = [
      headerButton(host.container, "A", ARROWS[3]!.label)!,
      headerButton(host.container, "A", ARROWS[0]!.label)!,
      host.container.querySelector<HTMLButtonElement>('[data-leaf-id="A"] [role="group"][aria-label="pane A sizing"] button')!,
    ];
    const pressed: Host = mount({ custom: false, theme, maximized: "A" });
    takesNone.push(headerButton(pressed.container, "A", /^restore pane A$/)!);
    for (const button of takesNone) {
      expect(button.className).not.toContain("focus-visible:");
    }
  });
});
