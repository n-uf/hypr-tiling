import type { TilingSwipeCues, ResolvedTilingSwipeCues, TilingSwipeEndLabels } from "../swipe-cues";
import type { TilingSpringLoadCapability, TilingSpringLoadConfig } from "../workspace-spring-load";
import type { TilingWorkspaceTransitionMode } from "../workspace-transition";

/**
 * How a workspace switch was initiated through the renderer. `"swipe"` is a
 * trackpad / touch swipe (`interaction.workspaces.switch`). `"spring-load"` is
 * the spring-loaded tab drop (`interaction.workspaces.springLoad`): the dwell
 * elapsed, the dragged leaf moved into the hovered workspace and the set
 * switched there. `"tab-drop"` is a plain (non-spring-loaded) drag release
 * on a workspace tab with `interaction.workspaces.followMovedLeaf: true`: the
 * leaf moved and the set switched in the same `onWorkspacesChange`. `"tab"`
 * is reserved for a host tab strip that routes through the same dispatch
 * path.
 */
export type TilingWorkspaceSwitchVia =
  | "tab"
  | "tab-drop"
  | "key"
  | "command"
  | "swipe"
  | "spring-load"
  | "reveal";

/**
 * Why the renderer calls `onFocusedLeafChange` or `onMaximizedLeafChange`.
 * Each call names the value the renderer would now draw; this says what
 * brought it about, so a host can tell a user's action from the renderer's
 * own request.
 *
 * - `"input"`: a press, a key or a command (the user's action, or a
 *   `dispatch`).
 * - `"stale"`: the held value can no longer be drawn (its pane left the
 *   layout); the value is the replacement. For focus it also covers an
 *   uncontrolled renderer that holds no pane yet: at mount it reports the
 *   first pane, with this reason. A controlled `focusedLeafId={null}` is a
 *   value, never stale: it is not reported. A maximize has no mount report.
 * - `"switch"`: a workspace switch (set mode); the value is what the
 *   workspace switched to comes back with.
 */
export type TilingControlledChangeReason = "input" | "stale" | "switch";

/** Semantic event beside `onWorkspacesChange` when `activeId` changes. */
export interface TilingWorkspaceSwitchEvent {
  /** Workspace id that was active before the switch. */
  from: string;
  /** Workspace id that is active after the switch. */
  to: string;
  /** Which renderer surface initiated the switch. */
  via: TilingWorkspaceSwitchVia;
}

/**
 * Workspace-set navigation capability, the object form of `interaction.workspaces`.
 * A bare boolean at the `workspaces` slot is shorthand for `{ enable }`.
 */
export interface TilingWorkspacesCapability {
  /**
   * Enable the workspace commands. When `true` (default) AND the renderer is
   * in set mode (`workspaces` prop present), `TilingCommandGates.workspacesEnabled`
   * is `true`. When `false`, those commands are no-ops even in set mode.
   */
  enable?: boolean;
  /**
   * Default `follow` for `move-leaf-to-workspace` when the command omits it.
   * `true` moves `activeId` with the leaf (Hyprland `movetoworkspace`);
   * `false` (default) leaves the current workspace active (`movetoworkspacesilent`).
   */
  followMovedLeaf?: boolean;
  /**
   * Gesture switching between neighbouring workspaces. Both inputs are
   * opt-in (default `false`); see {@link TilingWorkspaceSwitchCapability}.
   */
  switch?: TilingWorkspaceSwitchCapability;
  /**
   * Spring-loaded workspace-tab drop: hold a dragged pane over another
   * workspace's tab for `dwellMs` (default `500`) and the pane commits into
   * that workspace (`moveLeafToWorkspace`), the set switches there
   * (`onWorkspaceSwitch({ via: "spring-load" })`) and the drag continues on
   * the pane's new seat under the still-held pointer. A dragged tab group is
   * carried whole (`moveGroupToWorkspace`) and the drag continues as a group
   * drag (as just the pane when a group placement merged it into another
   * group). `false` (default) disables it; an object enables it and
   * overrides `dwellMs`. Needs a `kind: "workspace-tab"` external hover
   * (`resolveExternalDragHover` / `useTilingWorkspaceTabs`, or the
   * `externalDragHover` prop); the active workspace's own tab never dwells.
   * `null` reads as `false` (so a resolved capability object re-resolves to
   * itself).
   */
  springLoad?: TilingSpringLoadCapability | null;
}

