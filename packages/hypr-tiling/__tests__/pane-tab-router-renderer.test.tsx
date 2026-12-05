/**
 * @jest-environment jsdom
 *
 * The pane tab strip and the pane switcher run one command: a tab click, a switcher card click and the switcher's
 * commit are `focus-jump` with the number the tab or card shows. So they report what that command reports: nothing
 * when nothing changes, and they build on a restore or a maximize asked for earlier in the same handler.
 *
 * Pane numbers count slots: a group is one pane, and while one of its hidden members is maximized the group's number
 * stands for that member (the tab, the card and the key all name it).
 *
 * The host controls focus and maximize and applies every report. The expected reports are written out literally.
 *
 * jsdom has no layout: the viewport reports 1000×800.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type {
  TilingCommandHandle,
  TilingGroupNode,
  TilingInteractionCapabilities,
  TilingLayoutNode,
  TilingLeafNode,
  TilingRenderTileProps,
  TilingSplitNode,
  TilingTile,
} from "../engine/types";

const VIEWPORT = { width: 1000, height: 800 };
const originals: Array<[string, PropertyDescriptor | undefined]> = [];

beforeAll((): void => {
  for (const [name, value] of [
    ["clientWidth", VIEWPORT.width],
    ["clientHeight", VIEWPORT.height],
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

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const split = (id: string, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis: "horizontal",
  ratio: 0.5,
  first,
  second,
});
const group = (activeMemberId: string = "alpha"): TilingGroupNode => ({
  kind: "group",
  id: "G",
  activeMemberId,
  members: [leaf("alpha"), leaf("beta")],
});
/** group(alpha, beta) | loose: two slots. */
const TWO: TilingLayoutNode = split("root", group(), leaf("loose"));
/** group(alpha, beta) | loose | gamma: three slots. */
const THREE: TilingLayoutNode = split("root", group(), split("rest", leaf("loose"), leaf("gamma")));
/** Eleven loose panes p1…p11 in reading order. */
const ELEVEN: TilingLayoutNode = Array.from({ length: 10 }, (_, i: number): number => 10 - i).reduce(
  (tail: TilingLayoutNode, n: number): TilingLayoutNode => split(`s${n}`, leaf(`p${n}`), tail),
  leaf("p11") as TilingLayoutNode,
);
/** One tile per leaf of the layout, titled by its id. */
function tilesOf(node: TilingLayoutNode): ReadonlyArray<TilingTile> {
  if (node.kind === "leaf") {
    return [{ id: node.tileId, title: node.tileId }];
  }
  if (node.kind === "group") {
    return node.members.flatMap(tilesOf);
  }
  return [...tilesOf(node.first), ...tilesOf(node.second)];
}

interface MountOptions {
  readonly layout?: TilingLayoutNode;
  readonly focused?: string | null;
  readonly maximized?: string | null;
  readonly focus?: boolean;
  readonly maximize?: boolean;
}

interface Host {
  readonly handle: () => TilingCommandHandle;
  /** Every report, in order: `focus <id>`, `max <id|null>`, `layout`. */
  readonly log: string[];
  readonly container: HTMLElement;
  /** The render args each pane got first. */
  readonly firstArgs: Record<string, TilingRenderTileProps>;
  readonly args: Record<string, TilingRenderTileProps>;
}

