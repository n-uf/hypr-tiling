/**
 * @jest-environment jsdom
 *
 * Structural CSS contract: `@n-uf/hypr-tiling` mounts a dedicated `<style data-hpt-style-id="hypr-tiling-chrome-structure">`
 * wrapped in `@layer base` and scoped to `.hpt-root`, covering every structural layout/positioning/clipping/
 * stacking/pointer-event/button-reset rule the renderer needs without Tailwind scanning, while leaving
 * `hypr-tiling-chrome-cursor` and `hypr-tiling-chrome-focus` unlayered and keeping portaled overlays
 * self-contained via inline styles.
 *
 * Red controls: `scripts/structural-css-mutants.mjs`.
 */
import * as React from "react";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it } from "@jest/globals";
import { act, fireEvent, render } from "@testing-library/react";
import { DEFAULT_TILING_LAYOUT_CONFIG, TilingRenderer } from "../react/tiling-renderer";
import type { TilingLayoutConfig, TilingLayoutNode, TilingTile } from "../react/types";
import { installProbeDom, resizeContainer } from "./helpers/probe-dom";

installProbeDom();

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

function styleById(id: string): HTMLStyleElement | null {
  return document.querySelector<HTMLStyleElement>(`style[data-hpt-style-id="${id}"]`);
}

/** The root's box rule: a page stage's root is the host's page and is left out. */
const ROOT_SELECTOR: string = ".hpt-root:where(:not([data-hpt-workspace-transition-geometry]))";

function splitTopLevelSelectors(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < selector.length; index += 1) {
    const ch: string = selector[index]!;
    if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") depth -= 1;
    else if (ch === "," && depth === 0) {
      parts.push(selector.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(selector.slice(start).trim());
  return parts;
}

function collectLayerBaseRules(css: string): {
  readonly topLevelNodes: ReadonlyArray<CssNode>;
  readonly rules: ReadonlyArray<{ readonly selector: string; readonly decls: ReadonlyMap<string, string> }>;
} {
  const root: CssNode = postcss.parse(css);
  const topLevelNodes: ReadonlyArray<CssNode> = root.nodes ?? [];
  const rules: Array<{ selector: string; decls: Map<string, string> }> = [];
  const visit = (nodes: ReadonlyArray<CssNode>): void => {
    for (const node of nodes) {
      if (node.type === "rule" && node.selector != null) {
        const decls = new Map<string, string>();
        for (const child of node.nodes ?? []) {
          if (child.type === "decl" && child.prop != null && child.value != null) {
            decls.set(child.prop, child.value);
          }
        }
        for (const part of splitTopLevelSelectors(node.selector)) {
          rules.push({ selector: part, decls });
        }
      } else if (node.type === "atrule" && node.nodes != null) {
        visit(node.nodes);
      }
    }
  };
  visit(topLevelNodes);
  return { topLevelNodes, rules };
}

function declsFor(
  rules: ReadonlyArray<{ readonly selector: string; readonly decls: ReadonlyMap<string, string> }>,
  selector: string,
): Map<string, string> {
  const merged = new Map<string, string>();
  for (const rule of rules) {
    if (rule.selector === selector) {
      for (const [prop, value] of rule.decls) {
        merged.set(prop, value);
      }
    }
  }
  return merged;
}

const NESTED_WITH_GROUP_LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: {
    kind: "split",
    id: "left-col",
    axis: "vertical",
    ratio: 0.5,
    first: { kind: "leaf", id: "leaf-a", tileId: "a" },
    second: { kind: "leaf", id: "leaf-b", tileId: "b" },
  },
  second: {
    kind: "group",
    id: "grp-1",
    activeMemberId: "leaf-c",
    members: [
      { kind: "leaf", id: "leaf-c", tileId: "c" },
      { kind: "leaf", id: "leaf-d", tileId: "d" },
    ],
  },
};

const TILES: ReadonlyArray<TilingTile> = [
  { id: "a", title: "Alpha", titleBarContent: <span>toolbar-a</span>, rows: ["row a"] },
  { id: "b", title: "Beta", rows: ["row b"] },
  { id: "c", title: "Gamma", rows: ["row c"] },
  { id: "d", title: "Delta", rows: ["row d"] },
];

async function flushFrames(): Promise<void> {
  await act(async (): Promise<void> => {
    await new Promise<void>((done: () => void): void => {
      window.requestAnimationFrame((): void => {
        window.requestAnimationFrame((): void => {
          done();
        });
      });
    });
  });
}

function dispatchPointer(target: EventTarget, type: string, init: PointerEventInit): void {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "mouse",
    button: 0,
    buttons: type === "pointerup" ? 0 : 1,
    ...init,
  });
  target.dispatchEvent(event);
}

