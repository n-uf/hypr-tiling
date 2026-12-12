/**
 * @jest-environment jsdom
 *
 * `subscribe` and `version` are told by the inputs `canRun` and `multiSelection()` read, and by nothing else: the
 * layout, focus, the drawn maximize, a fold, keyboard move mode, the capabilities, `config`, the expected tiles, the
 * multi-selection and the viewport's whole-pixel size. Over seeded runs of commands, picks, resizes and prop changes:
 *
 * - N1, once per commit: a step that changes at least one listed input tells, at most once per commit, and `version`
 *   moves by one per tell; a step that changes none (an equal new `config`, capabilities or tiles, a theme, a
 *   re-render, a resize to the same whole-pixel size) tells nothing. Floors: 30 steps per cause, 50 with no change.
 * - N2, pane drag frames: from the frame a pane is lifted to its release, nothing is told, over 20 and more frames.
 *   Floors: 30 drags, mouse and touch, loose panes and group members.
 * - N3, reads agree: inside a tell, `canRun` of each pane's collapse and acquire-space and `multiSelection()` give the
 *   values the next render draws (`canToggleCollapse`, `canAcquireSpace`, `isMultiSelected`). Floor: 200 tells.
 * - N4, the list is complete: with document focus and the panes' measures held still, a sampled read that differs
 *   between two steps comes with a different `version`; the page's box also moves with no resize seen, which no
 *   answer may read before a commit has that size. Floors: 100 steps whose reads changed, 60 unseen resizes.
 * - A count, not an assertion: with document focus and the panes' measures moving, how many steps change a sampled
 *   answer with no tell (printed).
 *
 * Red controls (`scripts/notice-inputs-mutants.mjs`): the notice asked on every frame of a pane drag (N2); the
 * viewport size dropped from the compare (N1 on the size); two tells for one commit (N1); `canRun` reading the raw
 * viewport rect instead of the committed size (N4).
 */
import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";
import { act } from "@testing-library/react";
import type {
  TilingCommand,
  TilingFocusDirection,
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingTile,
} from "../engine/types";
import { TILING_THEMES } from "../react/theme";
import { ALL_COMMANDS } from "./command-gates-fixture";
import { seeded } from "./golden/cases";
import { allLeafIds, pick, randomLayout, type Random } from "./multi-selection-fixture";
import { CONTAINER, GEOMETRY, installProbeDom, pointer, resizeContainer, wait } from "./helpers/probe-dom";
import { mountProbe, QUIET, tilesOf, type Probe } from "./helpers/probe-host";

installProbeDom();

// A tile added to the host's list is placed into the layout, with a development warning: expected here.
beforeAll((): void => {
  jest.spyOn(console, "warn").mockImplementation((): void => undefined);
});
afterAll((): void => {
  jest.restoreAllMocks();
});

const DIRECTIONS: ReadonlyArray<TilingFocusDirection> = ["left", "up", "down", "right"];
const CAUSES = ["layout", "focus", "maximize", "fold", "move", "gates", "config", "tiles", "selection", "viewport"] as const;
type Cause = (typeof CAUSES)[number];

const ON: TilingInteractionCapabilities = {
  ...QUIET,
  paneTitleBarControls: { collapse: true, acquireSpace: true, sizing: true },
  masterLayout: true,
  maximize: { enable: true },
};

function splitIds(node: TilingLayoutNode): string[] {
  return node.kind === "split" ? [node.id, ...splitIds(node.first), ...splitIds(node.second)] : [];
}

function groupIds(node: TilingLayoutNode): string[] {
  if (node.kind === "group") return [node.id];
  return node.kind === "split" ? [...groupIds(node.first), ...groupIds(node.second)] : [];
}

/** A random command of any kind, its ids drawn from the layout (and now and then one that does not exist). */
function randomCommand(random: Random, layout: TilingLayoutNode): TilingCommand {
  const sample: Record<string, unknown> = { ...pick(random, ALL_COMMANDS) };
  const leaves: string[] = [...allLeafIds(layout), "ZZ"];
  const splits: string[] = [...splitIds(layout), "ZZ"];
  const groups: string[] = [...groupIds(layout), "ZZ"];
  for (const key of Object.keys(sample)) {
    if (key === "leafId" || key === "sourceLeafId" || key === "targetLeafId" || key === "memberId") {
      sample[key] = pick(random, leaves);
    } else if (key === "leafIds") {
      sample[key] = [pick(random, leaves), pick(random, leaves)];
    } else if (key === "splitId") {
      sample[key] = pick(random, splits);
    } else if (key === "groupId") {
      sample[key] = pick(random, groups);
    } else if (key === "host") {
      sample[key] = pick(random, leaves);
    }
  }
  return sample as unknown as TilingCommand;
}

