"use client";

import * as React from "react";
import type { TilingMovePlacement } from "../types";

/**
 * Minimal affordance for keyboard MOVE MODE (the accessible drag analog). The
 * source pane gets an amber ring + a "moving" instruction badge; the pending
 * destination gets a cyan ring, an edge bar on the side the source will land
 * on, and an "insert <edge>" label. Pointer-inert (keyboard-driven).
 */
export function MovePaneAffordance({
  isMoveSource,
  moveTargetPlacement,
}: {
  isMoveSource: boolean;
  moveTargetPlacement: TilingMovePlacement | null;
}): React.ReactElement {
  return (
    <div className="hpt-move" aria-hidden data-hpt-leaf-affordance="">
      {isMoveSource ? (
        <div className="hpt-move-source">
          <span className="hpt-move-badge">
            moving · arrows aim · enter commit · esc cancel
          </span>
        </div>
      ) : null}
      {moveTargetPlacement != null ? (
        <div className="hpt-move-target">
          <div className="hpt-move-bar" data-hpt-edge={moveTargetPlacement} />
          <span className="hpt-move-badge">
            insert {moveTargetPlacement}
          </span>
        </div>
      ) : null}
    </div>
  );
}
