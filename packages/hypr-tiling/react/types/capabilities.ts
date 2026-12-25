import { resolveCommandGates as resolveEngineCommandGates, type TilingCommandGates } from "../../engine/commands";
import {
  TILING_DASHBOARD_PRESET as ENGINE_DASHBOARD_PRESET,
  TILING_INTERACTION_CAPABILITY_DEFAULTS as ENGINE_CAPABILITY_DEFAULTS,
  resolveInteractionCapabilities as resolveEngineCapabilities,
} from "../../engine/interaction-capabilities";
import type { TilingSwipeConfig } from "../../engine/swipe-config";
import type * as Engine from "../../engine/types";
import type {
  ResolvedTilingDragRecoveryCapability,
  ResolvedTilingDropHitZoneGeometryCapability,
  ResolvedTilingFoldsCapability,
  ResolvedTilingKeyBindings,
  ResolvedTilingKeymap,
  ResolvedTilingMaximizeCapability,
  ResolvedTilingPaneTitleBarControlsCapability,
  ResolvedTilingTouchDragCapability,
  ResolvedTilingWorkspacesCapability,
  TilingDragMode,
  TilingDragRecoveryCapability,
  TilingDropHitZoneGeometryCapability,
  TilingFoldsCapability,
  TilingKeyBindings,
  TilingKeymap,
  TilingMaximizeCapability,
  TilingPaneTitleBarControlsCapability,
  TilingRendererMode,
  TilingResizeCapability,
  TilingTouchDragCapability,
  TilingWorkspacesCapability,
} from "../../engine/types";
import type {
  ResolvedTilingGroupTabStripOptions,
  ResolvedTilingGroupingCapability,
  ResolvedTilingPaneSwitchingCapability,
  ResolvedTilingPaneTabStripOptions,
  TilingGroupTabStripOptions,
  TilingGroupingCapability,
  TilingPaneSwitchingCapability,
  TilingPaneTabStripOptions,
} from "./tab-strips";

/**
 * Public, reactive interaction-capability flags for the tiling renderer. All
 * fields are optional; an `undefined` field (or an `undefined` config object)
 * resolves to the all-enabled default via `resolveInteractionCapabilities`.
 */
