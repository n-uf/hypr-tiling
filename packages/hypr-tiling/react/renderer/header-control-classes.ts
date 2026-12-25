/** The look of a header control: live, pressed or refused. */
import type * as React from "react";
import type { TilingPaneControlAvailability } from "../../engine/pane-controls";
import { cn } from "../cn";
import { DEAD_CONTROL_DIM, resolveControlDisabled, type TilingTheme } from "../theme";

/**
 * The attribute of a control the router refuses. It is `aria-disabled`, never the `disabled` attribute: the control
 * keeps its place in the tab order and keeps keyboard focus when the arrow just pressed turns dead, and browsers
 * differ on tooltips and on the events a `disabled` button gets. A press on it is swallowed like any title-bar
 * button's (it never reaches the header, so no drag arms), and its click dispatches a command the router refuses.
 */
export function disabledControlProps(
  availability: TilingPaneControlAvailability,
): React.ButtonHTMLAttributes<HTMLButtonElement> {
  return availability === "disabled" ? { "aria-disabled": true } : {};
}

/**
 * The theme's classes of a header control, chosen by its state: the state's token (`controlIdle`, or `controlActive`
 * when drawn pressed), then on a live control the state's live-only token (`controlIdleEnabled` or
 * `controlActiveEnabled`), and on a refused one the theme's `controlDisabled` and the renderer's dim. The renderer
 * chooses between the theme's tokens and never edits one: each is applied whole, as written. A refused control
 * appears and disappears with its live siblings (the dim is a `filter` and leaves the element's own `opacity` to a
 * theme's reveal), and never gets what the theme gave only to live controls. A theme that keeps its hover classes in
 * `controlIdle` keeps them on a refused control too; `aria-disabled="true"` on the element is the fact it can guard
 * them with. Every header control also takes the theme's `controlFocus`, whole, before these classes and after the
 * renderer's own; the arrows and the sizing keys take it without these.
 */
export function headerControlClasses(theme: TilingTheme, pressed: boolean, refused: boolean): string {
  const header: TilingTheme["paneHeader"] = theme.paneHeader;
  return cn(
    pressed ? header.controlActive : header.controlIdle,
    refused ? refusedControlClasses(theme) : pressed ? header.controlActiveEnabled : header.controlIdleEnabled,
  );
}

/**
 * The look a refused control adds to its own: the theme's `controlDisabled`, then `DEAD_CONTROL_DIM`, always last: a
 * `filter` that reads the theme's own filter utilities, is `!important` and leaves the element's own `opacity` alone,
 * so a refused control keeps the theme's `drop-shadow-*` or `grayscale`, is not un-dimmed by a `dark:` filter class,
 * and appears and disappears with its live siblings. The token sets the amount with `[--hpt-control-dim:0.5]`; the
 * value 1 turns the dim off. The arrows, which draw none of the theme's resting classes, take this alone.
 */
export function refusedControlClasses(theme: TilingTheme): string {
  return cn(resolveControlDisabled(theme), DEAD_CONTROL_DIM);
}
