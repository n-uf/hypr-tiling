import { cn } from "../cn";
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
  return flags.isInvalidDrop ? theme.paneShell.invalidDropRing : "";
}

/**
 * The class the renderer dims a control the router refuses with: `filter: opacity(var(--hpt-control-dim, 0.38))` in the
 * chrome stylesheet (`renderer/chrome-interaction-css.ts`). It does not touch the element's own `opacity`, which a
 * theme may use to reveal its controls. A theme's `controlDisabled` token sets `--hpt-control-dim`; the value 1 turns
 * the dim off.
 */
export const DEAD_CONTROL_DIM = "hpt-control-dim";

/** The rest of a dead control's look when a theme sets none: the dim itself comes from `DEAD_CONTROL_DIM`. */
const DEFAULT_CONTROL_DISABLED = "hpt-pane-control-refused";

/**
 * The classes of a header control the command router refuses: the theme's `paneHeader.controlDisabled`, or the
 * fallback a theme that omits it gets.
 */
export function resolveControlDisabled(theme: TilingTheme): string {
  return theme.paneHeader.controlDisabled ?? DEFAULT_CONTROL_DISABLED;
}

/**
 * Resolve a theme's drag-state chrome: every `theme.dragChrome` token a theme
 * omits is filled from a default — a soft drop shadow under the lifted pane,
 * an orange drop indicator (a colour no pane accent uses), and no drop-target
 * highlight (the drop preview shows the destination). The defaults are classes
 * of the library's style sheet: a built-in theme, and one made from it, draws
 * them with its own values, any other theme with neutral ones. Pure +
 * referentially cheap (no memo needed; callers may still `useMemo` on
 * `theme`).
 */
export function resolveDragChrome(
  theme: TilingTheme,
): TilingThemeDragChromeTokens {
  const overrides: Partial<TilingThemeDragChromeTokens> =
    theme.dragChrome ?? {};
  return {
    liftedPane: overrides.liftedPane ?? "hpt-lifted-pane",
    dropIndicator: overrides.dropIndicator ?? "hpt-drop-indicator",
    sourcePane: overrides.sourcePane ?? "hpt-source-pane",
    dropTarget: overrides.dropTarget ?? "",
    dropIntentLayer: overrides.dropIntentLayer ?? "hpt-drop-intent-layer",
    cursorBadge: overrides.cursorBadge ?? "hpt-cursor-badge",
    cursorBadgeValid: overrides.cursorBadgeValid ?? "hpt-cursor-valid",
    cursorBadgeInvalid: overrides.cursorBadgeInvalid ?? "hpt-cursor-invalid",
    cursorBadgeNeutral: overrides.cursorBadgeNeutral ?? "hpt-cursor-neutral",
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

/**
 * The class that puts an accent's `--hpt-accent-*` values on an element, as `data-hpt-accent` does, so a class below
 * draws the accent wherever a host uses it. With no accent an element keeps the root's (cyan).
 */
export function resolveAccentSurfaceClass(accent: TilingTileAccent | undefined): string {
  return accent == null ? "" : `hpt-accent-${accent}`;
}

/** Title text in the accent. */
export function resolveAccentTextClass(accent: TilingTileAccent | undefined): string {
  return cn("hpt-accent-text", resolveAccentSurfaceClass(accent));
}

/** The focused pane's frame: a glow, or a recoloured hairline, as the theme mixes it. */
export function resolveAccentFocusClass(accent: TilingTileAccent | undefined): string {
  return cn("hpt-pane-focused", resolveAccentSurfaceClass(accent));
}

/** The active tab, switcher card or group member. */
export function resolveAccentTabClass(accent: TilingTileAccent | undefined): string {
  return cn("hpt-tab-active", resolveAccentSurfaceClass(accent));
}
