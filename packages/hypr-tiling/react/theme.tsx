"use client";

import * as React from "react";

import { cn } from "./cn";
import {
  accentHue,
  type TilingAccentHue,
} from "../engine/accent-hues";
import type {
  TilingTileAccent,
  TilingThemeId,
} from "../engine/types";
import {
  DEFAULT_WORKSPACE_TRANSITION_DURATION_MS,
  DEFAULT_WORKSPACE_TRANSITION_EASING,
} from "../engine/workspace-transition";

/**
 * hypr-tiling theme engine.
 *
 * The renderer paints every visual surface from a single resolved
 * `TilingTheme` instead of inline Tailwind class strings. A theme is a typed
 * bundle of class-string tokens (one group per surface) plus a small set of
 * accent-composition resolvers that decide HOW a pane's per-pane accent
 * (`TilingTileAccent`) tints the themed chrome. Themes are pure data +
 * pure functions — no component owns visual constants anymore.
 *
 * Why class-token strings (not CSS variables): the renderer is class-driven
 * and Tailwind's JIT must statically see every utility. Every token is a
 * literal string declared in THIS library file, so the JIT emits all of them
 * for any consumer regardless of which theme is active at runtime. CSS
 * variables would move color decisions out of the type system and defeat the
 * closed-union exhaustiveness the rest of the renderer relies on.
 *
 * That JIT constraint is independent of where the custom drag cursor mounts.
 * Host CSS that scopes tokens via CSS variables, `data-theme`, or a scoped
 * `dark` class must redirect the overlay portal container
 * (`TilingRendererProps.overlayPortalContainer`) so those inherited values
 * reach the cursor overlay. Default remains `document.body`. (A dragged pane
 * is the real pane, inside the renderer: it inherits like any pane.)
 */

/**
 * `TilingThemeId` (the closed built-in-theme union) is defined in `./types` as
 * the central contract; re-exported here so theme consumers can import it
 * alongside the registry. Adding a member there forces `TILING_THEME_REGISTRY`
 * to cover it (the `Record` type fails to compile until the theme is filled in).
 */
export type { TilingThemeId };

/**
 * Renderer-root + viewport surfaces.
 *
 * Gap flanks (divider margins / static spacers) and rounded-pane corner
 * gutters show whatever paints here. Prefer `bg-transparent` so the host
 * chrome shows through; set an opaque bg only when the tiling surface is a
 * self-contained canvas (neon-terminal). Consumers can override via the
 * `theme` prop without forking the library.
 */
export interface TilingThemeRootTokens {
  /** Outer renderer container: bg/gradient, radius, padding, outline. */
  readonly container: string;
  /** Inner viewport (where the pane tree lays out): bg + radius. */
  readonly viewport: string;
}

/** Pane host shell surfaces + interaction-state rings. */
export interface TilingThemePaneShellTokens {
  /**
   * Pane article shell: bg/gradient, radius, shadow/rim, backdrop-filter. A
   * fold's spines and the workspace swipe's card take it too: in a surface of
   * your own, a text colour here is theirs.
   */
  readonly surface: string;
  /** Pane body scroll region text color/leading. */
  readonly bodyText: string;
  /** Pane subtitle text color. */
  readonly subtitleText: string;
  /** Ring on an invalid drop target. */
  readonly invalidDropRing: string;
}

