import type { TilingLayoutMode, TilingMasterOrientation } from "./layout";
import type {
  TilingFocusDirection,
  TilingMovePlacement,
  TilingPaneCycleDirection,
  TilingTitleBarSizingMode,
  TilingWorkspacePlacement,
} from "./space";

/**
 * The public, typed, dispatch-style command set — the public API's imperative
 * entry point (the Hyprland `dispatch` analog). Every internal renderer action is
 * enumerated here so an embedding app can invoke tiler behavior programmatically
 * (via the `TilingCommandHandle`) and so a keyboard binding can target any of
 * them (`TilingKeyBinding`).
 *
 * Context-dependent commands carry an OPTIONAL `leafId`; when omitted the
 * renderer resolves it against the CURRENT focused leaf at dispatch time (the
 * "act on the focused pane" ergonomic). Commands that need explicit operands
 * (swap / insert / split ops) require them.
 *
 * The move commands (`swap-panes`, `insert-adjacent`) and move mode's commit
 * are moves the user makes: each commits the tree a pointer drag of the same
 * pane to the same place commits, and is refused, with no layout change, where
 * that drag is refused (a pane left under `minPaneSizePx`, no room for two
 * panes, a statically sized pane). Move mode moves a pane's whole tab group,
 * as its title bar drags it.
 *
 * `reset-layout` refuses a structurally invalid `defaultLayout`: nothing changes, and `canRun` is `false` for it.
 */
