/**
 * Editorial's folded strips name their own ink and paper, and the label can be read at rest, hovered and focused. A
 * strip that leaves either to the page or to the base theme puts the page's dark ink on Mosaic's near-black surface.
 * The painted colours of all three skins are checked in a browser: `pnpm --filter hypr-tiling-web labels:spec`.
 */
import { describe, expect, it } from "@jest/globals";
import { EDITORIAL_THEME } from "./editorial-theme";
import { SKIN_RENDERER_THEME } from "./skin-renderer-theme";

const SPINE: string = EDITORIAL_THEME.fold?.spine ?? "";
const ENABLED: string = EDITORIAL_THEME.fold?.spineEnabled ?? "";

/** The hex colour a utility sets in one state (`""` at rest, else `hover:` or `focus-visible:`), or null. */
function colour(classes: string, state: string, utility: "bg" | "text"): string | null {
  const match: RegExpMatchArray | undefined = [...classes.matchAll(/(?:^|\s)((?:[a-z-]+:)?)(bg|text)-\[(#[0-9a-f]{6})\]/g)].find(
    (candidate: RegExpMatchArray): boolean => candidate[1] === state && candidate[2] === utility,
  );
  return match?.[3] ?? null;
}

function luminance(hex: string): number {
  const [r, g, b]: number[] = [1, 3, 5].map((at: number): number => {
    const unit: number = parseInt(hex.slice(at, at + 2), 16) / 255;
    return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

describe("Editorial's folded strips", () => {
  it("are the ones the Editorial page draws with", () => {
    expect(SKIN_RENDERER_THEME.editorial).toBe(EDITORIAL_THEME);
  });

  it.each(["", "hover:", "focus-visible:"])("the label has 4.5:1 contrast (state %j)", (state: string) => {
    const paper: string | null = colour(ENABLED, state, "bg") ?? colour(SPINE, "", "bg");
    const ink: string | null = colour(ENABLED, state, "text") ?? colour(SPINE, "", "text");
    expect({ paper, ink }).toEqual({ paper: expect.any(String), ink: expect.any(String) });
    const [high, low]: number[] = [luminance(paper!), luminance(ink!)].sort((a: number, b: number): number => b - a);
    expect((high! + 0.05) / (low! + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});
