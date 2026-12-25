import { cn } from "../cn";
import { accentHue, type TilingAccentHue } from "../../engine/accent-hues";
import {
  DEFAULT_WORKSPACE_TRANSITION_DURATION_MS,
  DEFAULT_WORKSPACE_TRANSITION_EASING,
} from "../../engine/workspace-transition";
import type {
  PaneDropAffordanceFlags,
  TilingTheme,
  TilingThemeDividerTokens,
  TilingThemeDragChromeTokens,
  TilingThemeFoldTokens,
  TilingThemeGroupTokens,
  TilingThemeId,
  TilingThemePaneHeaderTokens,
  TilingThemePaneShellTokens,
  TilingThemeRootTokens,
  TilingThemeTopBarTokens,
  TilingThemeWorkspaceTransitionTokens,
  TilingTileAccent,
} from "./tokens";

export type {
  PaneDropAffordanceFlags,
  TilingTheme,
  TilingThemeDividerTokens,
  TilingThemeDragChromeTokens,
  TilingThemeFoldTokens,
  TilingThemeGroupTokens,
  TilingThemeId,
  TilingThemePaneHeaderTokens,
  TilingThemePaneShellTokens,
  TilingThemeRootTokens,
  TilingThemeTopBarTokens,
  TilingThemeWorkspaceTransitionTokens,
  TilingTileAccent,
};

/**
 * The drop-affordance ring classes a pane shell wears during a drag.
 *
 * Per the focus-follows-dragged-pane rule: during a drag the SOLE pane
 * affordance belongs to the dragged pane (lifted, wearing the focus frame), and
 * the destination is conveyed by the drop preview. So no other pane is
 * highlighted: `isDropEligible`, `isHoveringDropCandidate`, and
 * `isDropTarget` are accepted (the shell still computes them) but deliberately
 * paint nothing. The faint dashed eligibility hint that used to mark every
 * candidate re-introduced a focus-like highlight on other panes and was removed.
 *
 * Retained, because it never reuses the focus color: the rose INVALID-drop ring
 * (an error color, semantically distinct).
 */
export function resolvePaneDropAffordanceClasses(
  theme: TilingTheme,
  flags: PaneDropAffordanceFlags,
): string {
  return cn(flags.isInvalidDrop ? theme.paneShell.invalidDropRing : "");
}

/**
 * How the renderer dims a control the router refuses: `filter: opacity(var(--hpt-control-dim, 0.38))` after every
 * filter variable a theme's utilities set (`drop-shadow-*`, `grayscale`, ... all write the same variables, in
 * Tailwind 3.4 and 4), and `!important`, so a `dark:` or breakpoint filter class cannot un-dim it. It does not touch the
 * element's own `opacity`, which a theme may use to reveal its controls. A theme's `controlDisabled` token sets
 * `--hpt-control-dim`; the value 1 turns the dim off. Kept as one literal string so a consumer's Tailwind content
 * scan finds it.
 */
export const DEAD_CONTROL_DIM =
  "![filter:var(--tw-blur,)_var(--tw-brightness,)_var(--tw-contrast,)_var(--tw-grayscale,)_var(--tw-hue-rotate,)_var(--tw-invert,)_var(--tw-saturate,)_var(--tw-sepia,)_var(--tw-drop-shadow,)_opacity(var(--hpt-control-dim,0.38))]";

/** The rest of a dead control's look when a theme sets none: the dim itself comes from `DEAD_CONTROL_DIM`. */
const DEFAULT_CONTROL_DISABLED = "cursor-not-allowed";

/**
 * The classes of a header control the command router refuses: the theme's `paneHeader.controlDisabled`, or the
 * fallback a theme that omits it gets.
 */
export function resolveControlDisabled(theme: TilingTheme): string {
  return theme.paneHeader.controlDisabled ?? DEFAULT_CONTROL_DISABLED;
}

