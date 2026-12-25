/**
 * @jest-environment jsdom
 *
 * Pure CSS custom-property theme stylesheet contract:
 * - byte-parity between `styles/hypr-tiling.css` and `HYPR_TILING_STYLES`
 * - every rule lives inside `@layer base` with zero-specificity `:where(...)`
 * - zero `!important` and zero `--tw-`
 * - all 3 built-in themes (`neon-terminal`, `clean-flat`, `mosaic`) define complete, matching `--hpt-*` sets
 * - all 8 built-in accents define complete, matching `--hpt-accent-*` sets
 * - ref-counted mount/unmount via `mountHyprTilingStyles` on both `Document` and `ShadowRoot`
 * - SSR `serverStyleText` / `serverStyleTags` and server-without-DOM safety.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it } from "@jest/globals";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { TILING_TILE_ACCENTS } from "../engine/accent-hues";
import {
  HYPR_TILING_STYLE_ID,
  HYPR_TILING_STYLES,
  mountHyprTilingStyles,
  serverStyleTags,
  serverStyleText,
  STYLE_ID_ATTRIBUTE,
} from "../dom";

interface CssNode {
  readonly type: string;
  readonly name?: string;
  readonly params?: string;
  readonly selector?: string;
  readonly prop?: string;
  readonly value?: string;
  readonly important?: boolean;
  readonly nodes?: ReadonlyArray<CssNode>;
}

interface ParsedRule {
  readonly selector: string;
  readonly decls: ReadonlyMap<string, string>;
  readonly importantProps: ReadonlyArray<string>;
}

const fromWeb = createRequire(resolve(__dirname, "../../../apps/web/package.json"));
const postcss = fromWeb("postcss") as { parse(css: string): CssNode };

const CSS_FILE_PATH: string = resolve(__dirname, "../styles/hypr-tiling.css");
const CSS_FILE_TEXT: string = readFileSync(CSS_FILE_PATH, "utf8");

function splitTopLevelSelectors(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const ch: string = selector[i]!;
    if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") depth -= 1;
    else if (ch === "," && depth === 0) {
      parts.push(selector.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(selector.slice(start).trim());
  return parts;
}

function isZeroSpecificityWhere(selector: string): boolean {
  if (!selector.startsWith(":where(") || !selector.endsWith(")")) return false;
  if (selector.includes("::")) return false;
  let depth = 0;
  for (let i = 6; i < selector.length; i += 1) {
    const ch: string = selector[i]!;
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth === 0 && i < selector.length - 1) return false;
    }
  }
  return depth === 0;
}

function parseRules(css: string): { topLevel: ReadonlyArray<CssNode>; rules: ReadonlyArray<ParsedRule> } {
  const root: CssNode = postcss.parse(css);
  const topLevel: ReadonlyArray<CssNode> = (root.nodes ?? []).filter((n) => n.type !== "comment");
  const rules: ParsedRule[] = [];
  const visit = (nodes: ReadonlyArray<CssNode>): void => {
    for (const node of nodes) {
      if (node.type === "rule" && node.selector != null) {
        const decls = new Map<string, string>();
        const importantProps: string[] = [];
        for (const child of node.nodes ?? []) {
          if (child.type === "decl" && child.prop != null && child.value != null) {
            decls.set(child.prop, child.value);
            if (child.important) importantProps.push(child.prop);
          }
        }
        for (const part of splitTopLevelSelectors(node.selector)) {
          rules.push({ selector: part, decls, importantProps });
        }
      } else if (node.type === "atrule" && node.nodes != null) {
        visit(node.nodes);
      }
    }
  };
  visit(topLevel);
  return { topLevel, rules };
}

function customPropsFor(rules: ReadonlyArray<ParsedRule>, exactSelector: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const rule of rules) {
    if (rule.selector === exactSelector) {
      for (const [prop, value] of rule.decls) {
        if (prop.startsWith("--hpt-")) out.set(prop, value);
      }
    }
  }
  return out;
}

function stylesIn(root: ParentNode = document): HTMLStyleElement[] {
  return [...root.querySelectorAll<HTMLStyleElement>(`style[${STYLE_ID_ATTRIBUTE}]`)];
}

afterEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
});

describe("hypr-tiling theme CSS stylesheet", () => {
  it("matches styles/hypr-tiling.css byte-for-byte in HYPR_TILING_STYLES", () => {
    expect(HYPR_TILING_STYLE_ID).toBe("hypr-tiling");
    expect(HYPR_TILING_STYLES.id).toBe(HYPR_TILING_STYLE_ID);
    expect(CSS_FILE_TEXT.length).toBeGreaterThan(1000);
    expect(HYPR_TILING_STYLES.css).toBe(CSS_FILE_TEXT);
  });

  it("wraps every rule in @layer base with zero-specificity :where(...) selectors, zero !important, and zero --tw-", () => {
    const { topLevel, rules } = parseRules(HYPR_TILING_STYLES.css);
    expect(topLevel).toHaveLength(1);
    expect(topLevel[0]?.type).toBe("atrule");
    expect(topLevel[0]?.name).toBe("layer");
    expect(topLevel[0]?.params).toBe("base");

    expect(rules.length).toBeGreaterThan(30);
    for (const rule of rules) {
      expect(isZeroSpecificityWhere(rule.selector)).toBe(true);
      expect(rule.importantProps).toEqual([]);
    }
    expect(HYPR_TILING_STYLES.css).not.toMatch(/!important/i);
    expect(HYPR_TILING_STYLES.css).not.toContain("--tw-");
    expect(HYPR_TILING_STYLES.css).not.toMatch(/@apply|@tailwind/);
  });

  it("defines complete, matching --hpt-* token sets across neon-terminal, clean-flat, and mosaic", () => {
    const { rules } = parseRules(HYPR_TILING_STYLES.css);
    const neon = customPropsFor(rules, ':where(.hpt-root[data-hpt-theme="neon-terminal"])');
    const clean = customPropsFor(rules, ':where(.hpt-root[data-hpt-theme="clean-flat"])');
    const mosaic = customPropsFor(rules, ':where(.hpt-root[data-hpt-theme="mosaic"])');

    const neonKeys = [...neon.keys()].sort();
    const cleanKeys = [...clean.keys()].sort();
    const mosaicKeys = [...mosaic.keys()].sort();

    expect(neonKeys.length).toBeGreaterThanOrEqual(60);
    expect(cleanKeys).toEqual(neonKeys);
    expect(mosaicKeys).toEqual(neonKeys);

    for (const map of [neon, clean, mosaic]) {
      for (const value of map.values()) expect(value.trim().length).toBeGreaterThan(0);
    }

    // Spot-check faithful theme distinctions from builtins.ts.
    expect(neon.get("--hpt-root-bg")).toContain("linear-gradient");
    expect(clean.get("--hpt-root-bg")).toBe("transparent");
    expect(clean.get("--hpt-viewport-bg")).toBe("transparent");
    expect(mosaic.get("--hpt-root-bg")).toBe("transparent");
    expect(mosaic.get("--hpt-pane-bg")).toBe("#121316");
    expect(mosaic.get("--hpt-header-min-height")).toBe("40px");
    expect(mosaic.get("--hpt-divider-radius")).toBe("9999px");
    expect(neon.get("--hpt-pane-backdrop")).toContain("blur(12px)");
    expect(clean.get("--hpt-pane-backdrop")).toBe("none");
  });

  it("draws a resting 1px pane border only in clean-flat and mosaic", () => {
    const { rules } = parseRules(HYPR_TILING_STYLES.css);
    const width = (theme: string): string | undefined =>
      customPropsFor(rules, `:where(.hpt-root[data-hpt-theme="${theme}"])`).get("--hpt-pane-border-width");
    expect(width("neon-terminal")).toBe("0px");
    expect(width("clean-flat")).toBe("1px");
    expect(width("mosaic")).toBe("1px");
  });

  it("keeps the pane shadow or focus glow under the invalid-drop ring", () => {
    const { rules } = parseRules(HYPR_TILING_STYLES.css);
    const shadow = (selector: string): string | undefined =>
      rules.find((r) => r.selector === selector)?.decls.get("box-shadow");
    const invalid = ':where(.hpt-root .hpt-pane[data-hpt-invalid-drop="true"])';
    const focusedInvalid = ':where(.hpt-root .hpt-pane[data-hpt-focused="true"][data-hpt-invalid-drop="true"])';
    expect(shadow(invalid)).toBe("var(--hpt-pane-invalid-ring), var(--hpt-pane-shadow)");
    expect(shadow(focusedInvalid)).toBe("var(--hpt-pane-invalid-ring), var(--hpt-pane-focus-shadow)");
    const order = rules.map((r) => r.selector);
    expect(order.indexOf(focusedInvalid)).toBeGreaterThan(order.indexOf(invalid));
  });

  it("composes accents from inherited recipes, never from a themed ancestor selector", () => {
    const { rules } = parseRules(HYPR_TILING_STYLES.css);
    for (const rule of rules) {
      expect(rule.selector).not.toMatch(/data-hpt-theme[^\]]*\]\)?[^,]*\s\[data-hpt-accent/);
    }

    for (const theme of ["neon-terminal", "clean-flat", "mosaic"]) {
      const tokens = customPropsFor(rules, `:where(.hpt-root[data-hpt-theme="${theme}"])`);
      // The unmixed side of each recipe stays equal to the theme's own token.
      for (const [recipe, token] of [
        ["pane-border", "pane-border-color"],
        ["focus-border", "pane-focus-border-color"],
        ["tab-border", "tab-active-border"],
        ["tab-bg", "tab-active-bg"],
        ["tab-color", "tab-active-color"],
      ]) {
        expect(tokens.get(`--hpt-compose-${recipe}`)).toBe(tokens.get(`--hpt-${token}`));
      }
    }

    const defined = new Set(rules.flatMap((r) => [...r.decls.keys()]));
    const undefinedRefs = [...HYPR_TILING_STYLES.css.matchAll(/var\((--[\w-]+)\s*\)/g)]
      .map((m) => m[1]!)
      .filter((name) => !defined.has(name));
    expect(undefinedRefs).toEqual([]);
  });

  it("scopes accent title composition to the eight explicit hue classes, never matching .hpt-accent-text", () => {
    const { rules } = parseRules(HYPR_TILING_STYLES.css);
    expect(rules.some((r) => r.selector.includes('[class*="hpt-accent-"]'))).toBe(false);

    const headerColorSelectors = new Set(
      rules.filter((r) => r.decls.get("--hpt-header-title-color") === "var(--hpt-accent-text)").map((r) => r.selector),
    );
    expect(headerColorSelectors.has(":where(.hpt-root[data-hpt-accent])")).toBe(true);
    expect(headerColorSelectors.has(":where(.hpt-root [data-hpt-accent])")).toBe(true);
    for (const accent of TILING_TILE_ACCENTS) {
      expect(headerColorSelectors.has(`:where(.hpt-root .hpt-accent-${accent})`)).toBe(true);
    }
    expect(headerColorSelectors.has(":where(.hpt-root .hpt-accent-text)")).toBe(false);
  });

  it("stores tab and tab-hover paint in --hpt-button-* custom properties so button resets keep tab styling", () => {
    const { rules } = parseRules(HYPR_TILING_STYLES.css);
    const declsOf = (selector: string): ReadonlyMap<string, string> | undefined =>
      rules.find((r) => r.selector === selector)?.decls;

    const tab = declsOf(":where(.hpt-root .hpt-tab)");
    expect(tab?.get("--hpt-button-border")).toBe("1px solid var(--hpt-tab-border)");
    expect(tab?.get("--hpt-button-bg")).toBe("var(--hpt-tab-bg)");
    expect(tab?.get("--hpt-button-color")).toBe("var(--hpt-tab-color)");
    expect(tab?.get("border")).toBe("var(--hpt-button-border)");
    expect(tab?.get("background")).toBe("var(--hpt-button-bg)");
    expect(tab?.get("color")).toBe("var(--hpt-button-color)");

    for (const hoverSelector of [":where(.hpt-root .hpt-tab:hover)", ":where(.hpt-root .hpt-tab-inactive:hover)"]) {
      const hover = declsOf(hoverSelector);
      expect(hover?.get("--hpt-button-border")).toBe("1px solid var(--hpt-tab-hover-border)");
      expect(hover?.get("--hpt-button-color")).toBe("var(--hpt-tab-hover-color)");
      expect(hover?.get("border-color")).toBe("var(--hpt-tab-hover-border)");
      expect(hover?.get("color")).toBe("var(--hpt-tab-hover-color)");
    }
  });

  it("defines complete, matching --hpt-accent-* sets for all 8 built-in accents and covers core chrome primitives", () => {
    const { rules } = parseRules(HYPR_TILING_STYLES.css);
    const baseline = customPropsFor(rules, ':where(.hpt-root [data-hpt-accent="cyan"])');
    const baselineKeys = [...baseline.keys()].sort();
    expect(baselineKeys.length).toBeGreaterThanOrEqual(11);

    for (const accent of TILING_TILE_ACCENTS) {
      const rootAccent = customPropsFor(rules, `:where(.hpt-root[data-hpt-accent="${accent}"])`);
      const childAccent = customPropsFor(rules, `:where(.hpt-root [data-hpt-accent="${accent}"])`);
      expect([...rootAccent.keys()].sort()).toEqual(baselineKeys);
      expect([...childAccent.keys()].sort()).toEqual(baselineKeys);
    }

    const selectors = new Set(rules.map((r) => r.selector));
    for (const hook of [
      ":where(.hpt-root)",
      ":where(.hpt-root .hpt-viewport)",
      ":where(.hpt-root .hpt-pane)",
      ":where(.hpt-root .hpt-pane-body)",
      ":where(.hpt-root .hpt-pane-header)",
      ":where(.hpt-root .hpt-pane-title)",
      ":where(.hpt-root .hpt-pane-control)",
      ':where(.hpt-root .hpt-pane-control[aria-disabled="true"])',
      ":where(.hpt-root .hpt-lifted-pane)",
      ":where(.hpt-root .hpt-drop-indicator)",
      ":where(.hpt-cursor-badge)",
      ":where(.hpt-root .hpt-divider)",
      ":where(.hpt-root .hpt-top-bar)",
      ":where(.hpt-root .hpt-tab)",
      ":where(.hpt-root .hpt-switcher-card)",
    ]) {
      expect(selectors.has(hook)).toBe(true);
    }
  });
});

describe("mountHyprTilingStyles and SSR style helpers", () => {
  it("ref-counts mount/unmount on Document and ShadowRoot independently", () => {
    const otherDoc = document.implementation.createHTMLDocument("other");
    const shadow = document.body.appendChild(document.createElement("div")).attachShadow({ mode: "open" });

    const docA = mountHyprTilingStyles();
    const docB = mountHyprTilingStyles();
    const otherA = mountHyprTilingStyles({ root: otherDoc });
    const shadowA = mountHyprTilingStyles({ root: shadow });
    const shadowB = mountHyprTilingStyles({ root: shadow });

    expect(stylesIn()).toHaveLength(1);
    expect(stylesIn()[0]?.getAttribute(STYLE_ID_ATTRIBUTE)).toBe(HYPR_TILING_STYLE_ID);
    expect(stylesIn()[0]?.textContent).toBe(HYPR_TILING_STYLES.css);
    expect(stylesIn(otherDoc)).toHaveLength(1);
    expect(stylesIn(shadow)).toHaveLength(1);
    expect(stylesIn(shadow)[0]?.parentNode).toBe(shadow);

    // Release is idempotent and waits until the last user in each root disconnects.
    docA();
    docA();
    expect(stylesIn()).toHaveLength(1);
    shadowA();
    expect(stylesIn(shadow)).toHaveLength(1);
    otherA();
    expect(stylesIn(otherDoc)).toHaveLength(0);
    expect(stylesIn()).toHaveLength(1);
    expect(stylesIn(shadow)).toHaveLength(1);

    docB();
    expect(stylesIn()).toHaveLength(0);
    expect(stylesIn(shadow)).toHaveLength(1);
    shadowB();
    expect(stylesIn(shadow)).toHaveLength(0);
  });

  it("skips injection when injectStyles is false", () => {
    const releaseOff = mountHyprTilingStyles({ injectStyles: false });
    expect(stylesIn()).toHaveLength(0);
    const releaseOn = mountHyprTilingStyles();
    expect(stylesIn()).toHaveLength(1);
    releaseOff();
    expect(stylesIn()).toHaveLength(1);
    releaseOn();
    expect(stylesIn()).toHaveLength(0);
  });

  it("supports SSR serverStyleText and serverStyleTags without duplicating on hydration", () => {
    const text = serverStyleText([HYPR_TILING_STYLES]);
    expect(text).toBe(HYPR_TILING_STYLES.css);

    const tags = serverStyleTags([HYPR_TILING_STYLES]);
    expect(tags).toBe(`<style ${STYLE_ID_ATTRIBUTE}="${HYPR_TILING_STYLE_ID}">${HYPR_TILING_STYLES.css}</style>`);

    document.head.innerHTML = tags;
    const serverEl = stylesIn()[0];
    expect(serverEl).toBeDefined();

    const release = mountHyprTilingStyles();
    expect(stylesIn()).toEqual([serverEl]);
    release();
    // Server-owned tag stays in place after client unmount.
    expect(stylesIn()).toEqual([serverEl]);
  });

  it("is a no-op on a server with no global document", () => {
    const loadModule = (file: string, deps: Record<string, unknown>): Record<string, unknown> => {
      const source = readFileSync(resolve(__dirname, "../dom", file), "utf8");
      const { outputText } = transpileModule(source, {
        compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
      });
      const exports: Record<string, unknown> = {};
      runInNewContext(outputText, {
        exports,
        require: (id: string): unknown => deps[id],
      });
      return exports;
    };

    const injector = loadModule("style-injector.ts", { "./style-layers": loadModule("style-layers.ts", {}) });
    const themeStyles = loadModule("theme-styles.ts", {
      "./style-injector": injector,
      "./theme-css/tokens": loadModule("theme-css/tokens.ts", {}),
      "./theme-css/primitives": loadModule("theme-css/primitives.ts", {}),
      "./theme-css/chrome": loadModule("theme-css/chrome.ts", {}),
    }) as unknown as {
      HYPR_TILING_STYLES: typeof HYPR_TILING_STYLES;
      mountHyprTilingStyles: typeof mountHyprTilingStyles;
    };
    const release = themeStyles.mountHyprTilingStyles();
    expect(() => release()).not.toThrow();
    expect(themeStyles.HYPR_TILING_STYLES.css).toBe(CSS_FILE_TEXT);
  });
});
