import * as React from "react";
import type { DrawnLayout } from "../drawn/use-drawn-layout";

/** Measures the container, and registers the split and tab strip elements. */
export interface ViewportMeasure {
  readonly setSplitContainerRef: (splitId: string, element: HTMLDivElement | null) => void;
  readonly setGroupTabStripRef: (groupId: string, element: HTMLDivElement | null) => void;
}

export function useViewportMeasure(stage: DrawnLayout): ViewportMeasure {
  const {
    size: { setViewportSize, measuredSizeRef, setIsContainerMeasured },
    elements: { viewportRef, splitContainerRefs, groupTabStripRefs },
  } = stage;
  // A layout effect: the container is measured before the first paint, so that
  // paint draws the layout at its real size, and a fit asked for by then is in it.
  React.useLayoutEffect((): (() => void) | void => {
    const viewportElement: HTMLDivElement | null = viewportRef.current;
    if (viewportElement == null) {
      return;
    }

    const updateViewportSize = (): void => {
      const nextWidth: number = viewportElement.clientWidth;
      const nextHeight: number = viewportElement.clientHeight;
      measuredSizeRef.current = { width: nextWidth, height: nextHeight };
      setIsContainerMeasured(nextWidth > 0 && nextHeight > 0);
      setViewportSize(
        (previous: {
          width: number;
          height: number;
        }): { width: number; height: number } => {
          if (previous.width === nextWidth && previous.height === nextHeight) {
            return previous;
          }
          return {
            width: nextWidth,
            height: nextHeight,
          };
        },
      );
    };

    updateViewportSize();
    const resizeObserver: ResizeObserver = new ResizeObserver((): void => {
      updateViewportSize();
    });
    resizeObserver.observe(viewportElement);
    window.addEventListener("resize", updateViewportSize);

    return (): void => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", updateViewportSize);
    };
  }, [measuredSizeRef, setIsContainerMeasured, setViewportSize, viewportRef]);

  const setSplitContainerRef = React.useCallback(
    (splitId: string, element: HTMLDivElement | null): void => {
      if (element == null) {
        splitContainerRefs.current.delete(splitId);
        return;
      }
      splitContainerRefs.current.set(splitId, element);
    },
    [splitContainerRefs],
  );

  const setGroupTabStripRef = React.useCallback(
    (groupId: string, element: HTMLDivElement | null): void => {
      if (element == null) {
        groupTabStripRefs.current.delete(groupId);
        return;
      }
      groupTabStripRefs.current.set(groupId, element);
    },
    [groupTabStripRefs],
  );
  return { setSplitContainerRef, setGroupTabStripRef };
}
