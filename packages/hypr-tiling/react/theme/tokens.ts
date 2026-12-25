import type { TilingThemeId, TilingTileAccent } from "../../engine/types";

/**
 * `TilingThemeId` (the closed built-in-theme union) is defined in `engine/types`
 * as the central contract and re-exported here alongside the theme tokens.
 */
export type { TilingThemeId, TilingTileAccent };

/** Renderer-root + viewport surfaces. */
export interface TilingThemeRootTokens {
  /** Outer renderer container: bg/gradient, radius, padding, outline. */
  readonly container: string;
  /** Inner viewport (where the pane tree lays out): bg + radius. */
  readonly viewport: string;
}

/** Pane host shell surfaces + interaction-state rings. */
export interface TilingThemePaneShellTokens {
  /** Pane article shell: bg/gradient, radius, shadow/rim, backdrop-filter. */
  readonly surface: string;
  /** Pane body scroll region text color/leading. */
  readonly bodyText: string;
  /** Pane subtitle text color. */
  readonly subtitleText: string;
  /** Ring on an invalid drop target. */
  readonly invalidDropRing: string;
}

/** Pane header chrome — resting + focused + the per-pane control buttons. */
export interface TilingThemePaneHeaderTokens {
  /** Resting header bar: border-b, bg, inset sheen. */
  readonly base: string;
  /** Additive classes when the pane is focused. */
  readonly focused: string;
  /** Pane title base typography (accent color applied separately). */
  readonly titleText: string;
  /** Resting header control button (maximize etc.), live or refused. */
  readonly controlIdle: string;
  /** Keyboard focus look of header controls (always applied when present). */
  readonly controlFocus?: string;
  /** Active/pressed header control button, live or refused. */
  readonly controlActive: string;
  /** Hover/press/cursor classes applied only to live idle header controls. */
  readonly controlIdleEnabled?: string;
  /** Hover/press/cursor classes applied only to live pressed header controls. */
  readonly controlActiveEnabled?: string;
  /** Classes applied to refused header controls alongside `aria-disabled="true"`. */
  readonly controlDisabled?: string;
  /** Additive neutral header classes when the pane is multi-selected. */
  readonly selected: string;
  /** Neutral "selected" check affordance rendered in a multi-selected header. */
  readonly selectedBadge: string;
}

/**
 * Drag-state chrome — how the rearrange drag looks around the pane shell.
 * `TilingTheme.dragChrome` is optional and partial; `resolveDragChrome(theme)`
 * fills omitted tokens from neutral defaults.
 */
export interface TilingThemeDragChromeTokens {
  /** Dragged pane leaf wrapper elevation from lift until drop settle ends. */
  readonly liftedPane: string;
  /** Drop indicator box drawn at the exact rect the dragged pane will land in. */
  readonly dropIndicator: string;
  /** Picked-up source pane dim in preview drag mode. */
  readonly sourcePane: string;
  /** Resolved drop-target leaf wrapper highlight (default `""`). */
  readonly dropTarget: string;
  /** Default tile drop-intent overlay frame: radius + border width. */
  readonly dropIntentLayer: string;
  /** Pointer-pinned drag-cursor badge shape + base classes. */
  readonly cursorBadge: string;
  /** Cursor badge colors over a committable target. */
  readonly cursorBadgeValid: string;
  /** Cursor badge colors over a blocked target. */
  readonly cursorBadgeInvalid: string;
  /** Cursor badge colors with no target (grip). */
  readonly cursorBadgeNeutral: string;
}

/**
 * Workspace-switch motion tokens. Optional + partial — omitted fields resolve
 * through {@link resolveWorkspaceTransition} to the library defaults.
 */
export interface TilingThemeWorkspaceTransitionTokens {
  /** Timed commit / cancel duration in milliseconds. Default 200. */
  readonly durationMs: number;
  /** CSS `<easing-function>` for the timed curve. */
  readonly easing: string;
}

/** Split-divider / gap handle chrome across visible + hidden states. */
export interface TilingThemeDividerTokens {
  /** Structural base incl. `box-border`, `bg-clip-content`, focus-visible ring. */
  readonly base: string;
  /** Visible + resizable handle (resting + hover). */
  readonly visibleInteractive: string;
  /** Visible but resize-disabled handle. */
  readonly visibleStatic: string;
  /** Hidden handle (no chrome, hit-area only). */
  readonly hidden: string;
}

