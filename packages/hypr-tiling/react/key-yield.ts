/**
 * The yield rule of the renderer's key path: the key presses it leaves to the page, whatever is engaged.
 *
 * - one another handler already took (`defaultPrevented`): a handler on the target or an ancestor runs before the
 *   renderer's `document` listener, in the bubble phase;
 * - one inside a text composition (`isComposing`, an IME);
 * - one typed in a text field (`input`, `select`, `textarea`) or an editable element (`contenteditable`, on the target
 *   or an ancestor);
 * - one on a divider (`role="separator"`): it owns the arrows for keyboard resize.
 *
 * A target inside a shadow root is read as the event reports it at the `document` (its host): not covered.
 *
 * @internal No entry exports this module.
 */

/** The parts of a key event the rule reads. @internal */
export interface TilingYieldKeyEvent {
  readonly defaultPrevented: boolean;
  readonly isComposing?: boolean;
  readonly target: EventTarget | null;
}

/** Whether `event` is the page's and the key path must not act on it. @internal */
export function isKeyLeftToPage(event: TilingYieldKeyEvent): boolean {
  if (event.defaultPrevented || event.isComposing === true) {
    return true;
  }
  const target: EventTarget | null = event.target;
  if (!(target instanceof Element)) {
    return false;
  }
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) {
    return true;
  }
  if (target.getAttribute("role") === "separator") {
    return true;
  }
  return isEditable(target);
}

/**
 * Whether `element` is editable: `isContentEditable` where the browser computes it, else the nearest
 * `contenteditable` attribute on it or an ancestor ("false" ends an editable region).
 */
function isEditable(element: Element): boolean {
  if (element instanceof HTMLElement && element.isContentEditable) {
    return true;
  }
  const region: Element | null = element.closest("[contenteditable]");
  if (region == null) {
    return false;
  }
  const value: string = (region.getAttribute("contenteditable") ?? "").trim().toLowerCase();
  return value !== "false";
}
