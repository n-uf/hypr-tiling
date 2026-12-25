/**
 * @jest-environment jsdom
 *
 * A host's classes win over the built-in look with no class merging. The library's own rules weigh nothing (`:where()`,
 * 0,0,0) and sit in `@layer base`; a utility or a class of the host's own weighs (0,1,0), outside every layer (Tailwind
 * 3, plain CSS) or in a later one (Tailwind 4). So a class added to a built-in token draws over it wherever it stands in
 * the class list and whichever sheet comes first.
 *
 * The renderer draws real elements here, Tailwind 3.4 (a dev dependency of the site) compiles real utilities, and the
 * cascade is worked out from the sheets' text (`helpers/css-cascade.ts`): jsdom applies no layers.
 */
import { createRequire } from "node:module";
import { resolve } from "node:path";
import * as React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "@jest/globals";
import { HYPR_TILING_STYLES } from "../dom";
import { cn } from "../react/cn";
import { TILING_THEMES, type TilingTheme } from "../react/theme";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingLayoutNode, TilingTile } from "../react/types";
import { parseSheet, type SheetRule, THEME_RULES, winning } from "./helpers/css-cascade";
import { installProbeDom, resizeContainer } from "./helpers/probe-dom";

installProbeDom();
afterEach(cleanup);

const fromWeb = createRequire(resolve(__dirname, "../../../apps/web/package.json"));

async function utilities(classes: string): Promise<string> {
  const postcss = fromWeb("postcss") as (plugins: ReadonlyArray<unknown>) => {
    process(css: string, options: { from: undefined }): Promise<{ readonly css: string }>;
  };
  const tailwind = fromWeb("tailwindcss") as (config: unknown) => unknown;
  const content = [{ raw: `<div class="${classes}"></div>`, extension: "html" }];
  return (await postcss([tailwind({ content })]).process("@tailwind utilities;", { from: undefined })).css;
}

const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "leaf", id: "a", tileId: "a" },
  second: { kind: "leaf", id: "b", tileId: "b" },
};
const TILES: ReadonlyArray<TilingTile> = [
  { id: "a", title: "alpha", accent: "amber" },
  { id: "b", title: "beta" },
];

function draw(theme: TilingTheme): HTMLElement {
  resizeContainer(1000, 600);
  return render(
    <TilingRenderer
      layout={LAYOUT}
      tiles={TILES}
      config={{ gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 }}
      onLayoutChange={(): void => {}}
      focusedLeafId="a"
      theme={theme}
    />,
  ).container;
}

/** What the host changes: where the element is, the class it adds there, the property, and the built-in class under it. */
const CHANGES: ReadonlyArray<readonly [selector: string, utility: string, property: string, under: string]> = [
  [".hpt-root", "p-4", "padding", "hpt-root-surface"],
  ["[data-hpt-viewport]", "rounded-none", "border-radius", "hpt-viewport"],
  ['article[data-leaf-id="a"]', "rounded-sm", "border-radius", "hpt-pane"],
  ['article[data-leaf-id="a"]', "border-lime-500", "border-color", "hpt-pane-focused"],
  ['article[data-leaf-id="a"] header', "min-h-[60px]", "min-height", "hpt-pane-header"],
  ["[data-hpt-tile-body]", "text-lime-900", "color", "hpt-pane-body"],
  ["[data-hpt-divider]", "bg-lime-300", "background-color", "hpt-divider-live"],
];

/** The built-in theme with one utility beside its own class in each token, before it or after it. */
function hostTheme(base: TilingTheme, first: boolean): TilingTheme {
  const add = (token: string, utility: string): string => (first ? `${utility} ${token}` : `${token} ${utility}`);
  return {
    ...base,
    id: "host",
    root: { container: add(base.root.container, "p-4"), viewport: add(base.root.viewport, "rounded-none") },
    paneShell: {
      ...base.paneShell,
      surface: add(base.paneShell.surface, "rounded-sm"),
      bodyText: add(base.paneShell.bodyText, "text-lime-900"),
    },
    paneHeader: { ...base.paneHeader, base: add(base.paneHeader.base, "min-h-[60px]") },
    divider: { ...base.divider, visibleInteractive: add(base.divider.visibleInteractive, "bg-lime-300") },
    resolveFocusFrame: (accent) => add(base.resolveFocusFrame(accent), "border-lime-500"),
  };
}

