/**
 * @jest-environment jsdom
 *
 * The look of every header control the default tile draws, per theme and per state, as the set of classes on the
 * element: a live and a refused collapse at rest and pressed, a maximize at rest and pressed, a live and a refused
 * arrow, a sizing key at rest and pressed. The sets are recorded in `fixtures/header-control-looks.json`; a change
 * that moves classes between a theme's tokens must leave every set as recorded. Set `RECORD_HEADER_LOOKS=1` to write
 * the file again.
 *
 * The themes: the three built-in ones and the docs site's canvas theme (read from the site's source, as it ships).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInThisContext } from "node:vm";
import * as React from "react";
import { cleanup, render } from "@testing-library/react";
import { JsxEmit, ModuleKind, ScriptTarget, transpileModule } from "typescript";
import * as libraryIndex from "../index";
import * as libraryThemes from "../themes";
import { TilingRenderer } from "../react/tiling-renderer";
import * as paneControls from "../engine/pane-controls";
import type { TilingPaneControlsAvailability, TilingPaneControlsInputs } from "../engine/pane-controls";
import { setLeafCollapsed } from "../engine/state";
import { TILING_THEME_REGISTRY } from "../react/theme";
import type { TilingTheme } from "../react/theme";
import type { TilingInteractionCapabilities, TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingTile } from "../react/types";

/**
 * The site's theme, from its source: compiled here (the site imports the package by name, which a test of the package
 * cannot type-check before a build), with that name bound to this package's source.
 */
const CANVAS_THEME: TilingTheme = ((): TilingTheme => {
  const source: string = readFileSync(resolve(__dirname, "../../../apps/web/src/canvas-theme.tsx"), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2020, jsx: JsxEmit.React },
  });
  const module = { exports: {} as { CANVAS_THEME?: TilingTheme } };
  const load = (name: string): unknown =>
    name === "@n-uf/hypr-tiling"
      ? libraryIndex
      : name === "@n-uf/hypr-tiling/themes"
        ? libraryThemes
        : jest.requireActual(name);
  const run = runInThisContext(`(function (require, module, exports) {\n${outputText}\n})`) as (
    require: (name: string) => unknown,
    module: { exports: object },
    exports: object,
  ) => void;
  run(load, module, module.exports);
  return module.exports.CANVAS_THEME!;
})();

const FIXTURE: string = resolve(__dirname, "fixtures/header-control-looks.json");
const VIEWPORT = { width: 1000, height: 800 };
const PANE = 300;
const originals: Array<[object, string, PropertyDescriptor | undefined]> = [];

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
  originals.push([Element.prototype, "getBoundingClientRect", Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect")]);
  Object.defineProperty(Element.prototype, "getBoundingClientRect", {
    configurable: true,
    value(this: Element): DOMRect {
      const [width, height] = this.hasAttribute("data-leaf-id") ? [PANE, PANE] : [VIEWPORT.width, VIEWPORT.height];
      return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: (): unknown => ({}) } as DOMRect;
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
  jest.restoreAllMocks();
});

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: `t${id}` });
/** A | (B / C): A reaches the left edge, so its left arrow is refused and its right arrow is live. */
const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: leaf("A"),
  second: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("B"), second: leaf("C") },
};
/** The same, with C collapsed: its collapse is drawn pressed. */
const COLLAPSED: TilingLayoutNode = setLeafCollapsed(LAYOUT, "C", true, 40);
const TILES: ReadonlyArray<TilingTile> = ["A", "B", "C"].map((id: string): TilingTile => ({ id: `t${id}`, title: id }));
const CONFIG: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 100 };
const INTERACTION: TilingInteractionCapabilities = {
  customCursor: false,
  dragRecovery: { enable: false },
  paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
  paneTitleBarControls: { sizing: true, acquireSpace: true, collapse: true },
};

/** The availability answers `disabled` for the collapse of `leafIds`; the router never refuses a loose pane's own. */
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

