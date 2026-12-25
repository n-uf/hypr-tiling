/**
 * @jest-environment jsdom
 *
 * Consumer theme injection: the `theme` prop on `TilingRenderer` accepts a FULL
 * consumer-authored `TilingTheme` (open id via `TilingThemeId | (string & {})`)
 * and takes precedence over the built-in `themeId` selection. These tests
 * characterize the resolution precedence and that custom theme tokens actually
 * reach the renderer-OWNED surfaces (root container, viewport, split divider,
 * default-tile pane shell) — the surfaces a consumer cannot repaint through
 * `renderTile`.
 *
 * jsdom note: geometry (`ResizeObserver` / `getBoundingClientRect`) is inert
 * here, but class-token application on the mounted tree is geometry-free.
 */
import { afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { TILING_THEME_REGISTRY, resolveTilingTheme } from "../react/theme";
import type { TilingTheme } from "../react/theme";
import type {
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingTile,
} from "../react/types";
import { TilingWorkspacePageStage } from "../react/workspace-page";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { classDeclaration, themeToken } from "./helpers/css-cascade";

beforeAll((): void => {
  const globalScope = globalThis as unknown as {
    ResizeObserver?: unknown;
  };
  if (typeof globalScope.ResizeObserver === "undefined") {
    class StubResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    globalScope.ResizeObserver = StubResizeObserver;
  }
  if (typeof window.requestAnimationFrame !== "function") {
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      window.setTimeout((): void => callback(Date.now()), 0) as unknown as number;
    window.cancelAnimationFrame = (handle: number): void =>
      window.clearTimeout(handle);
  }
});

afterEach((): void => {
  cleanup();
});

// A consumer-authored theme: a custom (non-built-in) id plus sentinel classes
// on renderer-owned surfaces, layered over a built-in for the tokens this test
// does not exercise. The sentinels are unique strings no built-in theme emits.
const CUSTOM_THEME: TilingTheme = {
  ...TILING_THEME_REGISTRY["clean-flat"],
  id: "consumer-brand",
  label: "consumer brand",
  root: {
    container: "custom-root-token flex h-full w-full flex-col",
    viewport: "custom-viewport-token relative min-h-0 flex-1",
  },
  paneShell: {
    ...TILING_THEME_REGISTRY["clean-flat"].paneShell,
    surface: "custom-pane-shell-token relative flex h-full w-full flex-col",
  },
  divider: {
    ...TILING_THEME_REGISTRY["clean-flat"].divider,
    base: "custom-divider-token shrink-0",
  },
};

const TILES: ReadonlyArray<TilingTile> = [
  { id: "a", title: "alpha", accent: "amber" },
  { id: "b", title: "beta", accent: "cyan" },
];

const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "leaf", id: "left", tileId: "a" },
  second: { kind: "leaf", id: "right", tileId: "b" },
};

const CONFIG: TilingLayoutConfig = { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 };

function renderWith(props: {
  theme?: TilingTheme;
  themeId?: "neon-terminal" | "clean-flat" | "mosaic";
}): HTMLElement {
  const { container } = render(
    React.createElement(TilingRenderer, {
      layout: LAYOUT,
      tiles: TILES,
      config: CONFIG,
      onLayoutChange: (): void => {},
      theme: props.theme,
      themeId: props.themeId,
    }),
  );
  return container;
}

