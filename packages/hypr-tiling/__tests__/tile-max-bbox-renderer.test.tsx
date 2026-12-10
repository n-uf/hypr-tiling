/**
 * @jest-environment jsdom
 *
 * Renderer property tests for live per-tile maximum bounding boxes (`TilingTile.maxBBoxPx`):
 *
 * - **H-C2 (renderer), pointer divider drag & keyboard nudge from drawn ratio:**
 *   1. Pointer drag shrinks a capped pane below its cap freely down to `resizeFloor`
 *      (`"chrome"` or `"body"`), stops cleanly at the cap when growing (zero overshoot and
 *      zero dead travel on the way back), starts from the drawn ratio (zero jump), and keeps
 *      the user's smaller ratio across commits.
 *   2. Keyboard nudge (`handleSeparatorKeyDown`) on a cap-clamped (or floor-clamped) divider
 *      steps from drawn `dividerRatio(node.ratio, ...)` rather than raw `node.ratio`, moving
 *      the divider immediately on the VERY FIRST keypress with zero dead travel.
 *   Floors: >= 50 pointer drags, >= 30 keyboard nudges from cap-clamped splits.
 *
 * - **H-C3, mid-drag lift snapshot & rest-time memo/`subscribe`/`version` coherence:**
 *   1. Changing `tile.maxBBoxPx` mid-drag (in `"indicator"` and `"snap"` preview modes)
 *      never rebuilds `nextDragHitSession`, never drops the hold, and commits `shown === landed`
 *      (using the frozen lift-time snapshot in `deriveDropCommit`); after settle, the next
 *      render immediately reflects the updated cap; external `layout`/`viewport`/`config`
 *      changes rebuild with fresh snapshots.
 *   2. Changing active-layout `tile.maxBBoxPx` (including hidden tab-group members) at rest
 *      updates drawn geometry, folds, and `canToggleCollapse`/`canRun`, increments `version`
 *      by 1 and tells `subscribe` once before paint, and emits `0` `onLayoutChange` calls.
 *   3. Fresh equal `tiles`, invalid-value flips (`undefined` <-> `0` <-> `-1` <-> `NaN` <->
 *      `Infinity`), unrelated tile fields, and inactive-workspace tile `maxBBoxPx` edits emit
 *      `0` tells, `0` `version` bumps, and `0` `onLayoutChange`/`onWorkspacesChange` calls.
 *   Floors: >= 20 mid-drag cap mutations per preview mode (`"indicator"` and `"snap"`),
 *   >= 25 rest-time active mutations, >= 20 inactive-workspace mutations, >= 20 fresh-equal
 *   / invalid-flip no-ops.
 */