function mount(options: MountOptions = {}): Host {
  const ref = React.createRef<TilingCommandHandle>();
  const log: string[] = [];
  const args: Record<string, TilingRenderTileProps> = {};
  const firstArgs: Record<string, TilingRenderTileProps> = {};
  const tiles: ReadonlyArray<TilingTile> = tilesOf(options.layout ?? TWO);
  const interaction: TilingInteractionCapabilities = {
    customCursor: false,
    dragRecovery: { enable: false },
    paneSwitching: { showTabStrip: true, showSwitcherOverlay: true },
    ...(options.focus === false ? { focus: false } : {}),
    ...(options.maximize === false ? { maximize: { enable: false } } : {}),
  };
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
    const [layout, setLayout] = React.useState<TilingLayoutNode>(options.layout ?? TWO);
    const [focused, setFocused] = React.useState<string | null>(
      options.focused === undefined ? "loose" : options.focused,
    );
    const [maximized, setMaximized] = React.useState<string | null>(options.maximized ?? null);
    return (
      <TilingRenderer
        ref={ref}
        tiles={tiles}
        config={{ gapPx: 0, handleSizePx: 0, minPaneSizePx: 40 }}
        interaction={interaction}
        layout={layout}
        onLayoutChange={(next: TilingLayoutNode): void => {
          log.push("layout");
          setLayout(next);
        }}
        focusedLeafId={focused}
        onFocusedLeafChange={(id: string): void => {
          log.push(`focus ${id}`);
          setFocused(id);
        }}
        maximizedLeafId={maximized}
        onMaximizedLeafChange={(id: string | null): void => {
          log.push(`max ${id}`);
          setMaximized(id);
        }}
        renderTile={renderTile}
      />
    );
  }
  const { container } = render(<HostComponent />);
  return { handle: (): TilingCommandHandle => ref.current!, log, container, firstArgs, args };
}

function paneTabs(host: Host): HTMLElement[] {
  return Array.from(host.container.querySelectorAll<HTMLElement>('.hpt-pane-tab-strip [role="tab"]'));
}

function paneTab(host: Host, title: string): HTMLElement {
  const tab: HTMLElement | undefined = paneTabs(host).find((element: HTMLElement): boolean => element.title === title);
  if (tab == null) {
    throw new Error(`no pane tab ${title}`);
  }
  return tab;
}

function switcherCards(host: Host): HTMLElement[] {
  return Array.from(host.container.querySelectorAll<HTMLElement>('[aria-label="pane switcher"] button'));
}

/** The pane tabs' titles, in order, and the one marked selected. */
function stripView(host: Host): { readonly titles: ReadonlyArray<string>; readonly selected: ReadonlyArray<string> } {
  const tabs: HTMLElement[] = paneTabs(host);
  return {
    titles: tabs.map((tab: HTMLElement): string => tab.title),
    selected: tabs.filter((tab: HTMLElement): boolean => tab.getAttribute("aria-selected") === "true").map((tab) => tab.title),
  };
}

function click(element: HTMLElement): void {
  act((): void => {
    fireEvent.click(element);
  });
}

/** Opens the switcher with `Alt+]` from inside the tiling root. */
function openSwitcher(host: Host): void {
  const inside: HTMLElement = paneTabs(host)[0];
  act((): void => {
    inside.focus();
  });
  act((): void => {
    fireEvent.keyDown(inside, { code: "BracketRight", key: "]", altKey: true });
  });
}

function pressAlt(host: Host, code: string): void {
  act((): void => {
    fireEvent.keyDown(document.activeElement ?? host.container, { code, altKey: true });
  });
}

function releaseAlt(): void {
  act((): void => {
    fireEvent.keyUp(document, { key: "Alt", code: "AltLeft", altKey: false });
  });
}

