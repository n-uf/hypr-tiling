import * as React from "react";
import type { FitSlotState } from "../../../../engine/fit-step";
import { diffCollapsedLeaves } from "../../../../engine/state";
import type {
  TilingClientPoint,
  TilingExternalDragHover,
  TilingExternalDragHoverResolver,
  TilingLayoutNode,
  TilingOnExternalDrop,
  TilingPaneCollapsedChangeEvent,
} from "../../../types";
import { isSameExternalDragTarget } from "../../drag-pointer";
import { type LatestRef, useLatestRef } from "../../../use-latest-ref";
import type { RendererInputs } from "./renderer-props";
import type { PaneShortReports } from "./use-pane-short-reports";
import type { RequestedLayout } from "./use-requested-layout";

/** What goes out to the host: the external drag hover and every layout edit. */
export interface HostReports {
  readonly resolvedExternalDragHoverRef: React.RefObject<TilingExternalDragHover | null>;
  readonly externalDragHoverPropRef: LatestRef<TilingExternalDragHover | null>;
  readonly onExternalDragHoverChangeRef: LatestRef<((hover: TilingExternalDragHover | null) => void) | undefined>;
  readonly onExternalDropRef: LatestRef<TilingOnExternalDrop | undefined>;
  readonly applyResolvedExternalDragHover: (point: TilingClientPoint, sourceLeafId: string | null) => void;
  readonly commitLayoutChange: (next: TilingLayoutNode) => void;
}

export function useHostReports(stage: RendererInputs & {
  readonly requests: RequestedLayout;
  readonly paneShort: PaneShortReports;
}): HostReports {
  const {
    props: {
      externalDragHover: externalDragHoverProp, onExternalDrop, resolveExternalDragHover,
      onExternalDragHoverChange,
    },
    requests: { requested, readLayout, fitSlot },
    paneShort: { onLayoutChangeRef, onPaneCollapsedChangeRef },
  } = stage;
  // Engine-resolved external hover (`resolveExternalDragHover`): a ref for the
  // synchronous release-time claim. A host-supplied `externalDragHover` prop
  // takes precedence over it.
  const resolvedExternalDragHoverRef =
    React.useRef<TilingExternalDragHover | null>(null);
  const externalDragHoverPropRef = useLatestRef<TilingExternalDragHover | null>(
    externalDragHoverProp ?? null,
  );
  const resolveExternalDragHoverRef = useLatestRef<
    TilingExternalDragHoverResolver | undefined
  >(resolveExternalDragHover);
  const onExternalDragHoverChangeRef = useLatestRef<
    ((hover: TilingExternalDragHover | null) => void) | undefined
  >(onExternalDragHoverChange);
  const onExternalDropRef = useLatestRef<TilingOnExternalDrop | undefined>(
    onExternalDrop,
  );
  /**
   * Run the host resolver for `point` (no-op without one) and publish the
   * result: ref synchronously (release-time claim), and
   * `onExternalDragHoverChange` only when the target IDENTITY changes.
   */
  const applyResolvedExternalDragHover = React.useCallback(
    (point: TilingClientPoint, sourceLeafId: string | null): void => {
      const resolver: TilingExternalDragHoverResolver | undefined =
        resolveExternalDragHoverRef.current;
      if (resolver == null) {
        return;
      }
      const next: TilingExternalDragHover | null =
        sourceLeafId == null ? null : resolver(point, sourceLeafId);
      const previous: TilingExternalDragHover | null =
        resolvedExternalDragHoverRef.current;
      resolvedExternalDragHoverRef.current = next;
      if (!isSameExternalDragTarget(previous, next)) {
        onExternalDragHoverChangeRef.current?.(next);
      }
    },
    [onExternalDragHoverChangeRef, resolveExternalDragHoverRef],
  );

  // Single choke point for every layout edit (collapse events included): reports
  // the edit via `onLayoutChange`, THEN diffs the whole tree's collapse truth
  // against the last-emitted tree and fires `onPaneCollapsedChange` for every
  // leaf whose `collapsed` flipped. A normalize/reconcile side effect (a
  // demoted both-static-along-axis sibling, a rearrange commit's
  // `normalizeLayout` pass, a persisted-pin reassert) can flip `collapsed` on a
  // leaf the caller never targeted directly — diffing catches those the SAME
  // way as an explicit toggle instead of only the call site the developer
  // remembered to instrument. Every internal layout emit below routes through
  // here so no edit path is silently exempt; see `diffCollapsedLeaves`.
  //
  // The edit is requested before it is reported, so a command the host runs
  // from inside `onLayoutChange` builds on it; the collapse diff starts from
  // the layout this handler last asked for.
  const commitLayoutChange = React.useCallback(
    (next: TilingLayoutNode): void => {
      const before: TilingLayoutNode = readLayout(); // the collapse diff's start
      const slot: FitSlotState = fitSlot.read();
      if (slot.pendingReset !== null && slot.pendingReset === before) {
        // An edit built on a reset still held: it carries the reset to the host, so the reset is not reported again.
        fitSlot.write({ ...slot, pendingReset: null });
      }
      const collapsedHandler = onPaneCollapsedChangeRef.current;
      const collapsedChanges: ReadonlyArray<TilingPaneCollapsedChangeEvent> =
        collapsedHandler != null ? diffCollapsedLeaves(before, next) : [];
      requested.request({ layout: next });
      // Before the report: a host that dispatches from inside it reports a newer layout, and that one stays.
      requested.noteReportedLayout(next);
      onLayoutChangeRef.current(next);
      for (const changeEvent of collapsedChanges) {
        collapsedHandler?.(changeEvent);
      }
    },
    [fitSlot, onLayoutChangeRef, onPaneCollapsedChangeRef, readLayout, requested],
  );
  return {
    resolvedExternalDragHoverRef, externalDragHoverPropRef, onExternalDragHoverChangeRef, onExternalDropRef,
    applyResolvedExternalDragHover, commitLayoutChange,
  };
}
