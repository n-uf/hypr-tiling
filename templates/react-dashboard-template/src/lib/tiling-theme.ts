import type { TilingGroupTabStripTheme, TilingTheme } from "@n-uf/hypr-tiling";

/**
 * The look of the tab rows the tiler draws: a group of panes stacked behind
 * tabs, and the pane strip shown while a pane is maximized. Their theme takes
 * CSS values, so these point at the same colour tokens. Pass it as
 * `grouping.groupTabStrip.theme` and `paneSwitching.tabStrip.theme`.
 */
export const appTabStripTheme: TilingGroupTabStripTheme = {
  background: "var(--c-panel-2)",
  borderColor: "var(--c-line)",
  tabColor: "var(--c-muted)",
  tabHoverColor: "var(--c-fg)",
  tabActiveColor: "var(--c-fg)",
  tabBackground: "transparent",
  tabActiveBackground: "color-mix(in oklab, var(--c-accent) 16%, transparent)",
  accent: "var(--c-accent)",
  fontFamily: "inherit",
  fontSize: "12px",
  letterSpacing: "0",
  radius: "6px",
  gap: "4px",
  paddingX: "8px",
  controlColor: "var(--c-muted)",
  controlHoverColor: "var(--c-fg)",
  railBackground: "var(--c-panel-2)",
  railBorderColor: "var(--c-line)",
  nestedTabActiveBackground: "color-mix(in oklab, var(--c-accent) 16%, transparent)",
  nestedTabActiveColor: "var(--c-fg)",
};

/**
 * One hypr-tiling theme for both the light and the dark look.
 *
 * A theme is a set of Tailwind class strings. Those classes name the colour
 * tokens of lib/tokens.css (bg-panel, border-line, text-muted ...), and the
 * tokens change with `data-theme`, so the tiler follows the page's light and
 * dark scheme with no theme switch inside the library.
 *
 * Every class is written out in full so Tailwind finds it when it scans src.
 * The built-in themes ("neon-terminal", "clean-flat", "mosaic") are dark only;
 * to use one, pass `themeId` to the renderer instead of `theme`.
 */
export const appTilingTheme: TilingTheme = {
  id: "app-tokens",
  label: "App tokens",
  root: {
    container: "flex h-full max-h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-transparent p-0 outline-none",
    viewport: "relative isolate min-h-0 min-w-0 flex-1 overflow-hidden bg-transparent",
  },
  paneShell: {
    surface:
      "relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-[0_1px_2px_rgb(0_0_0/0.06)]",
    // The body is a plain frame: each pane lays out and scrolls itself.
    bodyText: "min-h-0 flex-1 overflow-hidden text-[13px] leading-5 text-fg",
    subtitleText: "font-sans text-[11px] normal-case tracking-normal text-muted",
    invalidDropRing: "ring-2 ring-bad/60",
  },
  paneHeader: {
    base: "flex min-h-[38px] shrink-0 items-center justify-between border-b border-line bg-panel-2 px-3 py-1.5",
    focused: "border-b-accent/50",
    titleText: "truncate text-[11px] font-semibold uppercase tracking-[0.14em]",
    controlIdle: "border-line bg-panel text-muted hover:border-line-strong hover:text-fg",
    controlActive: "border-accent/50 bg-accent/10 text-fg",
    selected: "outline-dashed outline-1 -outline-offset-2 outline-line-strong",
    selectedBadge: "border border-line-strong bg-panel text-fg",
  },
  dragChrome: {
    liftedPane: "drop-shadow-[0_18px_24px_rgb(0_0_0/0.3)]",
    dropIndicator: "rounded-xl border border-accent/70 bg-accent/10 shadow-[0_0_0_3px_color-mix(in_oklab,var(--c-accent)_18%,transparent)]",
    sourcePane: "opacity-60",
    dropTarget: "",
    dropIntentLayer: "rounded-xl border",
    cursorBadge: "rounded-full border",
    cursorBadgeValid: "border-accent bg-panel text-fg shadow-lg",
    cursorBadgeInvalid: "border-bad bg-panel text-bad shadow-lg",
    cursorBadgeNeutral: "border-line-strong bg-panel text-muted shadow-lg",
  },
  divider: {
    base: "box-border shrink-0 rounded-full bg-clip-content outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
    visibleInteractive: "bg-line hover:bg-accent/50",
    visibleStatic: "bg-line/60 cursor-default",
    hidden: "bg-transparent hover:bg-transparent",
  },
  topBar: {
    container: "flex shrink-0 items-center gap-1 rounded-xl border border-line bg-panel px-2 py-1.5",
    titleText: "flex shrink-0 items-center px-1 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted",
    pickerGroup: "flex shrink-0 items-center gap-1 rounded-md border border-line bg-panel-2 px-1.5 py-1",
    controlGroup: "flex shrink-0 items-center gap-1 rounded-md border border-line bg-panel-2 px-1.5 py-1",
    tabBase: "flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] outline-none transition-colors",
    tabInactive: "border-line bg-panel text-muted hover:border-line-strong hover:text-fg",
    switcherCard: "pointer-events-auto max-w-[90%] rounded-xl border border-line bg-panel px-4 py-3 shadow-lg",
    switcherCardInactive: "border-line bg-panel-2 text-muted",
  },
  // Resting panes stay neutral; the accent shows on focus and on active tabs.
  resolvePaneAccentSurface: (): string => "",
  resolveAccentText: (): string => "text-fg/80",
  resolveFocusFrame: (): string => "border-accent/60",
  resolveTabActive: (): string => "border-accent/50 bg-accent/10 text-fg",
  // The workspace tab strip: the host spreads these onto its own buttons.
  workspaceTabs: "flex items-center gap-1 rounded-lg border border-line bg-panel p-1",
  workspaceTab:
    "rounded-md px-3 py-1 text-xs font-medium text-muted outline-none transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-accent/60",
  workspaceTabActive: "bg-accent/10 text-fg",
  workspaceTabDropTarget: "outline-2 outline-accent",
};