describe("a host's class draws over the built-in one, with nothing merged", () => {
  it.each(TILING_THEMES.map((theme: TilingTheme): [string, TilingTheme] => [theme.id, theme]))("%s", async (_id: string, base: TilingTheme) => {
    const css: string = await utilities(CHANGES.map(([, utility]) => utility).join(" "));
    const plain: ReadonlyArray<SheetRule> = parseSheet(css);
    const layered: ReadonlyArray<SheetRule> = parseSheet(`@layer utilities {${css}}`);
    expect(plain.every((rule: SheetRule): boolean => rule.specificity.join() === "0,1,0" && rule.layer == null)).toBe(true);
    for (const first of [true, false]) {
      const container: HTMLElement = draw(hostTheme(base, first));
      for (const [selector, utility, property, under] of CHANGES) {
        const element: Element = container.querySelector(selector)!;
        // Both are on the element: nothing took the built-in class out, and the theme sheet declares the property.
        expect([selector, element.classList.contains(under), element.classList.contains(utility)]).toEqual([selector, true, true]);
        expect(winning(element, property, THEME_RULES, ["base"])).not.toBeNull();
        for (const [where, rules] of [
          ["Tailwind 3, after the library", [...THEME_RULES, ...plain]],
          ["Tailwind 3, before the library", [...plain, ...THEME_RULES]],
          ["Tailwind 4", [...layered, ...THEME_RULES]],
        ] as const) {
          const won = winning(element, property, rules, ["theme", "base", "components", "utilities"]);
          expect([where, utility, won?.rule.specificity.join()]).toEqual([where, utility, "0,1,0"]);
        }
      }
      cleanup();
    }
  });

  it("without the host's class the built-in rule draws the property, so the test above has something to beat", () => {
    const container: HTMLElement = draw(TILING_THEMES[1]!);
    const pane: Element = container.querySelector('article[data-leaf-id="a"]')!;
    const won = winning(pane, "border-radius", THEME_RULES, ["base"]);
    expect([won?.value, won?.rule.layer, won?.rule.specificity.join()]).toEqual(["var(--hpt-pane-radius)", "base", "0,0,0"]);
  });
});

