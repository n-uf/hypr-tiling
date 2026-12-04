/**
 * The requested state holder: it lays what was asked for over the committed state, holds only what a host answers
 * (layout, focus, maximize, set, memory), and forgets it at a clear (a commit) or when the synchronous run ends (a
 * microtask), never at a microtask scheduled for an older patch.
 */
import { describe, expect, it } from "@jest/globals";
import { createTilingRequestedState, type TilingRequestedState } from "../engine/command-chain";
import type { TilingCommandGates } from "../engine/commands";
import type { TilingCommandState } from "../engine/command-router";
import type { TilingLayoutNode } from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";

const leaf = (id: string): TilingLayoutNode => ({ kind: "leaf", id, tileId: `t${id}` });
const AB: TilingLayoutNode = { kind: "split", id: "root", axis: "horizontal", ratio: 0.5, first: leaf("A"), second: leaf("B") };
const SET: TilingWorkspaceSet = {
  activeId: "w1",
  workspaces: [
    { id: "w1", name: "One", layout: AB },
    { id: "w2", name: "Two", layout: leaf("F") },
  ],
};

function committed(overrides: Partial<TilingCommandState> = {}): TilingCommandState {
  return {
    gates: {} as TilingCommandGates,
    folded: false,
    layout: AB,
    focusedLeafId: "A",
    maximizedLeafId: null,
    focusHistory: { entries: ["A"] },
    moveMode: null,
    domFocusLeafId: "A",
    stage: { width: 1000, height: 800 },
    config: { gapPx: 0, handleSizePx: 0, minPaneSizePx: 100 },
    expectedTileIds: [],
    collapsedExtentPx: 28,
    measure: { paneSize: () => null, viewport: () => null, paneFocusable: () => true },
    workspaces: { set: SET, defaults: undefined, followMovedLeaf: true },
    ...overrides,
  };
}

/** A holder whose end-of-run clears wait in a queue the test runs. */
function manual(): { readonly holder: TilingRequestedState; readonly runQueued: () => number } {
  const queue: Array<() => void> = [];
  const holder: TilingRequestedState = createTilingRequestedState((run: () => void): void => {
    queue.push(run);
  });
  return {
    holder,
    runQueued: (): number => {
      const runs: Array<() => void> = queue.splice(0);
      for (const run of runs) {
        run();
      }
      return runs.length;
    },
  };
}

