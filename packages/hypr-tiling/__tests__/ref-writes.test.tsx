/**
 * @jest-environment jsdom
 *
 * Refs that render does not write, and the reads that need render's own values.
 *
 * - A ref that mirrors state is written with every setState, so it holds the newest value asked for; a render that
 *   lacks a pending update (a sync render while a transition waits) does not put an older one back.
 * - A read that runs in render, or before a commit's insertion effects (`getSnapshotBeforeUpdate`), takes the
 *   render's own values, not the last commit's.
 *
 * The roots run outside `act`, which would flush the transition at once.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import {
  useTilingWorkspaceSetController,
  type TilingWorkspaceSetController,
} from "../react/use-tiling-workspace-set-controller";
import { useTilingWorkspaceTabs } from "../react/workspace-tabs";
import { useWorkspaceSwipeStore } from "../react/use-workspace-swipe";
import { useWorkspaceSwipeStage, workspaceCardOf, WorkspaceSwitchSentinel } from "../react/workspace-swipe-stage";
import type { UseWorkspaceTransitionResult } from "../react/workspace-transition";
import type { TilingWorkspaceTransitionDirection } from "../engine/workspace-transition";
import type { TilingWorkspaceSet } from "../engine/workspace-set";

const actFlag = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const savedActFlag: boolean | undefined = actFlag.IS_REACT_ACT_ENVIRONMENT;

beforeAll((): void => {
  actFlag.IS_REACT_ACT_ENVIRONMENT = false;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
    addListener: (): void => undefined,
    removeListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
});

afterAll((): void => {
  actFlag.IS_REACT_ACT_ENVIRONMENT = savedActFlag;
});

const mounted: Root[] = [];

afterEach((): void => {
  for (const root of mounted.splice(0)) {
    flushSync((): void => root.unmount());
  }
});

/** A root that commits each element at once. */
function syncRoot(): (element: React.ReactElement) => void {
  const root: Root = createRoot(document.createElement("div"));
  mounted.push(root);
  return (element: React.ReactElement): void => flushSync((): void => root.render(element));
}

const leaf = (id: string) => ({ kind: "leaf" as const, id: `leaf:${id}`, tileId: id });

const TWO: TilingWorkspaceSet = {
  workspaces: [
    { id: "main", name: "Main", layout: leaf("a") },
    { id: "ops", name: "Ops", layout: leaf("b") },
  ],
  activeId: "main",
};

describe("a ref that mirrors state holds the newest value asked for", (): void => {
  it("an action in a transition is not lost to a sync render before the next action", (): void => {
    const commits: TilingWorkspaceSet[] = [];
    const onCommit = (next: TilingWorkspaceSet): void => void commits.push(next);
    const handle: React.RefObject<TilingWorkspaceSetController | null> = { current: null };
    function Host({ tick }: { readonly tick: number }): React.ReactElement {
      const controller: TilingWorkspaceSetController = useTilingWorkspaceSetController({
        value: TWO,
        onCommit,
        nextWorkspaceName: (existing): string => `W${existing.length + 1}`,
      });
      React.useImperativeHandle(handle, (): TilingWorkspaceSetController => controller, [controller]);
      return <span data-tick={tick}>{controller.set.workspaces.length}</span>;
    }
    const render = syncRoot();
    render(<Host tick={0} />);

    // The create's state update waits in the transition; the sync render below does not include it.
    React.startTransition((): void => void handle.current!.create());
    render(<Host tick={1} />);
    handle.current!.rename("ops", "Ops 2");

    expect(commits).toHaveLength(2);
    expect(commits[1]!.workspaces.map((workspace): string => workspace.name)).toEqual(
      commits[0]!.workspaces.map((workspace): string => (workspace.id === "ops" ? "Ops 2" : workspace.name)),
    );
    expect(commits[1]!.workspaces).toHaveLength(3);
  });
});

describe("a read in render takes the render's own values", (): void => {
  it("the tab strip's panel props hide by the set being rendered", (): void => {
    const hiddenSeen: Array<boolean | undefined> = [];
    function Strip({ set }: { readonly set: TilingWorkspaceSet }): null {
      const tabs = useTilingWorkspaceTabs({ workspaces: set, onWorkspacesChange: (): void => undefined });
      hiddenSeen.push(tabs.panelProps(set.activeId).hidden);
      return null;
    }
    const render = syncRoot();
    render(<Strip set={TWO} />);
    render(<Strip set={{ ...TWO, activeId: "ops" }} />);
    expect(hiddenSeen).toEqual([false, false]);
  });

  it("a switch the host makes takes its direction from the set it switches in", (): void => {
    const directions: TilingWorkspaceTransitionDirection[] = [];
    const fakeStage: UseWorkspaceTransitionResult = {
      begin: (input: { readonly direction: TilingWorkspaceTransitionDirection }): void => void directions.push(input.direction),
      scrub: (): void => undefined,
      finish: (): void => undefined,
    } as unknown as UseWorkspaceTransitionResult;
    function Stage({ set }: { readonly set: TilingWorkspaceSet }): React.ReactElement {
      const store = useWorkspaceSwipeStore();
      const stage = useWorkspaceSwipeStage({
        mode: "slide",
        store,
        workspaces: set,
        cardOf: (workspace) => workspaceCardOf(workspace, []),
        swipeEnabled: false,
        wrap: false,
      });
      const stageRef = stage.bridge?.stageRef;
      React.useLayoutEffect((): void => {
        if (stageRef != null) stageRef.current = fakeStage;
      }, [stageRef]);
      return (
        <WorkspaceSwitchSentinel activeId={set.activeId} onBeforeSwitch={stage.onBeforeSwitch} onAfterSwitch={stage.onAfterSwitch} />
      );
    }
    const render = syncRoot();
    render(<Stage set={TWO} />);
    // A workspace added before the active one and switched to in the same update: by the new set, a step back.
    render(
      <Stage
        set={{ workspaces: [{ id: "new", name: "New", layout: null }, ...TWO.workspaces], activeId: "new" }}
      />,
    );
    expect(directions).toEqual(["prev"]);
  });
});