export interface TilingInteractionCapabilities {
  /** Divider resize capability. Default `"both"` (every divider resizable). */
  resize?: TilingResizeCapability;
  /**
   * Whether split-divider resize handles are visibly rendered. `false` hides
   * handle chrome (separator paint / hover affordance) while preserving the
   * divider hit-target and resize capability gating from `resize`.
   * Default `true` (chrome on when resize is enabled; opt out for gap-only).
   */
  resizeHandlesVisible?: boolean;
  /**
   * Drag-to-rearrange (move / swap / edge-insert) capability. When `false`,
   * panes are not draggable and no drop overlays / hit-zones activate.
   * Default `true`.
   */
  rearrange?: boolean;
  /**
   * Drag-to-rearrange feedback mode: `"preview"` (non-committing projected
   * overlays) vs `"live"` (Hyprland: the real pane lifted and held under the
   * pointer, the others close the gap, commit on release). Default `"live"` (the
   * resolved default in `TILING_INTERACTION_CAPABILITY_DEFAULTS`).
   * Only meaningful when `rearrange` is enabled; live mode is also unreachable
   * for static-pane layouts (drag-rearrange is auto-gated off there).
   */
  dragMode?: TilingDragMode;
  /**
   * Touch-drag hardening (touch enable + long-press disambiguation). Only
   * meaningful when `rearrange` is enabled. Default all-resolved
   * (`enable: true`, `longPressMs: 220`).
   */
  touchDrag?: TilingTouchDragCapability;
  /**
   * Drag self-healing recovery (idle watchdog + idempotent transient-style
   * teardown). Hardens the live drag against frame starvation. Only meaningful
   * in `dragMode: "live"`. Default all-resolved (`enable: true`,
   * `maxDraggingIdleMs: 5100`).
   */
  dragRecovery?: TilingDragRecoveryCapability;
  /**
   * Custom-rendered drag cursor (interaction tier "c"). When `true` (default),
   * an active live drag hides the OS cursor (`cursor: none` on the tiling root)
   * and renders a transform-pinned cursor element that follows the pointer and
   * reflects the drag FSM + drop validity (neutral grab / directional arrow /
   * swap / blocked). When `false`, the native OS cursor is used during drag.
   * Only meaningful in `dragMode: "live"`.
   */
  customCursor?: boolean;
  /** Pane focus selection. When `false`, focus selection is suppressed. Default `true`. */
  focus?: boolean;
  /** Maximize-to-viewport capability. Default all-enabled. */
  maximize?: TilingMaximizeCapability;
  /** Tab-like pane-switching capability. Default all-enabled. */
  paneSwitching?: TilingPaneSwitchingCapability;
  /**
   * Per-pane title-bar controls (in-header sizing + acquire-space). Default
   * all-enabled. Reactive: toggling a flag at runtime shows/hides the controls
   * without remount.
   */
  paneTitleBarControls?: TilingPaneTitleBarControlsCapability;
  /**
   * Adjustable drag-drop hit-zone geometry (center swap fraction, center
   * floor; the hold rule is the drag hit's own). Undefined → `TILING_DROP_INTENT_CONFIG`
   * defaults. Reactive: changing it at runtime re-shapes the drop zones (and
   * their visual overlay) immediately.
   */
  dropHitZoneGeometry?: TilingDropHitZoneGeometryCapability;
  /**
   * Top-level keymap. Capability-level `keymap` overrides take precedence over
   * this; this takes precedence over the documented defaults.
   */
  keymap?: TilingKeymap;
  /**
   * Public chord→command binding registry. Consumer bindings augment (and on a
   * chord collision override) the default keymap bindings; set
   * `replaceDefaults` to drop the built-in keymap path entirely. Undefined → the
   * default keymap bindings only.
   */
  keyBindings?: TilingKeyBindings;
  /**
   * Master/stack layout engine. When `true` (default),
   * the layout-mode + master commands (`cycle-layout-mode`,
   * `adjust-master-count`, `cycle-master-orientation`, `adjust-master-ratio`, …)
   * and their default keybindings are live, and a subtree set to
   * `layoutMode: "master"` renders as a master area + stack. When `false`, those
   * commands are no-ops (a `master`-mode tree still renders via the resolver, but
   * the user cannot change the mode/params). Default `true`.
   */
  masterLayout?: boolean;
  /**
   * Group / tabbed-stacking. A bare boolean is
   * shorthand for `{ enable }`; the object form additionally governs the
   * per-group tab strip via `showGroupTabStrip` (see
   * {@link TilingGroupingCapability}). Default `true` (grouping enabled, strip
   * rendered).
   */
  grouping?: boolean | TilingGroupingCapability;
  /**
   * Workspace-set navigation and reset commands (`switch-workspace`,
   * `cycle-workspace`, `move-leaf-to-workspace`, `reveal-tile`,
   * `reset-workspace`, `reset-workspaces`). A bare boolean is shorthand for
   * `{ enable }`. Default `enable: true` (like the other capabilities); the
   * renderer still forces the command gate off in single-layout mode (no
   * `workspaces` prop), so a dispatch there is a no-op. Reset commands
   * additionally no-op without `workspaceDefaults`. `followMovedLeaf`
   * is the default `follow` on `move-leaf-to-workspace` when the command
   * omits it (Hyprland `movetoworkspace` vs `movetoworkspacesilent`); default
   * `false`.
   */
  workspaces?: boolean | TilingWorkspacesCapability;
  /**
   * The swipe's numbers, for every swipe the renderer runs: a sideways swipe on a folded split's open side towards
   * its rail opens the folded pane (a finger's, or a trackpad's with `folds.wheelSwipe`), and
   * (with `workspaces.switch`'s `wheelSwipe` / `touchSwipe`) a swipe past the last fold that way changes workspace.
   * The nearest thing that way takes a swipe: content that can still scroll that way, then the fold, then the
   * workspace. Fields not given keep `TILING_SWIPE_DEFAULTS`.
   */
  swipe?: Partial<TilingSwipeConfig>;
  /** What opens a folded pane beside a tap on its spine and a finger's swipe (see {@link TilingFoldsCapability}). */
  folds?: TilingFoldsCapability;
}

