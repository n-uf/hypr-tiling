/**
 * The CSS custom properties a host sets to give the library's drawn parts its own colours: one name per field of
 * {@link TilingStyleVariableValues}, with the value the library falls back to when the host leaves it unset. This
 * map is the only place in the library's code that spells these names; every read goes through
 * {@link styleVariableRef} or the map itself. React-free, so the engine layer may hold it; the helper that returns a
 * React style is `react/style-variables.ts`.
 *
 * Properties a host does not set (the tab strips write `--hpt-group-tab-*` from their `theme` fields, each divider
 * writes `--hpt-divider-hit-extend`) are not here: see {@link TILING_LIBRARY_WRITTEN_VARIABLE_PREFIXES}.
 */

/**
 * The look of the parts the library draws with no pane or tab of the host's to borrow from, as CSS custom
 * properties. Pass it to `tilingStyleVariables` and spread the result into the `style` of the renderer or any
 * ancestor. Every field is optional; an unset or empty field leaves the library's default.
 *
 * @public
 */
export interface TilingStyleVariableValues {
  /**
   * `--hpt-swap-color`: the tint and the ⇄ label over the pane a held pane would swap with. Shown with the
   * `"indicator"` drop preview, not with `"snap"`. Default `rgb(251 146 60)`.
   */
  swapColor?: string;
  /**
   * `--hpt-swipe-gap-color`: the band between two workspaces while a swipe crosses them. Shown with
   * `cues.between` `"gap"` or `"label"` under a `"slide"` transition. Default `rgb(127 127 127 / 0.18)`.
   */
  swipeGapColor?: string;
  /**
   * `--hpt-swipe-chip-color`: the fill of the pill in the band that names the incoming workspace. Shown with
   * `cues.between` `"label"` under `"slide"`. Default `rgb(127 127 127 / 0.36)`.
   */
  swipeChipColor?: string;
  /** `--hpt-swipe-chip-text`: the pill's text colour. Default `currentColor` (the page's text). */
  swipeChipText?: string;
  /** `--hpt-swipe-chip-border`: the pill's border, as a CSS `border` value. Default `none`. */
  swipeChipBorder?: string;
  /** `--hpt-swipe-chip-radius`: the pill's corner radius. Default `999px`. */
  swipeChipRadius?: string;
  /** `--hpt-swipe-chip-font`: the pill's font family. Default `inherit`. */
  swipeChipFont?: string;
  /** `--hpt-swipe-chip-transform`: the pill's `text-transform`. Default `none`. */
  swipeChipTransform?: string;
  /** `--hpt-swipe-chip-tracking`: the pill's `letter-spacing`. Default `normal`. */
  swipeChipTracking?: string;
  /**
   * `--hpt-swipe-card-surface`: the background of the card that stands in for the incoming workspace while a swipe
   * is held (under `"slide"` or `"fade"`). The card reads it when it appears, so set it before the swipe starts.
   * Set `swipeCardText` with it: the card's text is the page's colour otherwise. Default: the theme's pane surface.
   */
  swipeCardSurface?: string;
  /**
   * `--hpt-swipe-card-text`: the card's text colour, read like `swipeCardSurface`. Default: the theme's light
   * text over a built-in pane surface that `swipeCardSurface` doesn't replace, else the page's text colour.
   */
  swipeCardText?: string;
}

/** One host-set property: its name, and its fallback in a `var()` read (`null`: the library falls back to a theme class). */
export interface TilingStyleVariableSpec {
  readonly name: `--hpt-${string}`;
  readonly fallback: string | null;
}

/** Every host-set property, keyed by its {@link TilingStyleVariableValues} field. */
export const TILING_STYLE_VARIABLES: {
  readonly [K in keyof Required<TilingStyleVariableValues>]: TilingStyleVariableSpec;
} = {
  swapColor: { name: "--hpt-swap-color", fallback: "rgb(251 146 60)" },
  swipeGapColor: { name: "--hpt-swipe-gap-color", fallback: "rgb(127 127 127 / 0.18)" },
  swipeChipColor: { name: "--hpt-swipe-chip-color", fallback: "rgb(127 127 127 / 0.36)" },
  swipeChipText: { name: "--hpt-swipe-chip-text", fallback: "currentColor" },
  swipeChipBorder: { name: "--hpt-swipe-chip-border", fallback: "none" },
  swipeChipRadius: { name: "--hpt-swipe-chip-radius", fallback: "999px" },
  swipeChipFont: { name: "--hpt-swipe-chip-font", fallback: "inherit" },
  swipeChipTransform: { name: "--hpt-swipe-chip-transform", fallback: "none" },
  swipeChipTracking: { name: "--hpt-swipe-chip-tracking", fallback: "normal" },
  swipeCardSurface: { name: "--hpt-swipe-card-surface", fallback: null },
  swipeCardText: { name: "--hpt-swipe-card-text", fallback: null },
};

/**
 * The custom properties the library writes itself, inline on the element that draws with them: `--hpt-group-tab-*`
 * (21 names on each tab strip: one per strip-theme field and the strip's height), `--hpt-tab-strip-nested` and
 * `--hpt-divider-hit-extend`; and `--hpt-button-*`, which the style sheet sets on its own buttons and reads where it
 * resets them. A host sets the matching `theme` field instead; CSS inside a strip may read them.
 */
export const TILING_LIBRARY_WRITTEN_VARIABLE_PREFIXES: ReadonlyArray<`--hpt-${string}`> = [
  "--hpt-group-tab-",
  "--hpt-tab-strip-nested",
  "--hpt-divider-hit-extend",
  "--hpt-button-",
];

/**
 * The custom properties the library's chrome stylesheet reads and never writes, each spelled in full: a theme sets
 * them. `--hpt-control-dim` is the amount of the dim on a refused title-bar control, which a theme sets in its
 * `paneHeader.controlDisabled` token (`[--hpt-control-dim:0.5]`; the value 1 turns the dim off) and the rules that dim
 * read with a `0.38` fallback (`react/renderer/chrome-interaction-css.ts`). A name matches only exactly, not by prefix.
 */
export const TILING_CLASS_LITERAL_VARIABLES: ReadonlyArray<`--hpt-${string}`> = ["--hpt-control-dim"];

/** `var(<name>, <fallback>)` for a host-set property; `var(<name>)` when it falls back to a theme class. */
export function styleVariableRef(key: keyof TilingStyleVariableValues): string {
  const spec: TilingStyleVariableSpec = TILING_STYLE_VARIABLES[key];
  return spec.fallback == null ? `var(${spec.name})` : `var(${spec.name}, ${spec.fallback})`;
}

/**
 * The custom properties for a {@link TilingStyleVariableValues}: each set field under its property's name. Unset
 * and empty fields are left out, so a value an ancestor sets still reaches the library (an empty value would hide
 * it, and the card treats an empty property as unset anyway).
 */
export function styleVariableEntries(vars: TilingStyleVariableValues): Record<`--hpt-${string}`, string> {
  const out: Record<`--hpt-${string}`, string> = {};
  for (const key of Object.keys(TILING_STYLE_VARIABLES) as Array<keyof TilingStyleVariableValues>) {
    const value: string | undefined = vars[key];
    if (value != null && value !== "") out[TILING_STYLE_VARIABLES[key].name] = value;
  }
  return out;
}
