import { describe, expect, it, jest } from "@jest/globals";
import {
  canRunFitToContent,
  createFitSlotState,
  firstShortLeafId,
  fitStep,
  flushFitSlot,
  isFitDragLive,
  isFitGateOpen,
  queueFitRequest,
  queueResetForFit,
  resolveFitCommit,
  switchFitWorkspace,
  type FitCommitDecision,
  type FitFlushResult,
  type FitGate,
  type FitSlotState,
  type FitStepAction,
  type FitStepResult,
} from "../engine/fit-step";
import {
  fitLayoutForAxes,
  fitLayoutToContent,
  type TilingFitAxes,
  type TilingFitToContent,
  type TilingFitToContentWithAxes,
} from "../engine/fit-layout";
import {
  axesHasRoom,
  axesIncludesDimension,
  axesIncludesSplitAxis,
  maskNaturalForAxes,
  resolveFitAxes,
} from "../engine/fit-layout/helpers";
import { resolveFoldLayout } from "../engine/fold-layout";
import { formatPaneShortLabel } from "../engine/pane-short";
import type {
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneFit,
  TilingSplitNode,
} from "../engine/types";

const OPEN_GATE: FitGate = {
  measured: true,
  paneDrag: false,
  springLoadRearming: false,
  dividerDrag: false,
  settled: true,
};

const leaf = (
  id: string,
  tileId: string,
  extra: Partial<TilingLeafNode> = {},
): TilingLeafNode => ({
  kind: "leaf",
  id,
  tileId,
  ...extra,
});

const split = (
  id: string,
  axis: "horizontal" | "vertical",
  first: TilingLayoutNode,
  second: TilingLayoutNode,
  ratio = 0.5,
  extra: Partial<TilingSplitNode> = {},
): TilingSplitNode => ({
  kind: "split",
  id,
  axis,
  ratio,
  first,
  second,
  ...extra,
});

const group = (
  id: string,
  members: ReadonlyArray<TilingLeafNode>,
  activeMemberId: string,
  extra: Partial<TilingGroupNode> = {},
): TilingGroupNode => ({
  kind: "group",
  id,
  members,
  activeMemberId,
  ...extra,
});

const near = (actual: number, expected: number, eps = 1e-5): void => {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(eps);
};

function collectSplitsById(
  node: TilingLayoutNode,
  out = new Map<string, TilingSplitNode>(),
): Map<string, TilingSplitNode> {
  if (node.kind === "split") {
    out.set(node.id, node);
    collectSplitsById(node.first, out);
    collectSplitsById(node.second, out);
  }
  return out;
}

function board480(): TilingLayoutNode {
  return split(
    "s-root",
    "vertical",
    leaf("l-top", "top", { minBBoxPx: { heightPx: 40 } }),
    split(
      "s-a",
      "vertical",
      leaf("l-summary", "summary", { minBBoxPx: { heightPx: 150 } }),
      split(
        "s-b",
        "vertical",
        split(
          "s-mid",
          "horizontal",
          split(
            "s-left",
            "vertical",
            leaf("l-list-a", "list-a", { minBBoxPx: { heightPx: 84 } }),
            leaf("l-list-b", "list-b", { minBBoxPx: { heightPx: 84 } }),
            0.5,
          ),
          split(
            "s-right",
            "vertical",
            leaf("l-chart", "chart", { minBBoxPx: { heightPx: 150 } }),
            leaf("l-next", "next", { minBBoxPx: { heightPx: 70 } }),
            0.5,
          ),
          0.5495,
        ),
        leaf("l-tail", "tail", { minBBoxPx: { heightPx: 70 } }),
        0.5,
      ),
      0.5,
    ),
    0.5,
  );
}

