import * as React from "react";
import type { SplitSide } from "@n-uf/placement/tiling";
import { expandLeavesToFit } from "../../../../engine/expand";
import { isResizeAxisEnabled } from "../../../../engine/interaction-capabilities";
import { findLeafById, updateSplitRatio } from "../../../../engine/state";
import {
  TILING_DEFAULT_COLLAPSED_EXTENT_PX,
  type TilingLayoutNode,
  type TilingPaneShortEvent,
  type TilingSplitNode,
} from "../../../types";
import { isPointerLikeEvent } from "../../drag-pointer";
import { dividerRatio } from "../../split-divider";
import type { HeldAndMoving } from "../held/use-held-and-moving";

/** What a divider does on a press and on its keys. */
export interface DividerHandlers {
  readonly beginResize: (event: React.PointerEvent<HTMLDivElement>, node: TilingSplitNode, gutterPx: number, sides: { a: SplitSide; b: SplitSide }, bothCollapsedVoidLeafIds: readonly [string, string] | null) => void;
  readonly handleSeparatorKeyDown: (event: React.KeyboardEvent<HTMLDivElement>, node: TilingSplitNode, containerSizePx: number, gutterPx: number, sides: { a: SplitSide; b: SplitSide }, bothCollapsedVoidLeafIds: readonly [string, string] | null) => void;
}

