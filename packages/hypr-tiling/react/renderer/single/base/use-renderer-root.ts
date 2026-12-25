import * as React from "react";
import { attachPaneOverscroll } from "../../../pane-overscroll";
import type { RendererInputs } from "./renderer-props";
import type { PaneIdentity } from "./use-pane-identity";
import type { RequestedLayout } from "./use-requested-layout";
import type { StablePaneSlots } from "./use-stable-pane-slots";

/** The root element: who is told about it, and what runs on it from the first commit. */
export interface RendererRoot {
  readonly rootRef: React.RefObject<HTMLDivElement | null>;
  readonly assignRootElement: (element: HTMLDivElement | null) => (() => void) | undefined;
  readonly isPointerWithinRootRef: React.RefObject<boolean>;
}

export function useRendererRoot(stage: RendererInputs & {
  readonly requests: RequestedLayout;
  readonly identity: PaneIdentity;
  readonly stable: StablePaneSlots;
}): RendererRoot {
  const {
    props: { paneIdentity, onRootElementChange },
    requests: { frameLoop },
    identity: { clientSnapshot, switchFocusRef },
    stable: { tearingDownRef },
  } = stage;
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  // Callback ref so the set-mode wrapper's swipe driver learns the root
  // element (`rootRef` itself stays the object every port reads through).
  // The root's ref is one function for the renderer's life, so its cleanup
  // runs only when the root really goes: that is the teardown mark the pane
  // rescue reads. A new `onRootElementChange` is told the root in a layout
  // effect instead (the one it replaces gets `null`).
  const rootElementListenerRef = React.useRef<typeof onRootElementChange>(onRootElementChange);
  const assignRootElement = React.useCallback(
    (element: HTMLDivElement | null): (() => void) | undefined => {
      if (element == null) {
        return undefined;
      }
      rootRef.current = element;
      tearingDownRef.current = false;
      rootElementListenerRef.current?.(element);
      return (): void => {
        tearingDownRef.current = true;
        if (rootRef.current === element) {
          rootRef.current = null;
        }
        rootElementListenerRef.current?.(null);
      };
    },
    [tearingDownRef],
  );
  React.useLayoutEffect((): void => {
    if (rootElementListenerRef.current !== onRootElementChange) {
      rootElementListenerRef.current?.(null);
      rootElementListenerRef.current = onRootElementChange;
      onRootElementChange?.(rootRef.current);
    }
  }, [onRootElementChange]);
  // A pane's vertical overscroll never reaches a page with nothing to scroll
  // (`./pane-overscroll`): decided on the root at each gesture start.
  React.useEffect((): (() => void) | undefined => {
    const root: HTMLDivElement | null = rootRef.current;
    return root == null ? undefined : attachPaneOverscroll(root);
  }, []);
  // The hydration commit of an `"auto"` renderer: if keyboard focus is inside
  // one of THIS renderer's panes (the nearest renderer root above its wrapper
  // is this one, so neither a sibling renderer nor a nested one), remember it
  // for the switch. The record lives for the switch only: a frame later the
  // pool has placed every pane, and it goes.
  React.useLayoutEffect((): (() => void) | void => {
    if (clientSnapshot || paneIdentity !== "auto" || typeof document === "undefined") {
      return;
    }
    const active: Element | null = document.activeElement;
    const root: HTMLDivElement | null = rootRef.current;
    if (active == null || root == null || !root.contains(active)) {
      return;
    }
    // This renderer's own wrapper around the focus: inside a renderer nested
    // in one of our panes, climb out to the wrapper of OUR pane (the nested
    // renderer remounts with it, so our pane root is where the focus can go).
    let wrapper: Element | null = active.closest("[data-hpt-leaf]");
    while (wrapper != null && wrapper.closest(".hpt-root") !== root) {
      wrapper = wrapper.parentElement?.closest("[data-hpt-leaf]") ?? null;
    }
    const tileId: string | null = wrapper?.getAttribute("data-hpt-leaf") ?? null;
    if (tileId == null) {
      return;
    }
    switchFocusRef.current = { tileId, element: active };
    const frame: number = frameLoop.requestFrame((): void => {
      switchFocusRef.current = null;
    });
    return (): void => {
      frameLoop.cancelFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, in the first commit: only the hydration commit switches
  }, []);
  const isPointerWithinRootRef = React.useRef<boolean>(false);
  return { rootRef, assignRootElement, isPointerWithinRootRef };
}