export type TilingCommand =
  | { kind: "focus-pane"; leafId: string }
  | { kind: "focus-direction"; direction: TilingFocusDirection }
  | { kind: "focus-cycle"; direction: TilingPaneCycleDirection }
  | { kind: "focus-jump"; paneNumber: number }
  | { kind: "focus-current-or-last" }
  | { kind: "toggle-maximize"; leafId?: string }
  | { kind: "maximize"; leafId?: string }
  | { kind: "restore" }
  | { kind: "enter-move-mode"; leafId?: string }
  | { kind: "move-aim"; direction: TilingFocusDirection }
  | { kind: "commit-move-mode" }
  | { kind: "cancel-move-mode" }
  | { kind: "swap-panes"; sourceLeafId: string; targetLeafId: string }
  | { kind: "insert-adjacent"; sourceLeafId: string; targetLeafId: string; placement: TilingMovePlacement }
  | { kind: "acquire-space"; leafId?: string; direction: TilingFocusDirection }
  | { kind: "set-sizing"; leafId?: string; mode: TilingTitleBarSizingMode }
  // collapse-to-titlebar. `leafId` omitted → the focused leaf
  // (the "act on the focused pane" ergonomic). `toggle-collapse` flips the
  // leaf's collapsed state; `set-collapsed` sets it explicitly (idempotent).
  | { kind: "toggle-collapse"; leafId?: string }
  | { kind: "set-collapsed"; leafId?: string; collapsed: boolean }
  | { kind: "set-split-ratio"; splitId: string; ratio: number }
  | { kind: "toggle-split-axis"; splitId: string }
  // layout-mode (master/stack). `splitId` omitted → the ROOT split (the
  // "act on the workspace" ergonomic). A no-op when the resolved node is a leaf.
  | { kind: "set-layout-mode"; splitId?: string; mode: TilingLayoutMode }
  | { kind: "cycle-layout-mode"; splitId?: string }
  | { kind: "set-master-count"; splitId?: string; count: number }
  | { kind: "adjust-master-count"; splitId?: string; delta: number }
  | { kind: "set-master-orientation"; splitId?: string; orientation: TilingMasterOrientation }
  | { kind: "cycle-master-orientation"; splitId?: string }
  | { kind: "adjust-master-ratio"; splitId?: string; delta: number }
  // grouping / tabbed-stacking.
  // `hostLeafId` (the clicked pane for the header Group button, or the resolved
  // host for Alt+G) is the slot the merged flat group occupies and the active
  // tab; omitted → the first resolvable id in `leafIds`.
  | { kind: "group-leaves"; leafIds: ReadonlyArray<string>; hostLeafId?: string }
  // The multi-selection's own command: decides by what is selected (see
  // `MultiSelectionAction`). `host` is read only when loose panes form a new
  // group: that pane if it is selected, else the focused pane if it is
  // selected, else the first selected. The selection is cleared only when the
  // layout changed.
  | { kind: "group-multi-selection"; host?: string }
  // Empty the multi-selection. Changes no layout and adds no undo step. A
  // no-op when the set is empty or multi-selection is off. Escape and the
  // `onClearMultiSelection` render arg dispatch it.
  | { kind: "clear-multi-selection" }
  // toggle: if the focused leaf is in a group → ungroup it; else group the
  // focused leaf with its reading-order neighbor. `leafId` omitted → focused.
  | { kind: "toggle-group"; leafId?: string }
  | { kind: "ungroup"; groupId?: string }
  | { kind: "add-to-group"; groupId: string; sourceLeafId: string }
  | { kind: "remove-from-group"; groupId: string; memberId: string }
  | { kind: "group-tab-cycle"; groupId?: string; direction: TilingPaneCycleDirection }
  | { kind: "group-tab-jump"; groupId?: string; memberNumber: number }
  // Workspace-set navigation (H8). Gated by `TilingCommandGates.workspacesEnabled`
  // — false in single-layout mode so a dispatch is a no-op there.
  | { kind: "switch-workspace"; workspaceId: string }
  /**
   * Switch to the 1-based n-th workspace in tab order (`Alt+1` → `index: 1`).
   * Bindable without a set at key-binding construction time; the wrapper
   * resolves `index` against the live `workspaces` array at dispatch.
   */
  | { kind: "switch-workspace"; index: number }
  | { kind: "cycle-workspace"; direction: TilingPaneCycleDirection }
  | {
      kind: "move-leaf-to-workspace";
      leafId?: string;
      workspaceId: string;
      placement?: TilingWorkspacePlacement;
      follow?: boolean;
    }
  /**
   * Move the focused (or explicit) leaf to the previous / next workspace in
   * tab order. Neighbour is resolved at dispatch so the binding stays valid
   * after `activeId` changes (unlike a bind-time `workspaceId`).
   */
  | {
      kind: "move-leaf-to-workspace";
      leafId?: string;
      direction: TilingPaneCycleDirection;
      placement?: TilingWorkspacePlacement;
      follow?: boolean;
    }
  | { kind: "reveal-tile"; tileId: string }
  /**
   * Replace one workspace's `layout` (and `name`) from
   * {@link TilingRendererWorkspaceSetProps.workspaceDefaults}. `workspaceId`
   * omitted → the active workspace. `activeId` is unchanged (no switch
   * transition). No-op without `workspaceDefaults`. Host opt-in — no default
   * key binding.
   */
  | { kind: "reset-workspace"; workspaceId?: string }
  /**
   * Replace the whole set from
   * {@link TilingRendererWorkspaceSetProps.workspaceDefaults}, keeping the
   * current `activeId` when that id exists in the seed. No-op without
   * `workspaceDefaults`. Host opt-in — no default key binding.
   */
  | { kind: "reset-workspaces" }
  /**
   * Set the split ratios of the whole layout from what each pane asks for
   * ({@link TilingRendererCommonProps.fitToContent}). A fit that changes no
   * ratio commits nothing. No-op without `fitToContent`. Host opt-in — no
   * default key binding.
   */
  | { kind: "fit-to-content" }
  /**
   * Replace the layout with {@link TilingRendererProps.defaultLayout}: the
   * single-layout twin of `reset-workspace`. No-op without `defaultLayout`,
   * in a workspace set, and when the layout already equals it. Host opt-in —
   * no default key binding.
   */
  | { kind: "reset-layout" };

