/** The strip's sizes and its theme tokens as styles. */
import type * as React from "react";
import type { ResolvedTilingGroupTabStripTheme } from "../types";

export const TAB_MIN_WIDTH_PX: number = 56;
const TAB_STRIP_NESTED_SHORTEN_PX: number = 4;
const TAB_STRIP_NESTED_INDENT_PX: number = 18;
const TAB_RAIL_PADDING_PX: number = 2;

/** Rendered strip height: nested tier is the height token minus 4px. */
export function tabStripRenderedHeight(height: number, nested: boolean): number {
  return nested ? Math.max(0, height - TAB_STRIP_NESTED_SHORTEN_PX) : height;
}

export function stripThemeStyle(
  theme: ResolvedTilingGroupTabStripTheme,
  height: number,
  nested: boolean,
): React.CSSProperties {
  return {
    height,
    boxSizing: "border-box",
    background: theme.background,
    borderColor: theme.borderColor,
    borderStyle: "solid",
    borderTopWidth: 0,
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 1,
    fontFamily: theme.fontFamily,
    fontSize: theme.fontSize,
    letterSpacing: theme.letterSpacing,
    gap: theme.gap,
    paddingLeft: nested ? TAB_STRIP_NESTED_INDENT_PX : theme.paddingX,
    paddingRight: theme.paddingX,
    position: "relative",
    zIndex: 1,
    ["--hpt-group-tab-strip-background" as string]: theme.background,
    ["--hpt-group-tab-strip-border" as string]: theme.borderColor,
    ["--hpt-group-tab-color" as string]: theme.tabColor,
    ["--hpt-group-tab-hover-color" as string]: theme.tabHoverColor,
    ["--hpt-group-tab-active-color" as string]: theme.tabActiveColor,
    ["--hpt-group-tab-background" as string]: theme.tabBackground,
    ["--hpt-group-tab-active-background" as string]: theme.tabActiveBackground,
    ["--hpt-group-tab-accent" as string]: theme.accent,
    ["--hpt-group-tab-font-family" as string]: theme.fontFamily,
    ["--hpt-group-tab-font-size" as string]: theme.fontSize,
    ["--hpt-group-tab-letter-spacing" as string]: theme.letterSpacing,
    ["--hpt-group-tab-radius" as string]: theme.radius,
    ["--hpt-group-tab-gap" as string]: theme.gap,
    ["--hpt-group-tab-padding-x" as string]: theme.paddingX,
    ["--hpt-group-tab-control" as string]: theme.controlColor,
    ["--hpt-group-tab-control-hover" as string]: theme.controlHoverColor,
    ["--hpt-group-tab-strip-height" as string]: `${height}px`,
    ["--hpt-group-tab-rail-background" as string]: theme.railBackground,
    ["--hpt-group-tab-rail-border" as string]: theme.railBorderColor,
    ["--hpt-group-tab-nested-active-background" as string]: theme.nestedTabActiveBackground,
    ["--hpt-group-tab-nested-active-color" as string]: theme.nestedTabActiveColor,
    ["--hpt-tab-strip-nested" as string]: nested ? "true" : "false",
  };
}

export function railThemeStyle(theme: ResolvedTilingGroupTabStripTheme): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    boxSizing: "border-box",
    minWidth: 0,
    maxWidth: "100%",
    flex: "0 1 auto",
    overflow: "hidden",
    padding: TAB_RAIL_PADDING_PX,
    gap: theme.gap,
    background: theme.railBackground,
    borderColor: theme.railBorderColor,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: `calc(${theme.radius} + 2px)`,
    ["--hpt-group-tab-rail-background" as string]: theme.railBackground,
    ["--hpt-group-tab-rail-border" as string]: theme.railBorderColor,
  };
}
