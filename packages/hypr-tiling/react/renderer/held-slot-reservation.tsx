"use client";

import * as React from "react";
import type { TilingObservabilityColorConfig, TilingObservabilityColorEnableConfig } from "../types";
import { rgbaFromHex } from "./colors";

/**
 * The place a lifted pane keeps in the tree while the pointer holds it
 * elsewhere (indicator mode with `dragPreviewMakesRoom`: the others make room
 * around it). Empty and unpainted: the drop indicator marks it, and the pane
 * itself is drawn only once, where it is held. With the observability
 * `dragSourceBorderEnabled` layer on it gets a faint debug tint.
 */
export function HeldSlotReservation({
  observabilityColors,
  observabilityColorEnables,
}: {
  observabilityColors: TilingObservabilityColorConfig;
  observabilityColorEnables: TilingObservabilityColorEnableConfig;
}): React.ReactElement {
  return (
    <div
      className="h-full min-h-0 w-full min-w-0"
      style={
        observabilityColorEnables.dragSourceBorderEnabled
          ? {
              backgroundColor: rgbaFromHex(
                observabilityColors.dragSourceBorderColorHex,
                0.06,
                [240, 171, 252],
              ),
            }
          : undefined
      }
      data-drag-held-slot=""
      aria-hidden
    />
  );
}
