/**
 * @jest-environment jsdom
 *
 * Refs that render does not write, and the reads that need render's own values.
 *
 * - A ref that mirrors state is written with every setState, so it holds the newest value asked for; a render that
 *   lacks a pending update (a sync render while a transition waits) does not put an older one back.
 * - A read that runs in render, or before a commit's insertion effects (`getSnapshotBeforeUpdate`), takes the
 *   render's own values, not the last commit's.
 * - A value kept across renders changes only with a render that commits: a render React discards leaves nothing.
 *
 * The roots run outside `act`, which would flush the transition at once.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import {
  useTilingWorkspaceSetController,
  type TilingWorkspaceSetController,
} from "../react/use-tiling-workspace-set-controller";
import { useTilingWorkspaceTabs } from "../react/workspace-tabs";
import {
  createWorkspaceSwipeStore,
  useWorkspaceSwipeDriver,
  useWorkspaceSwipeStore,
} from "../react/use-workspace-swipe";
import { resolveSwipeConfig, type TilingSwipeConfig } from "../engine/swipe-config";
import type { SchedulerPort } from "../engine/scheduler-port";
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

describe("a value kept across renders changes only with a render that commits", (): void => {
  it("a swipe config set in a discarded render does not rebuild the swipe's listeners", async (): Promise<void> => {
    const scheduler: SchedulerPort = {
      now: (): number => 0,
      setTimer: (): number => 0,
      clearTimer: (): void => {},
      requestFrame: (): number => 0,
      cancelFrame: (): void => {},
    };
    const store = createWorkspaceSwipeStore();
    const element: HTMLElement = document.createElement("div");
    document.body.appendChild(element);
    const added = jest.spyOn(element, "addEventListener");
    const removed = jest.spyOn(element, "removeEventListener");
    const first: TilingSwipeConfig = resolveSwipeConfig({ thresholdPx: 30 });
    const other: TilingSwipeConfig = resolveSwipeConfig({ thresholdPx: 60 });
    const thresholdsRendered: number[] = [];
    const never: Promise<never> = new Promise<never>((): void => undefined);
    const setConfigRef: { current: ((next: TilingSwipeConfig) => void) | null } = { current: null };

    function Driver({ config }: { readonly config: TilingSwipeConfig }): null {
      thresholdsRendered.push(config.thresholdPx);
      useWorkspaceSwipeDriver({
        store,
        element,
        wheel: true,
        touch: true,
        config,
        hasPrev: true,
        hasNext: true,
        dragActive: false,
        dispatch: (): void => undefined,
        scheduler,
      });
      return null;
    }
    // After the driver in the tree, so the driver's render with `other` runs before the throw.
    function Gate({ config }: { readonly config: TilingSwipeConfig }): null {
      if (config === other) React.use(never);
      return null;
    }
    function Host(): React.ReactElement {
      const [config, setConfig] = React.useState<TilingSwipeConfig>(first);
      setConfigRef.current = setConfig;
      return (
        <React.Suspense fallback={null}>
          <Driver config={config} />
          <Gate config={config} />
        </React.Suspense>
      );
    }
    const render = syncRoot();
    render(<Host />);
    const addedAtRest: number = added.mock.calls.length;
    const removedAtRest: number = removed.mock.calls.length;
    expect(addedAtRest).toBeGreaterThan(0);

    // The transition's render reaches the driver with `other`, then suspends for good: React discards it.
    React.startTransition((): void => setConfigRef.current!(other));
    for (let tick = 0; tick < 10 && !thresholdsRendered.includes(60); tick += 1) {
      await new Promise<void>((resolve): void => void setTimeout(resolve, 0));
    }
    expect(thresholdsRendered).toContain(60);

    // A sync render with the first numbers in a new object: the swipe keeps its machine and its listeners.
    flushSync((): void => setConfigRef.current!({ ...first }));
    expect(thresholdsRendered[thresholdsRendered.length - 1]).toBe(30);
    expect(added.mock.calls.length - addedAtRest).toBe(0);
    expect(removed.mock.calls.length - removedAtRest).toBe(0);
    element.remove();
  });
});
