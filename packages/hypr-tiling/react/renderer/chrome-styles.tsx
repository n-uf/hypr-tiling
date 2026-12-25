"use client";

import * as React from "react";
import type { TilingChromeFocusOutline } from "../types";
import {
  TILING_CHROME_CURSOR_CSS,
  TILING_CHROME_CURSOR_STYLE_HREF,
  TILING_CHROME_FOCUS_CSS,
  TILING_CHROME_FOCUS_STYLE_HREF,
} from "./chrome-interaction-css";
import { TILING_CHROME_STRUCTURE_CSS, TILING_CHROME_STRUCTURE_STYLE_HREF } from "./chrome-structure-css";

export function TilingChromeStyles({
  focusOutline,
}: {
  focusOutline: TilingChromeFocusOutline;
}): React.ReactElement {
  return (
    <>
      <style href={TILING_CHROME_STRUCTURE_STYLE_HREF} precedence="default">
        {TILING_CHROME_STRUCTURE_CSS}
      </style>
      <style href={TILING_CHROME_CURSOR_STYLE_HREF} precedence="default">
        {TILING_CHROME_CURSOR_CSS}
      </style>
      {focusOutline === "suppress" ? (
        <style href={TILING_CHROME_FOCUS_STYLE_HREF} precedence="default">
          {TILING_CHROME_FOCUS_CSS}
        </style>
      ) : null}
    </>
  );
}
