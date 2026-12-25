/** The chrome stylesheets for the dividers' cursors and touch areas, leaf motion's overflow, and focus. */
import { DEAD_CONTROL_DIM } from "../theme";

/**
 * Data attribute the renderer stamps on resize dividers to select their cursor
 * from the SDK-shipped chrome stylesheet ({@link TILING_CHROME_CURSOR_CSS})
 * instead of relying on the consumer's Tailwind build scanning `cursor-*`
 * utility strings out of our dist. `"col"` → side-by-side (axis `horizontal`)
 * divider, `"row"` → stacked (axis `vertical`) divider, `"default"` → an
 * inert/hidden gutter.
 */
const TILING_RESIZE_CURSOR_ATTR = "data-hpt-resize-cursor" as const;
export type TilingResizeCursor = "col" | "row" | "default";

/**
 * Critical chrome CSS shipped BY THE SDK (not via Tailwind purge). Resize
 * dividers are functional affordances: their `col-resize` / `row-resize`
 * cursors must resolve regardless of whether a consumer's Tailwind content
 * config scans this package. Mounted once per document or shadow root
 * (`react/mounted-styles.tsx`), under this id. Scoped to `.hpt-root` so they
 * never leak to app chrome.
 */
export const TILING_CHROME_CURSOR_STYLE_ID: string = "hypr-tiling-chrome-cursor";

/**
 * Leaf motion's overflow switch, flipped without a React render: while any
 * pane glides the leaf motion sets {@link LEAF_MOTION_ACTIVE_ATTR} on the
 * viewport, and the structural containers that clip at rest
 * (`overflow-hidden` + `hpt-motion-overflow`) let a gliding pane out of its
 * slot (the pane's own content clip still applies). Shipped in the chrome
 * stylesheet below, so it works whatever a consumer's Tailwind scans.
 */
export const LEAF_MOTION_ACTIVE_ATTR: string = "data-hpt-leaf-motion-active";
export const LEAF_MOTION_OVERFLOW_CLASS: string = "overflow-hidden hpt-motion-overflow";

/**
 * Smallest touch target a resize divider offers a finger. A gutter narrower
 * than this grows an invisible hit area (see {@link TILING_DIVIDER_HIT_EXTEND_VAR}),
 * on coarse pointers only, so the drawn gutter and every mouse hit stay as they are.
 */
export const TILING_DIVIDER_TOUCH_TARGET_MIN_PX: number = 32;

/** Per-divider custom property: how far the touch hit area reaches past each gutter edge. */
export const TILING_DIVIDER_HIT_EXTEND_VAR = "--hpt-divider-hit-extend" as const;
/**
 * The dim of a refused header control ({@link DEAD_CONTROL_DIM}): a `filter`, so the element's own `opacity` stays the
 * theme's to reveal its controls with, and `!important`, so no filter class of a theme (a `dark:` one included) undoes it.
 */
const REFUSED_CONTROL_DIM_CSS: string = `.hpt-root .${DEAD_CONTROL_DIM} {
  filter: opacity(var(--hpt-control-dim, 0.38)) !important;
}
`;
/**
 * The keyboard ring of a refused header control, drawn outside the dim. A filter takes everything the element paints,
 * its ring's box-shadow included: a dimmed ring falls below 3:1 against the header in every built-in theme. While a
 * refused control has keyboard focus, the dim moves from the control to its content, at the same amount, and the ring,
 * the background and the border are drawn at full strength. At rest, and under the pointer, nothing changes.
 */
