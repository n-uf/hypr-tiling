import * as React from "react";
import {
  TilingRenderer,
  TilingWorkspaceSwipeScope,
  WORKSPACE_KEY_BINDINGS,
  queryTilingLayout,
  resetWorkspaceLayout,
  useTilingWorkspaceSetController,
  parseWorkspaceSet,
  useTilingWorkspaceTabs,
  tilingStyleVariables,
  type TilingCommand,
  type TilingCommandHandle,
  type TilingDragPreview,
  type TilingHeldLook,
  type TilingGroupTabMember,
  type TilingInteractionCapabilities,
  type TilingPaneTab,
  type TilingLayoutConfig,
  type TilingLayoutNode,
  type TilingRenderTileProps,
  type TilingStyleVariableValues,
  type TilingTheme,
  type TilingThemeId,
  type TilingTile,
  type TilingWorkspace,
  type TilingWorkspaceSet,
  type TilingWorkspaceSetController,
  type TilingWorkspaceSwitchEvent,
  type UseTilingWorkspaceTabsResult,
} from "@n-uf/hypr-tiling";
import {
  buildChangelogWidgetTiles,
  CHANGELOG_WIDGET_TILE_IDS,
  type HomeInspectorEvent,
} from "./changelog-widgets";
import { preloadRoute } from "./docs-route";
import { DOC_PANES, REPO_URL } from "./docs";
import { DocTile } from "./tile";
import { SKIN_RENDERER_THEME } from "./skin-renderer-theme";
import { EditorialTile } from "./editorial-tile";
import { EditorialPaneContent } from "./content-editorial";
import { CanvasTile } from "./canvas-tile";
import { CanvasPaneContent } from "./content-canvas";
import {
  CANVAS_THEME,
  CANVAS_TICKS,
  HOME_GROUP_TAB_STRIP,
  HOME_PANE_TAB_STRIP,
} from "./canvas-theme";
import { HomeShortcuts } from "./shortcuts";
import { useWatchedRef, type WatchedRef } from "./watched-ref";
import { HomeWorkspaceTabStrip } from "./home-workspace-tabs";
import {
  clearHomeLayoutSnapshot,
  corruptHomeWorkspaceSet,
  describeHomeWorkspaceLoad,
  readHomeLayoutSnapshot,
  writeHomeLayoutSnapshot,
  type ScenarioHost,
} from "./home-scenarios";
import {
  createHomeWorkspaceStore,
  HOME_MAX_WORKSPACES,
  HOME_WORKSPACE_SEED,
  nextHomeWorkspaceName,
} from "./home-workspaces";
import { PHONE_PATH } from "./phone-route";
import { useMouseSwipe } from "./phone-view-mouse-swipe";
import { usePhoneViewTabs } from "./phone-view-tabs";
import { FeaturesWithPhoneText, IntroPhoneText, PhoneStage } from "./phone-view-text";
import { ProofPane } from "./proof-pane";
import { ScenariosPane } from "./scenarios-pane";
import { ReadStackMobile } from "./mobile-home/read-stack";
import { MobileBar } from "./mobile-home/top-strip";
import { useMobileHomeMode } from "./mobile-home/mode-storage";
import { SWIPE_END_LABELS, useSwipeCueSettings, type SwipeCueSettings } from "./mobile-home/swipe-cue-settings";
import { useLatestRef } from "./use-latest-ref";
import { useHomeDragPreview } from "./drag-preview-storage";
import { DragPreviewSwitch } from "./drag-preview-switch";
import { HeldLookSwitch, useHomeHeldLook } from "./held-look-switch";
import { type MobileHomeMode } from "./mobile-home/types";
import {
  useIsCoarsePointer,
  useIsMobileHomeViewport,
  useIsPhoneViewAvailable,
} from "./mobile-home/use-viewport";

// The homepage is a live hypr-tiling layout that can present in three SKINS — a
// "skin" being a whole bundled look (theme + pane chrome + content presentation),
// not a pane selector. All three drive the SAME renderer, the SAME layout tree,
// and the SAME documentation content model; they differ only in presentation, so
// flipping between them reads as three designs of one site:
//
//   • "mosaic"    — dark technical-atlas: graphite canvas, amber accent,
//                   `DocTile` chrome, dense uppercase-mono content.
//   • "editorial" — light paper & ink: warm-paper canvas, serif headlines,
//                   `EditorialTile` folio chrome, a numbered reading index.
//   • "canvas"    — greyish workspace: soft grey desk, hairline white cards,
//                   quiet neutral type, keycap chips + colored accent ticks
//                   (`CanvasTile` chrome, `CANVAS_THEME` palette).
//
// `mosaic` is the default, so the prerendered HTML/SEO ships the Mosaic skin;
// the skin switch in the top bar is a client-side presentation toggle. The
// homepage always paints its own documentation content through `renderTile` and
// shows the library's own pane tab strip only while a pane is maximized
// (`paneSwitching.showTabStrip: "maximized"`) so the other tiles stay one
// click away; at rest the top chrome bar carries the wordmark, the workspace
// tab strip (`useTilingWorkspaceTabs`), and the skin switch as site chrome. The home is a
// three-workspace set (Home · Workspaces · Changelog) so a first visit
// discovers workspaces by using the page.

// One label vocabulary for both library strips (group tabs and the maximized
// pane strip). Tile ids are the `DOC_PANES` ids; anything else keeps its title.
const HOME_TAB_LABELS: Readonly<Record<string, string>> = {
  intro: "hypr-tiling",
  discoverability: "SEO + LLM",
  features: "Features",
  install: "Install",
  usecases: "Use cases",
  proof: "Proof",
  scenarios: "Scenarios",
  workspaces: "Workspaces",
  "set-inspector": "Inspector",
  "swipe-meter": "Swipe",
};

function homeTabLabel(tileId: string, fallback: string): string {
  return HOME_TAB_LABELS[tileId] ?? fallback;
}

export type HomeSkin = "mosaic" | "editorial" | "canvas";

// The pane floor, for resizing and for folding.
const MIN_PANE_PX: number = 180;

// One layout rule at every width: the layout keeps open the most panes that
// fit at `MIN_PANE_PX`, and a split folds only when that shows more panes
// (the focused side stays open, the other becomes a spine on its edge). At
// 1440×900 every pane of the three seed workspaces fits, so the desktop demo
// lays out exactly as without folding; a phone folds to one column with
// spines, a phone on its side keeps as many columns as fit. Spines on one
// edge share one rail, kept thin (20px) so the open pane gets the width.
const LAYOUT_CONFIG: TilingLayoutConfig = {
  gapPx: 14,
  minPaneSizePx: MIN_PANE_PX,
  handleSizePx: 8,
  fold: { minPanePx: MIN_PANE_PX, spineSizePx: 20 },
};

