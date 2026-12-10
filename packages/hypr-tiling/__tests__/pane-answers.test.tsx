/**
 * @jest-environment jsdom
 *
 * The render args `canToggleCollapse` and `canAcquireSpace`: `canRun` of the pane's `toggle-collapse` and
 * `acquire-space`, for the state the render draws, and told again whenever the viewport's whole-pixel size changes.
 *
 * - C1, agreement: over seeded layouts (groups, collapsed panes, panes with their own least size), viewport sizes,
 *   folds and maximize, at each step every drawn pane's two answers equal `canRun` of the same commands read inside the
 *   step's tell; and the built-in tile's controls are live exactly where the answer is true, except an expand with no
 *   room, which stays live and reports why (`onPaneShort`). Floors: 50 true, 50 false for want of room, 20 false in a
 *   group, 20 folded layouts, 20 maximized, 20 false per arrow direction, 20 panes whose least size differs from the
 *   configured minimum.
 * - C2, resize tells: a resize tells exactly once when the whole-pixel size changed and never for a re-render at an
 *   equal size (a sub-pixel change rounds to the same size). Floors: 30 changes, 15 equal sizes.
 * - C3, the host's case: a collapsed pane in a 700 px area can expand; shrunk to 200 px it cannot, in the same commit,
 *   with one tell and no host observer. Floor: both axes, 10 each.
 * - C4, hydration: the server render and the first client render give the same answers, and before the first measure
 *   nothing is refused for room (every arrow, and every loose pane's collapse, true with its capability on). Floors:
 *   10 layouts, 100 arrows, 20 loose collapses.
 * - C5, the config by value: a host re-render with an equal config as a new object asks the router for no answer
 *   again; a config with another gap or minimum pane size asks again. Floors: 10 of each.
 *
 * Red controls (`scripts/pane-answers-mutants.mjs`): a command refused for room before the first measure (C4); a
 * group member's answer forced false (C1); the answers keyed on the config's identity (C5). The size dropped from the notice compare (C2, C3) is in
 * `scripts/notice-inputs-mutants.mjs`. "The answers built without the fold" is not listed: the router reads neither the
 * fold, focus nor the maximize for a command that names its pane, so that state gives the same answers (C1 compares
 * every answer with `canRun` on folded and maximized layouts).
 */
import { describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { renderToString } from "react-dom/server";
import { act, render } from "@testing-library/react";
import * as paneControls from "../engine/pane-controls";
import { TilingRenderer } from "../react/tiling-renderer";
import type {
  TilingCommand,
  TilingFocusDirection,
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingRenderTileProps,
} from "../engine/types";
import { seeded } from "./golden/cases";
import { allLeafIds, pick, randomLayout, type Random } from "./multi-selection-fixture";
import { CONTAINER, installProbeDom, resizeContainer } from "./helpers/probe-dom";
import { mountProbe, QUIET, tilesOf, type Probe } from "./helpers/probe-host";

installProbeDom();

const DIRECTIONS: ReadonlyArray<TilingFocusDirection> = ["left", "up", "down", "right"];
const ON: TilingInteractionCapabilities = {
  ...QUIET,
  maximize: { enable: true },
  paneTitleBarControls: { collapse: true, acquireSpace: true },
};

function commandsOf(layout: TilingLayoutNode): TilingCommand[] {
  return allLeafIds(layout).flatMap((leafId: string): TilingCommand[] => [
    { kind: "toggle-collapse", leafId },
    ...DIRECTIONS.map((direction): TilingCommand => ({ kind: "acquire-space", leafId, direction })),
  ]);
}

/** Give some leaves their own least size, different from the configured minimum. */
function withLeastSizes(node: TilingLayoutNode, random: Random): TilingLayoutNode {
  if (node.kind === "leaf") {
    return random() < 0.3 ? { ...node, minBBoxPx: { widthPx: pick(random, [80, 240, 420]), heightPx: pick(random, [60, 180, 360]) } } : node;
  }
  if (node.kind === "group") return node;
  return { ...node, first: withLeastSizes(node.first, random), second: withLeastSizes(node.second, random) };
}

function inGroup(node: TilingLayoutNode, leafId: string): boolean {
  if (node.kind === "group") return node.members.some((member) => member.id === leafId);
  if (node.kind === "leaf") return false;
  return inGroup(node.first, leafId) || inGroup(node.second, leafId);
}

function leastSizeDiffers(node: TilingLayoutNode, leafId: string, configured: number): boolean {
  if (node.kind === "leaf") {
    return node.id === leafId && node.minBBoxPx != null && (node.minBBoxPx.widthPx !== configured || node.minBBoxPx.heightPx !== configured);
  }
  if (node.kind === "group") return false;
  return leastSizeDiffers(node.first, leafId, configured) || leastSizeDiffers(node.second, leafId, configured);
}

const CONFIGS: ReadonlyArray<TilingLayoutConfig> = [
  { gapPx: 0, handleSizePx: 0, minPaneSizePx: 60 },
  { gapPx: 8, handleSizePx: 0, minPaneSizePx: 160 },
  { gapPx: 0, handleSizePx: 0, minPaneSizePx: 60, fold: { minPanePx: 320 } },
];

describe("C1, the answers are canRun's, and the built-in tile's controls follow them", (): void => {
  it("over seeded layouts, sizes, folds, maximize, groups and collapsed panes", (): void => {
    const tally = {
      true: 0,
      roomFalse: 0,
      groupFalse: 0,
      folded: 0,
      maximized: 0,
      leastSize: 0,
      left: 0,
      up: 0,
      down: 0,
      right: 0,
      builtInChecked: 0,
      noRoomLive: 0,
      hiddenInGroupTrue: 0,
      disagree: 0,
    };
    for (let seed = 1; seed <= 100; seed += 1) {
      const random: Random = seeded(seed * 22695477);
      const layout: TilingLayoutNode = withLeastSizes(randomLayout(random, 6, 0.3), random);
      const config: TilingLayoutConfig = pick(random, CONFIGS);
      const probe: Probe = mountProbe({ layout, config, interaction: ON, focused: allLeafIds(layout)[0], sample: commandsOf });
      const builtIn: Probe = mountProbe({ layout, config, interaction: ON, focused: allLeafIds(layout)[0], builtInTile: true });
      for (let step = 0; step < 12; step += 1) {
        const roll: number = random();
        const leafId: string = pick(random, allLeafIds(probe.layout()));
        let command: TilingCommand | null = null;
        if (roll < 0.35) command = { kind: "set-collapsed", leafId, collapsed: random() < 0.6 };
        else if (roll < 0.5) command = { kind: "toggle-maximize", leafId };
        else if (roll < 0.6) command = { kind: "acquire-space", leafId, direction: pick(random, DIRECTIONS) };
        if (command != null) {
          probe.dispatch(command);
          builtIn.dispatch(command);
        } else {
          const width: number = pick(random, [120, 180, 320, 640, 1000, 1400]);
          const height: number = pick(random, [90, 120, 240, 600, 900]);
          resizeContainer(width, height);
        }
        const tells = probe.tells();
        const last = tells[tells.length - 1];
        const folded: boolean = probe.container.querySelector("[data-hpt-folded]") != null;
        const maximized: boolean = probe.maximized() != null;
        for (const id of probe.drawn()) {
          const args: TilingRenderTileProps | undefined = probe.args(id);
          if (args == null) continue;
          const collapse: boolean = probe.handle().canRun({ kind: "toggle-collapse", leafId: id });
          const told: boolean | undefined = last?.answers.get(JSON.stringify({ kind: "toggle-collapse", leafId: id }));
          if (told !== undefined && told !== collapse) tally.disagree += 1;
          expect({ seed, step, id, canToggleCollapse: args.canToggleCollapse }).toEqual({ seed, step, id, canToggleCollapse: collapse });
          if (collapse) tally.true += 1;
          else if (inGroup(probe.layout(), id)) tally.groupFalse += 1;
          else if (args.isCollapsed) tally.roomFalse += 1;
          for (const direction of DIRECTIONS) {
            const acquire: boolean = probe.handle().canRun({ kind: "acquire-space", leafId: id, direction });
            expect({ seed, step, id, direction, canAcquireSpace: args.canAcquireSpace[direction] }).toEqual({
              seed,
              step,
              id,
              direction,
              canAcquireSpace: acquire,
            });
            if (!acquire) tally[direction] += 1;
            else tally.true += 1;
          }
          if (folded) tally.folded += 1;
          if (maximized) tally.maximized += 1;
          if (leastSizeDiffers(probe.layout(), id, config.minPaneSizePx)) tally.leastSize += 1;
        }
        // The built-in tile: a control is live exactly where canRun says so, but an expand with no room.
        for (const id of builtIn.drawn()) {
          const collapseButton: HTMLElement | null = builtIn.container.querySelector<HTMLElement>(
            `button[aria-label="expand pane ${id}"], button[aria-label="collapse pane ${id} to titlebar"]`,
          );
          const can: boolean = builtIn.handle().canRun({ kind: "toggle-collapse", leafId: id });
          if (collapseButton != null) {
            const live: boolean = collapseButton.getAttribute("aria-disabled") == null;
            if (live && !can) {
              // The named exception: an expand with no room, whose press says why.
              expect(collapseButton.getAttribute("aria-label")).toBe(`expand pane ${id}`);
              const shorts: number = builtIn.events().filter((event) => event.kind === "short").length;
              act((): void => collapseButton.click());
              expect(builtIn.events().filter((event) => event.kind === "short").length).toBe(shorts + 1);
              tally.noRoomLive += 1;
            } else {
              expect({ seed, step, id, live }).toEqual({ seed, step, id, live: can });
            }
            tally.builtInChecked += 1;
          } else if (inGroup(builtIn.layout(), id)) {
            // A tab's collapse control is hidden; its answer is still canRun's (C1 above). Counted where that is true.
            if (can) tally.hiddenInGroupTrue += 1;
          } else {
            expect({ seed, step, id, can }).toEqual({ seed, step, id, can: false });
          }
          for (const direction of DIRECTIONS) {
            const title: string = { left: "to the left", up: "upward", down: "downward", right: "to the right" }[direction];
            const arrow: HTMLElement | null =
              [...builtIn.container.querySelectorAll<HTMLElement>("button[aria-label]")].find(
                (button: HTMLElement): boolean =>
                  (button.getAttribute("aria-label") ?? "").includes(`Acquire space ${title}`) &&
                  (button.getAttribute("aria-label") ?? "").endsWith(`(pane ${id})`),
              ) ?? null;
            const canAcquire: boolean = builtIn.handle().canRun({ kind: "acquire-space", leafId: id, direction });
            if (arrow != null) {
              expect({ seed, step, id, direction, live: arrow.getAttribute("aria-disabled") == null }).toEqual({
                seed,
                step,
                id,
                direction,
                live: canAcquire,
              });
              tally.builtInChecked += 1;
            }
          }
        }
      }
      probe.unmount();
      builtIn.unmount();
    }
    console.log(`C1 tally: ${JSON.stringify(tally)}`);
    expect(tally.disagree).toBe(0);
    expect(tally.hiddenInGroupTrue).toBe(0);
    expect(tally.true).toBeGreaterThanOrEqual(50);
    expect(tally.roomFalse).toBeGreaterThanOrEqual(50);
    expect(tally.groupFalse).toBeGreaterThanOrEqual(20);
    expect(tally.folded).toBeGreaterThanOrEqual(20);
    expect(tally.maximized).toBeGreaterThanOrEqual(20);
    expect(tally.leastSize).toBeGreaterThanOrEqual(20);
    for (const direction of DIRECTIONS) expect(tally[direction]).toBeGreaterThanOrEqual(20);
  });
});

describe("C2, a resize tells once per whole-pixel change", (): void => {
  it("tells once when the size changed, never at an equal size", (): void => {
    let changes = 0;
    let equal = 0;
    for (let seed = 1; seed <= 6; seed += 1) {
      const random: Random = seeded(seed * 1013);
      const layout: TilingLayoutNode = randomLayout(random, 4);
      const probe: Probe = mountProbe({ layout, interaction: ON });
      for (let step = 0; step < 10; step += 1) {
        const tells: number = probe.tells().length;
        const same: boolean = random() < 0.35;
        const before = { ...CONTAINER };
        if (same) {
          // A sub-pixel change reads as the same whole-pixel size (clientWidth is whole pixels).
          resizeContainer(CONTAINER.width, CONTAINER.height);
          probe.rerender();
          equal += 1;
        } else {
          resizeContainer(CONTAINER.width + 1 + Math.floor(random() * 300), Math.max(100, CONTAINER.height - 1 - Math.floor(random() * 50)));
          changes += 1;
        }
        const told: number = probe.tells().length - tells;
        const changed: boolean = before.width !== CONTAINER.width || before.height !== CONTAINER.height;
        expect({ seed, step, told }).toEqual({ seed, step, told: changed ? 1 : 0 });
      }
      probe.unmount();
    }
    expect(changes).toBeGreaterThanOrEqual(30);
    expect(equal).toBeGreaterThanOrEqual(15);
  });
});

describe("C3, the host's case: a collapsed pane in a shrinking area", (): void => {
  it("can expand at 700 px, cannot at 200 px, in the same commit, with one tell", (): void => {
    for (const axis of ["horizontal", "vertical"] as const) {
      for (let n = 0; n < 10; n += 1) {
        const layout: TilingLayoutNode = {
          kind: "split",
          id: "root",
          axis,
          // B's stored share is under its title bar once the area is small: then nothing can be spared for it.
          ratio: 0.95,
          first: { kind: "leaf", id: "A", tileId: "a" },
          second: { kind: "leaf", id: "B", tileId: "b", collapsed: true, collapsedDimension: axis === "horizontal" ? "width" : "height" },
        };
        resizeContainer(700 + n, 700 + n);
        const probe: Probe = mountProbe({ layout, config: { gapPx: 0, handleSizePx: 0, minPaneSizePx: 190, collapsedExtentPx: 28 }, interaction: ON });
        expect(probe.args("B")?.isCollapsed).toBe(true);
        expect({ axis, n, can: probe.args("B")?.canToggleCollapse }).toEqual({ axis, n, can: true });
        const tells: number = probe.tells().length;
        const renders: number = probe.renders();
        resizeContainer(200, 200);
        expect({ axis, n, can: probe.args("B")?.canToggleCollapse }).toEqual({ axis, n, can: false });
        expect(probe.handle().canRun({ kind: "toggle-collapse", leafId: "B" })).toBe(false);
        expect(probe.tells().length - tells).toBe(1);
        expect(probe.renders()).toBeGreaterThan(renders);
        probe.unmount();
      }
    }
  });
});

describe("C4, hydration: the server's answers are the first client render's", (): void => {
  it("over 10 layouts, and before the first measure nothing is refused for room", (): void => {
    let unmeasured = 0;
    let looseCollapses = 0;
    for (let seed = 1; seed <= 10; seed += 1) {
      const random: Random = seeded(seed * 3571);
      const layout: TilingLayoutNode = randomLayout(random, 5);
      const seen: Array<Record<string, string>> = [];
      const record = (into: Record<string, string>) => (args: TilingRenderTileProps): React.ReactNode => {
        if (into[args.leafId] === undefined) {
          into[args.leafId] = JSON.stringify([args.canToggleCollapse, args.canAcquireSpace]);
        }
        return <article data-leaf-id={args.leafId}>{args.tile.title}</article>;
      };
      const element = (into: Record<string, string>): React.ReactElement => (
        <TilingRenderer
          layout={layout}
          tiles={tilesOf(layout)}
          config={{ gapPx: 0, handleSizePx: 0, minPaneSizePx: 60 }}
          onLayoutChange={(): void => undefined}
          interaction={ON}
          renderTile={record(into)}
        />
      );
      const server: Record<string, string> = {};
      const html: string = renderToString(element(server));
      const container: HTMLDivElement = document.createElement("div");
      container.innerHTML = html;
      document.body.appendChild(container);
      const client: Record<string, string> = {};
      const view = render(element(client), { container, hydrate: true });
      seen.push(server, client);
      expect({ seed, client }).toEqual({ seed, client: server });
      // Not measured yet: nothing is refused for room, so with the capability on every arrow is true, and so is a
      // loose pane's collapse.
      for (const [leafId, answer] of Object.entries(server)) {
        const [collapse, arrows] = JSON.parse(answer) as [boolean, Record<TilingFocusDirection, boolean>];
        if (!inGroup(layout, leafId)) {
          looseCollapses += 1;
          expect({ seed, leafId, collapse }).toEqual({ seed, leafId, collapse: true });
        }
        for (const direction of DIRECTIONS) {
          unmeasured += 1;
          expect({ seed, leafId, direction, before: arrows[direction] }).toEqual({ seed, leafId, direction, before: true });
        }
      }
      view.unmount();
      container.remove();
    }
    expect({ unmeasured: unmeasured >= 100 }).toEqual({ unmeasured: true });
    expect({ looseCollapses: looseCollapses >= 20 }).toEqual({ looseCollapses: true });
  });
});

describe("C5, the answers are keyed on the config's values", (): void => {
  it("an equal config as a new object asks nothing again; another gap or minimum pane size asks again", (): void => {
    const asked = jest.spyOn(paneControls, "paneControlsAvailability");
    let equal = 0;
    let changed = 0;
    try {
      for (let seed = 1; seed <= 10; seed += 1) {
        const random: Random = seeded(seed * 7919);
        const layout: TilingLayoutNode = randomLayout(random, 4);
        const base: TilingLayoutConfig = { gapPx: 4, handleSizePx: 0, minPaneSizePx: 60 };
        const probe: Probe = mountProbe({ layout, config: base, interaction: ON });
        asked.mockClear();
        probe.setConfig({ ...base });
        expect({ seed, equalConfig: asked.mock.calls.length }).toEqual({ seed, equalConfig: 0 });
        equal += 1;
        const other: TilingLayoutConfig =
          seed % 2 === 0 ? { ...base, gapPx: base.gapPx + 4 } : { ...base, minPaneSizePx: base.minPaneSizePx + 40 };
        probe.setConfig(other);
        // At least once (a host that stores a layout the new config settles may commit again).
        expect({ seed, otherConfig: asked.mock.calls.length >= 1 }).toEqual({ seed, otherConfig: true });
        changed += 1;
        probe.unmount();
      }
    } finally {
      asked.mockRestore();
    }
    expect(equal).toBeGreaterThanOrEqual(10);
    expect(changed).toBeGreaterThanOrEqual(10);
  });
});