describe("fitStep pure gate state machine", () => {
  it("matches the complete 128-state truth table across asked x has x 32 FitGate combinations", () => {
    let runCount = 0;
    let holdCount = 0;
    let idleCount = 0;

    for (const asked of [false, true]) {
      for (const has of [false, true]) {
        for (const measured of [false, true]) {
          for (const paneDrag of [false, true]) {
            for (const springLoadRearming of [false, true]) {
              for (const dividerDrag of [false, true]) {
                for (const settled of [false, true]) {
                  const gate: FitGate = {
                    measured,
                    paneDrag,
                    springLoadRearming,
                    dividerDrag,
                    settled,
                  };
                  const dragLive: boolean = paneDrag || springLoadRearming || dividerDrag;
                  expect(isFitDragLive(gate)).toBe(dragLive);

                  const gateOpen: boolean = measured && !dragLive && settled;
                  expect(isFitGateOpen(gate)).toBe(gateOpen);

                  const step: FitStepResult = fitStep(asked, gate, has);
                  let expectedAction: FitStepAction;
                  if (!asked || !has) {
                    expectedAction = "idle";
                    idleCount++;
                  } else if (gateOpen) {
                    expectedAction = "run";
                    runCount++;
                  } else {
                    expectedAction = "hold";
                    holdCount++;
                  }

                  expect(step).toEqual({
                    action: expectedAction,
                    held: expectedAction === "hold",
                    shouldRun: expectedAction === "run",
                  });
                }
              }
            }
          }
        }
      }
    }

    expect(runCount).toBe(1);
    expect(holdCount).toBe(31);
    expect(idleCount).toBe(96);
  });

  it("holds a requested fit for every individual gate blocker and runs only once all clear", () => {
    const blockers: ReadonlyArray<readonly [string, FitGate]> = [
      ["!measured", { ...OPEN_GATE, measured: false }],
      ["paneDrag", { ...OPEN_GATE, paneDrag: true }],
      ["springLoadRearming", { ...OPEN_GATE, springLoadRearming: true }],
      ["dividerDrag", { ...OPEN_GATE, dividerDrag: true }],
      ["!settled", { ...OPEN_GATE, settled: false }],
    ];

    for (const [_label, blockedGate] of blockers) {
      expect(fitStep(true, blockedGate, true)).toEqual({
        action: "hold",
        held: true,
        shouldRun: false,
      });
    }

    expect(fitStep(true, OPEN_GATE, true)).toEqual({
      action: "run",
      held: false,
      shouldRun: true,
    });
  });
});

