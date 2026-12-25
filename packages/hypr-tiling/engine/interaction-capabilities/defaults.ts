import { DEFAULT_TOUCH_LONG_PRESS_MS } from "../drag-machine";
import { DRAG_RECOVERY_DEFAULT_MAX_DRAGGING_IDLE_MS } from "../drag-recovery";
import { TILING_DROP_INTENT_CONFIG } from "../drop-intent-resolver";
import { TILING_KEYMAP_DEFAULTS } from "../pane-switching";
import { TILING_SWIPE_DEFAULTS } from "../swipe-config";
import { TILING_SWIPE_CUES_DEFAULTS } from "../swipe-cues";
import type {
  ResolvedTilingGroupTabStripOptions,
  ResolvedTilingGroupTabStripTheme,
  ResolvedTilingInteractionCapabilities,
  ResolvedTilingPaneTabStripOptions,
  TilingInteractionCapabilities,
} from "../types";

/** No wall words: the host gave none. */
export const NO_END_LABELS: { readonly first: string | null; readonly last: string | null } = Object.freeze({
  first: null,
  last: null,
});

/**
 * Default CSS tokens for the built-in group tab strip: a dark row with a
 * quiet active pill. Hosts override any subset via `groupTabStrip.theme`.
 */
export const TILING_GROUP_TAB_STRIP_THEME_DEFAULTS: ResolvedTilingGroupTabStripTheme = {
  background: "rgba(0, 0, 0, 0.45)",
  borderColor: "rgba(255, 255, 255, 0.1)",
  tabColor: "rgb(148, 163, 184)",
  tabHoverColor: "rgb(226, 232, 240)",
  tabActiveColor: "rgb(255, 251, 235)",
  tabBackground: "transparent",
  tabActiveBackground: "rgba(255, 255, 255, 0.08)",
  accent: "rgb(252, 211, 77)",
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: "10px",
  letterSpacing: "0.08em",
  radius: "0px",
  gap: "2px",
  paddingX: "6px",
  controlColor: "rgb(168, 162, 158)",
  controlHoverColor: "rgb(254, 243, 199)",
  railBackground: "rgba(255, 255, 255, 0.02)",
  railBorderColor: "rgba(255, 255, 255, 0.1)",
  nestedTabActiveBackground: "rgba(255, 255, 255, 0.08)",
  nestedTabActiveColor: "rgb(255, 251, 235)",
};

/**
 * Default CSS tokens for the top-level pane tab strip: same row as the group
 * strip, with a solid active pill. Hosts override any subset via
 * `paneSwitching.tabStrip.theme`.
 */
export const TILING_PANE_TAB_STRIP_THEME_DEFAULTS: ResolvedTilingGroupTabStripTheme = {
  ...TILING_GROUP_TAB_STRIP_THEME_DEFAULTS,
  tabActiveBackground: "rgb(252, 211, 77)",
  tabActiveColor: "rgb(12, 13, 16)",
  nestedTabActiveColor: "rgb(12, 13, 16)",
};

/** Default built-in strip: top of the pane, 28px, eject and ungroup shown. */
export const TILING_GROUP_TAB_STRIP_DEFAULTS: ResolvedTilingGroupTabStripOptions = {
  placement: "top",
  height: 28,
  showUngroup: true,
  showEject: true,
  theme: TILING_GROUP_TAB_STRIP_THEME_DEFAULTS,
};

/** Default top-level pane strip: top of the viewport, group-strip height, solid pill. */
export const TILING_PANE_TAB_STRIP_DEFAULTS: ResolvedTilingPaneTabStripOptions = {
  placement: "top",
  height: TILING_GROUP_TAB_STRIP_DEFAULTS.height,
  theme: TILING_PANE_TAB_STRIP_THEME_DEFAULTS,
};

/**
 * All-enabled defaults. An undefined capability config (or any undefined field)
 * resolves to these via `resolveInteractionCapabilities`.
 *
 * The lone opt-IN exception is `paneSwitching.showContentToggle`: it defaults to
 * `false`. That checkbox (a group tab strip's "show pane body" toggle) is a
 * development / demo affordance — a consumer app renders its own pane content
 * and never wants an end-user control that blanks it. Suppressed by default, the
 * initial pane-content-visible flag pins ON (see `resolveInitialPaneContentVisible`),
 * so panes paint their content at rest with no wiring. A tooling surface that
 * genuinely wants the toggle (e.g. a tooling surface) opts back in with
 * `paneSwitching: { showContentToggle: true }`.
 */