/**
 * Fully-resolved interaction capabilities. The resolver sets every field;
 * `folds` is typed optional so objects built before it existed still
 * type-check. The resolved shape is a structural superset of
 * `TilingInteractionCapabilities`, so a resolved object can be re-fed to
 * `resolveInteractionCapabilities` (idempotent) and passed straight back into
 * the `interaction` prop.
 */
export interface ResolvedTilingInteractionCapabilities {
  /** Resolved divider resize capability. */
  resize: TilingResizeCapability;
  /** Whether split-divider resize handles are visibly rendered. */
  resizeHandlesVisible: boolean;
  /** Whether drag-to-rearrange is enabled. */
  rearrange: boolean;
  /** Resolved drag feedback mode (`"preview"` vs `"live"`). */
  dragMode: TilingDragMode;
  /** Resolved touch-drag hardening configuration. */
  touchDrag: ResolvedTilingTouchDragCapability;
  /** Resolved drag self-healing recovery configuration. */
  dragRecovery: ResolvedTilingDragRecoveryCapability;
  /** Whether the custom-rendered drag cursor is used during live drag. */
  customCursor: boolean;
  /** Whether pane focus selection is enabled. */
  focus: boolean;
  /** Resolved maximize-to-viewport capability. */
  maximize: ResolvedTilingMaximizeCapability;
  /** Resolved tab-like pane-switching capability. */
  paneSwitching: ResolvedTilingPaneSwitchingCapability;
  /** Resolved per-pane title-bar controls capability. */
  paneTitleBarControls: ResolvedTilingPaneTitleBarControlsCapability;
  /** Resolved adjustable drop hit-zone geometry. */
  dropHitZoneGeometry: ResolvedTilingDropHitZoneGeometryCapability;
  /** Resolved keymap (every chord explicit). */
  keymap: ResolvedTilingKeymap;
  /**
   * Resolved consumer key bindings (the raw registry passed through; an empty
   * binding list + `replaceDefaults: false` when omitted). The renderer matches
   * these before the default keymap path.
   */
  keyBindings: ResolvedTilingKeyBindings;
  /** Whether the master/stack layout engine is enabled. */
  masterLayout: boolean;
  /** Resolved group / tabbed-stacking capability. */
  grouping: ResolvedTilingGroupingCapability;
  /** Resolved workspace-set navigation capability. */
  workspaces: ResolvedTilingWorkspacesCapability;
  /** The swipe's numbers, every field explicit. */
  swipe: TilingSwipeConfig;
  /**
   * Resolved fold-opening capability. The resolver always sets it; optional so an object of this type built by hand
   * before the field existed still type-checks.
   */
  folds?: ResolvedTilingFoldsCapability;
}

// ── Capabilities with label renderers ────────────────────────────────────────
// The engine resolves capabilities without them; these carry them past it.

