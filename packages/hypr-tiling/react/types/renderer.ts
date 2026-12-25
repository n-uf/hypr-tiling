import type * as React from "react";
import type {
  TilingInactiveWorkspacesMode,
  TilingLayoutNode,
  TilingOrphanTilePolicy,
  TilingWorkspaceSwitchEvent,
} from "../../engine/types";
import type { TilingWorkspace, TilingWorkspaceSet, TilingWorkspaceSetIssue } from "../../engine/workspace-set";
import type { TilingRendererCommonProps } from "./renderer-common";

/**
 * Props for the {@link TilingRenderer} component in SINGLE-LAYOUT mode — the
 * full controlled-component surface. `layout` + `tiles` + `config` +
 * `onLayoutChange` are the four required props; everything else is optional
 * and resolves to a documented default. The mode-independent part is
 * {@link TilingRendererCommonProps}; the workspace-set alternative is
 * {@link TilingRendererWorkspaceSetProps}.
 *
 * @remarks
 * The renderer is a CONTROLLED component: you hold the layout tree in state and
 * apply every edit it reports through `onLayoutChange`. Focus, maximize, theme,
 * and accent can each be left uncontrolled (renderer-managed) or lifted into
 * your state via the matching `on*Change` callback. Interaction behavior is
 * tuned entirely through the single `interaction` prop
 * ({@link TilingInteractionCapabilities}). This surface is debug-free: the
 * drag/drop observability overlays, hit-zone visualizations, and telemetry
 * feeds are a devtools concern, exposed through `TilingRendererObservabilityProps`
 * on the `@n-uf/hypr-tiling/devtools` entry rather than here.
 *
 * @example
 * ```tsx
 * const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);
 * return (
 *   <TilingRenderer
 *     layout={layout}
 *     tiles={tiles}
 *     config={DEFAULT_TILING_LAYOUT_CONFIG}
 *     onLayoutChange={setLayout}
 *   />
 * );
 * ```
 *
 * @see {@link TilingRenderer}
 * @see {@link TilingInteractionCapabilities}
 */
export interface TilingRendererProps extends TilingRendererCommonProps {
  /** The controlled layout tree to render. Apply every reported edit back here. */
  layout: TilingLayoutNode;
  /** Called with the next layout tree whenever the renderer edits it (controlled). */
  onLayoutChange: (layout: TilingLayoutNode) => void;
  /**
   * The layout the `reset-layout` command restores, reported through
   * `onLayoutChange` as any edit is. Absent: that command does nothing and
   * `canRun` is `false` for it. It is not an initial value: `layout` is what is
   * drawn. In workspace-set mode the seed is
   * {@link TilingRendererWorkspaceSetProps.workspaceDefaults}.
   */
  defaultLayout?: TilingLayoutNode;
}

/**
 * Props for {@link TilingRenderer} in WORKSPACE-SET mode: the host holds a
 * {@link TilingWorkspaceSet} and the renderer paints the ACTIVE workspace's
 * tree. Every tree edit is reported as a whole next set through
 * `onWorkspacesChange` (the active workspace's `layout` replaced via
 * `setWorkspaceLayout`), so the host reducer stays a single `set → set` step.
 *
 * @remarks
 * Switching `workspaces.activeId` does NOT remount panes whose leaf exists in
 * both workspaces (stable pane identity keys on the leaf/tile id, not the
 * workspace). A workspace comes back as you left it: the renderer remembers
 * what each workspace last drew, its focused pane and its maximized pane (or
 * none), for both kinds of host. On arriving at a workspace, a held
 * `focusedLeafId` / `maximizedLeafId` the host did not change in that render
 * is replaced by what the workspace remembers, where that can still be drawn,
 * and reported once, before paint, with the reason `"switch"`; where it remembers no focus, a focus that can be
 * drawn there is kept (a stale one gets the first pane), and a maximize is
 * never carried in from another workspace. A value set in the same
 * render as the switch is the host's choice and wins. The memory lasts while
 * the renderer is mounted. A drag in flight when the active workspace changes
 * is cancelled.
 *
 * A {@link TilingWorkspaceTabDragHover} in `externalDragHover` settles the drag
 * natively: on release the renderer applies `moveLeafToWorkspace` and reports
 * the next set — no host `onExternalDrop` needed for tab drops.
 *
 * @example
 * ```tsx
 * const [set, setSet] = useState<TilingWorkspaceSet>(() => workspaceSetOfLayout(initialLayout));
 * return (
 *   <TilingRenderer
 *     workspaces={set}
 *     onWorkspacesChange={setSet}
 *     tiles={tiles}
 *     config={DEFAULT_TILING_LAYOUT_CONFIG}
 *   />
 * );
 * ```
 */
