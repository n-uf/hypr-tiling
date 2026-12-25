/** The theme sheet's themed parts: root, panes, headers, controls, drag marks, dividers, bars and tabs. Its text is `styles/hypr-tiling.css`'s: change both. */
export const HYPR_TILING_PRIMITIVES_CSS: string = `  /* ── Core chrome primitives ─────────────────────────────────────────────── */
  :where(.hpt-root [class*="hpt-"]), :where(.hpt-cursor-badge) { box-sizing: border-box; }
  /* A page stage's root carries the theme's variables only: it is the host's page, in the document's flow. */
  :where(.hpt-root:not([data-hpt-workspace-transition-geometry])) {
    display: flex; flex-direction: column; width: 100%; height: 100%; max-height: 100%; min-width: 0; min-height: 0; overflow: hidden; outline: none;
  }
  /* The React renderers name the theme's base and paint their root with the theme's root token; a plain root paints itself. */
  :where(.hpt-root:not([data-hpt-theme-base])), :where(.hpt-root.hpt-root-surface) {
    background: var(--hpt-root-bg); border-radius: var(--hpt-root-radius); padding: var(--hpt-root-padding);
  }
  :where(.hpt-root .hpt-viewport), :where(.hpt-root [data-hpt-viewport]) {
    position: relative; isolation: isolate; flex: 1 1 0%; min-width: 0; min-height: 0; overflow: hidden;
  }
  :where(.hpt-root .hpt-viewport) { background: var(--hpt-viewport-bg); border-radius: var(--hpt-viewport-radius); }
  :where(.hpt-root .hpt-leaf) { width: 100%; height: 100%; max-height: 100%; min-width: 0; min-height: 0; }
  :where(.hpt-root .hpt-tile) { position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden; }
  :where(.hpt-root .hpt-tile), :where(.hpt-root .hpt-pane-root) { outline: none; }
  :where(.hpt-root .hpt-pane) {
    position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden;
    background: var(--hpt-pane-bg); border: var(--hpt-pane-border-width) solid var(--hpt-pane-border-color); border-radius: var(--hpt-pane-radius);
    box-shadow: var(--hpt-pane-shadow); backdrop-filter: var(--hpt-pane-backdrop); -webkit-backdrop-filter: var(--hpt-pane-backdrop);
  }
  /* Each state is written twice: as an attribute (the plain DOM view) and as a class (a theme's token). */
  :where(.hpt-root .hpt-pane[data-hpt-focused="true"]), :where(.hpt-root .hpt-pane-focused) { border-color: var(--hpt-pane-focus-border-color); box-shadow: var(--hpt-pane-focus-shadow); }
  :where(.hpt-root .hpt-pane[data-hpt-invalid-drop="true"]), :where(.hpt-root .hpt-pane-invalid) { box-shadow: var(--hpt-pane-invalid-ring), var(--hpt-pane-shadow); }
  :where(.hpt-root .hpt-pane[data-hpt-focused="true"][data-hpt-invalid-drop="true"]), :where(.hpt-root .hpt-pane-focused.hpt-pane-invalid) { box-shadow: var(--hpt-pane-invalid-ring), var(--hpt-pane-focus-shadow); }
  :where(.hpt-root .hpt-tile-drag-source) { border-width: 1px; border-style: solid; }
  :where(.hpt-root .hpt-pane-body) {
    flex: 1 1 0%; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: var(--hpt-pane-body-padding);
    font-family: var(--hpt-pane-body-font); font-size: var(--hpt-pane-body-size); line-height: var(--hpt-pane-body-leading); color: var(--hpt-pane-body-color);
  }
  :where(.hpt-root .hpt-pane-subtitle) { color: var(--hpt-pane-subtitle-color); }
  :where(.hpt-root .hpt-pane-header) {
    display: flex; flex-shrink: 0; align-items: center; justify-content: space-between; min-height: var(--hpt-header-min-height);
    padding: var(--hpt-header-padding); border-bottom: 1px solid var(--hpt-header-border); background: var(--hpt-header-bg); box-shadow: var(--hpt-header-shadow);
  }
  :where(.hpt-root .hpt-pane-header[data-hpt-focused="true"]), :where(.hpt-root .hpt-pane-header-focused) {
    border-bottom-color: var(--hpt-header-focused-border); background: var(--hpt-header-focused-bg); box-shadow: var(--hpt-header-focused-shadow);
  }
  :where(.hpt-root .hpt-pane-header[data-hpt-selected="true"]), :where(.hpt-root .hpt-pane-header-selected) { outline: var(--hpt-header-selected-outline); outline-offset: -2px; }
  :where(.hpt-root .hpt-pane-title) {
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--hpt-font-mono); font-size: 11px;
    font-weight: var(--hpt-header-title-weight); text-transform: uppercase; letter-spacing: var(--hpt-header-title-tracking);
  }
  :where(.hpt-root .hpt-pane-header > .hpt-pane-title), :where(.hpt-root .hpt-accent-text) { color: var(--hpt-header-title-color); }

  /* ── Title-bar controls ─────────────────────────────────────────────────── */
  /*
   * A control's paint is held in --hpt-button-*, which only buttons of the renderer set. The structure sheet reads them
   * where it resets a button, so the reset (and a reset of the host's in @layer base) never wipes the paint.
   */
  :where(.hpt-root .hpt-key) {
    --hpt-button-border: 1px solid; --hpt-button-radius: 0.375rem; --hpt-button-font: 400 11px/1.5 var(--hpt-font-mono);
    display: inline-flex; flex-shrink: 0; align-items: center; justify-content: center; width: 1.25rem; height: 1.25rem;
    border: var(--hpt-button-border); border-radius: var(--hpt-button-radius); font: var(--hpt-button-font);
  }
  :where(.hpt-root .hpt-key-compact) { --hpt-button-font: 400 10px/1.5 var(--hpt-font-mono); width: 1rem; height: 1rem; }
  :where(.hpt-root .hpt-key-word) {
    --hpt-button-font: 400 10px/1.5 var(--hpt-font-mono); --hpt-button-padding: 0 0.5rem; --hpt-button-tracking: 0.1em; width: auto; text-transform: uppercase;
  }
  :where(.hpt-root .hpt-key-word.hpt-key-compact) { --hpt-button-font: 400 9px/1.5 var(--hpt-font-mono); --hpt-button-padding: 0 0.375rem; }
  :where(.hpt-root .hpt-key), :where(.hpt-root .hpt-size-key), :where(.hpt-root .hpt-chip), :where(.hpt-root .hpt-switcher-key) {
    outline: none; transition: color 150ms ease, background-color 150ms ease, border-color 150ms ease;
  }
  :where(.hpt-root .hpt-pane-selected-badge) { border: 1px solid var(--hpt-selected-badge-border); background: var(--hpt-selected-badge-bg); color: var(--hpt-selected-badge-color); }
  :where(.hpt-root .hpt-pane-control) {
    --hpt-button-border: 1px solid var(--hpt-control-border); --hpt-button-bg: var(--hpt-control-bg); --hpt-button-color: var(--hpt-control-color);
    border: var(--hpt-button-border); background: var(--hpt-button-bg); color: var(--hpt-button-color);
  }
  :where(.hpt-root .hpt-pane-control[data-hpt-spine]:hover), :where(.hpt-root .hpt-pane-control-live:hover) {
    --hpt-button-border: 1px solid var(--hpt-control-hover-border); --hpt-button-bg: var(--hpt-control-hover-bg); --hpt-button-color: var(--hpt-control-hover-color);
  }
  :where(.hpt-root .hpt-pane-control[data-hpt-active="true"]), :where(.hpt-root .hpt-pane-control[aria-pressed="true"]), :where(.hpt-root .hpt-pane-control-active) {
    --hpt-button-border: 1px solid var(--hpt-control-active-border); --hpt-button-bg: var(--hpt-control-active-bg); --hpt-button-color: var(--hpt-control-active-color);
    box-shadow: var(--hpt-control-active-shadow);
  }
  :where(.hpt-root .hpt-key-group) {
    display: flex; flex-shrink: 0; align-items: center; gap: 0.125rem; border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 0.375rem; background: rgba(15, 23, 42, 0.7);
    padding: 0.125rem; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
  }
  :where(.hpt-root .hpt-size-key) {
    --hpt-button-radius: 0.25rem; --hpt-button-font: 400 9px/1 var(--hpt-font-mono); --hpt-button-padding: 0 0.375rem; --hpt-button-tracking: 0.08em; --hpt-button-color: #cbd5e1;
    min-width: 1.25rem; height: 1.25rem; text-transform: uppercase;
  }
  :where(.hpt-root .hpt-size-key-compact) { height: 1rem; }
  :where(.hpt-root .hpt-size-key-off:hover) { --hpt-button-bg: rgba(255, 255, 255, 0.1); --hpt-button-color: #ffffff; }
  :where(.hpt-root .hpt-size-key-on) {
    --hpt-button-border: 1px solid rgba(165, 243, 252, 0.55); --hpt-button-bg: rgba(34, 211, 238, 0.18); --hpt-button-color: #ecfeff; box-shadow: 0 0 12px rgba(34, 211, 238, 0.28);
  }
  :where(.hpt-root .hpt-arrow-key) { --hpt-button-border: 1px solid transparent; --hpt-button-radius: 0.25rem; --hpt-button-color: #cbd5e1; }
  :where(.hpt-root .hpt-arrow-key-live:hover) { --hpt-button-border: 1px solid rgba(165, 243, 252, 0.4); --hpt-button-bg: rgba(34, 211, 238, 0.15); --hpt-button-color: #ecfeff; }
  :where(.hpt-root .hpt-pane-control[data-hpt-spine]:focus-visible), :where(.hpt-root .hpt-pane-control-focus:focus-visible) { outline: none; box-shadow: var(--hpt-control-focus-ring); }
  :where(.hpt-root .hpt-pane-control-active.hpt-pane-control-focus:focus-visible) { box-shadow: var(--hpt-control-focus-ring), var(--hpt-control-active-shadow); }
  :where(.hpt-root .hpt-size-key-on.hpt-pane-control-focus:focus-visible) { box-shadow: var(--hpt-control-focus-ring), 0 0 12px rgba(34, 211, 238, 0.28); }
  :where(.hpt-root .hpt-pane-control-refused) { cursor: not-allowed; }
  :where(.hpt-root .hpt-pane-control[aria-disabled="true"]) { cursor: not-allowed; filter: opacity(var(--hpt-control-dim, 0.38)); }
  :where(.hpt-root .hpt-pane-control[aria-disabled="true"]:focus-visible) { filter: none; }
  :where(.hpt-root .hpt-pane-control[aria-disabled="true"]:focus-visible > *) { filter: opacity(var(--hpt-control-dim, 0.38)); }

  /* ── Drag marks, dividers and bars ──────────────────────────────────────── */
  :where(.hpt-root .hpt-lifted-pane) { filter: var(--hpt-drag-lifted-filter); }
  :where(.hpt-root .hpt-drop-indicator) {
    border-radius: var(--hpt-drop-indicator-radius); border: 1px solid var(--hpt-drop-indicator-border);
    background: var(--hpt-drop-indicator-bg); box-shadow: var(--hpt-drop-indicator-shadow);
  }
  :where(.hpt-root .hpt-source-pane) { opacity: var(--hpt-source-pane-opacity); }
  :where(.hpt-root .hpt-drop-intent-layer) { border-radius: var(--hpt-drop-intent-radius); border: 1px solid transparent; }
  :where(.hpt-root .hpt-drop-intent-invalid) { border-color: rgba(253, 164, 175, 0.8); }
  :where(.hpt-cursor-badge) {
    border-radius: 9999px; border-width: 1px; border-style: solid;
    backdrop-filter: var(--hpt-cursor-badge-backdrop, blur(1px)); -webkit-backdrop-filter: var(--hpt-cursor-badge-backdrop, blur(1px));
  }
  :where(.hpt-cursor-badge[data-hpt-validity="valid"]), :where(.hpt-cursor-valid) {
    border-color: var(--hpt-cursor-valid-border, rgba(103, 232, 249, 0.8)); background: var(--hpt-cursor-valid-bg, rgba(6, 182, 212, 0.2));
    color: var(--hpt-cursor-valid-color, #cffafe); box-shadow: var(--hpt-cursor-valid-shadow, 0 0 14px rgba(34, 211, 238, 0.55));
  }
  :where(.hpt-cursor-badge[data-hpt-validity="invalid"]), :where(.hpt-cursor-invalid) {
    border-color: var(--hpt-cursor-invalid-border, rgba(251, 113, 133, 0.8)); background: var(--hpt-cursor-invalid-bg, rgba(244, 63, 94, 0.2));
    color: var(--hpt-cursor-invalid-color, #ffe4e6); box-shadow: var(--hpt-cursor-invalid-shadow, 0 0 14px rgba(244, 63, 94, 0.5));
  }
  :where(.hpt-cursor-badge[data-hpt-validity="neutral"]), :where(.hpt-cursor-neutral) {
    border-color: var(--hpt-cursor-neutral-border, rgba(203, 213, 225, 0.7)); background: var(--hpt-cursor-neutral-bg, rgba(15, 23, 42, 0.7));
    color: var(--hpt-cursor-neutral-color, #f1f5f9); box-shadow: var(--hpt-cursor-neutral-shadow, 0 4px 12px rgba(2, 6, 23, 0.55));
  }
  :where(.hpt-root .hpt-divider) { box-sizing: border-box; flex-shrink: 0; border-radius: var(--hpt-divider-radius); background-clip: content-box; outline: none; }
  :where(.hpt-root .hpt-divider:focus-visible) { box-shadow: var(--hpt-divider-focus-ring); }
  :where(.hpt-root .hpt-divider[data-hpt-divider-state="interactive"]), :where(.hpt-root .hpt-divider-live) { background-color: var(--hpt-divider-bg); }
  :where(.hpt-root .hpt-divider[data-hpt-divider-state="interactive"]:hover), :where(.hpt-root .hpt-divider-live:hover) { background-color: var(--hpt-divider-hover-bg); }
  :where(.hpt-root .hpt-divider[data-hpt-divider-state="static"]), :where(.hpt-root .hpt-divider-static) { background-color: var(--hpt-divider-static-bg); cursor: default; }
  :where(.hpt-root .hpt-divider[data-hpt-divider-state="hidden"]), :where(.hpt-root .hpt-divider-hidden) { background-color: transparent; }
  :where(.hpt-root .hpt-top-bar) {
    display: flex; flex-shrink: 0; align-items: center; gap: var(--hpt-topbar-gap); border-radius: var(--hpt-topbar-radius); border: 1px solid var(--hpt-topbar-border);
    background: var(--hpt-topbar-bg); padding: var(--hpt-topbar-padding); box-shadow: var(--hpt-topbar-shadow); backdrop-filter: var(--hpt-topbar-backdrop); -webkit-backdrop-filter: var(--hpt-topbar-backdrop);
  }
  :where(.hpt-root .hpt-top-bar-title) {
    display: flex; flex-shrink: 0; align-items: center; padding: 0.25rem; font-family: var(--hpt-font-mono); font-size: var(--hpt-topbar-title-size);
    font-weight: 600; text-transform: uppercase; letter-spacing: var(--hpt-topbar-title-tracking); color: var(--hpt-topbar-title-color);
  }
  :where(.hpt-root .hpt-top-bar-group) {
    display: flex; flex-shrink: 0; align-items: center; gap: 0.25rem; border-radius: 0.375rem;
    border: 1px solid var(--hpt-topbar-group-border); background: var(--hpt-topbar-group-bg); padding: 0.25rem 0.375rem;
  }
  :where(.hpt-root .hpt-tab) {
    --hpt-button-border: 1px solid var(--hpt-tab-border); --hpt-button-bg: var(--hpt-tab-bg); --hpt-button-color: var(--hpt-tab-color);
    display: flex; flex-shrink: 0; align-items: center; gap: 0.375rem; border-radius: 0.375rem; border: var(--hpt-button-border); background: var(--hpt-button-bg);
    padding: var(--hpt-tab-padding); font-family: var(--hpt-font-mono); font-size: 10px; text-transform: uppercase; letter-spacing: var(--hpt-tab-tracking);
    color: var(--hpt-button-color); outline: none; transition: color 150ms ease, background-color 150ms ease, border-color 150ms ease;
  }
  :where(.hpt-root .hpt-tab:hover), :where(.hpt-root .hpt-tab-inactive:hover) {
    --hpt-button-border: 1px solid var(--hpt-tab-hover-border); --hpt-button-color: var(--hpt-tab-hover-color);
    border-color: var(--hpt-tab-hover-border); color: var(--hpt-tab-hover-color);
  }
  :where(.hpt-root .hpt-switcher-card) {
    pointer-events: auto; max-width: 90%; border-radius: var(--hpt-switcher-radius); border: 1px solid var(--hpt-switcher-border);
    background: var(--hpt-switcher-bg); padding: var(--hpt-switcher-padding); box-shadow: var(--hpt-switcher-shadow);
    backdrop-filter: var(--hpt-switcher-backdrop); -webkit-backdrop-filter: var(--hpt-switcher-backdrop);
  }
  :where(.hpt-root .hpt-switcher-item) {
    --hpt-button-border: 1px solid var(--hpt-switcher-item-border); --hpt-button-bg: var(--hpt-switcher-item-bg); --hpt-button-color: var(--hpt-switcher-item-color);
    border: var(--hpt-button-border); background: var(--hpt-button-bg); color: var(--hpt-button-color);
  }
  :where(.hpt-root .hpt-tab[aria-selected="true"]), :where(.hpt-root .hpt-tab[data-hpt-active="true"]), :where(.hpt-root .hpt-switcher-item[aria-current="true"]), :where(.hpt-root .hpt-tab-active) {
    --hpt-button-border: 1px solid var(--hpt-tab-active-border); --hpt-button-bg: var(--hpt-tab-active-bg); --hpt-button-color: var(--hpt-tab-active-color);
    border-color: var(--hpt-tab-active-border); background: var(--hpt-tab-active-bg); color: var(--hpt-tab-active-color);
  }

`;
