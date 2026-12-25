import * as React from "react";

/** The element behind `elementRef` as state: a render follows when another node takes its place. */
export function useRefElement(elementRef: React.RefObject<HTMLElement | null>): HTMLElement | null {
  const [element, setElement] = React.useState<HTMLElement | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs after every commit to notice a new node behind the ref; the update is guarded
  React.useLayoutEffect((): void => {
    if (elementRef.current !== element) {
      setElement(elementRef.current);
    }
  });
  return element;
}