describe("single-slot coalescing, workspace switch, reset+fit composition, and identity no-op", () => {
  const initialTree: TilingLayoutNode = split("s-root", "vertical", leaf("l-a", "a"), leaf("l-b", "b"), 0.5);
  const resetTree: TilingLayoutNode = split("s-root", "vertical", leaf("l-a", "a"), leaf("l-b", "b"), 0.25);
  const fittedTree: TilingLayoutNode = split("s-root", "vertical", leaf("l-a", "a"), leaf("l-b", "b"), 0.4);
  const sampleShort: TilingPaneFit = {
    code: "fit",
    pane: "a",
    dimension: "height",
    needs: 80,
    gets: 60,
  };

  it("holds at most one pending fit across repeated requests while gated and fires once on open", () => {
    const runFit = jest.fn((_layout: TilingLayoutNode) => ({ layout: fittedTree, short: null as TilingPaneFit | null }));
    let slot: FitSlotState = createFitSlotState("ws-main");

    // Repeated requests while unmeasured coalesce into a single held slot.
    slot = queueFitRequest(slot, true);
    const afterFirstHold = slot;
    slot = queueFitRequest(slot, true);
    slot = queueFitRequest(slot, true);
    expect(slot).toBe(afterFirstHold);
    expect(slot.held).toBe(true);

    // Still held while dragging, spring-load rearming, divider dragging, or unsettled.
    for (const gate of [
      { ...OPEN_GATE, measured: false },
      { ...OPEN_GATE, paneDrag: true },
      { ...OPEN_GATE, springLoadRearming: true },
      { ...OPEN_GATE, dividerDrag: true },
      { ...OPEN_GATE, settled: false },
    ]) {
      const gated: FitFlushResult = flushFitSlot(slot, initialTree, gate, true, runFit);
      expect(gated.commit).toBe(false);
      expect(gated.ranFit).toBe(false);
      expect(gated.state.held).toBe(true);
      slot = gated.state;
    }
    expect(runFit).not.toHaveBeenCalled();

    // Once open, runs exactly once and clears the slot.
    const opened: FitFlushResult = flushFitSlot(slot, initialTree, OPEN_GATE, true, runFit);
    expect(runFit).toHaveBeenCalledTimes(1);
    expect(runFit).toHaveBeenCalledWith(initialTree);
    expect(opened.commit).toBe(true);
    expect(opened.ranFit).toBe(true);
    expect(opened.layout).toBe(fittedTree);
    expect(opened.state.held).toBe(false);

    // Subsequent flush is a clean no-op.
    const idle: FitFlushResult = flushFitSlot(opened.state, fittedTree, OPEN_GATE, true, runFit);
    expect(runFit).toHaveBeenCalledTimes(1);
    expect(idle.commit).toBe(false);
    expect(idle.ranFit).toBe(false);
  });

  it("drops a held fit cleanly when fitToContent is removed (has becomes false)", () => {
    const runFit = jest.fn((_layout: TilingLayoutNode) => ({ layout: fittedTree, short: null as TilingPaneFit | null }));
    let slot: FitSlotState = createFitSlotState("ws-main");
    slot = queueFitRequest(slot, true);
    expect(slot.held).toBe(true);

    const dropped = flushFitSlot(slot, initialTree, OPEN_GATE, false, runFit);
    expect(runFit).not.toHaveBeenCalled();
    expect(dropped.commit).toBe(false);
    expect(dropped.state.held).toBe(false);

    const noProvider = queueFitRequest(slot, false);
    expect(noProvider.held).toBe(false);
    expect(queueFitRequest(noProvider, false)).toBe(noProvider);
  });

  it("clears the held slot and any pending reset on workspace switch, while same-workspace switch is a no-op", () => {
    const runFit = jest.fn((_layout: TilingLayoutNode) => ({ layout: fittedTree, short: null as TilingPaneFit | null }));
    let slot: FitSlotState = createFitSlotState("ws-1");
    slot = queueResetForFit(slot, resetTree);
    slot = queueFitRequest(slot, true);
    expect(slot.held).toBe(true);
    expect(slot.pendingReset).toBe(resetTree);

    // Switching to the same workspace keeps state by reference.
    expect(switchFitWorkspace(slot, "ws-1")).toBe(slot);

    // Switching to another workspace clears both held fit and pending reset.
    const switched = switchFitWorkspace(slot, "ws-2");
    expect(switched).toEqual({ held: false, workspaceId: "ws-2", pendingReset: null });

    // Opening the gate on ws-2 does not fire ws-1's stale fit.
    const flushed = flushFitSlot(switched, initialTree, OPEN_GATE, true, runFit);
    expect(runFit).not.toHaveBeenCalled();
    expect(flushed.commit).toBe(false);
    expect(flushed.ranFit).toBe(false);
  });

  it("clears a reset + fit buffered behind a closed gate on workspace switch", () => {
    const runFit = jest.fn((_layout: TilingLayoutNode) => ({ layout: fittedTree, short: null as TilingPaneFit | null }));
    let slot: FitSlotState = createFitSlotState("ws-1");
    slot = queueResetForFit(slot, resetTree);
    slot = queueFitRequest(slot, true);
    slot = flushFitSlot(slot, initialTree, { ...OPEN_GATE, paneDrag: true }, true, runFit).state;
    expect(slot).toEqual({ held: true, workspaceId: "ws-1", pendingReset: resetTree });

    const switched = switchFitWorkspace(slot, "ws-2");
    expect(switched).toEqual({ held: false, workspaceId: "ws-2", pendingReset: null });

    // Neither ws-1's reset nor its fit reaches ws-2 once the gate opens.
    const flushed = flushFitSlot(switched, initialTree, OPEN_GATE, true, runFit);
    expect(runFit).not.toHaveBeenCalled();
    expect(flushed.commit).toBe(false);
    expect(flushed.layout).toBe(initialTree);
  });

  it("composes same-tick reset + fit into a single commit against the post-reset layout", () => {
    const runFit = jest.fn((_layout: TilingLayoutNode) => ({
      layout: fittedTree,
      short: sampleShort,
    }));
    let slot: FitSlotState = createFitSlotState("ws-main");
    slot = queueResetForFit(slot, resetTree);
    slot = queueFitRequest(slot, true);

    const flushed = flushFitSlot(slot, initialTree, OPEN_GATE, true, runFit);
    expect(runFit).toHaveBeenCalledTimes(1);
    expect(runFit).toHaveBeenCalledWith(resetTree);
    expect(flushed.commit).toBe(true);
    expect(flushed.ranFit).toBe(true);
    expect(flushed.layout).toBe(fittedTree);
    expect(flushed.short).toEqual(sampleShort);
    expect(flushed.state.held).toBe(false);
    expect(flushed.state.pendingReset).toBeNull();
  });

  it("commits the reset once and reports the fit's short when same-tick fit returns the reset tree unchanged", () => {
    const runFit = jest.fn((layout: TilingLayoutNode) => ({
      layout,
      short: sampleShort,
    }));
    let slot: FitSlotState = createFitSlotState("ws-main");
    slot = queueResetForFit(slot, resetTree);
    slot = queueFitRequest(slot, true);

    const flushed = flushFitSlot(slot, initialTree, OPEN_GATE, true, runFit);
    expect(runFit).toHaveBeenCalledTimes(1);
    expect(runFit).toHaveBeenCalledWith(resetTree);
    expect(flushed.commit).toBe(true);
    expect(flushed.layout).toBe(resetTree);
    expect(flushed.short).toEqual(sampleShort);
  });

  it("stays silent when reset + fit ends at the current layout by reference, even with a non-null short", () => {
    // The reset layout is already the current one, and the fit leaves it unchanged.
    const keepsLayout = jest.fn((layout: TilingLayoutNode) => ({ layout, short: sampleShort }));
    const sameReset = queueFitRequest(queueResetForFit(createFitSlotState("ws-main"), initialTree), true);
    const unchanged = flushFitSlot(sameReset, initialTree, OPEN_GATE, true, keepsLayout);
    expect(unchanged.ranFit).toBe(true);
    expect(unchanged.commit).toBe(false);
    expect(unchanged.layout).toBe(initialTree);
    expect(unchanged.short).toBeNull();
    expect(unchanged.state).toEqual(createFitSlotState("ws-main"));

    // The fit leads from a different reset layout back to the current one.
    const backToCurrent = jest.fn((_layout: TilingLayoutNode) => ({ layout: initialTree, short: sampleShort }));
    const otherReset = queueFitRequest(queueResetForFit(createFitSlotState("ws-main"), resetTree), true);
    const returned = flushFitSlot(otherReset, initialTree, OPEN_GATE, true, backToCurrent);
    expect(backToCurrent).toHaveBeenCalledWith(resetTree);
    expect(returned.commit).toBe(false);
    expect(returned.layout).toBe(initialTree);
    expect(returned.short).toBeNull();
  });

  it("buffers same-tick reset + fit behind every closed gate and commits once when it opens", () => {
    const runFit = jest.fn((_layout: TilingLayoutNode) => ({ layout: fittedTree, short: sampleShort }));
    let slot: FitSlotState = createFitSlotState("ws-main");
    slot = queueResetForFit(slot, resetTree);
    slot = queueFitRequest(slot, true);

    let commits = 0;
    for (const gate of [
      { ...OPEN_GATE, measured: false },
      { ...OPEN_GATE, paneDrag: true },
      { ...OPEN_GATE, springLoadRearming: true },
      { ...OPEN_GATE, dividerDrag: true },
      { ...OPEN_GATE, settled: false },
    ]) {
      const whileGated = flushFitSlot(slot, initialTree, gate, true, runFit);
      expect(whileGated).toEqual({
        state: { held: true, workspaceId: "ws-main", pendingReset: resetTree },
        commit: false,
        layout: initialTree,
        short: null,
        ranFit: false,
      });
      expect(whileGated.state.pendingReset).toBe(resetTree);
      commits += whileGated.commit ? 1 : 0;
      slot = whileGated.state;
    }
    expect(runFit).not.toHaveBeenCalled();

    const opened = flushFitSlot(slot, initialTree, OPEN_GATE, true, runFit);
    commits += opened.commit ? 1 : 0;
    expect(runFit).toHaveBeenCalledTimes(1);
    expect(runFit).toHaveBeenCalledWith(resetTree);
    expect(opened.layout).toBe(fittedTree);
    expect(opened.short).toEqual(sampleShort);
    expect(opened.state).toEqual(createFitSlotState("ws-main"));

    const idle = flushFitSlot(opened.state, fittedTree, OPEN_GATE, true, runFit);
    commits += idle.commit ? 1 : 0;
    expect(commits).toBe(1);
    expect(runFit).toHaveBeenCalledTimes(1);
  });

  it("commits a buffered reset on its own when fitToContent is removed while the gate is closed", () => {
    const runFit = jest.fn((_layout: TilingLayoutNode) => ({ layout: fittedTree, short: null as TilingPaneFit | null }));
    const closed: FitGate = { ...OPEN_GATE, measured: false };
    let slot: FitSlotState = createFitSlotState("ws-main");
    slot = queueResetForFit(slot, resetTree);
    slot = queueFitRequest(slot, true);
    slot = flushFitSlot(slot, initialTree, closed, true, runFit).state;
    expect(slot.held).toBe(true);
    expect(slot.pendingReset).toBe(resetTree);

    const dropped = flushFitSlot(slot, initialTree, closed, false, runFit);
    expect(runFit).not.toHaveBeenCalled();
    expect(dropped.commit).toBe(true);
    expect(dropped.layout).toBe(resetTree);
    expect(dropped.short).toBeNull();
    expect(dropped.ranFit).toBe(false);
    expect(dropped.state).toEqual(createFitSlotState("ws-main"));
  });

  it("commits a standalone reset immediately behind a closed gate, and nothing when it is the current layout", () => {
    const runFit = jest.fn((_layout: TilingLayoutNode) => ({ layout: fittedTree, short: null as TilingPaneFit | null }));
    const closed: FitGate = { ...OPEN_GATE, dividerDrag: true };

    const reset = flushFitSlot(queueResetForFit(createFitSlotState("ws-main"), resetTree), initialTree, closed, true, runFit);
    expect(reset.commit).toBe(true);
    expect(reset.layout).toBe(resetTree);
    expect(reset.short).toBeNull();
    expect(reset.state).toEqual(createFitSlotState("ws-main"));

    const same = flushFitSlot(queueResetForFit(createFitSlotState("ws-main"), initialTree), initialTree, closed, true, runFit);
    expect(same.commit).toBe(false);
    expect(same.layout).toBe(initialTree);
    expect(same.state.pendingReset).toBeNull();
    expect(runFit).not.toHaveBeenCalled();
  });

  it("discards a pre-reset held fit on a bare reset and commits only the reset", () => {
    const runFit = jest.fn((_layout: TilingLayoutNode) => ({ layout: fittedTree, short: null as TilingPaneFit | null }));
    let slot: FitSlotState = createFitSlotState("ws-main");
    slot = queueFitRequest(slot, true);
    slot = queueResetForFit(slot, resetTree);

    const flushed = flushFitSlot(slot, initialTree, OPEN_GATE, true, runFit);
    expect(runFit).not.toHaveBeenCalled();
    expect(flushed.commit).toBe(true);
    expect(flushed.layout).toBe(resetTree);
    expect(flushed.short).toBeNull();
    expect(flushed.state.held).toBe(false);
  });

  it("evaluates canRunFitToContent strictly from `has` without reading measured or invoking callbacks", () => {
    expect(canRunFitToContent(true)).toBe(true);
    expect(canRunFitToContent(false)).toBe(false);
  });

  it("treats result.layout === currentLayout as a silent no-op even when short is non-null", () => {
    const noop: FitCommitDecision = resolveFitCommit(initialTree, {
      layout: initialTree,
      short: sampleShort,
    });
    expect(noop).toEqual({
      commit: false,
      layout: initialTree,
      short: null,
    });

    const changed: FitCommitDecision = resolveFitCommit(initialTree, {
      layout: fittedTree,
      short: sampleShort,
    });
    expect(changed).toEqual({
      commit: true,
      layout: fittedTree,
      short: sampleShort,
    });

    const runFit = jest.fn(() => ({ layout: initialTree, short: sampleShort }));
    const slot = queueFitRequest(createFitSlotState("ws-main"), true);
    const flushed = flushFitSlot(slot, initialTree, OPEN_GATE, true, runFit);
    expect(flushed.ranFit).toBe(true);
    expect(flushed.commit).toBe(false);
    expect(flushed.layout).toBe(initialTree);
    expect(flushed.short).toBeNull();
  });

  it("finds firstShortLeafId in tree reading order across leaves, splits, and tab groups", () => {
    const grouped = split(
      "s-root",
      "horizontal",
      group("g-1", [leaf("l-g1", "dup"), leaf("l-g2", "dup")], "l-g2"),
      leaf("l-right", "other"),
      0.5,
    );
    expect(firstShortLeafId(grouped, { pane: "dup" })).toBe("l-g2");
    expect(firstShortLeafId(grouped, { pane: "other" })).toBe("l-right");
    expect(firstShortLeafId(grouped, { pane: "missing" })).toBeNull();

    const inactiveMatch = group("g-2", [leaf("l-m1", "alpha"), leaf("l-m2", "beta")], "l-m1");
    expect(firstShortLeafId(inactiveMatch, { pane: "beta" })).toBe("l-m2");
  });
});

