import { resolveKeymap } from "../pane-switching";
import { TILING_SWIPE_DEFAULTS, resolveSwipeConfig } from "../swipe-config";
import { resolveSwipeCues, type ResolvedTilingSwipeCues } from "../swipe-cues";
import { resolveSpringLoadCapability } from "../workspace-spring-load";
import type { TilingWorkspaceTransitionMode } from "../workspace-transition";
import type {
  ResolvedTilingGroupTabStripOptions,
  ResolvedTilingGroupTabStripTheme,
  ResolvedTilingGroupingCapability,
  ResolvedTilingInteractionCapabilities,
  ResolvedTilingPaneTabStripOptions,
  ResolvedTilingWorkspaceSwitchCapability,
  ResolvedTilingWorkspacesCapability,
  TilingGroupTabStripOptions,
  TilingGroupTabStripTheme,
  TilingGroupingCapability,
  TilingInteractionCapabilities,
  TilingKeymap,
  TilingMaximizeCapability,
  TilingPaneSwitchingCapability,
  TilingPaneTabStripOptions,
  TilingResizeCapability,
  TilingSplitAxis,
  TilingWorkspaceSwitchCapability,
  TilingWorkspacesCapability,
} from "../types";
import {
  NO_END_LABELS,
  TILING_GROUP_TAB_STRIP_DEFAULTS,
  TILING_GROUP_TAB_STRIP_THEME_DEFAULTS,
  TILING_INTERACTION_CAPABILITY_DEFAULTS,
  TILING_PANE_TAB_STRIP_DEFAULTS,
  TILING_PANE_TAB_STRIP_THEME_DEFAULTS,
} from "./defaults";

/**
 * Merge keymap sources by precedence: per-capability keybinding overrides win
 * over the top-level `keymap`, which wins over the documented defaults. Returns
 * a partial keymap suitable for `resolveKeymap`.
 */
function mergeKeymapSources(
  topLevel: TilingKeymap | undefined,
  maximize: TilingMaximizeCapability | undefined,
  paneSwitching: TilingPaneSwitchingCapability | undefined,
): TilingKeymap {
  return {
    toggleMaximize: maximize?.keymap?.toggleMaximize ?? topLevel?.toggleMaximize,
    restore: maximize?.keymap?.restore ?? topLevel?.restore,
    previousPane: paneSwitching?.keymap?.previousPane ?? topLevel?.previousPane,
    nextPane: paneSwitching?.keymap?.nextPane ?? topLevel?.nextPane,
    jumpToPane: paneSwitching?.keymap?.jumpToPane ?? topLevel?.jumpToPane,
    // Directional-focus + move-mode bindings are top-level only (no
    // per-capability override surface), so they pass straight through.
    focusLeft: topLevel?.focusLeft,
    focusRight: topLevel?.focusRight,
    focusUp: topLevel?.focusUp,
    focusDown: topLevel?.focusDown,
    enterMoveMode: topLevel?.enterMoveMode,
    focusCurrentOrLast: topLevel?.focusCurrentOrLast,
    cycleLayoutMode: topLevel?.cycleLayoutMode,
    cycleMasterOrientation: topLevel?.cycleMasterOrientation,
    incrementMasterCount: topLevel?.incrementMasterCount,
    decrementMasterCount: topLevel?.decrementMasterCount,
    incrementMasterRatio: topLevel?.incrementMasterRatio,
    decrementMasterRatio: topLevel?.decrementMasterRatio,
    toggleGroup: topLevel?.toggleGroup,
    groupTabNext: topLevel?.groupTabNext,
    groupTabPrevious: topLevel?.groupTabPrevious,
  };
}

/**
 * Single defaulting helper for `TilingInteractionCapabilities`. `undefined` /
 * `null` → all enabled; a partial override merges field-by-field over the
 * all-enabled defaults. Uses nullish coalescing so an explicit `false` (e.g.
 * `rearrange: false`, `maximize.enable: false`) is preserved and never
 * overridden by the default. Idempotent: re-resolving a resolved object yields
 * the same result.
 */
