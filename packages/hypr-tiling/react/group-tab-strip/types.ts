/** The props of the shared tab strip and of a group's strip. */
import type * as React from "react";
import type { TilingSwipeConfig } from "../../engine/swipe-config";
import type {
  ResolvedTilingGroupTabStripOptions,
  ResolvedTilingGroupTabStripTheme,
  TilingGroupTabMember,
} from "../types";

/**
 * One tab in the built-in strip. `index` is the insert slot a drop on this
 * tab requests and the 0-based position arrow keys move through.
 */
export interface GroupTabStripMember extends TilingGroupTabMember {
  index: number;
}

export interface GroupTabStripProps {
  groupId: string;
  members: ReadonlyArray<GroupTabStripMember>;
  options: ResolvedTilingGroupTabStripOptions;
  /** The renderer's `renderGroupTabLabel`; the capability's label where it is unset. */
  renderTabLabel?: (member: TilingGroupTabMember) => React.ReactNode;
  isGroupingEnabled: boolean;
  isMergeTarget: boolean;
  prefersReducedMotion: boolean;
  /**
   * When true the strip is the nested tier under a pane strip (maximized
   * group member). Shorter, indented, with a nest tick before the rail.
   */
  nested: boolean;
  setRef: (element: HTMLDivElement | null) => void;
  onActivate: (memberNumber: number) => void;
  onEject: (memberId: string) => void;
  onUngroup: () => void;
  /** A press on the strip's own surface (not a tab or control): drags the whole group. */
  onStripPointerDown?: (event: React.PointerEvent<HTMLElement>) => void;
  /**
   * A press on a tab: tears that member off (a click still only activates it).
   * Returns whether the press began a drag; only then is it kept from the
   * strip and from ancestors.
   */
  onTabPointerDown?: (event: React.PointerEvent<HTMLElement>, memberId: string) => boolean;
  /**
   * A touch on the strip drags (the browser must not scroll or swipe from it).
   * Leave unset when touch drag is off: the strip then scrolls like the page.
   */
  stripTouchDrag?: boolean;
  /** A finger's swipe along the strip switches tabs (`grouping.swipeTabs`); unset, it doesn't. */
  swipe?: {
    readonly config: TilingSwipeConfig;
    /** A pane is being dragged: no swipe. */
    readonly blocked: boolean;
  };
  /**
   * An Alt/Opt+click anywhere on the strip (a tab included) selects or
   * deselects the whole group in the multi-selection, and does nothing else.
   * Leave unset while multi-selection is off: the click is then a plain click.
   */
  onMultiSelectToggle?: () => void;
}

/** One item the shared strip paints. `selected` drives `aria-selected`. */
export interface TabStripItem {
  id: string;
  title: string;
  selected: boolean;
}

export interface TabStripProps {
  items: ReadonlyArray<TabStripItem>;
  theme: ResolvedTilingGroupTabStripTheme;
  height: number;
  prefersReducedMotion: boolean;
  ariaLabel: string;
  className: string;
  placement: "top" | "bottom";
  placementAttrName: "data-hpt-group-tab-placement" | "data-hpt-pane-tab-placement";
  isMergeTarget: boolean;
  setRef: ((element: HTMLDivElement | null) => void) | null;
  onActivate: (index: number) => void;
  onTabDoubleClick: ((index: number) => void) | null;
  renderItemLabel: (item: TabStripItem, index: number) => React.ReactNode;
  trailing: React.ReactNode;
  tabIndexAttrName: "data-member-index" | null;
  nested: boolean;
  /** A press on the strip itself (tabs stop theirs from reaching it). */
  onPointerDown?: (event: React.PointerEvent<HTMLElement>) => void;
  /** A press on a tab; returns whether it began a drag (then it stops there). */
  onTabPointerDown?: (event: React.PointerEvent<HTMLElement>, index: number) => boolean;
  /** What the browser still does with a touch on the strip; unset, all of it. */
  touchAction?: "pinch-zoom" | "pan-y pinch-zoom";
  /** A click on the strip or any of its items, seen before them (capture). */
  onClickCapture?: (event: React.MouseEvent<HTMLElement>) => void;
}
