import type * as React from "react";
import type { TilingTileSpec } from "../../engine/types";

/**
 * Generic tile payload. Only `id` + `title` are required so a product consumer
 * (e.g. a dashboard) can supply a minimal `{ id, title, content }` tile and a
 * custom `renderTile`. The `accent` / `rows` fields drive `DefaultTilingTile`;
 * when omitted they fall back (accent →
 * `"cyan"`, rows → `[]`), so a tile without them renders correctly under the
 * default tile surface. `content` is the slot a custom `renderTile` reads.
 * `titleBarContent` is the optional middle slot between the title and the
 * native pane controls (sizing / maximize / …). The rest is
 * {@link TilingTileSpec}, the part the engine reads.
 */
export interface TilingTile extends TilingTileSpec {
  /** Rich body a custom `renderTile` reads. */
  content?: React.ReactNode;
  /**
   * Optional custom chrome for the pane titlebar middle slot — rendered
   * between the title (left) and native window controls (right: W/H/max, …).
   * The default tile (and the `TilingPaneTitleBarContent` primitive for custom
   * `renderTile` panes) stop pointer-down propagation so interacting with this
   * content does not start a drag. Omit for a title-only header (existing
   * themes unchanged).
   */
  titleBarContent?: React.ReactNode;
}

/**
 * One member of a tabbed group, as seen by a custom `renderTile` through
 * {@link TilingRenderTileGroupContext.members}. Mirrors what the built-in
 * group tab strip paints per tab: the member's identity, its resolved tile
 * payload, its 1-based position (the `group-tab-jump` operand — also the
 * keyboard `Alt+<n>` label), and whether it is the active (rendered) member.
 */
export interface TilingGroupMemberView {
  /** The member's leaf node id. */
  readonly leafId: string;
  /** The tile id the member's leaf points at. */
  readonly tileId: string;
  /** The resolved tile payload, or `null` when the tile map has no match. */
  readonly tile: TilingTile | null;
  /**
   * 1-based position in the group's member order — the operand
   * {@link TilingRenderTileGroupContext.activateMember} takes (and the number
   * the built-in strip / keyboard `Alt+<n>` jump display).
   */
  readonly memberNumber: number;
  /** Whether this member is the group's active (rendered) member. */
  readonly isActive: boolean;
}

/**
 * Group context on {@link TilingRenderTileProps.group}: present when the pane
 * being rendered is a tabbed group's ACTIVE member (the only member that
 * renders, per the stacking contract), `null` for loose leaves. A custom pane
 * uses it to paint its own
 * group chrome (tabs, member list, eject/ungroup controls) instead of the
 * built-in strip — typically with the strip suppressed via the `grouping`
 * capability's `showGroupTabStrip: false`.
 *
 * The callbacks route through the SAME internal command router the built-in
 * strip and the keyboard layer use (`group-tab-jump` / `remove-from-group` /
 * `ungroup`), so capability gating and observability stay uniform.
 */
export interface TilingRenderTileGroupContext {
  /** The group node id. */
  readonly groupId: string;
  /** The group's members in member order (see {@link TilingGroupMemberView}). */
  readonly members: ReadonlyArray<TilingGroupMemberView>;
  /**
   * Activate the member at `memberNumber` (1-based; a
   * {@link TilingGroupMemberView.memberNumber}) — dispatches `group-tab-jump`.
   */
  readonly activateMember: (memberNumber: number) => void;
  /**
   * Eject the member with `leafId` from the group (it re-seats as a loose
   * pane) — dispatches `remove-from-group`.
   */
  readonly removeMember: (leafId: string) => void;
  /** Dissolve the whole group into loose panes — dispatches `ungroup`. */
  readonly ungroup: () => void;
}