/**
 * The imperative handle exposed via `ref` on `TilingRenderer`. A consumer
 * holds the ref and drives the tiler programmatically: `dispatch` routes a
 * command through the SAME router the keyboard layer uses, and `canRun` asks
 * that router first, so a command bar shows only what would do something.
 *
 * Commands in one handler build on each other: each reads the layout, focus,
 * maximize and workspace set the commands before it asked for, whether or not
 * the host has answered, until the renderer's next commit or the end of the
 * synchronous run. So `focus-pane B` then `toggle-maximize` maximizes B, two
 * split edits keep both, and after `switch-workspace` the next command acts on
 * the workspace switched to, which arrives with the focus and maximize it was
 * left with (reported at the switch, reason `"switch"`). A command after an
 * `await`, or in a later event, reads the state the renderer last committed. A
 * host that refuses a change may see it again in a later report of the same
 * handler; a host that dispatches from inside a report builds on that report.
 * The reports do not wait for the host's answer: a host that refuses or
 * ignores a command's switch still gets the arrival's focus and maximize, then
 * a `"stale"` focus if the workspace it stayed on does not hold that focus. The
 * commit knows a command's set by identity: a host that applies a copy of it
 * is told the arrival, and a `"stale"` value it ignored, again at the commit.
 * A pane dropped on a workspace tab, or carried there by a spring-loaded tab,
 * takes part the same way: a command later in that handler, or one dispatched
 * from `onMoveLeaf`, builds on the moved set and the arrival, which is
 * reported at the drop.
 * Not chained: what a command reads from the drawn page (document focus,
 * measured sizes) stays the committed one, so after a switch in the handler a
 * command that measures the new workspace, or moves document focus into it,
 * reads the workspace still drawn; after a switch to an empty workspace, only
 * workspace commands run until the commit.
 *
 * @example
 * ```tsx
 * // With React in scope.
 * import type { TilingCommand, TilingCommandHandle } from "@n-uf/hypr-tiling";
 *
 * function CommandButton(props: {
 *   handle: React.RefObject<TilingCommandHandle | null>;
 *   command: TilingCommand;
 *   label: string;
 * }) {
 *   // Re-read the answers whenever the renderer says they may have changed.
 *   React.useSyncExternalStore(
 *     (onChange) => props.handle.current?.subscribe(onChange) ?? (() => undefined),
 *     () => props.handle.current?.version() ?? -1,
 *     () => -1,
 *   );
 *   const canRun = props.handle.current?.canRun(props.command) ?? false;
 *   return (
 *     <button disabled={!canRun} onClick={() => props.handle.current?.dispatch(props.command)}>
 *       {props.label}
 *     </button>
 *   );
 * }
 * ```
 */
export interface TilingCommandHandle {
  /**
   * Route a {@link TilingCommand} through the renderer's command router. A
   * command that would change nothing (its capability is off, the layout is
   * folded for a move, no neighbour, nothing maximized, an unknown id) does
   * nothing and reports nothing, except an expand with no room for its pane:
   * that changes nothing and reports it through `onPaneShort`.
   */
  dispatch: (command: TilingCommand) => void;
  /**
   * Whether `command` would change anything now: `true` exactly when
   * `dispatch(command)` would change the layout, the focused or maximized
   * pane, keyboard move mode, the pane holding document focus, the workspace
   * set or the multi-selection. It asks the same router `dispatch` runs, with the state of
   * the renderer's last commit and, inside a handler, what the commands before
   * it asked for. It is `false` for an expand with no room for its pane, and
   * `dispatch` of that expand still reports it through `onPaneShort`. A key
   * bound to that expand is not consumed: the renderer reports it and leaves
   * the key to the browser. `fit-to-content` is the one exception to "exactly
   * when": it is `true` whenever `fitToContent` is given, also where the fit
   * would change no ratio, because `canRun` never reads what a pane asks for.
   */
  canRun: (command: TilingCommand) => boolean;
  /**
   * Listen for commits that change what the handle reads: the answers of
   * `canRun` and `multiSelection()`. Called once for each commit that changes
   * any of these, before paint:
   * - the layout (by identity: a new but equal layout object, in a single
   *   layout or in a set whose layouts were cloned, is told once);
   * - focus, the drawn maximize, a fold, keyboard move mode;
   * - the multi-selection or its action;
   * - the capabilities, the `config`, the tiles the layout is expected to
   *   seat and their active-layout `minBBoxPx` / `maxBBoxPx`, the workspace
   *   set and its seed (by value: a new but equal one is no change);
   * - the tiling viewport's size, in whole pixels (by value), its first
   *   measure included.
   * Never once per frame of a pane drag: what moves with the pointer while a
   * pane is held (the held pane, the preview, the place under the pointer)
   * is not read by the handle, and a drop is told by the commit of its layout.
   * A divider drag changes the layout on each frame, and a container resize
   * changes the viewport's size on each frame it moves; each such commit is
   * told once. Inside the call, every read answers for that commit. `canRun`
   * also reads document focus and, for the static sizing modes of
   * `set-sizing`, the pane's measured size; a change to either is not told.
   * Returns the unsubscribe.
   */
  subscribe: (listener: () => void) => () => void;
  /**
   * A number that changes exactly when `subscribe` listeners are told, by one
   * each time. The snapshot for
   * `React.useSyncExternalStore(handle.subscribe, handle.version)`.
   */
  version: () => number;
  /**
   * The multi-selection as a control outside the panes reads it: its entries
   * (loose panes and whole groups, in selection order; never a group's
   * members) and the action `group-multi-selection` would take
   * ({@link MultiSelectionAction}, `null` with fewer than two entries or with
   * multi-selection off). It returns the same object until the set or the
   * action changes. A change to the set tells `subscribe` once and changes
   * `version`; it changes no layout. The multi-selection is not part of the
   * saved layout and adds no undo step.
   */
  multiSelection: () => TilingMultiSelection;
}

