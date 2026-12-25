"use client";

import * as React from "react";
import type { TilingRect } from "../../../../engine/leaf-geometry";
import type { TilingFold, TilingFoldSide } from "../../../../engine/fold-plan";
import { FOLD_FLIP_ATTRIBUTE, FOLD_SPLIT_ATTRIBUTE, foldFlipToken } from "../../../../engine/fold-swipe";
import { FOLD_INCOMING_ATTRIBUTE, foldIncomingValue, type FoldLookup } from "../../../fold-lookup";
import { findLeafById } from "../../../../engine/state";
import type { TilingLayoutNode, TilingLeafNode, TilingSplitNode, TilingTile } from "../../../types";
import { cn } from "../../../cn";
import { resolveSurfaceInk, themeJoin } from "../../../theme";
import { LEAF_MOTION_OVERFLOW_CLASS } from "../../chrome-interaction-css";
import { isUndrawnPlace, type PaneHiddenMode } from "../../pane-visibility";
import { resolveTile } from "../../tile-lookup";
import type { RendererInput } from "../input/use-renderer-input";

/** Draws a split the fold plan folded: its open side and its rail of spines. */
export interface FoldedSplitRenderer {
  readonly renderFoldedSplit: (node: TilingSplitNode, fold: TilingFold, renderChild: (child: TilingLayoutNode, widthPx: number, heightPx: number, isLiftedPane: boolean, lookup: FoldLookup, hidden: PaneHiddenMode) => React.ReactElement, overflowVisible: boolean, lookup: FoldLookup, hidden: PaneHiddenMode) => React.ReactElement;
}

