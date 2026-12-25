import type { TilingCommandGates } from "../commands";
import type { FocusHistory } from "../focus-history";
import type {
  TilingCommand,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingMoveModeState,
  TilingMultiSelectionEntry,
  TilingPaneShortEvent,
  TilingTileSizingSource,
} from "../types";
import type { TilingWorkspaceMemory } from "../workspace-memory";
import type { TilingWorkspaceSet } from "../workspace-set";

/** A width and a height in CSS px. @internal */
export interface TilingCommandSize {
  readonly width: number;
  readonly height: number;
}

/**
 * What the router may measure, read when it asks (lazily: most commands measure nothing). A test passes a pure stub.
 * @internal
 */
export interface TilingCommandMeasure {
  /** A pane's laid-out size in whole px (`set-sizing` pins it), or `null` when it is not measured. */
  readonly paneSize: (leafId: string) => TilingCommandSize | null;
  /** The viewport's measured size (`acquire-space`), or `null` (then the stage size is used). */
  readonly viewport: () => TilingCommandSize | null;
  /** Whether the leaf has a drawn pane that can take document focus (focusing it would move focus). */
  readonly paneFocusable: (leafId: string) => boolean;
}

/** The workspace half of the state: set mode only. @internal */
export interface TilingWorkspaceCommandState {
  /** The set as the host last gave it. */
  readonly set: TilingWorkspaceSet;
  /** The seed the reset commands restore, if the renderer has one. */
  readonly defaults: TilingWorkspaceSet | undefined;
  /** `interaction.workspaces.followMovedLeaf`. */
  readonly followMovedLeaf: boolean;
  /** What each workspace comes back with (absent: nothing remembered). Read by the step a switch makes. */
  readonly memory?: TilingWorkspaceMemory;
  /**
   * A focus is held for the set (the host's, or one the renderer reported). `false` only while focus is uncontrolled
   * and nothing was reported yet: a switch then applies no arrival focus rule (absent: held).
   */
  readonly focusHeld?: boolean;
  /**
   * The tiles the set's active workspace seats: in set mode, the move rule's coverage (`expectedTileIds`) is these,
   * read from the set this handler asked for (absent: the renderer's own).
   */
  readonly activeTileIds?: ReadonlyArray<string>;
}

/** A snapshot of one renderer's command state: everything the router reads. @internal */
export interface TilingCommandState {
  readonly gates: TilingCommandGates;
  /** The layout folds at the measured size: move commands are refused. */
  readonly folded: boolean;
  readonly layout: TilingLayoutNode;
  /** The layout `reset-layout` restores (single-layout mode), if the renderer has one. */
  readonly defaultLayout?: TilingLayoutNode;
  readonly focusedLeafId: string | null;
  /** The maximized pane as drawn. */
  readonly maximizedLeafId: string | null;
  readonly focusHistory: FocusHistory;
  readonly moveMode: TilingMoveModeState | null;
  /** The pane of this renderer that holds document focus, if any. */
  readonly domFocusLeafId: string | null;
  /** The observed viewport size: the stage of a move and of its reconcile. */
  readonly stage: TilingCommandSize;
  readonly config: TilingLayoutConfig;
  readonly expectedTileIds: ReadonlyArray<string>;
  /** Optional live per-tile minimum/maximum bounding boxes read by expand and move commands. */
  readonly tiles?: TilingTileSizingSource;
  /** The along-axis extent a collapsed pane keeps. */
  readonly collapsedExtentPx: number;
  readonly measure: TilingCommandMeasure;
  /** The workspace half, or `null` in single-layout mode. */
  readonly workspaces: TilingWorkspaceCommandState | null;
  /**
   * The multi-selection (`group-multi-selection` reads it), in selection order; absent: empty. Empty while
   * multi-selection is off.
   */
  readonly multiSelection?: ReadonlyArray<TilingMultiSelectionEntry>;
}

/**
 * What a workspace command changes. The wrapper applies it: the switch transition, `onWorkspacesChange`,
 * `onWorkspaceSwitch`, and the focus a workspace comes back with.
 * @internal
 */