/** Pane header chrome — resting + focused + the per-pane control buttons. */
export interface TilingThemePaneHeaderTokens {
  /** Resting header bar: border-b, bg, inset sheen. */
  readonly base: string;
  /** Additive classes when the pane is focused. */
  readonly focused: string;
  /** Pane title base typography (accent color applied separately). */
  readonly titleText: string;
  /**
   * Resting header control button (maximize etc.), live or refused: the look both share. What only a live control
   * does goes in `controlIdleEnabled`; the keyboard focus look goes in `controlFocus`.
   */
  readonly controlIdle: string;
  /**
   * The keyboard focus look of the header controls. The renderer always applies it, to every header control in every
   * state (collapse, maximize, the acquire-space arrows, the sizing keys, Group; live, refused or drawn pressed), so a
   * theme writes its own `focus-visible:` variants in it (`focus-visible:ring-2 focus-visible:ring-cyan-300/60`).
   * The chrome stylesheet removes the browser's outline inside the tiling root, so a control shows keyboard focus only
   * as the theme draws it. Optional: a theme that omits it adds nothing here; a `focus-visible:` class it keeps in
   * `controlIdle` still reaches the controls that take `controlIdle`, as written.
   */
  readonly controlFocus?: string;
  /**
   * Active/pressed header control button, live or refused: the look both share. What only a live pressed control
   * does goes in `controlActiveEnabled`.
   */
  readonly controlActive: string;
  /**
   * What only a live header control at rest does: its hover and press classes and its pointer cursor
   * (`hover:bg-white/10 active:bg-white/20 cursor-pointer`). The renderer adds it after `controlIdle` on a control
   * the command router runs, and never on one it refuses, so a refused control never lights up or presses in. The
   * renderer chooses between a theme's tokens and never edits one: a class in `controlIdle` reaches a refused
   * control as written, a hover class included. Optional: a theme that omits it adds nothing, and its controls,
   * refused ones included, react to the pointer exactly as `controlIdle` says.
   */
  readonly controlIdleEnabled?: string;
  /**
   * What only a live header control drawn pressed does, as `controlIdleEnabled` is for one at rest: added after
   * `controlActive` on a live control, never on a refused one. The selection's Group control, always drawn pressed and
   * live, takes it too. Optional: a theme that omits it adds nothing.
   */
  readonly controlActiveEnabled?: string;
  /**
   * A header control the command router refuses (an acquire-space arrow toward an edge the pane already reaches):
   * drawn in place with `aria-disabled="true"`, with its state's token (`controlIdle`, or `controlActive` when drawn
   * pressed; the arrows draw neither), then these classes, then the renderer's dim. It never gets
   * `controlIdleEnabled` or `controlActiveEnabled`. Optional: a theme that omits it gets `cursor-not-allowed`.
   *
   * `aria-disabled="true"` is on a refused control and on no live one: the fact a theme can style itself, with
   * `aria-disabled:` classes or a selector of its own (`[aria-disabled="true"]`), for example to guard hover
   * classes it keeps in `controlIdle`.
   *
   * The dim is `filter: opacity(var(--hpt-control-dim, 0.38))`. The value 1 turns it off:
   * `[--hpt-control-dim:1]` in this token leaves the whole look of a refused control to the theme. Another value
   * changes the amount (`[--hpt-control-dim:0.5]`). It composes with the theme's own filter utilities
   * (`drop-shadow-*`, `grayscale`, `brightness-*`, `blur-*`, also under a variant such as `dark:` or
   * `focus-visible:`): it reads their variables and is `!important`, so no variant undoes it. It needs Tailwind's
   * base layer (v3) for the filter variables' reset: without it, an ancestor's `blur-*` is inherited by the dim's
   * `var()` reads. It leaves the element's own `opacity` alone, so a refused control appears and disappears with its
   * live siblings when a theme reveals its controls with `opacity-*` (`opacity-0 group-hover:opacity-100`). While a
   * refused control has keyboard focus, the dim moves to its child elements, so its keyboard ring, background and
   * border are drawn at full strength (a dimmed ring would fall below 3:1 against the header). Bare text inside a
   * control has no element to dim and would be drawn at full strength while focused, so the default tile draws the
   * glyph of every control it can refuse in a `<span>`.
   *
   * What still clashes: an `opacity-*` class in this token replaces a reveal; a class of its own that sets
   * `filter` directly (`filter-none`, `[filter:…]`) is overridden by the dim; `backdrop-filter` is unaffected. A
   * `filter` makes the control the containing block of its `position: fixed` and `absolute` descendants, so such a
   * child of a refused control, a badge for example, is placed against the control; `[--hpt-control-dim:1]` turns
   * the dim's effect off but not its `filter`, so this holds with it too.
   *
   * The renderer joins the classes with tailwind-merge, in this order: its own, `controlFocus`, the state's token,
   * then the live-only token or this one and the dim. Where two of them set the same property, the later one wins.
   */
  readonly controlDisabled?: string;
  /**
   * Additive header classes when the pane is part of the Alt/Opt+click
   * multi-selection set. Deliberately NEUTRAL (no accent) so it never collides
   * with the accent focus frame — multi-selection and focus are orthogonal
   * states a pane can hold simultaneously.
   */
  readonly selected: string;
  /**
   * The small neutral "selected" check affordance rendered in the header of a
   * multi-selected pane. Neutral tone, distinct from any accent control.
   */
  readonly selectedBadge: string;
}

/**
 * Drag-state chrome — how the rearrange drag LOOKS around the pane shell: the
 * lifted pane's elevation, the drop indicator, the picked-up source pane's
 * dimming (preview mode), the drop-target highlight, and the pointer-pinned
 * drag-cursor badge. Every renderer-painted drag surface reads these tokens
 * (never an inline class string), so a host can restyle the drag without CSS
 * overrides against `[data-hpt-leaf-raised]` / `[data-hpt-drop-indicator]`.
 *
 * `TilingTheme.dragChrome` is OPTIONAL and PARTIAL: `resolveDragChrome(theme)`
 * fills every omitted token from a neutral default. The built-in neon-terminal
 * look is expressed purely through this slot. Tokens stay literal class
 * strings (Tailwind JIT).
 */
