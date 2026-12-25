"use client";

/**
 * A page of the host's own that swipes between workspaces and draws the swipe as the set-mode renderer does
 * ({@link TilingWorkspacePageStage}), and the active workspace's panes as one such page ({@link TilingLinearView}).
 * Both draw through the renderer's own stage and swipe wiring.
 */
import * as React from "react";

import { resolveInteractionCapabilities } from "../engine/interaction-capabilities";
import { tileOrderByLeafId } from "../engine/state";
import type {
  ResolvedTilingInteractionCapabilities,
  TilingCommand,
  TilingInteractionCapabilities,
  TilingTile,
} from "./types";
import { cycleWorkspace, type TilingWorkspace, type TilingWorkspaceSet } from "../engine/workspace-set";
import type { TilingWorkspaceTransitionMode } from "../engine/workspace-transition";
import { resolveTilingTheme, TilingThemeProvider, type TilingTheme, type TilingThemeId } from "./theme";
import { useLatestRef } from "./use-latest-ref";
import { useWorkspaceSwipeDriver, useWorkspaceSwipeStore } from "./use-workspace-swipe";
import {
  swipeInputsOf,
  useWorkspaceSwipeStage,
  workspaceCardOf,
  WorkspaceSwitchSentinel,
  type WorkspaceSwipeStage,
} from "./workspace-swipe-stage";
import { WorkspaceTransitionStageView, type TilingWorkspaceTransitionCard } from "./workspace-transition";

/** Props of {@link TilingWorkspacePageStage}. */
export interface TilingWorkspacePageStageProps {
  /** The workspace set; the page shows its active workspace. The set-mode renderer's prop. */
  readonly workspaces: TilingWorkspaceSet;
  /**
   * Receives the switched set when a swipe commits. Every set handed back here is a committed swipe (the set cycled by
   * one workspace); every other switch is the host's own. The set-mode renderer's prop.
   */
  readonly onWorkspacesChange: (next: TilingWorkspaceSet) => void;
  /**
   * The tile pool, used only for the card that stands in for the workspace ahead while a swipe is held (its panes'
   * titles). Optional: without it the card shows the workspace's name. A tile missing from the pool is left off.
   */
  readonly tiles?: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>;
  /**
   * The renderer's `interaction`: pass the same object. Read from it: `swipe`, and in `workspaces`: `enable`,
   * `switch.transition`, `switch.cues`, `switch.endLabels`, `switch.touchSwipe` and `switch.wheelSwipe`, resolved as
   * the renderer resolves them. Ignored: `workspaces.followMovedLeaf` and `workspaces.springLoad` (a page has no pane
   * drag).
   */
  readonly interaction?: Pick<TilingInteractionCapabilities, "swipe" | "workspaces">;
  /** A full theme, as the renderer's `theme` prop; wins over `themeId`. */
  readonly theme?: TilingTheme;
  /** A bundled theme, as the renderer's `themeId` prop. */
  readonly themeId?: TilingThemeId;
  /** The host's page. It changes in the same render as `workspaces`. */
  readonly children?: React.ReactNode;
  /** On the stage's root. Its box is the swipe area and the bounds of the cues: give it a minimum height. */
  readonly className?: string;
  /** On the stage's root, after the stage's own style. */
  readonly style?: React.CSSProperties;
  /** `false`: put no style sheet on the page; the host loads the library's CSS itself. Default `true`. */
  readonly injectStyles?: boolean;
}

/** The stage with the linear view's card filter (internal). */
interface PageStageProps extends TilingWorkspacePageStageProps {
  /** Only these tiles are listed on the card (the ones the page shows). */
  readonly cardInclude?: (tileId: string) => boolean;
}

const NO_INTERACTION: Pick<TilingInteractionCapabilities, "swipe" | "workspaces"> = {};