describe("a pane tab click is focus-jump with the tab's number", (): void => {
  it("a click on the selected tab while maximized reports nothing", (): void => {
    const host: Host = mount({ maximized: "loose" });
    click(paneTab(host, "loose"));
    expect(host.log).toEqual([]);
  });

  it("builds on a restore asked for earlier in the same handler", (): void => {
    const host: Host = mount({ maximized: "loose" });
    const alpha: HTMLElement = paneTab(host, "alpha");
    act((): void => {
      host.handle().dispatch({ kind: "restore" });
      fireEvent.click(alpha);
    });
    expect(host.log).toEqual(["max null", "focus alpha"]);
  });

  it("with a hidden member maximized, the group's tab is that member, and tab 1 and focus-jump 1 focus it", (): void => {
    const byTab: Host = mount({ maximized: "beta" });
    expect(stripView(byTab)).toEqual({ titles: ["beta", "loose"], selected: ["beta"] });
    click(paneTab(byTab, "beta"));
    expect(byTab.log).toEqual(["focus beta"]);
    cleanup();
    const byCommand: Host = mount({ maximized: "beta" });
    act((): void => {
      byCommand.handle().dispatch({ kind: "focus-jump", paneNumber: 1 });
    });
    expect(byCommand.log).toEqual(["focus beta"]);
  });

  it("click, click, double-click on a tab while maximized: one focus, one maximize, one restore", (): void => {
    const host: Host = mount({ maximized: "loose" });
    click(paneTab(host, "alpha"));
    click(paneTab(host, "alpha"));
    act((): void => {
      fireEvent.doubleClick(paneTab(host, "alpha"));
    });
    expect(host.log).toEqual(["focus alpha", "max alpha", "max null"]);
  });

  it("a click on the active group tab (the group's own strip) reports nothing", (): void => {
    const host: Host = mount({ focused: "alpha" });
    const groupTab: HTMLElement | null = host.container.querySelector<HTMLElement>(
      '.hpt-group-tab-strip [role="tab"][data-member-index="0"]',
    );
    expect(groupTab).not.toBeNull();
    click(groupTab!);
    expect(host.log).toEqual([]);
  });

  describe("a tab whose number changes in the same handler", (): void => {
    it("a restore first: the hidden member's tab has no number any more, so its click does nothing", (): void => {
      const host: Host = mount({ maximized: "beta" });
      const beta: HTMLElement = paneTab(host, "beta");
      act((): void => {
        host.handle().dispatch({ kind: "restore" });
        fireEvent.click(beta);
      });
      expect(host.log).toEqual(["max null"]);
    });

    it("a maximize of a hidden member first: the group's shown tab has no number any more, so its click does nothing", (): void => {
      const host: Host = mount({});
      const alpha: HTMLElement = paneTab(host, "alpha");
      act((): void => {
        host.handle().dispatch({ kind: "maximize", leafId: "beta" });
        fireEvent.click(alpha);
      });
      expect(host.log).toEqual(["max beta"]);
    });
  });
});

describe("the pane switcher commits focus-jump with the card's number", (): void => {
  it("a commit back to the pane already focused and maximized reports nothing; so does a click on its card", (): void => {
    const host: Host = mount({ focused: "alpha", maximized: "alpha" });
    openSwitcher(host);
    pressAlt(host, "BracketRight");
    expect(switcherCards(host).map((card) => card.getAttribute("aria-current"))).toEqual(["true", "false"]);
    releaseAlt();
    expect(switcherCards(host)).toEqual([]);
    expect(host.log).toEqual([]);
    openSwitcher(host);
    click(switcherCards(host)[0]);
    expect(host.log).toEqual([]);
  });

  it("with a hidden member maximized, the switcher opens with the next card lit", (): void => {
    const host: Host = mount({ focused: "beta", maximized: "beta" });
    openSwitcher(host);
    expect(switcherCards(host).map((card) => [card.textContent, card.getAttribute("aria-current")])).toEqual([
      ["1beta", "false"],
      ["2loose", "true"],
    ]);
  });
});

describe("a custom tile's group callbacks act on the state of now", (): void => {
  it("a held activateMember after the host already shows that member reports nothing", (): void => {
    const host: Host = mount({ focused: "alpha" });
    const held = host.firstArgs.alpha.group!;
    act((): void => {
      held.activateMember(2);
    });
    expect(host.log).toEqual(["layout", "focus beta"]);
    host.log.length = 0;
    act((): void => {
      held.activateMember(2);
    });
    expect(host.log).toEqual([]);
  });

  it("the group context keeps its identity across a focus change", (): void => {
    const host: Host = mount({ focused: "alpha" });
    const before = host.args.alpha.group;
    act((): void => {
      host.handle().dispatch({ kind: "focus-pane", leafId: "loose" });
    });
    expect(host.log).toEqual(["focus loose"]);
    expect(host.args.alpha.group).toBe(before);
  });
});

describe("paneOrdinal is the pane number", (): void => {
  it("a maximized hidden member gets its group's number, as its tab shows", (): void => {
    const host: Host = mount({ layout: split("root", leaf("loose"), group()), focused: "loose", maximized: "beta" });
    expect(stripView(host).titles).toEqual(["loose", "beta"]);
    expect(host.args.beta.paneOrdinal).toBe(2);
  });

  it("at rest, every pane's ordinal is its tab's number", (): void => {
    const host: Host = mount({ layout: THREE });
    expect(stripView(host).titles).toEqual(["alpha", "loose", "gamma"]);
    expect([host.args.alpha.paneOrdinal, host.args.loose.paneOrdinal, host.args.gamma.paneOrdinal]).toEqual([1, 2, 3]);
  });
});

