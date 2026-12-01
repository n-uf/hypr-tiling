import { describe, expect, it } from "@jest/globals";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TilingDragPreview, TilingHeldLook } from "@n-uf/hypr-tiling";
import { heldLookForPreview } from "@n-uf/hypr-tiling";
import { DEFAULT_HOME_HELD_LOOK, HELD_LOOK_OPTIONS, HeldLookSwitch } from "./held-look-switch";

const PREVIEWS: ReadonlyArray<TilingDragPreview> = ["indicator", "snap"];

function markup(look: TilingHeldLook, preview: TilingDragPreview): string {
  return renderToStaticMarkup(
    React.createElement(HeldLookSwitch, {
      look,
      preview,
      onChange: (): void => undefined,
      className: "group",
      labelClassName: "label",
      selectClassName: "select",
    }),
  );
}

describe("home held look — the looks and which suit a drop preview", (): void => {
  it("offers the five looks in order, the original look named Full size", (): void => {
    expect(HELD_LOOK_OPTIONS.map((option) => option.id)).toEqual(["auto", "title-bar", "thumbnail", "fade", "none"]);
    expect(HELD_LOOK_OPTIONS.map((option) => option.label)).toEqual(["Auto", "Title bar", "Thumbnail", "Fade", "Full size"]);
    expect(HELD_LOOK_OPTIONS.find((option) => option.id === "none")?.label).toBe("Full size");
  });

  it("the home's default look applies under both previews (the library drops only the fade under snap)", (): void => {
    expect(DEFAULT_HOME_HELD_LOOK).toBe("auto");
    for (const preview of PREVIEWS) {
      expect(heldLookForPreview(DEFAULT_HOME_HELD_LOOK, preview)).toBe(DEFAULT_HOME_HELD_LOOK);
    }
  });

  it("with the fade picked, the switch under snap shows the look the library gives (auto)", (): void => {
    expect(markup(heldLookForPreview("fade", "snap"), "snap")).toContain('value="auto"');
  });

  it("the switch's menu lists only the looks that suit the preview", (): void => {
    const indicator: string = markup("auto", "indicator");
    const snap: string = markup("auto", "snap");
    expect(indicator).toContain(">Fade</option>");
    expect(snap).not.toContain("Fade");
    for (const preview of PREVIEWS) {
      const menu: string = markup("auto", preview);
      expect(menu).toContain(">Full size</option>");
      expect(menu).not.toContain(">Off</option>");
      for (const label of ["Auto", "Title bar", "Thumbnail"]) {
        expect(menu).toContain(`>${label}</option>`);
      }
    }
  });
});