function PageStage(props: PageStageProps): React.ReactElement {
  const { workspaces } = props;
  const interaction = props.interaction ?? NO_INTERACTION;
  // Only the picked fields reach the resolver: nothing else in a host's `interaction` can change the page.
  const capabilities: ResolvedTilingInteractionCapabilities = React.useMemo(
    (): ResolvedTilingInteractionCapabilities =>
      resolveInteractionCapabilities({ swipe: interaction.swipe, workspaces: interaction.workspaces }),
    [interaction.swipe, interaction.workspaces],
  );
  const theme: TilingTheme = props.theme ?? resolveTilingTheme(props.themeId);
  const mode: TilingWorkspaceTransitionMode = capabilities.workspaces.enable
    ? capabilities.workspaces.switch.transition
    : "none";
  const inputs = swipeInputsOf(capabilities);
  const store = useWorkspaceSwipeStore();
  const count: number = workspaces.workspaces.length;
  const wrap: boolean = capabilities.swipe.wrap && count > 1;
  const tiles = props.tiles;
  const cardInclude = props.cardInclude;
  const stage: WorkspaceSwipeStage = useWorkspaceSwipeStage({
    mode,
    cues: capabilities.workspaces.switch.cues,
    endLabels: capabilities.workspaces.switch.endLabels,
    store,
    workspaces,
    cardOf: (workspace: TilingWorkspace): TilingWorkspaceTransitionCard =>
      workspaceCardOf(workspace, tiles, { missing: "omit", include: cardInclude }),
    swipeEnabled: inputs.wheel || inputs.touch,
    wrap,
  });

  const workspacesRef = useLatestRef<TilingWorkspaceSet>(workspaces);
  const onWorkspacesChangeRef = useLatestRef(props.onWorkspacesChange);
  const emitSwitch = stage.emitSwitch;
  // A committed swipe: the set cycled by one, emitted to the stage first (it arms before the page changes).
  const dispatch = React.useCallback(
    (command: TilingCommand): void => {
      if (command.kind !== "cycle-workspace") {
        return;
      }
      const current: TilingWorkspaceSet = workspacesRef.current;
      const next: TilingWorkspaceSet = cycleWorkspace(current, command.direction);
      if (next.activeId === current.activeId) {
        return;
      }
      emitSwitch(next.activeId, command.direction === "previous" ? "prev" : "next");
      onWorkspacesChangeRef.current(next);
    },
    [emitSwitch, onWorkspacesChangeRef, workspacesRef],
  );

  const [root, setRoot] = React.useState<HTMLDivElement | null>(null);
  const activeIndex: number = workspaces.workspaces.findIndex(
    (workspace: TilingWorkspace): boolean => workspace.id === workspaces.activeId,
  );
  useWorkspaceSwipeDriver({
    store,
    element: root,
    wheel: inputs.wheel,
    touch: inputs.touch,
    config: capabilities.swipe,
    hasPrev: activeIndex > 0,
    hasNext: activeIndex >= 0 && activeIndex < count - 1,
    dragActive: false,
    dispatch,
    settleGate: stage.settleGate,
    activeIndex: Math.max(0, activeIndex),
    count,
    wrap,
    onFrame: stage.onFrame,
  });

  const bridge = stage.bridge;
  return (
    <TilingThemeProvider theme={theme}>
      <WorkspaceTransitionStageView
        ref={bridge?.stageRef}
        geometry="page"
        mode={mode}
        onSettled={bridge?.onSettled}
        cues={bridge?.cues}
        endLabels={bridge?.endLabels}
        onProgress={bridge?.onProgress}
        className={props.className}
        style={props.style}
        injectStyles={props.injectStyles}
        touchSwipe={inputs.touch}
        rootRef={setRoot}
      >
        {props.children}
      </WorkspaceTransitionStageView>
      {bridge != null ? (
        <WorkspaceSwitchSentinel
          activeId={workspaces.activeId}
          onBeforeSwitch={stage.onBeforeSwitch}
          onAfterSwitch={stage.onAfterSwitch}
        />
      ) : null}
    </TilingThemeProvider>
  );
}

/**
 * A page of the host's own, scrolled by the document, that swipes between workspaces and draws the swipe as the
 * set-mode renderer does: the slide, the cues between workspaces, the card for the workspace ahead, the rubber band
 * and the end cue, on the same timing and in the same theme. A switch the host makes (a tab in its bar) slides too.
 * With the defaults (no swipe input, `transition: "none"`) it is a plain page. Under reduced motion nothing is drawn
 * and a swipe still switches.
 *
 * The stage never scrolls the document. A host that wants the new page from its top scrolls in a layout effect of the
 * same commit as the switch.
 *
 * Limits:
 * - The document is the scroller (a scrolling element of the host's is not covered).
 * - The root's box is the swipe area and the bounds of the cues, which are drawn over its part on screen. A bar pinned
 *   over the page sets `scroll-padding-top` (a bottom bar `scroll-padding-bottom`) on the document to its height;
 *   `scroll-padding` set for scroll snapping gives a smaller area.
 * - A `position: fixed` or `sticky` element inside the page moves with the page while a swipe is drawn, and the copy
 *   of the outgoing page shows it where it sits in the page.
 * - An ancestor that makes a containing block for fixed elements (`transform`, `filter` and the like) can make the
 *   cues lag during a scroll; in development the stage warns once.
 * - The browser's back gesture on a trackpad swipe is stopped by `overscroll-behavior-x: none` on the document, which
 *   is the host's.
 *
 * @example
 * ```tsx
 * <TilingWorkspacePageStage
 *   workspaces={set}
 *   onWorkspacesChange={setSet}
 *   tiles={tiles}
 *   interaction={interaction} // the renderer's
 *   className="min-h-svh"
 * >
 *   <MyCards workspace={set.activeId} />
 * </TilingWorkspacePageStage>
 * ```
 */
export function TilingWorkspacePageStage(props: TilingWorkspacePageStageProps): React.ReactElement {
  return <PageStage {...props} />;
}

