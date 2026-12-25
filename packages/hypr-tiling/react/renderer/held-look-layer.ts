/** The held look's geometry and its drawing on the lifted pane's look layer. */
import type { DragMachinePoint } from "../../engine/drag-machine";
import type { HeldLookFrame, HeldLookGeometry } from "../../engine/held-look";
import type { TilingRect } from "../../engine/leaf-geometry";

/** What the held look reads of a lift: the frame, the pane in it, the grab point, the title bar. */
export function heldLookGeometryOf(lift: {
  readonly layoutRect: TilingRect;
  readonly leafRect: TilingRect;
  readonly grab: DragMachinePoint;
  readonly titleBottom: number | null;
}): HeldLookGeometry {
  return {
    frame: { width: lift.layoutRect.width, height: lift.layoutRect.height },
    leafTop: lift.leafRect.y - lift.layoutRect.y,
    leafHeight: lift.leafRect.height,
    grab: lift.grab,
    titleBottom: lift.titleBottom,
  };
}

/** What was last written on the held look layer, so an unchanged look writes nothing. */
export interface HeldLookLayerWrite {
  layer: HTMLElement | null;
  transform: string;
  origin: string;
  opacity: string;
}

/**
 * Draw the held look's scale (about `origin`, the grab point in the layer's
 * px) and opacity on the lifted pane's look layer; the full look writes
 * nothing. Only what changed since `last` is written.
 */
export function writeHeldLookLayer(
  layer: HTMLElement | null,
  look: HeldLookFrame,
  originX: number,
  originY: number,
  last: HeldLookLayerWrite,
): void {
  if (layer == null) {
    return;
  }
  if (last.layer !== layer) {
    last.layer = layer;
    last.transform = "";
    last.origin = "";
    last.opacity = "";
  }
  const transform: string = look.scale === 1 ? "" : `scale(${look.scale})`;
  const origin: string =
    look.scale === 1 ? "" : `${Math.round(originX * 100) / 100}px ${Math.round(originY * 100) / 100}px`;
  const opacity: string = look.opacity === 1 ? "" : String(look.opacity);
  if (origin !== last.origin) {
    last.origin = origin;
    if (origin === "") {
      layer.style.removeProperty("transform-origin");
    } else {
      layer.style.transformOrigin = origin;
    }
  }
  if (transform !== last.transform) {
    last.transform = transform;
    if (transform === "") {
      layer.style.removeProperty("transform");
    } else {
      layer.style.transform = transform;
    }
  }
  if (opacity !== last.opacity) {
    last.opacity = opacity;
    if (opacity === "") {
      layer.style.removeProperty("opacity");
    } else {
      layer.style.opacity = opacity;
    }
  }
}
