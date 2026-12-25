/** What a theme puts on a renderer's root, and how classes are joined under it. */
import type * as React from "react";
import type { TilingThemeId } from "../../engine/types";
import { cn } from "../cn";
import type { TilingTheme } from "./tokens";

/**
 * Names the built-in theme a theme's tokens come from. A symbol key: a host makes a theme by spreading a built-in one,
 * and the spread keeps it whatever id and tokens the host replaces, so the host's theme keeps the built-in's `--hpt-*`
 * values. `Symbol.for`, as a page can load two copies of the package.
 */
export const THEME_BASE: unique symbol = Symbol.for("@n-uf/hypr-tiling/theme-base");

/** The built-in theme under `theme`, or `"custom"` for one written from nothing. */
function themeBaseOf(theme: TilingTheme): TilingThemeId | "custom" {
  return (theme as TilingTheme & { readonly [THEME_BASE]?: TilingThemeId })[THEME_BASE] ?? "custom";
}

/** The attributes that select a theme's custom properties in the style sheet. */
export interface ThemeRootAttributes {
  readonly "data-hpt-theme": string;
  readonly "data-hpt-theme-base": string;
}

export function themeRootAttributes(theme: TilingTheme): ThemeRootAttributes {
  return { "data-hpt-theme": theme.id, "data-hpt-theme-base": themeBaseOf(theme) };
}

/** A root's inline style: the theme's own custom properties, then `style`. One object, or `undefined` where both are empty. */
export function themeRootStyle(theme: TilingTheme, style?: React.CSSProperties): React.CSSProperties | undefined {
  return theme.vars == null ? style : { ...(theme.vars as React.CSSProperties), ...style };
}

/** How the renderer joins a theme's classes with its own and each other's: the theme's `join`, else in order. */
export function themeJoin(theme: TilingTheme): (...classes: ReadonlyArray<string | false | null | undefined>) => string {
  return theme.join ?? cn;
}