export interface TilingThemeDragChromeTokens {
  /**
   * The dragged pane's LEAF WRAPPER from the lift until its drop settle ends
   * (it is also raised above every other pane): the lifted look, typically a
   * `drop-shadow` filter, which follows the pane as it is drawn mid-glide.
   * Keep it a shadow, not a size or opacity change: the pane is held 1:1.
   */
  readonly liftedPane: string;
  /**
   * The drop indicator (`dragPreview: "indicator"`): the box drawn at the exact
   * rect the dragged pane will land in, above the resting panes and below the
   * dragged one. A colour no pane uses, a translucent fill, a soft halo,
   * rounded. The renderer adds `pointer-events: none` and the position.
   */
  readonly dropIndicator: string;
  /**
   * The picked-up SOURCE pane as a whole (applied by the renderer to the leaf
   * wrapper, so it dims a custom `renderTile` and the default tile alike): a
   * single opacity, never a per-part (title-only) dim. Preview drag mode only —
   * in live mode the pane is lifted, never dimmed.
   */
  readonly sourcePane: string;
  /**
   * The resolved DROP-TARGET leaf wrapper. Default `""`: the drop preview
   * shows the destination, so no other pane is highlighted. A host may opt
   * into a highlight.
   */
  readonly dropTarget: string;
  /**
   * The default tile's drop-intent overlay FRAME (edge/center zone hints): its
   * radius + border width. Colors come from the observability layer.
   */
  readonly dropIntentLayer: string;
  /**
   * Drag-cursor badge (the pointer-pinned drop-validity affordance — insert /
   * swap / invalid / grab glyph) shape + base: radius, border width, backdrop.
   */
  readonly cursorBadge: string;
  /** Cursor badge surface / border / glyph color over a committable target. */
  readonly cursorBadgeValid: string;
  /** Cursor badge surface / border / glyph color over a blocked target. */
  readonly cursorBadgeInvalid: string;
  /** Cursor badge surface / border / glyph color with no target (grip). */
  readonly cursorBadgeNeutral: string;
}

/**
 * Workspace-switch motion tokens. Optional + partial — omitted fields
 * resolve through {@link resolveWorkspaceTransition} to the library defaults
 * (200 ms, a snappy decel). Same additive slot pattern as `dragChrome`.
 */
export interface TilingThemeWorkspaceTransitionTokens {
  /** Timed commit / cancel duration in milliseconds. Default 200. */
  readonly durationMs: number;
  /** CSS `<easing-function>` for the timed curve. */
  readonly easing: string;
}

/** Split-divider / gap handle chrome across visible + hidden states. */
export interface TilingThemeDividerTokens {
  /**
   * Structural base incl. focus-visible ring color. Include `box-border` +
   * `bg-clip-content` so the renderer can pad the full gutter hit-target while
   * chrome paints only the center `handleSizePx` content box.
   */
  readonly base: string;
  /** Visible + resizable handle (resting + hover). */
  readonly visibleInteractive: string;
  /** Visible but resize-disabled handle. */
  readonly visibleStatic: string;
  /** Hidden handle (no chrome, hit-area only). */
  readonly hidden: string;
}

/** Top-bar / tab-strip chrome. */
export interface TilingThemeTopBarTokens {
  /** Tab-strip container: border, bg, shadow, backdrop. */
  readonly container: string;
  /** Strip title text. */
  readonly titleText: string;
  /** Accent-picker group wrapper. */
  readonly pickerGroup: string;
  /** Switcher-control group wrapper (theme picker etc.). */
  readonly controlGroup: string;
  /** Tab chip base typography/layout. */
  readonly tabBase: string;
  /** Inactive tab chip. */
  readonly tabInactive: string;
  /** Centered pane-switcher overlay card. */
  readonly switcherCard: string;
  /** Switcher card when the pane is NOT selected. */
  readonly switcherCardInactive: string;
}

/** Tokens for a tab group's box. */
export interface TilingThemeGroupTokens {
  /** Classes on the group's box (its strip and its drawn member): border, radius, background, shadow. */
  readonly frame?: string;
}

/** Tokens for the spines of a folded layout. */
export interface TilingThemeFoldTokens {
  /**
   * Every spine segment's look, at rest and when it cannot open. Replaces the
   * pane shell classes a spine takes by default; the segment's layout classes
   * stay the library's. Name both a background and a text colour: without a
   * text colour, the label takes the page's.
   */
  readonly spine?: string;
  /**
   * What only a spine that opens does: hover and press classes and its
   * pointer cursor (`hover:bg-white/10 cursor-pointer`). Added after `spine`;
   * never on a spine that cannot open (focus selection off).
   */
  readonly spineEnabled?: string;
}

