/**
 * A button of the renderer's own, reset from what a browser (or a host's reset in `@layer base`) gives it to the paint
 * its class holds in `--hpt-button-*` (`styles/hypr-tiling.css`), and to nothing where its class holds none: then a
 * theme's own classes draw it. The paint is read here because this rule outweighs the theme sheet's.
 */
export const BUTTON_RESET_CSS: string = `\
    appearance: none;
    box-sizing: border-box;
    margin: 0;
    border: var(--hpt-button-border, 0 solid);
    border-radius: var(--hpt-button-radius, 0);
    padding: var(--hpt-button-padding, 0);
    font: var(--hpt-button-font, inherit);
    letter-spacing: var(--hpt-button-tracking, inherit);
    color: var(--hpt-button-color, inherit);
    background: var(--hpt-button-bg, transparent);`;

/** The structure stylesheet's rules for what is drawn over the panes; `TILING_CHROME_STRUCTURE_CSS` ends with them. */
export const TILING_CHROME_STRUCTURE_OVERLAY_CSS: string = `\
  .hpt-root [data-hpt-drop-indicator],
  .hpt-root [data-hpt-swap-wash] {
    box-sizing: border-box;
    pointer-events: none;
    position: absolute;
  }
  .hpt-root [data-hpt-lifted] {
    box-sizing: border-box;
    pointer-events: none;
    position: fixed;
    display: flex;
  }
  .hpt-root [data-hpt-lifted] > [data-hpt-lifted-inner] {
    box-sizing: border-box;
    display: flex;
    width: 100%;
    height: 100%;
  }
  .hpt-root [data-hpt-hit-zone-overlay],
  .hpt-root [data-hpt-drop-intent-overlay],
  .hpt-root [data-hpt-leaf-affordance],
  .hpt-root [data-hpt-projected-overlays] {
    box-sizing: border-box;
    pointer-events: none;
    position: absolute;
    inset: 0;
  }
  .hpt-root [data-hpt-hit-zone-overlay] {
    z-index: 9;
  }
  .hpt-root [data-hpt-drop-intent-overlay] {
    z-index: 10;
  }
  .hpt-root [data-hpt-leaf-affordance] {
    z-index: 60;
  }
  .hpt-root [data-hpt-leaf-affordance] > div {
    box-sizing: border-box;
    position: absolute;
    inset: 0;
  }
  .hpt-root [data-hpt-hit-zone-frame],
  .hpt-root [data-hpt-drop-intent-frame] {
    box-sizing: border-box;
    position: relative;
    width: 100%;
    height: 100%;
  }
  .hpt-root [data-hpt-hit-zone-frame] {
    overflow: hidden;
  }
  .hpt-root [data-hpt-projected-landing] {
    box-sizing: border-box;
    position: absolute;
  }
  .hpt-root [data-hpt-pane-switcher] {
    box-sizing: border-box;
    pointer-events: none;
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .hpt-root [data-hpt-pane-switcher-card] {
    box-sizing: border-box;
    pointer-events: auto;
    max-width: 90%;
  }
  .hpt-root [data-hpt-pane-switcher-list] {
    box-sizing: border-box;
    display: flex;
    flex-wrap: wrap;
    align-items: stretch;
    justify-content: center;
  }
  .hpt-root [data-hpt-pane-switcher-list] button {
${BUTTON_RESET_CSS}
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    text-align: left;
    cursor: pointer;
  }
  .hpt-root [data-hpt-workspace-transition]:not([data-hpt-workspace-transition-geometry="page"]) {
    box-sizing: border-box;
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }
  .hpt-root [data-hpt-workspace-transition-layer] {
    box-sizing: border-box;
    pointer-events: none;
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
`;
