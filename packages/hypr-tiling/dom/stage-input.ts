/** The page's events, given to a mounted tiling's controller. Every listener goes with the view port's `dispose()`. */
import type { TilingController, TilingHandle, TilingPointerInput } from "../engine/headless/types";
import { INTERACTIVE_CONTROL_SELECTOR } from "../engine/interactive-controls";
import type { DomViewPort } from "./dom-view-port";
import type { PaneStage, StageTarget } from "./pane-stage";

/** Fields and editable text keep their keys. */
const TYPING_SELECTOR: string = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

const inputOf = (event: PointerEvent): TilingPointerInput => ({
  pointerId: event.pointerId,
  pointerType: event.pointerType === "touch" || event.pointerType === "pen" ? event.pointerType : "mouse",
  x: event.clientX,
  y: event.clientY,
});

const elementOf = (target: EventTarget | null): Element | null => (target as Node | null)?.nodeType === 1 ? (target as Element) : null;

/** The ratio a key asks of a focused divider: the arrows along its axis step it, Home and End go to its bounds. */
function ratioOfKey(event: KeyboardEvent, { axis, ratio, minRatio, maxRatio }: TilingHandle): number | null {
  const steps: Readonly<Record<string, number>> =
    axis === "horizontal" ? { ArrowLeft: -0.02, ArrowRight: 0.02 } : { ArrowUp: -0.02, ArrowDown: 0.02 };
  const pages: Readonly<Record<string, number>> = { PageUp: -0.1, PageDown: 0.1 };
  const by: number | undefined = steps[event.code] ?? pages[event.code];
  if (by !== undefined) return ratio + by;
  return event.code === "Home" ? minRatio : event.code === "End" ? maxRatio : null;
}

export function bindStageInput(root: HTMLElement, view: DomViewPort, stage: PaneStage, controller: TilingController): void {
  const { container: viewport } = view;
  const page: Document = root.ownerDocument;
  const win: Window | null = page.defaultView;

  const listen = <E extends Event>(target: EventTarget, type: string, listener: (event: E) => void): void => {
    view.addListener(target, type, listener as EventListener);
  };

  const press = (event: PointerEvent): void => {
    const at: StageTarget | null = stage.targetOf(event.target);
    if (at == null || (event.pointerType !== "touch" && event.button !== 0)) return;
    if (at.kind === "handle") controller.pointerDownHandle(at.id, inputOf(event));
    if (at.kind !== "pane") return;
    const pressed: Element | null = elementOf(event.target);
    // A grip of another tiling inside this pane is that tiling's; a control on a grip is the control's own.
    const grip: Element | null = pressed?.closest("[data-hpt-drag-handle]") ?? null;
    const held: boolean = grip?.closest("[data-hpt-viewport]") === viewport && pressed?.closest(INTERACTIVE_CONTROL_SELECTOR) == null;
    if (held) controller.pointerDownPane(at.id, inputOf(event));
    else controller.focused(at.id);
  };

  /** Keys are this tiling's while focus is in it, and while focus is nowhere and it is what the reader is at. */
  const isEngaged = (target: EventTarget | null): boolean => {
    if (root.contains(target as Node | null)) return true;
    if (target !== page.body && target !== page.documentElement) return false;
    const { maximizedLeafId, moveMode } = controller.getSnapshot();
    return maximizedLeafId != null || moveMode != null || root.matches(":hover");
  };

  const key = (event: KeyboardEvent): void => {
    // Escape ends a drag wherever focus is.
    if (event.defaultPrevented || event.isComposing || !(controller.isGestureLive() || isEngaged(event.target))) return;
    const at: StageTarget | null = stage.targetOf(event.target);
    if (at?.kind === "handle" && !controller.isGestureLive()) {
      // A focused divider takes its own keys and leaves the rest to the page.
      const handle: TilingHandle | undefined = controller.getSnapshot().handles.find(({ id }): boolean => id === at.id);
      const ratio: number | null = handle == null || event.altKey || event.ctrlKey || event.metaKey ? null : ratioOfKey(event, handle);
      if (ratio == null) return;
      controller.setHandleRatio(at.id, ratio);
      event.preventDefault();
      return;
    }
    if (elementOf(event.target)?.closest(TYPING_SELECTOR) != null && !controller.isGestureLive()) return;
    if (controller.keyDown(event)) event.preventDefault();
  };

  listen(viewport, "pointerdown", press);
  listen(viewport, "lostpointercapture", (event: PointerEvent): void => {
    // Only the viewport's own capture: a control in a pane that captured the pointer loses its own.
    if (event.target === viewport) controller.interrupted("lostcapture");
  });
  listen(viewport, "click", (event: MouseEvent): void => {
    const at: StageTarget | null = stage.targetOf(event.target);
    if (at?.kind === "spine") controller.dispatch({ kind: "focus-pane", leafId: at.id });
  });
  listen(viewport, "focusin", (event: FocusEvent): void => {
    const at: StageTarget | null = stage.targetOf(event.target);
    if (at?.kind === "pane") controller.focused(at.id);
  });
  // Heard at the root, where a shadow root's keys still have their own target; the page hears the ones from outside it.
  listen(root, "keydown", key);
  listen(page, "keydown", (event: KeyboardEvent): void => {
    if (!event.composedPath().includes(root)) key(event);
  });
  listen(page, "visibilitychange", (): void => {
    if (page.visibilityState === "hidden") controller.interrupted("visibility");
  });
  if (win == null) return;
  listen(win, "pointermove", (event: PointerEvent): void => controller.pointerMove(inputOf(event)));
  listen(win, "pointerup", (event: PointerEvent): void => controller.pointerUp(inputOf(event)));
  listen(win, "pointercancel", (event: PointerEvent): void => controller.pointerCancel(inputOf(event)));
  listen(win, "blur", (): void => controller.interrupted("blur"));
}