describe("structural CSS contract", (): void => {
  it("emits hypr-tiling-chrome-structure inside @layer base, scoped to .hpt-root, with all structural hooks", (): void => {
    resizeContainer(960, 640);
    const { unmount } = render(
      <TilingRenderer
        layout={NESTED_WITH_GROUP_LAYOUT}
        tiles={TILES}
        config={DEFAULT_TILING_LAYOUT_CONFIG}
        onLayoutChange={(): void => {}}
      />,
    );

    const structureStyle: HTMLStyleElement | null = styleById("hypr-tiling-chrome-structure");
    expect(structureStyle).not.toBeNull();
    const css: string = structureStyle?.textContent ?? "";
    expect(css.length).toBeGreaterThan(200);

    const { topLevelNodes, rules } = collectLayerBaseRules(css);
    // Every top-level node in the structural stylesheet must be `@layer base`.
    const meaningfulTop = topLevelNodes.filter((node: CssNode): boolean => node.type !== "comment");
    expect(meaningfulTop).toHaveLength(1);
    expect(meaningfulTop[0]?.type).toBe("atrule");
    expect(meaningfulTop[0]?.name).toBe("layer");
    expect(meaningfulTop[0]?.params).toBe("base");

    // Every selector must be scoped to `.hpt-root` and never use a wildcard `*`.
    expect(rules.length).toBeGreaterThan(25);
    for (const rule of rules) {
      expect(rule.selector.startsWith(".hpt-root")).toBe(true);
      expect(rule.selector).not.toContain("*");
    }

    // Never ship visual/theme-varying values inside the structural stylesheet: a button's radius is only read.
    expect(css.replaceAll("border-radius: var(--hpt-button-radius, 0);", "")).not.toMatch(
      /border-radius|box-shadow|min-height:\s*42px|padding:\s*4px/,
    );

    // The renderer's own buttons are reset to the paint their class holds, and to nothing where it holds none.
    for (const button of [
      ".hpt-root [data-hpt-tile-controls] button",
      ".hpt-root [data-hpt-top-bar] button",
      ".hpt-root [data-hpt-pane-switcher-list] button",
      ".hpt-root [data-hpt-fold-spine]",
    ]) {
      const decls = declsFor(rules, button);
      expect([button, decls.get("border"), decls.get("background"), decls.get("color"), decls.get("font")]).toEqual([
        button,
        "var(--hpt-button-border, 0 solid)",
        "var(--hpt-button-bg, transparent)",
        "var(--hpt-button-color, inherit)",
        "var(--hpt-button-font, inherit)",
      ]);
    }

    // Verify all key structural hooks and their critical properties.
    const rootDecls = declsFor(rules, ROOT_SELECTOR);
    expect(rootDecls.get("display")).toBe("flex");
    expect(rootDecls.get("flex-direction")).toBe("column");
    expect(rootDecls.get("width")).toBe("100%");
    expect(rootDecls.get("height")).toBe("100%");
    expect(rootDecls.get("min-width")).toBe("0");
    expect(rootDecls.get("min-height")).toBe("0");
    expect(rootDecls.get("overflow")).toBe("hidden");

    const viewportDecls = declsFor(rules, ".hpt-root [data-hpt-viewport]");
    expect(viewportDecls.get("position")).toBe("relative");
    expect(viewportDecls.get("flex")).toBe("1 1 0%");
    expect(viewportDecls.get("min-width")).toBe("0");
    expect(viewportDecls.get("min-height")).toBe("0");
    expect(viewportDecls.get("overflow")).toBe("hidden");

    const splitDecls = declsFor(rules, ".hpt-root [data-hpt-split]");
    expect(splitDecls.get("display")).toBe("flex");
    expect(splitDecls.get("min-width")).toBe("0");
    expect(splitDecls.get("min-height")).toBe("0");
    expect(declsFor(rules, '.hpt-root [data-hpt-split="horizontal"]').get("flex-direction")).toBe("row");
    expect(declsFor(rules, '.hpt-root [data-hpt-split="vertical"]').get("flex-direction")).toBe("column");
    expect(declsFor(rules, ".hpt-root [data-hpt-split-branch]").get("display")).toBe("flex");

    const leafDecls = declsFor(rules, ".hpt-root [data-hpt-leaf]");
    expect(leafDecls.get("position")).toBe("relative");
    expect(leafDecls.get("width")).toBe("100%");
    expect(leafDecls.get("height")).toBe("100%");
    expect(leafDecls.get("min-width")).toBe("0");
    expect(leafDecls.get("min-height")).toBe("0");

    const groupDecls = declsFor(rules, ".hpt-root .hpt-group");
    expect(groupDecls.get("display")).toBe("flex");
    expect(groupDecls.get("flex-direction")).toBe("column");
    expect(groupDecls.get("width")).toBe("100%");
    expect(groupDecls.get("height")).toBe("100%");
    expect(groupDecls.get("overflow")).toBe("hidden");

    const groupActiveDecls = declsFor(rules, ".hpt-root .hpt-group-active");
    expect(groupActiveDecls.get("flex")).toBe("1 1 0%");
    expect(groupActiveDecls.get("min-height")).toBe("0");
    expect(groupActiveDecls.get("overflow")).toBe("hidden");

    const tabStripDecls = declsFor(rules, ".hpt-root .hpt-tab-strip");
    expect(tabStripDecls.get("display")).toBe("flex");
    expect(tabStripDecls.get("flex-shrink")).toBe("0");
    expect(tabStripDecls.get("align-items")).toBe("center");
    expect(tabStripDecls.get("overflow")).toBe("hidden");

    const tabDecls = declsFor(rules, ".hpt-root .hpt-group-tab");
    expect(tabDecls.get("appearance")).toBe("none");
    expect(tabDecls.get("display")).toBe("flex");
    expect(tabDecls.get("min-width")).toBe("0");

    expect(declsFor(rules, ".hpt-root .hpt-tab-strip-trailing").get("margin-left")).toBe("auto");
    expect(declsFor(rules, ".hpt-root .hpt-group-tab-eject").get("appearance")).toBe("none");
    expect(declsFor(rules, ".hpt-root .hpt-group-tab-ungroup").get("appearance")).toBe("none");

    const foldRailDecls = declsFor(rules, ".hpt-root [data-hpt-fold-rail]");
    expect(foldRailDecls.get("position")).toBe("relative");
    expect(foldRailDecls.get("flex-shrink")).toBe("0");

    const foldSpineDecls = declsFor(rules, ".hpt-root [data-hpt-fold-spine]");
    expect(foldSpineDecls.get("appearance")).toBe("none");
    expect(foldSpineDecls.get("position")).toBe("absolute");
    expect(foldSpineDecls.get("display")).toBe("flex");
    expect(foldSpineDecls.get("box-sizing")).toBe("border-box");

    const dividerDecls = declsFor(rules, ".hpt-root [data-hpt-divider]");
    expect(dividerDecls.get("box-sizing")).toBe("border-box");
    expect(dividerDecls.get("flex-shrink")).toBe("0");
    expect(dividerDecls.get("background-clip")).toBe("content-box");
    expect(declsFor(rules, '.hpt-root [data-hpt-divider="col"]').get("height")).toBe("100%");
    expect(declsFor(rules, '.hpt-root [data-hpt-divider="row"]').get("width")).toBe("100%");
    expect(declsFor(rules, ".hpt-root [data-static-gap-spacer]").get("flex-shrink")).toBe("0");

    const articleDecls = declsFor(rules, ".hpt-root article[data-leaf-id]");
    expect(articleDecls.get("display")).toBe("flex");
    expect(articleDecls.get("flex-direction")).toBe("column");
    expect(articleDecls.get("width")).toBe("100%");
    expect(articleDecls.get("height")).toBe("100%");

    expect(declsFor(rules, ".hpt-root [data-hpt-tile-header]").get("display")).toBe("flex");
    expect(declsFor(rules, ".hpt-root [data-hpt-tile-titlebar-content]").get("flex")).toBe("1 1 0%");
    expect(declsFor(rules, ".hpt-root [data-hpt-tile-controls]").get("margin-left")).toBe("auto");
    expect(declsFor(rules, ".hpt-root [data-hpt-tile-body]").get("overflow-y")).toBe("auto");

    expect(declsFor(rules, ".hpt-root [data-hpt-drop-indicator]").get("pointer-events")).toBe("none");
    expect(declsFor(rules, ".hpt-root [data-hpt-drop-indicator]").get("position")).toBe("absolute");
    expect(declsFor(rules, ".hpt-root [data-hpt-pane-switcher]").get("pointer-events")).toBe("none");
    expect(declsFor(rules, ".hpt-root [data-hpt-pane-switcher-card]").get("pointer-events")).toBe("auto");
    expect(declsFor(rules, ".hpt-root .hpt-motion-overflow").get("overflow")).toBe("hidden");
    expect(declsFor(rules, '.hpt-root [data-hpt-overflow="visible"]').get("overflow")).toBe("visible");

    // Cursor and focus chrome stylesheets remain unlayered.
    const cursorCss: string = styleById("hypr-tiling-chrome-cursor")?.textContent ?? "";
    const focusCss: string = styleById("hypr-tiling-chrome-focus")?.textContent ?? "";
    expect(cursorCss).not.toContain("@layer");
    expect(cursorCss).toContain("overflow: visible !important");
    expect(focusCss).not.toContain("@layer");

    unmount();
  });

  it("stamps every structural hook onto rendered splits, leaves, groups, strips, tiles, folds, and switcher", (): void => {
    resizeContainer(960, 640);
    const { container, unmount } = render(
      <TilingRenderer
        layout={NESTED_WITH_GROUP_LAYOUT}
        tiles={TILES}
        config={DEFAULT_TILING_LAYOUT_CONFIG}
        onLayoutChange={(): void => {}}
        interaction={{
          grouping: { enable: true, groupTabStrip: { showEject: true, showUngroup: true } },
          paneSwitching: { showTabStrip: true, showSwitcherOverlay: true },
          paneTitleBarControls: { collapse: true, acquireSpace: true, sizing: true },
          maximize: { enable: true },
        }}
      />,
    );

    expect(container.querySelector(".hpt-root")).not.toBeNull();
    expect(container.querySelector("[data-hpt-viewport]")).not.toBeNull();
    expect(container.querySelector("[data-hpt-bar-slot='top']")).not.toBeNull();
    expect(container.querySelector('[data-hpt-split="horizontal"]')).not.toBeNull();
    expect(container.querySelector('[data-hpt-split="vertical"]')).not.toBeNull();
    expect(container.querySelectorAll("[data-hpt-split-branch]").length).toBeGreaterThanOrEqual(4);
    expect(container.querySelector('[data-hpt-divider="col"]')).not.toBeNull();
    expect(container.querySelector('[data-hpt-divider="row"]')).not.toBeNull();
    expect(container.querySelectorAll("[data-hpt-leaf]").length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector(".hpt-group")).not.toBeNull();
    expect(container.querySelector(".hpt-group-active[data-hpt-group-content-box]")).not.toBeNull();
    expect(container.querySelector(".hpt-tab-strip.hpt-group-tab-strip")).not.toBeNull();
    expect(container.querySelector(".hpt-group-tab")).not.toBeNull();
    expect(container.querySelector(".hpt-group-tab-label")).not.toBeNull();
    expect(container.querySelector(".hpt-tab-strip-trailing")).not.toBeNull();
    expect(container.querySelector(".hpt-group-tab-eject")).not.toBeNull();
    expect(container.querySelector(".hpt-group-tab-ungroup")).not.toBeNull();
    expect(container.querySelector("article[data-leaf-id]")).not.toBeNull();
    expect(container.querySelector("[data-hpt-tile-header]")).not.toBeNull();
    expect(container.querySelector("[data-hpt-tile-title='capped']")).not.toBeNull();
    expect(container.querySelector("[data-hpt-tile-titlebar-content]")).not.toBeNull();
    expect(container.querySelector("[data-hpt-tile-controls]")).not.toBeNull();
    expect(container.querySelector("[data-hpt-tile-control-group]")).not.toBeNull();
    expect(container.querySelector("[data-hpt-tile-body]")).not.toBeNull();

    // Open pane switcher via Alt+] and verify its structural hooks.
    const tab = container.querySelector<HTMLElement>('.hpt-pane-tab-strip [role="tab"]')!;
    act((): void => {
      tab.focus();
      fireEvent.keyDown(tab, { code: "BracketRight", key: "]", altKey: true });
    });
    expect(container.querySelector("[data-hpt-pane-switcher]")).not.toBeNull();
    expect(container.querySelector("[data-hpt-pane-switcher-card]")).not.toBeNull();
    expect(container.querySelector("[data-hpt-pane-switcher-list]")).not.toBeNull();

    unmount();

    // Folded layout: verify fold rail and spine hooks.
    resizeContainer(380, 640);
    const foldConfig: TilingLayoutConfig = {
      gapPx: 6,
      handleSizePx: 6,
      minPaneSizePx: 120,
      fold: { minPanePx: 260, spineSizePx: 24 },
    };
    const folded = render(
      <TilingRenderer
        layout={NESTED_WITH_GROUP_LAYOUT}
        tiles={TILES}
        config={foldConfig}
        onLayoutChange={(): void => {}}
      />,
    );
    expect(folded.container.querySelector("[data-hpt-folded]")).not.toBeNull();
    expect(folded.container.querySelector("[data-hpt-fold-rail]")).not.toBeNull();
    expect(folded.container.querySelector("[data-hpt-fold-spine]")).not.toBeNull();
    folded.unmount();
  });

  it("gives portaled drag cursor and lifted overlays inline fixed/pointer-events styles outside .hpt-root", async (): Promise<void> => {
    resizeContainer(960, 640);
    const { container, unmount } = render(
      <TilingRenderer
        layout={NESTED_WITH_GROUP_LAYOUT}
        tiles={TILES}
        config={DEFAULT_TILING_LAYOUT_CONFIG}
        onLayoutChange={(): void => {}}
        interaction={{ customCursor: true, rearrange: true }}
      />,
    );

    const header = container.querySelector<HTMLElement>("article[data-leaf-id] header")!;
    expect(header).not.toBeNull();
    await act(async (): Promise<void> => {
      dispatchPointer(header, "pointerdown", { clientX: 20, clientY: 20 });
    });
    await flushFrames();
    await act(async (): Promise<void> => {
      dispatchPointer(window, "pointermove", { clientX: 80, clientY: 40 });
    });
    await flushFrames();

    const cursor = document.body.querySelector<HTMLElement>("[data-drag-cursor]");
    expect(cursor).not.toBeNull();
    expect(cursor?.closest(".hpt-root")).toBeNull();
    expect(cursor?.style.pointerEvents).toBe("none");
    expect(cursor?.style.position).toBe("fixed");
    expect(cursor?.style.left).toBe("0px");
    expect(cursor?.style.top).toBe("0px");

    const badge = cursor?.firstElementChild as HTMLElement | null;
    expect(badge).not.toBeNull();
    expect(badge?.style.display).toBe("flex");
    expect(badge?.style.alignItems).toBe("center");
    expect(badge?.style.justifyContent).toBe("center");

    const lifted = container.querySelector<HTMLElement>("[data-hpt-lifted]");
    expect(lifted).not.toBeNull();
    expect(lifted?.style.pointerEvents).toBe("none");
    expect(lifted?.style.position).toBe("fixed");
    expect(lifted?.style.display).toBe("flex");

    const liftedInner = container.querySelector<HTMLElement>("[data-hpt-lifted-inner]");
    expect(liftedInner).not.toBeNull();
    expect(liftedInner?.style.display).toBe("flex");
    expect(liftedInner?.style.width).toBe("100%");
    expect(liftedInner?.style.height).toBe("100%");

    await act(async (): Promise<void> => {
      dispatchPointer(window, "pointerup", { clientX: 80, clientY: 40 });
    });
    unmount();
  });
});