/** The commands whose answers the reads compare: each pane's collapse, acquire-space, maximize, focus and move. */
function sampleCommands(layout: TilingLayoutNode): TilingCommand[] {
  const out: TilingCommand[] = [{ kind: "clear-multi-selection" }, { kind: "group-multi-selection" }, { kind: "restore" }];
  for (const leafId of allLeafIds(layout)) {
    out.push({ kind: "toggle-collapse", leafId }, { kind: "toggle-maximize", leafId }, { kind: "enter-move-mode", leafId });
    for (const direction of DIRECTIONS) out.push({ kind: "acquire-space", leafId, direction });
  }
  for (const direction of DIRECTIONS) out.push({ kind: "focus-direction", direction });
  return out;
}

function readAll(probe: Probe): string {
  const handle = probe.handle();
  return JSON.stringify({
    answers: sampleCommands(probe.layout()).map((command: TilingCommand): boolean => handle.canRun(command)),
    selection: handle.multiSelection(),
  });
}

/** Each listed input as the host and the page show it. */
function inputs(probe: Probe, extra: { gates: unknown; config: unknown; tiles: unknown }): Record<Cause, string> {
  const moveFlags: Record<string, unknown> = {};
  for (const leafId of probe.drawn()) {
    const args = probe.args(leafId);
    moveFlags[leafId] = [args?.isMoveSource, args?.moveTargetPlacement];
  }
  const foldSides: string[] = Array.from(probe.container.querySelectorAll("[data-hpt-fold-side]"), (element: Element): string =>
    String(element.getAttribute("data-hpt-fold-side")),
  );
  return {
    layout: JSON.stringify(probe.layout()),
    focus: String(probe.focused()),
    maximize: String(probe.maximized()),
    fold: JSON.stringify([probe.container.querySelector("[data-hpt-folded]") != null, foldSides]),
    move: JSON.stringify(moveFlags),
    gates: JSON.stringify(extra.gates),
    config: JSON.stringify(extra.config),
    tiles: JSON.stringify(extra.tiles),
    selection: JSON.stringify(probe.handle().multiSelection()),
    viewport: `${CONTAINER.width}x${CONTAINER.height}`,
  };
}

const CONFIGS: ReadonlyArray<TilingLayoutConfig> = [
  { gapPx: 0, handleSizePx: 0, minPaneSizePx: 40 },
  { gapPx: 8, handleSizePx: 0, minPaneSizePx: 120 },
  { gapPx: 0, handleSizePx: 0, minPaneSizePx: 40, fold: { minPanePx: 260 } },
];
const GATES: ReadonlyArray<TilingInteractionCapabilities> = [
  ON,
  { ...ON, maximize: { enable: false } },
  { ...ON, paneTitleBarControls: { collapse: false, acquireSpace: true, sizing: true } },
];