// The phone home (`useIsMobileHomeViewport`): the same rule with the gutters
// cut to the bone, so the open pane gets the screen. A gutter is 2px of gap
// plus a 2px painted handle (a touch grabs a wider invisible strip, from the
// renderer's coarse-pointer divider hit area), and
// a rail is 14px. Side by side a pane needs 240px before it stays open:
// with thin gutters two 180px columns would fit a 390px phone, too narrow to
// read.
const PHONE_LAYOUT_CONFIG: TilingLayoutConfig = {
  ...LAYOUT_CONFIG,
  gapPx: 2,
  handleSizePx: 2,
  fold: { minPanePx: { width: 240, height: MIN_PANE_PX }, spineSizePx: 14 },
};

// The panes' area before the renderer measures it (the prerendered copies and
// hydration), so the phone copy and the Phone view's frame paint folded, as they
// will be after hydration. A 390 × 844 phone gives 386 × 808; 360 to 430 wide,
// at any height, fold the same panes, so other phones only see the open pane's
// width and the spines' lengths change (wider, up to 760 px, folds differently,
// as before).
const PHONE_ASSUMED_SIZE = { width: 386, height: 808 } as const;
// The Phone view's frame at its tallest: its width is fixed, and shorter
// windows (down to 400 px of panes) fold the same panes.
const PHONE_VIEW_ASSUMED_SIZE = { width: 384, height: 686 } as const;

// The saved set: loaded after hydration, written on every commit.
const HOME_WORKSPACE_STORE = createHomeWorkspaceStore(
  [...DOC_PANES.map((pane): string => pane.id), ...CHANGELOG_WIDGET_TILE_IDS],
  LAYOUT_CONFIG,
);

const INITIAL_FOCUSED_LEAF_ID: string = "intro";

function activeWorkspaceLayout(
  set: TilingWorkspaceSet,
): TilingLayoutNode | null {
  const seated: TilingWorkspace | undefined = set.workspaces.find(
    (workspace: TilingWorkspace): boolean => workspace.id === set.activeId,
  );
  return seated?.layout ?? null;
}

// Mosaic canvas: warm-graphite with a faint blueprint grid (a quiet nod to the
// tiling geometry) plus two soft washes — a gold glow top-left and a cool depth
// wash bottom-right. The renderer root + viewport are transparent (mosaic
// theme), so this shows through the gutters between panes.
const MOSAIC_BACKGROUND: React.CSSProperties = {
  backgroundColor: "#0c0d0f",
  backgroundImage: [
    "linear-gradient(rgba(255,255,255,0.022) 1px, transparent 1px)",
    "linear-gradient(90deg, rgba(255,255,255,0.022) 1px, transparent 1px)",
    "radial-gradient(1100px 700px at 6% -12%, rgba(251,191,36,0.07), transparent 60%)",
    "radial-gradient(950px 760px at 112% 116%, rgba(120,113,108,0.10), transparent 55%)",
  ].join(", "),
  backgroundSize: "34px 34px, 34px 34px, 100% 100%, 100% 100%",
};

// Editorial canvas: a warm paper "desk" — no grid, no glass. Two soft light
// washes lift the top-left and warm the bottom-right so the near-white pane
// leaves read as sheets on a warm surface. Same transparent renderer root lets
// this show through the gutters.
const EDITORIAL_BACKGROUND: React.CSSProperties = {
  backgroundColor: "#ece3d1",
  backgroundImage: [
    "radial-gradient(1150px 720px at 6% -12%, rgba(255,253,247,0.75), transparent 60%)",
    "radial-gradient(980px 780px at 112% 116%, rgba(178,158,118,0.18), transparent 55%)",
  ].join(", "),
};

// Canvas desk: a soft cool-grey workspace surface — flat, quiet, generous. One
// barely-there lighter wash at the top lifts the desk toward the light so the
// white pane cards read as sheets laid on it; no grid, no color. The transparent
// renderer root lets this show through the gutters between cards.
const CANVAS_BACKGROUND: React.CSSProperties = {
  backgroundColor: "#f1f3f5",
  backgroundImage: [
    "radial-gradient(1200px 680px at 50% -20%, rgba(255,255,255,0.9), transparent 62%)",
  ].join(", "),
};

/** Each skin's page background: the page itself, and the browser chrome around it. */
const SKIN_PAGE_BACKGROUND: Record<HomeSkin, React.CSSProperties> = {
  mosaic: MOSAIC_BACKGROUND,
  editorial: EDITORIAL_BACKGROUND,
  canvas: CANVAS_BACKGROUND,
};

// Skin-scoped chrome tokens for the top bar + CTAs. Kept as a small lookup so
// the top bar, tabs, and call-to-action links all read from one coherent per-skin
// vocabulary.
interface SkinChromeTokens {
  readonly bar: string;
  readonly wordmark: string;
  readonly tabRail: string;
  readonly tabBase: string;
  readonly tabActive: string;
  readonly tabInactive: string;
  readonly tabIndex: string;
  readonly switchGroup: string;
  readonly switchLabel: string;
  readonly switchActive: string;
  readonly switchInactive: string;
  readonly ctaSecondary: string;
  readonly resetEnabled: string;
  readonly resetDisabled: string;
}

// Each skin's pane colours, for the card hypr draws in place of the workspace
// ahead while a swipe is held (it mounts no pane, so it can't take the tile's
// own classes): the same background and text as that skin's tiles. And the
// name pill in the gap, drawn as the phone bar's active workspace tab
// (`WORKSPACE_TAB_CHROME[skin].tabActive` on `PHONE_TAB_BASE[skin]`): the tab
// the swipe leads to.
const CHIP_TAB_TYPE: TilingStyleVariableValues = {
  swipeChipFont: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  swipeChipTransform: "uppercase",
  swipeChipTracking: "0.04em",
  swipeChipRadius: "4px",
};
/**
 * The bundled theme both views draw with. Canvas passes its own full theme as
 * well, and Editorial this one with its own folded strips (`theme` wins over
 * `themeId`); Mosaic keeps this one.
 */
const RENDERER_THEME_ID: TilingThemeId = "mosaic";
const SKIN_SWIPE_STAGE: Record<HomeSkin, React.CSSProperties> = {
  // amber-300/10 fill, amber-300/55 border, amber-100 text.
  mosaic: tilingStyleVariables({
    swipeCardSurface: "#121316",
    swipeCardText: "#d6d3d1",
    ...CHIP_TAB_TYPE,
    swipeChipColor: "rgb(252 211 77 / 0.1)",
    swipeChipBorder: "1px solid rgb(252 211 77 / 0.55)",
    swipeChipText: "#fef3c7",
  }),
  // The active tab has no fill: ink text over a 2px ink underline. The pill
  // takes the ink and no fill; an underline has no side to sit on in a
  // vertical pill, so it is left out.
  editorial: tilingStyleVariables({
    swipeCardSurface: "#fbf9f2",
    swipeCardText: "#4b4335",
    ...CHIP_TAB_TYPE,
    swipeChipRadius: "0",
    swipeChipColor: "transparent",
    swipeChipText: "#241f17",
  }),
  // cyan-50 fill, cyan-300 border, cyan-700 text. Canvas's tab also takes
  // `CANVAS_THEME.workspaceTab`, whose rounded-md and 0.14em tracking win.
  canvas: tilingStyleVariables({
    swipeCardSurface: "#ffffff",
    swipeCardText: "#475569",
    ...CHIP_TAB_TYPE,
    swipeChipRadius: "6px",
    swipeChipTracking: "0.14em",
    swipeChipColor: "#ecfeff",
    swipeChipBorder: "1px solid #67e8f9",
    swipeChipText: "#0e7490",
  }),
};

