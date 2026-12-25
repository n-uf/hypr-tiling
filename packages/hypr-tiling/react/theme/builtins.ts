import {
  resolveAccentFocusBorder,
  resolveAccentFocusGlowSoft,
  resolveAccentSurfaceBorder,
  resolveAccentTabActive,
  resolveAccentTabActiveSoft,
  resolveAccentTextClass,
  type TilingTheme,
  type TilingThemeId,
} from "./accents";

export {
  DEAD_CONTROL_DIM,
  resolveControlDisabled,
  resolveDragChrome,
  resolvePaneDropAffordanceClasses,
  resolveWorkspaceTransition,
  type PaneDropAffordanceFlags,
  type TilingTheme,
  type TilingThemeDividerTokens,
  type TilingThemeDragChromeTokens,
  type TilingThemeFoldTokens,
  type TilingThemeGroupTokens,
  type TilingThemeId,
  type TilingThemePaneHeaderTokens,
  type TilingThemePaneShellTokens,
  type TilingThemeRootTokens,
  type TilingThemeTopBarTokens,
  type TilingThemeWorkspaceTransitionTokens,
} from "./accents";

/** Built-in theme: NEON-TERMINAL (default library theme). */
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
  resolvePaneAccentSurface: resolveAccentSurfaceBorder,
  resolveAccentText: resolveAccentTextClass,
  resolveFocusFrame: resolveAccentFocusGlowSoft,
  resolveTabActive: resolveAccentTabActive,
};

/** Built-in theme: CLEAN-FLAT. Calm, neutral, flat surfaces with transparent gutters. */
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
  resolvePaneAccentSurface: (): string => "",
  resolveAccentText: resolveAccentTextClass,
  resolveFocusFrame: resolveAccentFocusBorder,
  resolveTabActive: resolveAccentTabActiveSoft,
};

/** Built-in theme: MOSAIC — warm graphite matte surfaces with a single gold accent. */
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
  resolvePaneAccentSurface: (): string => "",
  resolveAccentText: resolveAccentTextClass,
  resolveFocusFrame: (): string => "border-amber-300/45",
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