describe("N1, once per commit: told exactly when a listed input changed", (): void => {
  it("over seeded steps, every cause tells once per commit and a step with no listed change tells nothing", (): void => {
    const perCause: Record<Cause, number> = Object.fromEntries(CAUSES.map((cause: Cause): [Cause, number] => [cause, 0])) as Record<Cause, number>;
    let unchanged = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      const random: Random = seeded(seed * 7919);
      const layout: TilingLayoutNode = randomLayout(random, 5);
      const baseTiles: TilingTile[] = tilesOf(layout);
      let config: TilingLayoutConfig = CONFIGS[0];
      let gates: TilingInteractionCapabilities = ON;
      let tiles: TilingTile[] = baseTiles;
      const probe: Probe = mountProbe({ layout, config, interaction: gates, focused: allLeafIds(layout)[0] });
      probe.pointerIn();
      for (let step = 0; step < 40; step += 1) {
        const before = inputs(probe, { gates, config, tiles });
        const tellsBefore: number = probe.tells().length;
        const versionBefore: number = probe.handle().version();
        const commitsBefore: number = probe.commits();
        const roll: number = random();
        if (roll < 0.3) {
          probe.dispatch(
            random() < 0.3
              ? { kind: "toggle-maximize", leafId: pick(random, allLeafIds(probe.layout())) }
              : randomCommand(random, probe.layout()),
          );
        } else if (roll < 0.42) {
          const leafId: string = pick(random, probe.drawn().length > 0 ? probe.drawn() : allLeafIds(probe.layout()));
          act((): void => probe.args(leafId)?.onToggleMultiSelect());
        } else if (roll < 0.54) {
          const same: boolean = random() < 0.35;
          resizeContainer(same ? CONTAINER.width : pick(random, [480, 640, 900, 1000, 1280]), same ? CONTAINER.height : pick(random, [300, 480, 600, 800]));
        } else if (roll < 0.64) {
          config = random() < 0.4 ? { ...config } : pick(random, CONFIGS);
          probe.setConfig(config);
        } else if (roll < 0.72) {
          gates = random() < 0.4 ? { ...gates } : pick(random, GATES);
          probe.setInteraction(gates);
        } else if (roll < 0.8) {
          tiles = random() < 0.4 ? [...tiles] : tiles.length === baseTiles.length ? [...baseTiles, { id: "spare", title: "spare" }] : baseTiles;
          probe.setTiles(tiles);
        } else if (roll < 0.88) {
          probe.setProps({ theme: { ...pick(random, TILING_THEMES), label: `s${step}` } });
        } else {
          probe.rerender();
        }
        const after = inputs(probe, { gates, config, tiles });
        const changed: Cause[] = CAUSES.filter((cause: Cause): boolean => before[cause] !== after[cause]);
        const told: number = probe.tells().length - tellsBefore;
        const commits: number = probe.commits() - commitsBefore;
        if (changed.length === 0) {
          unchanged += 1;
          expect({ seed, step, told }).toEqual({ seed, step, told: 0 });
        } else {
          for (const cause of changed) perCause[cause] += 1;
          expect({ seed, step, changed, toldAtLeastOnce: told >= 1 }).toEqual({ seed, step, changed, toldAtLeastOnce: true });
          expect(told).toBeLessThanOrEqual(Math.max(1, commits));
          // Never two tells for one commit.
          const toldCommits: number[] = probe.tells().slice(tellsBefore).map((tell) => tell.commit);
          expect({ seed, step, toldCommits }).toEqual({ seed, step, toldCommits: [...new Set(toldCommits)] });
        }
        expect(probe.handle().version() - versionBefore).toBe(told);
      }
      probe.unmount();
    }
    for (const cause of CAUSES) {
      expect({ cause, enough: perCause[cause] >= 30 }).toEqual({ cause, enough: true });
    }
    console.log(`N1 steps per cause: ${JSON.stringify(perCause)}; with no listed change: ${unchanged}`);
    expect(unchanged).toBeGreaterThanOrEqual(50);
  });
});

/** a | b, or a | group(b, c): geometry for the hit-test. */
function dragScene(withGroup: boolean): TilingLayoutNode {
  const leaf = (id: string, tileId: string) => ({ kind: "leaf" as const, id, tileId });
  return {
    kind: "split",
    id: "root",
    axis: "horizontal",
    ratio: 0.5,
    first: leaf("A", "a"),
    second: withGroup ? { kind: "group", id: "G", activeMemberId: "B", members: [leaf("B", "b"), leaf("C", "c")] } : leaf("B", "b"),
  };
}