export function useRenderFoldedSplit(stage: RendererInput): FoldedSplitRenderer {
  const {
    props: { tiles, config },
    look: { theme },
    switches: { isFocusSelectionEnabled },
    refs: { setSplitContainerRef },
    focus: { setFocusedLeaf },
  } = stage;
  // A folded split (see `resolveFoldPlan`): the open side fills the split's
  // box less the spine and the gap; the folded side stays mounted, hidden, so
  // the DOM keeps every pane's text and nothing remounts when it opens. The
  // same three child slots as an ordinary split (first, boundary, second), so
  // folding and unfolding (a turned phone) keeps both sides' panes mounted.
  // A sideways fold's folded side is drawn from its preview (the plan once it
  // has turned): at its open size, with its own folds, marked with where it
  // stands once open, so a swipe can pull it in already laid out.
  const renderFoldedSplit = React.useCallback(
    (
      node: TilingSplitNode,
      fold: TilingFold,
      renderChild: (
        child: TilingLayoutNode,
        widthPx: number,
        heightPx: number,
        isLiftedPane: boolean,
        lookup: FoldLookup,
        hidden: PaneHiddenMode,
      ) => React.ReactElement,
      overflowVisible: boolean,
      lookup: FoldLookup,
      hidden: PaneHiddenMode,
    ): React.ReactElement => {
      // A folded side is hidden; inside a place the frame does not draw it stays undrawn.
      const foldedHidden: PaneHiddenMode = isUndrawnPlace(hidden) ? hidden : "folded";
      const railMembersBySplitId: FoldLookup["railMembersBySplitId"] = lookup.railMembersBySplitId;
      const isHorizontal: boolean = node.axis === "horizontal";
      const gapPx: number = Math.max(0, node.gapPx ?? config.gapPx);
      const spineFirst: boolean = fold.openSide === "second";
      const titlesOf = (member: TilingFold): ReadonlyArray<string> =>
        member.leafIds.map((leafId: string): string => {
          const leaf: TilingLeafNode | null = findLeafById(node, leafId);
          const tile: TilingTile | undefined =
            leaf == null ? undefined : resolveTile(tiles, leaf.tileId);
          // A segment's only name: an empty title falls back to the id.
          return tile?.title || leafId;
        });
      // The folds whose spines this split's rail holds (itself first), or
      // null when this fold's spine joined an enclosing fold's rail.
      const railMembers: ReadonlyArray<TilingFold> | null =
        fold.railSplitId === fold.splitId
          ? (railMembersBySplitId?.get(fold.splitId) ?? [fold])
          : null;
      const railThicknessPx: number = isHorizontal ? fold.railRect.width : fold.railRect.height;
      // A rail whose content runs past its box (a segment floor,
      // `spineSegments: "scroll"`) is a native scroll container along its
      // edge: its scroll offset is what the drag's hit reads (`railOffset`).
      const railLengthPx: number = isHorizontal ? fold.railRect.height : fold.railRect.width;
      const railContentPx: number = lookup.railContentBySplitId?.get(node.id) ?? railLengthPx;
      const railScrolls: boolean = railContentPx > railLengthPx + 0.5;
      const spineByLeafId: FoldLookup["spineByLeafId"] = lookup.spineByLeafId;
      const overflowClass: string = overflowVisible
        ? "overflow-visible"
        : LEAF_MOTION_OVERFLOW_CLASS;
      const preview = lookup.previews?.get(node.id);
      const side = (
        which: TilingFoldSide,
        child: TilingLayoutNode,
      ): React.ReactElement => {
        const open: boolean = which === fold.openSide;
        // The open side fills its box: the fold plan lays it out there afresh,
        // so a pin across the folded split is not its to keep.
        return (
          <div
            data-hpt-split-branch=""
            {...(overflowVisible ? { "data-hpt-overflow": "visible" } : {})}
            className={cn("flex min-h-0 min-w-0", overflowClass)}
            data-hpt-fold-side={open ? "open" : "folded"}
            // A sideways fold's open side turns by a touch swipe toward its
            // spine (`useFoldSwipe`): the browser keeps vertical pans.
            {...(open && isHorizontal
              ? {
                  [FOLD_FLIP_ATTRIBUTE]: foldFlipToken(fold.spineEdge),
                  [FOLD_SPLIT_ATTRIBUTE]: node.id,
                }
              : {})}
            {...(!open && preview != null
              ? { [FOLD_INCOMING_ATTRIBUTE]: foldIncomingValue(fold, preview.turned) }
              : {})}
            style={
              open
                ? {
                    flexGrow: 1,
                    flexShrink: 1,
                    flexBasis: 0,
                    order: 1,
                    ...(isHorizontal ? { touchAction: "pan-y pinch-zoom" } : {}),
                  }
                : { display: "none" }
            }
          >
            {open
              ? renderChild(
                  child,
                  fold.openRect.width,
                  fold.openRect.height,
                  false,
                  lookup,
                  hidden,
                )
              : preview != null
                ? renderChild(
                    child,
                    preview.turned.openRect.width,
                    preview.turned.openRect.height,
                    false,
                    preview.lookup,
                    foldedHidden,
                  )
                : renderChild(child, fold.rect.width, fold.rect.height, false, lookup, foldedHidden)}
          </div>
        );
      };
      return (
        <section
          ref={(element: HTMLDivElement | null): void =>
            setSplitContainerRef(node.id, element)
          }
          data-hpt-split={isHorizontal ? "horizontal" : "vertical"}
          {...(overflowVisible ? { "data-hpt-overflow": "visible" } : {})}
          className={cn(
            "relative flex h-full max-h-full min-h-0 w-full min-w-0",
            overflowClass,
            isHorizontal ? "flex-row" : "flex-col",
          )}
          data-hpt-folded=""
        >
          {side("first", node.first)}
          {railMembers == null ? (
            // This spine is a segment of an enclosing fold's rail, drawn
            // there: no rail and no gap here.
            <div
              data-hpt-fold-rail-joined={fold.railSplitId}
              style={{ display: "none", order: spineFirst ? 0 : 2 }}
            />
          ) : (
            <div
              data-hpt-fold-rail={node.id}
              data-hpt-spine-edge={fold.spineEdge}
              // The rail is the layout's rail rect; each segment sits at its
              // spine rect inside it (below), a content position: where the
              // rail scrolls, the browser moves it by the scroll offset.
              {...(railScrolls ? { "data-hpt-fold-rail-scroll": "" } : {})}
              className={cn(
                "hpt-fold-rail relative shrink-0",
                railScrolls
                  ? isHorizontal
                    ? "overflow-y-auto overflow-x-hidden overscroll-contain"
                    : "overflow-x-auto overflow-y-hidden overscroll-contain"
                  : "overflow-hidden",
              )}
              style={{
                order: spineFirst ? 0 : 2,
                ...(isHorizontal
                  ? {
                      width: fold.railRect.width,
                      height: "100%",
                      [spineFirst ? "marginRight" : "marginLeft"]: gapPx,
                    }
                  : {
                      height: fold.railRect.height,
                      width: "100%",
                      [spineFirst ? "marginBottom" : "marginTop"]: gapPx,
                      // Segments sit at content positions from the left: a
                      // right-to-left scroll container only scrolls leftward,
                      // so a scrolling rail across runs left to right.
                      ...(railScrolls ? { direction: "ltr" as const } : {}),
                    }),
              }}
            >
              {railScrolls ? (
                // The rail's content length: what the container scrolls over,
                // so its extent is the layout's, not the last segment's end.
                <div
                  key="content"
                  aria-hidden="true"
                  data-hpt-fold-rail-content=""
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    pointerEvents: "none",
                    ...(isHorizontal
                      ? { width: 1, height: railContentPx }
                      : { height: 1, width: railContentPx }),
                  }}
                />
              ) : null}
              {railMembers.flatMap((member: TilingFold): React.ReactElement[] => {
                const titles: ReadonlyArray<string> = titlesOf(member);
                // One segment per pane: a fold's spine is as many segments as
                // the panes it hides, each opening its own pane.
                return member.leafIds.flatMap((leafId: string, index: number): React.ReactElement[] => {
                  // The tap target is the layout's own segment: what is painted
                  // is what is hit. Under `spineSegments: "shrink"` it may fall
                  // under 44 px (many panes on one phone rail) and the rail
                  // never scrolls; under "scroll" it is at least the floor.
                  const segment: TilingRect | undefined = spineByLeafId?.get(leafId);
                  if (segment == null) return [];
                  return [
                    <button
                      key={`${member.splitId}:${leafId}`}
                      type="button"
                      data-hpt-fold-spine={member.splitId}
                      data-hpt-fold-spine-leaf={leafId}
                      data-hpt-spine-edge={member.spineEdge}
                      // A scrolling rail across runs left to right: its label
                      // takes its direction from its own text, not the rail's.
                      {...(railScrolls && !isHorizontal ? { dir: "auto" } : {})}
                      aria-label={`Show ${titles[index]}`}
                      title={titles[index]}
                      // A segment opens by focusing its pane: with focus
                      // selection off there is no way to open it.
                      disabled={!isFocusSelectionEnabled}
                      onClick={(): void => {
                        setFocusedLeaf(leafId);
                      }}
                      className={themeJoin(theme)(
                        // The segment's box and its keyboard ring, drawn inside: the rail clips what is outside.
                        "hpt-fold-spine",
                        // The theme's spine look replaces the pane shell's; the layout stays the library's.
                        theme.fold?.spine ?? theme.paneShell.surface,
                        // A built-in surface is dark: its label brings its own colour, not the page's.
                        theme.fold?.spine == null ? resolveSurfaceInk(theme) : undefined,
                        // What only a segment that opens does: never on a disabled one.
                        isFocusSelectionEnabled ? theme.fold?.spineEnabled : undefined,
                      )}
                      // At the layout's rect, relative to the rail. The button
                      // itself runs vertically on a side rail, so the label
                      // isn't an orthogonal flow inside it (WebKit sized that
                      // one too short and cut the label). The pane surface it can
                      // wear is laid out in flow: the place and the row are said
                      // inline, over any class of it.
                      style={{
                        position: "absolute",
                        flexDirection: "row",
                        padding: 0,
                        left: segment.x - fold.railRect.x,
                        top: segment.y - fold.railRect.y,
                        width: segment.width,
                        height: segment.height,
                        ...(isHorizontal ? { writingMode: "vertical-rl" } : {}),
                      }}
                    >
                      <span
                        // The theme's title type on one line; a label longer
                        // than its segment ends in an ellipsis (the whole
                        // title is the button's tooltip and name).
                        className={themeJoin(theme)("hpt-fold-spine-label", theme.paneHeader.titleText)}
                        // One line, tight: the rail clips across its thickness,
                        // so a thin rail (14px or less) also scales the type
                        // down to fit it, 4px under the thickness. Only down:
                        // at 14px that's 10px, no bigger than a theme's title.
                        style={{
                          lineHeight: 1,
                          maxInlineSize: "100%",
                          ...(railThicknessPx < 15
                            ? { fontSize: Math.max(6, railThicknessPx - 4) }
                            : {}),
                          ...(isHorizontal && spineFirst ? { transform: "rotate(180deg)" } : {}),
                        }}
                      >
                        {titles[index]}
                      </span>
                    </button>,
                  ];
                });
              })}
            </div>
          )}
          {side("second", node.second)}
        </section>
      );
    },
    [
      config.gapPx,
      isFocusSelectionEnabled,
      setFocusedLeaf,
      setSplitContainerRef,
      theme,
      tiles,
    ],
  );
  return { renderFoldedSplit };
}
