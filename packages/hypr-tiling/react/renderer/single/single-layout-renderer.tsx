"use client";

import * as React from "react";
import { PaneScrollKeeper } from "../../pane-scroll-keeper";
import { HiddenFocusKeeper } from "../../hidden-focus-keeper";
import type { TilingCommandHandle } from "../../types";
import { ServerStyles } from "../../mounted-styles";
import { themeJoin, themeRootAttributes, themeRootStyle, TilingThemeProvider } from "../../theme";
import { chromeSheets } from "../chrome-styles";
import { DragCursorOverlay } from "../drag-cursor-overlay";
import type { TilingSingleLayoutRendererProps } from "../inner-renderer-props";
import { OverlayPortalContainerContext } from "../overlay-portal";
import { PaneSwitcherOverlay } from "../pane-switcher-overlay";
import { ProjectedLandingOverlays } from "../projected-landing-overlays";
import { StablePanePool } from "../stable-pane-pool";
import { TransitionStageOf } from "../transition-stage-of";
import { resolveRendererProps } from "./base/renderer-props";
import { type RendererBase, useRendererBase } from "./base/use-renderer-base";
import { type RenderedPanes, useRenderedPanes } from "./branch/use-rendered-panes";
import { type RendererCommands, useRendererCommands } from "./commands/use-renderer-commands";
import { type DrawnLayout, useDrawnLayout } from "./drawn/use-drawn-layout";
import { type HeldAndMoving, useHeldAndMoving } from "./held/use-held-and-moving";
import { type RendererInput, useRendererInput } from "./input/use-renderer-input";
import { type InteractionState, useInteractionState } from "./interaction/use-interaction-state";
import { DropIndicator, SwapWash } from "./layers/drag-marks";
import { BottomBar, TopBars } from "./layers/pane-bars";
import { PaneShortStatus } from "./layers/pane-short-status";

/**
 * The dynamic tiling renderer: a controlled React component that projects a
 * {@link TilingLayoutNode} tree to pixels and drives drag/drop, resize, group,
 * maximize, and keyboard interaction. The library's single entry component.
 *
 * @remarks
 * `TilingRenderer` is CONTROLLED: hold the layout tree in state and apply every
 * edit it reports via `onLayoutChange`. Supply the tiles it references through
 * `tiles`, geometry through `config`, and tune behavior through the single
 * `interaction` prop ({@link TilingInteractionCapabilities}). It forwards a
 * {@link TilingCommandHandle} via `ref` so you can dispatch commands
 * imperatively. All state (focus, maximize, theme, accent) can be left
 * uncontrolled or lifted via the matching `on*Change` callback.
 *
 * The renderer emits real semantic DOM (not canvas), so tiled content stays
 * crawlable and prerenderable.
 *
 * @example
 * ```tsx
 * import { TilingRenderer, DEFAULT_TILING_LAYOUT_CONFIG } from "@n-uf/hypr-tiling";
 * import type { TilingLayoutNode, TilingTile } from "@n-uf/hypr-tiling";
 * import { useState } from "react";
 *
 * const tiles: TilingTile[] = [
 *   { id: "a", title: "editor", content: <Editor /> },
 *   { id: "b", title: "preview", content: <Preview /> },
 * ];
 * const initial: TilingLayoutNode = {
 *   kind: "split", id: "root", axis: "horizontal", ratio: 0.5,
 *   first: { kind: "leaf", id: "l", tileId: "a" },
 *   second: { kind: "leaf", id: "r", tileId: "b" },
 * };
 *
 * export function Workspace() {
 *   const [layout, setLayout] = useState(initial);
 *   return (
 *     <TilingRenderer
 *       layout={layout}
 *       tiles={tiles}
 *       config={DEFAULT_TILING_LAYOUT_CONFIG}
 *       onLayoutChange={setLayout}
 *     />
 *   );
 * }
 * ```
 *
 * @see {@link TilingRendererProps}
 * @see {@link TilingInteractionCapabilities}
 * @see {@link TilingCommandHandle}
 */
export const TilingRendererComponent: React.ForwardRefExoticComponent<
  TilingSingleLayoutRendererProps & React.RefAttributes<TilingCommandHandle>
