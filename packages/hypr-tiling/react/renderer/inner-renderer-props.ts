/** The props the set-mode wrapper hands the single-layout renderer beside the public ones. */
import type * as React from "react";
import type { TilingRequestedState } from "../../engine/command-chain";
import type { TilingCommandNotice } from "../../engine/command-notice";
import type { TilingWorkspaceCommandState, TilingWorkspaceStep } from "../../engine/command-router";
import type { TilingFrameLoop } from "../../engine/frame-loop";
import type { TilingLiftRecord } from "../../engine/maximize-lift";
import type { TilingWorkspaceArrival } from "../../engine/workspace-memory";
import type {
  TilingCommand,
  TilingLayoutNode,
  TilingRendererObservabilityProps,
  TilingRendererProps,
} from "../types";
import type { TilingWorkspaceTransitionBridge } from "../workspace-swipe-stage";
import type { TilingSpringLoadBridge } from "./drag-identity";
import type { TilingFitSlot } from "./fit-slot";
import type { TilingRetainedPane } from "./pane-identity";

/** How a workspace command reached the inner router (imperative, keymap, or a swipe gesture). */
export type TilingWorkspaceCommandDispatchVia = "key" | "command" | "swipe";
/** How a workspace step reached the wrapper: a command, or a drop on a workspace tab (a release or a spring load). */
export type TilingWorkspaceStepVia = TilingWorkspaceCommandDispatchVia | "tab-drop" | "spring-load";
/** The panes a drop moved into another workspace, reported once each through `onMoveLeaf`. */
export interface TilingWorkspaceMovedLeaves {
  readonly leafIds: ReadonlyArray<string>;
  readonly to: string;
}

/**
 * Internal bridge the set-mode wrapper uses so workspace commands share the
 * same `dispatchCommand` path as the keyboard layer and the public handle,
 * and so the swipe driver can attach to the inner renderer's root and yield
 * to a pane drag. Not part of the public renderer prop surface.
 */
