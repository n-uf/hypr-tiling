"use client";

import * as React from "react";
import type { FoldLookup } from "../../../fold-lookup";
import type { TilingLayoutNode, TilingSplitNode } from "../../../types";
import { cn } from "../../../cn";
import { LEAF_MOTION_OVERFLOW_CLASS } from "../../chrome-interaction-css";
import { MAXIMIZE_PATH_FILL_STYLE, UNDRAWN_PLACE_ATTRIBUTE } from "../../pane-visibility";
import type { BranchInputs, BranchPlace } from "./branch-types";
import type { SplitBox } from "./split-box";

/**
 * Holding the maximized pane: the side that holds it takes the whole box
 * and the other is hidden in its place, at the size it has at rest. The
 * same three child slots as the split drawn at rest or folded (first,
 * boundary, second), so nothing under it moves; no pin or divider
 * applies. A folded split's sides keep the boxes the fold gives them at
 * rest: the open side its open box, the folded side the box it opens to
 * (its preview), laid out from the preview's plan.
 */
export function drawMaximizedSplit(
  { paneIdentityMode, maximizePathIds, isLeafMotionOverflowWindow, setSplitContainerRef, renderBranch }: BranchInputs,
  { paneEntries, containerWidthPx, containerHeightPx, lookup, hidden }: BranchPlace,
  node: TilingSplitNode,
  { isHorizontal, first, second }: SplitBox,
): React.ReactElement {
  const fold = lookup.foldBySplitId?.get(node.id) ?? null;
  const maximizedSide: "first" | "second" = maximizePathIds.has(node.first.id) ? "first" : "second";
  const overflowClass: string = isLeafMotionOverflowWindow
    ? "overflow-visible"
    : LEAF_MOTION_OVERFLOW_CLASS;
  const foldPreview = fold == null ? undefined : lookup.previews?.get(node.id);
  const sideRest = (
    which: "first" | "second",
    widthPx: number,
    heightPx: number,
  ): { readonly width: number; readonly height: number; readonly lookup: FoldLookup } => {
    if (fold == null) return { width: widthPx, height: heightPx, lookup };
    if (which === fold.openSide) return { width: fold.openRect.width, height: fold.openRect.height, lookup };
    return foldPreview != null
      ? { width: foldPreview.turned.openRect.width, height: foldPreview.turned.openRect.height, lookup: foldPreview.lookup }
      : { width: fold.rect.width, height: fold.rect.height, lookup };
  };
  const sideBox = (
    which: "first" | "second",
    child: TilingLayoutNode,
    branchWidthPx: number,
    branchHeightPx: number,
  ): React.ReactElement => {
    const holdsMaximized: boolean = which === maximizedSide;
    const rest = sideRest(which, branchWidthPx, branchHeightPx);
    return (
      <div
        data-hpt-split-branch=""
        {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
        className={cn("flex min-h-0 min-w-0", overflowClass)}
        style={holdsMaximized ? MAXIMIZE_PATH_FILL_STYLE : { display: "none" }}
        {...(holdsMaximized ? {} : { [UNDRAWN_PLACE_ATTRIBUTE]: "" })}
      >
        {holdsMaximized
          ? renderBranch(paneEntries, child, containerWidthPx, containerHeightPx, false, rest.lookup, hidden, {
              width: rest.width,
              height: rest.height,
            })
          : paneIdentityMode === "stable"
            ? renderBranch(paneEntries, child, rest.width, rest.height, false, rest.lookup, "undrawn")
            : // Slot mode keeps nothing hidden: what a maximized pane
              // covers is not drawn.
              null}
      </div>
    );
  };
  return (
    <section
      ref={(element: HTMLDivElement | null): void =>
        setSplitContainerRef(node.id, element)
      }
      data-hpt-split={isHorizontal ? "horizontal" : "vertical"}
      {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
      className={cn(
        "relative flex h-full max-h-full min-h-0 w-full min-w-0",
        overflowClass,
        isHorizontal ? "flex-row" : "flex-col",
      )}
    >
      {sideBox("first", node.first, first.widthPx, first.heightPx)}
      {null}
      {sideBox("second", node.second, second.widthPx, second.heightPx)}
    </section>
  );
}
