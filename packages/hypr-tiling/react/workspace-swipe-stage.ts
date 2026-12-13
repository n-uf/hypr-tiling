/**
 * The one wiring from a workspace swipe (and every other switch) to the transition stage: when the stage arms, what
 * it scrubs, when it settles, the band past an end, and the swipe's position through the settle. The set-mode
 * renderer and the page stage (`workspace-page.tsx`) both draw through it, so a swipe looks the same on both.
 *
 * @internal
 */
import * as React from "react";
import type { PagedSwipeState } from "@n-uf/motion/gestures";

import type { TilingWorkspaceSwipeSnapshot } from "../engine/swipe-config";
import { swipeBetweenFrame, swipePastEnd, swipePosition, type ResolvedTilingSwipeCues } from "../engine/swipe-cues";
import type { ResolvedTilingInteractionCapabilities, TilingTile } from "../engine/types";
import { queryWorkspaceSet, type TilingWorkspace, type TilingWorkspaceSet } from "../engine/workspace-set";
import { tileOrderByLeafId } from "../engine/state";
import type {
  TilingWorkspaceTransitionDirection,
  TilingWorkspaceTransitionMode,
} from "../engine/workspace-transition";
import { useLatestRef } from "./use-latest-ref";
import {
  workspaceSwipeOffsetPx,
  type TilingSwipeOutcome,
  type TilingWorkspaceSwipeStore,
} from "./use-workspace-swipe";
import type {
  TilingWorkspaceTransitionCard,
  WorkspaceTransitionSettleKind,
  WorkspaceTransitionStageHandle,
} from "./workspace-transition";

/** How long a swipe's commit waits for the host to switch before it settles back (ms): a last resort. */
export const SWIPE_COMMIT_REFUSED_MS: number = 500;

/** How many pane titles a workspace's card lists before "+N". */
const WORKSPACE_CARD_TITLES: number = 4;

/** Options of {@link workspaceCardOf}. */
export interface WorkspaceCardOptions {
  /** A tile the pool lacks: shown by its id (the renderer's card), or left off. Default `"id"`. */
  readonly missing?: "id" | "omit";
  /** Only these tiles are listed (the ones a view shows). */
  readonly include?: (tileId: string) => boolean;
}

/** A workspace's card for the incoming slot: its name and its panes' titles, from the set (nothing is mounted). */
export function workspaceCardOf(
  workspace: TilingWorkspace,
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile> | undefined,
  options: WorkspaceCardOptions = {},
): TilingWorkspaceTransitionCard {
  const missing: "id" | "omit" = options.missing ?? "id";
  const tileIds: ReadonlyArray<string> = workspace.layout == null ? [] : tileOrderByLeafId(workspace.layout);
  const titles: string[] = [];
  for (const tileId of tileIds) {
    if (options.include != null && !options.include(tileId)) continue;
    const tile: TilingTile | undefined = tiles == null ? undefined : tileOf(tiles, tileId);
    if (tile == null && missing === "omit") continue;
    titles.push(tile?.title || tileId);
  }
  return {
    name: workspace.name,
    titles: titles.slice(0, WORKSPACE_CARD_TITLES),
    more: Math.max(0, titles.length - WORKSPACE_CARD_TITLES),
  };
}

function tileOf(
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>,
  tileId: string,
): TilingTile | undefined {
  if (Array.isArray(tiles)) {
    return (tiles as ReadonlyArray<TilingTile>).find((tile: TilingTile): boolean => tile.id === tileId);
  }
  return (tiles as ReadonlyMap<string, TilingTile>).get(tileId);
}

/** The direction of a switch from `from` to `to`, by tab order (`"next"` when either is unknown). */
export function workspaceSwitchDirection(
  set: TilingWorkspaceSet,
  from: string,
  to: string,
): TilingWorkspaceTransitionDirection {
  const fromIndex: number = set.workspaces.findIndex((workspace: TilingWorkspace): boolean => workspace.id === from);
  const toIndex: number = set.workspaces.findIndex((workspace: TilingWorkspace): boolean => workspace.id === to);
  if (fromIndex === -1 || toIndex === -1) {
    return "next";
  }
  return toIndex < fromIndex ? "prev" : "next";
}