export function resolveInteractionCapabilities(
  capabilities?: TilingInteractionCapabilities | null,
): ResolvedTilingInteractionCapabilities {
  return {
    resize: capabilities?.resize ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.resize,
    resizeHandlesVisible:
      capabilities?.resizeHandlesVisible
      ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.resizeHandlesVisible,
    rearrange: capabilities?.rearrange ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.rearrange,
    dragMode: capabilities?.dragMode ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.dragMode,
    touchDrag: {
      enable: capabilities?.touchDrag?.enable ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.touchDrag.enable,
      // Negative long-press is nonsensical (a timer cannot fire before t=0); clamp
      // to a non-negative delay. 0 = immediate (held touch picks up at once).
      longPressMs: Math.max(
        0,
        capabilities?.touchDrag?.longPressMs ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.touchDrag.longPressMs,
      ),
    },
    dragRecovery: {
      enable: capabilities?.dragRecovery?.enable ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.dragRecovery.enable,
      // Negative deadlines are nonsensical (a timer cannot fire before t=0);
      // clamp to a non-negative delay, mirroring the touch long-press clamp.
      maxDraggingIdleMs: Math.max(
        0,
        capabilities?.dragRecovery?.maxDraggingIdleMs
          ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.dragRecovery.maxDraggingIdleMs,
      ),
    },
    customCursor: capabilities?.customCursor ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.customCursor,
    focus: capabilities?.focus ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.focus,
    maximize: {
      enable: capabilities?.maximize?.enable ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.maximize.enable,
      keepGroupTabStrip:
        capabilities?.maximize?.keepGroupTabStrip
        ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.maximize.keepGroupTabStrip,
      titleBarDoubleClick:
        capabilities?.maximize?.titleBarDoubleClick
        ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.maximize.titleBarDoubleClick,
    },
    paneSwitching: {
      enable:
        capabilities?.paneSwitching?.enable ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.paneSwitching.enable,
      showTabStrip:
        capabilities?.paneSwitching?.showTabStrip
        ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.paneSwitching.showTabStrip,
      tabStrip: resolvePaneTabStripOptions(capabilities?.paneSwitching?.tabStrip),
      showContentToggle:
        capabilities?.paneSwitching?.showContentToggle
        ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.paneSwitching.showContentToggle,
      showSwitcherOverlay:
        capabilities?.paneSwitching?.showSwitcherOverlay
        ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.paneSwitching.showSwitcherOverlay,
      tabDoubleClickMaximize:
        capabilities?.paneSwitching?.tabDoubleClickMaximize
        ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.paneSwitching.tabDoubleClickMaximize,
      multiSelectGrouping:
        capabilities?.paneSwitching?.multiSelectGrouping
        ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.paneSwitching.multiSelectGrouping,
    },
    paneTitleBarControls: {
      sizing:
        capabilities?.paneTitleBarControls?.sizing
        ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.paneTitleBarControls.sizing,
      acquireSpace:
        capabilities?.paneTitleBarControls?.acquireSpace
        ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.paneTitleBarControls.acquireSpace,
      collapse:
        capabilities?.paneTitleBarControls?.collapse
        ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.paneTitleBarControls.collapse,
    },
    dropHitZoneGeometry: resolveDropHitZoneGeometry(capabilities?.dropHitZoneGeometry),
    keymap: resolveKeymap(
      mergeKeymapSources(capabilities?.keymap, capabilities?.maximize, capabilities?.paneSwitching),
    ),
    keyBindings: {
      bindings: capabilities?.keyBindings?.bindings ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.keyBindings.bindings,
      replaceDefaults:
        capabilities?.keyBindings?.replaceDefaults
        ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.keyBindings.replaceDefaults,
    },
    masterLayout: capabilities?.masterLayout ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.masterLayout,
    grouping: resolveGroupingCapability(capabilities?.grouping),
    workspaces: resolveWorkspacesCapability(capabilities?.workspaces),
    swipe: capabilities?.swipe == null ? TILING_SWIPE_DEFAULTS : resolveSwipeConfig(capabilities.swipe),
    folds: { wheelSwipe: capabilities?.folds?.wheelSwipe ?? false },
  };
}

/**
 * Resolve a partial {@link TilingGroupTabStripTheme} over the passed
 * defaults (group quiet pill, or pane solid pill). Shared by both strips.
 */