/**
 * One entry of the multi-selection: a loose pane (`kind: "pane"`, its leaf
 * id) or a whole group (`kind: "group"`, its group id). A member of a group is
 * never an entry; selecting it selects its group.
 */
export interface TilingMultiSelectionEntry {
  /** A loose pane or a whole group. */
  readonly kind: "pane" | "group";
  /** The pane's leaf id, or the group's id. */
  readonly id: string;
}

/**
 * What `group-multi-selection` does with the multi-selection now:
 *
 * - `{ kind: "group" }`: two or more loose panes, no group: they become one new
 *   group (the command's `host` slot, else the focused pane's if it is
 *   selected, else the first selected pane's), as `group-leaves` makes it;
 * - `{ kind: "add-to-group" }`: exactly one group plus one or more loose panes:
 *   the panes become tabs of that group, appended in selection order; the
 *   group's active tab stays, and focus on a pane that became a hidden tab
 *   moves to it; while a pane is maximized, focus stays on the maximized pane;
 * - `{ kind: "unavailable"; reason: "several-groups" }`: two or more groups are
 *   selected. Groups never merge: nothing changes and the set is kept. The
 *   reason is a code; the host writes the words.
 *
 * `null` (where this type is used) means no action: fewer than two entries, or
 * multi-selection is off. `"group"` and `"add-to-group"` are exactly the values
 * for which the command changes the layout.
 */
export type MultiSelectionAction =
  | { readonly kind: "group" }
  | { readonly kind: "add-to-group" }
  | { readonly kind: "unavailable"; readonly reason: "several-groups" };

/** The multi-selection read outside a pane: `TilingCommandHandle.multiSelection()`. */
export interface TilingMultiSelection {
  /** The entries in selection order. */
  readonly entries: ReadonlyArray<TilingMultiSelectionEntry>;
  /** What `group-multi-selection` would do now, or `null` for nothing. */
  readonly action: MultiSelectionAction | null;
}

/**
 * In-flight state of keyboard MOVE MODE — the keyboard analog of a drag pickup,
 * present only while the user is relocating a pane by keyboard. `null` =
 * not in move mode.
 *
 * - `sourceLeafId` — the pane being moved (the keyboard "drag source").
 * - `targetLeafId` — the destination neighbor chosen by the last focus-arrow
 *   press (`findLeafByDirection` from the source), or `null` before any arrow.
 * - `placement` — which edge of the target the source lands on when committed
 *   (`insertLeafAdjacent`), derived from the arrow direction, or `null` before
 *   any arrow. Commit is a no-op when either is `null`.
 */
export interface TilingMoveModeState {
  /** The pane being moved (the keyboard "drag source"). */
  sourceLeafId: string;
  /** Destination neighbor chosen by the last focus-arrow press, or `null` before any arrow. */
  targetLeafId: string | null;
  /** Edge of the target the source lands on when committed, or `null` before any arrow. */
  placement: TilingMovePlacement | null;
}

/**
 * Which of the renderer's two prop shapes is mounted:
 * `"single-layout"` for a controlled `layout`
 * ({@link TilingRendererProps}), `"workspace-set"` for a controlled
 * `workspaces` set ({@link TilingRendererWorkspaceSetProps}). Workspace
 * commands run only in `"workspace-set"`.
 */
export type TilingRendererMode = "single-layout" | "workspace-set";