describe("N2, a pane drag tells nothing from its lift to its release", (): void => {
  it("over 30 and more drags of 20 and more frames, mouse and touch, loose panes and group members", async (): Promise<void> => {
    let drags = 0;
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 36; seed += 1) {
      const random: Random = seeded(seed * 104729);
      const withGroup: boolean = seed % 2 === 0;
      const touch: boolean = seed % 3 === 0;
      const layout: TilingLayoutNode = dragScene(withGroup);
      const probe: Probe = mountProbe({
        layout,
        interaction: { ...QUIET, touchDrag: { longPressMs: 20 } },
        props: { paneIdentity: "stable", dragPreview: "indicator", heldLook: "none" },
      });
      GEOMETRY.set("a", { x: 0, y: 0, width: 500, height: 600 });
      GEOMETRY.set("b", { x: 500, y: 0, width: 500, height: 600 });
      GEOMETRY.set("c", { x: 500, y: 0, width: 500, height: 600 });
      const subject: string = withGroup && random() < 0.5 ? "B" : "A";
      const start: { x: number; y: number } = subject === "A" ? { x: 100, y: 20 } : { x: 600, y: 20 };
      const pointerType: string = touch ? "touch" : "mouse";
      await act(async (): Promise<void> => {
        pointer(probe.header(subject), "pointerdown", start.x, start.y, { pointerType });
        await wait(touch ? 40 : 5);
      });
      for (const step of [20, 40]) {
        await act(async (): Promise<void> => {
          pointer(window, "pointermove", start.x + step, start.y + step, { pointerType });
          await wait(30);
        });
      }
      const lifted: boolean = probe.events().some((event) => event.kind === "drag" && event.active);
      expect({ seed, lifted }).toEqual({ seed, lifted: true });
      const tellsAtLift: number = probe.tells().length;
      const frames: number = 20 + Math.floor(random() * 10);
      for (let frame = 0; frame < frames; frame += 1) {
        await act(async (): Promise<void> => {
          pointer(window, "pointermove", Math.floor(random() * 1000), Math.floor(random() * 600), { pointerType });
          await wait(1);
        });
      }
      expect({ seed, toldDuringDrag: probe.tells().length - tellsAtLift }).toEqual({ seed, toldDuringDrag: 0 });
      await act(async (): Promise<void> => {
        pointer(window, "pointerup", 750, 300, { pointerType });
        await wait(20);
      });
      drags += 1;
      kinds.add(`${pointerType}:${subject === "A" ? "pane" : "member"}`);
      probe.unmount();
    }
    expect(drags).toBeGreaterThanOrEqual(30);
    expect([...kinds].sort()).toEqual(["mouse:member", "mouse:pane", "touch:member", "touch:pane"]);
    // 36 drags in real time: 7 s of jest's 10 on a quiet machine.
  }, 60_000);
});