/** One section of a {@link TilingLinearView}. */
export interface TilingLinearViewSection {
  /** The tile this section shows. */
  readonly tile: TilingTile;
  /** Its place in the reading order, from 0. */
  readonly index: number;
  /** How many sections the page has. */
  readonly count: number;
}

/** Props of {@link TilingLinearView}. */
export interface TilingLinearViewProps extends Omit<TilingWorkspacePageStageProps, "children" | "tiles"> {
  /** The tile pool: the sections' content, and the card's titles. */
  readonly tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>;
  /** Tile ids the view leaves out (panes that only work inside the renderer, say). The card leaves them out too. */
  readonly omitTiles?: ReadonlyArray<string>;
  /**
   * Draws one section. Default: a `<section>` labelled with the tile's title, holding the title and the tile's content.
   * Each section takes its content's own height: the view gives it none.
   */
  readonly renderSection?: (section: TilingLinearViewSection) => React.ReactNode;
  /** Drawn in place of the sections when the active workspace has none (as the renderer's prop). */
  readonly renderEmptyWorkspace?: (workspace: TilingWorkspace) => React.ReactNode;
  /** On the element that holds the sections. */
  readonly listClassName?: string;
  /** On the element that holds the sections. */
  readonly listStyle?: React.CSSProperties;
}

function defaultSection(section: TilingLinearViewSection): React.ReactNode {
  return (
    <section aria-label={section.tile.title}>
      <div>{section.tile.title}</div>
      {section.tile.content}
    </section>
  );
}

function tileIn(
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>,
  tileId: string,
): TilingTile | undefined {
  if (Array.isArray(tiles)) {
    return (tiles as ReadonlyArray<TilingTile>).find((tile: TilingTile): boolean => tile.id === tileId);
  }
  return (tiles as ReadonlyMap<string, TilingTile>).get(tileId);
}

/** The tiles a linear view shows for a workspace, in reading order: each once, less the omitted and missing ones. */
export function linearViewTiles(
  workspace: TilingWorkspace | null,
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>,
  omitted: ReadonlySet<string>,
): ReadonlyArray<TilingTile> {
  if (workspace?.layout == null) {
    return [];
  }
  const seen: Set<string> = new Set<string>();
  const shown: TilingTile[] = [];
  for (const tileId of tileOrderByLeafId(workspace.layout)) {
    if (omitted.has(tileId) || seen.has(tileId)) continue;
    seen.add(tileId);
    const tile: TilingTile | undefined = tileIn(tiles, tileId);
    if (tile != null) shown.push(tile);
  }
  return shown;
}

/**
 * The active workspace's panes as one page in reading order (each member of a tab group too, every tile once), inside
 * a {@link TilingWorkspacePageStage}. Each section is keyed by its tile id, so a tile in two workspaces keeps its state
 * across a switch. The view reads the layout tree only: the renderer's maximized pane and folds do not apply, and a
 * collapsed pane's content is shown. Renders on the server; nothing is measured before a swipe.
 *
 * @example
 * ```tsx
 * <TilingLinearView
 *   workspaces={set}
 *   onWorkspacesChange={setSet}
 *   tiles={tiles}
 *   interaction={interaction} // the renderer's
 *   omitTiles={["terminal"]}
 *   className="min-h-svh"
 *   renderSection={({ tile, index, count }) => (
 *     <section aria-label={tile.title}>
 *       <h2>{tile.title} ({index + 1}/{count})</h2>
 *       {tile.content}
 *     </section>
 *   )}
 * />
 * ```
 */
export function TilingLinearView(props: TilingLinearViewProps): React.ReactElement {
  const { tiles, omitTiles, renderSection, renderEmptyWorkspace, listClassName, listStyle, ...stageProps } = props;
  const omitKey: string = (omitTiles ?? []).join("\n");
  const omitted: ReadonlySet<string> = React.useMemo(
    (): ReadonlySet<string> => new Set<string>(omitKey === "" ? [] : omitKey.split("\n")),
    [omitKey],
  );
  const set: TilingWorkspaceSet = props.workspaces;
  const active: TilingWorkspace | null =
    set.workspaces.find((workspace: TilingWorkspace): boolean => workspace.id === set.activeId) ?? null;
  const shown: ReadonlyArray<TilingTile> = linearViewTiles(active, tiles, omitted);
  const draw: (section: TilingLinearViewSection) => React.ReactNode = renderSection ?? defaultSection;
  const cardInclude = React.useCallback((tileId: string): boolean => !omitted.has(tileId), [omitted]);
  return (
    <PageStage {...stageProps} tiles={tiles} cardInclude={cardInclude}>
      <div data-hpt-linear-view="" className={listClassName} style={listStyle}>
        {shown.length === 0
          ? active != null
            ? renderEmptyWorkspace?.(active)
            : null
          : shown.map(
              (tile: TilingTile, index: number): React.ReactElement => (
                <React.Fragment key={tile.id}>{draw({ tile, index, count: shown.length })}</React.Fragment>
              ),
            )}
      </div>
    </PageStage>
  );
}