// ─── Every tab and every card, in every state, against literal reports ─────────────────────────────────────────

interface State {
  readonly name: string;
  readonly options: MountOptions;
  /** Each tab's title, in strip order, with what a click on it reports. */
  readonly rows: ReadonlyArray<readonly [string, ReadonlyArray<string>]>;
}

const STATES: ReadonlyArray<State> = [
  {
    name: "rest",
    options: { layout: THREE, focused: "loose" },
    rows: [
      ["alpha", ["focus alpha"]],
      ["loose", []],
      ["gamma", ["focus gamma"]],
    ],
  },
  {
    name: "maximized",
    options: { layout: THREE, focused: "loose", maximized: "loose" },
    rows: [
      ["alpha", ["focus alpha", "max alpha"]],
      ["loose", []],
      ["gamma", ["focus gamma", "max gamma"]],
    ],
  },
  {
    name: "a hidden member maximized",
    options: { layout: THREE, focused: "loose", maximized: "beta" },
    rows: [
      ["beta", ["focus beta"]],
      ["loose", ["max loose"]],
      ["gamma", ["focus gamma", "max gamma"]],
    ],
  },
  {
    name: "focus off, maximized",
    options: { layout: THREE, focus: false, focused: null, maximized: "loose" },
    rows: [
      ["alpha", ["max alpha"]],
      ["loose", []],
      ["gamma", ["max gamma"]],
    ],
  },
  {
    name: "focus off, at rest",
    options: { layout: THREE, focus: false, focused: null },
    rows: [
      ["alpha", []],
      ["loose", []],
      ["gamma", []],
    ],
  },
  {
    name: "maximize off",
    options: { layout: THREE, focused: "loose", maximize: false },
    rows: [
      ["alpha", ["focus alpha"]],
      ["loose", []],
      ["gamma", ["focus gamma"]],
    ],
  },
  {
    name: "eleven panes, maximized",
    options: { layout: ELEVEN, focused: "p1", maximized: "p1" },
    rows: Array.from({ length: 11 }, (_, i: number): readonly [string, ReadonlyArray<string>] =>
      i === 0 ? ["p1", []] : [`p${i + 1}`, [`focus p${i + 1}`, `max p${i + 1}`]],
    ),
  },
];

describe.each(STATES)("$name", ({ options, rows }: State): void => {
  it("the strip has exactly one tab per row, in order", (): void => {
    const host: Host = mount(options);
    expect(stripView(host).titles).toEqual(rows.map(([title]) => title));
  });

  it.each(rows.map(([title, reports], index: number) => ({ title, reports, number: index + 1 })))(
    "tab $number ($title)",
    ({ title, reports }): void => {
      const host: Host = mount(options);
      click(paneTab(host, title));
      expect(host.log).toEqual(reports);
    },
  );

  it.each(rows.map(([title, reports], index: number) => ({ title, reports, number: index + 1 })))(
    "switcher card $number ($title), clicked",
    ({ title, reports, number }): void => {
      const host: Host = mount(options);
      openSwitcher(host);
      const card: HTMLElement = switcherCards(host)[number - 1];
      expect(card.textContent).toBe(`${number}${title}`);
      click(card);
      expect(host.log).toEqual(reports);
    },
  );

  it.each(
    rows
      .map(([title, reports], index: number) => ({ title, reports, number: index + 1 }))
      .filter(({ number }): boolean => number <= 9),
  )("switcher committed on card $number ($title)", ({ title, reports, number }): void => {
    const host: Host = mount(options);
    openSwitcher(host);
    pressAlt(host, `Digit${number}`);
    const lit: ReadonlyArray<string | null> = switcherCards(host)
      .filter((card: HTMLElement): boolean => card.getAttribute("aria-current") === "true")
      .map((card: HTMLElement): string | null => card.textContent);
    expect(lit).toEqual([`${number}${title}`]);
    releaseAlt();
    expect(host.log).toEqual(reports);
  });
});
