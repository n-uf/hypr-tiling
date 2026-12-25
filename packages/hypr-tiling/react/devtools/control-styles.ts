import type { StyleSheetText } from "../../dom/style-injector";

/**
 * Scoped CSS for the styled range sliders in the devtools control pane.
 * WebKit paints the filled portion via `--hypr-range-fill`; Firefox uses `::-moz-range-progress`.
 */
export const RANGE_SLIDER_STYLE: string = `
.hypr-range-scope input[type="range"].hypr-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 16px;
  background: transparent;
  cursor: pointer;
}
.hypr-range-scope input[type="range"].hypr-range:focus {
  outline: none;
}
.hypr-range-scope input[type="range"].hypr-range::-webkit-slider-runnable-track {
  height: 6px;
  border-radius: 9999px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: linear-gradient(
    to right,
    rgba(34, 211, 238, 0.9) 0%,
    rgba(34, 211, 238, 0.9) var(--hypr-range-fill, 0%),
    rgba(148, 163, 184, 0.22) var(--hypr-range-fill, 0%),
    rgba(148, 163, 184, 0.22) 100%
  );
}
.hypr-range-scope input[type="range"].hypr-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  margin-top: -7px;
  height: 16px;
  width: 16px;
  border-radius: 9999px;
  background: #cffafe;
  border: 2px solid rgba(34, 211, 238, 0.95);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45), 0 1px 3px rgba(0, 0, 0, 0.55);
  transition: transform 120ms ease, box-shadow 120ms ease, background 120ms ease;
}
.hypr-range-scope input[type="range"].hypr-range:hover::-webkit-slider-thumb {
  transform: scale(1.15);
}
.hypr-range-scope input[type="range"].hypr-range:active::-webkit-slider-thumb {
  transform: scale(1.25);
  background: #ffffff;
}
.hypr-range-scope input[type="range"].hypr-range:focus-visible::-webkit-slider-thumb {
  box-shadow: 0 0 0 3px rgba(34, 211, 238, 0.45);
}
.hypr-range-scope input[type="range"].hypr-range::-moz-range-track {
  height: 6px;
  border-radius: 9999px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(148, 163, 184, 0.22);
}
.hypr-range-scope input[type="range"].hypr-range::-moz-range-progress {
  height: 6px;
  border-radius: 9999px;
  background: rgba(34, 211, 238, 0.9);
}
.hypr-range-scope input[type="range"].hypr-range::-moz-range-thumb {
  height: 16px;
  width: 16px;
  border-radius: 9999px;
  background: #cffafe;
  border: 2px solid rgba(34, 211, 238, 0.95);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
  transition: transform 120ms ease, box-shadow 120ms ease, background 120ms ease;
}
.hypr-range-scope input[type="range"].hypr-range:hover::-moz-range-thumb {
  transform: scale(1.15);
}
.hypr-range-scope input[type="range"].hypr-range:active::-moz-range-thumb {
  transform: scale(1.25);
  background: #ffffff;
}
.hypr-range-scope input[type="range"].hypr-range:focus-visible::-moz-range-thumb {
  box-shadow: 0 0 0 3px rgba(34, 211, 238, 0.45);
}
.hypr-range-scope input[type="range"].hypr-range:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}
.hypr-range-scope input[type="range"].hypr-range:disabled::-webkit-slider-thumb {
  transform: none;
}
.hypr-range-scope input[type="range"].hypr-range:disabled::-moz-range-thumb {
  transform: none;
}
@media (prefers-reduced-motion: reduce) {
  .hypr-range-scope input[type="range"].hypr-range::-webkit-slider-thumb,
  .hypr-range-scope input[type="range"].hypr-range::-moz-range-thumb {
    transition: none;
  }
}
`;

/**
 * Self-contained scoped raw CSS for `.hpt-checkbox*` (independent of host Tailwind content scans and global focus resets).
 */
const CHECKBOX_STYLE: string = `
.hpt-checkbox-box {
  position: relative;
  display: inline-flex;
  height: 16px;
  width: 16px;
  flex: none;
  align-items: center;
  justify-content: center;
}
.hpt-checkbox {
  position: absolute;
  inset: 0;
  margin: 0;
  height: 100%;
  width: 100%;
  cursor: pointer;
  -webkit-appearance: none;
  -moz-appearance: none;
  appearance: none;
  border-radius: 4px;
  border: 1px solid rgb(255 255 255 / 0.25);
  background-color: rgb(2 6 23);
  box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.45);
  color-scheme: dark;
  transition: background-color 150ms, border-color 150ms, box-shadow 150ms;
}
.hpt-checkbox:hover {
  border-color: rgb(103 232 249 / 0.6);
}
.hpt-checkbox:checked {
  background-color: rgb(34 211 238);
  border-color: rgb(103 232 249);
  box-shadow: 0 0 0 1px rgb(34 211 238 / 0.45);
}
.hpt-checkbox:focus-visible {
  box-shadow: 0 0 0 2px rgb(34 211 238 / 0.65) !important;
}
.hpt-checkbox:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}
.hpt-checkbox-tick {
  position: relative;
  height: 14px;
  width: 14px;
  color: rgb(2 6 23);
  pointer-events: none;
  opacity: 0;
  transform: scale(0.5);
  transition: opacity 150ms, transform 150ms;
}
.hpt-checkbox:checked ~ .hpt-checkbox-tick {
  opacity: 1;
  transform: scale(1);
}
@media (prefers-reduced-motion: reduce) {
  .hpt-checkbox,
  .hpt-checkbox-tick {
    transition: none;
  }
}
`;
/** The checkboxes' sheet, one array for every checkbox and render (`useMountedStyles`). */
export const CHECKBOX_SHEETS: ReadonlyArray<StyleSheetText> = [{ id: "hypr-tiling-styled-checkbox", css: CHECKBOX_STYLE }];
