/** The swipe stage's bridge, its parameters and what it gives its caller. */
import type * as React from "react";
import type { PagedSwipeState } from "@n-uf/motion/gestures";
import type { ResolvedTilingSwipeCues } from "../../engine/swipe-cues";
import type { TilingWorkspace, TilingWorkspaceSet } from "../../engine/workspace-set";
import type {
  TilingWorkspaceTransitionDirection,
  TilingWorkspaceTransitionMode,
} from "../../engine/workspace-transition";
import type { TilingSwipeOutcome, TilingWorkspaceSwipeStore } from "../use-workspace-swipe";
import type {
  TilingWorkspaceTransitionCard,
  WorkspaceTransitionSettleKind,
  WorkspaceTransitionStageHandle,
} from "../workspace-transition";

/** What a stage is mounted with: the set-mode wrapper hands it to the inner renderer; the page stage keeps it. */
export interface TilingWorkspaceTransitionBridge {
  /** Requested mode (`"none"` mounts no stage). */
  readonly mode: TilingWorkspaceTransitionMode;
  /**
   * Imperative stage handle `begin` / `scrub` / `finish` are called on. Swipe progress is scrubbed imperatively (not
   * through a prop) so a 60 Hz wheel stream never re-renders the tree.
   */
  readonly stageRef: React.RefObject<WorkspaceTransitionStageHandle | null>;
  /** Fired by the stage after every `finish` once the clone is gone: a held swipe settle is released on it. */
  readonly onSettled: (kind: WorkspaceTransitionSettleKind) => void;
  /** The swipe cues the stage draws (`interaction.workspaces.switch.cues`). */
  readonly cues?: ResolvedTilingSwipeCues;
  /** The wall's words (the host's). */
  readonly endLabels?: { readonly first: string | null; readonly last: string | null };
  /** The stage's unit progress, its settle's included (a swipe's position follows it). */
  readonly onProgress?: (unitProgress: number) => void;
}

/** Parameters of {@link useWorkspaceSwipeStage}. */
export interface WorkspaceSwipeStageParams {
  /** Resolved `switch.transition`. `"none"`: no bridge; every handler releases at once. */
  readonly mode: TilingWorkspaceTransitionMode;
  readonly cues?: ResolvedTilingSwipeCues;
  readonly endLabels?: { readonly first: string | null; readonly last: string | null };
  /** The store the swipe publishes on (`useWorkspaceSwipeStore()`). */
  readonly store: TilingWorkspaceSwipeStore;
  /** The set now. */
  readonly workspaces: TilingWorkspaceSet;
  /** The card for a workspace ahead. Read through a ref: a new function each render never resubscribes. */
  readonly cardOf: (workspace: TilingWorkspace) => TilingWorkspaceTransitionCard;
  /** A swipe input is on (the store subscription that scrubs exists only then). */
  readonly swipeEnabled: boolean;
  /** The swipe wraps (and there is more than one workspace). */
  readonly wrap: boolean;
}

/** What {@link useWorkspaceSwipeStage} gives its caller. */
export interface WorkspaceSwipeStage {
  /** What the stage is mounted with; undefined for `"none"`. */
  readonly bridge: TilingWorkspaceTransitionBridge | undefined;
  /**
   * A switch to `to` is being handed to the host now: mark it emitted and arm the stage (once per target). Every path
   * that switches calls this before it hands the set over.
   */
  readonly emitSwitch: (to: string, direction: TilingWorkspaceTransitionDirection) => void;
  /** For {@link WorkspaceSwitchSentinel}: a switch the caller did not emit, before the DOM changes. */
  readonly onBeforeSwitch: (from: string, to: string) => void;
  /** For {@link WorkspaceSwitchSentinel}: the new workspace is in the DOM. */
  readonly onAfterSwitch: () => void;
  /** For `useWorkspaceSwipeDriver`: holds the swipe's settle until the stage has settled. */
  readonly settleGate: (outcome: TilingSwipeOutcome, done: () => void) => void;
  /** For `useWorkspaceSwipeDriver`: every machine state, for the band past an end. */
  readonly onFrame: (state: PagedSwipeState, sizePx: number) => void;
}