/**
 * A complete theme: the static surface token groups plus the accent-composition
 * resolvers. The resolvers are the contract for "how per-pane accents compose
 * with the theme" — each theme decides how much of an accent's hue/glow it
 * spends on the resting surface, title text, focus frame, and active tab.
 */
export interface TilingTheme {
  /**
   * The theme's id. A built-in theme uses a `TilingThemeId` member; a
   * consumer-authored theme mints its own id string (the `string & {}`
   * widening keeps built-in ids autocompletable while admitting any id).
   * `TILING_THEME_REGISTRY` stays keyed by the closed `TilingThemeId` union,
   * so the compile-time built-in coverage guarantee is unaffected.
   */
  readonly id: TilingThemeId | (string & {});
  /** Human-readable theme label (e.g. for a theme picker). */
  readonly label: string;
  /** Renderer-root + viewport surface tokens. */
  readonly root: TilingThemeRootTokens;
  /** Pane host shell surface + interaction-state tokens. */
  readonly paneShell: TilingThemePaneShellTokens;
  /** Pane header chrome tokens. */
  readonly paneHeader: TilingThemePaneHeaderTokens;
  /**
   * Drag-state chrome tokens (lifted pane, drop indicator, source dim, drop
   * target, cursor badge). Optional + partial — omitted tokens resolve through
   * `resolveDragChrome(theme)` to a neutral default.
   */
  readonly dragChrome?: Partial<TilingThemeDragChromeTokens>;
  /**
   * Workspace-switch slide / fade timing. Optional + partial — omitted
   * tokens resolve through `resolveWorkspaceTransition` to 200 ms and a
   * snappy decel. Built-in themes omit the slot (library defaults).
   */
  readonly workspaceTransition?: Partial<TilingThemeWorkspaceTransitionTokens>;
  /**
   * Workspace tab-strip `tablist` element classes, consumed by the headless
   * `useTilingWorkspaceTabs` / `TilingWorkspaceTabs` (`tablistProps.className`).
   * Optional — the strip is UNSTYLED until a theme (or the host) supplies the
   * `workspaceTab*` tokens, so a theme that omits them never shows a look it
   * did not author.
   */
  readonly workspaceTabs?: string;
  /** Every workspace `tab` element's resting classes (`tabProps.className`). */
  readonly workspaceTab?: string;
  /** Composed onto the ACTIVE workspace tab (`aria-selected="true"`). */
  readonly workspaceTabActive?: string;
  /** Composed onto the tab a dragged leaf is hovering (`data-drop-target`). */
  readonly workspaceTabDropTarget?: string;
  /** Split-divider / gap handle tokens. */
  readonly divider: TilingThemeDividerTokens;
  /** Top-bar / tab-strip chrome tokens. */
  readonly topBar: TilingThemeTopBarTokens;
  /** A tab group's box: its strip and its drawn member together. Optional: omitted, nothing is added. */
  readonly group?: TilingThemeGroupTokens;
  /** The spines of a folded layout. Optional: omitted, a spine takes the pane surface. */
  readonly fold?: TilingThemeFoldTokens;
  /** Resting pane accent composition (border tint + colored shadow). */
  readonly resolvePaneAccentSurface: (
    accent: TilingTileAccent | undefined,
  ) => string;
  /** Accent title-text color. */
  readonly resolveAccentText: (accent: TilingTileAccent | undefined) => string;
  /**
   * Full focused-pane frame. Prefer a SINGLE radius-following stroke
   * (`box-shadow` / one `border-*` recolor) — stacking `border` + `ring` (or
   * `outline`) at the corners produces square tick artifacts on rounded panes.
   */
  readonly resolveFocusFrame: (accent: TilingTileAccent | undefined) => string;
  /** Active tab / switcher / group-member chip. */
  readonly resolveTabActive: (accent: TilingTileAccent | undefined) => string;
}

