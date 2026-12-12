/**
 * @jest-environment jsdom
 *
 * A spine's label over a built-in theme's dark surface names its own text colour, so it doesn't take a light page's
 * dark one. A theme with its own `fold.spine`, or its own pane surface over a built-in's other tokens, gets nothing
 * added. The painted contrast is checked in a browser: `pnpm --filter hypr-tiling-web spine-contrast:spec`.
 */
import { afterEach, describe, expect, it } from "@jest/globals";
import { TILING_THEMES, type TilingTheme } from "../react/theme";
import type { TilingInteractionCapabilities, TilingLayoutConfig, TilingLayoutNode } from "../engine/types";
import { installProbeDom, resizeContainer } from "./helpers/probe-dom";
import { mountProbe, QUIET, type Probe } from "./helpers/probe-host";

installProbeDom();

const FOLDS: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 40, fold: { minPanePx: 360 } };
const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "s",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "leaf", id: "a", tileId: "a" },
  second: { kind: "leaf", id: "b", tileId: "b" },
};

let probe: Probe | null = null;
afterEach((): void => {
  probe?.unmount();
  probe = null;
});

/** The spine's classes that set a text colour or a background. */
function paints(theme: TilingTheme, interaction: TilingInteractionCapabilities = QUIET): string[] {
  resizeContainer(400, 600);
  probe = mountProbe({ layout: LAYOUT, config: FOLDS, interaction, props: { theme }, builtInTile: true });
  const spine: Element = probe.container.querySelector("[data-hpt-fold-spine]")!;
  return [...spine.classList].filter((name: string): boolean => /^(text|bg)-/.test(name));
}

describe("a spine's label over the pane surface", (): void => {
  it.each(TILING_THEMES.map((theme: TilingTheme): [string, TilingTheme] => [theme.id, theme]))("%s names its text colour", (_id: string, theme: TilingTheme): void => {
    expect(paints(theme).filter((name: string): boolean => name.startsWith("text-"))).toHaveLength(1);
  });

  it.each(TILING_THEMES.map((theme: TilingTheme): [string, TilingTheme] => [theme.id, theme]))("%s with its own surface, or its own spine, gets nothing added", (_id: string, theme: TilingTheme): void => {
    expect(paints({ ...theme, paneShell: { ...theme.paneShell, surface: "border bg-white" } })).toEqual(["bg-white"]);
    probe?.unmount();
    expect(paints({ ...theme, fold: { spine: "bg-amber-50" } })).toEqual(["bg-amber-50"]);
  });

  it("a spine that can't open (focus selection off) names it too", (): void => {
    expect(paints(TILING_THEMES[2]!, { ...QUIET, focus: false })).toContain("text-stone-300");
  });

  it("only hover classes set: the label keeps its colour", (): void => {
    expect(paints({ ...TILING_THEMES[2]!, fold: { spineEnabled: "hover:bg-white/10" } })).toContain("text-stone-300");
  });
});
