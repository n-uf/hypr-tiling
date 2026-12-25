import * as React from "react";
import type { MeasurementPort } from "../../../../engine/measurement-port";
import { createDomMeasurementPort } from "../../../dom-measurement-port";
import type { RendererRoot } from "./use-renderer-root";

/** The elements the renderer measures, and the port it measures them through. */
export interface RendererElements {
  readonly viewportRef: React.RefObject<HTMLDivElement | null>;
  readonly splitContainerRefs: React.RefObject<Map<string, HTMLDivElement>>;
  readonly groupTabStripRefs: React.RefObject<Map<string, HTMLDivElement>>;
  readonly groupDropTargetRefFor: (leafId: string) => React.RefCallback<HTMLElement | null>;
  readonly measurementPort: MeasurementPort;
}

export function useRendererElements(stage: {
  readonly root: RendererRoot;
}): RendererElements {
  const {
    root: { rootRef },
  } = stage;
  const viewportRef = React.useRef<HTMLDivElement | null>(null);
  const splitContainerRefs = React.useRef<Map<string, HTMLDivElement>>(
    new Map(),
  );
  const groupTabStripRefs = React.useRef<Map<string, HTMLDivElement>>(
    new Map(),
  );
  const groupDropTargetElementsRef = React.useRef<Map<string, Set<HTMLElement>>>(
    new Map(),
  );
  const groupDropTargetCallbacksRef = React.useRef<
    Map<string, React.RefCallback<HTMLElement | null>>
  >(new Map());
  const groupDropTargetRefFor = React.useCallback(
    (leafId: string): React.RefCallback<HTMLElement | null> => {
      const cached: React.RefCallback<HTMLElement | null> | undefined =
        groupDropTargetCallbacksRef.current.get(leafId);
      if (cached != null) {
        return cached;
      }
      const callback: React.RefCallback<HTMLElement | null> = (
        element: HTMLElement | null,
      ): void => {
        const registered: Map<string, Set<HTMLElement>> =
          groupDropTargetElementsRef.current;
        if (element == null) {
          const elements: Set<HTMLElement> | undefined = registered.get(leafId);
          if (elements == null) {
            return;
          }
          for (const current of elements) {
            if (!current.isConnected) {
              elements.delete(current);
            }
          }
          if (elements.size === 0) {
            registered.delete(leafId);
          }
          return;
        }
        const elements: Set<HTMLElement> =
          registered.get(leafId) ?? new Set<HTMLElement>();
        elements.add(element);
        registered.set(leafId, elements);
      };
      groupDropTargetCallbacksRef.current.set(leafId, callback);
      return callback;
    },
    [],
  );
  // DOM-geometry host port. Reads through the stable `rootRef` / `viewportRef` /
  // `groupTabStripRefs`, so the pointer-target resolution runs
  // against a single injectable measurement seam (unit-testable with synthetic
  // rects) rather than scattered inline `getBoundingClientRect()` reads.
  const measurementPort: MeasurementPort = React.useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs -- a port passed on, not read: it reads the refs only when a handler measures
      createDomMeasurementPort({
        rootRef,
        viewportRef,
        groupTabStripRefs,
        groupDropTargetRefs: groupDropTargetElementsRef,
      }),
    [rootRef, viewportRef, groupTabStripRefs, groupDropTargetElementsRef],
  );
  return { viewportRef, splitContainerRefs, groupTabStripRefs, groupDropTargetRefFor, measurementPort };
}