describe("axes filtering and fit-short-480 exact pin", () => {
  it("handles axis helper predicates across both, vertical, and horizontal", () => {
    expect(resolveFitAxes(undefined)).toBe("both");
    expect(resolveFitAxes("vertical")).toBe("vertical");
    expect(resolveFitAxes("horizontal")).toBe("horizontal");

    expect(axesHasRoom("both", 0, 0)).toBe(false);
    expect(axesHasRoom("both", 0, 100)).toBe(true);
    expect(axesHasRoom("vertical", 400, 0)).toBe(false);
    expect(axesHasRoom("vertical", 0, 400)).toBe(true);
    expect(axesHasRoom("horizontal", 0, 400)).toBe(false);
    expect(axesHasRoom("horizontal", 400, 0)).toBe(true);

    expect(axesIncludesDimension("both", "width")).toBe(true);
    expect(axesIncludesDimension("both", "height")).toBe(true);
    expect(axesIncludesDimension("vertical", "width")).toBe(false);
    expect(axesIncludesDimension("vertical", "height")).toBe(true);
    expect(axesIncludesDimension("horizontal", "width")).toBe(true);
    expect(axesIncludesDimension("horizontal", "height")).toBe(false);

    expect(axesIncludesSplitAxis("both", "horizontal")).toBe(true);
    expect(axesIncludesSplitAxis("both", "vertical")).toBe(true);
    expect(axesIncludesSplitAxis("vertical", "horizontal")).toBe(false);
    expect(axesIncludesSplitAxis("vertical", "vertical")).toBe(true);
    expect(axesIncludesSplitAxis("horizontal", "horizontal")).toBe(true);
    expect(axesIncludesSplitAxis("horizontal", "vertical")).toBe(false);

    expect(maskNaturalForAxes({ width: 250, height: 120 }, "both")).toEqual({ width: 250, height: 120 });
    expect(maskNaturalForAxes({ width: 250, height: 120 }, "vertical")).toEqual({ width: 0, height: 120 });
    expect(maskNaturalForAxes({ width: 250, height: 120 }, "horizontal")).toEqual({ width: 250, height: 0 });
  });

  it("writes only vertical splits under axes: 'vertical' and only horizontal splits under axes: 'horizontal'", () => {
    const tree = split(
      "s-h",
      "horizontal",
      split("s-v-left", "vertical", leaf("l-a", "a"), leaf("l-b", "b"), 0.5),
      split("s-v-right", "vertical", leaf("l-c", "c"), leaf("l-d", "d"), 0.5),
      0.37,
    );
    const config: TilingLayoutConfig = {
      gapPx: 8,
      handleSizePx: 0,
      minPaneSizePx: 40,
      resizeFloor: "body",
    };

    const growsDimsVertical: string[] = [];
    const verticalFit: TilingFitToContentWithAxes = {
      axes: "vertical",
      natural: (tileId) => ({
        width: tileId === "a" || tileId === "b" ? 600 : 120,
        height: tileId === "a" || tileId === "c" ? 120 : 260,
      }),
      grows: (_tileId, dim) => {
        growsDimsVertical.push(dim);
        return true;
      },
    };
    const verticalResult = fitLayoutForAxes(tree, { width: 1000, height: 600 }, config, verticalFit);
    const vSplits = collectSplitsById(verticalResult.layout);
    expect(vSplits.get("s-h")!.ratio).toBe(0.37);
    expect(vSplits.get("s-v-left")!.ratio).not.toBe(0.5);
    expect(vSplits.get("s-v-right")!.ratio).not.toBe(0.5);
    expect(growsDimsVertical.every((d) => d === "height")).toBe(true);

    // Zero height with axes: "vertical" skips fit callbacks entirely.
    const naturalSpy = jest.fn(() => ({ width: 500, height: 200 }));
    const zeroHeight = fitLayoutForAxes(tree, { width: 1000, height: 0 }, config, {
      axes: "vertical",
      natural: naturalSpy,
    });
    expect(zeroHeight.layout).toBe(tree);
    expect(zeroHeight.short).toBeNull();
    expect(naturalSpy).not.toHaveBeenCalled();

    const growsDimsHorizontal: string[] = [];
    const horizontalFit: TilingFitToContentWithAxes = {
      axes: "horizontal",
      natural: (tileId) => ({
        width: tileId === "a" || tileId === "b" ? 650 : 250,
        height: tileId === "a" || tileId === "c" ? 100 : 400,
      }),
      grows: (_tileId, dim) => {
        growsDimsHorizontal.push(dim);
        return true;
      },
    };
    const horizontalResult = fitLayoutForAxes(tree, { width: 1000, height: 600 }, config, horizontalFit);
    const hSplits = collectSplitsById(horizontalResult.layout);
    expect(hSplits.get("s-h")!.ratio).not.toBe(0.37);
    expect(hSplits.get("s-v-left")!.ratio).toBe(0.5);
    expect(hSplits.get("s-v-right")!.ratio).toBe(0.5);
    expect(growsDimsHorizontal.every((d) => d === "width")).toBe(true);

    // Zero width with axes: "horizontal" skips fit callbacks entirely.
    const zeroWidth = fitLayoutForAxes(tree, { width: 0, height: 600 }, config, {
      axes: "horizontal",
      natural: naturalSpy,
    });
    expect(zeroWidth.layout).toBe(tree);
    expect(zeroWidth.short).toBeNull();
    expect(naturalSpy).not.toHaveBeenCalled();

    // axes: "both" matches omitted axes exactly.
    const baseFit: TilingFitToContent = {
      natural: (tileId) => ({
        width: tileId === "a" || tileId === "b" ? 650 : 250,
        height: tileId === "a" || tileId === "c" ? 120 : 260,
      }),
      grows: (_tileId, dim) => dim === "height",
    };
    const bothAxes: TilingFitAxes = "both";
    const omitted = fitLayoutToContent(tree, { width: 1000, height: 600 }, config, baseFit);
    const explicitBoth = fitLayoutForAxes(tree, { width: 1000, height: 600 }, config, {
      ...baseFit,
      axes: bothAxes,
    });
    expect(explicitBoth).toEqual(omitted);
  });

  it("keeps horizontal splits untouched under axes: 'vertical' when folding is enabled", () => {
    const tree = split(
      "s-h",
      "horizontal",
      split("s-v", "vertical", leaf("l-a", "a"), leaf("l-b", "b"), 0.5),
      leaf("l-c", "c"),
      0.41,
    );
    const foldConfig: TilingLayoutConfig = {
      gapPx: 8,
      handleSizePx: 0,
      minPaneSizePx: 60,
      resizeFloor: "body",
      fold: { spineSizePx: 28, minPanePx: 120 },
    };
    const res = fitLayoutForAxes(tree, { width: 900, height: 500 }, foldConfig, {
      axes: "vertical",
      natural: (id) => ({ width: id === "c" ? 700 : 150, height: id === "a" ? 120 : 300 }),
      grows: () => true,
    });
    const byId = collectSplitsById(res.layout);
    expect(byId.get("s-h")!.ratio).toBe(0.41);
    expect(byId.get("s-v")!.ratio).not.toBe(0.5);
  });

  describe.each([
    { mode: "unfolded", folded: false },
    { mode: "folded", folded: true },
  ])("short under single-axis fits ($mode)", ({ folded }) => {
    const config: TilingLayoutConfig = {
      gapPx: 8,
      handleSizePx: 0,
      minPaneSizePx: 20,
      resizeFloor: "body",
      ...(folded ? { fold: { spineSizePx: 20, minPanePx: 20 } } : {}),
    };
    const natural = (): { width: number; height: number } => ({ width: 100, height: 100 });
    const fitShort = (
      tree: TilingLayoutNode,
      size: { readonly width: number; readonly height: number },
      axes: TilingFitAxes,
    ): TilingPaneFit | null => fitLayoutForAxes(tree, size, config, { axes, natural }).short;

    const wide = leaf("l-wide", "wide", { minBBoxPx: { widthPx: 300, heightPx: 40 } });
    const tall = leaf("l-tall", "tall", { minBBoxPx: { widthPx: 40, heightPx: 300 } });

    it("does not report a shortfall on the excluded axis", () => {
      const column = split("s-v", "vertical", wide, leaf("l-b", "b"), 0.5);
      const cramped = { width: 200, height: 600 };
      expect(fitShort(column, cramped, "both")).toMatchObject({ pane: "wide", dimension: "width", needs: 300, gets: 200 });
      expect(fitShort(column, cramped, "vertical")).toBeNull();
      expect(fitShort(column, cramped, "horizontal")).toMatchObject({ pane: "wide", dimension: "width" });

      const row = split("s-h", "horizontal", tall, leaf("l-b", "b"), 0.5);
      const low = { width: 600, height: 200 };
      expect(fitShort(row, low, "both")).toMatchObject({ pane: "tall", dimension: "height", needs: 300, gets: 200 });
      expect(fitShort(row, low, "horizontal")).toBeNull();
      expect(fitShort(row, low, "vertical")).toMatchObject({ pane: "tall", dimension: "height" });
    });

    it("reports the included axis of one pane that is short on both", () => {
      const big = leaf("l-big", "big", { minBBoxPx: { widthPx: 300, heightPx: 300 } });
      const size = { width: 200, height: 150 };
      for (const axis of ["horizontal", "vertical"] as const) {
        const tree = split("s-root", axis, big, leaf("l-b", "b"), 0.5);
        // With folding on, `b` gives way to a spine and `big` is still short on both dimensions.
        const plan = resolveFoldLayout(tree, { x: 0, y: 0, ...size }, config, null);
        expect(plan.folds).toHaveLength(folded ? 1 : 0);

        expect(fitShort(tree, size, "both")).toMatchObject({ pane: "big", dimension: "width", needs: 300 });
        const vertical = fitShort(tree, size, "vertical");
        expect(vertical).toMatchObject({ code: "fit", pane: "big", dimension: "height", needs: 300 });
        expect(vertical!.gets).toBeLessThanOrEqual(size.height);
        const horizontal = fitShort(tree, size, "horizontal");
        expect(horizontal).toMatchObject({ code: "fit", pane: "big", dimension: "width", needs: 300 });
        expect(horizontal!.gets).toBeLessThanOrEqual(size.width);
      }
    });

    // Unfolded only: under folding, two panes left open are never short on different dimensions, since the split
    // between them would have folded one of the two.
    if (!folded) {
      it("reports a later pane's included-axis shortfall behind an earlier pane's excluded-axis one", () => {
        const size = { width: 200, height: 200 };
        const row = split("s-h", "horizontal", wide, tall, 0.5);
        expect(fitShort(row, size, "both")).toMatchObject({ pane: "wide", dimension: "width", needs: 300 });
        expect(fitShort(row, size, "vertical")).toEqual({ code: "fit", pane: "tall", dimension: "height", needs: 300, gets: 200 });

        const column = split("s-v", "vertical", tall, wide, 0.5);
        expect(fitShort(column, size, "both")).toMatchObject({ pane: "tall", dimension: "height", needs: 300 });
        expect(fitShort(column, size, "horizontal")).toEqual({ code: "fit", pane: "wide", dimension: "width", needs: 300, gets: 200 });
      });
    }
  });

  it("pins fit-short-480 exact ratios, short event, firstShortLeafId, and fit-to-content message under axes: 'vertical'", () => {
    // This pin is for the unfolded board: `fold` is omitted from the config on purpose. With `fold` set, panes that
    // run out of room fold into spines instead of being squeezed, so these ratios and this shortfall do not apply.
    const board = board480();
    const config: TilingLayoutConfig = {
      gapPx: 8,
      handleSizePx: 0,
      minPaneSizePx: 60,
      resizeFloor: "body",
    };
    const heights: Record<string, number> = {
      top: 46,
      summary: 155,
      "list-a": 142,
      "list-b": 94,
      next: 70,
      tail: 70,
      chart: 0,
    };

    // Provide deliberately non-zero widths and width-grows=true to prove axes: "vertical" leaves s-mid untouched.
    const verticalFit: TilingFitToContentWithAxes = {
      axes: "vertical",
      natural: (tileId) => ({ width: tileId === "list-a" ? 900 : 250, height: heights[tileId] ?? 0 }),
      grows: (tileId, dim) => dim === "width" || (dim === "height" && (tileId === "chart" || tileId === "list-b")),
    };

    const result = fitLayoutForAxes(board, { width: 1400, height: 480 }, config, verticalFit);
    const byId = collectSplitsById(result.layout);

    near(byId.get("s-root")!.ratio, 0.086376, 1e-5);
    near(byId.get("s-a")!.ratio, 0.332096, 1e-5);
    near(byId.get("s-b")!.ratio, 0.757691, 1e-5);
    near(byId.get("s-left")!.ratio, 0.561137, 1e-5);
    near(byId.get("s-right")!.ratio, 0.674985, 1e-5);
    expect(byId.get("s-mid")!.ratio).toBe(0.5495);

    expect(result.short).not.toBeNull();
    expect(result.short!.code).toBe("fit");
    expect(result.short!.pane).toBe("top");
    expect(result.short!.dimension).toBe("height");
    near(result.short!.needs, 40, 1e-6);
    near(result.short!.gets, 37.46, 0.005);
    near(result.short!.gets, (472 * 40) / 504, 1e-6);

    expect(firstShortLeafId(result.layout, result.short!)).toBe("l-top");
    expect(
      formatPaneShortLabel(
        { cause: "fit-to-content", applied: true, short: result.short! },
        "Top",
      ),
    ).toBe("Not enough height for Top.");
  });
});