const SKIN_CHROME: Record<HomeSkin, SkinChromeTokens> = {
  mosaic: {
    bar: "flex shrink-0 items-center gap-3 rounded-lg border border-white/[0.07] bg-[#121316]/90 px-3 py-1.5 shadow-[0_14px_36px_-30px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur",
    wordmark:
      "flex shrink-0 items-center px-1 font-mono text-[10px] font-semibold uppercase tracking-[0.3em] text-amber-200/70",
    tabRail:
      "flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
    tabBase:
      "flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] outline-none transition-colors",
    tabActive: "border-amber-300/55 bg-amber-300/10 text-amber-100",
    tabInactive:
      "border-white/[0.07] bg-white/[0.02] text-stone-400 hover:border-white/20 hover:text-stone-100",
    tabIndex: "font-semibold opacity-70",
    switchGroup:
      "flex shrink-0 items-center gap-1 rounded-full border border-white/[0.12] bg-white/[0.02] p-0.5 font-mono text-[10px] uppercase tracking-[0.14em]",
    switchLabel: "px-2 text-stone-500",
    switchActive: "rounded-full bg-amber-300/15 px-3 py-1 text-amber-100",
    switchInactive:
      "rounded-full px-3 py-1 text-stone-400 transition-colors hover:text-stone-200",
    ctaSecondary:
      "group inline-flex w-fit items-center gap-2 rounded-md border border-white/15 bg-white/[0.02] px-3.5 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-stone-200 transition-[transform,border-color,background-color,color] duration-150 hover:-translate-y-px hover:border-amber-300/50 hover:bg-amber-300/[0.06] hover:text-amber-100",
    resetEnabled:
      "rounded-full px-3 py-1 text-stone-300 transition-colors hover:text-amber-100",
    resetDisabled: "rounded-full px-3 py-1 text-stone-600",
  },
  editorial: {
    bar: "flex shrink-0 items-center gap-3 rounded-[4px] border border-[#e2dac6] bg-[#fbf9f2] px-3.5 py-2 shadow-[0_1px_0_rgba(36,31,23,0.03),0_10px_28px_-24px_rgba(36,31,23,0.4)]",
    wordmark:
      "flex shrink-0 items-center px-1 font-display text-[13px] font-normal tracking-[0.02em] text-[#241f17]",
    tabRail:
      "flex min-w-0 flex-1 items-center gap-3 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
    tabBase:
      "flex shrink-0 items-baseline gap-1.5 border-b-2 pb-0.5 pt-1 font-mono text-[10px] uppercase tracking-[0.16em] outline-none transition-colors",
    tabActive: "border-b-[#241f17] text-[#241f17]",
    tabInactive:
      "border-b-transparent text-[#9c8f77] hover:text-[#241f17]",
    tabIndex: "text-[#b0a487]",
    switchGroup:
      "flex shrink-0 items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em]",
    switchLabel: "text-[#a89c83]",
    switchActive: "text-[#241f17] underline decoration-[#241f17] underline-offset-[3px]",
    switchInactive:
      "text-[#9c8f77] transition-colors hover:text-[#241f17]",
    ctaSecondary:
      "group inline-flex w-fit items-center gap-2 rounded-[3px] border border-[#c9bd9f] bg-transparent px-3.5 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#6b6250] transition-[transform,border-color,color] duration-150 hover:-translate-y-px hover:border-[#241f17] hover:text-[#241f17]",
    resetEnabled:
      "text-[#6b6250] transition-colors hover:text-[#241f17]",
    resetDisabled: "text-[#c9bd9f]",
  },
  canvas: {
    bar: "flex shrink-0 items-center gap-3 rounded-lg border border-slate-200 bg-white/90 px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur",
    wordmark:
      "flex shrink-0 items-center px-1 font-mono text-[11px] font-semibold uppercase tracking-[0.28em] text-slate-500",
    tabRail:
      "flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
    tabBase:
      "flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] outline-none transition-colors",
    tabActive: "border-cyan-300 bg-cyan-50 text-cyan-700",
    tabInactive:
      "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800",
    tabIndex: "font-semibold text-slate-400",
    switchGroup:
      "flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 p-0.5 font-mono text-[10px] uppercase tracking-[0.14em]",
    switchLabel: "px-2 text-slate-400",
    switchActive: "rounded bg-white px-3 py-1 text-slate-900 shadow-[0_1px_0_rgba(15,23,42,0.06)]",
    switchInactive:
      "rounded px-3 py-1 text-slate-400 transition-colors hover:text-slate-700",
    ctaSecondary:
      "group inline-flex w-fit items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-600 transition-[transform,border-color,color] duration-150 hover:-translate-y-px hover:border-slate-300 hover:text-slate-900",
    resetEnabled:
      "rounded px-3 py-1 text-slate-600 transition-colors hover:text-slate-900",
    resetDisabled: "rounded px-3 py-1 text-slate-300",
  },
};

const SKIN_OPTIONS: ReadonlyArray<{ id: HomeSkin; label: string }> = [
  { id: "mosaic", label: "Mosaic" },
  { id: "editorial", label: "Editorial" },
  { id: "canvas", label: "Canvas" },
];

