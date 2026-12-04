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
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { annexDirection, findLeafById, setLeafSizing } from "../engine/state";
import { layoutsEqual } from "../engine/workspace-set";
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
} from "../engine/types";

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
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown };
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
  readonly container: HTMLElement;
}

interface MountOptions {
  readonly interaction?: TilingInteractionCapabilities;
  /** `false`: the default tile draws the panes. */
  readonly custom?: boolean;
  readonly maximized?: string | null;
}

function mount(options: MountOptions = {}): Host {
  const ref = React.createRef<TilingCommandHandle>();
  const args: Record<string, TilingRenderTileProps> = {};
  const firstArgs: Record<string, TilingRenderTileProps> = {};
  const state = { layout: LAYOUT, maximized: options.maximized ?? null, layoutReports: 0 };
  const maximizeReports: Array<string | null> = [];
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
    const [layout, setLayout] = React.useState<TilingLayoutNode>(LAYOUT);
    const [maximized, setMaximized] = React.useState<string | null>(options.maximized ?? null);
    state.layout = layout;
    state.maximized = maximized;
    return (
      <TilingRenderer
        ref={ref}
        tiles={TILES}
        config={CONFIG}
        interaction={options.interaction ?? ALL_ON}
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
