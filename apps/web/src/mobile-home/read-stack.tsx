import * as React from "react";
import type {
  TilingInteractionCapabilities,
  TilingTheme,
  TilingThemeId,
  TilingTile,
  TilingWorkspace,
  TilingWorkspaceSet,
} from "@n-uf/hypr-tiling";
import {
  TilingLinearView,
  type TilingLinearViewSection,
} from "@n-uf/hypr-tiling/workspaces";
import type { HomeSkin } from "../skin";
import { MOBILE_HOME_SKIN_TOKENS, type MobileHomeSkinTokens } from "./skin-tokens";

// Read: the phone home's reading path, the library's linear view. The active
// workspace's panes are the stacked sections of one scrolling page, in the order
// its layout holds them; the pinned bar (`MobileBar`) switches workspaces, as in
// Tiles, and so does a sideways swipe over the page, drawn as Tiles draws it.
// No `TilingRenderer` here (Tiles, the default, is the folded demo). The page
// scrolls as a document (see `page.tsx`), so the browser's own toolbar collapse
// and scroll restoration keep working.

/** The DOM id of a pane's section. */
export function readSectionId(tileId: string): string {
  return `section-${tileId}`;
}

/**
 * Panes that only work inside the tiling renderer, left out of Read: Scenarios
 * plays its chords through the renderer's command handle, absent here.
 */
export const READ_OMITTED_TILE_IDS: ReadonlyArray<string> = ["scenarios"];

export function ReadStackMobile({
  tiles,
  workspaces,
  onWorkspacesChange,
  interaction,
  theme,
  themeId,
  skin,
}: {
  tiles: ReadonlyArray<TilingTile>;
  /** The workspace set: Read lists its active workspace, and a sideways swipe switches to the neighbour. */
  workspaces: TilingWorkspaceSet;
  onWorkspacesChange: (next: TilingWorkspaceSet) => void;
  /** Tiles' `interaction`: the swipe, its cues and the end words are said once, for both modes. */
  interaction: TilingInteractionCapabilities;
  /** Tiles' theme, so the card and the timing match. */
  theme: TilingTheme | undefined;
  themeId: TilingThemeId;
  skin: HomeSkin;
}): React.ReactElement {
  const tokens: MobileHomeSkinTokens = MOBILE_HOME_SKIN_TOKENS[skin];
  const renderSection = React.useCallback(
    ({ tile, index, count }: TilingLinearViewSection): React.ReactNode => (
      <section id={readSectionId(tile.id)} aria-label={tile.title} className={`min-w-0 ${tokens.readSection}`}>
        {/* A thin title strip: which pane this is, and where in the workspace. */}
        <div className={tokens.readSectionTitle}>
          <span>{tile.title}</span>
          <span aria-hidden className="tabular-nums opacity-60">
            {index + 1}/{count}
          </span>
        </div>
        <div className={tokens.readSectionBody}>{tile.content}</div>
      </section>
    ),
    [tokens],
  );
  const renderEmptyWorkspace = React.useCallback(
    (workspace: TilingWorkspace): React.ReactNode => (
      <section aria-label={workspace.name} className={`min-w-0 ${tokens.readSection}`}>
        <div className={`${tokens.readSectionBody} opacity-70`}>{workspace.name} has no panes yet.</div>
      </section>
    ),
    [tokens],
  );
  return (
    <TilingLinearView
      workspaces={workspaces}
      onWorkspacesChange={onWorkspacesChange}
      tiles={tiles}
      interaction={interaction}
      theme={theme}
      themeId={themeId}
      omitTiles={READ_OMITTED_TILE_IDS}
      // The swipe area and the cues' bounds: the rest of the screen, even for a short or empty workspace.
      className="min-w-0 flex-1"
      listClassName="flex min-w-0 flex-col gap-1"
      renderSection={renderSection}
      renderEmptyWorkspace={renderEmptyWorkspace}
    />
  );
}