interface TilingWorkspaceCommandBridge {
  /** `true` only when the wrapper mounted this inner renderer in set mode. */
  workspaceCommandsEnabled?: boolean;
  /** Receives the `hpt-root` element (the swipe ports' host) on mount / unmount. */
  onRootElementChange?: (element: HTMLDivElement | null) => void;
  /** Mirrors "the drag FSM is not idle" so a swipe never arms under a drag. */
  onDragGestureActiveChange?: (active: boolean) => void;
  /** When a trackpad's swipe last changed workspace (the window's clock): its momentum turns no fold in the new one. */
  workspaceWheeledAt?: { readonly current: number | null };
  /** Inline style merged onto the root (`overscroll-behavior-x` / `touch-action` for swipe). */
  rootStyle?: React.CSSProperties;
  /** The workspace half of the command state (the set, its seed, follow), read when the router asks. */
  readWorkspaceCommandState?: () => TilingWorkspaceCommandState | null;
  /**
   * The requested state of the outermost renderer (the set-mode wrapper owns it): what this handler has asked the
   * host for. Absent: the renderer owns one itself. Kept across the inner renderer's remount.
   */
  requestedState?: TilingRequestedState;
  /** Apply a workspace step the router returned, against the wrapper's set. */
  onWorkspaceStep?: (step: TilingWorkspaceStep, via: TilingWorkspaceCommandDispatchVia) => void;
  /**
   * The fit slot of the outermost renderer (the set-mode wrapper owns it): the fit and the reset waiting to run.
   * Absent: the renderer owns one itself. Kept across the inner renderer's remount.
   */
  fitSlot?: TilingFitSlot;
  /** Set mode: the workspace reset waiting for a fit in the same handler, held by the wrapper (it owns the set). */
  heldWorkspaceReset?: TilingHeldWorkspaceReset;
  /**
   * The command handle's notice of the outermost renderer (the set-mode wrapper owns it): this renderer asks it
   * after a commit that changed a router input, and the notice tells the handle's listeners once for the commit.
   * Absent: the renderer owns one itself.
   */
  commandNotice?: TilingCommandNotice;
  /**
   * The frame loop of the outermost renderer (the set-mode wrapper owns it): every frame and timer of both runs on
   * it. Absent: the renderer owns one itself.
   */
  frameLoop?: TilingFrameLoop;
  /**
   * H6 — coverage override. The tile ids this tree is expected to seat; the
   * inner renderer heals / refuses commits against THESE instead of
   * `expectedTileIdsFromHostTiles(tiles)`. The set-mode wrapper passes the
   * active tree's own seated tiles so a tile seated only in an inactive
   * workspace (or a pool tile no workspace seats) is never pulled into the
   * active tree. Undefined → single-layout semantics (the whole `tiles` map).
   */
  expectedTileIds?: ReadonlyArray<string>;
  /** H6 — seat context every pane render prop carries (`workspaceId` = active id). */
  workspaceId?: string;
  /** H6 — per-tile seat counts across the set; a tile absent here is seated once. */
  tileSeatCounts?: ReadonlyMap<string, number>;
  /**
   * H6 — `inactiveWorkspaces: "keep-mounted"`: pool tiles seated only in
   * inactive workspaces, with the workspace each pane reports. The stable
   * pane pool keeps their last-rendered pane instance mounted (hidden).
   */
  retainedPanes?: ReadonlyArray<TilingRetainedPane>;
  /**
   * N2 — workspace switch transition. When present the viewport mounts a
   * `WorkspaceTransitionStage` around the tree; the wrapper drives
   * `begin` / `scrub` / `finish` through `stageRef`.
   */
  workspaceTransition?: TilingWorkspaceTransitionBridge;
  /**
   * N3 — spring-loaded tab drop. Present only while
   * `interaction.workspaces.springLoad` is on; the inner renderer then
   * reports its drag identity and publishes the imperative rearm channel.
   */
  springLoad?: TilingSpringLoadBridge;
  /**
   * Set mode: present only in a render that draws a workspace other than the
   * one the wrapper last committed (a new object each such render). Opens the
   * unpainted window of the fold flip and the pop-in (`./unpainted-arrival`), and the arrival rule of the
   * stale-value effect: an inherited value is replaced by what the workspace
   * remembers.
   */
  workspaceArrival?: TilingWorkspaceArrival;
  /**
   * Set mode: the stale focus and maximize a command already reported for the set this render draws. The stale-value
   * effect records them as reported, so a host that ignored those reports gets no second one.
   */
  staleReported?: TilingStaleReported;
  /**
   * Set mode: after each commit, what this workspace now draws (the focused
   * pane if on screen, else `null`; the maximized pane or `null`). The
   * wrapper's memory: what a workspace last drew is what it comes back with.
   * While a held pane's drag lifts the maximize, the lifted pane (a lift is
   * never remembered).
   */
  onWorkspaceDrawn?: (workspaceId: string, focus: string | null, maximize: string | null) => void;
  /**
   * Set mode: the lift of the workspace on screen, mirrored after each commit,
   * for the wrapper's workspace step (a workspace the drag leaves comes back
   * with the maximize the lift took).
   */
  liftRecordRef?: React.RefObject<TilingLiftRecord | null>;
}

/** A workspace reset the wrapper holds until the fit slot runs, so a reset and a fit reach the host as one set. */
export interface TilingHeldWorkspaceReset {
  /**
   * Hold the step `command` made. Returns the active layout it proposes, or `null` where there is nothing to hold it
   * for (it switches workspace, or leaves the active one empty): the caller then applies the step at once.
   */
  readonly hold: (command: TilingCommand, step: TilingWorkspaceStep) => TilingLayoutNode | null;
  /** The active layout the held reset proposes against the set as it is now; `null` when it no longer changes anything. */
  readonly due: () => TilingLayoutNode | null;
  /** Report the held reset, with `layout` as its active layout. */
  readonly report: (layout: TilingLayoutNode) => void;
}

/**
 * The stale reports a set-mode command made in a workspace: the focus it held and the pane reported in its place, and
 * the maximize it held (reported as restored).
 */
export interface TilingStaleReported {
  readonly workspaceId: string;
  readonly focus?: { readonly held: string; readonly replacement: string };
  readonly maximize?: string;
}

export type TilingSingleLayoutRendererProps = TilingRendererProps &
  TilingRendererObservabilityProps &
  TilingWorkspaceCommandBridge;
