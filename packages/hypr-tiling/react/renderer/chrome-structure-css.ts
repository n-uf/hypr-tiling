import { TILING_CHROME_STRUCTURE_OVERLAY_CSS } from "./chrome-structure-overlay-css";

/**
 * Structural layout CSS shipped BY THE SDK (not via Tailwind purge), wrapped
 * in `@layer base` and scoped to `.hpt-root`. Every layout, sizing, clipping,
 * stacking, pointer-event, and UA button reset the renderer itself depends on
 * lives here so `@n-uf/hypr-tiling` lays out with exact geometry even when a
 * host does not scan this package with Tailwind.
 *
 * Why `@layer base`:
 * - Without Tailwind (no `@layer` in host CSS), `@layer base` applies at full
 *   strength.
 * - With Tailwind v3 (unlayered utilities) or Tailwind v4
 *   (`@layer theme, base, components, utilities`), consumer utilities and
 *   `theme.*` classes always override `@layer base`.
 *
 * Never sets visual/theme-varying values (colors, borders, radii, shadows,
 * fonts, theme padding) and never applies a wildcard `*` reset to user pane
 * content.
 */
export const TILING_CHROME_STRUCTURE_STYLE_HREF: string = "hypr-tiling-chrome-structure";
export const TILING_CHROME_STRUCTURE_CSS: string = `@layer base {
  .hpt-root {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .hpt-root.select-none {
    user-select: none;
    -webkit-user-select: none;
  }
  .hpt-root.cursor-none {
    cursor: none;
  }
  .hpt-root [data-hpt-bar-slot] {
    box-sizing: border-box;
    flex-shrink: 0;
    min-width: 0;
  }
  .hpt-root [data-hpt-top-bar] {
    box-sizing: border-box;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    min-width: 0;
  }
  .hpt-root [data-hpt-top-bar-title],
  .hpt-root [data-hpt-top-bar-group],
  .hpt-root [data-hpt-top-bar-toggle] {
    box-sizing: border-box;
    display: flex;
    flex-shrink: 0;
    align-items: center;
  }
  .hpt-root [data-hpt-top-bar] button {
    appearance: none;
    box-sizing: border-box;
    border-width: 0;
    border-style: solid;
    margin: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    background: transparent;
    cursor: pointer;
  }
  .hpt-root [data-hpt-viewport] {
    box-sizing: border-box;
    position: relative;
    isolation: isolate;
    flex: 1 1 0%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .hpt-root [data-hpt-split] {
    box-sizing: border-box;
    position: relative;
    display: flex;
    width: 100%;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    min-height: 0;
  }
  .hpt-root [data-hpt-split="horizontal"] {
    flex-direction: row;
  }
  .hpt-root [data-hpt-split="vertical"] {
    flex-direction: column;
  }
  .hpt-root [data-hpt-split-branch] {
    box-sizing: border-box;
    display: flex;
    min-width: 0;
    min-height: 0;
  }
  .hpt-root [data-hpt-master] {
    box-sizing: border-box;
    position: relative;
    width: 100%;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    min-height: 0;
  }
  .hpt-root [data-hpt-master-slot] {
    box-sizing: border-box;
    position: absolute;
  }
  .hpt-root [data-hpt-leaf] {
    box-sizing: border-box;
    position: relative;
    width: 100%;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    min-height: 0;
  }
  .hpt-root [data-drag-held-slot-leaf],
  .hpt-root [data-drag-held-slot] {
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    min-height: 0;
  }
  .hpt-root .hpt-group {
    box-sizing: border-box;
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .hpt-root .hpt-group-active {
    box-sizing: border-box;
    position: relative;
    flex: 1 1 0%;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .hpt-root .hpt-motion-overflow {
    overflow: hidden;
  }
  .hpt-root [data-hpt-overflow="visible"] {
    overflow: visible;
  }
  .hpt-root .hpt-tab-strip {
    box-sizing: border-box;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    overflow: hidden;
  }
  .hpt-root .hpt-tab-strip-nest-tick {
    flex-shrink: 0;
  }
  .hpt-root .hpt-group-tab {
    appearance: none;
    box-sizing: border-box;
    border-width: 0;
    border-style: solid;
    margin: 0;
    padding: 0;
    font: inherit;
    display: flex;
    min-width: 0;
    align-items: center;
    overflow: hidden;
    cursor: pointer;
  }
  .hpt-root .hpt-group-tab-label {
    min-width: 0;
    overflow: hidden;
    text-align: left;
  }
  .hpt-root .hpt-tab-strip-trailing {
    margin-left: auto;
    display: flex;
    flex-shrink: 0;
    align-items: center;
  }
  .hpt-root .hpt-group-tab-eject,
  .hpt-root .hpt-group-tab-ungroup {
    appearance: none;
    box-sizing: border-box;
    border-width: 0;
    border-style: solid;
    background: transparent;
    margin: 0;
    font: inherit;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    padding-top: 0;
    padding-bottom: 0;
    padding-left: 0.375rem;
    padding-right: 0.375rem;
    cursor: pointer;
  }
  .hpt-root [data-hpt-fold-rail] {
    box-sizing: border-box;
    position: relative;
    flex-shrink: 0;
    overflow: hidden;
  }
  .hpt-root [data-hpt-fold-rail][data-hpt-fold-rail-scroll] {
    overscroll-behavior: contain;
  }
  .hpt-root [data-hpt-fold-rail][data-hpt-fold-rail-scroll]:is([data-hpt-spine-edge="left"], [data-hpt-spine-edge="right"]) {
    overflow-y: auto;
    overflow-x: hidden;
  }
  .hpt-root [data-hpt-fold-rail][data-hpt-fold-rail-scroll]:is([data-hpt-spine-edge="top"], [data-hpt-spine-edge="bottom"]) {
    overflow-x: auto;
    overflow-y: hidden;
  }
  .hpt-root [data-hpt-fold-spine] {
    appearance: none;
    box-sizing: border-box;
    border-width: 0;
    border-style: solid;
    margin: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    background: transparent;
    position: absolute;
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    cursor: pointer;
  }
  .hpt-root [data-hpt-fold-spine]:disabled {
    cursor: default;
  }
  .hpt-root [data-hpt-fold-spine] > span {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hpt-root [data-hpt-divider] {
    box-sizing: border-box;
    flex-shrink: 0;
    background-clip: content-box;
  }
  .hpt-root [data-hpt-divider="col"] {
    height: 100%;
  }
  .hpt-root [data-hpt-divider="row"] {
    width: 100%;
  }
  .hpt-root [data-static-gap-spacer] {
    box-sizing: border-box;
    flex-shrink: 0;
    background-color: transparent;
  }
  .hpt-root article[data-leaf-id] {
    box-sizing: border-box;
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .hpt-root [data-hpt-tile-header] {
    box-sizing: border-box;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    min-width: 0;
  }
  .hpt-root [data-hpt-tile-title] {
    min-width: 0;
    text-align: left;
  }
  .hpt-root [data-hpt-tile-title="capped"] {
    max-width: 40%;
    flex-shrink: 0;
  }
  .hpt-root [data-hpt-tile-title] > div {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hpt-root [data-hpt-tile-titlebar-content] {
    box-sizing: border-box;
    min-width: 0;
    flex: 1 1 0%;
    overflow: hidden;
  }
  .hpt-root [data-hpt-tile-controls] {
    box-sizing: border-box;
    margin-left: auto;
    display: flex;
    flex-shrink: 0;
    align-items: center;
  }
  .hpt-root [data-hpt-tile-control-group] {
    box-sizing: border-box;
    display: flex;
    flex-shrink: 0;
    align-items: center;
  }
  .hpt-root [data-hpt-tile-controls] > span {
    box-sizing: border-box;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
  }
  .hpt-root [data-hpt-tile-controls] button {
    appearance: none;
    box-sizing: border-box;
    border-width: 0;
    border-style: solid;
    margin: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    background: transparent;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }
  .hpt-root [data-hpt-tile-controls] button[aria-disabled="true"] {
    cursor: not-allowed;
  }
  .hpt-root [data-hpt-tile-body] {
    box-sizing: border-box;
    min-height: 0;
    flex: 1 1 0%;
    overflow-y: auto;
    overflow-x: hidden;
  }
${TILING_CHROME_STRUCTURE_OVERLAY_CSS}}
`;