export interface TilingWorkspaceStep {
  /** The set the step was computed from. */
  readonly current: TilingWorkspaceSet;
  /** The next set (the same object when only a reveal's focus changes). */
  readonly next: TilingWorkspaceSet;
  /** A cycle's own direction (wrap-around safe); `null` for every other kind. */
  readonly cycleDirection: "next" | "previous" | null;
  /** The switch was a reveal (`onWorkspaceSwitch` reports `via: "reveal"`). */
  readonly reveal: boolean;
  /** The focus a destination workspace comes back with (a pane moved there and followed). */
  readonly rememberFocus: { readonly workspaceId: string; readonly leafId: string } | null;
  /** The revealed pane: remembered for its workspace when the step switches, else focused now. */
  readonly revealed: { readonly workspaceId: string; readonly leafId: string } | null;
}

/**
 * What a command changes: each field present only when its value differs from the state's. The renderer applies
 * them in this order: move mode, layout, settle, focus, maximize, document focus; a workspace step goes to the
 * set-mode wrapper. `fitToContent` is a request, not a value: the router measures nothing, so whether the fit
 * changes a ratio is known only once the renderer runs it.
 * @internal
 */
export interface TilingCommandStep {
  readonly moveMode?: TilingMoveModeState | null;
  readonly layout?: TilingLayoutNode;
  /** A move committed: the renderer arms its idle settle. Present only with `layout`. */
  readonly settle?: true;
  /** The new focus, with the focus history it pushes. */
  readonly focus?: { readonly leafId: string; readonly history: FocusHistory };
  readonly maximizedLeafId?: string | null;
  /** The pane that takes document focus. */
  readonly domFocusLeafId?: string;
  readonly workspaces?: TilingWorkspaceStep;
  /** An expand that opened its pane under its least size: the report the renderer passes to `onPaneShort`. Present only with `layout`. */
  readonly paneShort?: TilingPaneShortEvent;
  /**
   * The renderer empties the multi-selection: `group-multi-selection` changed the layout (then present only with
   * `layout`), or `clear-multi-selection` emptied a set that had an entry (then alone).
   */
  readonly clearMultiSelection?: true;
  /** The renderer asks its fit gate (`fitStep`) for a fit of the whole layout. Always alone. */
  readonly fitToContent?: true;
}

/**
 * Why the router refused a command: its capability gate is off, or the renderer lacks the prop the command reads
 * (`gate`: no `fitToContent`, no `defaultLayout`); a move command while the layout is folded
 * (`folded`); a workspace command in single-layout mode (`no-workspaces`); a pane, split, group, workspace or tile
 * the command names that the state does not have, or a jump number that is no pane or group member (`no-target`);
 * the command's own state rules (`rule`: no neighbour, nothing maximized, a move the move rule refuses, a workspace
 * command that changes nothing); a proposal equal to the state (`no-change`); or an expand whose pane would get no
 * more than its title bar, so it stays collapsed (`fit`, with the report for `onPaneShort`).
 * @internal
 */
export type TilingCommandRefusal = "gate" | "folded" | "no-workspaces" | "no-target" | "rule" | "no-change" | "fit";

/** The router's answer with its reason: the step a command makes, or why it makes none. @internal */
export type TilingCommandVerdict =
  | { readonly step: TilingCommandStep }
  | { readonly refused: Exclude<TilingCommandRefusal, "fit"> }
  | { readonly refused: "fit"; readonly paneShort: TilingPaneShortEvent };

/** What an arm proposes before the router keeps only what changes. `undefined` = not touched. */
export interface Candidate {
  readonly moveMode?: TilingMoveModeState | null;
  readonly layout?: TilingLayoutNode;
  readonly settle?: true;
  readonly focusLeafId?: string;
  readonly maximizedLeafId?: string | null;
  readonly domFocusLeafId?: string;
  /** An expand that came up short (`applied`: it opened cramped; else it stays collapsed and nothing changes). */
  readonly paneShort?: TilingPaneShortEvent;
  /** The multi-selection is emptied, but only where the step changes the layout. */
  readonly clearMultiSelection?: true;
  /** The multi-selection is emptied on its own: a change exactly when the set has an entry. */
  readonly emptyMultiSelection?: true;
  /** A fit of the whole layout is asked for: a step on its own, whatever the fit then changes. */
  readonly fitToContent?: true;
}

export type WorkspaceCommand = Extract<
  TilingCommand,
  {
    kind:
      | "switch-workspace"
      | "cycle-workspace"
      | "move-leaf-to-workspace"
      | "reveal-tile"
      | "reset-workspace"
      | "reset-workspaces";
  }
>;