/** Top-bar / tab-strip chrome. */
export interface TilingThemeTopBarTokens {
  /** Tab-strip container: border, bg, shadow, backdrop. */
  readonly container: string;
  /** Strip title text. */
  readonly titleText: string;
  /** Accent-picker group wrapper. */
  readonly pickerGroup: string;
  /** Switcher-control group wrapper (theme picker etc.). */
  readonly controlGroup: string;
  /** Tab chip base typography/layout. */
  readonly tabBase: string;
  /** Inactive tab chip. */
  readonly tabInactive: string;
  /** Centered pane-switcher overlay card. */
  readonly switcherCard: string;
  /** Switcher card when the pane is NOT selected. */
  readonly switcherCardInactive: string;
}

/** Tokens for a tab group's box. */
export interface TilingThemeGroupTokens {
  /** Classes on the group's box (its strip and its drawn member). */
  readonly frame?: string;
}

/** Tokens for the spines of a folded layout. */
export interface TilingThemeFoldTokens {
  /** Every spine segment's look, at rest and when it cannot open. */
  readonly spine?: string;
  /** Hover, press, and pointer cursor classes for a spine that opens. */
  readonly spineEnabled?: string;
}

/**
 * A complete theme: static surface token groups plus accent-composition
 * resolvers deciding how per-pane accents tint themed chrome.
 */
export interface TilingTheme {
  /** Built-in `TilingThemeId` or consumer-authored id string. */
  readonly id: TilingThemeId | (string & {});
  /** Human-readable theme label (e.g. for a theme picker). */
  readonly label: string;
  /** Renderer-root + viewport surface tokens. */
  readonly root: TilingThemeRootTokens;
  /** Pane host shell surface + interaction-state tokens. */
  readonly paneShell: TilingThemePaneShellTokens;
  /** Pane header chrome tokens. */
  readonly paneHeader: TilingThemePaneHeaderTokens;
  /** Optional partial drag-state chrome tokens. */
  readonly dragChrome?: Partial<TilingThemeDragChromeTokens>;
  /** Optional partial workspace-switch slide/fade timing tokens. */
  readonly workspaceTransition?: Partial<TilingThemeWorkspaceTransitionTokens>;
  /** Optional workspace tab-strip `tablist` classes. */
  readonly workspaceTabs?: string;
  /** Every workspace `tab` element's resting classes. */
  readonly workspaceTab?: string;
  /** Composed onto the active workspace tab (`aria-selected="true"`). */
  readonly workspaceTabActive?: string;
  /** Composed onto the tab a dragged leaf is hovering (`data-drop-target`). */
  readonly workspaceTabDropTarget?: string;
  /** Split-divider / gap handle tokens. */
  readonly divider: TilingThemeDividerTokens;
  /** Top-bar / tab-strip chrome tokens. */
  readonly topBar: TilingThemeTopBarTokens;
  /** Optional tab group box tokens. */
  readonly group?: TilingThemeGroupTokens;
  /** Optional folded layout spine tokens. */
  readonly fold?: TilingThemeFoldTokens;
  /** Resting pane accent composition (border tint + colored shadow). */
  readonly resolvePaneAccentSurface: (
    accent: TilingTileAccent | undefined,
  ) => string;
  /** Accent title-text color. */
  readonly resolveAccentText: (accent: TilingTileAccent | undefined) => string;
  /** Full focused-pane frame (prefer a single radius-following stroke). */
  readonly resolveFocusFrame: (accent: TilingTileAccent | undefined) => string;
  /** Active tab / switcher / group-member chip. */
  readonly resolveTabActive: (accent: TilingTileAccent | undefined) => string;
}

/** Per-pane drag-affordance state the pane shell composes ring chrome from. */
export interface PaneDropAffordanceFlags {
  /** This pane is a drop-eligible candidate (any pane but the drag source). */
  readonly isDropEligible: boolean;
  /** The pointer is currently over this pane (the hover-target). */
  readonly isHoveringDropCandidate: boolean;
  /** This pane is the resolved, committable drop target. */
  readonly isDropTarget: boolean;
  /** This pane is an invalid drop target (e.g. the same-tile self-drop). */
  readonly isInvalidDrop: boolean;
}
