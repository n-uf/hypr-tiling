import * as React from "react";
import type { TilingTile } from "@n-uf/hypr-tiling";
import type { HomeSkin } from "../page";
import { MOBILE_HOME_SKIN_TOKENS, type MobileHomeSkinTokens } from "./skin-tokens";

// Read: the phone home's reading path. Every documentation pane is a stacked
// section of one scrolling page, in reading order, and links in the pinned bar
// (`ReadSectionLinks` in `MobileReadBar`) jump to each. No `TilingRenderer` here (Tiles, the default, is the folded
// demo). The page scrolls as a document (see `page.tsx`), so the browser's own
// toolbar collapse and scroll restoration keep working.

/** The DOM id of a pane's section (the target of its jump chip). */
export function readSectionId(tileId: string): string {
  return `section-${tileId}`;
}

/** The six documentation panes Read stacks, in reading order (intro first); any other tile is left out. */
export const READ_TILE_IDS: ReadonlyArray<string> = [
  "intro",
  "features",
  "workspaces",
  "install",
  "usecases",
  "discoverability",
];

const READING_ORDER: ReadonlyArray<string> = READ_TILE_IDS;

function readTiles(tiles: ReadonlyArray<TilingTile>): ReadonlyArray<TilingTile> {
  return READING_ORDER.flatMap((id: string): TilingTile[] => {
    const tile: TilingTile | undefined = tiles.find(
      (candidate: TilingTile): boolean => candidate.id === id,
    );
    return tile == null ? [] : [tile];
  });
}

/**
 * Read's section links, one per pane in reading order, sized for the phone's
 * thin bar (`MobileReadBar`): its height, 11px text, scrolling sideways.
 */
export function ReadSectionLinks({
  tiles,
  skin,
}: {
  tiles: ReadonlyArray<TilingTile>;
  skin: HomeSkin;
}): React.ReactElement {
  const tokens: MobileHomeSkinTokens = MOBILE_HOME_SKIN_TOKENS[skin];
  return (
    <nav
      aria-label="Sections"
      // The links scroll sideways; the last 16px fade, so a link at the edge
      // reads as more to scroll to rather than a cut label. A 12px spacer
      // after the last link (plus the 4px gap) lets it scroll clear of the
      // fade.
      className="flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-16px),transparent)] after:block after:w-3 after:shrink-0 after:content-[''] [&::-webkit-scrollbar]:hidden"
    >
      {readTiles(tiles).map(
        (tile: TilingTile): React.ReactElement => (
          <a
            key={tile.id}
            href={`#${readSectionId(tile.id)}`}
            className={`${tokens.readChip} !min-h-0 !px-2 !text-[11px]`}
          >
            {tile.title}
          </a>
        ),
      )}
    </nav>
  );
}

export function ReadStackMobile({
  tiles,
  skin,
}: {
  tiles: ReadonlyArray<TilingTile>;
  skin: HomeSkin;
}): React.ReactElement {
  const tokens: MobileHomeSkinTokens = MOBILE_HOME_SKIN_TOKENS[skin];
  const ordered: ReadonlyArray<TilingTile> = React.useMemo(
    (): ReadonlyArray<TilingTile> => readTiles(tiles),
    [tiles],
  );
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {ordered.map(
        (tile: TilingTile): React.ReactElement => (
          <section
            key={tile.id}
            id={readSectionId(tile.id)}
            aria-label={tile.title}
            className={`min-w-0 ${tokens.readSection}`}
          >
            {tile.content}
          </section>
        ),
      )}
    </div>
  );
}
