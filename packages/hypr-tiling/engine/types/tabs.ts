/** The two built-in tab strips: what they list, and their look. Their label renderers are the view's. */

/**
 * One entry of the top-level pane tab strip: one per slot (see
 * `readNumberedPaneIds`). A group contributes a single tab, for its shown
 * member: the maximized member when the maximize is in the group, otherwise
 * its shown tab. A click dispatches `focus-jump` with `ordinal`.
 */
export interface TilingPaneTab {
  /** Leaf id of the pane this tab stands for. */
  leafId: string;
  /** Tile id that leaf displays. */
  tileId: string;
  /** Tile title, or the leaf id when the tile has no title. */
  title: string;
  /** Whether this tab's leaf is the focused pane. */
  active: boolean;
  /** Whether this tab's leaf is the maximized pane. */
  maximized: boolean;
  /**
   * The pane number: 1-based position in slot order, the number `Alt+N`,
   * `focus-jump`, the switcher card and `paneOrdinal` use for this pane.
   */
  ordinal: number;
  /** Group id when this tab stands for a group; `null` for a loose leaf. */
  groupId: string | null;
  /** Group member count when grouped; `1` for a loose leaf. */
  memberCount: number;
}

/** One member of a built-in group tab strip, as a custom tab label sees it. */
export interface TilingGroupTabMember {
  /** Group-member leaf id. */
  id: string;
  /** Tile id the member displays. */
  tileId: string;
  /** Tile title, or the tile id when the tile has no title. */
  title: string;
  /** Whether this member is the group's active member. */
  active: boolean;
}

/**
 * CSS-value tokens for the built-in group tab strip. Every field is optional;
 * omitted tokens resolve to the library default (dark row, quiet active pill).
 * Applied as CSS custom properties on the strip element.
 */
export interface TilingGroupTabStripTheme {
  /** Strip row background. */
  background?: string;
  /** Strip row hairline border color. */
  borderColor?: string;
  /** Inactive tab label color. */
  tabColor?: string;
  /** Inactive tab label color on hover. */
  tabHoverColor?: string;
  /** Active tab label color (standalone / pane strip). */
  tabActiveColor?: string;
  /** Inactive tab background. */
  tabBackground?: string;
  /** Active tab background (standalone / pane strip). */
  tabActiveBackground?: string;
  /** Keyboard `:focus-visible` outline color. */
  accent?: string;
  /** Tab label font family. */
  fontFamily?: string;
  /** Tab label font size (CSS length). */
  fontSize?: string;
  /** Tab label letter spacing (CSS length). */
  letterSpacing?: string;
  /** Tab (pill) corner radius (CSS length). Rail uses `radius + 2`. */
  radius?: string;
  /** Gap between pills inside the rail (CSS length). */
  gap?: string;
  /** Horizontal padding of the strip row (CSS length). */
  paddingX?: string;
  /** Eject / ungroup control color. */
  controlColor?: string;
  /** Eject / ungroup control color on hover. */
  controlHoverColor?: string;
  /** Rounded rail background behind the pills. */
  railBackground?: string;
  /** Rounded rail 1px border color. Omitted → `borderColor`. */
  railBorderColor?: string;
  /** Active pill background when the group strip is the nested tier. */
  nestedTabActiveBackground?: string;
  /** Active pill label color when the group strip is the nested tier. Omitted → `tabActiveColor`. */
  nestedTabActiveColor?: string;
}

/** Fully resolved {@link TilingGroupTabStripTheme} (every token set). */
export interface ResolvedTilingGroupTabStripTheme {
  /** Strip row background. */
  background: string;
  /** Strip row hairline border color. */
  borderColor: string;
  /** Inactive tab label color. */
  tabColor: string;
  /** Inactive tab label color on hover. */
  tabHoverColor: string;
  /** Active tab label color (standalone / pane strip). */
  tabActiveColor: string;
  /** Inactive tab background. */
  tabBackground: string;
  /** Active tab background (standalone / pane strip). */
  tabActiveBackground: string;
  /** Keyboard `:focus-visible` outline color. */
  accent: string;
  /** Tab label font family. */
  fontFamily: string;
  /** Tab label font size (CSS length). */
  fontSize: string;
  /** Tab label letter spacing (CSS length). */
  letterSpacing: string;
  /** Tab (pill) corner radius (CSS length). Rail uses `radius + 2`. */
  radius: string;
  /** Gap between pills inside the rail (CSS length). */
  gap: string;
  /** Horizontal padding of the strip row (CSS length). */
  paddingX: string;
  /** Eject / ungroup control color. */
  controlColor: string;
  /** Eject / ungroup control color on hover. */
  controlHoverColor: string;
  /** Rounded rail background behind the pills. */
  railBackground: string;
  /** Rounded rail 1px border color. */
  railBorderColor: string;
  /** Active pill background when the group strip is the nested tier. */
  nestedTabActiveBackground: string;
  /** Active pill label color when the group strip is the nested tier. */
  nestedTabActiveColor: string;
}

/** Built-in top-level pane tab strip, without its label renderer. Omitted fields take the pane-strip defaults. */
export interface TilingPaneTabStripOptions {
  /** `"top"` (default): above the tiling viewport. `"bottom"`: under it. */
  placement?: "top" | "bottom";
  /** Strip height in CSS pixels. Default `28`. */
  height?: number;
  /** CSS-value tokens over the pane-strip defaults. */
  theme?: TilingGroupTabStripTheme;
}

/** Resolved {@link TilingPaneTabStripOptions}. */
export interface ResolvedTilingPaneTabStripOptions {
  /** Above or under the viewport. */
  placement: "top" | "bottom";
  /** Strip height in CSS pixels. */
  height: number;
  /** Every token set. */
  theme: ResolvedTilingGroupTabStripTheme;
}

/** Built-in group tab strip, without its label renderer. Omitted fields take the group-strip defaults. */
export interface TilingGroupTabStripOptions {
  /** `"top"` (default): above the pane header. `"bottom"`: under the pane body. */
  placement?: "top" | "bottom";
  /** Strip height in CSS pixels. Default `28`. */
  height?: number;
  /** Show the ungroup control. Default `true`. */
  showUngroup?: boolean;
  /** Show the control that ejects the active member. Default `true`. */
  showEject?: boolean;
  /** CSS-value tokens over the group-strip defaults. */
  theme?: TilingGroupTabStripTheme;
}

/** Resolved {@link TilingGroupTabStripOptions}. */
export interface ResolvedTilingGroupTabStripOptions {
  /** Above the pane header or under the pane body. */
  placement: "top" | "bottom";
  /** Strip height in CSS pixels. */
  height: number;
  /** The ungroup control renders. */
  showUngroup: boolean;
  /** The eject control renders. */
  showEject: boolean;
  /** Every token set. */
  theme: ResolvedTilingGroupTabStripTheme;
}