export interface TilingRendererWorkspaceSetProps extends TilingRendererCommonProps {
  /** The controlled workspace set. The `activeId` workspace's tree is rendered. */
  workspaces: TilingWorkspaceSet;
  /** Called with the next set whenever the renderer edits a tree or moves a leaf. */
  onWorkspacesChange: (workspaces: TilingWorkspaceSet) => void;
  /**
   * Notified after a drag settled on a workspace tab and the leaf was moved
   * (the moved set has already been reported through `onWorkspacesChange`).
   * `fromWorkspaceId` is the workspace that was active when the drag started.
   * With `interaction.workspaces.followMovedLeaf: true` the reported set is
   * already switched to `toWorkspaceId` — do not switch again from here; a
   * second commit would paint the leaf seated only in an inactive workspace
   * first (a remount under `inactiveWorkspaces: "unmount"`).
   */
  onMoveLeaf?: (leafId: string, fromWorkspaceId: string, toWorkspaceId: string) => void;
  /**
   * Rendered inside the tiling root while the active workspace's `layout` is
   * `null` (empty workspace). Undefined → an empty root element.
   */
  renderEmptyWorkspace?: (workspace: TilingWorkspace) => React.ReactNode;
  /**
   * Fired beside {@link TilingRendererWorkspaceSetProps.onWorkspacesChange}
   * whenever `activeId` changes through the renderer. `via` is `"key"` for a
   * keymap binding, `"command"` for an imperative `dispatch`, `"reveal"` for
   * `reveal-tile`, `"swipe"` for a trackpad / touch swipe
   * (`interaction.workspaces.switch`), `"spring-load"` for a spring-loaded
   * tab drop (`interaction.workspaces.springLoad`; fired beside
   * {@link TilingRendererWorkspaceSetProps.onMoveLeaf}), `"tab-drop"` for a
   * plain tab release with `followMovedLeaf: true` (move + switch in one
   * `onWorkspacesChange`; do not switch again from `onMoveLeaf`). `"tab"` is
   * reserved for a host tab strip that routes through the same dispatch path
   * (a strip that calls `switch-workspace` is reported as `"command"`).
   */
  onWorkspaceSwitch?: (event: TilingWorkspaceSwitchEvent) => void;
  /**
   * What the renderer does with a pool tile that no workspace seats (and with
   * a seated tile the pool no longer contains). In set mode
   * {@link TilingRendererCommonProps.tiles} is the WHOLE tile pool and coverage
   * is judged set-wide — the active tree only heals the tiles it seats itself,
   * so a tile seated only in an inactive workspace is never pulled into the
   * active tree. Default `"report"`.
   *
   * - `"report"` — no mutation; the current issue list is delivered through
   *   {@link TilingRendererWorkspaceSetProps.onIntegrityIssues} whenever it
   *   changes.
   * - `"seat-in-active"` — orphan tiles are seated in the active workspace
   *   (`TILING_DEFAULT_WORKSPACE_PLACEMENT`, leaf id from
   *   {@link TilingRendererWorkspaceSetProps.mintLeafId}) and unknown tiles
   *   are pruned; the repaired set is emitted once through
   *   `onWorkspacesChange`. Issues are still reported.
   * - `"ignore"` — nothing happens; the set is rendered as given.
   */
  orphanTiles?: TilingOrphanTilePolicy;
  /**
   * Leaf id for a tile seated by `orphanTiles: "seat-in-active"`. Default
   * `` `leaf:${tileId}` ``. Must be unique across the whole set.
   */
  mintLeafId?: (tileId: string) => string;
  /**
   * Set-wide integrity report (`workspaceSetIssues(workspaces, { expectedTileIds:
   * pool })`). Fired after commit whenever the issue fingerprint changes —
   * including the transition back to an empty list — under `orphanTiles:
   * "report"` and `"seat-in-active"`; never under `"ignore"`. Not fired on
   * mount when the set is already clean.
   */
  onIntegrityIssues?: (issues: ReadonlyArray<TilingWorkspaceSetIssue>) => void;
  /**
   * Whether panes seated only in inactive workspaces stay mounted. Default
   * `"unmount"`: only the active tree's panes exist; switching away unmounts a
   * pane (its host state is lost unless the tile is also seated in the new
   * active tree — the stable pane pool keeps that instance).
   * `"keep-mounted"`: every pool tile seated anywhere in the set keeps its
   * pane instance in the hidden stable pool while inactive, so host data
   * hooks, subscriptions and scroll offsets survive a round trip (the offsets
   * are written back when the pane is shown again; an iframe in the pane is
   * kept or reloads, as on any move: see {@link TilingPaneIdentityMode}). Cost:
   * hidden panes keep rendering and running effects; a tile is mounted lazily
   * the first time its workspace is shown (never-shown tiles are not
   * pre-mounted). Requires stable pane identity: `paneIdentity: "stable"`, or
   * the `"auto"` default (on a server-rendered page, from the switch right
   * after hydration on); a `"slot"` renderer ignores it. Switching to an EMPTY
   * workspace (`layout: null`) unmounts the tree — and with it the pool.
   */
  inactiveWorkspaces?: TilingInactiveWorkspacesMode;
  /**
   * Seed set for `reset-workspace` / `reset-workspaces`. Absent → those
   * commands are no-ops (return false). Hosts that persist a visitor-edited
   * set pass the original seed here so reset can restore one workspace or
   * the whole set without switching `activeId`.
   */
  workspaceDefaults?: TilingWorkspaceSet;
}

/**
 * Either prop shape {@link TilingRenderer} accepts: the single controlled
 * `layout` ({@link TilingRendererProps}) or a controlled workspace set
 * ({@link TilingRendererWorkspaceSetProps}). Discriminated by the presence of
 * `workspaces`. {@link TilingRendererMode} names the two shapes: `layout`
 * is `"single-layout"`, `workspaces` is `"workspace-set"`.
 */
export type TilingRendererModeProps =
  | TilingRendererProps
  | TilingRendererWorkspaceSetProps;
