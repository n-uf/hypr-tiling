/**
 * @jest-environment jsdom
 *
 * Under forced colors the browser drops every `box-shadow`, so a theme's `focus-visible:ring-*` draws nothing there,
 * and the chrome stylesheet removes the browser's outline. The same stylesheet gives every focusable chrome element
 * (header controls, tabs, dividers) an outline on keyboard focus under forced colors instead.
 *
 * jsdom applies no stylesheet and has no forced colors: the rule is read from the stylesheet the renderer emits, and
 * matched against the elements it draws.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import * as React from "react";
import { renderToString } from "react-dom/server";
import { cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type {
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingTile,
} from "../engine/types";

const VIEWPORT: { width: number; height: number } = { width: 1440, height: 900 };
const originals: Array<[string, PropertyDescriptor | undefined]> = [];

beforeAll((): void => {
  for (const [name, read] of [
    ["clientWidth", (): number => VIEWPORT.width],
    ["clientHeight", (): number => VIEWPORT.height],
  ] as const) {
    originals.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: read });
  }
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
    addListener: (): void => undefined,
    removeListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  originals.push(["getBoundingClientRect", Object.getOwnPropertyDescriptor(HTMLElement.prototype, "getBoundingClientRect")]);
  Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value: (): DOMRect => new DOMRect(0, 0, VIEWPORT.width, VIEWPORT.height),
  });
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
    if (descriptor != null) Object.defineProperty(HTMLElement.prototype, name, descriptor);
  }
});

afterEach((): void => {
  cleanup();
});

const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId });
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "d", "e"].map(
  (id: string): TilingTile => ({ id: `t${id}`, title: id.toUpperCase() }),
);
/** A | (B / group G of D, E): two dividers, a tab group and every header control. */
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
    first: leaf("B", "tb"),
    second: { kind: "group", id: "G", activeMemberId: "D", members: [leaf("D", "td"), leaf("E", "te")] },
  },
};
const CONFIG: TilingLayoutConfig = { gapPx: 6, handleSizePx: 6, minPaneSizePx: 100 };
const INTERACTION: TilingInteractionCapabilities = {
  customCursor: false,
  dragRecovery: { enable: false },
  paneSwitching: { showTabStrip: true, showSwitcherOverlay: false },
  paneTitleBarControls: { sizing: true, acquireSpace: true, collapse: true },
};

/** At 390 × 844 with a fold floor the side-by-side split folds: one side open, the other a spine segment. */
const FOLDED: TilingLayoutConfig = { ...CONFIG, fold: { minPanePx: { width: 220, height: 200 } } };

/** The default tile, with the chrome stylesheet as the renderer emits it by default (or as asked). */
function mount(
  options: { readonly config?: TilingLayoutConfig; readonly viewport?: { width: number; height: number }; readonly native?: boolean } = {},
): HTMLElement {
  VIEWPORT.width = options.viewport?.width ?? 1440;
  VIEWPORT.height = options.viewport?.height ?? 900;
  const { container } = render(
    <TilingRenderer
      tiles={TILES}
      config={options.config ?? CONFIG}
      interaction={INTERACTION}
      layout={LAYOUT}
      onLayoutChange={(): void => undefined}
      {...(options.native === true ? { chromeFocusOutline: "native" as const } : {})}
    />,
  );
  return container;
}

interface CssNode {
  readonly type: string;
  readonly name?: string;
  readonly params?: string;
  readonly selector?: string;
  readonly prop?: string;
  readonly value?: string;
  readonly nodes?: ReadonlyArray<CssNode>;
}
const fromWeb = createRequire(resolve(__dirname, "../../../apps/web/package.json"));
const postcss = fromWeb("postcss") as { parse(css: string): CssNode };

