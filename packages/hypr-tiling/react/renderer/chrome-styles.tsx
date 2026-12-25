/** The renderer's style sheets: the theme sheet, and the chrome sheets for structure, cursors and focus. */
import type { StyleSheetText } from "../../dom/style-injector";
import { HYPR_TILING_STYLES } from "../../dom/theme-styles";
import { useMountedStyles } from "../mounted-styles";
import type { TilingChromeFocusOutline } from "../types";
import {
  TILING_CHROME_CURSOR_CSS,
  TILING_CHROME_CURSOR_STYLE_ID,
  TILING_CHROME_FOCUS_CSS,
  TILING_CHROME_FOCUS_STYLE_ID,
} from "./chrome-interaction-css";
import { TILING_CHROME_STRUCTURE_CSS, TILING_CHROME_STRUCTURE_STYLE_ID } from "./chrome-structure-css";

/** Every sheet a renderer needs; the browser's own focus outlines stay. */
const NATIVE_FOCUS_SHEETS: ReadonlyArray<StyleSheetText> = [
  HYPR_TILING_STYLES,
  { id: TILING_CHROME_STRUCTURE_STYLE_ID, css: TILING_CHROME_STRUCTURE_CSS },
  { id: TILING_CHROME_CURSOR_STYLE_ID, css: TILING_CHROME_CURSOR_CSS },
];
const SUPPRESSED_FOCUS_SHEETS: ReadonlyArray<StyleSheetText> = [
  ...NATIVE_FOCUS_SHEETS,
  { id: TILING_CHROME_FOCUS_STYLE_ID, css: TILING_CHROME_FOCUS_CSS },
];
/** The sheets for a renderer's `chromeFocusOutline`: one array per answer, for every render. */
export function chromeSheets(focusOutline: TilingChromeFocusOutline): ReadonlyArray<StyleSheetText> {
  return focusOutline === "suppress" ? SUPPRESSED_FOCUS_SHEETS : NATIVE_FOCUS_SHEETS;
}

/** Keeps a renderer's sheets where its root is, unless the host loads them itself. */
export function useChromeStyles(
  rootRef: { readonly current: Element | null },
  focusOutline: TilingChromeFocusOutline,
  injectStyles: boolean | undefined,
): void {
  useMountedStyles(rootRef, chromeSheets(focusOutline), injectStyles);
}