/** Per-pane drag-affordance state the pane shell composes ring chrome from. */
export interface PaneDropAffordanceFlags {
  /** This pane is a drop-eligible candidate (any pane but the drag source). */
  readonly isDropEligible: boolean;
  /** The pointer is currently over this pane (the hover-target). */
  readonly isHoveringDropCandidate: boolean;
  /** This pane is the resolved, committable drop target. */
  readonly isDropTarget: boolean;
  /** This pane is an invalid drop target (e.g. the same-tile self-drop). */
  readonly isInvalidDrop: boolean;
}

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
 * Built-in theme: NEON-TERMINAL — the neon-terminal direction, REFINED and
 * dialed back from the original heavy look. Calmer glass (blur `xl`→`md`,
 * saturate `150`→`125`), softer drop shadows, a lower-contrast
 * focus glow (`focusGlowSoft` alone — a 1px box-shadow ring + soft bloom, no
 * stacked `border`/`ring`), and more disciplined accent use (resting panes wear
 * only a faint accent border — the colored shadow tint is dropped). Keeps the
 * direction; makes it tasteful. Default library theme.
 */
const NEON_TERMINAL_THEME: TilingTheme = {
  id: "neon-terminal",
  label: "neon terminal",
  root: {
    container:
      "flex h-full max-h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-xl bg-[linear-gradient(180deg,rgba(39,39,42,0.36),rgba(15,15,18,0.66))] p-1 outline-none",
    viewport:
      "relative isolate min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg bg-slate-950/50",
  },
  paneShell: {
    surface:
      "relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-2xl bg-[linear-gradient(155deg,rgba(48,53,66,0.55),rgba(12,14,19,0.66))] shadow-[0_12px_30px_-16px_rgba(2,6,23,0.6),inset_0_1px_0_rgba(255,255,255,0.08),inset_0_0_0_1px_rgba(255,255,255,0.05)] backdrop-blur-md backdrop-saturate-[1.25]",
    bodyText:
      "min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-1.5 font-mono text-[11px] leading-5 text-slate-200",
    subtitleText: "text-slate-400",
    invalidDropRing: "ring-2 ring-rose-300/60",
  },
  paneHeader: {
    base: "flex min-h-[42px] shrink-0 items-center justify-between border-b border-white/[0.07] bg-white/[0.04] px-3 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]",
    focused:
      "border-b-cyan-200/25 bg-cyan-500/[0.06] shadow-[inset_0_1px_0_rgba(56,189,248,0.10)]",
    titleText:
      "truncate font-mono text-[11px] font-semibold uppercase tracking-[0.16em]",
    controlIdle: "border-white/20 bg-slate-950/70 text-slate-300",
    controlFocus: "focus-visible:ring-2 focus-visible:ring-cyan-300/60",
    controlIdleEnabled: "hover:border-cyan-200/35 hover:bg-cyan-400/10 hover:text-cyan-50",
    controlActive:
      "border-cyan-100/60 bg-cyan-400/15 text-cyan-50 shadow-[0_0_8px_rgba(34,211,238,0.20)]",
    controlDisabled: "cursor-not-allowed",
    selected: "outline-dashed outline-1 -outline-offset-2 outline-slate-300/50",
    selectedBadge: "border border-slate-300/40 bg-slate-200/10 text-slate-200",
  },
  // The neon-terminal drag look — a deep slate drop shadow under the lifted
  // pane, an orange drop indicator, cyan/rose/slate cursor badge — is expressed
  // ENTIRELY through this slot (the renderer paints no drag chrome of its own).
  dragChrome: {
    liftedPane: "drop-shadow-[0_26px_32px_rgba(2,6,23,0.7)]",
    dropIndicator:
      "rounded-2xl border border-orange-300/80 bg-orange-400/[0.14] shadow-[0_0_0_3px_rgba(251,146,60,0.16),0_0_28px_rgba(251,146,60,0.35)]",
    sourcePane: "opacity-70",
    dropTarget: "",
    dropIntentLayer: "rounded-lg border",
    cursorBadge: "rounded-full border backdrop-blur-[1px]",
    cursorBadgeValid:
      "border-cyan-300/80 bg-cyan-500/20 text-cyan-100 shadow-[0_0_14px_rgba(34,211,238,0.55)]",
    cursorBadgeInvalid:
      "border-rose-400/80 bg-rose-500/20 text-rose-100 shadow-[0_0_14px_rgba(244,63,94,0.5)]",
    cursorBadgeNeutral:
      "border-slate-300/70 bg-slate-900/70 text-slate-100 shadow-[0_4px_12px_rgba(2,6,23,0.55)]",
  },
  divider: {
    base: "box-border shrink-0 rounded bg-clip-content outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60",
    visibleInteractive: "bg-white/10 hover:bg-cyan-300/30",
    visibleStatic: "bg-white/[0.04] cursor-default",
    hidden: "bg-transparent hover:bg-transparent",
  },
  topBar: {
    container:
      "flex shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-zinc-900/70 px-2 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_4px_14px_rgba(0,0,0,0.30)] backdrop-blur",
    titleText:
      "flex shrink-0 items-center px-1 py-1 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-300",
    pickerGroup:
      "flex shrink-0 items-center gap-1 rounded-md border border-white/10 bg-zinc-950/60 px-1.5 py-1",
    controlGroup:
      "flex shrink-0 items-center gap-1 rounded-md border border-white/10 bg-zinc-950/60 px-1.5 py-1",
    tabBase:
      "flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[10px] uppercase tracking-[0.1em] outline-none transition-colors",
    tabInactive:
      "border-white/15 bg-zinc-950/80 text-slate-300 hover:border-white/30 hover:text-slate-100",
    switcherCard:
      "pointer-events-auto max-w-[90%] rounded-2xl border border-white/15 bg-slate-950/85 px-4 py-3 shadow-[0_16px_44px_rgba(2,6,23,0.6)] backdrop-blur",
    switcherCardInactive: "border-white/10 bg-slate-950/80 text-slate-400",
  },
  // Disciplined accent use: a faint accent border at rest, no colored shadow tint.
  resolvePaneAccentSurface: (accent: TilingTileAccent | undefined): string =>
    accentHue(accent).surfaceBorder,
  resolveAccentText: (accent: TilingTileAccent | undefined): string =>
    accentHue(accent).text,
  // Single box-shadow frame (1px ring + soft bloom). No border/ring stack —
  // those fight the pane's rounded corners and leave square corner ticks.
  resolveFocusFrame: (accent: TilingTileAccent | undefined): string =>
    accentHue(accent).focusGlowSoft,
  resolveTabActive: (accent: TilingTileAccent | undefined): string => {
    const hue: TilingAccentHue = accentHue(accent);
    return cn(hue.tabBorder, hue.tabBg, hue.textStrong);
  },
};