/**
 * Resolve a theme's drag-state chrome: every `theme.dragChrome` token a theme
 * omits is filled from a neutral default — a soft drop shadow under the
 * lifted pane, an orange drop indicator (a colour no pane accent uses), and
 * no drop-target highlight (the drop preview shows the destination). Pure +
 * referentially cheap (no memo needed; callers may still `useMemo` on
 * `theme`). Tokens are Tailwind-JIT literals.
 */
export function resolveDragChrome(
  theme: TilingTheme,
): TilingThemeDragChromeTokens {
  const overrides: Partial<TilingThemeDragChromeTokens> =
    theme.dragChrome ?? {};
  return {
    liftedPane:
      overrides.liftedPane ?? "drop-shadow-[0_18px_24px_rgba(0,0,0,0.45)]",
    dropIndicator:
      overrides.dropIndicator ??
      "rounded-lg border border-orange-400/80 bg-orange-400/[0.12] shadow-[0_0_0_3px_rgba(251,146,60,0.14),0_0_24px_rgba(251,146,60,0.3)]",
    sourcePane: overrides.sourcePane ?? "opacity-60",
    dropTarget: overrides.dropTarget ?? "",
    dropIntentLayer: overrides.dropIntentLayer ?? "rounded-lg border",
    cursorBadge:
      overrides.cursorBadge ?? "rounded-full border backdrop-blur-[1px]",
    cursorBadgeValid:
      overrides.cursorBadgeValid ??
      "border-cyan-300/80 bg-cyan-500/20 text-cyan-100 shadow-[0_0_14px_rgba(34,211,238,0.55)]",
    cursorBadgeInvalid:
      overrides.cursorBadgeInvalid ??
      "border-rose-400/80 bg-rose-500/20 text-rose-100 shadow-[0_0_14px_rgba(244,63,94,0.5)]",
    cursorBadgeNeutral:
      overrides.cursorBadgeNeutral ??
      "border-slate-300/70 bg-slate-900/70 text-slate-100 shadow-[0_4px_12px_rgba(2,6,23,0.55)]",
  };
}

/**
 * Resolve a theme's workspace-switch motion tokens. Omitted fields fall
 * back to 200 ms and a snappy decel so a theme that passes nothing
 * never invents a look it did not author. Pure.
 */
export function resolveWorkspaceTransition(
  theme: TilingTheme,
): TilingThemeWorkspaceTransitionTokens {
  const overrides: Partial<TilingThemeWorkspaceTransitionTokens> =
    theme.workspaceTransition ?? {};
  return {
    durationMs:
      overrides.durationMs ?? DEFAULT_WORKSPACE_TRANSITION_DURATION_MS,
    easing: overrides.easing ?? DEFAULT_WORKSPACE_TRANSITION_EASING,
  };
}

/** Accent border tint for resting panes. */
export function resolveAccentSurfaceBorder(
  accent: TilingTileAccent | undefined,
): string {
  return accentHue(accent).surfaceBorder;
}

/** Accent title-text class. */
export function resolveAccentTextClass(
  accent: TilingTileAccent | undefined,
): string {
  return accentHue(accent).text;
}

/** Soft single-stroke box-shadow focus glow for neon-terminal panes. */
export function resolveAccentFocusGlowSoft(
  accent: TilingTileAccent | undefined,
): string {
  return accentHue(accent).focusGlowSoft;
}

/** Hairline border focus recolor for clean-flat panes. */
export function resolveAccentFocusBorder(
  accent: TilingTileAccent | undefined,
): string {
  return accentHue(accent).focusBorder;
}

/** Active tab chip composition with standard accent fill. */
export function resolveAccentTabActive(
  accent: TilingTileAccent | undefined,
): string {
  const hue: TilingAccentHue = accentHue(accent);
  return cn(hue.tabBorder, hue.tabBg, hue.textStrong);
}

/** Active tab chip composition with soft accent fill. */
export function resolveAccentTabActiveSoft(
  accent: TilingTileAccent | undefined,
): string {
  const hue: TilingAccentHue = accentHue(accent);
  return cn(hue.tabBorder, hue.tabBgSoft, hue.textStrong);
}
