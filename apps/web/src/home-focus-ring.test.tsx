/**
 * @jest-environment ../../packages/hypr-tiling/node_modules/jest-environment-jsdom
 *
 * Every button a home tile draws in its title bar (maximize, group, ungroup, and the selection's Group and Cancel)
 * shows where keyboard focus is. The renderer's chrome stylesheet removes the browser's outline inside the tiling
 * root, so each skin draws its own ring there; under forced colors, which drop that ring, the library's outline rule
 * covers every button inside the root.
 *
 * jsdom applies no stylesheet: the ring is read from the classes each button carries.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  TilingRenderer,
  type TilingInteractionCapabilities,
  type TilingLayoutConfig,
  type TilingLayoutNode,
  type TilingLeafNode,
  type TilingRenderTileProps,
  type TilingTile,
} from "@n-uf/hypr-tiling";
import { CanvasTile } from "./canvas-tile";
import { EditorialTile } from "./editorial-tile";
import { SKIN_FOCUS_RING } from "./focus-ring";
import type { GroupTitleSkin } from "./group-title-actions";
import { DocTile } from "./tile";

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

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mounted: { root: Root; host: HTMLElement } | null = null;

afterEach((): void => {
  act((): void => mounted?.root.unmount());
  mounted?.host.remove();
  mounted = null;
});

const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId });
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "d", "e"].map(
  (id: string): TilingTile => ({ id: `t${id}`, title: id.toUpperCase() }),
);
/** A | (B / group G of D, E): loose panes to select and group, and a group to ungroup. */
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
/** As the home page sets it at 1440: grouping on, so every title-bar control is drawn. */
const INTERACTION: TilingInteractionCapabilities = {
  customCursor: false,
  dragRecovery: { enable: false },
  grouping: { enable: true, showGroupTabStrip: true },
};

const TILE: Record<GroupTitleSkin, (args: TilingRenderTileProps) => React.ReactElement> = {
  mosaic: DocTile,
  editorial: EditorialTile,
  canvas: CanvasTile,
};
const SKINS: ReadonlyArray<GroupTitleSkin> = ["mosaic", "editorial", "canvas"];

/** Every label a home tile's title-bar button carries, at rest or while a selection is made. */
const TITLE_BAR_LABELS: ReadonlyArray<string> = [
  "maximize pane",
  "Group with…",
  "Remove from selection",
  "Add to group selection",
  "Group",
  "Cancel",
  "Ungroup",
];

function mount(skin: GroupTitleSkin): HTMLElement {
  const Tile = TILE[skin];
  const host: HTMLElement = document.body.appendChild(document.createElement("div"));
  const root: Root = createRoot(host);
  mounted = { root, host };
  act((): void => {
    root.render(
      <TilingRenderer
        tiles={TILES}
        config={CONFIG}
        interaction={INTERACTION}
        layout={LAYOUT}
        onLayoutChange={(): void => undefined}
        renderTile={(args: TilingRenderTileProps): React.ReactNode => <Tile {...args} />}
      />,
    );
  });
  return host;
}

/** The buttons the home tiles draw: inside a pane's title bar, not the library's own tab strips. */
function titleBarButtons(container: HTMLElement): ReadonlyArray<HTMLButtonElement> {
  return [...container.querySelectorAll<HTMLButtonElement>("[data-leaf-id] button")].filter(
    (button: HTMLButtonElement): boolean => button.closest('[role="tablist"]') == null,
  );
}

interface DrawnButton {
  readonly label: string;
  readonly classes: ReadonlyArray<string>;
  readonly inRoot: boolean;
}

/** The title-bar buttons as drawn now (the next render may replace them). */
function drawn(container: HTMLElement): ReadonlyArray<DrawnButton> {
  return titleBarButtons(container).map(
    (button: HTMLButtonElement): DrawnButton => ({
      label: button.getAttribute("aria-label") ?? "",
      classes: button.className.split(/\s+/),
      inRoot: button.closest(".hpt-root") != null,
    }),
  );
}

function pressFirst(container: HTMLElement, label: string): void {
  const button: HTMLButtonElement | undefined = titleBarButtons(container).find(
    (candidate: HTMLButtonElement): boolean => candidate.getAttribute("aria-label") === label,
  );
  expect(button).toBeDefined();
  act((): void => {
    button?.click();
  });
}

describe("home title-bar buttons show keyboard focus", (): void => {
  it.each(SKINS)("%s: every title-bar button carries the skin's focus ring, inside the tiling root", (skin: GroupTitleSkin): void => {
    const container: HTMLElement = mount(skin);
    // At rest: group with, ungroup and maximize. Then select A and add B: remove, add, Group and Cancel.
    const atRest: ReadonlyArray<DrawnButton> = drawn(container);
    pressFirst(container, "Group with…");
    pressFirst(container, "Add to group selection");
    const buttons: ReadonlyArray<DrawnButton> = [...atRest, ...drawn(container)];

    const labels: ReadonlySet<string> = new Set(buttons.map((button: DrawnButton): string => button.label));
    for (const label of TITLE_BAR_LABELS) {
      expect(labels).toContain(label);
    }

    const ring: ReadonlyArray<string> = SKIN_FOCUS_RING[skin].split(/\s+/);
    expect(ring).toContain("focus-visible:ring-2");
    for (const button of buttons) {
      const missing: ReadonlyArray<string> = ring.filter((token: string): boolean => !button.classes.includes(token));
      // Under forced colors the library's rule draws the outline for every button inside the root.
      expect({ label: button.label, missing, inRoot: button.inRoot }).toEqual({ label: button.label, missing: [], inRoot: true });
    }
  });
});
