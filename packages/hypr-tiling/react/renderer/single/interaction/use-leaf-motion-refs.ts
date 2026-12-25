import * as React from "react";
import type { LeafMotion } from "../../../../engine/leaf-motion";
import type { TilingLayoutNode } from "../../../types";
import type { LeafFrameGeometry } from "../../../leaf-motion-dom";
import { EMPTY_IDS } from "../../pane-visibility";
import { type LatestRef, useLatestRef } from "../../../use-latest-ref";
import type { RendererBase } from "../base/use-renderer-base";

/** What the leaf motion keeps between commits. */
export interface LeafMotionRefs {
  readonly leafWrappersRef: React.RefObject<Map<string, HTMLElement>>;
  readonly leafMotionRef: React.RefObject<LeafMotion | null>;
  readonly leafMotionFrameRef: React.RefObject<LeafFrameGeometry | null>;
  readonly layoutTileIdsRef: React.RefObject<{ readonly layout: TilingLayoutNode | null; readonly ids: ReadonlySet<string> }>;
  readonly leafMotionSnapRef: LatestRef<boolean>;
}

export function useLeafMotionRefs(stage: RendererBase): LeafMotionRefs {
  const {
    props: { dragAnimationEnabled },
  } = stage;
  // Leaf motion (engine/leaf-motion.ts): one settle per leaf on the shared
  // frame loop. Every commit collects the leaf wrappers (`[data-hpt-leaf]`)
  // under the viewport, reads their LAYOUT rects and hands them over as
  // targets (the layout effect after the seat measurement); each frame draws
  // them (leaf-motion-dom.ts). Motion is keyed by TILE id (the window a user
  // sees; a swap trades tiles between leaf nodes). `leafWrappersRef` maps tile
  // id → wrapper as of
  // the last commit, for the per-frame writes.
  const leafWrappersRef = React.useRef<Map<string, HTMLElement>>(
    new Map<string, HTMLElement>(),
  );
  const leafMotionRef = React.useRef<LeafMotion | null>(null);
  // The leaves' container at the last sync, its place and size in the root and
  // the root's size: a renderer the host resized snaps, a container that moved
  // in it carries the leaves (`leafFrameChange`).
  const leafMotionFrameRef = React.useRef<LeafFrameGeometry | null>(null);
  // Every pane (tile id) the drawn layout held at the last sync, drawn or not
  // (behind a maximized pane, an inactive tab): only a pane not in it opened.
  // Read again only when the drawn layout is a new tree, not on every commit.
  const layoutTileIdsRef = React.useRef<{
    readonly layout: TilingLayoutNode | null;
    readonly ids: ReadonlySet<string>;
  }>({ layout: null, ids: EMPTY_IDS });
  // Read by the leaf motion on every new target (snap instead of glide).
  const leafMotionSnapRef = useLatestRef<boolean>(!dragAnimationEnabled);
  return { leafWrappersRef, leafMotionRef, leafMotionFrameRef, layoutTileIdsRef, leafMotionSnapRef };
}