describe("N3 and N4: the reads inside a tell are the ones drawn next, and every changed read is told", (): void => {
  it("over seeded steps with document focus and the pane measures held still", (): void => {
    let checkedTells = 0;
    let changedReads = 0;
    let silentSteps = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const random: Random = seeded(seed * 15485863);
      const layout: TilingLayoutNode = randomLayout(random, 5);
      // Every pane measures the same, whatever happens: the panes' measures held still.
      for (const tile of tilesOf(layout)) GEOMETRY.set(tile.id, { x: 0, y: 0, width: 300, height: 200 });
      const probe: Probe = mountProbe({
        layout,
        config: CONFIGS[0],
        interaction: ON,
        focused: allLeafIds(layout)[0],
        sample: sampleCommands,
      });
      probe.pointerIn();
      let previous: string = readAll(probe);
      let previousVersion: number = probe.handle().version();
      for (let step = 0; step < 30; step += 1) {
        const tellsBefore: number = probe.tells().length;
        const focusBefore: Element | null = document.activeElement;
        const roll: number = random();
        if (roll < 0.5) {
          probe.dispatch(randomCommand(random, probe.layout()));
        } else if (roll < 0.7) {
          const leafId: string = pick(random, allLeafIds(probe.layout()));
          act((): void => probe.args(leafId)?.onToggleMultiSelect());
        } else if (roll < 0.85) {
          resizeContainer(pick(random, [300, 480, 640, 1000, 1400]), pick(random, [160, 300, 600, 900]));
        } else if (roll < 0.9) {
          probe.setConfig(pick(random, CONFIGS));
        } else {
          // The page's box moves with no resize seen yet (no observer callback, no window event): no commit has
          // this size, so no answer may read it. A size from the same lists, so the answers that read it can flip.
          CONTAINER.width = pick(random, [300, 480, 640, 1000, 1400]);
          CONTAINER.height = pick(random, [160, 300, 600, 900]);
          silentSteps += 1;
          probe.rerender();
        }
        const tells = probe.tells().slice(tellsBefore);
        if (tells.length > 0) {
          // N3: the last tell's reads are what the render after it draws.
          const last = tells[tells.length - 1];
          const selection = probe.handle().multiSelection();
          expect(last.multiSelection).toBe(JSON.stringify(selection));
          for (const leafId of probe.drawn()) {
            const args = probe.args(leafId);
            if (args == null) continue;
            const collapse: boolean | undefined = last.answers.get(JSON.stringify({ kind: "toggle-collapse", leafId }));
            if (collapse !== undefined) {
              expect({ seed, step, leafId, collapse: args.canToggleCollapse }).toEqual({ seed, step, leafId, collapse });
            }
            for (const direction of DIRECTIONS) {
              const acquire: boolean | undefined = last.answers.get(JSON.stringify({ kind: "acquire-space", leafId, direction }));
              if (acquire !== undefined) {
                expect({ seed, step, leafId, direction, acquire: args.canAcquireSpace[direction] }).toEqual({
                  seed,
                  step,
                  leafId,
                  direction,
                  acquire,
                });
              }
            }
            const selected: boolean = selection.entries.some((entry) => entry.kind === "pane" && entry.id === leafId);
            if (selection.entries.every((entry) => entry.kind === "pane")) {
              expect(args.isMultiSelected).toBe(selected);
            }
          }
          checkedTells += tells.length;
        }
        // N4: document focus held still for this step, or the step does not count.
        const reads: string = readAll(probe);
        const version: number = probe.handle().version();
        if (document.activeElement === focusBefore && reads !== previous) {
          changedReads += 1;
          expect({ seed, step, versionMoved: version !== previousVersion }).toEqual({ seed, step, versionMoved: true });
        }
        previous = reads;
        previousVersion = version;
      }
      probe.unmount();
    }
    console.log(`N3 tells checked: ${checkedTells}; N4 steps whose reads changed: ${changedReads}; silent resizes: ${silentSteps}`);
    expect(checkedTells).toBeGreaterThanOrEqual(200);
    expect(changedReads).toBeGreaterThanOrEqual(100);
    expect(silentSteps).toBeGreaterThanOrEqual(60);
  });
});

describe("what canRun reads and does not tell: a count", (): void => {
  it("with document focus and the panes' measures moving, counts the steps whose sampled answers changed untold", (): void => {
    let untold = 0;
    let steps = 0;
    for (let seed = 1; seed <= 20; seed += 1) {
      const random: Random = seeded(seed * 32452843);
      const layout: TilingLayoutNode = randomLayout(random, 5);
      const tiles: TilingTile[] = tilesOf(layout);
      for (const tile of tiles) GEOMETRY.set(tile.id, { x: 0, y: 0, width: 300, height: 200 });
      const probe: Probe = mountProbe({ layout, interaction: ON, focused: allLeafIds(layout)[0] });
      const sizing = (l: TilingLayoutNode): TilingCommand[] => [
        ...sampleCommands(l),
        ...allLeafIds(l).flatMap((leafId: string): TilingCommand[] => [
          { kind: "set-sizing", leafId, mode: "static-width" },
          { kind: "set-sizing", leafId, mode: "static-height" },
          { kind: "focus-pane", leafId },
        ]),
      ];
      const read = (): string => JSON.stringify(sizing(probe.layout()).map((command: TilingCommand): boolean => probe.handle().canRun(command)));
      let previous: string = read();
      for (let step = 0; step < 20; step += 1) {
        const version: number = probe.handle().version();
        if (random() < 0.5) {
          const articles = probe.container.querySelectorAll<HTMLElement>("[data-leaf-id]");
          const target: HTMLElement | undefined = articles[Math.floor(random() * articles.length)];
          act((): void => target?.focus());
        } else {
          const tile: TilingTile = pick(random, tiles);
          GEOMETRY.set(tile.id, { x: 0, y: 0, width: pick(random, [20, 60, 300, 900]), height: pick(random, [20, 60, 200, 700]) });
        }
        const now: string = read();
        steps += 1;
        if (now !== previous && probe.handle().version() === version) untold += 1;
        previous = now;
      }
      probe.unmount();
    }
    console.log(`untold answer changes: ${untold} of ${steps} steps moving document focus or a pane's measure`);
    expect(steps).toBe(400);
  });
});
