/**
 * @jest-environment jsdom
 *
 * Verifies the top-level `renderPaneTabLabel` and `renderGroupTabLabel` props
 * on `TilingRenderer`, including precedence over the nested
 * `interaction.paneSwitching.tabStrip.renderTabLabel` and
 * `interaction.grouping.groupTabStrip.renderTabLabel` callbacks, and fallback
 * when the top-level props are omitted.
 */
import { afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { TilingRenderer } from "../react/tiling-renderer";
import {
  resolveInteractionCapabilities,
  type TilingGroupNode,
  type TilingGroupTabMember,
  type TilingInteractionCapabilities,
  type TilingLayoutConfig,
  type TilingLayoutNode,
  type TilingLeafNode,
  type TilingPaneTab,
  type TilingRenderTileProps,
  type TilingSplitNode,
  type TilingTile,
} from "../react/types";

beforeAll((): void => {
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown };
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
    window.cancelAnimationFrame = (handle: number): void => window.clearTimeout(handle);
  }
});

afterEach((): void => {
  cleanup();
});

const CONFIG: TilingLayoutConfig = { gapPx: 6, minPaneSizePx: 96, handleSizePx: 4 };

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });

function buildGroupedLayout(): TilingLayoutNode {
  const group: TilingGroupNode = {
    kind: "group",
    id: "g1",
    members: [leaf("alpha"), leaf("beta")],
    activeMemberId: "alpha",
  };
  const root: TilingSplitNode = {
    kind: "split",
    id: "root",
    axis: "horizontal",
    ratio: 0.5,
    first: group,
    second: leaf("loose"),
  };
  return root;
}

const TILES: ReadonlyArray<TilingTile> = [
  { id: "alpha", title: "Alpha" },
  { id: "beta", title: "Beta" },
  { id: "loose", title: "Loose" },
];

function renderTile(args: TilingRenderTileProps): React.ReactElement {
  return (
    <article data-leaf-id={args.leafId} data-testid={`pane-${args.leafId}`}>
      {args.tile.title}
    </article>
  );
}

function requireStrip(container: HTMLElement, selector: string): HTMLElement {
  const el: HTMLElement | null = container.querySelector(selector);
  if (el == null) {
    throw new Error(`Expected element matching ${selector}`);
  }
  return el;
}

