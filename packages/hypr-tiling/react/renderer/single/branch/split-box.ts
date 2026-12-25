import type * as React from "react";
import type { SplitDecision, SplitSide } from "@n-uf/placement/tiling";
import { drawnSplitDecision, layoutSplitDecisions, splitDecisionSides } from "../../../../engine/leaf-geometry";
import type { TilingKeptSplit } from "../../../../engine/fold-plan";
import { crossAxisDimension, effectiveCrossPinPx, splitBoundaryGutterPx } from "../../../../engine/pane-sizing";
import type { TilingLayoutNode, TilingSplitNode } from "../../../types";
import { reportMissingKeptSplit } from "../../development-warnings";
import { isShownMode } from "../../pane-visibility";
import type { BranchInputs, BranchPlace } from "./branch-types";

/** How a split is drawn in its box: the decision, the gutter, and each side's size. */
export interface SplitBox {
  readonly resolvedGapPx: number;
  readonly isHorizontal: boolean;
  readonly axisContainerSizePx: number;
  /** Both children are collapsed leaves: the divider stays interactive, so the void remains escapable. */
  readonly bothCollapsedVoidLeafIds: readonly [string, string] | null;
  readonly boundaryGutterPx: number;
  readonly sides: { a: SplitSide; b: SplitSide };
  readonly decision: SplitDecision;
  readonly first: SplitSideBox;
  readonly second: SplitSideBox;
}

/** One side of a split: its box, and how the split lays it out. */
interface SplitSideBox {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly style: React.CSSProperties;
}