/**
 * Built-in theme: CLEAN-FLAT. A calm, neutral, flat alternative — the opposite
 * of the heavy-neon look. No glass blur, restrained hairline borders, subtle
 * shadows, neutral slate surfaces. Accents are spent sparingly: resting panes
 * stay neutral (no colored border), and an accent only appears on the focus
 * frame (recolor the resting hairline — no outer ring), the active tab chip
 * (soft tint), and the title text. Quiet and professional.
 *
 * Root + viewport are TRANSPARENT on purpose (same contract as mosaic): gap
 * flanks and corner gutters inherit the host chrome. An opaque slate fill here
 * used to peek navy/blue through every inter-pane gap when embedders painted
 * charcoal panels — consumers that want a self-contained canvas can inject a
 * `theme` with opaque `root.container` / `root.viewport` tokens.
 */
const CLEAN_FLAT_THEME: TilingTheme = {
  id: "clean-flat",
  label: "clean flat",
  root: {
    container:
      "flex h-full max-h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-lg bg-transparent p-0 outline-none",
    viewport:
      "relative isolate min-h-0 min-w-0 flex-1 overflow-hidden bg-transparent",
  },
  paneShell: {
    surface:
      "relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-lg border border-slate-700/50 bg-slate-800/40 shadow-sm",
    bodyText:
      "min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-1.5 font-mono text-[11px] leading-5 text-slate-300",
    subtitleText: "text-slate-500",
    invalidDropRing: "ring-2 ring-rose-400/60",
  },
  paneHeader: {
    base: "flex min-h-[42px] shrink-0 items-center justify-between border-b border-slate-700/50 bg-slate-800/30 px-3 py-1.5",
    focused: "border-b-slate-400/40 bg-slate-700/30",
    titleText:
      "truncate font-mono text-[11px] font-semibold uppercase tracking-[0.12em]",
    controlIdle: "border-slate-700 bg-slate-800/60 text-slate-400",
    controlFocus: "focus-visible:ring-2 focus-visible:ring-slate-400/60",
    controlIdleEnabled: "hover:border-slate-500 hover:bg-slate-700/60 hover:text-slate-100",
    controlActive: "border-slate-400/60 bg-slate-600/40 text-slate-100",
    controlDisabled: "cursor-not-allowed",
    selected: "outline-dashed outline-1 -outline-offset-2 outline-slate-400/60",
    selectedBadge: "border border-slate-400/50 bg-slate-600/40 text-slate-100",
  },
  divider: {
    base: "box-border shrink-0 rounded bg-clip-content outline-none focus-visible:ring-2 focus-visible:ring-slate-400/60",
    visibleInteractive: "bg-slate-600/40 hover:bg-slate-400/60",
    visibleStatic: "bg-slate-700/30 cursor-default",
    hidden: "bg-transparent hover:bg-transparent",
  },
  topBar: {
    container:
      "flex shrink-0 items-center gap-1 rounded-lg border border-slate-700/60 bg-slate-900 px-2 py-1.5",
    titleText:
      "flex shrink-0 items-center px-1 py-1 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-400",
    pickerGroup:
      "flex shrink-0 items-center gap-1 rounded-md border border-slate-700/60 bg-slate-800/50 px-1.5 py-1",
    controlGroup:
      "flex shrink-0 items-center gap-1 rounded-md border border-slate-700/60 bg-slate-800/50 px-1.5 py-1",
    tabBase:
      "flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[10px] uppercase tracking-[0.1em] outline-none transition-colors",
    tabInactive:
      "border-slate-700/60 bg-slate-800/40 text-slate-400 hover:border-slate-500 hover:text-slate-100",
    switcherCard:
      "pointer-events-auto max-w-[90%] rounded-lg border border-slate-700/60 bg-slate-900 px-4 py-3 shadow-lg",
    switcherCardInactive: "border-slate-700/60 bg-slate-800/40 text-slate-400",
  },
  // Resting panes stay neutral — accents are spent sparingly.
  resolvePaneAccentSurface: (): string => "",
  resolveAccentText: (accent: TilingTileAccent | undefined): string =>
    accentHue(accent).text,
  // Recolor the resting 1px border — one stroke, follows border-radius.
  resolveFocusFrame: (accent: TilingTileAccent | undefined): string =>
    accentHue(accent).focusBorder,
  // Soft accent fill + accent text on the active chip.
  resolveTabActive: (accent: TilingTileAccent | undefined): string => {
    const hue: TilingAccentHue = accentHue(accent);
    return cn(hue.tabBorder, hue.tabBgSoft, hue.textStrong);
  },
};