describe("TilingRenderer renderPaneTabLabel & renderGroupTabLabel props", (): void => {
  it("renders custom labels via renderPaneTabLabel and renderGroupTabLabel while keeping title attributes", (): void => {
    const { container } = render(
      <TilingRenderer
        layout={buildGroupedLayout()}
        tiles={TILES}
        config={CONFIG}
        onLayoutChange={(): void => {}}
        renderTile={renderTile}
        renderPaneTabLabel={(tab: TilingPaneTab): React.ReactElement => (
          <span data-testid={`pane-prop-${tab.leafId}`}>{`P#${tab.ordinal}:${tab.title}`}</span>
        )}
        renderGroupTabLabel={(member: TilingGroupTabMember): React.ReactElement => (
          <span data-testid={`group-prop-${member.id}`}>{`G:${member.title}${member.active ? "*" : ""}`}</span>
        )}
      />,
    );

    const paneStrip: HTMLElement = requireStrip(container, ".hpt-pane-tab-strip");
    const paneTabs: HTMLElement[] = Array.from(paneStrip.querySelectorAll('[role="tab"]'));
    expect(paneTabs.map((tab: HTMLElement): string => tab.getAttribute("title") ?? "")).toEqual([
      "Alpha",
      "Loose",
    ]);
    expect(paneStrip.querySelector('[data-testid="pane-prop-alpha"]')?.textContent).toBe("P#1:Alpha");
    expect(paneStrip.querySelector('[data-testid="pane-prop-loose"]')?.textContent).toBe("P#2:Loose");

    const groupStrip: HTMLElement = requireStrip(container, ".hpt-group-tab-strip");
    const groupTabs: HTMLElement[] = Array.from(groupStrip.querySelectorAll('[role="tab"]'));
    expect(groupTabs.map((tab: HTMLElement): string => tab.getAttribute("title") ?? "")).toEqual([
      "Alpha",
      "Beta",
    ]);
    expect(groupStrip.querySelector('[data-testid="group-prop-alpha"]')?.textContent).toBe("G:Alpha*");
    expect(groupStrip.querySelector('[data-testid="group-prop-beta"]')?.textContent).toBe("G:Beta");
  });

  it("renders renderPaneTabLabel when pane tab strip placement is bottom", (): void => {
    const { container } = render(
      <TilingRenderer
        layout={buildGroupedLayout()}
        tiles={TILES}
        config={CONFIG}
        onLayoutChange={(): void => {}}
        renderTile={renderTile}
        interaction={{ paneSwitching: { tabStrip: { placement: "bottom" } } }}
        renderPaneTabLabel={(tab: TilingPaneTab): string => `bottom:${tab.title}`}
      />,
    );

    const paneStrip: HTMLElement = requireStrip(container, ".hpt-pane-tab-strip");
    expect(paneStrip.getAttribute("data-hpt-pane-tab-placement")).toBe("bottom");
    expect(paneStrip.textContent).toContain("bottom:Alpha");
    expect(paneStrip.textContent).toContain("bottom:Loose");
  });

  it("gives renderPaneTabLabel and renderGroupTabLabel precedence over interaction.*.renderTabLabel", (): void => {
    const capabilityPaneLabel = jest.fn((tab: TilingPaneTab): string => `cap-pane:${tab.title}`);
    const capabilityGroupLabel = jest.fn((member: TilingGroupTabMember): string => `cap-group:${member.title}`);

    const interaction: TilingInteractionCapabilities = {
      paneSwitching: { tabStrip: { renderTabLabel: capabilityPaneLabel } },
      grouping: { groupTabStrip: { renderTabLabel: capabilityGroupLabel } },
    };

    const { container } = render(
      <TilingRenderer
        layout={buildGroupedLayout()}
        tiles={TILES}
        config={CONFIG}
        onLayoutChange={(): void => {}}
        renderTile={renderTile}
        interaction={interaction}
        renderPaneTabLabel={(tab: TilingPaneTab): string => `prop-pane:${tab.title}`}
        renderGroupTabLabel={(member: TilingGroupTabMember): string => `prop-group:${member.title}`}
      />,
    );

    const paneStrip: HTMLElement = requireStrip(container, ".hpt-pane-tab-strip");
    expect(paneStrip.textContent).toContain("prop-pane:Alpha");
    expect(paneStrip.textContent).toContain("prop-pane:Loose");
    expect(paneStrip.textContent).not.toContain("cap-pane:");
    expect(capabilityPaneLabel).not.toHaveBeenCalled();

    const groupStrip: HTMLElement = requireStrip(container, ".hpt-group-tab-strip");
    expect(groupStrip.textContent).toContain("prop-group:Alpha");
    expect(groupStrip.textContent).toContain("prop-group:Beta");
    expect(groupStrip.textContent).not.toContain("cap-group:");
    expect(capabilityGroupLabel).not.toHaveBeenCalled();
  });

  it("falls back to interaction.*.renderTabLabel when top-level label props are omitted", (): void => {
    const interaction: TilingInteractionCapabilities = {
      paneSwitching: {
        tabStrip: { renderTabLabel: (tab: TilingPaneTab): string => `cap-pane:${tab.title}` },
      },
      grouping: {
        groupTabStrip: {
          renderTabLabel: (member: TilingGroupTabMember): string => `cap-group:${member.title}`,
        },
      },
    };

    const { container } = render(
      <TilingRenderer
        layout={buildGroupedLayout()}
        tiles={TILES}
        config={CONFIG}
        onLayoutChange={(): void => {}}
        renderTile={renderTile}
        interaction={interaction}
      />,
    );

    const paneStrip: HTMLElement = requireStrip(container, ".hpt-pane-tab-strip");
    expect(paneStrip.textContent).toContain("cap-pane:Alpha");
    expect(paneStrip.textContent).toContain("cap-pane:Loose");

    const groupStrip: HTMLElement = requireStrip(container, ".hpt-group-tab-strip");
    expect(groupStrip.textContent).toContain("cap-group:Alpha");
    expect(groupStrip.textContent).toContain("cap-group:Beta");
  });

  it("handles null grouping without throwing in resolveInteractionCapabilities", (): void => {
    const resolved = resolveInteractionCapabilities({
      grouping: null as unknown as undefined,
    });
    expect(resolved.grouping.enable).toBe(true);
    expect(resolved.grouping.groupTabStrip.renderTabLabel).toBeUndefined();
  });
});