/** Decides the split `node` in the box `place` gives it. */
export function splitBoxOf(
  { config, viewportSize, isViewportMeasured, drawnTileSizing, displayLayout, maximizePathIds }: BranchInputs,
  { restWidthPx, restHeightPx, lookup, hidden }: BranchPlace,
  node: TilingSplitNode,
  isOnMaximizePath: boolean,
): SplitBox {
  const resolvedGapPx: number = node.gapPx ?? config.gapPx;
  const isHorizontal: boolean = node.axis === "horizontal";
  // On the way to the maximized pane the sides are sized at rest, for what
  // the maximized pane covers.
  const axisContainerSizePx: number = isHorizontal
    ? restWidthPx
    : restHeightPx;
  const crossContainerSizePx: number = isHorizontal
    ? restHeightPx
    : restWidthPx;
  // Both-collapsed siblings: both children are LEAVES currently collapsed.
  // Both stay collapsed, each at its title bar, and the room left stays
  // empty (placement's two kept lengths; `normalizeStaticAxisFill`). The
  // divider stays interactive so the void remains escapable (see
  // `expandBothCollapsedVoidSiblings`).
  const bothCollapsedVoidLeafIds: readonly [string, string] | null =
    node.first.kind === "leaf" &&
    node.first.collapsed === true &&
    node.second.kind === "leaf" &&
    node.second.collapsed === true
      ? [node.first.id, node.second.id]
      : null;
  // A boundary with no divider still reserves the FULL gutter
  // (`gapPx + handleSizePx`) via a transparent spacer, so a pinned side
  // keeps gutter parity with flexible splits (and host chrome shows through
  // — root/viewport themes must not invent a fill).
  const boundaryGutterPx: number = splitBoundaryGutterPx(
    resolvedGapPx,
    config.handleSizePx,
  );

  // The split's decision is placement's (`decideSplit`), made at the box
  // the split is drawn in, from its stored ratio: each side's need, its
  // net and its fixed length (a pin; a collapsed pane's title bar, kept).
  // Where a fold plan applies the sides are the plan's (the needs it
  // counted), so the split is drawn as counted and its divider stops at
  // the plan's floors; elsewhere they are the layout's, as
  // `resolveLayoutGeometry` decides. Before the container is measured
  // (server render, hydration) a split is drawn by its stored ratio alone.
  // While a pane is maximized, a folded split on its way is drawn open at
  // rest, with what its plan folded away: those splits have no kept entry
  // and the layout's sides draw them.
  const kept: TilingKeptSplit | undefined = lookup.keptBySplitId?.get(node.id);
  if (lookup.keptBySplitId != null && kept == null && maximizePathIds.size === 0 && hidden === "shown") {
    reportMissingKeptSplit(node.id);
  }
  const sides: { a: SplitSide; b: SplitSide } = kept ?? splitDecisionSides(node, config, drawnTileSizing);
  // The decision is the layout's (placement's, with `min` and `max`), read where the split is drawn at the box the layout
  // gave it: the plan's for a kept split, else a layout of the tree at the viewport. A split drawn at another box
  // (its sides don't fill it, and it is not a split with no room or two kept lengths) is decided from the sides:
  // `drawnSplitDecision` says why that second path reads no least size, and flags it where it would.
  const laidCandidate: SplitDecision | undefined =
    kept != null
      ? kept.decision
      : isViewportMeasured
        ? layoutSplitDecisions(displayLayout, { x: 0, y: 0, width: viewportSize.width, height: viewportSize.height }, config, drawnTileSizing).get(node.id)
        : undefined;
  const { decision } = drawnSplitDecision({
    splitId: node.id,
    laid: laidCandidate,
    extentPx: axisContainerSizePx,
    gutterPx: boundaryGutterPx,
    storedRatio: node.ratio,
    measured: isViewportMeasured,
    shown: isShownMode(hidden),
    onMaximizePath: isOnMaximizePath,
    a: sides.a,
    b: sides.b,
  });
  // Each side's box along the split, from the decision. Where its ratio
  // decides the split (the ratio step, or a squeeze with no fixed length)
  // both sides take their share of the box less half the gutter, as CSS,
  // so the boundary sits where the ratio puts it before the box is
  // measured too. Where a fixed or kept length decides, that side takes
  // its decided length and the other fills the rest; two kept lengths keep
  // their own and the room left stays empty; with no room both are empty.
  const isRatioDrawn: boolean =
    decision.step === "ratio" ||
    (decision.step === "squeezed" && decision.divider);
  const leadSide: "first" | "second" =
    sides.a.fixed?.keep === true
      ? "first"
      : sides.b.fixed?.keep === true
        ? "second"
        : sides.a.fixed != null
          ? "first"
          : "second";
  const pxBasis = (px: number): React.CSSProperties => ({
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: `${px}px`,
  });
  const mainFlexStyle = (which: "first" | "second"): React.CSSProperties => {
    if (isRatioDrawn) {
      const share: number =
        which === "first" ? decision.ratio : 1 - decision.ratio;
      return {
        flexGrow: 0,
        flexShrink: 0,
        flexBasis: `calc(${share * 100}% - ${boundaryGutterPx / 2}px)`,
      };
    }
    const decidedPx: number = which === "first" ? decision.a : decision.b;
    if (
      decision.step === "no-room" ||
      (decision.step === "kept" &&
        sides.a.fixed?.keep === true &&
        sides.b.fixed?.keep === true) ||
      which === leadSide
    ) {
      return pxBasis(decidedPx);
    }
    return { flexGrow: 1, flexShrink: 1, flexBasis: 0 };
  };
  // A pin across the split: the side keeps it from the start of the cross
  // axis where it is shorter than the box, else the side spans the box
  // (placement's cut across). The pane inside fills its side box.
  const acrossPinPx = (child: TilingLayoutNode): number | null => {
    const pin: number | null = effectiveCrossPinPx(child, crossAxisDimension(node.axis), config);
    return pin != null && pin < crossContainerSizePx ? pin : null;
  };
  const firstAcrossPx: number | null = acrossPinPx(node.first);
  const secondAcrossPx: number | null = acrossPinPx(node.second);
  const acrossStyle = (px: number | null): React.CSSProperties =>
    px == null
      ? {}
      : isHorizontal
        ? { alignSelf: "flex-start", height: px }
        : { alignSelf: "flex-start", width: px };
  const firstCrossPx: number = firstAcrossPx ?? crossContainerSizePx;
  const secondCrossPx: number = secondAcrossPx ?? crossContainerSizePx;
  const firstBranchWidthPx: number = isHorizontal ? decision.a : firstCrossPx;
  const firstBranchHeightPx: number = isHorizontal ? firstCrossPx : decision.a;
  const secondBranchWidthPx: number = isHorizontal ? decision.b : secondCrossPx;
  const secondBranchHeightPx: number = isHorizontal ? secondCrossPx : decision.b;
  return {
    resolvedGapPx,
    isHorizontal,
    axisContainerSizePx,
    bothCollapsedVoidLeafIds,
    boundaryGutterPx,
    sides,
    decision,
    first: {
      widthPx: firstBranchWidthPx,
      heightPx: firstBranchHeightPx,
      style: {
        ...mainFlexStyle("first"),
        ...acrossStyle(firstAcrossPx),
      },
    },
    second: {
      widthPx: secondBranchWidthPx,
      heightPx: secondBranchHeightPx,
      style: {
        ...mainFlexStyle("second"),
        ...acrossStyle(secondAcrossPx),
      },
    },
  };
}
