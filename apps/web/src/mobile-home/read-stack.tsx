import * as React from "react";
import {
  useTilingWorkspaceSwipe,
  type TilingLayoutNode,
  type TilingSwipeCuesEnds,
  type TilingTile,
  type TilingWorkspace,
  type TilingWorkspaceSetController,
  type TilingWorkspaceSwipeFrame,
} from "@n-uf/hypr-tiling";
import { tileOrderByLeafId } from "@n-uf/hypr-tiling/engine";
import type { HomeSkin } from "../page";
import { MOBILE_HOME_SKIN_TOKENS, type MobileHomeSkinTokens } from "./skin-tokens";
import { SWIPE_END_LABELS } from "./swipe-cue-settings";

// Read: the phone home's reading path. The active workspace's panes are the
// stacked sections of one scrolling page, in the order its layout holds them;
// the pinned bar (`MobileBar`) switches workspaces, as in Tiles, and so does a
// sideways swipe over the page (the library's workspace swipe). No
// `TilingRenderer` here (Tiles, the default, is the folded demo). The page
// scrolls as a document (see `page.tsx`), so the browser's own toolbar
// collapse and scroll restoration keep working.

/** The DOM id of a pane's section. */
export function readSectionId(tileId: string): string {
  return `section-${tileId}`;
}

/**
 * Panes that only work inside the tiling renderer, left out of Read: Scenarios
 * plays its chords through the renderer's command handle, absent here.
 */
const RENDERER_ONLY_TILE_IDS: ReadonlySet<string> = new Set<string>(["scenarios"]);

/** The tiles Read lists for a layout: the layout's reading order (every member of a tab group too), less the renderer-only ones. */
export function readTileIds(layout: TilingLayoutNode | null): ReadonlyArray<string> {
  return layout == null ? [] : tileOrderByLeafId(layout).filter((id: string): boolean => !RENDERER_ONLY_TILE_IDS.has(id));
}

/** The page's slide: as long as the workspace transition's, shorter for a swipe that went part of the way. */
const SLIDE_MS: number = 200;
const MIN_SLIDE_MS: number = 120;
const RETURN_MS: number = 180;
const EASING: string = "cubic-bezier(0.2, 0.8, 0.2, 1)";

function reducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Draw the swipe on the page: follow the finger; on a commit slide the new page in from the side it lay on, else slide
 * back. `drawn` holds where the page was last drawn (the slide starts there).
 */
function drawPage(
  element: HTMLElement | null,
  frame: TilingWorkspaceSwipeFrame,
  drawn: { offsetPx: number },
  end: EndCue,
): void | Promise<void> {
  if (element == null) {
    return;
  }
  if (frame.phase !== "settling") {
    drawn.offsetPx = frame.offsetPx;
    element.style.transform = frame.offsetPx === 0 ? "" : `translateX(${frame.offsetPx}px)`;
    drawEndCue(end, frame.pastEnd ?? null, frame.offsetPx);
    return;
  }
  const from: number = drawn.offsetPx;
  drawn.offsetPx = 0;
  element.style.transform = "";
  if (reducedMotion() || typeof element.animate !== "function") {
    drawEndCue(end, null, 0);
    return;
  }
  // The end cue shrinks with the page as it springs back.
  const area: HTMLElement | null = end.area;
  if (area != null && area.style.display !== "none" && typeof area.animate === "function") {
    area.animate([{ width: `${Math.abs(from)}px` }, { width: "0px" }], { duration: RETURN_MS, easing: EASING }).finished.then(
      (): void => drawEndCue(end, null, 0),
      (): void => drawEndCue(end, null, 0),
    );
  } else {
    drawEndCue(end, null, 0);
  }
  const width: number = element.getBoundingClientRect().width || window.innerWidth;
  // A commit has switched the workspace: the incoming page comes from the side it lay on (next: the right).
  const start: number = frame.outcome === "commit" ? from + (frame.progress >= 0 ? width : -width) : from;
  if (start === 0) {
    return;
  }
  const travelled: number = Math.min(1, Math.abs(from) / Math.max(1, width));
  const duration: number = frame.outcome === "commit" ? Math.max(MIN_SLIDE_MS, SLIDE_MS * (1 - travelled)) : RETURN_MS;
  const animation = element.animate([{ transform: `translateX(${start}px)` }, { transform: "none" }], { duration, easing: EASING });
  return animation.finished.then(
    (): void => {},
    (): void => {},
  );
}

