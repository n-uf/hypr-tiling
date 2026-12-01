import type * as React from "react";
import { styleVariableEntries, type TilingStyleVariableValues } from "../engine/style-variables";

/**
 * The style object that sets the library's CSS custom properties from typed fields. Spread it into the `style` of
 * the renderer or any ancestor. A mistyped field is a type error; unset and empty fields are left out, so a value
 * set higher up still applies. The README's "Styling contract" lists every property, when it shows and its default.
 *
 * @example
 * ```tsx
 * <div style={tilingStyleVariables({ swipeChipColor: "#ecfeff", swipeChipText: "#0e7490" })}>
 *   <TilingRenderer ... />
 * </div>
 * ```
 *
 * @public
 */
export function tilingStyleVariables(vars: TilingStyleVariableValues): React.CSSProperties {
  // Custom properties are valid inline styles, but React's CSSProperties type lists no `--*` keys, so the record of
  // them is cast once here, where the keys are known to be the library's own.
  return styleVariableEntries(vars) as React.CSSProperties;
}