describe("the requested state", (): void => {
  it("is the committed state, the same object, while nothing is requested", (): void => {
    const { holder } = manual();
    const state: TilingCommandState = committed();
    expect(holder.read(state)).toBe(state);
  });

  it("lays the requested layout, focus, maximize, set and memory over the committed state", (): void => {
    const { holder } = manual();
    const set: TilingWorkspaceSet = { ...SET, activeId: "w2" };
    const memory = new Map([["w1", { focus: "B", maximize: null }]]);
    holder.advance(
      committed({
        layout: leaf("F"),
        focusedLeafId: "F",
        maximizedLeafId: "F",
        workspaces: { set, defaults: undefined, followMovedLeaf: true, memory },
      }),
    );
    const read: TilingCommandState = holder.read(committed());
    expect(read.layout).toEqual(leaf("F"));
    expect(read.focusedLeafId).toBe("F");
    expect(read.maximizedLeafId).toBe("F");
    expect(read.workspaces?.set).toBe(set);
    expect(read.workspaces?.memory).toBe(memory);
  });

  it("never holds what is read live: move mode, focus history and document focus pass through", (): void => {
    const { holder } = manual();
    holder.advance(
      committed({
        moveMode: { sourceLeafId: "A", targetLeafId: null, placement: null },
        focusHistory: { entries: ["B", "A"] },
        domFocusLeafId: "B",
      }),
    );
    const live: TilingCommandState = committed({ focusHistory: { entries: ["A", "B"] }, domFocusLeafId: null });
    const read: TilingCommandState = holder.read(live);
    expect(read.moveMode).toBeNull();
    expect(read.focusHistory).toBe(live.focusHistory);
    expect(read.domFocusLeafId).toBeNull();
    expect(Object.keys(holder.patch()).sort()).toEqual(["focusedLeafId", "layout", "maximizedLeafId", "memory", "set"]);
  });

  it("a clear (a commit) forgets the request", (): void => {
    const { holder } = manual();
    holder.advance(committed({ focusedLeafId: "B" }));
    holder.clear();
    const state: TilingCommandState = committed();
    expect(holder.read(state)).toBe(state);
  });

  it("the end of the synchronous run forgets the request", async (): Promise<void> => {
    const holder: TilingRequestedState = createTilingRequestedState();
    holder.advance(committed({ focusedLeafId: "B" }));
    expect(holder.read(committed()).focusedLeafId).toBe("B");
    await Promise.resolve();
    expect(holder.read(committed()).focusedLeafId).toBe("A");
  });

  it("one end-of-run clear per run: a second advance in the run schedules none", (): void => {
    const { holder, runQueued } = manual();
    holder.advance(committed({ focusedLeafId: "B" }));
    holder.advance(committed({ focusedLeafId: "A", maximizedLeafId: "A" }));
    expect(runQueued()).toBe(1);
    expect(holder.read(committed()).maximizedLeafId).toBeNull();
  });

  it("a clear scheduled for an older request never clears a newer one", (): void => {
    const queue: Array<() => void> = [];
    const holder: TilingRequestedState = createTilingRequestedState((run: () => void): void => {
      queue.push(run);
    });
    holder.advance(committed({ focusedLeafId: "B" }));
    holder.clear();
    holder.advance(committed({ focusedLeafId: "B", maximizedLeafId: "B" }));
    expect(queue).toHaveLength(2);
    queue[0]();
    expect(holder.read(committed()).maximizedLeafId).toBe("B");
    queue[1]();
    expect(holder.read(committed()).maximizedLeafId).toBeNull();
  });

  it("a request in a later run is scheduled again after the end-of-run clear", (): void => {
    const { holder, runQueued } = manual();
    holder.advance(committed({ focusedLeafId: "B" }));
    runQueued();
    holder.advance(committed({ focusedLeafId: "B" }));
    expect(holder.read(committed()).focusedLeafId).toBe("B");
    expect(runQueued()).toBe(1);
    expect(holder.read(committed()).focusedLeafId).toBe("A");
  });

  it("a request of one value pins that value only: the others stay the committed ones", (): void => {
    const { holder, runQueued } = manual();
    holder.request({ maximizedLeafId: "B" });
    expect(Object.keys(holder.patch())).toEqual(["maximizedLeafId"]);
    const later: TilingCommandState = committed({ layout: leaf("A"), focusedLeafId: "B" });
    const read: TilingCommandState = holder.read(later);
    expect(read.maximizedLeafId).toBe("B");
    expect(read.layout).toBe(later.layout);
    expect(read.focusedLeafId).toBe("B");
    expect(read.workspaces?.set).toBe(SET);
    holder.request({ focusedLeafId: "A" });
    expect(runQueued()).toBe(1);
    expect(holder.read(later)).toBe(later);
  });

  it("single-layout mode: no set to lay over", (): void => {
    const { holder } = manual();
    holder.advance(committed({ workspaces: null, focusedLeafId: "B" }));
    const read: TilingCommandState = holder.read(committed({ workspaces: null }));
    expect(read.workspaces).toBeNull();
    expect(read.focusedLeafId).toBe("B");
  });

  it("the last reported layout outlives a clear and the end of the run, and only a report sets it", (): void => {
    const { holder, runQueued } = manual();
    expect(holder.lastReportedLayout()).toBeNull();
    // A request or an advance names a layout the host was asked for in a patch, not a report of one.
    holder.request({ layout: leaf("A") });
    holder.advance(committed({ layout: leaf("B") }));
    expect(holder.lastReportedLayout()).toBeNull();
    holder.noteReportedLayout(AB);
    expect(holder.lastReportedLayout()).toBe(AB);
    holder.clear();
    runQueued();
    expect(holder.lastReportedLayout()).toBe(AB);
    // A later request or advance, and the end of its run, leave the last report as it was.
    holder.advance(committed({ layout: leaf("C") }));
    holder.request({ layout: leaf("D") });
    runQueued();
    expect(holder.patch()).toEqual({});
    expect(holder.lastReportedLayout()).toBe(AB);
    const later: TilingLayoutNode = leaf("E");
    holder.noteReportedLayout(later);
    expect(holder.lastReportedLayout()).toBe(later);
  });
});