/** The rules of the chrome focus stylesheet in source order, each with the media query it sits in. */
function chromeFocusRules(): ReadonlyArray<{ readonly media: string | null; readonly rule: CssNode }> {
  const sheets: string[] = [...document.querySelectorAll("style")]
    .map((style: HTMLStyleElement): string => style.textContent ?? "")
    .filter((css: string): boolean => css.includes(":focus-visible") && css.includes("outline"));
  expect(sheets).toHaveLength(1);
  const rules: Array<{ media: string | null; rule: CssNode }> = [];
  const walk = (nodes: ReadonlyArray<CssNode>, media: string | null): void => {
    for (const node of nodes) {
      if (node.type === "rule") rules.push({ media, rule: node });
      else if (node.type === "atrule" && node.name === "media") walk(node.nodes ?? [], node.params ?? null);
    }
  };
  walk(postcss.parse(sheets[0]!).nodes ?? [], null);
  return rules;
}

/** The arguments of a selector's functional pseudo-class, split at the top level. */
function splitArgs(inner: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < inner.length; index += 1) {
    const char: string = inner[index]!;
    if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth -= 1;
    else if (char === "," && depth === 0) {
      args.push(inner.slice(start, index).trim());
      start = index + 1;
    }
  }
  args.push(inner.slice(start).trim());
  return args;
}

type Specificity = readonly [number, number, number];
const add = (a: Specificity, b: Specificity): Specificity => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const compare = (a: Specificity, b: Specificity): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/**
 * A selector's specificity (Selectors 4): ids, then classes, attributes and pseudo-classes, then types. `:is()` and
 * `:not()` count as their heaviest argument, `:where()` as nothing. Enough for the chrome stylesheet's selectors.
 */
