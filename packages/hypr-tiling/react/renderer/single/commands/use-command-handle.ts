import * as React from "react";
import { sameData } from "../../../../engine/command-notice";
import { layoutsEqual } from "../../../../engine/workspace-set";
import type {
  TilingCommand,
  TilingCommandHandle,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingMoveModeState,
  TilingMultiSelection,
} from "../../../types";
import { isDevelopment } from "../../../development";
import { RESET_OVERWRITE_MS } from "../../fit-slot";
import type { HeldAndMoving } from "../held/use-held-and-moving";
import type { CommandDispatch } from "./use-command-dispatch";
import type { CommandState } from "./use-command-state";
import type { FitReadiness } from "./use-fit-gate";
import type { FitRequests } from "./use-fit-requests";
import type { PaneControls } from "./use-pane-controls";

/** The host's command handle, its notices, and the fit a commit makes due. */
export function useCommandHandle(stage: HeldAndMoving & {
  readonly state: CommandState;
  readonly fit: FitReadiness;
  readonly flush: FitRequests;
  readonly dispatch: CommandDispatch;
  readonly controls: PaneControls;
}): void {
  const {
    props: { layout, config, defaultLayout, workspaceId: paneWorkspaceId },
    requests: { frameLoop, requested, commandNotice },
    size: { viewportSize, tileSizingKey },
    resize: { expectedTileIds },
    slices: { moveModeState },
    state: { readCommandState },
    fit: { hostAnswerRef, lastDrawnLayoutRef, lastDrawnWorkspaceIdRef, clearFitAnswerTimer, reportedResetRef },
    flush: { flushFit },
    dispatch: { canRunCommand, dispatchCommand },
    controls: { multiSelectionRead, multiSelectionReadRef },
    ref,
  } = stage;
  // Public imperative handle: a consumer holds a `ref` and drives the tiler
  // programmatically (the Hyprland `dispatch` analog), and asks first whether a
  // command would do anything (`canRun`): the same router, the same snapshot.
  React.useImperativeHandle(
    ref,
    (): TilingCommandHandle => ({
      dispatch: (command: TilingCommand): void => {
        dispatchCommand(command);
      },
      canRun: canRunCommand,
      subscribe: commandNotice.subscribe,
      version: commandNotice.version,
      multiSelection: (): TilingMultiSelection => multiSelectionReadRef.current,
    }),
    [canRunCommand, commandNotice, dispatchCommand, multiSelectionReadRef],
  );

  // Command-state notifications: a host asking `canRun` re-reads when a router
  // input changed in a commit (gates, fold, layout, focus, drawn maximize, move
  // mode, the config, the expected tiles, the workspace reader, the viewport's
  // size in whole pixels). The config and the tile ids compare by value, as a
  // host often passes new literals. Asked from a layout effect, so a strip
  // corrects before paint; never per frame of a pane drag (the drag's store
  // changes are not inputs). A pane's measured size and document-focus moves
  // notify no one. Declared after the handle: a handle that changed is cleared
  // before the layout effects and set again by its own effect, and the notice
  // may tell from here (a listener's `canRun` needs the handle).
  const seenCommandInputsRef = React.useRef<{
    readonly readCommandState: typeof readCommandState;
    readonly moveModeState: TilingMoveModeState | null;
    readonly config: TilingLayoutConfig;
    readonly expectedTileIds: ReadonlyArray<string>;
    readonly tileSizingKey: string;
    readonly multiSelection: TilingMultiSelection;
    readonly viewportWidth: number;
    readonly viewportHeight: number;
    readonly defaultLayout: TilingLayoutNode | undefined;
  } | null>(null);
  React.useLayoutEffect((): void => {
    const seen = seenCommandInputsRef.current;
    seenCommandInputsRef.current = {
      readCommandState,
      moveModeState,
      config,
      expectedTileIds,
      tileSizingKey,
      multiSelection: multiSelectionRead,
      viewportWidth: viewportSize.width,
      viewportHeight: viewportSize.height,
      defaultLayout,
    };
    if (
      seen == null ||
      seen.readCommandState !== readCommandState ||
      seen.moveModeState !== moveModeState ||
      seen.multiSelection !== multiSelectionRead ||
      seen.viewportWidth !== viewportSize.width ||
      seen.viewportHeight !== viewportSize.height ||
      seen.tileSizingKey !== tileSizingKey ||
      !sameData(seen.config, config) ||
      !sameData(seen.defaultLayout, defaultLayout) ||
      !sameData(seen.expectedTileIds, expectedTileIds)
    ) {
      commandNotice.ask(false);
    }
  });

  // The timer goes with the workspace it was armed for, and with the renderer. A layout effect: React runs its cleanup
  // before any layout effect of the commit, so a fit held for the workspace arrived at arms its own timer below.
  React.useLayoutEffect((): (() => void) => clearFitAnswerTimer, [clearFitAnswerTimer, paneWorkspaceId]);
  // Every commit, before paint: note the host's answer to the last report,
  // then run the slot. After the measure effect above, so a first measure is
  // in the gate; after the notice, so its listeners read this commit.
  React.useLayoutEffect((): void => {
    const switched: boolean = lastDrawnWorkspaceIdRef.current !== paneWorkspaceId;
    lastDrawnWorkspaceIdRef.current = paneWorkspaceId;
    if (switched) {
      reportedResetRef.current = null; // the layout of another workspace never overwrites the reset
    }
    // A switch answers what was reported before it, also where both workspaces hold the same layout.
    const hostChanged: boolean = switched || lastDrawnLayoutRef.current !== layout;
    lastDrawnLayoutRef.current = layout;
    const reported: TilingLayoutNode | null = requested.lastReportedLayout();
    const answer = hostAnswerRef.current;
    if (answer.reported !== reported || !answer.answered) {
      hostAnswerRef.current = {
        reported,
        at: answer.reported !== reported ? frameLoop.now() : answer.at,
        answered: hostChanged || reported == null || layoutsEqual(reported, layout),
      };
    }
    const reset = reportedResetRef.current;
    if (reset != null && hostChanged && !layoutsEqual(layout, reset.to)) {
      reportedResetRef.current = null;
      if (
        isDevelopment() &&
        frameLoop.now() - reset.at < RESET_OVERWRITE_MS &&
        layoutsEqual(layout, reset.from)
      ) {
        // eslint-disable-next-line no-console -- a development warning: the host undid the reset it was just told
        console.warn(
          "[hypr-tiling] a reset was overwritten by the layout from before it. A handler wrote back a layout it read before the reset (a stale closure); write from the reported layout, or with a state updater.",
        );
      }
    }
    flushFit();
  });
}
