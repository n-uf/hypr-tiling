import type { TilingRect } from "../../engine/leaf-geometry";
import { spineOpenOrder } from "../../engine/spine-open";
import { createDragHitSession } from "./drag-hit-session";
import type { DragHitInputs, DragHitSession } from "./drag-hit-types";

/**
 * The drag rebuilt by a park on the spine of `pane`: the same tree, subject, basis, preview, parts and rail offsets,
 * laid out with `pane` moved to the front of the lift's fold order, as a click on its segment would
 * ({@link spineOpenOrder}). Its hold starts afresh, once the pointer leaves `box` (the segment as painted when the open
 * fired): until then it settles ({@link DragSettle}). `inputs` gives what the hit reads besides (the zone geometry, the
 * still panes). Null where placement builds no drag.
 * @internal
 */
export function openSpineInDragHitSession(known: DragHitSession, inputs: DragHitInputs, pane: string, box: TilingRect | null): DragHitSession | null {
  return createDragHitSession(
    {
      ...inputs,
      layout: known.layout,
      config: known.config,
      tiles: known.tiles,
      width: known.width,
      height: known.height,
      basis: known.basis,
      preview: known.preview,
      foldOrder: spineOpenOrder(known.drag.lift.order, pane),
      railOffset: known.railOffset,
      carried: known.carried,
      opens: known.opens + 1,
      arrival: known.arrival,
      settle: box == null ? null : { key: pane, box },
    },
    known.sourceLeafId,
    known.subject,
    known.parts,
  );
}
