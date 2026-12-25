/** The theme sheet's end: what the renderer draws around the themed parts, and its overlays. Its text is `styles/hypr-tiling.css`'s: change both. */
export const HYPR_TILING_CHROME_CSS: string = `  /* ── What the renderer draws around the themed parts ────────────────────── */
  :where(.hpt-root [data-hpt-bar-slot="top"]) { margin-bottom: 0.375rem; }
  :where(.hpt-root [data-hpt-bar-slot="bottom"]) { margin-top: 0.375rem; }
  :where(.hpt-root .hpt-tile-header) { gap: 0.5rem; cursor: default; }
  :where(.hpt-root .hpt-tile-header-grab) { cursor: grab; }
  :where(.hpt-root .hpt-tile-header-grab:active) { cursor: grabbing; }
  :where(.hpt-root .hpt-tile-subtitle) {
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--hpt-font-mono); font-size: 9px; text-transform: uppercase; letter-spacing: 0.13em;
  }
  :where(.hpt-root .hpt-tile-controls) { gap: 0.375rem; }
  :where(.hpt-root .hpt-pane-row) { white-space: pre-wrap; overflow-wrap: break-word; }
  :where(.hpt-root .hpt-pane-short-text) { color: #f1f5f9; }
  :where(.hpt-root .hpt-fold-rail) { position: relative; flex-shrink: 0; overflow: hidden; }
  :where(.hpt-root .hpt-fold-spine) { display: flex; align-items: center; justify-content: center; overflow: hidden; outline: none; cursor: pointer; }
  :where(.hpt-root .hpt-fold-spine:disabled) { cursor: default; }
  :where(.hpt-root .hpt-surface-ink) { --hpt-button-bg: var(--hpt-label-surface); --hpt-button-color: var(--hpt-pane-body-color); background: var(--hpt-button-bg); color: var(--hpt-button-color); }
  :where(.hpt-root .hpt-fold-spine.hpt-pane) { --hpt-button-border: var(--hpt-pane-border-width) solid var(--hpt-pane-border-color); --hpt-button-radius: var(--hpt-pane-radius); }
  :where(.hpt-root .hpt-fold-spine:focus-visible) { box-shadow: inset 0 0 0 2px rgba(103, 232, 249, 0.6); }
  :where(.hpt-root .hpt-fold-spine.hpt-pane:focus-visible) { box-shadow: inset 0 0 0 2px rgba(103, 232, 249, 0.6), var(--hpt-pane-shadow); }
  :where(.hpt-root .hpt-fold-spine-label) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  :where(.hpt-root .hpt-tab-strip-merge-target) { box-shadow: 0 0 0 2px rgba(167, 139, 250, 0.5); }
  :where(.hpt-root .hpt-group-tab), :where(.hpt-root .hpt-group-tab-eject), :where(.hpt-root .hpt-group-tab-ungroup) { outline: none; }
  :where(.hpt-root .hpt-group-tab:focus-visible) { outline: 1px solid var(--hpt-group-tab-accent, currentColor); }

  /* ── Lab bar and pane switcher ──────────────────────────────────────────── */
  :where(.hpt-root .hpt-chip) {
    --hpt-button-radius: 0.25rem; --hpt-button-font: 400 8px/1.5 var(--hpt-font-mono); --hpt-button-padding: 0.125rem 0.375rem; --hpt-button-tracking: 0.12em; --hpt-button-color: #94a3b8;
    text-transform: uppercase;
  }
  :where(.hpt-root .hpt-chip:hover) { --hpt-button-bg: rgba(255, 255, 255, 0.05); --hpt-button-color: #f1f5f9; }
  :where(.hpt-root .hpt-chip-on), :where(.hpt-root .hpt-chip-on:hover) { --hpt-button-bg: rgba(255, 255, 255, 0.15); --hpt-button-color: #ffffff; }
  :where(.hpt-root .hpt-swatch) {
    --hpt-button-border: 1px solid rgba(255, 255, 255, 0.25); --hpt-button-radius: 9999px; --hpt-button-bg: var(--hpt-accent-swatch);
    width: 0.875rem; height: 0.875rem; transition: transform 150ms ease;
  }
  :where(.hpt-root .hpt-swatch:hover) { transform: scale(1.1); }
  :where(.hpt-root .hpt-swatch-on) { --hpt-button-border: 1px solid #ffffff; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.7); }
  :where(.hpt-root .hpt-top-bar-toggle) {
    display: flex; flex-shrink: 0; align-items: center; gap: 0.25rem; padding: 0.25rem; font-family: var(--hpt-font-mono); font-size: 8px; text-transform: uppercase; letter-spacing: 0.1em;
    color: #94a3b8; cursor: pointer; user-select: none; -webkit-user-select: none;
  }
  :where(.hpt-root .hpt-top-bar-toggle:hover) { color: #f1f5f9; }
  :where(.hpt-root .hpt-top-bar-check) { width: 0.75rem; height: 0.75rem; margin: 0; accent-color: #94a3b8; }
  :where(.hpt-root .hpt-switcher-hint) {
    margin-bottom: 0.5rem; text-align: center; font-family: var(--hpt-font-mono); font-size: 9px; text-transform: uppercase; letter-spacing: 0.22em; color: #94a3b8;
  }
  :where(.hpt-root [data-hpt-pane-switcher-list]) { gap: 0.5rem; }
  :where(.hpt-root .hpt-switcher-key) { --hpt-button-radius: 0.5rem; --hpt-button-padding: 0.5rem 0.625rem; gap: 0.25rem; width: 7rem; }
  :where(.hpt-root .hpt-switcher-number) { font-family: var(--hpt-font-mono); font-size: 9px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.16em; opacity: 0.7; }
  :where(.hpt-root .hpt-switcher-title) {
    width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--hpt-font-mono); font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em;
  }

  /* ── Keyboard move mode ─────────────────────────────────────────────────── */
  :where(.hpt-root .hpt-move), :where(.hpt-root .hpt-move-source), :where(.hpt-root .hpt-move-target) { border-radius: 0.75rem; }
  :where(.hpt-root .hpt-move-source) { box-shadow: 0 0 0 2px rgba(252, 211, 77, 0.8); }
  :where(.hpt-root .hpt-move-target) { box-shadow: 0 0 0 2px rgba(103, 232, 249, 0.8); }
  :where(.hpt-root .hpt-move-badge) {
    position: absolute; left: 50%; transform: translateX(-50%); white-space: nowrap; border: 1px solid; border-radius: 9999px; background: rgba(2, 6, 23, 0.85); padding: 0.125rem 0.5rem;
    font-family: var(--hpt-font-mono); font-size: 9px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.16em;
  }
  :where(.hpt-root .hpt-move-source .hpt-move-badge) { top: 0.5rem; border-color: rgba(252, 211, 77, 0.7); color: #fde68a; }
  :where(.hpt-root .hpt-move-target .hpt-move-badge) { bottom: 0.5rem; border-color: rgba(103, 232, 249, 0.7); color: #a5f3fc; }
  :where(.hpt-root .hpt-move-bar) { position: absolute; border-radius: 0.25rem; background: rgba(103, 232, 249, 0.8); }
  :where(.hpt-root .hpt-move-bar[data-hpt-edge="left"]) { left: 0; top: 0; width: 0.375rem; height: 100%; }
  :where(.hpt-root .hpt-move-bar[data-hpt-edge="right"]) { right: 0; top: 0; width: 0.375rem; height: 100%; }
  :where(.hpt-root .hpt-move-bar[data-hpt-edge="top"]) { left: 0; top: 0; width: 100%; height: 0.375rem; }
  :where(.hpt-root .hpt-move-bar[data-hpt-edge="bottom"]) { left: 0; bottom: 0; width: 100%; height: 0.375rem; }

  /* ── Drop hints and observability overlays ──────────────────────────────── */
  :where(.hpt-root .hpt-overlay-inset) { padding: 0.25rem; }
  :where(.hpt-root .hpt-drop-center), :where(.hpt-root .hpt-landing) { border-radius: 0.375rem; }
  :where(.hpt-root .hpt-overlay-outlined) { border: 1px solid; }
  :where(.hpt-root .hpt-drop-refused) { position: absolute; inset: 0.5rem; border: 1px solid rgba(253, 164, 175, 0.8); border-radius: 0.375rem; background: rgba(251, 113, 133, 0.15); }
  :where(.hpt-root .hpt-overlay-label) {
    position: absolute; left: 0.5rem; top: 0.5rem; border: 1px solid; border-radius: 0.25rem; padding: 0.125rem 0.375rem;
    font-family: var(--hpt-font-mono); font-size: 9px; text-transform: uppercase; letter-spacing: 0.14em; color: #ffffff;
  }
  :where(.hpt-root .hpt-overlay-label-preview) { border-color: rgba(165, 243, 252, 0.7); background: rgba(6, 182, 212, 0.25); color: #ecfeff; }
  :where(.hpt-root .hpt-overlay-label-intent) { border-color: rgba(165, 243, 252, 0.6); background: rgba(6, 182, 212, 0.2); color: #ecfeff; }
  :where(.hpt-root .hpt-overlay-label-refused) { border-color: rgba(253, 164, 175, 0.7); background: rgba(244, 63, 94, 0.2); color: #fff1f2; }
  :where(.hpt-root .hpt-overlay-label-landing) { letter-spacing: 0.12em; }
  :where(.hpt-root .hpt-zone-frame) { border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 0.5rem; background: rgba(0, 0, 0, 0.1); }
  :where(.hpt-root .hpt-zone-label) {
    position: absolute; border: 1px solid rgba(0, 0, 0, 0.3); border-radius: 0.25rem; background: rgba(0, 0, 0, 0.45); padding: 0 0.25rem;
    font-family: var(--hpt-font-mono); font-size: 8px; text-transform: uppercase; letter-spacing: 0.12em; color: #ffffff;
  }
  :where(.hpt-root .hpt-zone-label-left) { left: 0.25rem; top: 50%; transform: translateY(-50%); }
  :where(.hpt-root .hpt-zone-label-right) { right: 0.25rem; top: 50%; transform: translateY(-50%); }
  :where(.hpt-root .hpt-zone-label-top) { left: 50%; top: 0.25rem; transform: translateX(-50%); }
  :where(.hpt-root .hpt-zone-label-bottom) { left: 50%; bottom: 0.25rem; transform: translateX(-50%); }
  :where(.hpt-root .hpt-zone-label-center) { left: 50%; top: 50%; transform: translate(-50%, -50%); }
  :where(.hpt-root .hpt-zone-note) {
    position: absolute; left: 0.25rem; right: 0.25rem; bottom: 0.25rem; border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 0.25rem; background: rgba(0, 0, 0, 0.55); padding: 0.125rem 0.375rem;
    font-family: var(--hpt-font-mono); font-size: 8px; text-transform: uppercase; letter-spacing: 0.1em; color: #e2e8f0;
  }
  @media (prefers-reduced-motion: reduce) {
    :where(.hpt-root .hpt-key), :where(.hpt-root .hpt-size-key), :where(.hpt-root .hpt-chip), :where(.hpt-root .hpt-switcher-key), :where(.hpt-root .hpt-tab), :where(.hpt-root .hpt-swatch) { transition: none; }
  }
}
`;
