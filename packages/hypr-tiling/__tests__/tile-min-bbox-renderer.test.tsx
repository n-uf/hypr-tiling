/**
 * @jest-environment jsdom
 *
 * Renderer property tests for live per-tile minimum bounding boxes (`TilingTile.minBBoxPx`):
 *
 * - **M2, mid-drag hold survival & lift-time snapshot (`shown === landed`):**
 *   Over seeded drags (swap, beside, join; mouse & touch; snap & indicator previews) where `tiles` is replaced with
 *   new `tile.minBBoxPx` values on every pointer frame mid-drag (including values crossing the `fit` threshold):
 *   1. `nextDragHitSession` does not rebuild the session when only `tiles` changes mid-drag, and does rebuild
 *      (capturing fresh least sizes) when `layout`, `viewportSize`, or `config` changes.
 *   2. During live drags, the hold's target is preserved identically to a drag with unchanged `tiles`, and release
 *      commits the exact lift-time previewed layout (`shown === landed`).
 *   3. After the drag ends, the next drag immediately reads the updated `tile.minBBoxPx`.
 *   Floors: >= 30 drags (>= 10 swaps, >= 10 beside/inserts, >= 10 joins) with >= 10 mid-drag `tiles` updates each.
 *
 * - **M3, rest-time reactivity, `subscribe`/`version` & `canToggleCollapse` coherence, workspace-set pool isolation,
 *   and zero `onLayoutChange` at rest:**
 *   1. Changing an active-layout tile's positive `minBBoxPx` at rest tells `subscribe` once per commit, bumps
 *      `version` by 1, updates `canToggleCollapse` / `canRun` in agreement inside the tell and on the next render,
 *      updates drawn fold state and non-kept static pin give-way, and emits 0 `onLayoutChange` calls.
 *   2. Fresh equal `tiles` arrays/maps, unrelated field edits, and invalid-value flips (`undefined` <-> `0` <-> `-1`
 *      <-> `NaN` <-> `Infinity`) emit 0 tells and 0 `version` bumps.
 *   3. In workspace-set mode, inactive-workspace tile `minBBoxPx` edits emit 0 tells and 0 `onWorkspacesChange` calls;
 *      active-workspace tile edits tell once per commit and emit 0 `onWorkspacesChange` calls.
 *   4. N4 completeness: every `tile.minBBoxPx` change that flips any sampled `canRun` answer bumps `version`.
 *   Floors: >= 40 effective hint changes (>= 20 flipping `canToggleCollapse`), >= 40 equal-value `tiles` replacements,
 *   >= 20 workspace-set pool updates.
 */
import * as React from "react";
import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";
import { act, render } from "@testing-library/react";
import { resolveInteractionCapabilities } from "../engine/interaction-capabilities";
import { setLeafCollapsed } from "../engine/state";
import { collectStaticGatedLeafIds, deriveDropCommit } from "../engine/tiling-drag-tree";
import type {
  TilingCommand,
  TilingCommandHandle,
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingRenderTileProps,
  TilingSplitNode,
  TilingTile,
} from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import {
  nextDragHitSession,
  TilingRenderer,
  type DragHitInputs,
  type DragHitSession,
} from "../react/tiling-renderer";
import { seeded } from "./golden/cases";
import { allLeafIds, pick, type Random } from "./multi-selection-fixture";
import { GEOMETRY, installProbeDom, pointer, wait } from "./helpers/probe-dom";
import { mountProbe, QUIET, type Probe } from "./helpers/probe-host";

installProbeDom();

beforeAll((): void => {
  jest.spyOn(console, "warn").mockImplementation((): void => undefined);
});
afterAll((): void => {
  jest.restoreAllMocks();
});

const leaf = (id: string, more: Partial<TilingLeafNode> = {}): TilingLeafNode => ({
  kind: "leaf",
  id,
  tileId: id,
  ...more,
});