/** Which swipe inputs are on: each needs workspaces enabled and its own switch. */
export function swipeInputsOf(capabilities: ResolvedTilingInteractionCapabilities): {
  readonly wheel: boolean;
  readonly touch: boolean;
} {
  const enabled: boolean = capabilities.workspaces.enable;
  return {
    wheel: enabled && capabilities.workspaces.switch.wheelSwipe,
    touch: enabled && capabilities.workspaces.switch.touchSwipe,
  };
}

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

/**
 * The swipe-to-stage wiring. The stage begins before the active workspace changes (on the swipe's first tracking
 * sample, at `emitSwitch`, or in the sentinel for a host's own switch), follows the finger, and settles after the
 * change is in the DOM; the swipe's settle is held until then.
 */
export function useWorkspaceSwipeStage(params: WorkspaceSwipeStageParams): WorkspaceSwipeStage {
  const { mode, cues, endLabels, store, workspaces, swipeEnabled } = params;
  const stageRef = React.useRef<WorkspaceTransitionStageHandle | null>(null);
  // `begin` is idempotent per target: a swipe that captured the outgoing view at its first tracking sample is not
  // re-captured (and its scrub progress not reset) when it commits.
  const armedForRef = React.useRef<string | null>(null);
  // The switch the caller handed the host, until the set changes: a swipe's commit the host never applies settles back.
  const emittedSwitchToRef = React.useRef<string | null>(null);
  // The swipe machine's settle waits for the stage: `done` is held until the stage reports settled, or released at
  // once when no transition is in flight for this swipe. At most one hold at a time.
  const settleHoldRef = React.useRef<(() => void) | null>(null);
  // For the handlers and effects; `onBeforeSwitch` (run before insertion effects) reads `workspaces` itself.
  const workspacesRef = useLatestRef<TilingWorkspaceSet>(workspaces);
  const cardOfRef = useLatestRef(params.cardOf);
  const modeRef = useLatestRef<TilingWorkspaceTransitionMode>(mode);
  const wrapRef = useLatestRef<boolean>(params.wrap);

  const releaseSettleHold = React.useCallback((): void => {
    const done: (() => void) | null = settleHoldRef.current;
    if (done == null) {
      return;
    }
    settleHoldRef.current = null;
    done();
  }, []);

  const begin = React.useCallback(
    (to: string, direction: TilingWorkspaceTransitionDirection, swipe: boolean): void => {
      const stage: WorkspaceTransitionStageHandle | null = stageRef.current;
      if (stage == null || armedForRef.current === to) {
        return;
      }
      // `begin` for another target drops the in-flight clone without a settle: a swipe settle held on that clone
      // would never be released.
      releaseSettleHold();
      armedForRef.current = to;
      // A swipe held towards a workspace shows its card in the incoming slot: the live tree is still the workspace
      // being left, and a peek mounts no pane of the one ahead.
      const target: TilingWorkspace | undefined = swipe
        ? workspacesRef.current.workspaces.find((workspace: TilingWorkspace): boolean => workspace.id === to)
        : undefined;
      stage.begin(target == null ? { direction } : { direction, card: cardOfRef.current(target) });
    },
    [cardOfRef, releaseSettleHold, workspacesRef],
  );

  const emitSwitch = React.useCallback(
    (to: string, direction: TilingWorkspaceTransitionDirection): void => {
      emittedSwitchToRef.current = to;
      begin(to, direction, false);
    },
    [begin],
  );

  // Called by the sentinel's `getSnapshotBeforeUpdate`, which runs before this commit's insertion effects: the set it
  // switches in is this render's, not the last commit's.
  const onBeforeSwitch = React.useCallback(
    (from: string, to: string): void => {
      begin(to, workspaceSwitchDirection(workspaces, from, to), false);
    },
    [begin, workspaces],
  );

  const onAfterSwitch = React.useCallback((): void => {
    emittedSwitchToRef.current = null;
    if (armedForRef.current == null) {
      return;
    }
    armedForRef.current = null;
    const stage: WorkspaceTransitionStageHandle | null = stageRef.current;
    if (stage == null) {
      // Switched into a view with no stage mounted (an empty workspace in the renderer): nothing would report
      // settled, so a held swipe settle is released here.
      releaseSettleHold();
      return;
    }
    stage.finish("commit");
  }, [releaseSettleHold]);

  const onSettled = React.useCallback(
    (_kind: WorkspaceTransitionSettleKind): void => {
      releaseSettleHold();
    },
    [releaseSettleHold],
  );

  // A switch the host never applied (or one into or out of a view with no stage) must not leave a stale mark.
  const activeId: string = workspaces.activeId;
  React.useEffect((): void => {
    emittedSwitchToRef.current = null;
  }, [activeId, workspaces]);

  // The swipe's progress is over the width of the element it runs on, the stage's over its own page (narrower when the
  // theme pads the root) and the gap the cue leaves. `stride` is the stage's way in the swipe's.
  const gapPxRef = useLatestRef<number>(cues == null ? 0 : swipeBetweenFrame(0, cues.between, mode).gapPx);
  const strideRef = React.useRef<number>(1);
  // How far along its way the finger has the stage (signed like the travel): a px of the finger is a px of the page.
  // From the travel, not the swipe's progress, which ends at the width with the gap still to go.
  const pulledToRef = React.useRef<number>(0);

  // Through the commit and the settle the position follows the stage's own settle: the index the swipe started at
  // plus how far the stage has gone. It goes on from where the finger left it and arrives when the stage does.
  const settleFrameRef = React.useRef<{ readonly start: number; readonly sign: number } | null>(null);
  // The stage's progress at the finger's last sample.
  const heldUnitRef = React.useRef<number>(0);
  const onProgress = React.useCallback(
    (unitProgress: number): void => {
      const snapshot: TilingWorkspaceSwipeSnapshot = store.getSnapshot();
      if (snapshot.phase !== "settling" || snapshot.target == null || snapshot.position == null) {
        settleFrameRef.current = null;
        heldUnitRef.current = unitProgress;
        return;
      }
      const sign: number = snapshot.target === "next" ? 1 : -1;
      const frame = settleFrameRef.current ?? { start: snapshot.position - snapshot.progress, sign };
      settleFrameRef.current = frame;
      const held: number = heldUnitRef.current;
      const heldAt: number = Math.min(1, held * strideRef.current);
      const gone: number =
        unitProgress > held && held < 1
          ? heldAt + (1 - heldAt) * ((unitProgress - held) / (1 - held))
          : Math.min(1, unitProgress * strideRef.current);
      const position: number = swipePosition(
        frame.start + frame.sign * gone,
        0,
        workspacesRef.current.workspaces.length,
        wrapRef.current,
      );
      if (position !== snapshot.position) {
        store.publish({ ...snapshot, position });
      }
    },
    [store, workspacesRef, wrapRef],
  );

  const bridge: TilingWorkspaceTransitionBridge | undefined = React.useMemo(
    (): TilingWorkspaceTransitionBridge | undefined =>
      mode === "none" ? undefined : { mode, stageRef, onSettled, cues, endLabels, onProgress },
    [mode, onSettled, cues, endLabels, onProgress],
  );

  /**
   * Immediate when nothing animates this swipe (`"none"`, no stage mounted, or the stage was never armed for it);
   * otherwise `done` is held until the stage settles. A cancel, or a commit whose switch was not emitted (no
   * neighbour, the host declined), finishes the stage back to the outgoing view now; a real commit is finished by the
   * sentinel once the incoming view is in the DOM.
   */
  const settleGate = React.useCallback(
    (outcome: TilingSwipeOutcome, done: () => void): void => {
      const stage: WorkspaceTransitionStageHandle | null = stageRef.current;
      if (modeRef.current === "none" || stage == null || armedForRef.current == null) {
        done();
        return;
      }
      releaseSettleHold();
      settleHoldRef.current = done;
      if (outcome === "cancel" || emittedSwitchToRef.current == null) {
        armedForRef.current = null;
        stage.finish("cancel");
        return;
      }
      // A commit the host doesn't apply: when it still hasn't switched after a last-resort wait, the swipe settles
      // back (the live view is hidden behind the card until a commit hands over).
      const leaving: string = workspacesRef.current.activeId;
      window.setTimeout((): void => {
        if (
          armedForRef.current != null &&
          emittedSwitchToRef.current != null &&
          workspacesRef.current.activeId === leaving
        ) {
          armedForRef.current = null;
          emittedSwitchToRef.current = null;
          stageRef.current?.finish("cancel");
        }
      }, SWIPE_COMMIT_REFUSED_MS);
    },
    [modeRef, releaseSettleHold, workspacesRef],
  );

  // A finger held past the first or last workspace: the stage draws the band (`rubberBand`, the same offset a `draw`
  // host gets) and the end cue, and springs it back when the finger leaves that state. Per sample, without a snapshot.
  const pullingRef = React.useRef<boolean>(false);
  const onFrame = React.useCallback((state: PagedSwipeState, sizePx: number): void => {
    const stage: WorkspaceTransitionStageHandle | null = stageRef.current;
    if (state.phase === "tracking") {
      // An element with no layout measures as 1 px: nothing to keep under the finger.
      const pagePx: number = stage?.widthPx() || sizePx;
      const wayPx: number = pagePx + gapPxRef.current;
      strideRef.current = sizePx > 1 ? wayPx / sizePx : 1;
      pulledToRef.current = sizePx > 1 ? state.travel / wayPx : state.progress;
      // Past the width the swipe's progress stands still and the store tells nobody: the rest of the way is drawn here.
      if (Math.abs(state.progress) >= 1 && armedForRef.current != null) stage?.scrub(pulledToRef.current);
    }
    const pastEnd: "first" | "last" | null = swipePastEnd(state, wrapRef.current);
    if (pastEnd != null && stage?.pull != null) {
      pullingRef.current = true;
      stage.pull(workspaceSwipeOffsetPx(state, sizePx), pastEnd);
      return;
    }
    if (pullingRef.current) {
      pullingRef.current = false;
      stage?.releasePull?.();
    }
  }, [wrapRef, gapPxRef]);

  // While a swipe tracks, the stage follows the finger: `begin` at the first tracking sample (the outgoing view is
  // still live; idempotent per target), `scrub` on every sample. An imperative subscription: a 60 Hz wheel stream must
  // not re-render the view. The settle is owned by `settleGate`; the cancel below is the backstop for a gesture that
  // left `tracking` with the stage still armed and no gate having run.
  React.useEffect((): (() => void) | void => {
    if (mode === "none" || !swipeEnabled) {
      return;
    }
    let wasTracking: boolean = false;
    return store.subscribe((): void => {
      const snapshot = store.getSnapshot();
      if (snapshot.phase === "tracking") {
        wasTracking = true;
        if (snapshot.target == null) {
          // The finger came back past where it started, towards a side with no workspace: the stage armed for the
          // other side lets go at once (at its start, so nothing moves), and the band takes over.
          if (armedForRef.current != null) {
            armedForRef.current = null;
            stageRef.current?.scrub(0);
            stageRef.current?.finish("cancel");
          }
          return;
        }
        const current: TilingWorkspaceSet = workspacesRef.current;
        const to: string | null = queryWorkspaceSet(current).neighbour(
          current.activeId,
          snapshot.target === "prev" ? "previous" : "next",
        );
        if (to == null) {
          return;
        }
        begin(to, snapshot.target, true);
        stageRef.current?.scrub(pulledToRef.current);
        return;
      }
      if (snapshot.phase === "settling") {
        // Held by `settleGate` until the stage settles; the commit was emitted before the gate ran.
        return;
      }
      if (!wasTracking) {
        return;
      }
      wasTracking = false;
      if (emittedSwitchToRef.current != null || armedForRef.current == null) {
        return;
      }
      armedForRef.current = null;
      stageRef.current?.finish("cancel");
    });
  }, [mode, swipeEnabled, store, begin, workspacesRef]);

  return { bridge, emitSwitch, onBeforeSwitch, onAfterSwitch, settleGate, onFrame };
}

