import * as React from "react";
import type { TilingFrameLoop } from "../../../../engine/frame-loop";
import type { TilingWorkspaceArrival } from "../../../../engine/workspace-memory";
import { createTilingRequestedState, type TilingRequestedState } from "../../../../engine/command-chain";
import { createCommandNotice, type TilingCommandNotice } from "../../../../engine/command-notice";
import { createUnpaintedArrival, type UnpaintedArrival } from "../../../unpainted-arrival";
import type { TilingLayoutNode } from "../../../types";
import { createTilingFitSlot, type TilingFitSlot } from "../../fit-slot";
import { useRendererFrameLoop } from "../../motion-settings";
import { type LatestRef, useLatestRef } from "../../../use-latest-ref";
import type { RendererInputs } from "./renderer-props";

/** The renderer's frame loop, and what its handlers have asked the host for since the last commit. */
export interface RequestedLayout {
  readonly frameLoop: TilingFrameLoop;
  readonly unpaintedArrival: UnpaintedArrival;
  readonly seenArrivalRef: React.RefObject<TilingWorkspaceArrival | undefined>;
  readonly requested: TilingRequestedState;
  readonly commandNotice: TilingCommandNotice;
  readonly committedLayoutRef: LatestRef<TilingLayoutNode>;
  readonly readLayout: () => TilingLayoutNode;
  readonly fitSlot: TilingFitSlot;
}

export function useRequestedLayout(stage: RendererInputs): RequestedLayout {
  const {
    props: {
      layout, requestedState: requestedStateProp, fitSlot: fitSlotProp, commandNotice: commandNoticeProp,
      frameLoop: frameLoopProp, workspaceId: paneWorkspaceId,
    },
  } = stage;
  const frameLoop: TilingFrameLoop = useRendererFrameLoop(frameLoopProp);
  // A fold that turns, or a pane that appears, after a workspace arrival and
  // before its first painted frame does not slide or pop in
  // (`./unpainted-arrival`). The panes' glides keep the same rule in the leaf
  // motion.
  const [unpaintedArrival] = React.useState<UnpaintedArrival>(
    (): UnpaintedArrival => createUnpaintedArrival(frameLoop),
  );
  const seenArrivalRef = React.useRef<TilingWorkspaceArrival | undefined>(undefined);
  React.useEffect((): (() => void) => {
    return (): void => {
      unpaintedArrival.dispose();
      // The arrival is no longer seen: where the effects run again (StrictMode's
      // second run on mount, a renderer shown again) the arrival commit's
      // effect opens the window again. The focus and maximize report keeps its
      // own record, so it still reports once per arrival.
      seenArrivalRef.current = undefined;
    };
  }, [unpaintedArrival]);
  // Refs for the layout-edit choke point — declared before any handler so
  // idle settle / resize rAF / sync reducers all share one emit path
  // (collapse events included).
  // The requested state: the layout, focus and maximize this handler has
  // reported and the host has not answered yet. Commands and the three report
  // points (`commitLayoutChange`, `setFocusedLeaf`, `setMaximizedLeaf`) read
  // it, so commands in one handler build on each other. The outermost
  // renderer owns it (the set-mode wrapper passes its own down). It is
  // cleared at the end of the synchronous run, and at every commit in an
  // insertion effect, before any layout effect reads it (the command-state
  // notification, a `canRun` from a listener): after a commit the props win.
  const [ownRequestedState] = React.useState<TilingRequestedState>(
    (): TilingRequestedState => createTilingRequestedState(),
  );
  const requested: TilingRequestedState = requestedStateProp ?? ownRequestedState;
  // The command handle's notice: told once for each commit (`engine/command-notice`). The set-mode wrapper owns
  // it and passes its own down; a single layout owns one itself.
  const [ownCommandNotice] = React.useState<TilingCommandNotice>(
    (): TilingCommandNotice => createCommandNotice(),
  );
  const commandNotice: TilingCommandNotice = commandNoticeProp ?? ownCommandNotice;
  React.useInsertionEffect((): void => {
    requested.clear(); // the renderer's commit clears what was requested
    commandNotice.begin(false); // and opens the commit's one notification
  });
  // The layout as committed. A reader that decides a layout change reads the
  // layout this handler asked for, else this (`readLayout`); a timer or a
  // later event reads the commit, so a layout the host ignored is never
  // built on, nor sent again.
  const committedLayoutRef = useLatestRef<TilingLayoutNode>(layout);
  const readLayout = React.useCallback(
    (): TilingLayoutNode => requested.patch().layout ?? committedLayoutRef.current,
    [committedLayoutRef, requested],
  );
  // The fit and the reset waiting to run (`engine/fit-step`): filled by a command, emptied by `flushFit`.
  const [ownFitSlot] = React.useState<TilingFitSlot>((): TilingFitSlot => createTilingFitSlot(paneWorkspaceId));
  const fitSlot: TilingFitSlot = fitSlotProp ?? ownFitSlot;
  return {
    frameLoop, unpaintedArrival, seenArrivalRef, requested, commandNotice, committedLayoutRef, readLayout,
    fitSlot,
  };
}
