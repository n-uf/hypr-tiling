import * as React from "react";
import { expectedTileIdsFromHostTiles } from "../../../../engine/layout-normalize";
import type { TilingLayoutConfig, TilingSplitResizeState } from "../../../types";
import { type LatestRef, useLatestRef } from "../../../use-latest-ref";
import type { RendererBase } from "../base/use-renderer-base";

/** A divider resize in flight, and the idle settle that follows layout edits. */
export interface ResizeState {
  readonly resizeState: TilingSplitResizeState | null;
  readonly setResizeState: React.Dispatch<React.SetStateAction<TilingSplitResizeState | null>>;
  readonly configRef: LatestRef<TilingLayoutConfig>;
  readonly expectedTileIds: ReadonlyArray<string>;
  readonly expectedTileIdsRef: LatestRef<ReadonlyArray<string>>;
  readonly viewportSizeRef: LatestRef<{ width: number; height: number }>;
  readonly pendingResizeRatioRef: React.RefObject<number | null>;
  readonly resizeRafHandleRef: React.RefObject<number | null>;
  readonly layoutIdleSettleHandleRef: React.RefObject<number | null>;
  readonly isLayoutIdleSettleOwedRef: React.RefObject<boolean>;
  readonly resizeStateRef: LatestRef<TilingSplitResizeState | null>;
}

export function useResizeState(stage: RendererBase): ResizeState {
  const {
    props: { tiles, config, expectedTileIds: expectedTileIdsProp },
    size: { viewportSize },
  } = stage;
  const [resizeState, setResizeState] =
    React.useState<TilingSplitResizeState | null>(null);
  // Resize pointer handlers must NOT rebind when `layout` changes — every move
  // commits a new ratio, and rebinding tore down the `{ once: true }` pointerup
  // listener (race: release between cleanup and re-subscribe → stuck resize,
  // persisted mid-drag ratios, no self-heal on pointerup). `readLayout` /
  // `onLayoutChangeRef` are owned by the commit choke point above.
  const configRef = useLatestRef(config);
  // Coverage source of truth: every commit/idle normalize must heal
  // missing/duplicate/unknown tileIds against it. Single-layout mode: the
  // host tile map. Set mode (H6): the wrapper's `expectedTileIds` — the
  // active tree's OWN seated tiles — so `tiles` can be the whole pool without
  // the active tree absorbing tiles seated elsewhere.
  const expectedTileIds: ReadonlyArray<string> = React.useMemo(
    (): ReadonlyArray<string> =>
      expectedTileIdsProp ?? expectedTileIdsFromHostTiles(tiles),
    [expectedTileIdsProp, tiles],
  );
  const expectedTileIdsRef = useLatestRef<ReadonlyArray<string>>(expectedTileIds);
  const viewportSizeRef = useLatestRef(viewportSize);
  // Live resize ratio updates are rAF-coalesced (one layout commit per frame).
  // Pending values flush on pointerup before commit-time normalizeLayout.
  const pendingResizeRatioRef = React.useRef<number | null>(null);
  const resizeRafHandleRef = React.useRef<number | null>(null);
  const layoutIdleSettleHandleRef = React.useRef<number | null>(null);
  // An idle settle came due before the host held the last report: it is owed once the host does.
  const isLayoutIdleSettleOwedRef = React.useRef<boolean>(false);
  const resizeStateRef = useLatestRef<TilingSplitResizeState | null>(resizeState);
  return {
    resizeState, setResizeState, configRef, expectedTileIds, expectedTileIdsRef, viewportSizeRef,
    pendingResizeRatioRef, resizeRafHandleRef, layoutIdleSettleHandleRef, isLayoutIdleSettleOwedRef,
    resizeStateRef,
  };
}