/**
 * Polls `read` (one short act per try, so React flushes the work the frame loop and the timers queued) until it holds;
 * `false` when `timeoutMs` ran out first. The condition must be a signal that something HAPPENED (the lift was built,
 * the commit was told), never the expected outcome of the property under test: a hold that is lost or flickers must
 * still be read as it is, and fail the assertion that follows.
 */
async function until(read: () => boolean, timeoutMs: number = 10_000): Promise<boolean> {
  const deadline: number = Date.now() + timeoutMs;
  while (!read()) {
    if (Date.now() > deadline) {
      return false;
    }
    await act(async (): Promise<void> => {
      await wait(10);
    });
  }
  return true;
}

/** {@link until}, failing the test with `what` named when it never happens. */
async function untilHappens(read: () => boolean, what: string, timeoutMs: number = 10_000): Promise<void> {
  if (!(await until(read, timeoutMs))) {
    throw new Error(`Timed out after ${timeoutMs} ms waiting for ${what}.`);
  }
}

/**
 * Resolves once the next animation frame has run. The renderer takes `pointermove`s on the frame loop (latest wins),
 * and callbacks run in the order they were requested, so a frame requested after a move runs after the frame that
 * resolves that move.
 */
const afterNextFrame = (): Promise<void> => new Promise<void>((resolve): void => void window.requestAnimationFrame((): void => resolve()));

const ON: TilingInteractionCapabilities = {
  ...QUIET,
  paneTitleBarControls: { collapse: true, acquireSpace: true, sizing: true },
  grouping: { enable: true, groupOnDrop: true, showGroupTabStrip: true },
  touchDrag: { enable: true, longPressMs: 15 },
};

function threePaneLayout(): TilingSplitNode {
  // Full-width top pane A (1000x280) above side-by-side B | C (500x320 each):
  // moving A into the bottom row (swap or beside C) narrows A from 1000px to <= 500px,
  // so growing A.minBBoxPx.widthPx mid-drag to 850px crosses the fit threshold!
  return {
    kind: "split",
    id: "root",
    axis: "vertical",
    ratio: 0.45,
    first: leaf("A"),
    second: {
      kind: "split",
      id: "bottom",
      axis: "horizontal",
      ratio: 0.5,
      first: leaf("B"),
      second: leaf("C"),
    },
  };
}

function setThreePaneGeometry(): void {
  GEOMETRY.set("A", { x: 0, y: 0, width: 1000, height: 270 });
  GEOMETRY.set("B", { x: 0, y: 270, width: 500, height: 330 });
  GEOMETRY.set("C", { x: 500, y: 270, width: 500, height: 330 });
}

