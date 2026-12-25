/**
 * The attribute on the viewport naming the pane whose spine segment a held pointer is over (as the drag's hit reads
 * the rail, at its scroll offset); absent elsewhere and once the drag ends. The frame draws nothing for it (a spine
 * takes no drop): it is for checks and devtools, beside `data-hpt-drag-held`.
 */
export const DRAG_SPINE_ATTRIBUTE: string = "data-hpt-drag-spine";