/**
 * Built-in theme: MOSAIC — an editorial "technical atlas" aesthetic and the
 * deliberate counterpoint to both neon-terminal and clean-flat. Warm graphite
 * ink (no pure black, no glass blur), flat matte pane surfaces with hairline
 * rims, restrained moderate radii, and a single confident gold (amber) accent
 * spent only on interaction — resting panes stay monochrome; focus, active
 * tabs, dividers-on-hover, and drop targets all resolve to the SAME gold so the
 * identity reads as one coherent system rather than a rainbow. The root +
 * viewport are transparent on purpose so the embedding shell's blueprint-grid
 * canvas shows through the gutters. Distinctive, content-first, print-like.
 */
const MOSAIC_THEME: TilingTheme = {
  id: "mosaic",
  label: "mosaic",
  root: {
    container:
      "flex h-full max-h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-none bg-transparent p-0 outline-none",
    viewport:
      "relative isolate min-h-0 min-w-0 flex-1 overflow-hidden bg-transparent",
  },
  paneShell: {
    surface:
      "relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-lg border border-white/[0.07] bg-[#121316] shadow-[0_18px_40px_-30px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.04)]",
    bodyText:
      "min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-3 text-[13px] leading-6 text-stone-300",
    subtitleText: "text-stone-500",
    invalidDropRing: "ring-2 ring-rose-300/55",
  },
  paneHeader: {
    base: "flex min-h-[40px] shrink-0 items-center justify-between border-b border-white/[0.06] bg-white/[0.015] px-3.5 py-2",
    focused: "border-b-amber-300/30 bg-amber-300/[0.04]",
    titleText:
      "truncate font-mono text-[11px] font-medium uppercase tracking-[0.18em]",
    controlIdle: "border-white/[0.12] bg-white/[0.03] text-stone-400",
    controlFocus: "focus-visible:ring-2 focus-visible:ring-amber-300/55",
    controlIdleEnabled: "hover:border-amber-300/40 hover:bg-amber-300/10 hover:text-amber-100",
    controlActive: "border-amber-200/55 bg-amber-300/15 text-amber-50",
    controlDisabled: "cursor-not-allowed",
    selected: "outline-dashed outline-1 -outline-offset-2 outline-stone-300/45",
    selectedBadge: "border border-stone-300/40 bg-stone-200/10 text-stone-200",
  },
  divider: {
    base: "box-border shrink-0 rounded-full bg-clip-content outline-none focus-visible:ring-2 focus-visible:ring-amber-300/55",
    visibleInteractive: "bg-white/[0.06] hover:bg-amber-300/45",
    visibleStatic: "bg-white/[0.04] cursor-default",
    hidden: "bg-transparent hover:bg-transparent",
  },
  topBar: {
    container:
      "flex shrink-0 items-center gap-2 rounded-lg border border-white/[0.07] bg-[#121316]/90 px-3 py-1.5 shadow-[0_14px_36px_-30px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur",
    titleText:
      "flex shrink-0 items-center px-1 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.3em] text-amber-200/70",
    pickerGroup:
      "flex shrink-0 items-center gap-1 rounded-md border border-white/[0.07] bg-white/[0.02] px-1.5 py-1",
    controlGroup:
      "flex shrink-0 items-center gap-1 rounded-md border border-white/[0.07] bg-white/[0.02] px-1.5 py-1",
    tabBase:
      "flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] outline-none transition-colors",
    tabInactive:
      "border-white/[0.07] bg-white/[0.02] text-stone-400 hover:border-white/20 hover:text-stone-100",
    switcherCard:
      "pointer-events-auto max-w-[90%] rounded-lg border border-white/[0.10] bg-[#121316] px-5 py-4 shadow-[0_30px_70px_-24px_rgba(0,0,0,0.95)]",
    switcherCardInactive: "border-white/[0.07] bg-white/[0.02] text-stone-400",
  },
  // Monochrome at rest: no colored resting border. Identity is the single gold
  // accent, and it appears ONLY on interaction (focus / active tab) below.
  resolvePaneAccentSurface: (): string => "",
  resolveAccentText: (accent: TilingTileAccent | undefined): string =>
    accentHue(accent).text,
  // Unified gold focus frame regardless of the per-pane accent — one coherent
  // accent across the whole surface. Recolor the resting hairline only (no
  // outer ring stack that squares the rounded corners).
  resolveFocusFrame: (): string => "border-amber-300/45",
  // Unified gold active tab/chip.
  resolveTabActive: (): string =>
    "border-amber-300/55 bg-amber-300/10 text-amber-100",
};