> = React.forwardRef<
  TilingCommandHandle,
  TilingSingleLayoutRendererProps
>(function TilingRenderer(
  props: TilingSingleLayoutRendererProps,
  ref: React.ForwardedRef<TilingCommandHandle>,
): React.ReactElement {
  const base: RendererBase = useRendererBase({ props: resolveRendererProps(props), ref });
  const interaction: InteractionState = useInteractionState(base);
  const drawnLayout: DrawnLayout = useDrawnLayout(interaction);
  const held: HeldAndMoving = useHeldAndMoving(drawnLayout);
  const commands: RendererCommands = useRendererCommands(held);
  const input: RendererInput = useRendererInput(commands);
  const state: RenderedPanes = useRenderedPanes(input);
  const {
    props: {
      className, renderTile, observabilityColors, observabilityColorEnables, chromeFocusOutline, injectStyles,
      showDropIntentDebug, overlayPortalContainer, rootStyle, workspaceTransition,
    },
    requests: { frameLoop },
    look: { theme },
    identity: { onStablePanePlaced, paneIdentityMode },
    stable: { stablePaneSlotRegistryRef, stablePanePoolRef, stablePaneRelocatedRef, registerStablePaneWrapper },
    gates: { projectedOverlayBackgroundAlphaSafe },
    switches: { showSwitcherOverlay },
    root: { rootRef, assignRootElement, isPointerWithinRootRef },
    elements: { viewportRef },
    resize: { resizeState },
    machine: { controller, dragState },
    activity: { dragSubjectGroup, isDragGestureActive },
    slices: { paneSwitcherState },
    maximize: { activeMaximizedLeafId },
    tabs: { paneTabs },
    live: { dragHeldLabel, displayLayout },
    display: { displayFoldPlan },
    cursor: { dragPointer, dragCursorEnabled, prefersReducedMotion, dragCursorPresentation, isCustomCursorActive },
    telemetry: { projectedLandingOverlays },
    dispatch: { activatePaneTab },
    keeper: { foldWheelSwipe, commitFocus },
    drawn: { showProjectedLandingOverlays, treeElement, liftedSourceLeaf, liftedElement },
    panes: { stablePaneEntries, stablePanePoolOrder },
  } = state;
  return (
    <OverlayPortalContainerContext.Provider value={overlayPortalContainer}>
    <TilingThemeProvider theme={theme}>
      <div
        ref={assignRootElement}
        tabIndex={-1}
        {...themeRootAttributes(theme)}
        // A trackpad swipe past a fold never reaches the browser's own back
        // and forward swipe, as with the workspace's wheel swipe.
        style={themeRootStyle(theme, foldWheelSwipe ? { ...rootStyle, overscrollBehaviorX: "contain" } : rootStyle)}
        className={themeJoin(theme)(
          "hpt-root",
          theme.root.container,
          // Suppress native text selection across panes for the whole drag
          // gesture (`select-none` emits both `-webkit-user-select` and
          // `user-select: none`); the rule cascades to every pane body. Dropped
          // when the FSM is `idle`, so panes are normally selectable at rest.
          // A divider resize is a drag too: a finger sliding over the panes
          // must not start or extend a selection (iOS shows its handles across
          // both panes otherwise).
          isDragGestureActive || resizeState != null ? "select-none" : "",
          // Hide the OS cursor while the custom drag cursor (tier "c") is rendered;
          // `DragCursorOverlay` paints the pointer affordance instead.
          isCustomCursorActive ? "cursor-none" : "",
          className,
        )}
        onPointerEnter={(): void => {
          isPointerWithinRootRef.current = true;
        }}
        onPointerLeave={(): void => {
          isPointerWithinRootRef.current = false;
        }}
      >
        <ServerStyles sheets={chromeSheets(chromeFocusOutline)} injectStyles={injectStyles} />
        <TopBars state={state} />
        <div
          ref={viewportRef}
          data-hpt-viewport=""
          // The place the drag's hit holds now (home, a place, or nothing): for
          // checks and devtools, the same value the frame draws.
          data-hpt-drag-held={dragHeldLabel}
          className={theme.root.viewport}
          // While dragging, the reflowing candidate-tree layer is made inert so
          // native hit-testing / `elementFromPoint` can NEVER re-target to a pane
          // that just slid under the cursor (belt-and-suspenders with the root's
          // pointer capture). The captured pointer routes to `rootRef` (the
          // ancestor), not via descendant hit-testing, so input is unaffected; the
          // lifted pane, the drop indicator and the cursor are
          // `pointer-events-none` too. Restored the instant the FSM leaves `dragging`.
          style={
            dragState.phase === "dragging"
              ? { pointerEvents: "none" }
              : undefined
          }
        >
          {workspaceTransition != null ? (
            // The set-mode wrapper asked for a switch transition. The
            // stage wraps the tree INSIDE the viewport so the frozen outgoing
            // clone and the incoming tree share the viewport's box; the
            // wrapper drives `begin` / `scrub` / `finish` through `stageRef`.
            // Mounted only when the resolved capability is not `"none"` —
            // otherwise the tree is the viewport's direct child exactly as
            // before.
            <TransitionStageOf bridge={workspaceTransition} viewportRef={viewportRef}>
              {treeElement}
            </TransitionStageOf>
          ) : (
            treeElement
          )}
          {showProjectedLandingOverlays ? (
            <ProjectedLandingOverlays
              overlays={projectedLandingOverlays}
              showLabels={showDropIntentDebug}
              observabilityColors={observabilityColors}
              observabilityColorEnables={observabilityColorEnables}
              projectedOverlayBackgroundAlpha={
                projectedOverlayBackgroundAlphaSafe
              }
            />
          ) : null}
          <DropIndicator state={state} />
          {liftedElement}
          <SwapWash state={state} />
          {dragCursorEnabled ? (
            <DragCursorOverlay
              frames={frameLoop}
              pointer={dragPointer}
              presentation={dragCursorPresentation}
              prefersReducedMotion={prefersReducedMotion}
              injectStyles={injectStyles}
            />
          ) : null}
          {showSwitcherOverlay &&
          paneSwitcherState != null &&
          paneTabs.length > 0 ? (
            <PaneSwitcherOverlay
              tabs={paneTabs}
              selectedLeafId={paneSwitcherState.selectedLeafId}
              onSelect={(leafId: string): void => {
                controller.setSwitcher(null);
                activatePaneTab(leafId);
              }}
            />
          ) : null}
          <PaneShortStatus state={state} />
        </div>
        <BottomBar state={state} />
        {paneIdentityMode === "stable" ? (
          // AFTER the viewport (a later sibling): React runs layout work in tree
          // order, so every slot's callback ref has registered before a pane
          // host's relocation effect runs; and INSIDE the root so root-level
          // pointer enter/leave (fiber-tree based) still sees relocated panes.
          <StablePanePool
            entries={stablePaneEntries}
            order={stablePanePoolOrder}
            poolRef={stablePanePoolRef}
            slotRegistry={stablePaneSlotRegistryRef}
            relocatedRef={stablePaneRelocatedRef}
            renderTile={renderTile}
            onPlaced={onStablePanePlaced}
            registerWrapper={registerStablePaneWrapper}
          />
        ) : null}
        {paneIdentityMode === "stable" ? (
          // After the pool: its relocation effects (and the panes' own layout
          // effects) have run when this writes back the scroll offsets a move
          // reset; it reads them before the commit's first DOM op.
          <PaneScrollKeeper
            rootRef={rootRef}
            relocatedRef={stablePaneRelocatedRef}
            moveKey={[
              displayLayout,
              displayFoldPlan,
              activeMaximizedLeafId,
              liftedSourceLeaf?.id ?? null,
              dragSubjectGroup?.id ?? null,
            ]}
          />
        ) : null}
        {/* Last: after every placement of the commit, focus is never left in a hidden pane. */}
        <HiddenFocusKeeper rootRef={rootRef} onCommit={commitFocus} />
      </div>
    </TilingThemeProvider>
    </OverlayPortalContainerContext.Provider>
  );
});
