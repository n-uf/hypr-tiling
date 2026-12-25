import type { TilingFocusDirection } from "../types";

/** `canAcquireSpace` of a pane the controls computation has no answer for (none today): no arrow runs. */
export const NO_ACQUIRE_SPACE: Readonly<Record<TilingFocusDirection, boolean>> = Object.freeze({
  left: false,
  up: false,
  down: false,
  right: false,
});