import * as React from "react";
import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render } from "@testing-library/react";
import { resolveInteractionCapabilities } from "../engine/interaction-capabilities";
import { collectStaticGatedLeafIds } from "../engine/tiling-drag-tree";
import type {
  TilingCommand,
  TilingCommandHandle,
  TilingGroupNode,
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitAxis,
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
import { allLeafIds, type Random } from "./multi-selection-fixture";
import { CONTAINER, GEOMETRY, installProbeDom, pointer, wait } from "./helpers/probe-dom";
import { mountProbe, QUIET } from "./helpers/probe-host";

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

const ON: TilingInteractionCapabilities = {
  ...QUIET,
  resize: "both",
  paneTitleBarControls: { collapse: true, acquireSpace: true, sizing: true },
  grouping: { enable: true, groupOnDrop: true, showGroupTabStrip: true },
  touchDrag: { enable: true, longPressMs: 15 },
};

function findSplitById(node: TilingLayoutNode, splitId: string): TilingSplitNode | null {
  if (node.kind !== "split") return null;
  if (node.id === splitId) return node;
  return findSplitById(node.first, splitId) ?? findSplitById(node.second, splitId);
}

function threePaneCapDragLayout(): TilingSplitNode {
  // Full-width top pane A (1000x300) above side-by-side B | C (1000x300).
  // A and C have minBBoxPx.widthPx = 350 (together needing 700px).
  // At lift, B has maxBBoxPx.widthPx = 200 so inserting A right of C already fits
  // at bottom.ratio = 0.5 (B=200, C+A=800 >= 700), keeping bottom.ratio = 0.5.
  // Removing B.maxBBoxPx mid-drag would make uncapped bottom.ratio = 0.5 give C+A = 500 < 700,
  // forcing layOutChange to write bottom.ratio = 0.3 if live tiles were mistakenly read!
  return {
    kind: "split",
    id: "root",
    axis: "vertical",
    ratio: 0.5,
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

function setThreePaneCapGeometry(): void {
  GEOMETRY.set("A", { x: 0, y: 0, width: 1000, height: 300 });
  GEOMETRY.set("B", { x: 0, y: 300, width: 200, height: 300 });
  GEOMETRY.set("C", { x: 200, y: 300, width: 800, height: 300 });
}

describe("H-C2 (renderer): pointer divider drag and keyboard nudge from drawn ratio", () => {
  it("clamps pointer drags at maxBBoxPx (zero overshoot / dead travel) while shrinking freely below cap across >= 50 drags", async () => {
    const random: Random = seeded(202612111);
    const config: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 80, collapsedExtentPx: 36 };
    let dragCount = 0;

    for (let i = 0; i < 52; i += 1) {
      const axis: TilingSplitAxis = i % 2 === 0 ? "horizontal" : "vertical";
      const key = axis === "horizontal" ? "widthPx" : "heightPx";
      const extent = axis === "horizontal" ? CONTAINER.width : CONTAINER.height; // 1000 or 600
      const capPx = axis === "horizontal" ? 200 + Math.floor(random() * 120) : 140 + Math.floor(random() * 80);
      const capRatio = capPx / extent;
      const startStoredRatio = i % 3 === 0 ? 0.5 : 0.65;
      const layout: TilingSplitNode = {
        kind: "split",
        id: "s-cap",
        axis,
        ratio: startStoredRatio,
        first: leaf("A"),
        second: leaf("B"),
      };
      const tiles: TilingTile[] = [
        { id: "A", title: "A", maxBBoxPx: { [key]: capPx } },
        { id: "B", title: "B" },
      ];
      const probe = mountProbe({
        layout,
        tiles,
        config: { ...config, resizeFloor: i % 2 === 0 ? "chrome" : "body" },
        interaction: ON,
      });

      const separator = probe.container.querySelector<HTMLElement>('[role="separator"]');
      expect(separator).not.toBeNull();
      // Drawn aria-valuenow reflects cap-clamped ratio, not raw 0.5/0.65.
      expect(Number(separator!.getAttribute("aria-valuenow"))).toBe(Math.round(capRatio * 100));

      const startPos = Math.round(capPx);
      const dragGrow = i % 2 === 0;
      const deltaPx = dragGrow ? 180 : -60;
      const endPos = startPos + deltaPx;

      act((): void => {
        if (axis === "horizontal") {
          pointer(separator!, "pointerdown", startPos, 100, { pointerId: 1 });
        } else {
          pointer(separator!, "pointerdown", 100, startPos, { pointerId: 1 });
        }
      });
      await act(async (): Promise<void> => {
        if (axis === "horizontal") {
          pointer(window, "pointermove", endPos, 100, { pointerId: 1 });
          await wait(20);
          pointer(window, "pointerup", endPos, 100, { pointerId: 1 });
        } else {
          pointer(window, "pointermove", 100, endPos, { pointerId: 1 });
          await wait(20);
          pointer(window, "pointerup", 100, endPos, { pointerId: 1 });
        }
        await wait(10);
      });

      const finalRatio = findSplitById(probe.layout(), "s-cap")!.ratio;
      if (dragGrow) {
        // Growing past cap stops cleanly at capRatio (never overshoots to capRatio + 180/extent).
        expect(finalRatio).toBeCloseTo(capRatio, 4);
      } else {
        // Shrinking from cap-clamped start moves IMMEDIATELY below cap (starts at drawn capRatio, zero jump!).
        const expectedSmaller = (capPx - 60) / extent;
        expect(finalRatio).toBeCloseTo(expectedSmaller, 4);
        expect(finalRatio).toBeLessThan(capRatio - 0.01);
      }

      probe.unmount();
      dragCount += 1;
    }

    expect(dragCount).toBeGreaterThanOrEqual(50);
  }, 45_000);

  it("steps keyboard nudges from drawn dividerRatio on the first keypress across >= 30 cap-clamped (and floor-clamped) splits", () => {
    const config: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 100, collapsedExtentPx: 36 };
    let capClampedNudges = 0;
    let floorClampedNudges = 0;

    for (let i = 0; i < 34; i += 1) {
      const axis: TilingSplitAxis = i % 2 === 0 ? "horizontal" : "vertical";
      const key = axis === "horizontal" ? "widthPx" : "heightPx";
      const extent = axis === "horizontal" ? CONTAINER.width : CONTAINER.height;
      const capPx = axis === "horizontal" ? 180 + (i % 6) * 20 : 140 + (i % 5) * 16;
      const capRatio = capPx / extent;
      const decreaseCode = axis === "horizontal" ? "ArrowLeft" : "ArrowUp";
      const increaseCode = axis === "horizontal" ? "ArrowRight" : "ArrowDown";

      const layout: TilingSplitNode = {
        kind: "split",
        id: "s-kbd",
        axis,
        ratio: 0.65, // stored far above capRatio!
        first: leaf("A"),
        second: leaf("B"),
      };
      const tiles: TilingTile[] = [
        { id: "A", title: "A", maxBBoxPx: { [key]: capPx } },
        { id: "B", title: "B" },
      ];

      const probe = mountProbe({
        layout,
        tiles,
        config,
        interaction: ON,
      });

      const separator = probe.container.querySelector<HTMLElement>('[role="separator"]')!;
      expect(separator).not.toBeNull();

      // First keypress AWAY from cap (ArrowLeft / ArrowUp) MUST immediately shrink below capRatio
      // on the very first keypress (zero dead travel from raw 0.65)!
      act((): void => {
        fireEvent.keyDown(separator, { code: decreaseCode, key: decreaseCode });
      });
      const afterShrink = findSplitById(probe.layout(), "s-kbd")!.ratio;
      expect(afterShrink).toBeCloseTo(capRatio - 0.02, 4);
      expect(afterShrink).toBeLessThan(capRatio - 0.015);

      // Pressing TOWARD cap stops cleanly at capRatio (never exceeds capRatio).
      act((): void => {
        fireEvent.keyDown(separator, { code: increaseCode, key: increaseCode });
        fireEvent.keyDown(separator, { code: increaseCode, key: increaseCode });
      });
      const afterGrow = findSplitById(probe.layout(), "s-kbd")!.ratio;
      expect(afterGrow).toBeCloseTo(capRatio, 4);

      probe.unmount();
      capClampedNudges += 1;
    }

    // Also verify floor-clamped splits step from drawn ratio on first keypress!
    for (let i = 0; i < 6; i += 1) {
      const layout: TilingSplitNode = {
        kind: "split",
        id: "s-floor",
        axis: "horizontal",
        ratio: 0.01, // far below body floor 150 / 1000 = 0.15
        first: leaf("A"),
        second: leaf("B"),
      };
      const probe = mountProbe({
        layout,
        tiles: [{ id: "A", title: "A", minBBoxPx: { widthPx: 150 } }, { id: "B", title: "B" }],
        config: { ...config, resizeFloor: "body" },
        interaction: ON,
      });
      const separator = probe.container.querySelector<HTMLElement>('[role="separator"]')!;
      act((): void => {
        fireEvent.keyDown(separator, { code: "ArrowRight", key: "ArrowRight" });
      });
      const afterGrow = findSplitById(probe.layout(), "s-floor")!.ratio;
      expect(afterGrow).toBeCloseTo(0.17, 4);
      probe.unmount();
      floorClampedNudges += 1;
    }

    expect(capClampedNudges).toBeGreaterThanOrEqual(30);
    expect(floorClampedNudges).toBeGreaterThanOrEqual(6);
  });
});

describe("H-C3: mid-drag lift snapshot & rest-time memo/subscribe/version coherence", () => {
  it("keeps nextDragHitSession intact on mid-drag maxBBoxPx updates and rebuilds with fresh caps on external layout/size/config change", () => {
    const layout = threePaneCapDragLayout();
    const config: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 40 };
    const caps = resolveInteractionCapabilities(ON);
    const baseInputs: DragHitInputs = {
      layout,
      config,
      tiles: [
        { id: "A", minBBoxPx: { widthPx: 350 } },
        { id: "B", maxBBoxPx: { widthPx: 200 } },
        { id: "C", minBBoxPx: { widthPx: 350 } },
      ],
      width: 1000,
      height: 600,
      basis: "base",
      preview: "snap",
      geometry: caps.dropHitZoneGeometry,
      gated: collectStaticGatedLeafIds(layout),
      grouping: true,
      groupOnDrop: true,
      footprints: new Map(),
      foldOrder: [],
    };
    let measures = 0;
    const measure = () => {
      measures += 1;
      return {};
    };

    const initial: DragHitSession | null = nextDragHitSession(null, baseInputs, "A", undefined, measure);
    expect(initial).not.toBeNull();
    expect(measures).toBe(1);
    expect(initial!.tiles?.get("B")?.maxBBoxPx?.widthPx).toBe(200);

    // Changing only tile.maxBBoxPx mid-drag MUST NOT rebuild the hit session!
    const mutatedInputs: DragHitInputs = {
      ...baseInputs,
      tiles: [
        { id: "A", minBBoxPx: { widthPx: 350 } },
        { id: "B", maxBBoxPx: { widthPx: 900 } },
        { id: "C", minBBoxPx: { widthPx: 350 } },
      ],
    };
    const duringDrag = nextDragHitSession(initial, mutatedInputs, "A", undefined, measure);
    expect(duringDrag).toBe(initial);
    expect(duringDrag!.tiles?.get("B")?.maxBBoxPx?.widthPx).toBe(200);
    expect(measures).toBe(1);

    // External viewport / config / layout changes DO rebuild and capture fresh maxBBoxPx snapshot!
    const rebuiltSize = nextDragHitSession(initial, { ...mutatedInputs, width: 1100 }, "A", undefined, measure);
    expect(rebuiltSize).not.toBe(initial);
    expect(rebuiltSize!.tiles?.get("B")?.maxBBoxPx?.widthPx).toBe(900);

    const rebuiltConfig = nextDragHitSession(
      initial,
      { ...mutatedInputs, config: { ...config, gapPx: 8 } },
      "A",
      undefined,
      measure,
    );
    expect(rebuiltConfig).not.toBe(initial);
    expect(rebuiltConfig!.tiles?.get("B")?.maxBBoxPx?.widthPx).toBe(900);

    const rebuiltLayout = nextDragHitSession(
      initial,
      { ...mutatedInputs, layout: { ...layout, ratio: 0.4 } },
      "A",
      undefined,
      measure,
    );
    expect(rebuiltLayout).not.toBe(initial);
    expect(rebuiltLayout!.tiles?.get("B")?.maxBBoxPx?.widthPx).toBe(900);
  });

  it("freezes lift-time maxBBoxPx across >= 20 mid-drag mutations per preview mode (indicator & snap), keeps shown === landed, and applies new cap after settle", async () => {
    const config: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 40 };
    const mutationsByMode: Record<"indicator" | "snap", number> = { indicator: 0, snap: 0 };

    // Run 4 drags per preview mode (8 drags total), with 6 mid-drag cap mutations per drag = 24 mutations per mode (>= 20 each)!
    for (const preview of ["indicator", "snap"] as const) {
      for (let run = 0; run < 4; run += 1) {
        const layout = threePaneCapDragLayout();
        const liftTiles: TilingTile[] = [
          { id: "A", title: "A", minBBoxPx: { widthPx: 350 } },
          { id: "B", title: "B", maxBBoxPx: { widthPx: 200 } },
          { id: "C", title: "C", minBBoxPx: { widthPx: 350 } },
        ];
        const postDropTiles: TilingTile[] = [
          { id: "A", title: "A", minBBoxPx: { widthPx: 350 } },
          { id: "B", title: "B" }, // B cap removed mid-drag!
          { id: "C", title: "C", minBBoxPx: { widthPx: 350 } },
        ];

        const probe = mountProbe({
          layout,
          tiles: liftTiles,
          config,
          interaction: ON,
          focused: "A",
          props: { paneIdentity: "stable", dragPreview: preview, heldLook: "none" },
        });
        setThreePaneCapGeometry();

        await act(async (): Promise<void> => {
          pointer(probe.header("A"), "pointerdown", 200, 12, { pointerType: "mouse" });
          await wait(4);
        });
        await act(async (): Promise<void> => {
          pointer(window, "pointermove", 240, 60, { pointerType: "mouse" });
          await wait(25);
        });
        // Wait for the lift frame to commit (freezing liftTiles in DragHitSession) before mid-drag mutations,
        // keeping the test deterministic under heavy parallel CPU load.
        for (let spin = 0; spin < 20 && probe.container.querySelector("[data-hpt-drag-held]") == null; spin += 1) {
          await act(async (): Promise<void> => {
            await wait(10);
          });
        }
        expect(probe.container.querySelector("[data-hpt-drag-held]")).not.toBeNull();

        // Drag A to right edge of C (x: 985, y: 450), mutating B's maxBBoxPx 6 times mid-drag,
        // ending with B uncapped (postDropTiles).
        const dest = { x: 985, y: 450 };
        const frames = 6;
        for (let frame = 1; frame <= frames; frame += 1) {
          const t = frame / frames;
          const x = Math.round(240 + (dest.x - 240) * t);
          const y = Math.round(60 + (dest.y - 60) * t);
          const nextTiles: TilingTile[] =
            frame === frames
              ? postDropTiles
              : [
                  { id: "A", title: "A", minBBoxPx: { widthPx: 350 } },
                  { id: "B", title: "B", maxBBoxPx: { widthPx: 250 + frame * 100 } },
                  { id: "C", title: "C", minBBoxPx: { widthPx: 350 } },
                ];
          probe.setTiles(nextTiles);
          mutationsByMode[preview] += 1;
          await act(async (): Promise<void> => {
            pointer(window, "pointermove", x, y, { pointerType: "mouse" });
            await wait(frame === frames ? 30 : 2);
          });
        }
        for (
          let spin = 0;
          spin < 20 &&
          probe.container.querySelector("[data-hpt-drag-held]")?.getAttribute("data-hpt-drag-held") !== "beside:C:right";
          spin += 1
        ) {
          await act(async (): Promise<void> => {
            await wait(10);
          });
        }

        // Hold must remain intact on beside:C:right!
        const heldBeforeRelease =
          probe.container.querySelector("[data-hpt-drag-held]")?.getAttribute("data-hpt-drag-held") ?? null;
        expect(heldBeforeRelease).toBe("beside:C:right");

        await act(async (): Promise<void> => {
          pointer(window, "pointerup", dest.x, dest.y, { pointerType: "mouse" });
          await wait(25);
        });
        for (let spin = 0; spin < 20 && probe.layout() === layout; spin += 1) {
          await act(async (): Promise<void> => {
            await wait(10);
          });
        }

        // Under lift-frozen tiles (B.maxBBoxPx = 200), inserting A right of C already fits at bottom.ratio === 0.5
        // (B = 200, C+A = 800 >= 700), so shown === landed keeps bottom.ratio === 0.5!
        // Reading live postDropTiles (uncapped B) in deriveDropCommit would have written bottom.ratio === 0.3!
        const committedLayout = probe.layout();
        expect(findSplitById(committedLayout, "bottom")?.ratio).toBeCloseTo(0.5, 4);

        // After settle, the rendered separator immediately reflects the NEW uncapped B (50% instead of 20%)!
        const separators = [...probe.container.querySelectorAll<HTMLElement>('[role="separator"]')];
        const bottomSep = separators.find((el) => el.getAttribute("aria-label") === "resize split bottom");
        expect(bottomSep).toBeDefined();
        expect(Number(bottomSep!.getAttribute("aria-valuenow"))).toBe(50);

        probe.unmount();
      }
    }

    expect(mutationsByMode.indicator).toBeGreaterThanOrEqual(20);
    expect(mutationsByMode.snap).toBeGreaterThanOrEqual(20);
  }, 45_000);

  it("tells once per active-layout maxBBoxPx edit (updating drawn geometry, folds, canToggleCollapse) with 0 onLayoutChange, and emits 0 tells on no-ops and inactive workspaces", () => {
    const config: TilingLayoutConfig = {
      gapPx: 0,
      handleSizePx: 0,
      minPaneSizePx: 80,
      collapsedExtentPx: 28,
      resizeFloor: "body",
      fold: { minPanePx: 140, spineSizePx: 36 },
    };
    // Layout with:
    // - root vertical split (ratio 0.5):
    //   - first: tab group [G1 (active), G2 (hidden)]
    //   - second: horizontal split "inner" (ratio 0.01 — intentionally below floor so if rest-time
    //     normalize ever ran on a maxBBoxPx change, it WOULD rewrite 0.01 and fire onLayoutChange!)
    //     of collapsed leaf P and leaf Q.
    const layout: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "vertical",
      ratio: 0.5,
      first: {
        kind: "group",
        id: "grp",
        activeMemberId: "G1",
        members: [leaf("G1"), leaf("G2")],
      } satisfies TilingGroupNode,
      second: {
        kind: "split",
        id: "inner",
        axis: "horizontal",
        ratio: 0.01,
        first: leaf("P"),
        second: leaf("Q"),
      },
    };
    const sample = (current: TilingLayoutNode): ReadonlyArray<TilingCommand> =>
      allLeafIds(current).map((leafId): TilingCommand => ({ kind: "toggle-collapse", leafId }));

    const probe = mountProbe({
      layout,
      tiles: [
        { id: "G1", title: "G1", maxBBoxPx: { heightPx: 140 } },
        { id: "G2", title: "G2", maxBBoxPx: { heightPx: 160 } },
        { id: "P", title: "P" },
        { id: "Q", title: "Q" },
      ],
      config,
      interaction: ON,
      focused: "G1",
      sample,
    });

    // Zero onLayoutChange calls even on mount!
    expect(probe.events().filter((e) => e.kind === "layout").length).toBe(0);
    let activeMutations = 0;
    let noopMutations = 0;

    // 1. >= 25 rest-time active-layout maxBBoxPx mutations (including hidden tab-group member G2!).
    for (let i = 0; i < 28; i += 1) {
      const beforeVersion = probe.handle().version();
      const beforeTells = probe.tells().length;
      const g1Cap = 140 + (i % 4) * 10;
      const g2Cap = 150 + i * 5; // hidden group member changes every iteration, raising group max!

      probe.setTiles([
        { id: "G1", title: "G1", maxBBoxPx: { heightPx: g1Cap } },
        { id: "G2", title: "G2", maxBBoxPx: { heightPx: g2Cap } },
        { id: "P", title: "P" },
        { id: "Q", title: "Q" },
      ]);

      expect(probe.handle().version()).toBe(beforeVersion + 1);
      expect(probe.tells().length).toBe(beforeTells + 1);
      expect(probe.args("P")?.canToggleCollapse).toBe(
        probe.handle().canRun({ kind: "toggle-collapse", leafId: "P" }),
      );

      // Drawn separator reflects updated Math.max(g1Cap, g2Cap) / 600 immediately!
      const expectedGroupCap = Math.min(300, Math.max(g1Cap, g2Cap));
      const rootSep = [...probe.container.querySelectorAll<HTMLElement>('[role="separator"]')].find(
        (el) => el.getAttribute("aria-label") === "resize split root",
      );
      expect(rootSep).toBeDefined();
      expect(Number(rootSep!.getAttribute("aria-valuenow"))).toBe(Math.round((expectedGroupCap / CONTAINER.height) * 100));
      activeMutations += 1;
    }

    // 2. >= 20 fresh-equal / invalid-flip / unrelated-field no-ops: 0 tells, 0 version bumps!
    const invalidCycle: ReadonlyArray<number | undefined> = [
      undefined,
      0,
      -1,
      -50,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];
    // First settle to a clean known state (Q uncapped) before counting no-ops.
    probe.setTiles([
      { id: "G1", title: "G1", maxBBoxPx: { heightPx: 180 } },
      { id: "G2", title: "G2", maxBBoxPx: { heightPx: 200 } },
      { id: "P", title: "P" },
      { id: "Q", title: "Q" },
    ]);
    for (let i = 0; i < 24; i += 1) {
      const beforeVersion = probe.handle().version();
      const beforeTells = probe.tells().length;
      const bad = invalidCycle[i % invalidCycle.length];
      probe.setTiles([
        { id: "G1", title: `G1-v${i}`, description: `desc-${i}`, maxBBoxPx: { heightPx: 180, widthPx: bad } },
        { id: "G2", title: "G2", rows: [`row-${i}`], maxBBoxPx: { heightPx: 200 } },
        { id: "P", title: "P", maxBBoxPx: { widthPx: bad, heightPx: bad } },
        { id: "Q", title: "Q", maxBBoxPx: bad === undefined ? undefined : { widthPx: bad } },
      ]);
      expect(probe.handle().version()).toBe(beforeVersion);
      expect(probe.tells().length).toBe(beforeTells);
      noopMutations += 1;
    }

    // ZERO onLayoutChange calls throughout all rest-time maxBBoxPx edits!
    expect(probe.events().filter((e) => e.kind === "layout").length).toBe(0);
    probe.unmount();

    // 3. >= 20 inactive-workspace tile maxBBoxPx mutations in workspace-set mode: 0 tells, 0 onWorkspacesChange!
    const handleRef = React.createRef<TilingCommandHandle>();
    let workspaceChanges = 0;
    const workspaces: TilingWorkspaceSet = {
      activeId: "ws-main",
      workspaces: [
        {
          id: "ws-main",
          name: "Main",
          layout: {
            kind: "split",
            id: "ws-split-1",
            axis: "horizontal",
            ratio: 0.5,
            first: leaf("W1"),
            second: leaf("W2"),
          },
        },
        {
          id: "ws-other",
          name: "Other",
          layout: {
            kind: "split",
            id: "ws-split-2",
            axis: "horizontal",
            ratio: 0.5,
            first: leaf("W3"),
            second: leaf("W4"),
          },
        },
      ],
    };

    const wsTiles = (w1Cap: number | undefined, w3Cap: number | undefined): TilingTile[] => [
      { id: "W1", title: "W1", ...(w1Cap != null ? { maxBBoxPx: { widthPx: w1Cap } } : {}) },
      { id: "W2", title: "W2" },
      { id: "W3", title: "W3", ...(w3Cap != null ? { maxBBoxPx: { widthPx: w3Cap } } : {}) },
      { id: "W4", title: "W4" },
    ];

    const renderWs = (tilesProp: TilingTile[]) => (
      <TilingRenderer
        ref={handleRef}
        workspaces={workspaces}
        onWorkspacesChange={(): void => {
          workspaceChanges += 1;
        }}
        tiles={tilesProp}
        config={{ gapPx: 0, handleSizePx: 0, minPaneSizePx: 60 }}
        interaction={ON}
      />
    );

    const rendered = render(renderWs(wsTiles(220, 180)));
    let wsTells = 0;
    const unsub = handleRef.current!.subscribe((): void => {
      wsTells += 1;
    });

    let inactiveMutations = 0;
    for (let i = 0; i < 24; i += 1) {
      const beforeVer = handleRef.current!.version();
      const beforeTells = wsTells;
      // Mutate ONLY inactive-workspace tile W3's maxBBoxPx!
      act((): void => {
        rendered.rerender(renderWs(wsTiles(220, 150 + i * 25)));
      });
      expect(handleRef.current!.version()).toBe(beforeVer);
      expect(wsTells).toBe(beforeTells);
      inactiveMutations += 1;
    }

    // Mutating active-workspace tile W1 DOES tell once with 0 onWorkspacesChange!
    const beforeActiveVer = handleRef.current!.version();
    const beforeActiveTells = wsTells;
    act((): void => {
      rendered.rerender(renderWs(wsTiles(310, 400)));
    });
    expect(handleRef.current!.version()).toBe(beforeActiveVer + 1);
    expect(wsTells).toBe(beforeActiveTells + 1);
    expect(workspaceChanges).toBe(0);

    unsub();
    rendered.unmount();

    expect(activeMutations).toBeGreaterThanOrEqual(25);
    expect(noopMutations).toBeGreaterThanOrEqual(20);
    expect(inactiveMutations).toBeGreaterThanOrEqual(20);
  });
});