export const TILING_INTERACTION_CAPABILITY_DEFAULTS: ResolvedTilingInteractionCapabilities = {
  resize: "both",
  // Visible chrome (resting + hover bar / resize cursor) whenever resize is on.
  // Opt out with `resizeHandlesVisible: false` for airy gap-only separators.
  resizeHandlesVisible: true,
  rearrange: true,
  dragMode: "live",
  touchDrag: {
    enable: true,
    longPressMs: DEFAULT_TOUCH_LONG_PRESS_MS,
  },
  dragRecovery: {
    enable: true,
    maxDraggingIdleMs: DRAG_RECOVERY_DEFAULT_MAX_DRAGGING_IDLE_MS,
  },
  customCursor: true,
  focus: true,
  maximize: { enable: true, keepGroupTabStrip: true, titleBarDoubleClick: false },
  paneSwitching: {
    enable: true,
    showTabStrip: true,
    tabStrip: TILING_PANE_TAB_STRIP_DEFAULTS,
    showContentToggle: false,
    showSwitcherOverlay: true,
    tabDoubleClickMaximize: true,
    multiSelectGrouping: true,
  },
  // `collapse` is the lone opt-IN title-bar control (see the `showContentToggle`
  // note above): titlebar-only collapse is a newer, behavior-changing affordance,
  // so it defaults OFF for backward compatibility — a consumer turns it on with
  // `paneTitleBarControls: { collapse: true }`.
  paneTitleBarControls: { sizing: true, acquireSpace: true, collapse: false },
  dropHitZoneGeometry: {
    centerRatio: TILING_DROP_INTENT_CONFIG.centerRatio,
    centerRatioX: TILING_DROP_INTENT_CONFIG.centerRatio,
    centerRatioY: TILING_DROP_INTENT_CONFIG.centerRatio,
    centerMinPx: TILING_DROP_INTENT_CONFIG.centerMinPx,
  },
  keymap: TILING_KEYMAP_DEFAULTS,
  keyBindings: { bindings: [], replaceDefaults: false },
  masterLayout: true,
  grouping: {
    enable: true,
    showGroupTabStrip: true,
    groupOnDrop: true,
    swipeTabs: false,
    groupTabStrip: TILING_GROUP_TAB_STRIP_DEFAULTS,
  },
  // Gesture switching is opt-IN (like `showContentToggle` / `collapse`): a
  // horizontal wheel over the viewport must keep scrolling inner content
  // unless the host asked for swipe navigation.
  workspaces: {
    enable: true,
    followMovedLeaf: false,
    switch: {
      wheelSwipe: false,
      touchSwipe: false,
      transition: "none",
      cues: TILING_SWIPE_CUES_DEFAULTS,
      endLabels: NO_END_LABELS,
    },
    // Spring-loaded tab drop is opt-in too: a pane parked over a tab must not
    // move workspaces unless the host asked for it.
    springLoad: null,
  },
  swipe: TILING_SWIPE_DEFAULTS,
  // Opt-in as the workspace's wheel swipe is: a horizontal wheel over a folded
  // layout does nothing unless the host asked for it.
  folds: { wheelSwipe: false },
};

/**
 * Interaction preset for static (config-driven) product dashboards: only height
 * dividers resize (`resize: "vertical"`), and every interactive surface that
 * assumes a rearrangeable/maximizable lab layout is off (no drag-rearrange, no
 * pane focus selection, no maximize, no pane switching / tab strip). Dashboards
 * pass this instead of hand-repeating the disable set.
 *
 * Per-pane title-bar controls (sizing + acquire-space) are OFF here too:
 * dashboards ship a curated layout with PRE-CONFIGURED static panes and are
 * resize-only by intent, so letting an end-user re-pin a pane's bbox or have one
 * pane absorb its siblings' space would fight the authored composition. End-user
 * per-pane sizing belongs to interactive workspaces (the all-enabled default), not
 * config-driven dashboards.
 */
export const TILING_DASHBOARD_PRESET: TilingInteractionCapabilities = {
  resize: "vertical",
  rearrange: false,
  focus: false,
  maximize: { enable: false },
  paneSwitching: { enable: false },
  paneTitleBarControls: { sizing: false, acquireSpace: false, collapse: false },
};