/** The end cue Read draws itself (no stage here): the area a band uncovers, and its word. */
interface EndCue {
  readonly area: HTMLElement | null;
  readonly word: HTMLElement | null;
  readonly ends: TilingSwipeCuesEnds;
}

/**
 * Draw (or clear) the end cue: while a finger is held past the first or last workspace, the strip the page uncovers,
 * hatched (`hatch`, `wall`), with the site's word for that end (`wall`). Fixed to the screen's side the page left.
 */
function drawEndCue(end: EndCue, pastEnd: "first" | "last" | null, offsetPx: number): void {
  const { area, word } = end;
  if (area == null) {
    return;
  }
  if (pastEnd == null || offsetPx === 0 || end.ends === "band") {
    area.style.display = "none";
    return;
  }
  area.style.display = "flex";
  area.style.width = `${Math.abs(offsetPx)}px`;
  area.style.left = pastEnd === "first" ? "0" : "";
  area.style.right = pastEnd === "last" ? "0" : "";
  if (word != null) {
    word.textContent = end.ends === "wall" ? SWIPE_END_LABELS[pastEnd] : "";
  }
}

export function ReadStackMobile({
  tiles,
  controller,
  skin,
  ends = "wall",
}: {
  tiles: ReadonlyArray<TilingTile>;
  /** The workspace set: Read lists its active workspace, and a sideways swipe switches to the neighbour */
  controller: TilingWorkspaceSetController;
  skin: HomeSkin;
  /** What a finger past the first or last workspace shows (the site's setting; the library's `ends` words). */
  ends?: TilingSwipeCuesEnds;
}): React.ReactElement {
  const tokens: MobileHomeSkinTokens = MOBILE_HOME_SKIN_TOKENS[skin];
  const stackRef = React.useRef<HTMLDivElement | null>(null);
  const drawnRef = React.useRef<{ offsetPx: number }>({ offsetPx: 0 });
  const areaRef = React.useRef<HTMLDivElement | null>(null);
  const wordRef = React.useRef<HTMLSpanElement | null>(null);
  const endsRef = React.useRef<TilingSwipeCuesEnds>(ends);
  endsRef.current = ends;
  useTilingWorkspaceSwipe(stackRef, controller, {
    draw: (frame: TilingWorkspaceSwipeFrame): void | Promise<void> =>
      drawPage(stackRef.current, frame, drawnRef.current, { area: areaRef.current, word: wordRef.current, ends: endsRef.current }),
  });
  const layout: TilingLayoutNode | null =
    controller.set.workspaces.find((workspace: TilingWorkspace): boolean => workspace.id === controller.set.activeId)?.layout ?? null;
  const ordered: ReadonlyArray<TilingTile> = React.useMemo(
    (): ReadonlyArray<TilingTile> =>
      readTileIds(layout).flatMap((id: string): TilingTile[] => {
        const tile: TilingTile | undefined = tiles.find((candidate: TilingTile): boolean => candidate.id === id);
        return tile == null ? [] : [tile];
      }),
    [layout, tiles],
  );
  return (
    <>
    {/* The end cue: drawn only while a finger is held past the first or last workspace (see `drawEndCue`). */}
    <div
      ref={areaRef}
      aria-hidden
      data-read-end-cue=""
      className="pointer-events-none fixed bottom-0 top-[30px] z-20 items-center justify-center overflow-hidden"
      style={{
        display: "none",
        backgroundImage: "repeating-linear-gradient(135deg, transparent 0 9px, rgb(127 127 127 / 0.25) 9px 12px)",
      }}
    >
      <span
        ref={wordRef}
        className="whitespace-nowrap text-[12px] uppercase tracking-[0.06em] opacity-70"
        style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
      />
    </div>
    {/* pan-y: sideways is the workspace swipe's; the browser keeps vertical scroll and pinch zoom. */}
    <div ref={stackRef} className="flex min-w-0 touch-pan-y touch-pinch-zoom flex-col gap-1">
      {ordered.map(
        (tile: TilingTile, index: number): React.ReactElement => (
          <section key={tile.id} id={readSectionId(tile.id)} aria-label={tile.title} className={`min-w-0 ${tokens.readSection}`}>
            {/* A thin title strip: which pane this is, and where in the workspace. */}
            <div className={tokens.readSectionTitle}>
              <span>{tile.title}</span>
              <span aria-hidden className="tabular-nums opacity-60">
                {index + 1}/{ordered.length}
              </span>
            </div>
            <div className={tokens.readSectionBody}>{tile.content}</div>
          </section>
        ),
      )}
    </div>
    </>
  );
}
