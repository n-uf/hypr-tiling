/**
 * @jest-environment jsdom
 *
 * T1, the theme tokens for a tab group's frame and a fold's spine: over each built-in theme and generated custom
 * themes with and without each token, every spine segment holds `fold.spine` when it is set, and then none of the
 * pane shell's classes (replaced, not added to; the segment's own layout classes aside), and the pane shell's classes
 * when not; `fold.spineEnabled` is on exactly the segments that open (focus selection on); `group.frame` is on every
 * group's box exactly when it is set. Floors: 20 layouts with a fold, 20 with a group, 10 with focus selection off,
 * 20 segments whose shell had a class of its own to leave out.
 *
 * The touch area (T2) needs a browser's hit-testing: `scripts/fold-spine-touch-spec.mjs`.
 *
 * Red controls (`scripts/theme-tokens-mutants.mjs`): `spineEnabled` on a segment that cannot open; `fold.spine`
 * appended to the pane shell's classes instead of replacing them.
 */
import { describe, expect, it } from "@jest/globals";
import { cn } from "../react/cn";
import { TILING_THEMES, type TilingTheme } from "../react/theme";
import type { TilingInteractionCapabilities, TilingLayoutConfig, TilingLayoutNode } from "../engine/types";
import { seeded } from "./golden/cases";
import { pick, randomLayout, type Random } from "./multi-selection-fixture";
import { installProbeDom, resizeContainer } from "./helpers/probe-dom";
import { mountProbe, QUIET, type Probe } from "./helpers/probe-host";

installProbeDom();

const FOLDS: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 40, fold: { minPanePx: 360 } };

function classesOf(token: string | undefined): string[] {
  return (token ?? "").split(/\s+/).filter((name: string): boolean => name !== "");
}

/** A spine segment's own layout classes, the library's whatever the theme says (as the renderer writes them). */
const SEGMENT_LAYOUT: ReadonlySet<string> = new Set(
  classesOf(
    "absolute flex cursor-pointer items-center justify-center overflow-hidden p-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300/60 disabled:cursor-default",
  ),
);

function holds(element: Element, token: string | undefined): boolean {
  const names: string[] = classesOf(token);
  return names.length > 0 && names.every((name: string): boolean => element.classList.contains(name));
}

function themeFor(random: Random, n: number): TilingTheme {
  const base: TilingTheme = pick(random, TILING_THEMES);
  if (n % 3 === 0) return base;
  return {
    ...base,
    ...(random() < 0.6 ? { group: { frame: `probe-frame-${n} probe-frame` } } : {}),
    ...(random() < 0.7
      ? {
          fold: {
            ...(random() < 0.6 ? { spine: `probe-spine-${n} probe-spine` } : {}),
            ...(random() < 0.6 ? { spineEnabled: `probe-open-${n}` } : {}),
          },
        }
      : {}),
  };
}

describe("T1, the group frame and fold spine tokens", (): void => {
  it("over built-in and generated themes, folded layouts and groups, focus selection on and off", (): void => {
    const tally = { folded: 0, grouped: 0, focusOff: 0, segments: 0, groups: 0, replaced: 0 };
    for (let n = 0; n < 100; n += 1) {
      const random: Random = seeded(n * 6151 + 3);
      const layout: TilingLayoutNode = randomLayout(random, 6, 0.4);
      const theme: TilingTheme = themeFor(random, n);
      const focusOff: boolean = n % 4 === 1;
      const interaction: TilingInteractionCapabilities = focusOff ? { ...QUIET, focus: false } : QUIET;
      resizeContainer(pick(random, [380, 600, 1000]), pick(random, [300, 600]));
      const probe: Probe = mountProbe({ layout, config: FOLDS, interaction, props: { theme }, builtInTile: true });
      const segments = [...probe.container.querySelectorAll<HTMLButtonElement>("[data-hpt-fold-spine]")];
      for (const segment of segments) {
        if (theme.fold?.spine != null) {
          expect({ n, spine: holds(segment, theme.fold.spine) }).toEqual({ n, spine: true });
          // Replaced, not added to: no class of the pane shell is on the segment, except the segment's own layout classes.
          const kept: string[] = classesOf(theme.paneShell.surface).filter(
            (name: string): boolean => segment.classList.contains(name) && !SEGMENT_LAYOUT.has(name),
          );
          expect({ n, shellKept: kept }).toEqual({ n, shellKept: [] });
          // Counted only where the shell has a class of its own to leave out.
          if (classesOf(theme.paneShell.surface).some((name: string): boolean => !SEGMENT_LAYOUT.has(name))) tally.replaced += 1;
        } else {
          // The pane shell's classes are applied (merged with the layout's): merging them in again changes nothing.
          const own: string[] = [...segment.classList].sort();
          const again: string[] = classesOf(cn(theme.paneShell.surface, segment.className)).sort();
          expect({ n, shell: again }).toEqual({ n, shell: own });
          expect({ n, probe: segment.className.includes("probe-spine") }).toEqual({ n, probe: false });
        }
        const opens: boolean = !segment.disabled;
        expect({ n, opens, focusOff }).toEqual({ n, opens: !focusOff, focusOff });
        if (theme.fold?.spineEnabled != null) {
          expect({ n, opens, enabled: holds(segment, theme.fold.spineEnabled) }).toEqual({ n, opens, enabled: opens });
        }
        tally.segments += 1;
      }
      const groups = [...probe.container.querySelectorAll<HTMLElement>("section[data-group-id]")];
      for (const group of groups) {
        if (theme.group?.frame != null) {
          expect({ n, frame: holds(group, theme.group.frame) }).toEqual({ n, frame: true });
        } else {
          expect({ n, frame: group.className.includes("probe-frame") }).toEqual({ n, frame: false });
        }
        tally.groups += 1;
      }
      if (segments.length > 0) tally.folded += 1;
      if (groups.length > 0) tally.grouped += 1;
      if (focusOff && segments.length > 0) tally.focusOff += 1;
      probe.unmount();
    }
    console.log(`T1 tally: ${JSON.stringify(tally)}`);
    expect(tally.folded).toBeGreaterThanOrEqual(20);
    expect(tally.grouped).toBeGreaterThanOrEqual(20);
    expect(tally.focusOff).toBeGreaterThanOrEqual(10);
    expect(tally.replaced).toBeGreaterThanOrEqual(20);
  });
});