/**
 * Gesture switching, the `switch` slot of `interaction.workspaces`. A swipe
 * ends as a `cycle-workspace` command through the ordinary dispatch path and
 * reports `onWorkspaceSwitch({ via: "swipe" })`. While either input is on the
 * renderer root carries `overscroll-behavior-x: contain`; with `touchSwipe`
 * also `touch-action: pan-y pinch-zoom`.
 */
export interface TilingWorkspaceSwitchCapability {
  /** Trackpad / horizontal-wheel swipe (its numbers, the `modifier` included, are `interaction.swipe`). Default `false`. */
  wheelSwipe?: boolean;
  /** One-finger horizontal swipe on the viewport. Default `false`. */
  touchSwipe?: boolean;
  /**
   * Visual transition played by the set-mode renderer on every `activeId`
   * change (tab, keymap, `dispatch`, `reveal-tile`, swipe, or a host that
   * sets `workspaces.activeId` directly): `"slide"` (outgoing clone slides out
   * while the incoming tree slides in), `"fade"` (cross-fade), or `"none"`
   * (default — no stage is mounted, the tree swaps in place). While a swipe is
   * tracking the stage follows the finger (`progress` scrub) and settles with
   * the swipe's commit / cancel. Downgraded to `"none"` under
   * `prefers-reduced-motion: reduce` and when the outgoing view cannot be
   * captured (see `resolveTransitionMode`).
   */
  transition?: TilingWorkspaceTransitionMode;
  /**
   * What a swipe draws at a workspace boundary and at the first / last workspace (see {@link TilingSwipeCues}).
   * Drawing only, and only where a stage is drawn: nothing with `transition: "none"` (so nothing by default),
   * `between` under `"slide"`, `ends` under `"slide"` and `"fade"`. Defaults `{ between: "label", ends: "wall" }`;
   * `null` reads as the defaults.
   */
  cues?: TilingSwipeCues | null;
  /** The words a `"wall"` shows at each end, in the host's language. None by default: the wall then shows no word. */
  endLabels?: TilingSwipeEndLabels;
}

/** Resolved {@link TilingWorkspaceSwitchCapability}. */
export interface ResolvedTilingWorkspaceSwitchCapability {
  /** Wheel swipe is on. */
  wheelSwipe: boolean;
  /** Touch swipe is on. */
  touchSwipe: boolean;
  /** The requested switch transition (`"none"` mounts no stage). */
  transition: TilingWorkspaceTransitionMode;
  /** The swipe cues (always set by the resolver). */
  cues?: ResolvedTilingSwipeCues;
  /** The wall's words (always set by the resolver; each `null` when the host gave none). */
  endLabels?: { readonly first: string | null; readonly last: string | null };
}

/** Resolved workspace-set navigation capability (no optional fields). */
export interface ResolvedTilingWorkspacesCapability {
  /** Whether workspace commands are enabled (still gated off in single-layout mode). */
  enable: boolean;
  /** Default `follow` for `move-leaf-to-workspace` when the command omits it. */
  followMovedLeaf: boolean;
  /** Gesture switching (both inputs default off). */
  switch: ResolvedTilingWorkspaceSwitchCapability;
  /** Spring-loaded tab drop config, or `null` when disabled (the default). */
  springLoad: TilingSpringLoadConfig | null;
}

/**
 * Orphan-tile policy for the set-mode renderer — see
 * {@link TilingRendererWorkspaceSetProps.orphanTiles}.
 */
export type TilingOrphanTilePolicy = "seat-in-active" | "ignore" | "report";

/**
 * Mount policy for panes seated only in inactive workspaces — see
 * {@link TilingRendererWorkspaceSetProps.inactiveWorkspaces}.
 */
export type TilingInactiveWorkspacesMode = "unmount" | "keep-mounted";
