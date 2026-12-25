/**
 * How the renderer handles native user-agent focus outlines on its own chrome
 * (pane roots `[data-leaf-id]`, tabs, header buttons/links inside
 * `.hpt-root`). The renderer injects a stylesheet SCOPED to `.hpt-root`, so it
 * never touches app chrome outside the tiling tree.
 *
 * - `"suppress"` (default): inject the scoped stylesheet that removes UA focus
 *   outlines (and tap-highlight) on hypr chrome. Hypr paints its own focus
 *   affordance (theme border/frame), so the raw UA `:focus-visible` ring — which
 *   a bare Shift/modifier keypress can promote on an already-focused pane — is
 *   redundant and visually noisy. This is the historical default.
 * - `"native"`: do NOT inject the suppression rules; native UA focus outlines
 *   are preserved on hypr chrome. Pick this for a fully keyboard-accessible
 *   default that relies on the browser focus ring. (Theme token classes such as
 *   `outline-none` on the pane surface are authored in the `theme` object and
 *   are controlled there, independently of this switch.)
 *
 * @public
 */
export type TilingChromeFocusOutline = "suppress" | "native";

/**
 * Host node for the renderer's `position: fixed` custom drag cursor. An
 * element, `null` (fall back to `document.body`),
 * or a thunk evaluated every render so a late-mounted container (ref /
 * callback) is picked up without remounting the renderer. See
 * {@link TilingRendererCommonProps.overlayPortalContainer} for the containing-block
 * caveat, SSR `null`, and stacking-context z-index note.
 *
 * @public
 */
export type TilingOverlayPortalContainer =
  | HTMLElement
  | null
  | (() => HTMLElement | null);