describe("M2: mid-drag hold survival and lift-time snapshot preservation", () => {
  it("keeps the hit session intact on mid-drag tiles updates and rebuilds with fresh tiles on external layout/size/config change", () => {
    const layout = threePaneLayout();
    const config: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 40 };
    const caps = resolveInteractionCapabilities(ON);
    const baseInputs: DragHitInputs = {
      layout,
      config,
      tiles: [{ id: "A", minBBoxPx: { widthPx: 100 } }, { id: "B", minBBoxPx: { widthPx: 100 } }, { id: "C" }],
      width: 1000,
      height: 600,
      basis: "base",
      preview: "snap",
      geometry: caps.dropHitZoneGeometry,
      gated: collectStaticGatedLeafIds(layout),
      grouping: true,
      groupOnDrop: true,
      footprints: new Map([
        ["A", { left: 0, top: 0, width: 1000, height: 270 }],
        ["B", { left: 0, top: 270, width: 500, height: 330 }],
        ["C", { left: 500, top: 270, width: 500, height: 330 }],
      ]),
      foldOrder: [],
    };
    const initial: DragHitSession | null = nextDragHitSession(null, baseInputs, "A", undefined, () => ({}));
    expect(initial).not.toBeNull();

    // Mutating tile.minBBoxPx mid-drag keeps the EXACT session reference and its frozen lift tiles.
    const updatedTiles: ReadonlyArray<TilingTile> = [
      { id: "A", title: "A", minBBoxPx: { widthPx: 800 } },
      { id: "B", title: "B", minBBoxPx: { widthPx: 800 } },
      { id: "C", title: "C", minBBoxPx: { widthPx: 800 } },
    ];
    const duringDrag = nextDragHitSession(
      initial,
      { ...baseInputs, tiles: updatedTiles },
      "A",
      undefined,
      () => ({}),
    );
    expect(duringDrag).toBe(initial);
    expect(duringDrag!.tiles?.get("A")?.minBBoxPx?.widthPx).toBe(100);

    // deriveDropCommit using the session drag commits the lift-time layout (shown === landed)
    // even though fresh tiles (800px each) would refuse the insert.
    const commitUsingSession = deriveDropCommit({
      layout,
      sourceLeafId: "A",
      target: {
        leafId: "C",
        zone: "right",
        action: "edge-insert",
        dominantEdge: "right",
        finalEdge: "right",
        fallbackReason: null,
        blockedReason: null,
        axisPath: [],
        edgeThresholdRatio: 0,
        centerRectWidthPx: 0,
        centerRectHeightPx: 0,
        centerDistancePx: 0,
        nearestEdgeDistancePx: 0,
        paneLocalX: 0,
        paneLocalY: 0,
        targetSplitId: null,
        targetSplitPlacement: null,
        selectedSplitZone: null,
        selectedSplitDistancePx: null,
        rejectedSplitReasons: [],
        tuning: { centerRatio: 0, edgeThresholdRatio: 0, devicePixelRatio: 1 },
        place: { kind: "beside", at: "C", side: "right" },
      },
      container: { width: 1000, height: 600 },
      config,
      tiles: duringDrag!.tiles,
      drag: duringDrag!.drag,
    });
    expect(commitUsingSession).not.toBeNull();
    expect(commitUsingSession!.tree.layout).not.toBeNull();

    // External viewport change DOES rebuild the session and captures the fresh tiles (800px).
    const rebuilt = nextDragHitSession(
      initial,
      { ...baseInputs, width: 980, tiles: updatedTiles },
      "A",
      undefined,
      () => ({}),
    );
    expect(rebuilt).not.toBe(initial);
    expect(rebuilt!.tiles?.get("A")?.minBBoxPx?.widthPx).toBe(800);
  });

  it("preserves hold and shown === landed across >= 30 seeded live drags (swap, beside, join; mouse & touch; snap & indicator) with >= 10 mid-drag tiles updates each", async () => {
    const random: Random = seeded(202612102);
    const config: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 40 };
    const counts = { swap: 0, beside: 0, join: 0 };
    const previewsSeen = new Set<string>();
    const pointersSeen = new Set<string>();

    // 36 drags: 12 swap, 12 beside, 12 join across snap/indicator and mouse/touch.
    for (let i = 0; i < 36; i += 1) {
      const kind: "swap" | "beside" | "join" = i % 3 === 0 ? "swap" : i % 3 === 1 ? "beside" : "join";
      const preview: "snap" | "indicator" = Math.floor(i / 3) % 2 === 0 ? "snap" : "indicator";
      const pointerType: "mouse" | "touch" = Math.floor(i / 6) % 2 === 0 ? "mouse" : "touch";
      const layout = threePaneLayout();
      const baseTiles: TilingTile[] = [
        { id: "A", title: "A", minBBoxPx: { widthPx: 100, heightPx: 100 } },
        { id: "B", title: "B", minBBoxPx: { widthPx: 100, heightPx: 100 } },
        { id: "C", title: "C", minBBoxPx: { widthPx: 100, heightPx: 100 } },
      ];
      // Destination coordinates on pane C (x: 500..1000, y: 270..600; header is y: 270..294)
      const dest: { x: number; y: number } =
        kind === "swap"
          ? { x: 750, y: 450 }
          : kind === "beside"
            ? { x: 985, y: 450 }
            : { x: 750, y: 282 };

      const runOneDrag = async (mutateMidDrag: boolean): Promise<{
        readonly heldBeforeRelease: string | null;
        readonly committed: TilingLayoutNode | null;
        readonly probe: Probe;
      }> => {
        const probe = mountProbe({
          layout,
          tiles: baseTiles,
          config,
          interaction: ON,
          focused: "A",
          props: { paneIdentity: "stable", dragPreview: preview, heldLook: "none" },
        });
        setThreePaneGeometry();
        await act(async (): Promise<void> => {
          pointer(probe.header("A"), "pointerdown", 200, 12, { pointerType });
          await wait(pointerType === "touch" ? 25 : 4);
        });
        const lifted = (): boolean => probe.container.querySelector("[data-hpt-drag-held]") != null;
        if (pointerType === "touch") {
          // A held finger lifts when its long press (15 ms, on a timer) fires.
          await untilHappens(lifted, "the touch long press to lift the pane");
        }
        await act(async (): Promise<void> => {
          pointer(window, "pointermove", 240, 60, { pointerType });
          await wait(10);
        });
        // The lift snapshots `tiles` when it is built, on the frame that takes this first move: wait for the lift
        // itself (a drag in flight draws its hold label) before the first mid-drag tiles update, or a loaded run
        // builds it from an already updated `tiles` and the control and mutated drags differ by the test's own timing.
        await untilHappens(lifted, "the first pointermove to lift the pane");
        // Move to destination across 12 frames, mutating tile.minBBoxPx on EVERY frame when mutateMidDrag is true
        // (including huge 850px values that cross the fit threshold and would refuse the drop under fresh tiles!).
        const frames = 12;
        for (let frame = 1; frame <= frames; frame += 1) {
          const t = frame / frames;
          const x = Math.round(240 + (dest.x - 240) * t);
          const y = Math.round(60 + (dest.y - 60) * t);
          if (mutateMidDrag) {
            const hugeW = frame === frames ? 850 : frame % 2 === 0 ? 820 + Math.floor(random() * 40) : 60 + frame * 10;
            probe.setTiles([
              { id: "A", title: "A", minBBoxPx: { widthPx: hugeW, heightPx: 120 } },
              { id: "B", title: "B", minBBoxPx: { widthPx: 250, heightPx: 120 } },
              { id: "C", title: "C", minBBoxPx: { widthPx: 250, heightPx: 120 } },
            ]);
          }
          await act(async (): Promise<void> => {
            pointer(window, "pointermove", x, y, { pointerType });
            await wait(frame === frames ? 30 : 2);
            if (frame === frames) {
              // The hold is read once the frame that took the last move has run, not after a fixed time.
              await afterNextFrame();
            }
          });
        }
        const heldBeforeRelease = probe.container.querySelector("[data-hpt-drag-held]")?.getAttribute("data-hpt-drag-held") ?? null;
        await act(async (): Promise<void> => {
          pointer(window, "pointerup", dest.x, dest.y, { pointerType });
          await wait(15);
        });
        // The drop tells its layout when it settles: wait for that tell. A drop that commits nothing runs out the
        // timeout and is left to the assertions below (the hold, then `committed`), which name what differed.
        await until((): boolean => probe.events().some((event) => event.kind === "layout"));
        const layoutEvents = probe.events().filter((event): event is Extract<typeof event, { kind: "layout" }> => event.kind === "layout");
        const committed = layoutEvents.length > 0 ? layoutEvents[layoutEvents.length - 1]!.layout : null;
        return { heldBeforeRelease, committed, probe };
      };

      const control = await runOneDrag(false);
      control.probe.unmount();

      const mutated = await runOneDrag(true);

      // Hold before release and committed layout must match control identically (shown === landed, no hold drop).
      expect({ i, kind, preview, pointerType, held: mutated.heldBeforeRelease }).toEqual({
        i,
        kind,
        preview,
        pointerType,
        held: control.heldBeforeRelease,
      });
      expect(mutated.committed).not.toBeNull();
      expect(JSON.stringify(mutated.committed)).toBe(JSON.stringify(control.committed));

      // Verify a subsequent drag AFTER settle reads the new live 850px tile.minBBoxPx (refusing A beside C!).
      if (i < 6 && kind === "beside") {
        mutated.probe.setProps({ layout: threePaneLayout() });
        const beforeSecondEvents = mutated.probe.events().filter((e) => e.kind === "layout").length;
        setThreePaneGeometry();
        await act(async (): Promise<void> => {
          pointer(mutated.probe.header("A"), "pointerdown", 200, 12, { pointerType: "mouse" });
          await wait(4);
        });
        await act(async (): Promise<void> => {
          pointer(window, "pointermove", 985, 450, { pointerType: "mouse" });
          await wait(25);
        });
        await act(async (): Promise<void> => {
          pointer(window, "pointerup", 985, 450, { pointerType: "mouse" });
          await wait(15);
        });
        const afterSecondEvents = mutated.probe.events().filter((e) => e.kind === "layout").length;
        expect(afterSecondEvents).toBe(beforeSecondEvents);
      }

      mutated.probe.unmount();
      counts[kind] += 1;
      previewsSeen.add(preview);
      pointersSeen.add(pointerType);
    }

    expect(counts.swap).toBeGreaterThanOrEqual(10);
    expect(counts.beside).toBeGreaterThanOrEqual(10);
    expect(counts.join).toBeGreaterThanOrEqual(10);
    expect(counts.swap + counts.beside + counts.join).toBeGreaterThanOrEqual(30);
    expect([...previewsSeen].sort()).toEqual(["indicator", "snap"]);
    expect([...pointersSeen].sort()).toEqual(["mouse", "touch"]);
  }, 60_000);
});