export function useDividerHandlers(stage: HeldAndMoving): DividerHandlers {
  const {
    props: { config },
    requests: { readLayout },
    paneShort: { reportPaneShort },
    host: { commitLayoutChange },
    gates: { interactionCapabilities },
    size: { activeTileSizingRef },
    switches: { isCollapseEnabled },
    elements: { splitContainerRefs, measurementPort },
    resize: { setResizeState, viewportSizeRef },
  } = stage;
  // Both-collapsed-siblings void escape: the divider
  // between two collapsed siblings stays interactive (see `isBoundaryResizable`
  // below) specifically so pressing/nudging it can un-collapse BOTH — a ratio
  // drag has no live geometry effect while both sides are pinned to their
  // collapse extent, so the escape action IS the expand, not a resize. Both
  // expands are laid out by the engine's one expand (`expandLeavesToFit`,
  // placement's `layOutExpand`: the stored layout with both open, all or
  // nothing where the exception refuses) and committed with ONE
  // `commitLayoutChange` — `commitLayoutChange`'s diff reports both leaves'
  // collapse flips, no explicit event needed here. It stays off the command
  // router: it is the outcome of a divider gesture, and two `set-collapsed`
  // commands would report a half-expanded layout in between.
  const expandBothCollapsedVoidSiblings = React.useCallback(
    (firstLeafId: string, secondLeafId: string): void => {
      if (!isCollapseEnabled) {
        return;
      }
      const collapsedExtentPx: number =
        config.collapsedExtentPx ?? TILING_DEFAULT_COLLAPSED_EXTENT_PX;
      const current: TilingLayoutNode = readLayout();
      const viewport: DOMRect | null = measurementPort.measureViewportRect();
      const stage = viewport ?? viewportSizeRef.current;
      const { layout: next, short } = expandLeavesToFit(
        current,
        [firstLeafId, secondLeafId],
        { x: 0, y: 0, width: stage.width, height: stage.height },
        config,
        collapsedExtentPx,
        activeTileSizingRef.current,
      );
      if (next !== current) {
        commitLayoutChange(next);
      }
      // One request: each pane that opened cramped or stayed collapsed, reported once.
      reportPaneShort(
        short.map((fit): TilingPaneShortEvent => {
          const leafId: string = fit.pane === findLeafById(current, firstLeafId)?.tileId ? firstLeafId : secondLeafId;
          return { cause: "expand", leafId, applied: findLeafById(next, leafId)?.collapsed !== true, short: fit };
        }),
      );
    },
    [activeTileSizingRef, config, isCollapseEnabled, readLayout, commitLayoutChange, measurementPort, reportPaneShort, viewportSizeRef],
  );

  const beginResize = React.useCallback(
    (
      event: React.PointerEvent<HTMLDivElement>,
      node: TilingSplitNode,
      gutterPx: number,
      sides: { a: SplitSide; b: SplitSide },
      bothCollapsedVoidLeafIds: readonly [string, string] | null,
    ): void => {
      if (!isResizeAxisEnabled(interactionCapabilities.resize, node.axis)) return;
      event.preventDefault();
      // Both-collapsed-siblings void: pressing the
      // divider un-collapses both instead of starting a ratio drag — see
      // `expandBothCollapsedVoidSiblings`.
      if (bothCollapsedVoidLeafIds != null) {
        expandBothCollapsedVoidSiblings(
          bothCollapsedVoidLeafIds[0],
          bothCollapsedVoidLeafIds[1],
        );
        return;
      }
      const splitContainer: HTMLDivElement | undefined =
        splitContainerRefs.current.get(node.id);
      if (splitContainer == null) {
        return;
      }

      const rect: DOMRect = splitContainer.getBoundingClientRect();
      const containerSizePx: number =
        node.axis === "horizontal" ? rect.width : rect.height;
      if (containerSizePx <= 1) {
        return;
      }

      // A selection left from before the press (a long-press on text, iOS's
      // handles) would stay highlighted through the whole drag.
      if (typeof window !== "undefined") {
        window.getSelection()?.removeAllRanges();
      }

      const startPointerPx: number =
        node.axis === "horizontal" ? event.clientX : event.clientY;
      // The drag starts from where the boundary is drawn: the stored ratio as
      // the split takes it (`gapPx` is the full gutter, gap plus handle).
      setResizeState({
        splitId: node.id,
        axis: node.axis,
        containerSizePx,
        startPointerPx,
        startRatio: dividerRatio(node.ratio, containerSizePx, gutterPx, sides.a, sides.b),
        gapPx: gutterPx,
        first: sides.a,
        second: sides.b,
      });

      if (
        event.currentTarget.setPointerCapture != null &&
        isPointerLikeEvent(event.nativeEvent)
      ) {
        event.currentTarget.setPointerCapture(event.nativeEvent.pointerId);
      }
    },
    [expandBothCollapsedVoidSiblings, interactionCapabilities.resize, setResizeState, splitContainerRefs],
  );

  // Keyboard resize on a focused separator — the `layoutmsg splitratio` / `mfact`
  // analog. Arrow keys along the divider's resize axis step the split ratio
  // through the SAME `updateSplitRatio` reducer + placement's decision (each
  // side stops at its need) the pointer drag uses; Home/End jump to the
  // min/max, PageUp/PageDown take a
  // larger step. A vertical divider (axis `"horizontal"`) responds to
  // Left/Right; a horizontal divider (axis `"vertical"`) to Up/Down. Non-axis
  // keys are left alone (they bubble) so the separator stays keyboard-graceful.
  const handleSeparatorKeyDown = React.useCallback(
    (
      event: React.KeyboardEvent<HTMLDivElement>,
      node: TilingSplitNode,
      containerSizePx: number,
      gutterPx: number,
      sides: { a: SplitSide; b: SplitSide },
      voidPair: readonly [string, string] | null,
    ): void => {
      if (!isResizeAxisEnabled(interactionCapabilities.resize, node.axis)) {
        return;
      }
      const bothCollapsedVoidLeafIds = voidPair;
      const isHorizontalDivider: boolean = node.axis === "horizontal";
      const decreaseKey: string = isHorizontalDivider ? "ArrowLeft" : "ArrowUp";
      const increaseKey: string = isHorizontalDivider
        ? "ArrowRight"
        : "ArrowDown";
      const SEPARATOR_RATIO_STEP: number = 0.02;
      const SEPARATOR_RATIO_PAGE_STEP: number = 0.1;
      // Step from the drawn ratio (clamped by floors and caps) rather than raw
      // `node.ratio`, so pressing an arrow key on a cap- or floor-clamped
      // divider moves immediately on the first keypress with zero dead travel.
      const drawnRatio: number = dividerRatio(
        node.ratio,
        containerSizePx,
        gutterPx,
        sides.a,
        sides.b,
      );
      let nextRatio: number | null = null;
      if (event.code === decreaseKey) {
        nextRatio = drawnRatio - SEPARATOR_RATIO_STEP;
      } else if (event.code === increaseKey) {
        nextRatio = drawnRatio + SEPARATOR_RATIO_STEP;
      } else if (event.code === "PageUp") {
        nextRatio = drawnRatio - SEPARATOR_RATIO_PAGE_STEP;
      } else if (event.code === "PageDown") {
        nextRatio = drawnRatio + SEPARATOR_RATIO_PAGE_STEP;
      } else if (event.code === "Home") {
        nextRatio = 0;
      } else if (event.code === "End") {
        nextRatio = 1;
      }
      if (nextRatio == null) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      // Both-collapsed-siblings void: nudging the
      // divider un-collapses both instead of stepping a ratio with no live
      // geometry effect while both sides are pinned to their collapse extent.
      if (bothCollapsedVoidLeafIds != null) {
        expandBothCollapsedVoidSiblings(
          bothCollapsedVoidLeafIds[0],
          bothCollapsedVoidLeafIds[1],
        );
        return;
      }
      const clampedRatio: number = dividerRatio(
        nextRatio,
        containerSizePx,
        gutterPx,
        sides.a,
        sides.b,
      );
      commitLayoutChange(updateSplitRatio(readLayout(), node.id, clampedRatio));
    },
    [
      expandBothCollapsedVoidSiblings,
      interactionCapabilities.resize,
      readLayout,
      commitLayoutChange,
    ],
  );
  return { beginResize, handleSeparatorKeyDown };
}