export function resolveGroupTabStripTheme(
  theme: TilingGroupTabStripTheme | undefined,
  defaults: ResolvedTilingGroupTabStripTheme = TILING_GROUP_TAB_STRIP_THEME_DEFAULTS,
): ResolvedTilingGroupTabStripTheme {
  const borderColor: string = theme?.borderColor ?? defaults.borderColor;
  const tabActiveColor: string = theme?.tabActiveColor ?? defaults.tabActiveColor;
  return {
    background: theme?.background ?? defaults.background,
    borderColor,
    tabColor: theme?.tabColor ?? defaults.tabColor,
    tabHoverColor: theme?.tabHoverColor ?? defaults.tabHoverColor,
    tabActiveColor,
    tabBackground: theme?.tabBackground ?? defaults.tabBackground,
    tabActiveBackground: theme?.tabActiveBackground ?? defaults.tabActiveBackground,
    accent: theme?.accent ?? defaults.accent,
    fontFamily: theme?.fontFamily ?? defaults.fontFamily,
    fontSize: theme?.fontSize ?? defaults.fontSize,
    letterSpacing: theme?.letterSpacing ?? defaults.letterSpacing,
    radius: theme?.radius ?? defaults.radius,
    gap: theme?.gap ?? defaults.gap,
    paddingX: theme?.paddingX ?? defaults.paddingX,
    controlColor: theme?.controlColor ?? defaults.controlColor,
    controlHoverColor: theme?.controlHoverColor ?? defaults.controlHoverColor,
    railBackground: theme?.railBackground ?? defaults.railBackground,
    railBorderColor: theme?.railBorderColor ?? borderColor,
    nestedTabActiveBackground:
      theme?.nestedTabActiveBackground ?? defaults.nestedTabActiveBackground,
    nestedTabActiveColor: theme?.nestedTabActiveColor ?? tabActiveColor,
  };
}

function resolveGroupTabStripOptions(
  options: TilingGroupTabStripOptions | undefined,
): ResolvedTilingGroupTabStripOptions {
  const defaults: ResolvedTilingGroupTabStripOptions = TILING_GROUP_TAB_STRIP_DEFAULTS;
  return {
    placement: options?.placement ?? defaults.placement,
    height: options?.height ?? defaults.height,
    showUngroup: options?.showUngroup ?? defaults.showUngroup,
    showEject: options?.showEject ?? defaults.showEject,
    theme: resolveGroupTabStripTheme(options?.theme),
  };
}

function resolvePaneTabStripOptions(
  options: TilingPaneTabStripOptions | undefined,
): ResolvedTilingPaneTabStripOptions {
  const defaults: ResolvedTilingPaneTabStripOptions = TILING_PANE_TAB_STRIP_DEFAULTS;
  return {
    placement: options?.placement ?? defaults.placement,
    height: options?.height ?? defaults.height,
    theme: resolveGroupTabStripTheme(options?.theme, TILING_PANE_TAB_STRIP_THEME_DEFAULTS),
  };
}

/**
 * Resolve the `grouping` capability. A bare boolean is shorthand for
 * `{ enable }` (`showGroupTabStrip` keeps its default `true`); the object form
 * merges field-by-field over the all-enabled defaults via nullish coalescing,
 * so an explicit `false` on either field is preserved. `groupTabStrip` merges
 * the same way; `showGroupTabStrip` already defaults to `true`.
 */
function resolveGroupingCapability(
  grouping: boolean | TilingGroupingCapability | undefined,
): ResolvedTilingGroupingCapability {
  if (typeof grouping === "boolean") {
    return {
      enable: grouping,
      showGroupTabStrip: TILING_INTERACTION_CAPABILITY_DEFAULTS.grouping.showGroupTabStrip,
      groupOnDrop: TILING_INTERACTION_CAPABILITY_DEFAULTS.grouping.groupOnDrop,
      swipeTabs: TILING_INTERACTION_CAPABILITY_DEFAULTS.grouping.swipeTabs,
      groupTabStrip: resolveGroupTabStripOptions(undefined),
    };
  }
  const enable: boolean = grouping?.enable ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.grouping.enable;
  return {
    enable,
    showGroupTabStrip:
      grouping?.showGroupTabStrip
      ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.grouping.showGroupTabStrip,
    // Ignored while grouping is off: no drop groups then anyway, and a swap stays as it is.
    groupOnDrop: !enable || (grouping?.groupOnDrop ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.grouping.groupOnDrop),
    swipeTabs: grouping?.swipeTabs ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.grouping.swipeTabs,
    groupTabStrip: resolveGroupTabStripOptions(grouping?.groupTabStrip),
  };
}

/**
 * Resolve the `workspaces` capability. A bare boolean is shorthand for
 * `{ enable }` (`followMovedLeaf` keeps its default `false`, `switch` its
 * all-off default, `springLoad` off); the object form merges field-by-field
 * over the defaults via nullish coalescing, so an explicit `false` on any
 * field is preserved. `springLoad` resolves through
 * `resolveSpringLoadCapability`: `false` / omitted → `null`, an object → the
 * merged `TilingSpringLoadConfig`. Re-resolving a resolved object is stable
 * (`null` stays `null`, a config re-merges to itself).
 */