function specificity(selector: string): Specificity {
  let total: Specificity = [0, 0, 0];
  let index = 0;
  while (index < selector.length) {
    const rest: string = selector.slice(index);
    const fn: RegExpMatchArray | null = rest.match(/^:(is|not|where|has)\(/);
    if (fn != null) {
      let depth = 1;
      let end: number = fn[0].length;
      while (depth > 0) {
        if (rest[end] === "(") depth += 1;
        else if (rest[end] === ")") depth -= 1;
        end += 1;
      }
      if (fn[1] !== "where") {
        const args: Specificity[] = splitArgs(rest.slice(fn[0].length, end - 1)).map(specificity);
        total = add(total, args.reduce((max: Specificity, next: Specificity): Specificity => (compare(next, max) > 0 ? next : max)));
      }
      index += end;
      continue;
    }
    const token: RegExpMatchArray | null = rest.match(/^(#[\w-]+|\.[\w-]+|\[[^\]]*\]|::?[\w-]+|[a-zA-Z][\w-]*|\*|[\s>+~]+)/);
    if (token == null) throw new Error(`cannot read ${rest}`);
    const text: string = token[0];
    if (text.startsWith("#")) total = add(total, [1, 0, 0]);
    else if (text.startsWith("::")) total = add(total, [0, 0, 1]);
    else if (text.startsWith(".") || text.startsWith("[") || text.startsWith(":")) total = add(total, [0, 1, 0]);
    else if (/^[a-zA-Z]/.test(text)) total = add(total, [0, 0, 1]);
    index += text.length;
  }
  return total;
}

describe("under forced colors every focusable chrome element shows keyboard focus with an outline", () => {
  it("reads selectors' specificity as the browser does", () => {
    expect(specificity(".hpt-root :is(button, article[data-leaf-id]):focus-visible")).toEqual([0, 3, 1]);
    expect(specificity(".a :where(#b) :not(#c, d)")).toEqual([1, 1, 0]);
  });

  it("the forced-colors rule draws a solid outline in a system colour, and outweighs the rule that removes outlines", () => {
    mount();
    const rules = chromeFocusRules();
    const forced = rules.filter(({ media }): boolean => media != null && /forced-colors:\s*active/.test(media));
    expect(forced).toHaveLength(1);
    const outline: string | undefined = forced[0]!.rule.nodes?.find((node: CssNode): boolean => node.prop === "outline")?.value;
    expect(outline).toBeDefined();
    const [width, style, colour] = outline!.split(/\s+/);
    expect(parseFloat(width!)).toBeGreaterThan(0);
    expect(style).toBe("solid");
    // Drawn inside the element, so a rail or tab strip that clips its overflow does not hide it.
    const offset: string | undefined = forced[0]!.rule.nodes?.find((node: CssNode): boolean => node.prop === "outline-offset")?.value;
    expect(parseFloat(offset ?? "0")).toBeLessThanOrEqual(-parseFloat(width!));
    // A system colour keeps its meaning under forced colors; an author colour is replaced.
    expect(["Highlight", "CanvasText", "ButtonText", "LinkText"]).toContain(colour);
    expect(forced[0]!.rule.selector!.endsWith(":focus-visible")).toBe(true);

    // Every rule outside the media query that sets `outline: none` on focus is lighter, or as heavy and earlier.
    const forcedAt: number = rules.indexOf(forced[0]!);
    const forcedWeight: Specificity = specificity(forced[0]!.rule.selector!);
    const removing = rules.filter(
      ({ media, rule }): boolean => media == null && (rule.nodes ?? []).some((node: CssNode): boolean => node.prop === "outline" && node.value === "none"),
    );
    expect(removing.length).toBeGreaterThan(0);
    for (const entry of removing) {
      for (const selector of splitArgs(entry.rule.selector!)) {
        const order: number = compare(forcedWeight, specificity(selector));
        expect([selector, order > 0 || (order === 0 && rules.indexOf(entry) < forcedAt)]).toEqual([selector, true]);
      }
    }
  });

  it.each([
    ["open at 1440 × 900", {}],
    ["folded at 390 × 844", { config: FOLDED, viewport: { width: 390, height: 844 } }],
  ] as const)("%s: every focusable element the renderer draws is one the rule reaches", (_name, options) => {
    const container: HTMLElement = mount(options);
    const rules = chromeFocusRules();
    const forced = rules.find(({ media }): boolean => media != null && /forced-colors:\s*active/.test(media))!;
    const reached: string = forced.rule.selector!.replace(/:focus-visible$/, "");
    const root: HTMLElement = container.querySelector<HTMLElement>(".hpt-root")!;
    const focusable: HTMLElement[] = [...root.querySelectorAll<HTMLElement>("*")].filter(
      (element: HTMLElement): boolean => element.tabIndex >= 0 && element.getAttribute("aria-hidden") !== "true",
    );
    const kinds: Set<string> = new Set(
      focusable.map((element: HTMLElement): string =>
        element.hasAttribute("data-leaf-id") ? "pane" : (element.getAttribute("role") ?? element.tagName.toLowerCase()),
      ),
    );
    // The layout draws every kind the rule is for: header controls, tabs, dividers and pane roots.
    expect(["button", "tab", "separator", "pane"].filter((kind: string): boolean => !kinds.has(kind))).toEqual([]);
    // Folded, the spine segments (buttons on a rail that clips its overflow) are among them.
    if ("config" in options) expect(root.querySelectorAll("[data-hpt-fold-spine-leaf]").length).toBeGreaterThan(0);
    const missed: string[] = focusable
      .filter((element: HTMLElement): boolean => !element.matches(reached))
      .map((element: HTMLElement): string => element.getAttribute("aria-label") ?? element.outerHTML.slice(0, 80));
    expect(missed).toEqual([]);
  });

  it("with the browser's own outline kept, no forced-colors rule is emitted", () => {
    // Server-rendered, so styles hoisted into this document by earlier mounts do not count.
    const markup = (native: boolean): string =>
      renderToString(
        <TilingRenderer
          tiles={TILES}
          config={CONFIG}
          interaction={INTERACTION}
          layout={LAYOUT}
          onLayoutChange={(): void => undefined}
          {...(native ? { chromeFocusOutline: "native" as const } : {})}
        />,
      );
    expect(markup(false)).toMatch(/forced-colors:\s*active/);
    expect(markup(true)).not.toMatch(/forced-colors/);
  });
});
