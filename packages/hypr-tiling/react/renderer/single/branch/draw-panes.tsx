"use client";

import * as React from "react";
import { prefersReducedMotion as readPrefersReducedMotion } from "@n-uf/motion/browser";
import { FoldFlipCapture } from "../../../fold-flip-capture";
import { findLeafById } from "../../../../engine/state";
import type { TilingLeafNode } from "../../../types";
import type { StablePaneEntry } from "../../pane-identity";
import { RAISED_PANE_Z_INDEX } from "../../stacking";
import type { RendererInput } from "../input/use-renderer-input";
import type { BranchRenderer } from "./use-render-branch";

/** Draws the tree, then the lifted pane: each pane drawn adds its entry for the pool. */
export interface DrawnPanes {
  readonly showProjectedLandingOverlays: boolean;
  readonly drawnPaneEntries: Map<string, StablePaneEntry>;
  readonly treeElement: React.ReactElement;
  readonly liftedSourceLeaf: TilingLeafNode | null;
  readonly liftedElement: React.ReactElement | null;
}

export function drawPanes(stage: RendererInput & {
  readonly branch: BranchRenderer;
}): DrawnPanes {
  const {
    props: { layout, showDropPreviewOverlays },
    requests: { unpaintedArrival },
    size: { viewportSize },
    switches: { liveDragModeEnabled },
    elements: { splitContainerRefs },
    activity: { dragSourceLeafId, dragSubjectGroup },
    live: { isPaneHeld, displayLayout },
    display: { displayFoldPlan, displayFoldLookup, maximizeRestFoldLookup },
    lift: { liftGeometry },
    held: { resolvedHeldLook, heldLookLayerRef },
    layer: { liftedLayerRef },
    branch: { renderBranch },
  } = stage;
  // In live mode the displayed tree is the held place's `after(place).tree` (the
  // destination physically reflows to the post-drop result); otherwise the prop
  // layout. The projected landing overlays (S' / T' / successor) are the
  // PREVIEW-mode rendering of the pending result — in live mode the real reflow +
  // the held pane and its drop preview replace them entirely, so they are suppressed (no
  // projection-vs-reflow double-preview). This is the render gate that guarantees
  // zero projection/landing-shadow in live mode.
  const showProjectedLandingOverlays: boolean =
    showDropPreviewOverlays && !liveDragModeEnabled;

  // Tree pass FIRST (it collects the stable-mode pane entries), pool pass
  // second. The entries map is this render's own, so a StrictMode double
  // render or a render React discards never leaks tiles into the pool.
  const drawnPaneEntries: Map<string, StablePaneEntry> = new Map<string, StablePaneEntry>();
  // The fold flip slides the pane that folds out and the one that opens in
  // (`FoldFlipCapture`); it must wrap the tree to capture before the commit.
  // The tree is always rendered, in the same element. A maximized pane is
  // drawn in its own place over the whole box (`maximizePathIds`): what it
  // covers is hidden by display, so no pane moves, the maximized one included.
  const treeElement: React.ReactElement = (
    <FoldFlipCapture
      plan={displayFoldPlan}
      sectionOf={(splitId: string): HTMLElement | undefined =>
        splitContainerRefs.current.get(splitId)
      }
      // Before a switched-to workspace's first paint the flip slides nothing.
      reducedMotion={(): boolean => unpaintedArrival.isOpen() || readPrefersReducedMotion()()}
    >
      <div data-hpt-tree="" style={{ display: "contents" }}>
        {renderBranch(
          drawnPaneEntries,
          displayLayout,
          viewportSize.width,
          viewportSize.height,
          false,
          maximizeRestFoldLookup ?? displayFoldLookup,
          "shown",
        )}
      </div>
    </FoldFlipCapture>
  );
  // The lifted pane: the REAL pane (same render path; the same mount when
  // `paneIdentity` is "stable"), out of the tree, in a fixed layer laid out
  // where it was picked up at its lift size (left / top written by
  // `placeLiftedLayer`); the leaf motion draws it where the pointer holds it.
  const liftedSourceLeaf: TilingLeafNode | null =
    isPaneHeld && dragSourceLeafId != null && liftGeometry != null
      ? findLeafById(layout, dragSourceLeafId)
      : null;
  const liftedElement: React.ReactElement | null =
    liftedSourceLeaf != null && liftGeometry != null ? (
      <div
        ref={liftedLayerRef}
        className="pointer-events-none fixed flex"
        data-hpt-lifted=""
        style={{
          pointerEvents: "none",
          position: "fixed",
          display: "flex",
          width: liftGeometry.layoutRect.width,
          height: liftGeometry.layoutRect.height,
          zIndex: RAISED_PANE_Z_INDEX,
        }}
      >
        {/* The held look's scale and fade are written here (`writeHeldLookLayer`). */}
        <div
          ref={heldLookLayerRef}
          data-hpt-lifted-inner=""
          className="flex h-full w-full"
          style={{ display: "flex", width: "100%", height: "100%" }}
          data-hpt-held-look={resolvedHeldLook ?? undefined}
        >
          {renderBranch(
            drawnPaneEntries,
            // A dragged group is lifted whole: it renders as a group (strip and
            // active pane), the same members, order and active tab.
            dragSubjectGroup != null
              ? { ...dragSubjectGroup, sizing: undefined }
              : { ...liftedSourceLeaf, sizing: undefined },
            liftGeometry.layoutRect.width,
            liftGeometry.layoutRect.height,
            true,
          )}
        </div>
      </div>
    ) : null;
  return { showProjectedLandingOverlays, drawnPaneEntries, treeElement, liftedSourceLeaf, liftedElement };
}