const REFUSED_CONTROL_FOCUS_CSS: string = `.hpt-root .${DEAD_CONTROL_DIM}:focus-visible {
  filter: none !important;
}
.hpt-root .${DEAD_CONTROL_DIM}:focus-visible > * {
  filter: opacity(var(--hpt-control-dim, 0.38));
}
`;
export const TILING_CHROME_CURSOR_CSS: string = `
.hpt-root [${TILING_RESIZE_CURSOR_ATTR}="col"] { cursor: col-resize; }
.hpt-root [${TILING_RESIZE_CURSOR_ATTR}="row"] { cursor: row-resize; }
.hpt-root [${TILING_RESIZE_CURSOR_ATTR}="default"] { cursor: default; }
.hpt-root [${TILING_RESIZE_CURSOR_ATTR}="col"],
.hpt-root [${TILING_RESIZE_CURSOR_ATTR}="row"] {
  -webkit-user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
}
@media (pointer: coarse) {
  .hpt-root [${TILING_RESIZE_CURSOR_ATTR}="col"],
  .hpt-root [${TILING_RESIZE_CURSOR_ATTR}="row"] { position: relative; z-index: 1; }
  .hpt-root [data-hpt-fold-rail] { z-index: 2; }
  .hpt-root [data-hpt-leaf] [data-leaf-id] { backdrop-filter: none; -webkit-backdrop-filter: none; }
  .hpt-root [data-hpt-leaf] header :is(button, [role="button"], [role="group"]) { position: relative; z-index: 2; }
  .hpt-root [${TILING_RESIZE_CURSOR_ATTR}="col"]::before {
    content: ""; position: absolute; top: 0; bottom: 0;
    left: calc(-1 * var(${TILING_DIVIDER_HIT_EXTEND_VAR}, 0px));
    right: calc(-1 * var(${TILING_DIVIDER_HIT_EXTEND_VAR}, 0px));
  }
  .hpt-root [${TILING_RESIZE_CURSOR_ATTR}="row"]::before {
    content: ""; position: absolute; left: 0; right: 0;
    top: calc(-1 * var(${TILING_DIVIDER_HIT_EXTEND_VAR}, 0px));
    bottom: calc(-1 * var(${TILING_DIVIDER_HIT_EXTEND_VAR}, 0px));
  }
}
.hpt-root [${LEAF_MOTION_ACTIVE_ATTR}] .hpt-motion-overflow { overflow: visible !important; }
${REFUSED_CONTROL_DIM_CSS}${REFUSED_CONTROL_FOCUS_CSS}`;

/**
 * Scoped focus-outline stylesheet: kill browser-native focus outlines on
 * tabs/buttons and pane roots inside the tiling root. Custom focus is
 * border/fill (`resolveFocusFrame`, active tab chips); a divider's ring is a
 * box-shadow, not an outline.
 *
 * Pane roots (`article[data-leaf-id]`, default tile `tabIndex=0`) are focusable
 * for tiler keyboard nav. A bare Shift/modifier keypress switches the UA into
 * keyboard modality and would otherwise paint a bright `:focus-visible` ring on
 * the already-focused pane — that is not our focus frame.
 *
 * Under forced colors (Windows High Contrast and the like) the browser drops
 * every `box-shadow`, so the themes' rings draw nothing there, and a frame drawn as a border colour is flattened to one system
 * colour. Every element the rule above strips (and a divider) then gets an
 * outline in the system's `Highlight` colour on keyboard focus instead: header
 * controls, tabs, dividers, pane roots, and a button or link a pane draws
 * inside the root. The outline is drawn inside the element (a negative
 * offset), so a rail or tab strip that clips its overflow does not hide it.
 * It lists the same elements as the rule above, so its `:is()` weighs the same
 * (its heaviest argument, `article[data-leaf-id]`), and comes later, so it wins.
 *
 * SDK-controlled: emitted only when `chromeFocusOutline` resolves to
 * `"suppress"` (the default); a consumer can opt out with `"native"` to keep
 * the browser focus ring. Scoped to `.hpt-root` so app chrome is never touched,
 * and not to a page stage's root: what is in it is the host's page.
 */
export const TILING_CHROME_FOCUS_STYLE_ID: string = "hypr-tiling-chrome-focus";
const CHROME_ROOT: string = ".hpt-root:not([data-hpt-workspace-transition-geometry])";
export const TILING_CHROME_FOCUS_CSS: string = `
${CHROME_ROOT} :is(button, [role="tab"], a, summary, article[data-leaf-id], [data-leaf-id]):focus,
${CHROME_ROOT} :is(button, [role="tab"], a, summary, article[data-leaf-id], [data-leaf-id]):focus-visible {
  outline: none;
}
${CHROME_ROOT} :is(button, [role="tab"], a, summary, article[data-leaf-id], [data-leaf-id]) {
  -webkit-tap-highlight-color: transparent;
}
@media (forced-colors: active) {
  ${CHROME_ROOT} :is(button, [role="tab"], [role="separator"], a, summary, article[data-leaf-id], [data-leaf-id]):focus-visible {
    outline: 2px solid Highlight;
    outline-offset: -2px;
  }
}
`;