/**
 * Built-in theme registry, keyed by the closed `TilingThemeId` union. Adding a
 * member to `TilingThemeId` forces a new entry here (the `Record` fails to
 * compile until filled in).
 */
export const TILING_THEME_REGISTRY: Record<TilingThemeId, TilingTheme> = {
  "neon-terminal": NEON_TERMINAL_THEME,
  "clean-flat": CLEAN_FLAT_THEME,
  mosaic: MOSAIC_THEME,
};

/** Default library theme id (preserves the prior look at the round-1 checkpoint). */
export const DEFAULT_TILING_THEME_ID: TilingThemeId = "neon-terminal";

/** Ordered, enumerable theme list — the generic capability a theme switcher iterates. */
export const TILING_THEMES: readonly TilingTheme[] = [
  TILING_THEME_REGISTRY["neon-terminal"],
  TILING_THEME_REGISTRY["clean-flat"],
  TILING_THEME_REGISTRY["mosaic"],
];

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
 * What the library's own labels add to a built-in pane surface (a fold's spines, the swipe's workspace card): a text
 * colour, the same as that theme's body text. The built-in surfaces are dark and name no text colour, so a label would
 * otherwise take the page's, dark on dark on a light page. `clean-flat`'s surface lets most of the page through: it is
 * also painted solid, or the light text would be on a light page.
 *
 * Keyed by the surface and not put in the themes' `fold.spine`, because hosts make a theme by spreading a built-in one:
 * one that brings its own surface keeps it on its spines, where a spread `fold.spine` would replace it.
 */
const BUILT_IN_SURFACE_INK: ReadonlyMap<string, string> = new Map([
  [NEON_TERMINAL_THEME.paneShell.surface, "text-slate-200"],
  [CLEAN_FLAT_THEME.paneShell.surface, "bg-slate-900 text-slate-300"],
  [MOSAIC_THEME.paneShell.surface, "text-stone-300"],
]);

/** The classes a library label adds to the theme's pane surface: none when the theme brings a surface of its own. */
export function resolveSurfaceInk(theme: TilingTheme): string | undefined {
  return BUILT_IN_SURFACE_INK.get(theme.paneShell.surface);
}

/** Resolve a theme id (or the default) to its `TilingTheme`. */
export function resolveTilingTheme(
  themeId: TilingThemeId | undefined,
): TilingTheme {
  return TILING_THEME_REGISTRY[themeId ?? DEFAULT_TILING_THEME_ID];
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

const TilingThemeContext: React.Context<TilingTheme> =
  React.createContext<TilingTheme>(
    TILING_THEME_REGISTRY[DEFAULT_TILING_THEME_ID],
  );

/** Provides the active theme to every renderer subcomponent. */
export function TilingThemeProvider({
  theme,
  children,
}: {
  theme: TilingTheme;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <TilingThemeContext.Provider value={theme}>
      {children}
    </TilingThemeContext.Provider>
  );
}

/** Reads the active theme from context (defaults to the library default). */
export function useTilingTheme(): TilingTheme {
  return React.useContext(TilingThemeContext);
}
