import * as React from "react";
import type {
  TilingCommandMeasure,
  TilingCommandSize,
  TilingCommandState,
  TilingCommandStep,
  TilingWorkspaceCommandState,
} from "../../../../engine/command-router";
import { EMPTY_MULTI_SELECTION } from "../../../../engine/multi-selection";
import { TILING_DEFAULT_COLLAPSED_EXTENT_PX, type TilingFitToContent, type TilingLayoutNode } from "../../../types";
import { findPaneRoot, isFocusablePane, paneOfDocumentFocus } from "../../../pane-root";
import type { TilingWorkspaceCommandDispatchVia } from "../../inner-renderer-props";
import { type LatestRef, useLatestRef } from "../../../use-latest-ref";
import type { HeldAndMoving } from "../held/use-held-and-moving";
import type { FocusCommands } from "./use-focus-commands";
import type { IdleSettle } from "./use-idle-settle";

/** The state the command router reads, and how a routed step is applied. */
export interface CommandState {
  readonly resolvedCollapsedExtentPx: number;
  readonly cancelPaneSwitcher: () => void;
  readonly fitToContentRef: LatestRef<TilingFitToContent | undefined>;
  readonly paneWorkspaceIdRef: LatestRef<string>;
  readonly readCommandState: () => TilingCommandState;
  readonly applyCommandStep: (step: TilingCommandStep, via: TilingWorkspaceCommandDispatchVia) => void;
}