describe("TilingRenderer `theme` prop (consumer theme injection)", (): void => {
  it("the `theme` prop takes precedence over `themeId`", (): void => {
    const container: HTMLElement = renderWith({
      theme: CUSTOM_THEME,
      themeId: "mosaic",
    });
    const root: HTMLElement = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("custom-root-token");
    // Nothing of the losing built-in theme leaks onto the root: neither its root
    // token nor its values (the custom theme is made from clean-flat).
    expect(root.className).not.toContain(resolveTilingTheme("mosaic").root.container);
    expect(root.getAttribute("data-hpt-theme")).toBe("consumer-brand");
    expect(root.getAttribute("data-hpt-theme-base")).toBe("clean-flat");
  });

  it("custom theme tokens reach the renderer-owned surfaces (root, viewport, divider, default-tile shell)", (): void => {
    const container: HTMLElement = renderWith({ theme: CUSTOM_THEME });
    expect(
      (container.firstElementChild as HTMLElement).className,
    ).toContain("custom-root-token");
    expect(container.querySelector(".custom-viewport-token")).not.toBeNull();
    const divider: HTMLElement | null = container.querySelector(
      '[role="separator"]',
    );
    expect(divider).not.toBeNull();
    expect((divider as HTMLElement).className).toContain("custom-divider-token");
    // The default tile paints its article shell from the injected theme.
    const paneShell: HTMLElement | null = container.querySelector(
      '[data-leaf-id="left"]',
    );
    expect(paneShell).not.toBeNull();
    expect((paneShell as HTMLElement).className).toContain(
      "custom-pane-shell-token",
    );
  });

  it("without a `theme` prop, `themeId` still resolves the built-in registry", (): void => {
    const container: HTMLElement = renderWith({ themeId: "clean-flat" });
    const root: HTMLElement = container.firstElementChild as HTMLElement;
    expect(root.className).not.toContain("custom-root-token");
    // The built-in themes share their classes: the root names the one whose
    // values they draw with.
    expect(root.className).toContain(resolveTilingTheme("clean-flat").root.container);
    expect(root.getAttribute("data-hpt-theme")).toBe("clean-flat");
  });

  it("clean-flat root/viewport stay transparent so gap flanks inherit host chrome", (): void => {
    expect(themeToken("clean-flat", "--hpt-root-bg")).toBe("transparent");
    expect(themeToken("clean-flat", "--hpt-viewport-bg")).toBe("transparent");

    const container: HTMLElement = renderWith({ themeId: "clean-flat" });
    const root: HTMLElement = container.firstElementChild as HTMLElement;
    const viewport: HTMLElement = container.querySelector<HTMLElement>("[data-hpt-viewport]")!;
    expect(root.classList.contains("hpt-root-surface")).toBe(true);
    expect(viewport.classList.contains("hpt-viewport")).toBe(true);
    expect(classDeclaration("hpt-viewport", "background")).toBe("var(--hpt-viewport-bg)");
  });

  it("a workspace with no layout and a page stage carry the theme on their roots too", (): void => {
    const set: TilingWorkspaceSet = { workspaces: [{ id: "w", name: "W", layout: null }], activeId: "w" };
    const theme: TilingTheme = { ...CUSTOM_THEME, vars: { "--hpt-pane-radius": "2px" } };
    const empty: HTMLElement = render(
      React.createElement(TilingRenderer, { workspaces: set, tiles: TILES, config: CONFIG, onWorkspacesChange: (): void => {}, theme }),
    ).container;
    const page: HTMLElement = render(
      React.createElement(TilingWorkspacePageStage, { workspaces: set, onWorkspacesChange: (): void => {}, theme }),
    ).container;
    for (const container of [empty, page]) {
      const root: HTMLElement = container.querySelector<HTMLElement>(".hpt-root")!;
      expect([root.getAttribute("data-hpt-theme"), root.getAttribute("data-hpt-theme-base")]).toEqual(["consumer-brand", "clean-flat"]);
      expect(root.style.getPropertyValue("--hpt-pane-radius")).toBe("2px");
    }
    // The page is the host's: the theme's root classes are not on it.
    expect(page.querySelector(".hpt-root")!.className).toBe("hpt-root");
  });

  it("panes carry their accent", (): void => {
    const container: HTMLElement = renderWith({ themeId: "mosaic" });
    expect(["left", "right"].map((id: string) => container.querySelector(`[data-leaf-id="${id}"]`)?.getAttribute("data-hpt-accent"))).toEqual([
      "amber",
      "cyan",
    ]);
  });
});