function draw(theme: TilingTheme, layout: TilingLayoutNode, maximized: string | null): HTMLElement {
  const noop = (): void => undefined;
  return render(
    <TilingRenderer
      tiles={TILES}
      config={CONFIG}
      interaction={INTERACTION}
      theme={theme}
      layout={layout}
      onLayoutChange={noop}
      maximizedLeafId={maximized}
      onMaximizedLeafChange={noop}
    />,
  ).container;
}

function button(container: HTMLElement, leafId: string, label: RegExp): HTMLButtonElement {
  const found: HTMLButtonElement | undefined = [
    ...container.querySelectorAll<HTMLButtonElement>(`[data-leaf-id="${leafId}"] header button`),
  ].find((candidate: HTMLButtonElement): boolean => label.test(candidate.getAttribute("aria-label") ?? ""));
  if (found == null) {
    throw new Error(`no ${label.source} on ${leafId}`);
  }
  return found;
}

/** The look of one drawn control: its classes as a sorted set, and whether it is marked refused. */
interface Look {
  readonly refused: boolean;
  readonly classes: ReadonlyArray<string>;
}

const lookOf = (element: HTMLButtonElement): Look => ({
  refused: element.getAttribute("aria-disabled") === "true",
  classes: [...new Set(element.className.split(/\s+/).filter((name: string): boolean => name !== ""))].sort(),
});

/** Every state of every header control, for one theme. */
function looksOf(theme: TilingTheme): Record<string, Look> {
  const looks: Record<string, Look> = {};
  const live: HTMLElement = draw(theme, COLLAPSED, null);
  looks["collapse, live, at rest"] = lookOf(button(live, "A", /^collapse pane A to titlebar$/));
  looks["collapse, live, pressed"] = lookOf(button(live, "C", /^expand pane C$/));
  looks["maximize, at rest"] = lookOf(button(live, "A", /^maximize pane A$/));
  looks["arrow, live"] = lookOf(button(live, "A", /^Acquire space to the right/));
  looks["arrow, refused"] = lookOf(button(live, "A", /^Acquire space to the left/));
  looks["sizing key, at rest"] = lookOf(button(live, "A", /^Static width .*\(pane A\)$/));
  looks["sizing key, pressed"] = lookOf(button(live, "A", /^Flexible .*\(pane A\)$/));
  cleanup();
  refuseCollapseOf("A", "C");
  const refused: HTMLElement = draw(theme, COLLAPSED, null);
  looks["collapse, refused, at rest"] = lookOf(button(refused, "A", /^collapse pane A to titlebar$/));
  looks["collapse, refused, pressed"] = lookOf(button(refused, "C", /^expand pane C$/));
  cleanup();
  jest.restoreAllMocks();
  const maximized: HTMLElement = draw(theme, LAYOUT, "A");
  looks["maximize, pressed"] = lookOf(button(maximized, "A", /^restore pane A$/));
  cleanup();
  return looks;
}

const THEMES: ReadonlyArray<readonly [string, TilingTheme]> = [
  ["neon-terminal", TILING_THEME_REGISTRY["neon-terminal"]],
  ["clean-flat", TILING_THEME_REGISTRY["clean-flat"]],
  ["mosaic", TILING_THEME_REGISTRY.mosaic],
  ["site canvas", CANVAS_THEME],
];

describe("every header control of the built-in themes and the site's theme looks as recorded", () => {
  const drawn: Record<string, Record<string, Look>> = {};

  it.each(THEMES)("%s", (name: string, theme: TilingTheme): void => {
    drawn[name] = looksOf(theme);
    expect(Object.values(drawn[name]!).filter((look: Look): boolean => look.refused)).toHaveLength(3);
    if (process.env.RECORD_HEADER_LOOKS !== "1") {
      const recorded = JSON.parse(readFileSync(FIXTURE, "utf8")) as Record<string, Record<string, Look>>;
      expect(drawn[name]).toEqual(recorded[name]);
    }
  });

  it("records the file when asked", (): void => {
    if (process.env.RECORD_HEADER_LOOKS === "1") {
      writeFileSync(FIXTURE, `${JSON.stringify(drawn, null, 2)}\n`);
    }
    expect(Object.keys(drawn)).toHaveLength(THEMES.length);
  });
});