describe("M3: rest-time reactivity, subscribe/version & canToggleCollapse coherence, workspace-set pool isolation, and zero onLayoutChange at rest", () => {
  it("tells once per effective change, keeps canRun === canToggleCollapse, bumps version on every canRun flip, emits 0 tells on equal/invalid tiles, and emits 0 onLayoutChange at rest", () => {
    const random: Random = seeded(202612103);
    const config: TilingLayoutConfig = {
      gapPx: 0,
      handleSizePx: 0,
      minPaneSizePx: 40,
      collapsedExtentPx: 28,
      resizeFloor: "body",
    };
    // Layout with collapsed leaf P at stored ratio 0.01 beside flexible Q so toggling Q's minBBoxPx
    // across (CONTAINER.width - 28) flips P's expand availability (canToggleCollapse: true <-> false)!
    // Also keeps stored ratio 0.01 under resizeFloor: "body" so if the rest-time effect ran normalizeLayout
    // on a tileMinKey change, it WOULD clamp the ratio and fire onLayoutChange!
    const baseOpen: TilingSplitNode = {
      kind: "split",
      id: "s-root",
      axis: "horizontal",
      ratio: 0.01,
      first: leaf("P"),
      second: leaf("Q"),
    };
    const layout = setLeafCollapsed(baseOpen, "P", true, 28);
    const sample = (current: TilingLayoutNode): ReadonlyArray<TilingCommand> =>
      allLeafIds(current).flatMap((leafId: string): TilingCommand[] => [
        { kind: "toggle-collapse", leafId },
        { kind: "enter-move-mode", leafId },
      ]);

    const probe = mountProbe({
      layout,
      tiles: [
        { id: "P", title: "P", minBBoxPx: { widthPx: 120 } },
        { id: "Q", title: "Q", minBBoxPx: { widthPx: 200 } },
      ],
      config,
      interaction: ON,
      focused: "Q",
      sample,
    });
    // Container is 1000x600. P is collapsed (bar = 28px).
    // When Q.minBBoxPx.widthPx <= 970, Q can spare room so P can expand (canToggleCollapse = true).
    // When Q.minBBoxPx.widthPx >= 975, Q cannot spare room past 28px so P's expand is refused (canToggleCollapse = false)!
    let effectiveChanges = 0;
    let collapseFlips = 0;
    let equalReplacements = 0;
    let foldChanges = 0;
    let n4FlipChecks = 0;

    let currentPW: number | undefined = 120;
    let currentQW: number | undefined = 200;
    let prevCanCollapse = probe.args("P")?.canToggleCollapse;
    let prevFolded = probe.container.querySelector("[data-hpt-folded]") != null;
    const readSampled = (): string =>
      JSON.stringify(sample(probe.layout()).map((cmd) => probe.handle().canRun(cmd)));
    let prevRead = readSampled();

    // 1. >= 50 effective changes (>= 25 flipping canToggleCollapse true <-> false)
    for (let step = 0; step < 50; step += 1) {
      const wantBlocked = step % 2 === 0;
      const nextQW = wantBlocked ? 980 + (step % 5) * 4 : 200 + (step % 5) * 30;
      const nextPW = 120 + (step % 4) * 15;
      currentPW = nextPW;
      currentQW = nextQW;

      const tellsBefore = probe.tells().length;
      const versionBefore = probe.handle().version();
      const layoutEventsBefore = probe.events().filter((e) => e.kind === "layout").length;

      probe.setTiles([
        { id: "P", title: "P", minBBoxPx: { widthPx: nextPW } },
        { id: "Q", title: "Q", minBBoxPx: { widthPx: nextQW } },
      ]);

      const tellsAfter = probe.tells().length;
      const versionAfter = probe.handle().version();
      const layoutEventsAfter = probe.events().filter((e) => e.kind === "layout").length;

      expect(tellsAfter - tellsBefore).toBe(1);
      expect(versionAfter - versionBefore).toBe(1);
      expect(layoutEventsAfter - layoutEventsBefore).toBe(0);

      const lastTell = probe.tells()[tellsAfter - 1]!;
      const canInTell = lastTell.answers.get(JSON.stringify({ kind: "toggle-collapse", leafId: "P" }));
      const canOnRender = probe.args("P")?.canToggleCollapse;
      const canNow = probe.handle().canRun({ kind: "toggle-collapse", leafId: "P" });
      expect(canInTell).toBe(canOnRender);
      expect(canNow).toBe(canOnRender);
      expect(canOnRender).toBe(!wantBlocked);

      if (canOnRender !== prevCanCollapse) {
        collapseFlips += 1;
        prevCanCollapse = canOnRender;
      }
      const nextRead = readSampled();
      if (nextRead !== prevRead) {
        expect(versionAfter).not.toBe(versionBefore);
        n4FlipChecks += 1;
        prevRead = nextRead;
      }
      const nowFolded = probe.container.querySelector("[data-hpt-folded]") != null;
      if (nowFolded !== prevFolded) {
        foldChanges += 1;
        prevFolded = nowFolded;
      }
      effectiveChanges += 1;
    }

    // 2. >= 45 equal-value replacements (fresh arrays, Map vs Array, unrelated fields, invalid flips) -> 0 tells, 0 bumps
    const invalidFlipValues: ReadonlyArray<number | undefined> = [
      undefined,
      0,
      -5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];
    for (let step = 0; step < 45; step += 1) {
      const tellsBefore = probe.tells().length;
      const versionBefore = probe.handle().version();
      const layoutEventsBefore = probe.events().filter((e) => e.kind === "layout").length;
      const invalidH = pick(random, invalidFlipValues);
      if (step % 3 === 2) {
        const nextMap = new Map<string, TilingTile>([
          ["P", { id: "P", title: `P-map-${step}`, description: `d${step}`, minBBoxPx: { widthPx: currentPW, heightPx: invalidH } }],
          ["Q", { id: "Q", title: `Q-map-${step}`, rows: [`r${step}`], minBBoxPx: { widthPx: currentQW, heightPx: invalidH } }],
        ]);
        probe.setProps({ tiles: nextMap });
      } else {
        const nextTiles: TilingTile[] = [
          { id: "P", title: `P-${step}`, rows: [`r${step}`], minBBoxPx: { widthPx: currentPW, heightPx: invalidH } },
          { id: "Q", title: `Q-${step}`, accent: step % 2 === 0 ? "amber" : "cyan", minBBoxPx: { widthPx: currentQW, heightPx: invalidH } },
        ];
        probe.setProps({ tiles: nextTiles });
      }
      expect(probe.tells().length - tellsBefore).toBe(0);
      expect(probe.handle().version() - versionBefore).toBe(0);
      expect(probe.events().filter((e) => e.kind === "layout").length - layoutEventsBefore).toBe(0);
      equalReplacements += 1;
    }

    // Verify fold flip at rest on an open two-pane layout with 0 onLayoutChange too
    probe.unmount();
    const openFoldLayout: TilingSplitNode = {
      kind: "split",
      id: "s-open-fold",
      axis: "horizontal",
      ratio: 0.2,
      first: leaf("X"),
      second: leaf("Y"),
    };
    const foldProbe = mountProbe({
      layout: openFoldLayout,
      tiles: [
        { id: "X", title: "X", minBBoxPx: { widthPx: 200 } },
        { id: "Y", title: "Y", minBBoxPx: { widthPx: 200 } },
      ],
      config: { gapPx: 0, handleSizePx: 0, minPaneSizePx: 80, resizeFloor: "body", fold: { minPanePx: 120 } },
      interaction: ON,
      focused: "X",
    });
    expect(foldProbe.container.querySelector("[data-hpt-folded]")).toBeNull();
    const foldEventsBefore = foldProbe.events().filter((e) => e.kind === "layout").length;
    foldProbe.setTiles([
      { id: "X", title: "X", minBBoxPx: { widthPx: 600 } },
      { id: "Y", title: "Y", minBBoxPx: { widthPx: 600 } },
    ]);
    expect(foldProbe.container.querySelector("[data-hpt-folded]")).not.toBeNull();
    expect(foldProbe.events().filter((e) => e.kind === "layout").length).toBe(foldEventsBefore);
    foldChanges += 1;
    foldProbe.unmount();

    expect(effectiveChanges).toBeGreaterThanOrEqual(40);
    expect(collapseFlips).toBeGreaterThanOrEqual(20);
    expect(equalReplacements).toBeGreaterThanOrEqual(40);
    expect(n4FlipChecks).toBeGreaterThanOrEqual(20);
    expect(foldChanges).toBeGreaterThanOrEqual(1);
  });

  it("isolates inactive-workspace pool tile minBBoxPx edits (0 tells) from active-workspace edits (1 tell) across >= 20 updates", () => {
    const ref = React.createRef<TilingCommandHandle>();
    const initialSet: TilingWorkspaceSet = {
      activeId: "ws1",
      workspaces: [
        {
          id: "ws1",
          name: "One",
          layout: setLeafCollapsed(
            {
              kind: "split",
              id: "s1",
              axis: "horizontal",
              ratio: 0.01,
              first: leaf("A"),
              second: leaf("B"),
            },
            "A",
            true,
            28,
          ),
        },
        {
          id: "ws2",
          name: "Two",
          layout: {
            kind: "split",
            id: "s2",
            axis: "horizontal",
            ratio: 0.5,
            first: leaf("C"),
            second: leaf("D"),
          },
        },
      ],
    };

    const config: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 40, collapsedExtentPx: 28 };
    let workspaceChangeCount = 0;
    let setTilesOut: (next: ReadonlyArray<TilingTile>) => void = (): void => undefined;
    const latestArgs = new Map<string, TilingRenderTileProps>();

    function WorkspaceHost(): React.ReactElement {
      const [workspaces, setWorkspaces] = React.useState<TilingWorkspaceSet>(initialSet);
      const [tiles, setTiles] = React.useState<ReadonlyArray<TilingTile>>([
        { id: "A", title: "A", minBBoxPx: { widthPx: 100 } },
        { id: "B", title: "B", minBBoxPx: { widthPx: 200 } },
        { id: "C", title: "C", minBBoxPx: { widthPx: 100 } },
        { id: "D", title: "D", minBBoxPx: { widthPx: 100 } },
      ]);
      setTilesOut = setTiles;
      return (
        <TilingRenderer
          ref={ref}
          workspaces={workspaces}
          onWorkspacesChange={(next): void => {
            workspaceChangeCount += 1;
            setWorkspaces(next);
          }}
          tiles={tiles}
          config={config}
          interaction={ON}
          renderTile={(args): React.ReactNode => {
            latestArgs.set(args.leafId, args);
            return <article data-leaf-id={args.leafId}>{args.tile.title}</article>;
          }}
        />
      );
    }

    const view = render(<WorkspaceHost />);
    let tellCount = 0;
    let lastCanInTell: boolean | null = null;
    act((): void => {
      ref.current!.subscribe((): void => {
        tellCount += 1;
        lastCanInTell = ref.current!.canRun({ kind: "toggle-collapse", leafId: "A" });
      });
    });

    let inactiveUpdates = 0;
    let activeUpdates = 0;

    // 25 inactive-workspace tile minBBoxPx edits -> 0 tells, 0 version bumps, 0 onWorkspacesChange
    for (let i = 0; i < 25; i += 1) {
      const tellsBefore = tellCount;
      const versionBefore = ref.current!.version();
      act((): void => {
        setTilesOut([
          { id: "A", title: "A", minBBoxPx: { widthPx: 100 } },
          { id: "B", title: "B", minBBoxPx: { widthPx: 200 } },
          { id: "C", title: "C", minBBoxPx: { widthPx: 150 + i * 25 } },
          { id: "D", title: "D", minBBoxPx: { widthPx: 200 + i * 15, heightPx: 120 + i * 10 } },
        ]);
      });
      expect(tellCount - tellsBefore).toBe(0);
      expect(ref.current!.version() - versionBefore).toBe(0);
      expect(workspaceChangeCount).toBe(0);
      inactiveUpdates += 1;
    }

    // 25 active-workspace tile minBBoxPx edits -> 1 tell each, version += 1, canRun === canToggleCollapse, 0 onWorkspacesChange
    for (let i = 0; i < 25; i += 1) {
      const blocked = i % 2 === 0;
      const tellsBefore = tellCount;
      const versionBefore = ref.current!.version();
      act((): void => {
        setTilesOut([
          { id: "A", title: "A", minBBoxPx: { widthPx: 100 } },
          { id: "B", title: "B", minBBoxPx: { widthPx: blocked ? 980 + i : 200 + i * 5 } },
          { id: "C", title: "C", minBBoxPx: { widthPx: 400 } },
          { id: "D", title: "D", minBBoxPx: { widthPx: 400 } },
        ]);
      });
      expect(tellCount - tellsBefore).toBe(1);
      expect(ref.current!.version() - versionBefore).toBe(1);
      expect(lastCanInTell).toBe(!blocked);
      expect(latestArgs.get("A")?.canToggleCollapse).toBe(!blocked);
      expect(workspaceChangeCount).toBe(0);
      activeUpdates += 1;
    }

    view.unmount();
    expect(inactiveUpdates).toBeGreaterThanOrEqual(20);
    expect(activeUpdates).toBeGreaterThanOrEqual(20);
  });
});
