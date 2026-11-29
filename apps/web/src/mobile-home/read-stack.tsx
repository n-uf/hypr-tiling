import * as React from "react";
import type { TilingLayoutNode, TilingTile } from "@n-uf/hypr-tiling";
import type { HomeSkin } from "../page";
import { MOBILE_HOME_SKIN_TOKENS, type MobileHomeSkinTokens } from "./skin-tokens";

// Read: the phone home's reading path. The active workspace's panes are the
// stacked sections of one scrolling page, in the order its layout holds them;
// the pinned bar (`MobileReadBar`) switches workspaces, as in Tiles. No
// `TilingRenderer` here (Tiles, the default, is the folded demo). The page
// scrolls as a document (see `page.tsx`), so the browser's own toolbar
// collapse and scroll restoration keep working.

/** The DOM id of a pane's section. */
export function readSectionId(tileId: string): string {
  return `section-${tileId}`;
}

/**
 * The tiles a layout shows, in reading order: depth first, first side before
 * second. A tab group reads as its active member, the pane it shows.
 */
export function readTileIds(layout: TilingLayoutNode | null): ReadonlyArray<string> {
  if (layout == null) {
    return [];
  }
  switch (layout.kind) {
    case "leaf":
      return [layout.tileId];
    case "group": {
      const active = layout.members.find((member) => member.id === layout.activeMemberId) ?? layout.members[0];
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
}: {
  tiles: ReadonlyArray<TilingTile>;
  /** The active workspace's layout */
  layout: TilingLayoutNode | null;
  skin: HomeSkin;
}): React.ReactElement {
  const tokens: MobileHomeSkinTokens = MOBILE_HOME_SKIN_TOKENS[skin];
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
    <div className="flex min-w-0 flex-col gap-1">
      {ordered.map(
        (tile: TilingTile, index: number): React.ReactElement => (
          <section
            key={tile.id}
            id={readSectionId(tile.id)}
            aria-label={tile.title}
            className={`min-w-0 ${tokens.readSection} !p-0 overflow-hidden`}
          >
            {/* A thin title strip: which pane this is, and where in the workspace. */}
            <div className={tokens.readSectionTitle}>
              <span>{tile.title}</span>
              <span aria-hidden className="tabular-nums opacity-60">
                {index + 1}/{ordered.length}
              </span>
            </div>
            <div className="px-4 py-4">{tile.content}</div>
          </section>
        ),
      )}
    </div>
  );
}