export function useCommandState(stage: HeldAndMoving & {
  readonly settle: IdleSettle;
  readonly focus: FocusCommands;
}): CommandState {
  const {
    props: {
      layout, config, fitToContent, defaultLayout, readWorkspaceCommandState, onWorkspaceStep,
      workspaceId: paneWorkspaceId,
    },
    host: { commitLayoutChange },
    gates: { commandGates },
    size: { tilesRef, isLayoutFolded },
    switches: { isMultiSelectGroupingEnabled },
    root: { rootRef },
    elements: { measurementPort },
    resize: { configRef, expectedTileIdsRef, viewportSizeRef },
    machine: { controller },
    maximize: { activeFocusedLeafId, activeMaximizedLeafId },
    settle: { armLayoutIdleSettle },
    focus: { setFocusedLeaf, clearMultiSelection, setMaximizedLeaf },
  } = stage;
  // The extent a collapsed pane keeps along its parent's axis: the router's
  // `toggle-collapse` and `set-collapsed` pin it (`collapsedExtentPx` in the
  // command state).
  const resolvedCollapsedExtentPx: number =
    config.collapsedExtentPx ?? TILING_DEFAULT_COLLAPSED_EXTENT_PX;

  const cancelPaneSwitcher = React.useCallback((): void => {
    controller.setSwitcher(null);
  }, [controller]);

  // Move DOM focus onto a pane element so the document listener's
  // focus-within engagement check keeps holding after keyboard focus nav (no
  // dependence on the pointer staying over the instance).
  const focusLeafElement = React.useCallback((leafId: string): void => {
    findPaneRoot(rootRef.current, leafId)?.focus({ preventScroll: true });
  }, [rootRef]);

  // --- The command router's state and effect step ---------------------------
  // The router (`routeTilingCommand`) is pure: this renderer hands it a
  // snapshot of its command state and applies the step it returns. The
  // snapshot reads what the router read before it was pure: the render's
  // gates, fold, layout, focus and drawn maximize; the controller's move mode
  // and focus history at call time; the stage size, config and expected tiles
  // from their refs; and the DOM through a lazy measure port (most commands
  // measure nothing). `canRun` asks the same router with the same snapshot.
  const commandMeasure: TilingCommandMeasure = React.useMemo(
    (): TilingCommandMeasure => ({
      paneSize: (leafId: string): TilingCommandSize | null => {
        // Root-scoped (as the focus and maximize paths are), so a pane drawn
        // outside the viewport subtree still resolves.
        const rect: DOMRect | null = measurementPort.measureLeafRect(leafId);
        if (rect == null) {
          return null;
        }
        // The LAYOUT size: mid-glide the box can be popping in (scaled), so
        // prefer the element's offset size, which no transform changes.
        const pane: HTMLElement | null = findPaneRoot(rootRef.current, leafId);
        return {
          width: Math.round(pane != null && pane.offsetWidth > 0 ? pane.offsetWidth : rect.width),
          height: Math.round(pane != null && pane.offsetHeight > 0 ? pane.offsetHeight : rect.height),
        };
      },
      // The viewport's committed size, in whole pixels: the size the notice compares, so an answer that reads it
      // never changes without a tell. Before the first measure: none (the router reads the stage).
      viewport: (): TilingCommandSize | null => {
        const size: { readonly width: number; readonly height: number } = viewportSizeRef.current;
        return size.width > 1 && size.height > 1 ? { width: size.width, height: size.height } : null;
      },
      paneFocusable: (leafId: string): boolean => isFocusablePane(findPaneRoot(rootRef.current, leafId)),
    }),
    [measurementPort, viewportSizeRef, rootRef],
  );
  const defaultLayoutRef = useLatestRef<TilingLayoutNode | undefined>(defaultLayout);
  const fitToContentRef = useLatestRef<TilingFitToContent | undefined>(fitToContent);
  const paneWorkspaceIdRef = useLatestRef<string>(paneWorkspaceId);
  // The router's snapshot, with the latest-ref fields passed in: a handler or
  // the handle reads them from the refs (the last commit), the document focus
  // and the live move mode; a render passes its own values (a render never
  // reads a latest ref or the document).
  const commandStateWith = React.useCallback(
    (
      latest: Pick<
        TilingCommandState,
        | "stage"
        | "config"
        | "expectedTileIds"
        | "tiles"
        | "workspaces"
        | "domFocusLeafId"
        | "moveMode"
        | "measure"
        | "multiSelection"
        | "defaultLayout"
      >,
    ): TilingCommandState => ({
      gates: commandGates,
      folded: isLayoutFolded,
      layout,
      focusedLeafId: activeFocusedLeafId,
      maximizedLeafId: activeMaximizedLeafId,
      focusHistory: controller.getFocusHistory(),
      collapsedExtentPx: resolvedCollapsedExtentPx,
      ...latest,
    }),
    [
      activeFocusedLeafId,
      activeMaximizedLeafId,
      commandGates,
      controller,
      isLayoutFolded,
      layout,
      resolvedCollapsedExtentPx,
    ],
  );
  const readCommandState = React.useCallback(
    (): TilingCommandState => {
      const workspaces: TilingWorkspaceCommandState | null = readWorkspaceCommandState?.() ?? null;
      return commandStateWith({
        defaultLayout: defaultLayoutRef.current,
        stage: viewportSizeRef.current,
        config: configRef.current,
        // Set mode: the tiles of the set this handler asked for.
        expectedTileIds: workspaces?.activeTileIds ?? expectedTileIdsRef.current,
        tiles: tilesRef.current,
        workspaces,
        domFocusLeafId: paneOfDocumentFocus(rootRef.current),
        moveMode: controller.getState().moveMode,
        measure: commandMeasure,
        // Read live, like move mode: a command that emptied the set is seen by the next one in the handler.
        multiSelection: isMultiSelectGroupingEnabled ? controller.getState().multiSelect : EMPTY_MULTI_SELECTION,
      });
    },
    [
      commandMeasure,
      commandStateWith,
      configRef,
      controller,
      defaultLayoutRef,
      expectedTileIdsRef,
      isMultiSelectGroupingEnabled,
      readWorkspaceCommandState,
      tilesRef,
      viewportSizeRef,
      rootRef,
    ],
  );
  // The effect step: the router's step applied in today's order (move mode,
  // layout, settle, focus, maximize, document focus); a workspace step goes to
  // the set-mode wrapper. Each field is a change: the router kept only those.
  const applyCommandStep = React.useCallback(
    (step: TilingCommandStep, via: TilingWorkspaceCommandDispatchVia): void => {
      if (step.moveMode !== undefined) {
        controller.setMoveMode(step.moveMode);
      }
      if (step.layout !== undefined) {
        commitLayoutChange(step.layout);
      }
      if (step.clearMultiSelection === true) {
        clearMultiSelection();
      }
      if (step.settle === true) {
        armLayoutIdleSettle();
      }
      if (step.focus !== undefined) {
        // Pushes the same history the step carries.
        setFocusedLeaf(step.focus.leafId);
      }
      if (step.maximizedLeafId !== undefined) {
        setMaximizedLeaf(step.maximizedLeafId);
      }
      if (step.domFocusLeafId !== undefined) {
        focusLeafElement(step.domFocusLeafId);
      }
      if (step.workspaces !== undefined) {
        onWorkspaceStep?.(step.workspaces, via);
      }
    },
    [
      armLayoutIdleSettle,
      clearMultiSelection,
      commitLayoutChange,
      controller,
      focusLeafElement,
      onWorkspaceStep,
      setFocusedLeaf,
      setMaximizedLeaf,
    ],
  );
  return {
    resolvedCollapsedExtentPx, cancelPaneSwitcher, fitToContentRef, paneWorkspaceIdRef, readCommandState,
    applyCommandStep,
  };
}