/** Props of {@link WorkspaceSwitchSentinel}. */
export interface WorkspaceSwitchSentinelProps {
  readonly activeId: string;
  readonly onBeforeSwitch: (from: string, to: string) => void;
  readonly onAfterSwitch: (from: string, to: string) => void;
}

/**
 * The one React hook that runs after render but before the DOM changes: `getSnapshotBeforeUpdate`. When `activeId`
 * changes for any reason the caller did not route itself (a host that sets the active workspace directly, from a tab),
 * this is the last moment the outgoing view is still in the DOM and can be captured for the transition;
 * `componentDidUpdate` then settles the stage over the incoming view. Renders nothing.
 */
export class WorkspaceSwitchSentinel extends React.Component<WorkspaceSwitchSentinelProps> {
  getSnapshotBeforeUpdate(prev: WorkspaceSwitchSentinelProps): null {
    if (prev.activeId !== this.props.activeId) {
      this.props.onBeforeSwitch(prev.activeId, this.props.activeId);
    }
    return null;
  }

  componentDidUpdate(prev: WorkspaceSwitchSentinelProps): void {
    if (prev.activeId !== this.props.activeId) {
      this.props.onAfterSwitch(prev.activeId, this.props.activeId);
    }
  }

  render(): null {
    return null;
  }
}
