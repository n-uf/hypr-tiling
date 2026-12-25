import * as React from "react";
import { type FrozenTileSizingMap, tileSizingEntryForLayout } from "../../../../engine/least-size";
import { resolveFoldLayout } from "../../../../engine/fold-layout";
import type { TilingTile } from "../../../types";
import { type LatestRef, useLatestRef } from "../../../use-latest-ref";
import type { RendererInputs } from "./renderer-props";

/** The container's size, the panes' own sizing, and whether the layout folds at that size. */
export interface MeasuredSize {
  readonly viewportSize: { width: number; height: number };
  readonly setViewportSize: React.Dispatch<React.SetStateAction<{ width: number; height: number }>>;
  readonly measuredSizeRef: React.RefObject<{ readonly width: number; readonly height: number }>;
  readonly setIsContainerMeasured: React.Dispatch<React.SetStateAction<boolean>>;
  readonly isContainerMeasuredRef: LatestRef<boolean>;
  readonly isViewportMeasured: boolean;
  readonly tileSizingKey: string;
  readonly activeTileSizing: FrozenTileSizingMap | undefined;
  readonly activeTileSizingRef: LatestRef<FrozenTileSizingMap | undefined>;
  readonly tilesRef: LatestRef<ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>>;
  readonly isLayoutFolded: boolean;
}

export function useMeasuredSize(stage: RendererInputs): MeasuredSize {
  const {
    props: { layout, tiles, config, assumedSize },
  } = stage;
  // PER-PANE static drag gate. `isRearrangeEnabled`
  // is the capability master switch (for touch see
  // `isTouchRearrangeEnabled` below) — it is no longer ANDed with a
  // whole-tree static flag. The static geometry is handled per-leaf instead:
  // `collectLeafFootprints` is static-aware (a pinned static pane gets its exact
  // extent, the flexible sibling fills), and `rearrangeGatedLeafIds` marks the
  // leaves that are NOT drag participants: the statically sized panes alone.
  // Every other pane stays fully rearrangeable.
  // Until the container is measured (server render, hydration) the size is the
  // host's `assumedSize`, so a prerendered page can paint folded; the server
  // and the hydrating client start from the same one.
  const [viewportSize, setViewportSize] = React.useState<{
    width: number;
    height: number;
  }>((): { width: number; height: number } =>
    assumedSize != null && assumedSize.width > 1 && assumedSize.height > 1
      ? { width: assumedSize.width, height: assumedSize.height }
      : { width: 0, height: 0 },
  );
  // What the container really measured last, apart from the size drawn with: an `assumedSize` never counts, and a
  // fit reads only this. The state is set by the first measure with room, in a commit of its own before paint, so
  // a waiting fit asks the panes for their size once they are on the page.
  const measuredSizeRef = React.useRef<{ readonly width: number; readonly height: number }>({ width: 0, height: 0 });
  const [isContainerMeasured, setIsContainerMeasured] = React.useState<boolean>(false);
  const isContainerMeasuredRef = useLatestRef<boolean>(isContainerMeasured);
  // Whether the container has a size yet (measured, or the host's assumed
  // one): before it does every split is drawn by its stored ratio alone.
  const isViewportMeasured: boolean =
    viewportSize.width > 1 && viewportSize.height > 1;
  // Canonical active-layout fingerprint and value-stabilized normalized map
  // for live per-tile `minBBoxPx` and `maxBBoxPx`. Fresh equal `tiles`
  // containers, unrelated tile fields, non-positive/non-finite flips, and
  // inactive-workspace tiles all produce the exact same `tileSizingKey` and
  // keep `activeTileSizing` stable.
  const activeTileSizingEntry = tileSizingEntryForLayout(layout, tiles);
  const tileSizingKey: string = activeTileSizingEntry.key;
  const activeTileSizing: FrozenTileSizingMap | undefined = React.useMemo(
    (): FrozenTileSizingMap | undefined => activeTileSizingEntry.map,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on canonical active-layout value key so fresh equal tiles keep identity
    [tileSizingKey],
  );
  const activeTileSizingRef = useLatestRef<FrozenTileSizingMap | undefined>(activeTileSizing);
  const tilesRef = useLatestRef<ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>>(tiles);
  // Whether the layout folds at this size (`config.fold`). Which splits fold
  // doesn't depend on focus, so this asks with none. A drag reads the folded
  // layout as drawn (placement's `tilingDrag` with the same fold), so a pane
  // drawn open is picked up while anything is folded: by a mouse or a pen as
  // ever, by a touch only when it is held (a sideways touch travel before that
  // is the fold swipe's own gesture). The keyboard moves are not (the command
  // router refuses them while folded).
  const isLayoutFolded: boolean = React.useMemo(
    (): boolean =>
      Boolean(config.fold) &&
      viewportSize.width > 1 &&
      viewportSize.height > 1 &&
      resolveFoldLayout(
        layout,
        { x: 0, y: 0, width: viewportSize.width, height: viewportSize.height },
        config,
        null,
        [],
        activeTileSizing,
      ).folds.length > 0,
    [activeTileSizing, config, layout, viewportSize.height, viewportSize.width],
  );
  return {
    viewportSize, setViewportSize, measuredSizeRef, setIsContainerMeasured, isContainerMeasuredRef,
    isViewportMeasured, tileSizingKey, activeTileSizing, activeTileSizingRef, tilesRef, isLayoutFolded,
  };
}
