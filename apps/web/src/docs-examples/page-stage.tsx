import { useLayoutEffect, useState, type ReactElement, type ReactNode } from "react";
import type {
  TilingInteractionCapabilities,
  TilingTile,
} from "@n-uf/hypr-tiling";
import {
  TilingLinearView,
  TilingWorkspacePageStage,
  type TilingLinearViewSection,
  type TilingWorkspace,
  type TilingWorkspaceSet,
} from "@n-uf/hypr-tiling/workspaces";

// A page of your own, scrolled by the document, that swipes between
// workspaces and draws the swipe as the renderer does: the slide, the cues
// between workspaces, the card for the workspace ahead and the end cue. Pass
// it the same `interaction` (and theme) your renderer takes, so each setting is
// said once.

const tiles: TilingTile[] = [
  { id: "notes", title: "Notes", content: <p>Today's notes.</p> },
  { id: "preview", title: "Preview", content: <p>The rendered page.</p> },
  { id: "log", title: "Log", content: <pre>build ok</pre> },
];

const initial: TilingWorkspaceSet = {
  activeId: "write",
  workspaces: [
    {
      id: "write",
      name: "Write",
      layout: {
        kind: "split",
        id: "write-root",
        axis: "horizontal",
        ratio: 0.5,
        first: { kind: "leaf", id: "notes", tileId: "notes" },
        second: { kind: "leaf", id: "preview", tileId: "preview" },
      },
    },
    { id: "debug", name: "Debug", layout: { kind: "leaf", id: "log", tileId: "log" } },
    { id: "spare", name: "Spare", layout: null },
  ],
};

// The renderer's interaction: a finger swipes, a switch slides, with cues.
const interaction: TilingInteractionCapabilities = {
  workspaces: {
    switch: {
      touchSwipe: true,
      transition: "slide",
      cues: { between: "label", ends: "wall" },
      endLabels: { first: "Start", last: "End" },
    },
  },
};

/** The stage never scrolls the document: a new workspace starts at its top here, in the same commit. */
function useTopOnSwitch(activeId: string): void {
  useLayoutEffect((): void => {
    window.scrollTo(0, 0);
  }, [activeId]);
}

// 1. The stage around a page of your own (here, one card per workspace).
export function CardsPage(): ReactElement {
  const [set, setSet] = useState<TilingWorkspaceSet>(initial);
  useTopOnSwitch(set.activeId);
  const active: TilingWorkspace | undefined = set.workspaces.find(
    (workspace: TilingWorkspace): boolean => workspace.id === set.activeId,
  );
  return (
    <TilingWorkspacePageStage
      workspaces={set}
      onWorkspacesChange={setSet}
      tiles={tiles} // for the card's titles only
      interaction={interaction}
      // The swipe area and the cues' bounds: give it the screen's height.
      style={{ minHeight: "100svh" }}
    >
      <article>
        <h1>{active?.name}</h1>
        <p>Swipe sideways for the next workspace.</p>
      </article>
    </TilingWorkspacePageStage>
  );
}

// 2. The linear view: the active workspace's panes as one page, in reading order.
export function ReadingPage(): ReactElement {
  const [set, setSet] = useState<TilingWorkspaceSet>(initial);
  useTopOnSwitch(set.activeId);
  return (
    <TilingLinearView
      workspaces={set}
      onWorkspacesChange={setSet}
      tiles={tiles}
      interaction={interaction}
      style={{ minHeight: "100svh" }}
      listStyle={{ display: "flex", flexDirection: "column", gap: 8 }}
      // Sections take their content's own height: the view gives them none.
      renderSection={({ tile, index, count }: TilingLinearViewSection): ReactNode => (
        <section aria-label={tile.title}>
          <h2>
            {tile.title} ({index + 1}/{count})
          </h2>
          {tile.content}
        </section>
      )}
      renderEmptyWorkspace={(workspace: TilingWorkspace): ReactNode => <p>{workspace.name} has no panes yet.</p>}
    />
  );
}

// A pinned bar over the page? Set `scroll-padding-top` on the document to its
// height, and `overscroll-behavior-x: none` so a sideways swipe doesn't also go
// back a page:
//
//   html { scroll-padding-top: 48px; overscroll-behavior-x: none; }
