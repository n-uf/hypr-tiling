/** The theme sheet's head: the built-in themes and accents as `--hpt-*` custom properties. Its text is `styles/hypr-tiling.css`'s: change both. */
export const HYPR_TILING_TOKENS_CSS: string = `/*
 * @n-uf/hypr-tiling — core chrome primitives & built-in themes.
 * Pure CSS custom properties (--hpt-*) inside @layer base with zero-specificity
 * :where(...) selectors. Standalone CSS with no framework utilities or overrides.
 */
@layer base {
  /* ── Base font & default accent (cyan) ──────────────────────────────────── */
  :where(.hpt-root) {
    --hpt-font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
    --hpt-accent-swatch: #22d3ee; --hpt-accent-surface-border: rgba(34, 211, 238, 0.4); --hpt-accent-surface-shadow: rgba(6, 182, 212, 0.15);
    --hpt-accent-text: #a5f3fc; --hpt-accent-text-strong: #cffafe; --hpt-accent-focus-border: #a5f3fc; --hpt-accent-focus-ring: #67e8f9;
    --hpt-accent-focus-glow: 0 0 0 1px rgba(165, 243, 252, 0.9), 0 0 28px rgba(34, 211, 238, 0.45);
    --hpt-accent-focus-glow-soft: 0 0 0 1px rgba(165, 243, 252, 0.55), 0 0 16px rgba(34, 211, 238, 0.24);
    --hpt-accent-pane-glow: 0 0 0 var(--hpt-compose-glow-spread) rgba(165, 243, 252, 0.55), 0 0 var(--hpt-compose-glow-blur) rgba(34, 211, 238, 0.24);
    --hpt-accent-tab-border: rgba(103, 232, 249, 0.7); --hpt-accent-tab-bg: rgba(6, 182, 212, 0.2); --hpt-accent-tab-bg-soft: rgba(6, 182, 212, 0.1);
  }

  /* ── Built-in theme: neon-terminal (default) ────────────────────────────── */
  /* A host's theme made from a built-in one keeps its variables: the root names it in data-hpt-theme-base. */
  :where(.hpt-root), :where(.hpt-root[data-hpt-theme="neon-terminal"]), :where(.hpt-root[data-hpt-theme-base="neon-terminal"]) {
    --hpt-root-bg: linear-gradient(180deg, rgba(39, 39, 42, 0.36), rgba(15, 15, 18, 0.66)); --hpt-root-radius: 0.75rem; --hpt-root-padding: 0.25rem;
    --hpt-compose-pane-border-mix: 100%; --hpt-compose-focus-border-mix: 100%; --hpt-compose-focus-solid-mix: 0%; --hpt-compose-tab-mix: 100%; --hpt-compose-tab-fill-mix: 100%;
    --hpt-compose-glow-spread: 1px; --hpt-compose-glow-blur: 16px; --hpt-compose-focus-shadow-under: 0 0 transparent;
    --hpt-compose-pane-border: rgba(34, 211, 238, 0.4); --hpt-compose-focus-border: rgba(34, 211, 238, 0.4);
    --hpt-compose-tab-border: rgba(103, 232, 249, 0.7); --hpt-compose-tab-bg: rgba(6, 182, 212, 0.2); --hpt-compose-tab-color: #cffafe;
    --hpt-viewport-bg: rgba(2, 6, 23, 0.5); --hpt-viewport-radius: 0.5rem;
    --hpt-pane-bg: linear-gradient(155deg, rgba(48, 53, 66, 0.55), rgba(12, 14, 19, 0.66)); --hpt-pane-radius: 1rem; --hpt-pane-border-width: 0px; --hpt-pane-border-color: rgba(34, 211, 238, 0.4);
    --hpt-pane-shadow: 0 12px 30px -16px rgba(2, 6, 23, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.08), inset 0 0 0 1px rgba(255, 255, 255, 0.05); --hpt-pane-backdrop: blur(12px) saturate(1.25);
    --hpt-pane-focus-border-color: rgba(34, 211, 238, 0.4); --hpt-pane-focus-shadow: 0 0 0 1px rgba(165, 243, 252, 0.55), 0 0 16px rgba(34, 211, 238, 0.24);
    --hpt-pane-body-padding: 0.375rem 0.75rem; --hpt-pane-body-font: var(--hpt-font-mono); --hpt-pane-body-size: 11px; --hpt-pane-body-leading: 1.25rem;
    --hpt-pane-body-color: #e2e8f0; --hpt-pane-subtitle-color: #94a3b8; --hpt-pane-invalid-ring: 0 0 0 2px rgba(253, 164, 175, 0.6); --hpt-label-surface: var(--hpt-pane-bg);
    --hpt-header-min-height: 42px; --hpt-header-padding: 0.375rem 0.75rem; --hpt-header-border: rgba(255, 255, 255, 0.07); --hpt-header-bg: rgba(255, 255, 255, 0.04); --hpt-header-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05);
    --hpt-header-focused-border: rgba(165, 243, 252, 0.25); --hpt-header-focused-bg: rgba(6, 182, 212, 0.06); --hpt-header-focused-shadow: inset 0 1px 0 rgba(56, 189, 248, 0.1);
    --hpt-header-title-weight: 600; --hpt-header-title-tracking: 0.16em; --hpt-header-title-color: #a5f3fc; --hpt-header-selected-outline: 1px dashed rgba(203, 213, 225, 0.5);
    --hpt-selected-badge-border: rgba(203, 213, 225, 0.4); --hpt-selected-badge-bg: rgba(226, 232, 240, 0.1); --hpt-selected-badge-color: #e2e8f0;
    --hpt-control-border: rgba(255, 255, 255, 0.2); --hpt-control-bg: rgba(2, 6, 23, 0.7); --hpt-control-color: #cbd5e1; --hpt-control-focus-ring: 0 0 0 2px rgba(103, 232, 249, 0.6); --hpt-control-dim: 0.38;
    --hpt-control-hover-border: rgba(165, 243, 252, 0.35); --hpt-control-hover-bg: rgba(34, 211, 238, 0.1); --hpt-control-hover-color: #ecfeff;
    --hpt-control-active-border: rgba(207, 250, 254, 0.6); --hpt-control-active-bg: rgba(34, 211, 238, 0.15); --hpt-control-active-color: #ecfeff; --hpt-control-active-shadow: 0 0 8px rgba(34, 211, 238, 0.2);
    --hpt-drag-lifted-filter: drop-shadow(0 26px 32px rgba(2, 6, 23, 0.7)); --hpt-drop-indicator-radius: 1rem; --hpt-drop-indicator-border: rgba(253, 186, 116, 0.8); --hpt-drop-indicator-bg: rgba(251, 146, 60, 0.14);
    --hpt-drop-indicator-shadow: 0 0 0 3px rgba(251, 146, 60, 0.16), 0 0 28px rgba(251, 146, 60, 0.35); --hpt-source-pane-opacity: 0.7; --hpt-drop-intent-radius: 0.5rem; --hpt-cursor-badge-backdrop: blur(1px);
    --hpt-cursor-valid-border: rgba(103, 232, 249, 0.8); --hpt-cursor-valid-bg: rgba(6, 182, 212, 0.2); --hpt-cursor-valid-color: #cffafe; --hpt-cursor-valid-shadow: 0 0 14px rgba(34, 211, 238, 0.55);
    --hpt-cursor-invalid-border: rgba(251, 113, 133, 0.8); --hpt-cursor-invalid-bg: rgba(244, 63, 94, 0.2); --hpt-cursor-invalid-color: #ffe4e6; --hpt-cursor-invalid-shadow: 0 0 14px rgba(244, 63, 94, 0.5);
    --hpt-cursor-neutral-border: rgba(203, 213, 225, 0.7); --hpt-cursor-neutral-bg: rgba(15, 23, 42, 0.7); --hpt-cursor-neutral-color: #f1f5f9; --hpt-cursor-neutral-shadow: 0 4px 12px rgba(2, 6, 23, 0.55);
    --hpt-divider-radius: 0.25rem; --hpt-divider-focus-ring: 0 0 0 2px rgba(103, 232, 249, 0.6); --hpt-divider-bg: rgba(255, 255, 255, 0.1); --hpt-divider-hover-bg: rgba(103, 232, 249, 0.3); --hpt-divider-static-bg: rgba(255, 255, 255, 0.04);
    --hpt-topbar-gap: 0.25rem; --hpt-topbar-radius: 0.75rem; --hpt-topbar-border: rgba(255, 255, 255, 0.1); --hpt-topbar-bg: rgba(24, 24, 27, 0.7); --hpt-topbar-padding: 0.375rem 0.5rem;
    --hpt-topbar-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 4px 14px rgba(0, 0, 0, 0.3); --hpt-topbar-backdrop: blur(8px);
    --hpt-topbar-title-size: 9px; --hpt-topbar-title-tracking: 0.16em; --hpt-topbar-title-color: #cbd5e1; --hpt-topbar-group-border: rgba(255, 255, 255, 0.1); --hpt-topbar-group-bg: rgba(9, 9, 11, 0.6);
    --hpt-tab-padding: 0.25rem 0.5rem; --hpt-tab-tracking: 0.1em; --hpt-tab-border: rgba(255, 255, 255, 0.15); --hpt-tab-bg: rgba(9, 9, 11, 0.8); --hpt-tab-color: #cbd5e1;
    --hpt-tab-hover-border: rgba(255, 255, 255, 0.3); --hpt-tab-hover-color: #f1f5f9; --hpt-tab-active-border: rgba(103, 232, 249, 0.7); --hpt-tab-active-bg: rgba(6, 182, 212, 0.2); --hpt-tab-active-color: #cffafe;
    --hpt-switcher-radius: 1rem; --hpt-switcher-border: rgba(255, 255, 255, 0.15); --hpt-switcher-bg: rgba(2, 6, 23, 0.85); --hpt-switcher-padding: 0.75rem 1rem; --hpt-switcher-shadow: 0 16px 44px rgba(2, 6, 23, 0.6); --hpt-switcher-backdrop: blur(8px);
    --hpt-switcher-item-border: rgba(255, 255, 255, 0.1); --hpt-switcher-item-bg: rgba(2, 6, 23, 0.8); --hpt-switcher-item-color: #94a3b8;
    --hpt-transition-duration: 200ms; --hpt-transition-easing: cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  /* ── Built-in theme: clean-flat ─────────────────────────────────────────── */
  :where(.hpt-root[data-hpt-theme="clean-flat"]), :where(.hpt-root[data-hpt-theme-base="clean-flat"]) {
    --hpt-root-bg: transparent; --hpt-root-radius: 0.5rem; --hpt-root-padding: 0px;
    --hpt-compose-pane-border-mix: 0%; --hpt-compose-focus-border-mix: 100%; --hpt-compose-focus-solid-mix: 100%; --hpt-compose-tab-mix: 100%; --hpt-compose-tab-fill-mix: 0%;
    --hpt-compose-glow-spread: 0px; --hpt-compose-glow-blur: 0px; --hpt-compose-focus-shadow-under: 0 1px 2px 0 rgba(0, 0, 0, 0.05);
    --hpt-compose-pane-border: rgba(51, 65, 85, 0.5); --hpt-compose-focus-border: #a5f3fc;
    --hpt-compose-tab-border: rgba(103, 232, 249, 0.7); --hpt-compose-tab-bg: rgba(6, 182, 212, 0.1); --hpt-compose-tab-color: #cffafe;
    --hpt-viewport-bg: transparent; --hpt-viewport-radius: 0px;
    --hpt-pane-bg: rgba(30, 41, 59, 0.4); --hpt-pane-radius: 0.5rem; --hpt-pane-border-width: 1px; --hpt-pane-border-color: rgba(51, 65, 85, 0.5);
    --hpt-pane-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.05); --hpt-pane-backdrop: none;
    --hpt-pane-focus-border-color: #a5f3fc; --hpt-pane-focus-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.05);
    --hpt-pane-body-padding: 0.375rem 0.75rem; --hpt-pane-body-font: var(--hpt-font-mono); --hpt-pane-body-size: 11px; --hpt-pane-body-leading: 1.25rem;
    --hpt-pane-body-color: #cbd5e1; --hpt-pane-subtitle-color: #64748b; --hpt-pane-invalid-ring: 0 0 0 2px rgba(251, 113, 133, 0.6); --hpt-label-surface: #0f172a;
    --hpt-header-min-height: 42px; --hpt-header-padding: 0.375rem 0.75rem; --hpt-header-border: rgba(51, 65, 85, 0.5); --hpt-header-bg: rgba(30, 41, 59, 0.3); --hpt-header-shadow: none;
    --hpt-header-focused-border: rgba(148, 163, 184, 0.4); --hpt-header-focused-bg: rgba(51, 65, 85, 0.3); --hpt-header-focused-shadow: none;
    --hpt-header-title-weight: 600; --hpt-header-title-tracking: 0.12em; --hpt-header-title-color: #a5f3fc; --hpt-header-selected-outline: 1px dashed rgba(148, 163, 184, 0.6);
    --hpt-selected-badge-border: rgba(148, 163, 184, 0.5); --hpt-selected-badge-bg: rgba(71, 85, 105, 0.4); --hpt-selected-badge-color: #f1f5f9;
    --hpt-control-border: #334155; --hpt-control-bg: rgba(30, 41, 59, 0.6); --hpt-control-color: #94a3b8; --hpt-control-focus-ring: 0 0 0 2px rgba(148, 163, 184, 0.6); --hpt-control-dim: 0.38;
    --hpt-control-hover-border: #64748b; --hpt-control-hover-bg: rgba(51, 65, 85, 0.6); --hpt-control-hover-color: #f1f5f9;
    --hpt-control-active-border: rgba(148, 163, 184, 0.6); --hpt-control-active-bg: rgba(71, 85, 105, 0.4); --hpt-control-active-color: #f1f5f9; --hpt-control-active-shadow: 0 0 transparent;
    --hpt-drag-lifted-filter: drop-shadow(0 18px 24px rgba(0, 0, 0, 0.45)); --hpt-drop-indicator-radius: 0.5rem; --hpt-drop-indicator-border: rgba(251, 146, 60, 0.8); --hpt-drop-indicator-bg: rgba(251, 146, 60, 0.12);
    --hpt-drop-indicator-shadow: 0 0 0 3px rgba(251, 146, 60, 0.14), 0 0 24px rgba(251, 146, 60, 0.3); --hpt-source-pane-opacity: 0.6; --hpt-drop-intent-radius: 0.5rem; --hpt-cursor-badge-backdrop: blur(1px);
    --hpt-cursor-valid-border: rgba(103, 232, 249, 0.8); --hpt-cursor-valid-bg: rgba(6, 182, 212, 0.2); --hpt-cursor-valid-color: #cffafe; --hpt-cursor-valid-shadow: 0 0 14px rgba(34, 211, 238, 0.55);
    --hpt-cursor-invalid-border: rgba(251, 113, 133, 0.8); --hpt-cursor-invalid-bg: rgba(244, 63, 94, 0.2); --hpt-cursor-invalid-color: #ffe4e6; --hpt-cursor-invalid-shadow: 0 0 14px rgba(244, 63, 94, 0.5);
    --hpt-cursor-neutral-border: rgba(203, 213, 225, 0.7); --hpt-cursor-neutral-bg: rgba(15, 23, 42, 0.7); --hpt-cursor-neutral-color: #f1f5f9; --hpt-cursor-neutral-shadow: 0 4px 12px rgba(2, 6, 23, 0.55);
    --hpt-divider-radius: 0.25rem; --hpt-divider-focus-ring: 0 0 0 2px rgba(148, 163, 184, 0.6); --hpt-divider-bg: rgba(71, 85, 105, 0.4); --hpt-divider-hover-bg: rgba(148, 163, 184, 0.6); --hpt-divider-static-bg: rgba(51, 65, 85, 0.3);
    --hpt-topbar-gap: 0.25rem; --hpt-topbar-radius: 0.5rem; --hpt-topbar-border: rgba(51, 65, 85, 0.6); --hpt-topbar-bg: #0f172a; --hpt-topbar-padding: 0.375rem 0.5rem;
    --hpt-topbar-shadow: none; --hpt-topbar-backdrop: none;
    --hpt-topbar-title-size: 9px; --hpt-topbar-title-tracking: 0.16em; --hpt-topbar-title-color: #94a3b8; --hpt-topbar-group-border: rgba(51, 65, 85, 0.6); --hpt-topbar-group-bg: rgba(30, 41, 59, 0.5);
    --hpt-tab-padding: 0.25rem 0.5rem; --hpt-tab-tracking: 0.1em; --hpt-tab-border: rgba(51, 65, 85, 0.6); --hpt-tab-bg: rgba(30, 41, 59, 0.4); --hpt-tab-color: #94a3b8;
    --hpt-tab-hover-border: #64748b; --hpt-tab-hover-color: #f1f5f9; --hpt-tab-active-border: rgba(103, 232, 249, 0.7); --hpt-tab-active-bg: rgba(6, 182, 212, 0.1); --hpt-tab-active-color: #cffafe;
    --hpt-switcher-radius: 0.5rem; --hpt-switcher-border: rgba(51, 65, 85, 0.6); --hpt-switcher-bg: #0f172a; --hpt-switcher-padding: 0.75rem 1rem; --hpt-switcher-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1); --hpt-switcher-backdrop: none;
    --hpt-switcher-item-border: rgba(51, 65, 85, 0.6); --hpt-switcher-item-bg: rgba(30, 41, 59, 0.4); --hpt-switcher-item-color: #94a3b8;
    --hpt-transition-duration: 200ms; --hpt-transition-easing: cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  /* ── Built-in theme: mosaic ─────────────────────────────────────────────── */
  :where(.hpt-root[data-hpt-theme="mosaic"]), :where(.hpt-root[data-hpt-theme-base="mosaic"]) {
    --hpt-root-bg: transparent; --hpt-root-radius: 0px; --hpt-root-padding: 0px;
    --hpt-compose-pane-border-mix: 0%; --hpt-compose-focus-border-mix: 0%; --hpt-compose-focus-solid-mix: 0%; --hpt-compose-tab-mix: 0%; --hpt-compose-tab-fill-mix: 0%;
    --hpt-compose-glow-spread: 0px; --hpt-compose-glow-blur: 0px; --hpt-compose-focus-shadow-under: 0 18px 40px -30px rgba(0, 0, 0, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.04);
    --hpt-compose-pane-border: rgba(255, 255, 255, 0.07); --hpt-compose-focus-border: rgba(252, 211, 77, 0.45);
    --hpt-compose-tab-border: rgba(252, 211, 77, 0.55); --hpt-compose-tab-bg: rgba(252, 211, 77, 0.1); --hpt-compose-tab-color: #fef3c7;
    --hpt-viewport-bg: transparent; --hpt-viewport-radius: 0px;
    --hpt-pane-bg: #121316; --hpt-pane-radius: 0.5rem; --hpt-pane-border-width: 1px; --hpt-pane-border-color: rgba(255, 255, 255, 0.07);
    --hpt-pane-shadow: 0 18px 40px -30px rgba(0, 0, 0, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.04); --hpt-pane-backdrop: none;
    --hpt-pane-focus-border-color: rgba(252, 211, 77, 0.45); --hpt-pane-focus-shadow: 0 18px 40px -30px rgba(0, 0, 0, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.04);
    --hpt-pane-body-padding: 0.75rem 1rem; --hpt-pane-body-font: inherit; --hpt-pane-body-size: 13px; --hpt-pane-body-leading: 1.5rem;
    --hpt-pane-body-color: #d6d3d1; --hpt-pane-subtitle-color: #78716c; --hpt-pane-invalid-ring: 0 0 0 2px rgba(253, 164, 175, 0.55); --hpt-label-surface: var(--hpt-pane-bg);
    --hpt-header-min-height: 40px; --hpt-header-padding: 0.5rem 0.875rem; --hpt-header-border: rgba(255, 255, 255, 0.06); --hpt-header-bg: rgba(255, 255, 255, 0.015); --hpt-header-shadow: none;
    --hpt-header-focused-border: rgba(252, 211, 77, 0.3); --hpt-header-focused-bg: rgba(252, 211, 77, 0.04); --hpt-header-focused-shadow: none;
    --hpt-header-title-weight: 500; --hpt-header-title-tracking: 0.18em; --hpt-header-title-color: #a5f3fc; --hpt-header-selected-outline: 1px dashed rgba(214, 211, 209, 0.45);
    --hpt-selected-badge-border: rgba(214, 211, 209, 0.4); --hpt-selected-badge-bg: rgba(231, 229, 228, 0.1); --hpt-selected-badge-color: #e7e5e4;
    --hpt-control-border: rgba(255, 255, 255, 0.12); --hpt-control-bg: rgba(255, 255, 255, 0.03); --hpt-control-color: #a8a29e; --hpt-control-focus-ring: 0 0 0 2px rgba(252, 211, 77, 0.55); --hpt-control-dim: 0.38;
    --hpt-control-hover-border: rgba(252, 211, 77, 0.4); --hpt-control-hover-bg: rgba(252, 211, 77, 0.1); --hpt-control-hover-color: #fef3c7;
    --hpt-control-active-border: rgba(253, 230, 138, 0.55); --hpt-control-active-bg: rgba(252, 211, 77, 0.15); --hpt-control-active-color: #fffbeb; --hpt-control-active-shadow: 0 0 transparent;
    --hpt-drag-lifted-filter: drop-shadow(0 18px 24px rgba(0, 0, 0, 0.45)); --hpt-drop-indicator-radius: 0.5rem; --hpt-drop-indicator-border: rgba(251, 146, 60, 0.8); --hpt-drop-indicator-bg: rgba(251, 146, 60, 0.12);
    --hpt-drop-indicator-shadow: 0 0 0 3px rgba(251, 146, 60, 0.14), 0 0 24px rgba(251, 146, 60, 0.3); --hpt-source-pane-opacity: 0.6; --hpt-drop-intent-radius: 0.5rem; --hpt-cursor-badge-backdrop: blur(1px);
    --hpt-cursor-valid-border: rgba(103, 232, 249, 0.8); --hpt-cursor-valid-bg: rgba(6, 182, 212, 0.2); --hpt-cursor-valid-color: #cffafe; --hpt-cursor-valid-shadow: 0 0 14px rgba(34, 211, 238, 0.55);
    --hpt-cursor-invalid-border: rgba(251, 113, 133, 0.8); --hpt-cursor-invalid-bg: rgba(244, 63, 94, 0.2); --hpt-cursor-invalid-color: #ffe4e6; --hpt-cursor-invalid-shadow: 0 0 14px rgba(244, 63, 94, 0.5);
    --hpt-cursor-neutral-border: rgba(203, 213, 225, 0.7); --hpt-cursor-neutral-bg: rgba(15, 23, 42, 0.7); --hpt-cursor-neutral-color: #f1f5f9; --hpt-cursor-neutral-shadow: 0 4px 12px rgba(2, 6, 23, 0.55);
    --hpt-divider-radius: 9999px; --hpt-divider-focus-ring: 0 0 0 2px rgba(252, 211, 77, 0.55); --hpt-divider-bg: rgba(255, 255, 255, 0.06); --hpt-divider-hover-bg: rgba(252, 211, 77, 0.45); --hpt-divider-static-bg: rgba(255, 255, 255, 0.04);
    --hpt-topbar-gap: 0.5rem; --hpt-topbar-radius: 0.5rem; --hpt-topbar-border: rgba(255, 255, 255, 0.07); --hpt-topbar-bg: rgba(18, 19, 22, 0.9); --hpt-topbar-padding: 0.375rem 0.75rem;
    --hpt-topbar-shadow: 0 14px 36px -30px rgba(0, 0, 0, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.04); --hpt-topbar-backdrop: blur(8px);
    --hpt-topbar-title-size: 10px; --hpt-topbar-title-tracking: 0.3em; --hpt-topbar-title-color: rgba(253, 230, 138, 0.7); --hpt-topbar-group-border: rgba(255, 255, 255, 0.07); --hpt-topbar-group-bg: rgba(255, 255, 255, 0.02);
    --hpt-tab-padding: 0.25rem 0.625rem; --hpt-tab-tracking: 0.14em; --hpt-tab-border: rgba(255, 255, 255, 0.07); --hpt-tab-bg: rgba(255, 255, 255, 0.02); --hpt-tab-color: #a8a29e;
    --hpt-tab-hover-border: rgba(255, 255, 255, 0.2); --hpt-tab-hover-color: #f5f5f4; --hpt-tab-active-border: rgba(252, 211, 77, 0.55); --hpt-tab-active-bg: rgba(252, 211, 77, 0.1); --hpt-tab-active-color: #fef3c7;
    --hpt-switcher-radius: 0.5rem; --hpt-switcher-border: rgba(255, 255, 255, 0.1); --hpt-switcher-bg: #121316; --hpt-switcher-padding: 1rem 1.25rem; --hpt-switcher-shadow: 0 30px 70px -24px rgba(0, 0, 0, 0.95); --hpt-switcher-backdrop: none;
    --hpt-switcher-item-border: rgba(255, 255, 255, 0.07); --hpt-switcher-item-bg: rgba(255, 255, 255, 0.02); --hpt-switcher-item-color: #a8a29e;
    --hpt-transition-duration: 200ms; --hpt-transition-easing: cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  /* ── A host's theme with no built-in one under it: neutral drag marks ───── */
  :where(.hpt-root[data-hpt-theme-base="custom"]) {
    --hpt-drag-lifted-filter: drop-shadow(0 18px 24px rgba(0, 0, 0, 0.45)); --hpt-drop-indicator-radius: 0.5rem; --hpt-drop-indicator-border: rgba(251, 146, 60, 0.8); --hpt-drop-indicator-bg: rgba(251, 146, 60, 0.12);
    --hpt-drop-indicator-shadow: 0 0 0 3px rgba(251, 146, 60, 0.14), 0 0 24px rgba(251, 146, 60, 0.3); --hpt-source-pane-opacity: 0.6;
  }

  /* ── Per-pane / per-tab accent palettes ─────────────────────────────────── */
  :where(.hpt-root[data-hpt-accent="cyan"]), :where(.hpt-root [data-hpt-accent="cyan"]), :where(.hpt-root .hpt-accent-cyan) {
    --hpt-accent-swatch: #22d3ee; --hpt-accent-surface-border: rgba(34, 211, 238, 0.4); --hpt-accent-surface-shadow: rgba(6, 182, 212, 0.15);
    --hpt-accent-text: #a5f3fc; --hpt-accent-text-strong: #cffafe; --hpt-accent-focus-border: #a5f3fc; --hpt-accent-focus-ring: #67e8f9;
    --hpt-accent-focus-glow: 0 0 0 1px rgba(165, 243, 252, 0.9), 0 0 28px rgba(34, 211, 238, 0.45);
    --hpt-accent-focus-glow-soft: 0 0 0 1px rgba(165, 243, 252, 0.55), 0 0 16px rgba(34, 211, 238, 0.24);
    --hpt-accent-pane-glow: 0 0 0 var(--hpt-compose-glow-spread) rgba(165, 243, 252, 0.55), 0 0 var(--hpt-compose-glow-blur) rgba(34, 211, 238, 0.24);
    --hpt-accent-tab-border: rgba(103, 232, 249, 0.7); --hpt-accent-tab-bg: rgba(6, 182, 212, 0.2); --hpt-accent-tab-bg-soft: rgba(6, 182, 212, 0.1);
  }
  :where(.hpt-root[data-hpt-accent="sky"]), :where(.hpt-root [data-hpt-accent="sky"]), :where(.hpt-root .hpt-accent-sky) {
    --hpt-accent-swatch: #38bdf8; --hpt-accent-surface-border: rgba(56, 189, 248, 0.4); --hpt-accent-surface-shadow: rgba(14, 165, 233, 0.15);
    --hpt-accent-text: #bae6fd; --hpt-accent-text-strong: #e0f2fe; --hpt-accent-focus-border: #bae6fd; --hpt-accent-focus-ring: #7dd3fc;
    --hpt-accent-focus-glow: 0 0 0 1px rgba(186, 230, 253, 0.9), 0 0 28px rgba(14, 165, 233, 0.45);
    --hpt-accent-focus-glow-soft: 0 0 0 1px rgba(186, 230, 253, 0.55), 0 0 16px rgba(14, 165, 233, 0.24);
    --hpt-accent-pane-glow: 0 0 0 var(--hpt-compose-glow-spread) rgba(186, 230, 253, 0.55), 0 0 var(--hpt-compose-glow-blur) rgba(14, 165, 233, 0.24);
    --hpt-accent-tab-border: rgba(125, 211, 252, 0.7); --hpt-accent-tab-bg: rgba(14, 165, 233, 0.2); --hpt-accent-tab-bg-soft: rgba(14, 165, 233, 0.1);
  }
  :where(.hpt-root[data-hpt-accent="violet"]), :where(.hpt-root [data-hpt-accent="violet"]), :where(.hpt-root .hpt-accent-violet) {
    --hpt-accent-swatch: #a78bfa; --hpt-accent-surface-border: rgba(167, 139, 250, 0.4); --hpt-accent-surface-shadow: rgba(139, 92, 246, 0.15);
    --hpt-accent-text: #ddd6fe; --hpt-accent-text-strong: #ede9fe; --hpt-accent-focus-border: #ddd6fe; --hpt-accent-focus-ring: #c4b5fd;
    --hpt-accent-focus-glow: 0 0 0 1px rgba(196, 181, 253, 0.9), 0 0 28px rgba(139, 92, 246, 0.45);
    --hpt-accent-focus-glow-soft: 0 0 0 1px rgba(196, 181, 253, 0.55), 0 0 16px rgba(139, 92, 246, 0.24);
    --hpt-accent-pane-glow: 0 0 0 var(--hpt-compose-glow-spread) rgba(196, 181, 253, 0.55), 0 0 var(--hpt-compose-glow-blur) rgba(139, 92, 246, 0.24);
    --hpt-accent-tab-border: rgba(196, 181, 253, 0.7); --hpt-accent-tab-bg: rgba(139, 92, 246, 0.2); --hpt-accent-tab-bg-soft: rgba(139, 92, 246, 0.1);
  }
  :where(.hpt-root[data-hpt-accent="indigo"]), :where(.hpt-root [data-hpt-accent="indigo"]), :where(.hpt-root .hpt-accent-indigo) {
    --hpt-accent-swatch: #818cf8; --hpt-accent-surface-border: rgba(129, 140, 248, 0.4); --hpt-accent-surface-shadow: rgba(99, 102, 241, 0.15);
    --hpt-accent-text: #c7d2fe; --hpt-accent-text-strong: #e0e7ff; --hpt-accent-focus-border: #c7d2fe; --hpt-accent-focus-ring: #a5b4fc;
    --hpt-accent-focus-glow: 0 0 0 1px rgba(199, 210, 254, 0.9), 0 0 28px rgba(99, 102, 241, 0.45);
    --hpt-accent-focus-glow-soft: 0 0 0 1px rgba(199, 210, 254, 0.55), 0 0 16px rgba(99, 102, 241, 0.24);
    --hpt-accent-pane-glow: 0 0 0 var(--hpt-compose-glow-spread) rgba(199, 210, 254, 0.55), 0 0 var(--hpt-compose-glow-blur) rgba(99, 102, 241, 0.24);
    --hpt-accent-tab-border: rgba(165, 180, 252, 0.7); --hpt-accent-tab-bg: rgba(99, 102, 241, 0.2); --hpt-accent-tab-bg-soft: rgba(99, 102, 241, 0.1);
  }
  :where(.hpt-root[data-hpt-accent="emerald"]), :where(.hpt-root [data-hpt-accent="emerald"]), :where(.hpt-root .hpt-accent-emerald) {
    --hpt-accent-swatch: #34d399; --hpt-accent-surface-border: rgba(52, 211, 153, 0.4); --hpt-accent-surface-shadow: rgba(16, 185, 129, 0.15);
    --hpt-accent-text: #a7f3d0; --hpt-accent-text-strong: #d1fae5; --hpt-accent-focus-border: #a7f3d0; --hpt-accent-focus-ring: #6ee7b7;
    --hpt-accent-focus-glow: 0 0 0 1px rgba(167, 243, 208, 0.9), 0 0 28px rgba(16, 185, 129, 0.45);
    --hpt-accent-focus-glow-soft: 0 0 0 1px rgba(167, 243, 208, 0.55), 0 0 16px rgba(16, 185, 129, 0.24);
    --hpt-accent-pane-glow: 0 0 0 var(--hpt-compose-glow-spread) rgba(167, 243, 208, 0.55), 0 0 var(--hpt-compose-glow-blur) rgba(16, 185, 129, 0.24);
    --hpt-accent-tab-border: rgba(110, 231, 183, 0.7); --hpt-accent-tab-bg: rgba(16, 185, 129, 0.2); --hpt-accent-tab-bg-soft: rgba(16, 185, 129, 0.1);
  }
  :where(.hpt-root[data-hpt-accent="amber"]), :where(.hpt-root [data-hpt-accent="amber"]), :where(.hpt-root .hpt-accent-amber) {
    --hpt-accent-swatch: #fbbf24; --hpt-accent-surface-border: rgba(251, 191, 36, 0.4); --hpt-accent-surface-shadow: rgba(245, 158, 11, 0.15);
    --hpt-accent-text: #fde68a; --hpt-accent-text-strong: #fef3c7; --hpt-accent-focus-border: #fde68a; --hpt-accent-focus-ring: #fcd34d;
    --hpt-accent-focus-glow: 0 0 0 1px rgba(253, 230, 138, 0.9), 0 0 28px rgba(245, 158, 11, 0.45);
    --hpt-accent-focus-glow-soft: 0 0 0 1px rgba(253, 230, 138, 0.55), 0 0 16px rgba(245, 158, 11, 0.24);
    --hpt-accent-pane-glow: 0 0 0 var(--hpt-compose-glow-spread) rgba(253, 230, 138, 0.55), 0 0 var(--hpt-compose-glow-blur) rgba(245, 158, 11, 0.24);
    --hpt-accent-tab-border: rgba(252, 211, 77, 0.7); --hpt-accent-tab-bg: rgba(245, 158, 11, 0.2); --hpt-accent-tab-bg-soft: rgba(245, 158, 11, 0.1);
  }
  :where(.hpt-root[data-hpt-accent="rose"]), :where(.hpt-root [data-hpt-accent="rose"]), :where(.hpt-root .hpt-accent-rose) {
    --hpt-accent-swatch: #fb7185; --hpt-accent-surface-border: rgba(251, 113, 133, 0.4); --hpt-accent-surface-shadow: rgba(244, 63, 94, 0.15);
    --hpt-accent-text: #fecdd3; --hpt-accent-text-strong: #ffe4e6; --hpt-accent-focus-border: #fecdd3; --hpt-accent-focus-ring: #fda4af;
    --hpt-accent-focus-glow: 0 0 0 1px rgba(254, 205, 211, 0.9), 0 0 28px rgba(244, 63, 94, 0.45);
    --hpt-accent-focus-glow-soft: 0 0 0 1px rgba(254, 205, 211, 0.55), 0 0 16px rgba(244, 63, 94, 0.24);
    --hpt-accent-pane-glow: 0 0 0 var(--hpt-compose-glow-spread) rgba(254, 205, 211, 0.55), 0 0 var(--hpt-compose-glow-blur) rgba(244, 63, 94, 0.24);
    --hpt-accent-tab-border: rgba(253, 164, 175, 0.7); --hpt-accent-tab-bg: rgba(244, 63, 94, 0.2); --hpt-accent-tab-bg-soft: rgba(244, 63, 94, 0.1);
  }
  :where(.hpt-root[data-hpt-accent="pink"]), :where(.hpt-root [data-hpt-accent="pink"]), :where(.hpt-root .hpt-accent-pink) {
    --hpt-accent-swatch: #f472b6; --hpt-accent-surface-border: rgba(244, 114, 182, 0.4); --hpt-accent-surface-shadow: rgba(236, 72, 153, 0.15);
    --hpt-accent-text: #fbcfe8; --hpt-accent-text-strong: #fce7f3; --hpt-accent-focus-border: #fbcfe8; --hpt-accent-focus-ring: #f9a8d4;
    --hpt-accent-focus-glow: 0 0 0 1px rgba(251, 207, 232, 0.9), 0 0 28px rgba(236, 72, 153, 0.45);
    --hpt-accent-focus-glow-soft: 0 0 0 1px rgba(251, 207, 232, 0.55), 0 0 16px rgba(236, 72, 153, 0.24);
    --hpt-accent-pane-glow: 0 0 0 var(--hpt-compose-glow-spread) rgba(251, 207, 232, 0.55), 0 0 var(--hpt-compose-glow-blur) rgba(236, 72, 153, 0.24);
    --hpt-accent-tab-border: rgba(249, 168, 212, 0.7); --hpt-accent-tab-bg: rgba(236, 72, 153, 0.2); --hpt-accent-tab-bg-soft: rgba(236, 72, 153, 0.1);
  }

  /* ── Theme-specific accent composition on accented elements ─────────────── */
  /* The nearest themed root supplies the --hpt-compose-* recipe by inheritance. */
  :where(.hpt-root[data-hpt-accent]), :where(.hpt-root [data-hpt-accent]),
  :where(.hpt-root .hpt-accent-cyan), :where(.hpt-root .hpt-accent-sky), :where(.hpt-root .hpt-accent-violet), :where(.hpt-root .hpt-accent-indigo),
  :where(.hpt-root .hpt-accent-emerald), :where(.hpt-root .hpt-accent-amber), :where(.hpt-root .hpt-accent-rose), :where(.hpt-root .hpt-accent-pink) {
    --hpt-header-title-color: var(--hpt-accent-text);
    --hpt-pane-border-color: color-mix(in srgb, var(--hpt-accent-surface-border) var(--hpt-compose-pane-border-mix), var(--hpt-compose-pane-border));
    --hpt-pane-focus-border-color: color-mix(in srgb, color-mix(in srgb, var(--hpt-accent-focus-border) var(--hpt-compose-focus-solid-mix), var(--hpt-accent-surface-border)) var(--hpt-compose-focus-border-mix), var(--hpt-compose-focus-border));
    --hpt-pane-focus-shadow: var(--hpt-accent-pane-glow), var(--hpt-compose-focus-shadow-under);
    --hpt-tab-active-border: color-mix(in srgb, var(--hpt-accent-tab-border) var(--hpt-compose-tab-mix), var(--hpt-compose-tab-border));
    --hpt-tab-active-bg: color-mix(in srgb, color-mix(in srgb, var(--hpt-accent-tab-bg) var(--hpt-compose-tab-fill-mix), var(--hpt-accent-tab-bg-soft)) var(--hpt-compose-tab-mix), var(--hpt-compose-tab-bg));
    --hpt-tab-active-color: color-mix(in srgb, var(--hpt-accent-text-strong) var(--hpt-compose-tab-mix), var(--hpt-compose-tab-color));
  }

`;