describe("a theme's own values and joining", () => {
  it("a theme made from a built-in one keeps that theme's values under its own id", () => {
    const root: Element = draw({ ...TILING_THEMES[2]!, id: "host" }).querySelector(".hpt-root")!;
    expect([root.getAttribute("data-hpt-theme"), root.getAttribute("data-hpt-theme-base")]).toEqual(["host", "mosaic"]);
    expect(winning(root, "--hpt-pane-bg", THEME_RULES, ["base"])?.value).toBe("#121316");
  });

  it("a theme written from nothing takes no built-in paint on its root", () => {
    const { root, paneShell, paneHeader, divider, topBar } = TILING_THEMES[0]!;
    const own: TilingTheme = {
      id: "own",
      label: "own",
      root: { ...root, container: "own-root", viewport: "own-viewport" },
      paneShell,
      paneHeader,
      divider,
      topBar,
      resolvePaneAccentSurface: () => "",
      resolveAccentText: () => "",
      resolveFocusFrame: () => "",
      resolveTabActive: () => "",
    };
    const element: Element = draw(own).querySelector(".hpt-root")!;
    expect(element.getAttribute("data-hpt-theme-base")).toBe("custom");
    expect(winning(element, "background", THEME_RULES, ["base"])).toBeNull();
    expect(winning(element.querySelector("[data-hpt-viewport]")!, "background", THEME_RULES, ["base"])).toBeNull();
    expect(winning(element, "--hpt-source-pane-opacity", THEME_RULES, ["base"])?.value).toBe("0.6");
  });

  it("sets the theme's `vars` inline on the root", () => {
    const root: HTMLElement = draw({ ...TILING_THEMES[1]!, vars: { "--hpt-pane-radius": "3px", "--mine": "1" } }).querySelector<HTMLElement>(".hpt-root")!;
    expect([root.style.getPropertyValue("--hpt-pane-radius"), root.style.getPropertyValue("--mine")]).toEqual(["3px", "1"]);
  });

  it("lets theme.vars['--hpt-header-title-color'] win on unaccented .hpt-accent-text headers while keeping accent composition on accented tiles", () => {
    const tiles: ReadonlyArray<TilingTile> = [
      { id: "a", title: "alpha", accent: "rose" },
      { id: "b", title: "beta" },
    ];
    resizeContainer(1000, 600);
    const { container } = render(
      <TilingRenderer
        layout={LAYOUT}
        tiles={tiles}
        config={{ gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 }}
        onLayoutChange={(): void => {}}
        focusedLeafId="a"
        theme={{ ...TILING_THEMES[0]!, vars: { "--hpt-header-title-color": "#ff00ff" } }}
      />,
    );
    const root = container.querySelector<HTMLElement>(".hpt-root")!;
    expect(root.style.getPropertyValue("--hpt-header-title-color")).toBe("#ff00ff");

    const unaccentedTitle: Element = container.querySelector('article[data-leaf-id="b"] header .hpt-accent-text')!;
    expect(unaccentedTitle).not.toBeNull();
    // No stylesheet rule redeclares --hpt-header-title-color on the unaccented title, so it inherits theme.vars from .hpt-root.
    expect(winning(unaccentedTitle, "--hpt-header-title-color", THEME_RULES, ["base"])).toBeNull();
    expect(winning(unaccentedTitle, "color", THEME_RULES, ["base"])?.value).toBe("var(--hpt-header-title-color)");

    const accentedTitle: Element = container.querySelector('article[data-leaf-id="a"] header .hpt-accent-text.hpt-accent-rose')!;
    expect(accentedTitle).not.toBeNull();
    expect(winning(accentedTitle, "--hpt-header-title-color", THEME_RULES, ["base"])?.value).toBe("var(--hpt-accent-text)");
    expect(winning(accentedTitle, "--hpt-accent-text", THEME_RULES, ["base"])?.value).toBe("#fecdd3");

    const dataAccented = document.createElement("div");
    dataAccented.setAttribute("data-hpt-accent", "rose");
    root.appendChild(dataAccented);
    expect(winning(dataAccented, "--hpt-header-title-color", THEME_RULES, ["base"])?.value).toBe("var(--hpt-accent-text)");
    expect(winning(dataAccented, "--hpt-accent-text", THEME_RULES, ["base"])?.value).toBe("#fecdd3");
  });

  it("keeps top-bar tab button paint via --hpt-button-* under a host @layer base button reset", () => {
    const theme: TilingTheme = TILING_THEMES[0]!;
    const { container } = render(
      <div className="hpt-root" data-hpt-theme={theme.id}>
        <div data-hpt-top-bar="" className={theme.topBar.container}>
          <button type="button" className={theme.topBar.tabBase}>
            Workspace 1
          </button>
        </div>
      </div>,
    );
    const tabButton: Element = container.querySelector("button.hpt-tab")!;
    const tw4ButtonReset: ReadonlyArray<SheetRule> = parseSheet("@layer base { button { border: 0 solid; background-color: transparent; color: inherit; } }");
    const combined: ReadonlyArray<SheetRule> = [...THEME_RULES, ...tw4ButtonReset];
    expect(winning(tabButton, "--hpt-button-border", combined, ["base"])?.value).toBe("1px solid var(--hpt-tab-border)");
    expect(winning(tabButton, "--hpt-button-bg", combined, ["base"])?.value).toBe("var(--hpt-tab-bg)");
    expect(winning(tabButton, "--hpt-button-color", combined, ["base"])?.value).toBe("var(--hpt-tab-color)");
  });

  it("joins every themed element's classes with the theme's `join`", () => {
    const joined: string[] = [];
    const theme: TilingTheme = {
      ...TILING_THEMES[1]!,
      join: (...classes): string => {
        const text: string = classes.filter(Boolean).join(" ");
        joined.push(text);
        return `${text} joined`;
      },
    };
    const container: HTMLElement = draw(theme);
    for (const selector of [".hpt-root", "article[data-leaf-id]", "article header", "[data-hpt-divider]", "[data-hpt-leaf]"]) {
      expect([selector, container.querySelector(selector)?.classList.contains("joined")]).toEqual([selector, true]);
    }
    expect(joined.length).toBeGreaterThan(5);
  });

  it("the library joins strings, numbers, lists and maps in order, and leaves out what is off", () => {
    expect(cn("a", 0, 7, null, undefined, false, true, "", ["b", ["c", { d: true, e: false, f: 1 }]], { g: null })).toBe("a 7 b c d f");
    expect(cn()).toBe("");
    // Two that clash both stay: the style sheet decides.
    expect(cn("p-1", "p-2")).toBe("p-1 p-2");
  });

  it("every class the built-in themes name has a rule in the sheet", () => {
    const tokens: string[] = TILING_THEMES.flatMap((theme: TilingTheme): string[] =>
      [theme.root, theme.paneShell, theme.paneHeader, theme.divider, theme.topBar].flatMap((group): string[] => Object.values(group)),
    );
    const names: ReadonlySet<string> = new Set(
      [...tokens, TILING_THEMES[0]!.resolveFocusFrame("rose"), TILING_THEMES[0]!.resolveTabActive("sky"), TILING_THEMES[0]!.resolveAccentText("pink")]
        .flatMap((token: string): string[] => token.split(" "))
        .filter((name: string): boolean => name !== ""),
    );
    expect(names.size).toBeGreaterThan(30);
    expect([...names].filter((name: string): boolean => !name.startsWith("hpt-") || !HYPR_TILING_STYLES.css.includes(`.${name}`))).toEqual([]);
  });
});
