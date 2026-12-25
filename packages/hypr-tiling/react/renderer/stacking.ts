/** What draws above what inside the viewport, and the swap's colour. */
import { styleVariableRef } from "../../engine/style-variables";

/**
 * Inside the viewport (its own stacking context): the drop indicator sits
 * above every resting pane, and the dragged pane above the indicator, from the
 * lift until its drop settle ends.
 */
export const DROP_INDICATOR_Z_INDEX: number = 40;
export const RAISED_PANE_Z_INDEX: number = 50;
/** The held look `"fade"`: the drop indicator draws above the faded pane. */
export const DROP_INDICATOR_OVER_FADED_PANE_Z_INDEX: number = RAISED_PANE_Z_INDEX + 1;
/** A held swap's wash (where the partner lands) draws above the held pane, whatever its held look. */
export const SWAP_WASH_Z_INDEX: number = RAISED_PANE_Z_INDEX + 2;
/**
 * The swap's colour: the default drop indicator's orange. A host sets
 * the swap colour (`swapColor` in `tilingStyleVariables`) on the renderer or
 * an ancestor to change it.
 */
export const SWAP_COLOR: string = styleVariableRef("swapColor");