function resolveWorkspacesCapability(
  workspaces: boolean | TilingWorkspacesCapability | undefined,
): ResolvedTilingWorkspacesCapability {
  if (typeof workspaces === "boolean") {
    return {
      enable: workspaces,
      followMovedLeaf: TILING_INTERACTION_CAPABILITY_DEFAULTS.workspaces.followMovedLeaf,
      switch: TILING_INTERACTION_CAPABILITY_DEFAULTS.workspaces.switch,
      springLoad: TILING_INTERACTION_CAPABILITY_DEFAULTS.workspaces.springLoad,
    };
  }
  return {
    enable: workspaces?.enable ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.workspaces.enable,
    followMovedLeaf:
      workspaces?.followMovedLeaf
      ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.workspaces.followMovedLeaf,
    switch: resolveWorkspaceSwitchCapability(workspaces?.switch),
    springLoad: resolveSpringLoadCapability(workspaces?.springLoad),
  };
}

/**
 * Resolve the `workspaces.switch` gesture capability: which inputs swipe (both off by default; their numbers are
 * `interaction.swipe`), and the transition (`"none"` by default: no stage mounted).
 */
export function resolveWorkspaceSwitchCapability(
  capability: TilingWorkspaceSwitchCapability | undefined,
): ResolvedTilingWorkspaceSwitchCapability {
  const defaults: ResolvedTilingWorkspaceSwitchCapability =
    TILING_INTERACTION_CAPABILITY_DEFAULTS.workspaces.switch;
  // A config object (the shape before `interaction.swipe`) still turns it on; its numbers belong in `interaction.swipe`.
  const wheelSwipe: boolean = capability?.wheelSwipe == null ? defaults.wheelSwipe : Boolean(capability.wheelSwipe);
  const touchSwipe: boolean = capability?.touchSwipe ?? defaults.touchSwipe;
  const transition: TilingWorkspaceTransitionMode = capability?.transition ?? defaults.transition;
  const cues: ResolvedTilingSwipeCues = resolveSwipeCues(capability?.cues);
  const first: string | null = typeof capability?.endLabels?.first === "string" ? capability.endLabels.first : null;
  const last: string | null = typeof capability?.endLabels?.last === "string" ? capability.endLabels.last : null;
  const endLabels = first == null && last == null ? NO_END_LABELS : { first, last };
  return { wheelSwipe, touchSwipe, transition, cues, endLabels };
}

/**
 * Resolve the per-axis drop hit-zone geometry. The symmetric `centerRatio` sets
 * both axes; a per-axis override (`centerRatioX` / `centerRatioY`) wins for that
 * axis. `centerRatio` is retained as the representative (X-axis) value for
 * telemetry + the single-knob display.
 */
function resolveDropHitZoneGeometry(
  geometry: TilingInteractionCapabilities["dropHitZoneGeometry"],
): ResolvedTilingInteractionCapabilities["dropHitZoneGeometry"] {
  const symmetric: number =
    geometry?.centerRatio ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.dropHitZoneGeometry.centerRatio;
  const centerRatioX: number = geometry?.centerRatioX ?? symmetric;
  const centerRatioY: number = geometry?.centerRatioY ?? symmetric;
  return {
    centerRatio: centerRatioX,
    centerRatioX,
    centerRatioY,
    centerMinPx:
      geometry?.centerMinPx ?? TILING_INTERACTION_CAPABILITY_DEFAULTS.dropHitZoneGeometry.centerMinPx,
  };
}

/**
 * Pure capability gate for a single split divider. Maps the resize capability
 * onto a split node's `axis` per the documented axis convention (see
 * `TilingResizeCapability`): a split with `axis: "horizontal"` is a width
 * divider (side-by-side panes), a split with `axis: "vertical"` is a height
 * divider (stacked panes).
 *
 * - `"none"` → no divider resizes.
 * - `"both"` → every divider resizes.
 * - `"horizontal"` → only width dividers (split `axis === "horizontal"`).
 * - `"vertical"` → only height dividers (split `axis === "vertical"`).
 */
export function isResizeAxisEnabled(
  capability: TilingResizeCapability,
  splitAxis: TilingSplitAxis,
): boolean {
  if (capability === "none") {
    return false;
  }
  if (capability === "both") {
    return true;
  }
  return capability === splitAxis;
}
