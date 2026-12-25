"use client";

import * as React from "react";
import type { TilingFold } from "../../../../engine/fold-plan";
import type { FoldLookup } from "../../../fold-lookup";
import type { TilingLayoutNode, TilingSplitNode } from "../../../types";
import { cn } from "../../../cn";
import { LEAF_MOTION_OVERFLOW_CLASS } from "../../chrome-interaction-css";
import type { PaneHiddenMode } from "../../pane-visibility";
import type { BranchInputs, BranchPlace } from "./branch-types";
import { drawMaximizedSplit } from "./draw-maximized-split";
import { drawSplitDivider } from "./draw-split-divider";
import { type SplitBox, splitBoxOf } from "./split-box";

/** Draws a split: folded, on the way to the maximized pane, or as its two sides and the boundary between them. */
export function drawSplit(
  inputs: BranchInputs,
  place: BranchPlace,
  node: TilingSplitNode,
): React.ReactElement {
  const { maximizePathIds, isLeafMotionOverflowWindow, setSplitContainerRef, renderFoldedSplit, renderBranch } = inputs;
  const { paneEntries, isLiftedPane, lookup, hidden } = place;
  // Holding the maximized pane (drawn below, once the sides are sized).
  const isOnMaximizePath: boolean = !isLiftedPane && maximizePathIds.has(node.id);

  // A split the fold plan folded: one side open, the other a spine.
  const fold: TilingFold | null = lookup.foldBySplitId?.get(node.id) ?? null;
  if (fold != null && !isOnMaximizePath) {
    return renderFoldedSplit(
      node,
      fold,
      (
        child: TilingLayoutNode,
        widthPx: number,
        heightPx: number,
        isLiftedChild: boolean,
        childLookup: FoldLookup,
        childHidden: PaneHiddenMode,
      ): React.ReactElement =>
        renderBranch(paneEntries, child, widthPx, heightPx, isLiftedChild, childLookup, childHidden),
      isLeafMotionOverflowWindow,
      lookup,
      hidden,
    );
  }

  const box: SplitBox = splitBoxOf(inputs, place, node, isOnMaximizePath);
  if (isOnMaximizePath) {
    return drawMaximizedSplit(inputs, place, node, box);
  }
  const { isHorizontal, first, second } = box;
  return (
    <section
      ref={(element: HTMLDivElement | null): void =>
        setSplitContainerRef(node.id, element)
      }
      data-hpt-split={isHorizontal ? "horizontal" : "vertical"}
      {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
      className={cn(
        "relative flex h-full max-h-full min-h-0 w-full min-w-0",
        isLeafMotionOverflowWindow
          ? "overflow-visible"
          : LEAF_MOTION_OVERFLOW_CLASS,
        isHorizontal ? "flex-row" : "flex-col",
      )}
    >
      <div
        data-hpt-split-branch=""
        {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
        className={cn(
          "flex min-h-0 min-w-0",
          isLeafMotionOverflowWindow
            ? "overflow-visible"
            : LEAF_MOTION_OVERFLOW_CLASS,
        )}
        style={first.style}
      >
        {renderBranch(
          paneEntries,
          node.first,
          first.widthPx,
          first.heightPx,
          false,
          lookup,
          hidden,
        )}
      </div>

      {drawSplitDivider(inputs, node, box)}

      <div
        data-hpt-split-branch=""
        {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
        className={cn(
          "flex min-h-0 min-w-0",
          isLeafMotionOverflowWindow
            ? "overflow-visible"
            : LEAF_MOTION_OVERFLOW_CLASS,
        )}
        style={second.style}
      >
        {renderBranch(
          paneEntries,
          node.second,
          second.widthPx,
          second.heightPx,
          false,
          lookup,
          hidden,
        )}
      </div>
    </section>
  );
}
