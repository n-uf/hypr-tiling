import { describe, expect, it } from "@jest/globals";

import { TILING_CHROME_CURSOR_CSS } from "../react/renderer/chrome-interaction-css";
import { DEAD_CONTROL_DIM } from "../react/theme";
import { parseSheet, type SheetRule } from "./helpers/css-cascade";

// The dim of a refused title-bar control is a class of the chrome stylesheet, in plain CSS. The renderer tests pin where
// the class goes; this one reads the rules it stands for.

const RULES: ReadonlyArray<SheetRule> = parseSheet(TILING_CHROME_CURSOR_CSS).filter((rule: SheetRule): boolean =>
  rule.selector.includes(DEAD_CONTROL_DIM),
);

describe("the dim's rules in the chrome stylesheet", () => {
  it("is one class name, with no Tailwind in it or in its rules", () => {
    expect(DEAD_CONTROL_DIM).toBe("hpt-control-dim");
    expect(TILING_CHROME_CURSOR_CSS).not.toContain("--tw-");
  });

  it("dims at rest with an important filter outside every layer, and moves to the content on keyboard focus", () => {
    expect(RULES.map((rule: SheetRule) => [rule.selector, rule.layer, Object.fromEntries(rule.declarations)])).toEqual([
      [".hpt-root .hpt-control-dim", null, { filter: { value: "opacity(var(--hpt-control-dim, 0.38))", important: true } }],
      // The control itself, ring, background and border, is drawn at full strength.
      [".hpt-root .hpt-control-dim:focus-visible", null, { filter: { value: "none", important: true } }],
      [".hpt-root .hpt-control-dim:focus-visible > *", null, { filter: { value: "opacity(var(--hpt-control-dim, 0.38))", important: false } }],
    ]);
  });

  it("the focus rule outweighs the dim at rest", () => {
    const [rest, focus] = RULES;
    expect(rest!.specificity.join()).toBe("0,2,0");
    expect(focus!.specificity.join()).toBe("0,3,0");
  });
});