function RepoLink({ skin }: { skin: HomeSkin }): React.ReactElement {
  return (
    <a
      href={REPO_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={SKIN_CHROME[skin].ctaSecondary}
    >
      GitHub
      <span
        aria-hidden
        className="transition-transform duration-150 group-hover:translate-x-0.5"
      >
        {"\u2192"}
      </span>
    </a>
  );
}

// The phone home's one bar (`MobileBar`): the logo, the workspace tabs, a button to the other mode and the skin glyph.
// On a phone it tops the page; in the desktop's Phone view it tops the panes in the frame, without the mode button.
function PhoneMenuBar({
  workspaceTabs,
  tabsLabel,
  ...bar
}: Omit<React.ComponentProps<typeof MobileBar>, "children"> & {
  workspaceTabs: Pick<UseTilingWorkspaceTabsResult, "tabs" | "tablistProps">;
  /** The tabs' name, where the page shows two sets. */
  tabsLabel?: string;
}): React.ReactElement {
  return (
    <MobileBar {...bar}>
      <HomeWorkspaceTabStrip
        skin={bar.skin}
        tabs={workspaceTabs.tabs}
        tablistProps={workspaceTabs.tablistProps}
        label={tabsLabel}
        phone
        dots={bar.swipeCues.dots}
      />
    </MobileBar>
  );
}

// The top chrome bar — site chrome, not floating over content. Left: the
// wordmark. Middle: the workspace tab strip (`useTilingWorkspaceTabs` — native
// drop targets, spring-load, swipe-progress tick). Right: the skin switch. A
// phone gets one thin bar instead (see below).
function HomeTopBar({
  skin,
  onSkinChange,
  swipeCues,
  onSwipeCuesChange,
  workspaceTabs,
  isMobile,
  mobileMode,
  onMobileModeChange,
  onResetWorkspace,
  onResetAll,
  resetWorkspaceDisabled,
  resetAllDisabled,
  snapshotHeld,
  onRestoreSnapshot,
  dragPreview,
  onDragPreviewChange,
  heldLook,
  onHeldLookChange,
  phoneView,
  navigate,
}: {
  skin: HomeSkin;
  onSkinChange: (next: HomeSkin) => void;
  phoneView: boolean;
  navigate?: (to: string) => void;
  dragPreview: TilingDragPreview;
  onDragPreviewChange: (next: TilingDragPreview) => void;
  heldLook: TilingHeldLook;
  onHeldLookChange: (next: TilingHeldLook) => void;
  workspaceTabs: UseTilingWorkspaceTabsResult;
  isMobile: boolean;
  mobileMode: MobileHomeMode;
  onMobileModeChange: (mode: MobileHomeMode) => void;
  swipeCues: SwipeCueSettings;
  onSwipeCuesChange: (next: SwipeCueSettings) => void;
  onResetWorkspace: () => void;
  onResetAll: () => void;
  resetWorkspaceDisabled: boolean;
  resetAllDisabled: boolean;
  snapshotHeld: boolean;
  onRestoreSnapshot: () => void;
}): React.ReactElement {
  const tokens: SkinChromeTokens = SKIN_CHROME[skin];

  // Phone (the reset and drag switches stay desktop-only): one thin bar, the
  // same in both modes, so the content gets the height (pinned in Read, where
  // the page scrolls).
  if (isMobile) {
    return (
      <PhoneMenuBar
        mode={mobileMode}
        skin={skin}
        onSkinChange={onSkinChange}
        swipeCues={swipeCues}
        onSwipeCuesChange={onSwipeCuesChange}
        onModeChange={onMobileModeChange}
        workspaceTabs={workspaceTabs}
      />
    );
  }

  return (
    <div className={tokens.bar}>
      <div aria-label="hypr tiling title" className={tokens.wordmark}>
        HYPR TILING
      </div>
      <HomeWorkspaceTabStrip
        skin={skin}
        tabs={workspaceTabs.tabs}
        tablistProps={workspaceTabs.tablistProps}
      />
      <div className={tokens.switchGroup} role="group" aria-label="Reset layout">
        {snapshotHeld ? (
          <button
            type="button"
            aria-label="Restore layout snapshot"
            onClick={onRestoreSnapshot}
            className={tokens.resetEnabled}
          >
            Restore
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Reset workspace"
          disabled={resetWorkspaceDisabled}
          onClick={onResetWorkspace}
          className={
            resetWorkspaceDisabled ? tokens.resetDisabled : tokens.resetEnabled
          }
        >
          Reset workspace
        </button>
        <button
          type="button"
          aria-label="Reset all"
          disabled={resetAllDisabled}
          onClick={onResetAll}
          className={resetAllDisabled ? tokens.resetDisabled : tokens.resetEnabled}
        >
          Reset all
        </button>
      </div>
      {/* The drop switch is a niche setting that needs the room of a wide bar: narrower, it would
          crowd the workspace tabs (Changelog was cut off at 1280), so it shows from 1600px up, where
          it fits beside the held look's menu and the phone switch (the drag keeps the stored or
          default preview either way). */}
      <DragPreviewSwitch
        preview={dragPreview}
        onChange={onDragPreviewChange}
        className={`ml-auto ${tokens.switchGroup} max-[1599px]:hidden`}
        labelClassName={tokens.switchLabel}
        activeClassName={tokens.switchActive}
        inactiveClassName={tokens.switchInactive}
      />
      {/* The held look's menu leaves the workspace tabs their room from 2xl up (the drag keeps the
          stored or default look either way). One switch pushes the right-hand group over: the
          drop switch from 1600px, this menu from 2xl to 1599px, the skin switch below 2xl. */}
      <HeldLookSwitch
        look={heldLook}
        preview={dragPreview}
        onChange={onHeldLookChange}
        className={`${tokens.switchGroup} max-2xl:hidden max-[1599px]:ml-auto`}
        labelClassName={tokens.switchLabel}
        selectClassName={`${tokens.switchActive} cursor-pointer appearance-none border-0 pr-3 outline-none`}
      />
      <div
        role="group"
        aria-label="Site skin"
        className={`${tokens.switchGroup} max-2xl:ml-auto`}
      >
        <span aria-hidden className={tokens.switchLabel}>
          skin
        </span>
        {SKIN_OPTIONS.map((option): React.ReactElement => {
          const active: boolean = option.id === skin;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              onClick={(): void => onSkinChange(option.id)}
              className={active ? tokens.switchActive : tokens.switchInactive}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {/* The demo in a phone-sized frame, so the fold shows on a wide screen: from xl up
          (`PHONE_VIEW_MIN_WIDTH_PX`; at lg the bar has no room for it); narrower, the demo
          folds a side by itself. A link between `/` and `/phone`, so the view can be copied or
          opened in a new tab; a plain click stays on the page. */}
      <div className={`${tokens.switchGroup} max-xl:hidden`}>
        <a
          href={phoneView ? "/" : PHONE_PATH}
          aria-label="Phone view"
          aria-current={phoneView ? "true" : undefined}
          title="Phone view: see the folded layout"
          onClick={(event: React.MouseEvent<HTMLAnchorElement>): void => {
            if (navigate == null || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
              return;
            }
            event.preventDefault();
            navigate(phoneView ? "/" : PHONE_PATH);
          }}
          // The bar's buttons drop its capitals by themselves; a link doesn't.
          className={`normal-case ${phoneView ? tokens.switchActive : tokens.switchInactive}`}
        >
          Phone
        </a>
      </div>
    </div>
  );
}

// Per-skin chrome for the page-level bottom bar. The bar is present in ALL three
// skins: it now leads with only a minimal per-skin accent mark (the wordy
// PANES / FOCUS / MODEL & KUDOS readout is gone — decluttered so the shortcut
// chips are the bar's primary content), HOSTS the keyboard-shortcut chips, and
// keeps the "double-click tab to maximize" hint — each styled in its skin's
// vocabulary (Mosaic dark ink, Editorial paper, Canvas squared LED-engineering).
interface SkinBottomBarTokens {
  readonly bar: string;
  readonly hintKbd: string;
  readonly hintText: string;
}

const SKIN_BOTTOM_BAR: Record<HomeSkin, SkinBottomBarTokens> = {
  mosaic: {
    bar: "flex shrink-0 items-center gap-3 rounded-lg border border-white/[0.07] bg-[#121316]/90 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-stone-500 shadow-[0_14px_36px_-30px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur",
    hintKbd:
      "rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[9px] leading-none text-stone-400",
    hintText: "text-stone-500",
  },
  editorial: {
    bar: "flex shrink-0 items-center gap-3 rounded-[4px] border border-[#e2dac6] bg-[#fbf9f2] px-3.5 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[#8c8069] shadow-[0_1px_0_rgba(36,31,23,0.03),0_10px_28px_-24px_rgba(36,31,23,0.4)]",
    hintKbd:
      "rounded-[2px] border border-[#ddd4bf] bg-[#efe8d6] px-1.5 py-0.5 text-[9px] leading-none text-[#6b6250]",
    hintText: "text-[#a89c83]",
  },
  canvas: {
    bar: "flex shrink-0 items-center gap-3 rounded-lg border border-slate-200 bg-white/90 px-4 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur",
    hintKbd:
      "rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9px] leading-none text-slate-500",
    hintText: "text-slate-400",
  },
};

// The skin's accent mark at the far left of the bottom bar: Canvas keeps its
// signature multi-color LED tick row, Mosaic a single amber tick, Editorial a
// quiet ink hairline (paper carries no color).
function BottomBarAccent({ skin }: { skin: HomeSkin }): React.ReactElement {
  if (skin === "canvas") {
    return (
      <span aria-hidden className="flex shrink-0 items-center gap-1.5">
        {CANVAS_TICKS.map((tick: string): React.ReactElement => (
          <span key={tick} className={`h-[3px] w-4 rounded-full ${tick}`} />
        ))}
      </span>
    );
  }
  if (skin === "mosaic") {
    return (
      <span
        aria-hidden
        className="h-[3px] w-5 shrink-0 rounded-full bg-amber-300/70"
      />
    );
  }
  return <span aria-hidden className="h-px w-5 shrink-0 bg-[#c9bd9f]" />;
}

// The page-level bottom bar — DESKTOP only (the mobile home drops it entirely;
// see the render gate in `HomePage`, where each concept carries its own thin
// in-content controls instead of a second page-level bar). Left: a minimal
// per-skin accent mark. Center: the keyboard-shortcut strip (`HomeShortcuts`),
// suppressed on a coarse (touch) pointer since key-chord chips are inert without
// a physical keyboard. Right: the workspace-tab drop hint.
function HomeBottomBar({
  skin,
  commandHandleRef,
  interaction,
  groupingEnabled,
  layout,
  workspaceSet,
  focusedLeafId,
  isCoarsePointer,
  onResetCommand,
}: {
  skin: HomeSkin;
  commandHandleRef: WatchedRef<TilingCommandHandle | null>;
  interaction: TilingInteractionCapabilities;
  /** Whether panes group now: without it the bar doesn't say how. */
  groupingEnabled: boolean;
  layout: TilingLayoutNode | null;
  workspaceSet: TilingWorkspaceSet;
  focusedLeafId: string | null;
  isCoarsePointer: boolean;
  onResetCommand: (scope: "workspace" | "all") => void;
}): React.ReactElement {
  const tokens: SkinBottomBarTokens = SKIN_BOTTOM_BAR[skin];

  return (
    <div className={tokens.bar}>
      <BottomBarAccent skin={skin} />
      {isCoarsePointer ? null : (
        <HomeShortcuts
          commandHandleRef={commandHandleRef}
          layout={layout}
          workspaceSet={workspaceSet}
          maxWorkspaces={HOME_MAX_WORKSPACES}
          focusedLeafId={focusedLeafId}
          interaction={interaction}
          skin={skin}
          onResetCommand={onResetCommand}
        />
      )}
      {isCoarsePointer ? null : (
        <span className="ml-auto hidden shrink-0 items-center gap-3 sm:flex">
          <span className="flex items-center gap-2">
            <span className={tokens.hintKbd}>drag pane to tab</span>
            <span className={tokens.hintText}>to move</span>
          </span>
          {groupingEnabled ? (
            <span className="flex items-center gap-2">
              <span className={tokens.hintKbd}>drag header onto a title bar</span>
              <span className={tokens.hintText}>to group</span>
            </span>
          ) : null}
        </span>
      )}
    </div>
  );
}

export function HomePage({
  navigate,
  phoneViewOn = false,
}: {
  navigate?: (to: string) => void;
  /** The address asks for the Phone view (`/phone`). */
  phoneViewOn?: boolean;
}): React.ReactElement {
  // Seed on first paint (SSR + hydration). Storage is applied after mount so
  // the prerendered tree stays deterministic: workspace 1 (Home) is active.
  const [workspaceDocument, setWorkspaceDocument] =
    React.useState<TilingWorkspaceSet>(HOME_WORKSPACE_SEED);
  const [focusedLeafId, setFocusedLeafId] = React.useState<string | null>(
    INITIAL_FOCUSED_LEAF_ID,
  );
  const [maximizedLeafId, setMaximizedLeafId] = React.useState<string | null>(
    null,
  );
  const [skin, setSkin] = React.useState<HomeSkin>("mosaic");
  // The browser's own chrome follows the skin: the area behind the status bar
  // (iOS paints it from `theme-color` and the root background) is the skin's
  // page colour, and `color-scheme` makes the status text dark on the light
  // skins. The template ships Mosaic's dark values for the first paint.
  React.useEffect((): (() => void) => {
    const background: string = String(SKIN_PAGE_BACKGROUND[skin].backgroundColor);
    const scheme: string = skin === "mosaic" ? "dark" : "light";
    const themeColor: Element | null = document.querySelector('meta[name="theme-color"]');
    const templateThemeColor: string | null = themeColor?.getAttribute("content") ?? null;
    document.documentElement.style.backgroundColor = background;
    document.body.style.backgroundColor = background;
    document.documentElement.style.colorScheme = scheme;
    themeColor?.setAttribute("content", background);
    // Back to the template's values when the skin changes or the home goes
    // (a client-side move to /docs must not keep the home's colours).
    return (): void => {
      document.documentElement.style.backgroundColor = "";
      document.body.style.backgroundColor = "";
      document.documentElement.style.colorScheme = "";
      if (templateThemeColor != null) themeColor?.setAttribute("content", templateThemeColor);
    };
  }, [skin]);
  const [inspectorEvent, setInspectorEvent] =
    React.useState<HomeInspectorEvent | null>(null);
  const [switchFlashNonce, setSwitchFlashNonce] = React.useState<number>(0);
  // Watched: the shortcut strip follows it to a remounted renderer's handle.
  const commandHandleRef: WatchedRef<TilingCommandHandle | null> =
    useWatchedRef<TilingCommandHandle | null>(null);
  const hydratedStorageRef = React.useRef<boolean>(false);
  const [snapshotHeld, setSnapshotHeld] = React.useState<boolean>(false);

  const onWorkspaceSwitch = React.useCallback(
    (event: TilingWorkspaceSwitchEvent): void => {
      setInspectorEvent({ kind: "switch", event });
      setSwitchFlashNonce((nonce: number): number => nonce + 1);
    },
    [],
  );

  const openDocsHref = React.useCallback(
    (to: string): void => {
      if (navigate == null) {
        return;
      }
      void preloadRoute("/docs").then((): void => {
        navigate(to);
      });
    },
    [navigate],
  );

  const onWorkspaceCommit = React.useCallback(
    (next: TilingWorkspaceSet): void => {
      setWorkspaceDocument(next);
      HOME_WORKSPACE_STORE.commit(next);
    },
    [],
  );

  const workspaceController: TilingWorkspaceSetController =
    useTilingWorkspaceSetController({
      value: workspaceDocument,
      onCommit: onWorkspaceCommit,
      nextWorkspaceName: nextHomeWorkspaceName,
      maxWorkspaces: HOME_MAX_WORKSPACES,
      defaults: HOME_WORKSPACE_SEED,
    });

  const workspaceTabsTheme: TilingTheme | undefined = skin === "canvas" ? CANVAS_THEME : undefined;
  const workspaceTabs: UseTilingWorkspaceTabsResult = useTilingWorkspaceTabs({
    workspaces: workspaceController.set,
    onWorkspacesChange: workspaceController.onWorkspacesChange,
    theme: workspaceTabsTheme,
  });
  const phoneViewTabs = usePhoneViewTabs({
    workspaces: workspaceController.set,
    onWorkspacesChange: workspaceController.onWorkspacesChange,
    theme: workspaceTabsTheme,
    desktop: workspaceTabs,
  });

  const resetWorkspaceDisabled: boolean =
    resetWorkspaceLayout(
      workspaceController.set,
      HOME_WORKSPACE_SEED,
      workspaceController.set.activeId,
    ) === workspaceController.set;
  const resetAllDisabled: boolean = workspaceController.atDefaults;

  const applyReset = React.useCallback(
    (scope: "workspace" | "all"): void => {
      const seated: TilingWorkspace | undefined =
        workspaceController.set.workspaces.find(
          (workspace: TilingWorkspace): boolean =>
            workspace.id === workspaceController.set.activeId,
        );
      const workspaceName: string =
        seated?.name ?? workspaceController.set.activeId;
      workspaceController.reset(scope);
      setInspectorEvent(
        scope === "workspace"
          ? { kind: "reset-workspace", workspaceName }
          : { kind: "reset-all" },
      );
      setSwitchFlashNonce((nonce: number): number => nonce + 1);
    },
    [workspaceController],
  );

  React.useEffect((): void => {
    if (hydratedStorageRef.current) {
      return;
    }
    hydratedStorageRef.current = true;
    if (readHomeLayoutSnapshot() != null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- storage is read once after hydration so the server HTML and the first client render agree
      setSnapshotHeld(true);
    }
    // A repaired set is shown now and saved by the next commit.
    const loaded = HOME_WORKSPACE_STORE.load();
    if (loaded.status === "sound" || loaded.status === "repaired") {
      setWorkspaceDocument(loaded.set);
    }
  }, []);

  const workspaceSetRef = useLatestRef<TilingWorkspaceSet>(workspaceController.set);
  const applyResetRef = useLatestRef<(scope: "workspace" | "all") => void>(applyReset);
  const commitRef = useLatestRef<(next: TilingWorkspaceSet) => void>(onWorkspaceCommit);

  const restoreSnapshot = React.useCallback((): void => {
    const raw: string | null = readHomeLayoutSnapshot();
    if (raw == null) {
      setSnapshotHeld(false);
      return;
    }
    let parsed: TilingWorkspaceSet | null;
    try {
      parsed = parseWorkspaceSet(JSON.parse(raw));
    } catch {
      parsed = null;
    }
    if (parsed != null) {
      onWorkspaceCommit(parsed);
    }
    clearHomeLayoutSnapshot();
    setSnapshotHeld(false);
  }, [onWorkspaceCommit]);

  const isMobile: boolean = useIsMobileHomeViewport();
  // Desktop only: "Phone view" draws the demo in a phone-sized frame, so a
  // reader on a laptop sees the fold (spines, open a pane, swipe) without
  // narrowing the window. The renderer measures its own box, so the real fold
  // engages by size, with the phone's layout config. The address holds it
  // (`/phone`, see phone-route.ts) and nothing is stored; a window under `xl`
  // never shows the switch (CSS, so the prerender matches) and drops out of
  // phone view while that narrow, and turning it off restores the desktop as it
  // was (the workspaces, focus and skin are the page's state).
  const phoneViewAvailable: boolean = useIsPhoneViewAvailable();
  const phoneView: boolean = phoneViewOn && phoneViewAvailable && !isMobile;
  // Phones don't group or ungroup panes (no drag-into-group, no group
  // commands, no ungroup / eject controls), nor does the Phone view; an
  // existing group still shows its tabs, so its panes stay reachable.
  const groupingEnabled: boolean = !isMobile && !phoneView;
  // In the phone frame a sideways mouse drag over the panes swipes, as a finger does on a phone.
  const panesRef = React.useRef<HTMLDivElement>(null);
  useMouseSwipe(panesRef, phoneView);
  const scenarioHost: ScenarioHost = {
    atDefaults: workspaceController.atDefaults,
    groupingEnabled,
    dispatch: (command: TilingCommand): void => {
      commandHandleRef.current?.dispatch(command);
    },
    resetAll: (): void => {
      applyResetRef.current("all");
    },
    holdSnapshot: (): void => {
      writeHomeLayoutSnapshot(JSON.stringify(workspaceSetRef.current));
      setSnapshotHeld(true);
    },
    writeBrokenLayout: (): void => {
      HOME_WORKSPACE_STORE.commit(corruptHomeWorkspaceSet(workspaceSetRef.current));
    },
    loadAndHeal: (): ReadonlyArray<string> => {
      // The same call as the page's own load after hydration.
      const loaded = HOME_WORKSPACE_STORE.load();
      if (loaded.status === "sound" || loaded.status === "repaired") {
        commitRef.current(loaded.set);
      }
      return describeHomeWorkspaceLoad(loaded, workspaceSetRef.current);
    },
  };

  const activeLayout: TilingLayoutNode | null = activeWorkspaceLayout(
    workspaceController.set,
  );

  // The renderer reports a focus or maximize that is stale in the workspace it
  // shows (the first pane, or none), and the page applies it. An empty
  // workspace mounts no renderer, so there the page's ids can be stale for a
  // while: the shortcut strip's labels read only the ones in the active layout.
  const activeLeafIds: ReadonlyArray<string> =
    activeLayout == null ? [] : queryTilingLayout(activeLayout).leafIds;
  const stripFocusedLeafId: string | null =
    focusedLeafId != null && activeLeafIds.includes(focusedLeafId) ? focusedLeafId : null;

  // Phone home mode: Tiles (the default, and the mode the prerendered phone
  // home ships in) is the same workspace set and renderer as the desktop,
  // folded by `LAYOUT_CONFIG.fold`; Read stacks the documentation panes as one
  // page. Persisted in `localStorage` so a returning visitor's choice sticks.
  // `isMobile` gates it entirely: wider viewports never see this state.
  const [mobileMode, onMobileModeChange] = useMobileHomeMode();
  // What a workspace swipe shows between workspaces and at the ends (the
  // library's cues), and the bar's dots (the site's). Set in the phone bar's
  // menu; persisted like the mode.
  const [swipeCues, onSwipeCuesChange] = useSwipeCueSettings();
  // How a pane drag previews its drop: snap to slot (the default, here and in
  // the library) or the drop indicator. The bottom bar toggles it; persisted
  // like the mobile mode.
  const [dragPreview, onDragPreviewChange] = useHomeDragPreview();
  // How a dragged pane looks while held: the renderer's default
  // ("auto") until the visitor picks another in the top bar.
  const [heldLook, onHeldLookChange] = useHomeHeldLook(dragPreview);
  const isReadMode: boolean = isMobile && mobileMode === "read";
  // The library theme both views draw with (Tiles' renderer and Read's page).
  const rendererTheme: TilingTheme | undefined = SKIN_RENDERER_THEME[skin];
  // Tiles (and the desktop) fit the screen and never scroll the page: pin it,
  // so a drag on the page can't bounce it or pull to refresh (index.html).
  // Read scrolls the page, so it stays free there, with its pinned bar's
  // height as the document's scroll padding and no sideways overscroll (the
  // browser's back gesture) (index.html, `home-read`).
  React.useEffect((): (() => void) => {
    document.documentElement.classList.toggle("hpt-viewport-locked", !isReadMode);
    document.documentElement.classList.toggle("home-read", isReadMode);
    return (): void => {
      document.documentElement.classList.remove("hpt-viewport-locked");
      document.documentElement.classList.remove("home-read");
    };
  }, [isReadMode]);
  // With the Phone view on, a plain two-finger swipe is the layout's, never the browser's back gesture
  // (index.html, `home-phone-view`).
  React.useEffect((): (() => void) => {
    document.documentElement.classList.toggle("home-phone-view", phoneView);
    return (): void => document.documentElement.classList.remove("home-phone-view");
  }, [phoneView]);
  // Read scrolls the document: a switch to another workspace starts it at the
  // top (not at the old page's offset). Entering Read from a reload keeps the
  // browser's own scroll restoration; from Tiles it starts at the top (Tiles
  // pins the page, which drops its offset).
  const readActiveIdRef = React.useRef<string>(workspaceController.set.activeId);
  React.useLayoutEffect((): void => {
    const activeId: string = workspaceController.set.activeId;
    if (readActiveIdRef.current === activeId) {
      return;
    }
    readActiveIdRef.current = activeId;
    if (isReadMode) {
      window.scrollTo(0, 0);
    }
  }, [isReadMode, workspaceController.set.activeId]);
  const isCoarsePointer: boolean = useIsCoarsePointer();

  const docTiles: ReadonlyArray<TilingTile> = DOC_PANES.map(
    (pane): TilingTile => {
      const body: React.ReactNode =
        pane.id === "proof" ? (
          <ProofPane skin={skin} />
        ) : pane.id === "scenarios" ? (
          <ScenariosPane
            skin={skin}
            host={scenarioHost}
            atDefaults={workspaceController.atDefaults}
            snapshotHeld={snapshotHeld}
            onRestore={restoreSnapshot}
          />
        ) : skin === "editorial" ? (
          <EditorialPaneContent paneId={pane.id} />
        ) : skin === "canvas" ? (
          <CanvasPaneContent paneId={pane.id} />
        ) : (
          pane.content
        );
      const content: React.ReactNode =
        pane.id === "intro" ? (
          <div className="flex min-h-full flex-col gap-2.5">
            {body}
            <div className="flex flex-wrap items-center gap-2.5">
              <RepoLink skin={skin} />
            </div>
            {/* The words about the phone layout (`phone-view-text.tsx`), one
                place per screen: a phone reads them here, at the end of the
                pane its first paint (and so the prerendered HTML) carries. */}
            <IntroPhoneText skin={skin} isMobile={isMobile} phoneView={phoneView} />
          </div>
        ) : pane.id === "features" ? (
          // The desktop reads them at the end of Features, except while the
          // Phone view is on: then they sit beside its frame (the stage below).
          <FeaturesWithPhoneText skin={skin} isMobile={isMobile} phoneView={phoneView}>
            {body}
          </FeaturesWithPhoneText>
        ) : (
          body
        );
      return {
        id: pane.id,
        title: pane.title,
        accent: pane.accent,
        content,
      };
    },
  );
  const widgetTiles: ReadonlyArray<TilingTile> = buildChangelogWidgetTiles({
    skin,
    workspaceSet: workspaceController.set,
    lastEvent: inspectorEvent,
    flashNonce: switchFlashNonce,
    navigate: navigate == null ? undefined : openDocsHref,
  });
  const tiles: ReadonlyArray<TilingTile> = [...docTiles, ...widgetTiles];

  // Interaction: the homepage keeps the library's own pane tab strip OFF (the
  // top chrome bar owns workspace switching). Group tabs use the built-in
  // strip, themed per skin (`HOME_GROUP_TAB_STRIP`), placed above the header.
  // The two light skins (Editorial, Canvas) additionally hide the resize
  // handles so the airy gutters carry the separation (drag resize still works
  // through the invisible hit area). Workspace navigation is on: swipe, slide,
  // spring-load, and `WORKSPACE_KEY_BINDINGS` (Alt+1..9 / Alt+arrows) merged
  // into the default keymap — colliding chords (Alt+1..9) become workspace
  // switches.
  const interaction: TilingInteractionCapabilities = React.useMemo(
    (): TilingInteractionCapabilities => ({
      paneSwitching: {
        showTabStrip: "maximized",
        tabStrip: {
          placement: "top",
          theme: HOME_PANE_TAB_STRIP[skin],
          renderTabLabel: (tab: TilingPaneTab): string =>
            homeTabLabel(tab.tileId, tab.title),
        },
      },
      // The phone layout's gestures, on a phone and in the Phone view: a double tap (there, a double-click too) on a
      // title bar maximizes the pane, and a finger's swipe along a group's tabs switches them (the Phone view's mouse
      // drags a tab strip's group instead: its adapter leaves tab strips alone).
      maximize: { keepGroupTabStrip: true, titleBarDoubleClick: isMobile || phoneView },
      grouping: {
        swipeTabs: isMobile || phoneView,
        enable: groupingEnabled,
        showGroupTabStrip: true,
        groupTabStrip: {
          placement: "top",
          theme: HOME_GROUP_TAB_STRIP[skin],
          renderTabLabel: (member: TilingGroupTabMember): string =>
            homeTabLabel(member.tileId, member.title),
        },
      },
      resizeHandlesVisible: skin === "mosaic",
      keyBindings: { bindings: [...WORKSPACE_KEY_BINDINGS] },
      // A trackpad swipes workspaces with Cmd held, so a plain sideways scroll stays the panes'. In the Phone view it
      // needs no key and opens folded panes too, as a finger does on a phone.
      swipe: { modifier: phoneView ? null : "meta" },
      folds: { wheelSwipe: phoneView },
      workspaces: {
        enable: true,
        followMovedLeaf: true,
        switch: {
          wheelSwipe: true,
          touchSwipe: true,
          transition: "slide",
          cues: { between: swipeCues.between, ends: swipeCues.ends },
          endLabels: SWIPE_END_LABELS,
        },
        springLoad: { dwellMs: 450 },
      },
    }),
    [groupingEnabled, isMobile, phoneView, skin, swipeCues.between, swipeCues.ends],
  );

  const background: React.CSSProperties = SKIN_PAGE_BACKGROUND[skin];

  return (
    <main
      className={`mosaic-rise flex w-full flex-col font-sans ${
        // Read mode is a plain scrolling page; every other layout is a
        // viewport-sized app whose panes scroll inside themselves. It is
        // sized to the visible viewport (dvh): on phones 100vh is the height
        // with the browser's toolbars hidden, so the bottom of the app sat
        // under them and the page scrolled. h-screen stays as the fallback;
        // the supports variant is emitted after the base utilities, so dvh
        // wins where the browser has it (plain h-dvh is emitted first).
        isReadMode
          ? "min-h-screen"
          : "h-screen supports-[height:100dvh]:h-dvh max-h-screen supports-[height:100dvh]:max-h-dvh min-h-0 overflow-hidden"
      } ${
        isMobile ? "gap-0.5 p-0.5" : "gap-2 p-3"
      } ${
        skin === "editorial"
          ? "text-[#241f17]"
          : skin === "canvas"
            ? "text-slate-700"
            : "text-stone-100"
      }`}
      style={background}
    >
      <TilingWorkspaceSwipeScope>
        <HomeTopBar
          skin={skin}
          onSkinChange={setSkin}
          workspaceTabs={workspaceTabs}
          isMobile={isMobile}
          mobileMode={mobileMode}
          onMobileModeChange={onMobileModeChange}
          swipeCues={swipeCues}
          onSwipeCuesChange={onSwipeCuesChange}
          onResetWorkspace={(): void => {
            applyReset("workspace");
          }}
          onResetAll={(): void => {
            applyReset("all");
          }}
          resetWorkspaceDisabled={resetWorkspaceDisabled}
          resetAllDisabled={resetAllDisabled}
          snapshotHeld={snapshotHeld}
          onRestoreSnapshot={restoreSnapshot}
          dragPreview={dragPreview}
          onDragPreviewChange={onDragPreviewChange}
          heldLook={heldLook}
          onHeldLookChange={onHeldLookChange}
          phoneView={phoneView}
          navigate={navigate}
        />
        <PhoneStage
          // The stage: the phone frame (or, in every other layout, the
          // demo's own box) and, beside the frame, the Phone view's two
          // columns of words (not on a phone). It fills the rest of the
          // screen as the frame did before, so the frame's size and place
          // don't change; the columns are positioned against it, out of the
          // flow.
          skin={skin}
          phoneView={phoneView}
          isMobile={isMobile}
          menuBar={
            <PhoneMenuBar
              mode="tiles"
              skin={skin}
              onSkinChange={setSkin}
              swipeCues={swipeCues}
              onSwipeCuesChange={onSwipeCuesChange}
              workspaceTabs={phoneViewTabs}
              tabsLabel="workspaces, in the phone"
            />
          }
        >
          <div
            ref={panesRef}
            // The panes: the swipe area and the bounds of the swipe's cues.
            // Read: a column, so the page fills the rest of the screen.
            className={`min-h-0 min-w-0 flex-1 ${isReadMode ? "flex flex-col" : ""}`}
            style={SKIN_SWIPE_STAGE[skin]}
            {...workspaceTabs.panelProps(workspaceController.set.activeId)}
          >
            {isReadMode ? (
              // Phone, Read: the active workspace's panes as one stacked page;
              // the bar's tabs switch workspaces as in Tiles, and a swipe is
              // drawn as Tiles draws it (the same interaction and theme).
              <ReadStackMobile
                tiles={tiles}
                workspaces={workspaceController.set}
                onWorkspacesChange={workspaceController.onWorkspacesChange}
                interaction={interaction}
                theme={rendererTheme}
                themeId={RENDERER_THEME_ID}
                skin={skin}
              />
            ) : (
              // Every other viewport, phones in Tiles included: the one
              // workspace set and renderer. Where a split doesn't fit it folds
              // (`LAYOUT_CONFIG.fold`), so a phone shows one pane with spines,
              // and turning it keeps the same workspaces and focus.
              <TilingRenderer
                ref={commandHandleRef}
                workspaces={workspaceController.set}
                onWorkspacesChange={workspaceController.onWorkspacesChange}
                workspaceDefaults={HOME_WORKSPACE_SEED}
                tiles={tiles}
                config={isMobile || phoneView ? PHONE_LAYOUT_CONFIG : LAYOUT_CONFIG}
                assumedSize={phoneView ? PHONE_VIEW_ASSUMED_SIZE : isMobile ? PHONE_ASSUMED_SIZE : undefined}
                interaction={interaction}
                orphanTiles="report"
                inactiveWorkspaces="keep-mounted"
                // Canvas runs its full consumer-authored `TilingTheme` (the `theme`
                // prop takes precedence over `themeId`), so the renderer-owned
                // surfaces (root/viewport/divider/drag chrome) paint the Canvas desk
                // vocabulary too. Mosaic keeps the built-in `mosaic` theme via
                // `themeId`, and Editorial that theme with its own folded strips
                // (its pane chrome is fully custom and the other renderer-owned
                // surfaces stay transparent under `mosaic`).
                theme={rendererTheme}
                themeId={RENDERER_THEME_ID}
                focusedLeafId={focusedLeafId}
                onFocusedLeafChange={setFocusedLeafId}
                maximizedLeafId={maximizedLeafId}
                onMaximizedLeafChange={setMaximizedLeafId}
                {...phoneViewTabs.rendererProps}
                onWorkspaceSwitch={onWorkspaceSwitch}
                // The top bar's drop-preview switch: snap to slot (default) or indicator.
                dragPreview={dragPreview}
                // The top bar's held switch; "auto" is the renderer's default, so no prop.
                heldLook={heldLook === "auto" ? undefined : heldLook}
                renderTile={(args: TilingRenderTileProps): React.ReactNode =>
                  // Each skin's tile consumes the library `TilingRenderTileProps`
                  // directly — group representation comes from `args.group`. A
                  // dragged pane is the same pane, lifted. No prop threading.
                  skin === "editorial" ? (
                    <EditorialTile {...args} />
                  ) : skin === "canvas" ? (
                    <CanvasTile {...args} />
                  ) : (
                    <DocTile {...args} />
                  )
                }
              />
            )}
          </div>
        </PhoneStage>
        {isMobile ? null : (
          <HomeBottomBar
            skin={skin}
            commandHandleRef={commandHandleRef}
            interaction={interaction}
            groupingEnabled={groupingEnabled}
            layout={activeLayout}
            workspaceSet={workspaceController.set}
            focusedLeafId={stripFocusedLeafId}
            isCoarsePointer={isCoarsePointer}
            onResetCommand={applyReset}
          />
        )}
      </TilingWorkspaceSwipeScope>
    </main>
  );
}