type SameKeys<A, B> = [Exclude<keyof A, keyof B>, Exclude<keyof B, keyof A>] extends [never, never] ? true : false;
type AssertTrue<T extends true> = T;
/** Fails to compile when an option is added to the engine's shape or to this file's, and not to both. */
type _SameOptions = [
  AssertTrue<SameKeys<Engine.TilingInteractionCapabilities, TilingInteractionCapabilities>>,
  AssertTrue<SameKeys<Engine.TilingPaneSwitchingCapability, TilingPaneSwitchingCapability>>,
  AssertTrue<SameKeys<Engine.TilingGroupingCapability, TilingGroupingCapability>>,
  AssertTrue<SameKeys<Engine.TilingPaneTabStripOptions, Omit<TilingPaneTabStripOptions, "renderTabLabel">>>,
  AssertTrue<SameKeys<Engine.TilingGroupTabStripOptions, Omit<TilingGroupTabStripOptions, "renderTabLabel">>>,
  AssertTrue<SameKeys<Engine.ResolvedTilingInteractionCapabilities, ResolvedTilingInteractionCapabilities>>,
  AssertTrue<SameKeys<Engine.ResolvedTilingPaneSwitchingCapability, ResolvedTilingPaneSwitchingCapability>>,
  AssertTrue<SameKeys<Engine.ResolvedTilingGroupingCapability, ResolvedTilingGroupingCapability>>,
  AssertTrue<
    SameKeys<Engine.ResolvedTilingPaneTabStripOptions, Omit<ResolvedTilingPaneTabStripOptions, "renderTabLabel">>
  >,
  AssertTrue<
    SameKeys<Engine.ResolvedTilingGroupTabStripOptions, Omit<ResolvedTilingGroupTabStripOptions, "renderTabLabel">>
  >,
];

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
export const TILING_INTERACTION_CAPABILITY_DEFAULTS: ResolvedTilingInteractionCapabilities = ENGINE_CAPABILITY_DEFAULTS;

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
export const TILING_DASHBOARD_PRESET: TilingInteractionCapabilities = ENGINE_DASHBOARD_PRESET;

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
  const resolved: ResolvedTilingInteractionCapabilities = resolveEngineCapabilities(capabilities);
  const grouping = capabilities?.grouping;
  const paneLabel = capabilities?.paneSwitching?.tabStrip?.renderTabLabel;
  const groupLabel =
    grouping != null && typeof grouping === "object" ? grouping.groupTabStrip?.renderTabLabel : undefined;
  // The engine built these two objects for this call, so they are ours to add to.
  if (paneLabel != null) {
    resolved.paneSwitching.tabStrip.renderTabLabel = paneLabel;
  }
  if (groupLabel != null) {
    resolved.grouping.groupTabStrip.renderTabLabel = groupLabel;
  }
  return resolved;
}

/**
 * The command gates the renderer uses, from resolved capabilities and the
 * renderer's mode. Pass the result to {@link isCommandEnabled} to decide
 * whether a command bar shows a control or a key binding takes a key.
 *
 * Each gate is its capability's switch: `resizeEnabled` is
 * `resize !== "none"`, and `workspacesEnabled` is on only in
 * `"workspace-set"` mode with `workspaces.enable` on.
 *
 * Gates are necessary, not sufficient. A command whose gate is on can still
 * do nothing because of the layout's state: the renderer refuses a move
 * command while the layout is folded, a reset without `workspaceDefaults`,
 * a directional focus with no neighbour, a move-mode step outside move mode.
 * With `focus` off, pane switching moves only a maximized pane.
 *
 * @example
 * ```tsx
 * import {
 *   resolveCommandGates,
 *   resolveInteractionCapabilities,
 *   isCommandEnabled,
 *   type TilingCommand,
 *   type TilingCommandHandle,
 *   type TilingInteractionCapabilities,
 * } from "@n-uf/hypr-tiling";
 *
 * function MaximizeButton(props: {
 *   handle: React.RefObject<TilingCommandHandle | null>;
 *   interaction?: TilingInteractionCapabilities;
 * }) {
 *   const command: TilingCommand = { kind: "toggle-maximize" };
 *   const gates = resolveCommandGates(
 *     resolveInteractionCapabilities(props.interaction),
 *     "single-layout",
 *   );
 *   if (!isCommandEnabled(command, gates)) {
 *     return null; // maximize is off: no dead control
 *   }
 *   return <button onClick={() => props.handle.current?.dispatch(command)}>Maximize</button>;
 * }
 * ```
 */
export function resolveCommandGates(
  capabilities: ResolvedTilingInteractionCapabilities,
  mode: TilingRendererMode,
): TilingCommandGates {
  return resolveEngineCommandGates(capabilities, mode);
}
