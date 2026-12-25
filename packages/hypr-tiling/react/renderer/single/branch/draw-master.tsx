"use client";

import * as React from "react";
import {
  collectMasterSlots,
  footprintsByLeafId,
  resolveMasterParams,
  resolveMasterStackCssFootprints,
  resolveMasterStackFootprints,
  slotRepresentativeLeafId,
} from "../../../../engine/leaf-geometry";
import type { KeptOrderKey } from "../../../keep-order-keys";
import type { TilingLayoutNode, TilingSplitNode } from "../../../types";
import { cn } from "../../../cn";
import { LEAF_MOTION_OVERFLOW_CLASS } from "../../chrome-interaction-css";
import { weightOfMasterSlot } from "../../layout-places";
import { UNDRAWN_PLACE_ATTRIBUTE } from "../../pane-visibility";
import type { BranchInputs, BranchPlace } from "./branch-types";

/** Draws a master-stack: its flattened slots, each placed absolutely at its footprint. */
export function drawMaster(
  {
    config, paneIdentityMode, keptOrderKeys, mountedPoolTilesRef, isViewportMeasured, maximizePathIds,
    keptOrderPlaces, heldSlotLeafId, isLeafMotionOverflowWindow, setSplitContainerRef, renderBranch,
  }: BranchInputs,
  { paneEntries, containerWidthPx, containerHeightPx, restWidthPx, restHeightPx, isLiftedPane, lookup, hidden }: BranchPlace,
  node: TilingSplitNode,
): React.ReactElement {
  const masterSlots: ReadonlyArray<TilingLayoutNode> =
    collectMasterSlots(node);
  const masterParams = resolveMasterParams(node, masterSlots.length);
  const masterFootprints = footprintsByLeafId(
    resolveMasterStackFootprints(
      masterSlots,
      0,
      0,
      // At rest (on the way to a maximized pane, what it covers keeps
      // these sizes; the slot holding it is drawn over the whole box).
      restWidthPx,
      restHeightPx,
      config,
      masterParams,
    ),
  );
  // Not measured yet (server render, hydration): place the slots with
  // CSS calc() at the geometry the px footprints will have, so a
  // prerendered master layout paints right away and does not move once
  // measured. Measured: the px footprints, even for a box of 1 px or
  // less (a master inside a split with no room is laid out at 0).
  const masterCssFootprints = !isViewportMeasured
    ? resolveMasterStackCssFootprints(masterSlots, config, masterParams)
    : null;
  // Stable mode: keys that never make React move a slot (a slot holds a
  // pane, and React's own move reloads its iframes in every browser).
  // Slot mode keeps the slot ids: its panes render inside the slot, so a
  // new element would mount them again. It records them, so the first
  // stable keys are these. (Every node drawn here is in `displayLayout`,
  // so the id fallback is never taken. A slot with no footprint is drawn
  // as nothing yet keeps its key: the elements drawn stay in the
  // record's order, so React moves none.)
  const masterPlace: string = keptOrderPlaces.get(node.id) ?? `id:${node.id}`;
  const masterSlotIds: ReadonlyArray<string> = masterSlots.map(
    (slot: TilingLayoutNode): string => slot.id,
  );
  let slotKeys: ReadonlyArray<KeptOrderKey> | null = null;
  if (paneIdentityMode === "stable") {
    slotKeys = keptOrderKeys.keysFor(
      masterPlace,
      masterSlotIds,
      weightOfMasterSlot(
        masterSlots,
        mountedPoolTilesRef.current,
        // The held slot of a drag (its pane is drawn elsewhere)
        // weighs nothing.
        isLiftedPane ? null : heldSlotLeafId,
      ),
    );
  } else {
    keptOrderKeys.recordIds(masterPlace, masterSlotIds);
  }
  // Holding the maximized pane: its slot takes the whole box, the others
  // are hidden in their places (the same elements, so nothing moves).
  const isOnMaximizePath: boolean = !isLiftedPane && maximizePathIds.has(node.id);
  return (
    <section
      ref={(element: HTMLDivElement | null): void =>
        setSplitContainerRef(node.id, element)
      }
      data-hpt-master=""
      {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
      className={cn(
        "relative h-full max-h-full min-h-0 w-full min-w-0",
        isLeafMotionOverflowWindow
          ? "overflow-visible"
          : LEAF_MOTION_OVERFLOW_CLASS,
      )}
    >
      {masterSlots.map(
        (slot: TilingLayoutNode, slotIndex: number): React.ReactElement | null => {
          const slotFootprint = masterFootprints.get(
            slotRepresentativeLeafId(slot),
          );
          if (slotFootprint == null) {
            return null;
          }
          const slotCssFootprint = masterCssFootprints?.get(
            slotRepresentativeLeafId(slot),
          );
          const holdsMaximized: boolean = isOnMaximizePath && maximizePathIds.has(slot.id);
          const isCovered: boolean = isOnMaximizePath && !holdsMaximized;
          const restStyle: React.CSSProperties = slotCssFootprint ?? {
            left: slotFootprint.left,
            top: slotFootprint.top,
            width: slotFootprint.width,
            height: slotFootprint.height,
          };
          return (
            <div
              key={slotKeys?.[slotIndex]?.key ?? slot.id}
              data-hpt-master-slot=""
              className="absolute"
              style={
                holdsMaximized
                  ? { left: 0, top: 0, width: "100%", height: "100%" }
                  : isCovered
                    ? { ...restStyle, display: "none" }
                    : restStyle
              }
              {...(isCovered ? { [UNDRAWN_PLACE_ATTRIBUTE]: "" } : {})}
            >
              {isCovered && paneIdentityMode !== "stable"
                ? // Slot mode keeps nothing hidden: what a maximized
                  // pane covers is not drawn.
                  null
                : renderBranch(
                    paneEntries,
                    slot,
                    holdsMaximized ? containerWidthPx : slotFootprint.width,
                    holdsMaximized ? containerHeightPx : slotFootprint.height,
                    false,
                    lookup,
                    isCovered ? "undrawn" : hidden,
                    holdsMaximized ? { width: slotFootprint.width, height: slotFootprint.height } : null,
                  )}
            </div>
          );
        },
      )}
    </section>
  );
}
