import * as React from "react";
import type { TilingLayoutNode, TilingTile } from "@n-uf/hypr-tiling";
import type { HomeSkin } from "../page";
import { useReadWorkspaceSwipe, type ReadSwipeDirection } from "./read-swipe";
import { MOBILE_HOME_SKIN_TOKENS, type MobileHomeSkinTokens } from "./skin-tokens";

// Read: the phone home's reading path. The active workspace's panes are the
// stacked sections of one scrolling page, in the order its layout holds them;
// the pinned bar (`MobileBar`) switches workspaces, as in Tiles. No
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

/**
 * The tiles a layout shows, in reading order: depth first, first side before
 * second. A tab group reads as its active member, the pane it shows (its first
 * readable member when that one only works in the renderer). Other members of
 * a group aren't read.
 */
export function readTileIds(layout: TilingLayoutNode | null): ReadonlyArray<string> {
  if (layout == null) {
    return [];
  }
  switch (layout.kind) {
    case "leaf":
      return RENDERER_ONLY_TILE_IDS.has(layout.tileId) ? [] : [layout.tileId];
    case "group": {
      const readable = layout.members.filter((member) => !RENDERER_ONLY_TILE_IDS.has(member.tileId));
      const active = readable.find((member) => member.id === layout.activeMemberId) ?? readable[0];
      return active == null ? [] : [active.tileId];
    }
    case "split":
      return [...readTileIds(layout.first), ...readTileIds(layout.second)];
  }
}

export function ReadStackMobile({
  tiles,
  layout,
  skin,
  hasPrev = false,
  hasNext = false,
  onSwipe,
}: {
  tiles: ReadonlyArray<TilingTile>;
  /** The active workspace's layout */
  layout: TilingLayoutNode | null;
  skin: HomeSkin;
  /** Whether a workspace lies before / after the active one (a swipe that way switches to it) */
  hasPrev?: boolean;
  hasNext?: boolean;
  /** Switch to the next / previous workspace: a sideways swipe over the page, as in Tiles */
  onSwipe?: (direction: ReadSwipeDirection) => void;
}): React.ReactElement {
  const tokens: MobileHomeSkinTokens = MOBILE_HOME_SKIN_TOKENS[skin];
  const stackRef = React.useRef<HTMLDivElement | null>(null);
  useReadWorkspaceSwipe({
    elementRef: stackRef,
    enabled: onSwipe != null,
    hasPrev,
    hasNext,
    onSwipe: (direction: ReadSwipeDirection): void => onSwipe?.(direction),
  });
  const ordered: ReadonlyArray<TilingTile> = React.useMemo(
    (): ReadonlyArray<TilingTile> =>
      readTileIds(layout).flatMap((id: string): TilingTile[] => {
        const tile: TilingTile | undefined = tiles.find(
          (candidate: TilingTile): boolean => candidate.id === id,
        );
        return tile == null ? [] : [tile];
      }),
    [layout, tiles],
  );
  return (
    // pan-y: sideways is the workspace swipe's; the browser keeps vertical
    // scroll and pinch zoom.
    <div ref={stackRef} className="flex min-w-0 touch-pan-y touch-pinch-zoom flex-col gap-1">
      {ordered.map(
        (tile: TilingTile, index: number): React.ReactElement => (
          <section
            key={tile.id}
            id={readSectionId(tile.id)}
            aria-label={tile.title}
            className={`min-w-0 ${tokens.readSection}`}
          >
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
  );
}
