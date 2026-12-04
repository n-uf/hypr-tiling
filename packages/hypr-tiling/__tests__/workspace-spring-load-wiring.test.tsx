/**
 * @jest-environment jsdom
 *
 * N3 wiring — spring-loaded workspace-tab drop on the set-mode renderer
 * (`interaction.workspaces.springLoad`, contract in the module doc of
 * `engine/workspace-spring-load.ts`): a dragged pane parked over another
 * workspace's tab for `dwellMs` commits into that workspace
 * (`moveLeafToWorkspace` + `switchWorkspace`), the callbacks fire
 * (`onMoveLeaf`, `onWorkspaceSwitch({ via: "spring-load" })`), and the drag
 * continues (`REARM`) on the leaf's new seat in the destination tree under the
 * still-held pointer, where a later release / Escape settles as an ordinary
 * drag. Disabled capability, a hover that leaves before the dwell, the active
 * workspace's own tab and a drag cancelled mid-dwell all fire nothing.
 *
 * Fake timers drive both the dwell timer (window scheduler) and jsdom's rAF
 * (the drag input coalescer). Geometry is stubbed as in
 * `workspace-tab-drop.test.ts`.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render, type RenderResult } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { WORKSPACE_TRANSITION_CLONE_ATTR } from "../react/dom-view-capture";
import { resolveTilingTheme, type TilingTheme } from "../react/theme";
import { queryWorkspaceSet, type TilingWorkspaceSet } from "../engine/workspace-set";
import { DRAG_RECOVERY_DEFAULT_MAX_DRAGGING_IDLE_MS } from "../engine/drag-recovery";
import { seeded } from "./golden/cases";
import type {
  TilingClientPoint,
  TilingCommand,
  TilingCommandHandle,
  TilingControlledChangeReason,
  TilingExternalDragHover,
  TilingInteractionCapabilities,
  TilingLayoutNode,
  TilingLeafNode,
  TilingTile,
  TilingWorkspaceSwitchEvent,
  TilingWorkspaceTabDragHover,
} from "../engine/types";

const TILES: ReadonlyArray<TilingTile> = [
  { id: "a", title: "alpha", accent: "amber" },
  { id: "b", title: "beta", accent: "cyan" },
  { id: "c", title: "gamma", accent: "amber" },
];

function leaf(id: string): TilingLeafNode {
  return { kind: "leaf", id: `leaf:${id}`, tileId: id };
}

const MAIN_LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "main-root",
  axis: "horizontal",
  ratio: 0.5,
  first: leaf("a"),
  second: leaf("b"),
};

// main: a | b      ops: c
function twoWorkspaces(): TilingWorkspaceSet {
  return {
    workspaces: [
      { id: "main", name: "Main", layout: MAIN_LAYOUT },
      { id: "ops", name: "Ops", layout: leaf("c") },
    ],
    activeId: "main",
  };
}

const OPS_TAB: TilingWorkspaceTabDragHover = {
  kind: "workspace-tab",
  targetId: "tab:ops",
  workspaceId: "ops",
  point: { x: 320, y: 24 },
};
const MAIN_TAB: TilingWorkspaceTabDragHover = {
  kind: "workspace-tab",
  targetId: "tab:main",
  workspaceId: "main",
  point: { x: 120, y: 24 },
};

/** The tab strip occupies y ≤ 30: x < 200 is `main`, x ≥ 200 is `ops`. */
function tabStripResolver(point: TilingClientPoint): TilingExternalDragHover | null {
  if (point.y > 30) {
    return null;
  }
  return point.x >= 200 ? { ...OPS_TAB, point } : { ...MAIN_TAB, point };
}

const PANE_RECT: DOMRect = {
  x: 10,
  y: 40,
  left: 10,
  top: 40,
  right: 210,
  bottom: 190,
  width: 200,
  height: 150,
  toJSON: (): Record<string, number> => ({}),
};

beforeAll((): void => {
  const globalScope = globalThis as unknown as {
    ResizeObserver?: unknown;
    PointerEvent?: typeof PointerEvent;
  };
  if (typeof globalScope.ResizeObserver === "undefined") {
    class StubResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    globalScope.ResizeObserver = StubResizeObserver;
  }
  if (typeof globalScope.PointerEvent === "undefined") {
    class StubPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
        this.pointerType = init.pointerType ?? "mouse";
      }
    }
    globalScope.PointerEvent = StubPointerEvent as unknown as typeof PointerEvent;
  }
  HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect(): DOMRect {
    return PANE_RECT;
  };
});

beforeEach((): void => {
  jest.useFakeTimers();
});

afterEach((): void => {
  cleanup();
  jest.useRealTimers();
});

const DWELL_MS: number = 300;

interface HostProps {
  readonly initial?: TilingWorkspaceSet;
  readonly workspaces?: TilingInteractionCapabilities["workspaces"];
  readonly onWorkspacesChange?: (next: TilingWorkspaceSet) => void;
  readonly onMoveLeaf?: (leafId: string, from: string, to: string) => void;
  readonly onWorkspaceSwitch?: (event: TilingWorkspaceSwitchEvent) => void;
  readonly onExternalDragHoverChange?: (hover: TilingExternalDragHover | null) => void;
  readonly externalDragHover?: TilingExternalDragHover | null;
  readonly theme?: TilingTheme;
  readonly tiles?: ReadonlyArray<TilingTile>;
  readonly handle?: React.Ref<TilingCommandHandle>;
  readonly onFocusedLeafChange?: (leafId: string, reason: TilingControlledChangeReason) => void;
  readonly onMaximizedLeafChange?: (leafId: string | null, reason: TilingControlledChangeReason) => void;
  /** The host keeps its set: it ignores every `onWorkspacesChange`. */
  readonly ignoreSets?: boolean;
  /** The drag recovery layer (default off, so the long `advance` calls here never meet the idle watchdog). */
  readonly dragRecovery?: TilingInteractionCapabilities["dragRecovery"];
}

/** A controlled host that APPLIES every emitted set (unless `ignoreSets`) and forwards the callbacks. */
function Host(props: HostProps): React.ReactElement {
  const [set, setSet] = React.useState<TilingWorkspaceSet>(props.initial ?? twoWorkspaces());
  const onWorkspacesChange = props.onWorkspacesChange;
  const ignoreSets: boolean = props.ignoreSets === true;
  const handleChange = React.useCallback(
    (next: TilingWorkspaceSet): void => {
      if (!ignoreSets) {
        setSet(next);
      }
      onWorkspacesChange?.(next);
    },
    [ignoreSets, onWorkspacesChange],
  );
  return React.createElement(
    "div",
    { "data-host-active": set.activeId },
    React.createElement(TilingRenderer, {
      ref: props.handle,
      onFocusedLeafChange: props.onFocusedLeafChange,
      onMaximizedLeafChange: props.onMaximizedLeafChange,
      workspaces: set,
      onWorkspacesChange: handleChange,
      onMoveLeaf: props.onMoveLeaf,
      onWorkspaceSwitch: props.onWorkspaceSwitch,
      tiles: props.tiles ?? TILES,
      config: { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 },
      theme: props.theme,
      interaction: {
        dragRecovery: props.dragRecovery ?? { enable: false },
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
        workspaces: props.workspaces ?? { springLoad: { dwellMs: DWELL_MS } },
      },
      resolveExternalDragHover: props.externalDragHover === undefined ? tabStripResolver : undefined,
      externalDragHover: props.externalDragHover,
      onExternalDragHoverChange: props.onExternalDragHoverChange,
    }),
  );
}

function dispatchPointer(target: EventTarget, type: string, init: PointerEventInit): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      ...init,
    }),
  );
}

/** Fake timers drive jsdom's rAF: two frames flush the input coalescer. */
function flushFrames(): void {
  act((): void => {
    jest.advanceTimersByTime(40);
  });
}

function advance(ms: number): void {
  act((): void => {
    jest.advanceTimersByTime(ms);
  });
}

function movePointer(x: number, y: number): void {
  act((): void => {
    dispatchPointer(window, "pointermove", { clientX: x, clientY: y });
  });
  flushFrames();
}

function startLiveDrag(container: HTMLElement, leafId: string): void {
  const header: HTMLElement | null = container.querySelector(
    `article[data-leaf-id="${leafId}"] header`,
  );
  if (header == null) {
    throw new Error(`expected a default-tile header for ${leafId}`);
  }
  act((): void => {
    dispatchPointer(header, "pointerdown", { clientX: 20, clientY: 60 });
  });
  flushFrames();
  movePointer(60, 100);
}

function releasePointer(x: number, y: number): void {
  act((): void => {
    dispatchPointer(window, "pointerup", { clientX: x, clientY: y });
  });
  flushFrames();
}

function pressEscape(): void {
  act((): void => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  flushFrames();
}

/** Leaves laid out in the live tree (not parked, not in a clone, not the lifted pane the pointer holds). */
function liveLeafIds(container: HTMLElement): ReadonlyArray<string> {
  return Array.from(container.querySelectorAll<HTMLElement>("article[data-leaf-id]"))
    .filter(
      (article: HTMLElement): boolean =>
        article.closest("[data-hpt-pane-pool]") == null &&
        article.closest("[data-hpt-lifted]") == null &&
        article.closest(`[${WORKSPACE_TRANSITION_CLONE_ATTR}]`) == null,
    )
    .map((article: HTMLElement): string => article.getAttribute("data-leaf-id") ?? "")
    .sort();
}

function activeWorkspaceId(result: RenderResult): string | null {
  return result.container.querySelector<HTMLElement>("[data-host-active]")?.getAttribute("data-host-active") ?? null;
}

/** The lifted pane the pointer holds while a live drag is in flight, or `null`. */
function ghost(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-hpt-lifted] [data-hpt-leaf]");
}

describe("N3 wiring — spring-loaded tab drop on the set-mode renderer", (): void => {
  it("dwell → fired: leaf moved + active switched, callbacks fire, the drag re-arms in the destination tree and an Escape then cancels it there", (): void => {
    const onWorkspacesChange = jest.fn((_next: TilingWorkspaceSet): void => {});
    const onMoveLeaf = jest.fn((_leafId: string, _from: string, _to: string): void => {});
    const onWorkspaceSwitch = jest.fn((_event: TilingWorkspaceSwitchEvent): void => {});
    const result: RenderResult = render(
      React.createElement(Host, { onWorkspacesChange, onMoveLeaf, onWorkspaceSwitch }),
    );
    startLiveDrag(result.container, "leaf:a");
    expect(ghost()).not.toBeNull();
    // Park over the `ops` tab.
    movePointer(320, 24);
    // Not yet: short of the dwell (the hover landed inside the 40 ms frame flush).
    advance(DWELL_MS - 60);
    expect(onWorkspacesChange).not.toHaveBeenCalled();
    expect(activeWorkspaceId(result)).toBe("main");

    advance(70);
    // Fired: the set moved `a` into `ops` and switched there, in ONE emission.
    expect(onWorkspacesChange).toHaveBeenCalledTimes(1);
    const next: TilingWorkspaceSet = onWorkspacesChange.mock.calls[0][0];
    expect(next.activeId).toBe("ops");
    expect(queryWorkspaceSet(next).workspacesOfLeaf("leaf:a")).toEqual(["ops"]);
    expect(next.workspaces[0].layout).toEqual(leaf("b"));
    expect(next.workspaces[1].layout?.kind).toBe("split");
    expect(onMoveLeaf).toHaveBeenCalledWith("leaf:a", "main", "ops");
    expect(onWorkspaceSwitch).toHaveBeenCalledWith({ from: "main", to: "ops", via: "spring-load" });
    // The destination tree is live (the picked-up leaf is lifted and held
    // under the pointer, so the tree shows the survivors only) …
    expect(activeWorkspaceId(result)).toBe("ops");
    expect(liveLeafIds(result.container)).toEqual(["leaf:c"]);
    // … and the drag continued there: the pane is still held.
    expect(ghost()).not.toBeNull();

    // The re-armed drag is an ordinary drag: Escape cancels it on the NEW
    // tree (the pane settles on its new seat) and the set is untouched.
    pressEscape();
    expect(ghost()).toBeNull();
    expect(onWorkspacesChange).toHaveBeenCalledTimes(1);
    expect(liveLeafIds(result.container)).toEqual(["leaf:a", "leaf:c"]);
    // A stale release afterwards is inert.
    releasePointer(100, 100);
    expect(onWorkspacesChange).toHaveBeenCalledTimes(1);
  });

  it("with the drag recovery on, a carried pane held still on the tab past the idle deadline stays held, and the release then ends the drag", (): void => {
    // jsdom has no pointer capture: the root holds it as a browser would until the release.
    const held: Set<number> = new Set<number>();
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
    proto.setPointerCapture = (id: number): void => {
      held.add(id);
    };
    proto.releasePointerCapture = (id: number): void => {
      held.delete(id);
    };
    proto.hasPointerCapture = (id: number): boolean => held.has(id);
    try {
      const onWorkspacesChange = jest.fn((_next: TilingWorkspaceSet): void => {});
      const result: RenderResult = render(
        React.createElement(Host, { onWorkspacesChange, dragRecovery: { enable: true } }),
      );
      startLiveDrag(result.container, "leaf:a");
      movePointer(320, 24);
      advance(DWELL_MS + 10);
      expect(activeWorkspaceId(result)).toBe("ops");
      expect(ghost()).not.toBeNull();
      // Held still on the tab, the button down, past the default idle deadline.
      advance(DRAG_RECOVERY_DEFAULT_MAX_DRAGGING_IDLE_MS + 100);
      expect(ghost()).not.toBeNull();
      expect(document.querySelector("[data-hpt-drag-held]")).not.toBeNull();
      expect(held.has(1)).toBe(true);
      // The release ends it as an ordinary drag on the new tree.
      act((): void => {
        held.delete(1);
      });
      releasePointer(320, 24);
      expect(ghost()).toBeNull();
      expect(document.querySelector("[data-hpt-drag-held]")).toBeNull();
      expect(liveLeafIds(result.container)).toEqual(["leaf:a", "leaf:c"]);
    } finally {
      delete proto.setPointerCapture;
      delete proto.releasePointerCapture;
      delete proto.hasPointerCapture;
    }
  });

  it("a dragged tab group is carried whole: moved, reported per member, and re-armed as a group in the destination", (): void => {
    const tiles: ReadonlyArray<TilingTile> = [...TILES, { id: "d", title: "delta", accent: "cyan" }];
    const initial: TilingWorkspaceSet = {
      workspaces: [
        {
          id: "main",
          name: "Main",
          layout: {
            kind: "split",
            id: "main-root",
            axis: "horizontal",
            ratio: 0.5,
            first: leaf("a"),
            second: { kind: "group", id: "g", members: [leaf("b"), leaf("c")], activeMemberId: "leaf:b" },
          },
        },
        { id: "ops", name: "Ops", layout: leaf("d") },
      ],
      activeId: "main",
    };
    const onWorkspacesChange = jest.fn((_next: TilingWorkspaceSet): void => {});
    const onMoveLeaf = jest.fn((_leafId: string, _from: string, _to: string): void => {});
    const result: RenderResult = render(
      React.createElement(Host, { tiles, initial, onWorkspacesChange, onMoveLeaf }),
    );
    startLiveDrag(result.container, "leaf:b");
    // Held as a group.
    expect(document.querySelector("[data-hpt-lifted] [data-group-id]")).not.toBeNull();
    movePointer(320, 24);
    advance(DWELL_MS + 10);
    expect(onWorkspacesChange).toHaveBeenCalledTimes(1);
    const next: TilingWorkspaceSet = onWorkspacesChange.mock.calls[0][0];
    expect(next.activeId).toBe("ops");
    // Both members left `main` and sit in `ops`, in one group with the same active tab.
    expect(next.workspaces[0].layout).toEqual(leaf("a"));
    const query = queryWorkspaceSet(next);
    expect(query.workspacesOfLeaf("leaf:b")).toEqual(["ops"]);
    expect(query.workspacesOfLeaf("leaf:c")).toEqual(["ops"]);
    expect(JSON.stringify(next.workspaces[1].layout)).toContain('"activeMemberId":"leaf:b"');
    expect(onMoveLeaf.mock.calls).toEqual([
      ["leaf:b", "main", "ops"],
      ["leaf:c", "main", "ops"],
    ]);
    // The drag continues there as a group drag: the lifted layer holds the group.
    expect(activeWorkspaceId(result)).toBe("ops");
    expect(document.querySelector("[data-hpt-lifted] [data-group-id]")).not.toBeNull();
    // Escape puts the group back on its new seat, with both tabs.
    pressEscape();
    expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
    expect(result.container.querySelectorAll('[data-group-id="g"] [role="tab"]')).toHaveLength(2);
    expect(onWorkspacesChange).toHaveBeenCalledTimes(1);
  });

  it("a group placed into the destination's own group merges there, and the continued drag carries only the dragged pane", (): void => {
    const tiles: ReadonlyArray<TilingTile> = [
      ...TILES,
      { id: "d", title: "delta", accent: "cyan" },
      { id: "e", title: "epsilon", accent: "amber" },
    ];
    const initial: TilingWorkspaceSet = {
      workspaces: [
        {
          id: "main",
          name: "Main",
          layout: {
            kind: "split",
            id: "main-root",
            axis: "horizontal",
            ratio: 0.5,
            first: leaf("a"),
            second: { kind: "group", id: "g", members: [leaf("b"), leaf("c")], activeMemberId: "leaf:b" },
          },
        },
        { id: "ops", name: "Ops", layout: { kind: "group", id: "h", members: [leaf("d"), leaf("e")], activeMemberId: "leaf:d" } },
      ],
      activeId: "main",
    };
    const onWorkspacesChange = jest.fn((_next: TilingWorkspaceSet): void => {});
    const result: RenderResult = render(
      React.createElement(Host, {
        tiles,
        initial,
        onWorkspacesChange,
        externalDragHover: { ...OPS_TAB, placement: { kind: "group", groupId: "h" } },
      }),
    );
    startLiveDrag(result.container, "leaf:b");
    expect(document.querySelector("[data-hpt-lifted] [data-group-id]")).not.toBeNull();
    advance(DWELL_MS + 10);
    expect(onWorkspacesChange).toHaveBeenCalledTimes(1);
    const next: TilingWorkspaceSet = onWorkspacesChange.mock.calls[0][0];
    // The dragged members joined h as tabs.
    const merged = next.workspaces[1].layout;
    expect(merged?.kind === "group" ? merged.id : null).toBe("h");
    expect(merged?.kind === "group" ? merged.members.map((m: TilingLeafNode): string => m.id) : []).toEqual([
      "leaf:d",
      "leaf:e",
      "leaf:b",
      "leaf:c",
    ]);
    // The drag goes on as the pane: h's own panes (d, e) stay where they are.
    expect(ghost()).not.toBeNull();
    expect(document.querySelector("[data-hpt-lifted] [data-group-id]")).toBeNull();
    expect(document.querySelector("[data-hpt-lifted] [data-hpt-leaf]")?.getAttribute("data-hpt-leaf")).toBe("b");
    pressEscape();
    expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
    expect(result.container.querySelectorAll('[data-group-id="h"] [role="tab"]')).toHaveLength(4);
  });

  it("after the rearm a release away from every tab settles the continued drag as a plain drop (no second set change)", (): void => {
    const onWorkspacesChange = jest.fn((_next: TilingWorkspaceSet): void => {});
    const onWorkspaceSwitch = jest.fn((_event: TilingWorkspaceSwitchEvent): void => {});
    const result: RenderResult = render(
      React.createElement(Host, { onWorkspacesChange, onWorkspaceSwitch }),
    );
    startLiveDrag(result.container, "leaf:a");
    movePointer(320, 24);
    advance(DWELL_MS + 10);
    expect(onWorkspacesChange).toHaveBeenCalledTimes(1);
    expect(ghost()).not.toBeNull();

    // Move off the strip (the hover clears) and let go over empty space.
    movePointer(100, 300);
    releasePointer(100, 300);
    expect(ghost()).toBeNull();
    // The release found no target: an ordinary cancel on the ops tree (the
    // pane settles on its seat); nothing else moved.
    expect(onWorkspacesChange).toHaveBeenCalledTimes(1);
    expect(onWorkspaceSwitch).toHaveBeenCalledTimes(1);
    expect(liveLeafIds(result.container)).toEqual(["leaf:a", "leaf:c"]);
  });

  it("the re-armed drag can spring-load again: dwelling over `main` moves the leaf back", (): void => {
    const onWorkspaceSwitch = jest.fn((_event: TilingWorkspaceSwitchEvent): void => {});
    const onMoveLeaf = jest.fn((_leafId: string, _from: string, _to: string): void => {});
    const result: RenderResult = render(
      React.createElement(Host, { onWorkspaceSwitch, onMoveLeaf }),
    );
    startLiveDrag(result.container, "leaf:a");
    movePointer(320, 24);
    advance(DWELL_MS + 10);
    expect(activeWorkspaceId(result)).toBe("ops");
    // Still parked over `ops` (now the active tab): no dwell. Slide to `main`.
    advance(DWELL_MS * 2);
    expect(onWorkspaceSwitch).toHaveBeenCalledTimes(1);
    movePointer(120, 24);
    advance(DWELL_MS + 10);
    expect(onWorkspaceSwitch).toHaveBeenCalledTimes(2);
    expect(onWorkspaceSwitch).toHaveBeenLastCalledWith({ from: "ops", to: "main", via: "spring-load" });
    expect(onMoveLeaf).toHaveBeenLastCalledWith("leaf:a", "ops", "main");
    expect(activeWorkspaceId(result)).toBe("main");
    expect(liveLeafIds(result.container)).toEqual(["leaf:b"]);
    expect(ghost()).not.toBeNull();
    pressEscape();
    expect(ghost()).toBeNull();
    expect(liveLeafIds(result.container)).toEqual(["leaf:a", "leaf:b"]);
  });

  it("a host-supplied `externalDragHover` prop drives the dwell too (no resolver)", (): void => {
    const onWorkspaceSwitch = jest.fn((_event: TilingWorkspaceSwitchEvent): void => {});
    const result: RenderResult = render(
      React.createElement(Host, { externalDragHover: OPS_TAB, onWorkspaceSwitch }),
    );
    startLiveDrag(result.container, "leaf:b");
    // The hover is a tab from the first dragging frame: the dwell starts at pickup.
    advance(DWELL_MS + 10);
    expect(onWorkspaceSwitch).toHaveBeenCalledWith({ from: "main", to: "ops", via: "spring-load" });
    expect(activeWorkspaceId(result)).toBe("ops");
    expect(liveLeafIds(result.container)).toEqual(["leaf:c"]);
    expect(ghost()).not.toBeNull();
    // The prop still says `ops` — the active tab — so nothing re-fires.
    advance(DWELL_MS * 3);
    expect(onWorkspaceSwitch).toHaveBeenCalledTimes(1);
    pressEscape();
    expect(liveLeafIds(result.container)).toEqual(["leaf:b", "leaf:c"]);
  });

  it("with `transition: \"slide\"` the spring-load switch animates: the frozen clone shows the outgoing workspace", (): void => {
    const theme: TilingTheme = {
      ...resolveTilingTheme(undefined),
      workspaceTransition: { durationMs: 20 },
    };
    const result: RenderResult = render(
      React.createElement(Host, {
        theme,
        workspaces: { springLoad: { dwellMs: DWELL_MS }, switch: { transition: "slide" } },
      }),
    );
    startLiveDrag(result.container, "leaf:a");
    movePointer(320, 24);
    advance(DWELL_MS + 10);
    expect(activeWorkspaceId(result)).toBe("ops");
    const frozen: HTMLElement | null = result.container.querySelector<HTMLElement>(
      `[${WORKSPACE_TRANSITION_CLONE_ATTR}]`,
    );
    expect(frozen).not.toBeNull();
    expect(frozen?.textContent).toContain("beta");
    expect(frozen?.textContent).not.toContain("gamma");
    expect(ghost()).not.toBeNull();
    advance(200);
    expect(result.container.querySelector(`[${WORKSPACE_TRANSITION_CLONE_ATTR}]`)).toBeNull();
    pressEscape();
  });

  it("disabled (default) — parking over a tab fires nothing, release over it still moves via the tab drop", (): void => {
    const onWorkspacesChange = jest.fn((_next: TilingWorkspaceSet): void => {});
    const onWorkspaceSwitch = jest.fn((_event: TilingWorkspaceSwitchEvent): void => {});
    const result: RenderResult = render(
      React.createElement(Host, { workspaces: {}, onWorkspacesChange, onWorkspaceSwitch }),
    );
    startLiveDrag(result.container, "leaf:a");
    movePointer(320, 24);
    advance(5000);
    expect(onWorkspacesChange).not.toHaveBeenCalled();
    expect(activeWorkspaceId(result)).toBe("main");
    expect(ghost()).not.toBeNull();
    releasePointer(320, 24);
    // The pre-N3 tab drop: moved silently, no switch.
    expect(onWorkspacesChange).toHaveBeenCalledTimes(1);
    expect(onWorkspaceSwitch).not.toHaveBeenCalled();
    expect(activeWorkspaceId(result)).toBe("main");
    expect(liveLeafIds(result.container)).toEqual(["leaf:b"]);
  });

  it("`springLoad: false` is the same as omitted", (): void => {
    const onWorkspacesChange = jest.fn((_next: TilingWorkspaceSet): void => {});
    const result: RenderResult = render(
      React.createElement(Host, { workspaces: { springLoad: false }, onWorkspacesChange }),
    );
    startLiveDrag(result.container, "leaf:a");
    movePointer(320, 24);
    advance(5000);
    expect(onWorkspacesChange).not.toHaveBeenCalled();
    pressEscape();
  });

  it("the hover leaves the tab before the dwell — nothing fires, and coming back restarts the dwell from zero", (): void => {
    const onWorkspacesChange = jest.fn((_next: TilingWorkspaceSet): void => {});
    const result: RenderResult = render(React.createElement(Host, { onWorkspacesChange }));
    startLiveDrag(result.container, "leaf:a");
    movePointer(320, 24);
    advance(DWELL_MS - 100);
    movePointer(100, 300);
    advance(DWELL_MS * 2);
    expect(onWorkspacesChange).not.toHaveBeenCalled();
    // Back over the tab: a fresh dwell, not the remainder of the first.
    movePointer(320, 24);
    advance(DWELL_MS - 100);
    expect(onWorkspacesChange).not.toHaveBeenCalled();
    advance(120);
    expect(onWorkspacesChange).toHaveBeenCalledTimes(1);
    pressEscape();
  });

  it("the active workspace's own tab never dwells", (): void => {
    const onWorkspacesChange = jest.fn((_next: TilingWorkspaceSet): void => {});
    const result: RenderResult = render(React.createElement(Host, { onWorkspacesChange }));
    startLiveDrag(result.container, "leaf:a");
    movePointer(120, 24);
    advance(DWELL_MS * 4);
    expect(onWorkspacesChange).not.toHaveBeenCalled();
    expect(ghost()).not.toBeNull();
    pressEscape();
  });

  it("a drag cancelled mid-dwell (Escape) ends the dwell: nothing fires after the timer would have", (): void => {
    const onWorkspacesChange = jest.fn((_next: TilingWorkspaceSet): void => {});
    const onWorkspaceSwitch = jest.fn((_event: TilingWorkspaceSwitchEvent): void => {});
    const result: RenderResult = render(
      React.createElement(Host, { onWorkspacesChange, onWorkspaceSwitch }),
    );
    startLiveDrag(result.container, "leaf:a");
    movePointer(320, 24);
    advance(DWELL_MS - 100);
    pressEscape();
    expect(ghost()).toBeNull();
    advance(DWELL_MS * 3);
    expect(onWorkspacesChange).not.toHaveBeenCalled();
    expect(onWorkspaceSwitch).not.toHaveBeenCalled();
    expect(activeWorkspaceId(result)).toBe("main");
    expect(liveLeafIds(result.container)).toEqual(["leaf:a", "leaf:b"]);
  });

  it("a release mid-dwell settles as the ordinary tab drop (move, no switch) and the dwell is spent", (): void => {
    const onWorkspacesChange = jest.fn((_next: TilingWorkspaceSet): void => {});
    const onWorkspaceSwitch = jest.fn((_event: TilingWorkspaceSwitchEvent): void => {});
    const result: RenderResult = render(
      React.createElement(Host, { onWorkspacesChange, onWorkspaceSwitch }),
    );
    startLiveDrag(result.container, "leaf:a");
    movePointer(320, 24);
    advance(DWELL_MS - 100);
    releasePointer(320, 24);
    expect(onWorkspacesChange).toHaveBeenCalledTimes(1);
    expect(onWorkspacesChange.mock.calls[0][0].activeId).toBe("main");
    advance(DWELL_MS * 3);
    expect(onWorkspacesChange).toHaveBeenCalledTimes(1);
    expect(onWorkspaceSwitch).not.toHaveBeenCalled();
  });

  it("the host's own `onExternalDragHoverChange` still receives every hover change while spring-load is on", (): void => {
    const onExternalDragHoverChange = jest.fn((_hover: TilingExternalDragHover | null): void => {});
    const result: RenderResult = render(React.createElement(Host, { onExternalDragHoverChange }));
    startLiveDrag(result.container, "leaf:a");
    movePointer(320, 24);
    expect(onExternalDragHoverChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "workspace-tab", workspaceId: "ops" }),
    );
    movePointer(100, 300);
    expect(onExternalDragHoverChange).toHaveBeenLastCalledWith(null);
    pressEscape();
  });
});

describe("the dwell timer and the clock it is measured on", (): void => {
  /**
   * Replaces the clock the dwell is measured on (`performance.now`) with `read(fakeNow)`, where `fakeNow` is the fake
   * timers' own time. The timers themselves still run on `fakeNow`, so the clock can run behind them.
   */
  function withClock(read: (fakeNow: number) => number): () => void {
    const spy = jest.spyOn(performance, "now").mockImplementation((): number => read(jest.now()));
    return (): void => spy.mockRestore();
  }

  it("a tick that comes a fraction of a millisecond early arms the timer again: the parked drag springs with no pointer move", (): void => {
    let lagMs: number = 0;
    const restoreClock = withClock((fakeNow: number): number => fakeNow - lagMs);
    try {
      const onWorkspaceSwitch = jest.fn((_event: TilingWorkspaceSwitchEvent): void => {});
      const result: RenderResult = render(React.createElement(Host, { onWorkspaceSwitch }));
      startLiveDrag(result.container, "leaf:a");
      movePointer(320, 24);
      // From here the clock reads 0.06 ms behind the timers: the dwell timer fires at dwellMs − 0.06 ms by the clock.
      lagMs = 0.06;
      advance(DWELL_MS + 5);
      expect(onWorkspaceSwitch).toHaveBeenCalledTimes(1);
      expect(onWorkspaceSwitch).toHaveBeenCalledWith({ from: "main", to: "ops", via: "spring-load" });
      advance(DWELL_MS * 3);
      expect(onWorkspaceSwitch).toHaveBeenCalledTimes(1);
      pressEscape();
    } finally {
      restoreClock();
    }
  });

  it("whatever the clock's skew and coarseness, a parked drag springs exactly once, within dwellMs plus one timer slice", (): void => {
    const random = seeded(31);
    for (let run: number = 0; run < 16; run += 1) {
      // A clock that reads up to 1 ms behind the timers on each read, rounded down to its resolution (exact, 1 ms,
      // 16 ms, or 100 ms as a browser that coarsens its clock does).
      const resolutionMs: number = [0, 1, 16, 100][run % 4]!;
      const restoreClock = withClock((fakeNow: number): number => {
        const skewed: number = fakeNow - random();
        return resolutionMs === 0 ? skewed : Math.floor(skewed / resolutionMs) * resolutionMs;
      });
      try {
        let hoveredAt: number | null = null;
        const switchedAt: number[] = [];
        const result: RenderResult = render(
          React.createElement(Host, {
            onExternalDragHoverChange: (hover: TilingExternalDragHover | null): void => {
              if (hover?.kind === "workspace-tab" && hoveredAt == null) hoveredAt = jest.now();
            },
            onWorkspaceSwitch: (): void => {
              switchedAt.push(jest.now());
            },
          }),
        );
        startLiveDrag(result.container, "leaf:a");
        movePointer(320, 24);
        advance(DWELL_MS + resolutionMs + 40);
        advance(DWELL_MS * 3);
        const label: string = `run ${run}, resolution ${resolutionMs} ms`;
        expect([label, switchedAt.length]).toEqual([label, 1]);
        const waited: number = switchedAt[0]! - hoveredAt!;
        // One timer slice: the clock's resolution, its skew (< 1 ms) and the timer's own 1 ms rounding.
        expect([label, waited <= DWELL_MS + resolutionMs + 2]).toEqual([label, true]);
        expect([label, waited >= DWELL_MS - resolutionMs - 1]).toEqual([label, true]);
        pressEscape();
      } finally {
        restoreClock();
        cleanup();
      }
    }
  });
});

describe("a drop on a workspace tab and the commands in its handler", (): void => {
  interface Logged {
    readonly result: RenderResult;
    readonly log: string[];
    readonly handle: () => TilingCommandHandle;
  }
  /**
   * A host that applies every set (or, with `ignoreSets`, none) and logs every report; `fromMove` runs inside
   * `onMoveLeaf`.
   */
  function mountLogged(
    workspaces: TilingInteractionCapabilities["workspaces"],
    fromMove?: (handle: TilingCommandHandle) => void,
    ignoreSets: boolean = false,
  ): Logged {
    const log: string[] = [];
    const ref = React.createRef<TilingCommandHandle>();
    const result: RenderResult = render(
      React.createElement(Host, {
        handle: ref,
        workspaces,
        ignoreSets,
        onWorkspacesChange: (next: TilingWorkspaceSet): void => {
          log.push(`workspaces ${next.activeId} ${next.workspaces.map((workspace) => queryWorkspaceSet(next).tileIds(workspace.id).join(",")).join(" | ")}`);
        },
        onMoveLeaf: (leafId: string, from: string, to: string): void => {
          log.push(`move ${leafId} ${from}->${to}`);
          if (ref.current != null) {
            fromMove?.(ref.current);
          }
        },
        onWorkspaceSwitch: (event: TilingWorkspaceSwitchEvent): void => {
          log.push(`switch ${event.from}->${event.to} ${event.via}`);
        },
        onFocusedLeafChange: (leafId: string, reason: TilingControlledChangeReason): void => {
          log.push(`focus ${leafId} ${reason}`);
        },
        onMaximizedLeafChange: (leafId: string | null, reason: TilingControlledChangeReason): void => {
          log.push(`maximize ${leafId} ${reason}`);
        },
      }),
    );
    return { result, log, handle: (): TilingCommandHandle => ref.current! };
  }
  const FOLLOW: TilingInteractionCapabilities["workspaces"] = { followMovedLeaf: true };
  const STAY: TilingInteractionCapabilities["workspaces"] = {};

  /** A drag of `leafId` released over the `ops` tab, then `command`: in the release's handler, or in one of its own. */
  function dropThen(
    workspaces: TilingInteractionCapabilities["workspaces"],
    leafId: string,
    command: TilingCommand,
    oneHandler: boolean,
  ): ReadonlyArray<string> {
    const mounted: Logged = mountLogged(workspaces);
    startLiveDrag(mounted.result.container, leafId);
    movePointer(320, 24);
    const start: number = mounted.log.length;
    act((): void => {
      dispatchPointer(window, "pointerup", { clientX: 320, clientY: 24 });
      if (oneHandler) {
        mounted.handle().dispatch(command);
      }
    });
    if (!oneHandler) {
      act((): void => {
        mounted.handle().dispatch(command);
      });
    }
    flushFrames();
    const log: ReadonlyArray<string> = mounted.log.slice(start);
    cleanup();
    return log;
  }

  it("a command right after a drop that switches builds on the drop: its arrival is reported at the drop", (): void => {
    const toggle: TilingCommand = { kind: "toggle-maximize" };
    // The press focused `b`; it is also the focus `ops` comes back with, so the arrival changes no focus.
    const each: ReadonlyArray<string> = dropThen(FOLLOW, "leaf:b", toggle, false);
    expect(each).toEqual([
      "workspaces ops a | c,b",
      "move leaf:b main->ops",
      "switch main->ops tab-drop",
      "maximize leaf:b input",
    ]);
    expect(dropThen(FOLLOW, "leaf:b", toggle, true)).toEqual(each);
  });

  it("a command right after a drop that stays builds on the drop: the pane it moved away is no longer focused", (): void => {
    const toggle: TilingCommand = { kind: "toggle-maximize" };
    const each: ReadonlyArray<string> = dropThen(STAY, "leaf:a", toggle, false);
    expect(each).toEqual(["workspaces main b | c,a", "move leaf:a main->ops", "focus leaf:b stale", "maximize leaf:b input"]);
    expect(dropThen(STAY, "leaf:a", toggle, true)).toEqual(each);
  });

  it("a command the host runs from inside onMoveLeaf builds on the drop", (): void => {
    const mounted: Logged = mountLogged(STAY, (handle: TilingCommandHandle): void => {
      handle.dispatch({ kind: "toggle-maximize" });
    });
    startLiveDrag(mounted.result.container, "leaf:a");
    movePointer(320, 24);
    const start: number = mounted.log.length;
    releasePointer(320, 24);
    expect(mounted.log.slice(start)).toEqual([
      "workspaces main b | c,a",
      "move leaf:a main->ops",
      "maximize leaf:b input",
      "focus leaf:b stale",
    ]);
  });

  it("the spring load's switch reports its move and switch once, and the commit adds nothing", (): void => {
    const mounted: Logged = mountLogged({ springLoad: { dwellMs: DWELL_MS } });
    startLiveDrag(mounted.result.container, "leaf:b");
    movePointer(320, 24);
    const start: number = mounted.log.length;
    advance(DWELL_MS + 10);
    pressEscape();
    expect(mounted.log.slice(start)).toEqual([
      "workspaces ops a | c,b",
      "move leaf:b main->ops",
      "switch main->ops spring-load",
    ]);
  });

  it("the spring load builds on a set asked for earlier in the same handler", (): void => {
    // The end-of-run clear stays a real microtask, so the dwell's timer, run inside the handler, fires before it.
    jest.useFakeTimers({ doNotFake: ["queueMicrotask"] });
    const mounted: Logged = mountLogged({ springLoad: { dwellMs: DWELL_MS } });
    startLiveDrag(mounted.result.container, "leaf:a");
    movePointer(320, 24);
    advance(DWELL_MS - 60);
    const start: number = mounted.log.length;
    act((): void => {
      mounted.handle().dispatch({ kind: "move-leaf-to-workspace", leafId: "leaf:b", workspaceId: "ops", follow: false });
      jest.advanceTimersByTime(70);
    });
    expect(mounted.log.slice(start)).toEqual([
      "workspaces main a | c,b",
      "workspaces ops  | c,b,a",
      "move leaf:a main->ops",
      "switch main->ops spring-load",
    ]);
    pressEscape();
  });

  describe("a host that ignores the set: the drop's reports are made once, and its commit adds nothing", (): void => {
    /** A drag of `leafId` released over the `ops` tab against a host that keeps its set; every report after the press. */
    function dropIgnored(workspaces: TilingInteractionCapabilities["workspaces"], leafId: string): ReadonlyArray<string> {
      const mounted: Logged = mountLogged(workspaces, undefined, true);
      startLiveDrag(mounted.result.container, leafId);
      movePointer(320, 24);
      const start: number = mounted.log.length;
      releasePointer(320, 24);
      advance(DWELL_MS * 2);
      return mounted.log.slice(start);
    }

    it("a drop that switches", (): void => {
      expect(dropIgnored(FOLLOW, "leaf:b")).toEqual([
        "workspaces ops a | c,b",
        "move leaf:b main->ops",
        "switch main->ops tab-drop",
      ]);
    });

    it("a drop that stays", (): void => {
      expect(dropIgnored(STAY, "leaf:a")).toEqual([
        "workspaces main b | c,a",
        "move leaf:a main->ops",
        "focus leaf:b stale",
      ]);
    });

    it("a spring load", (): void => {
      const mounted: Logged = mountLogged({ springLoad: { dwellMs: DWELL_MS } }, undefined, true);
      startLiveDrag(mounted.result.container, "leaf:b");
      movePointer(320, 24);
      const start: number = mounted.log.length;
      advance(DWELL_MS + 10);
      advance(DWELL_MS * 2);
      pressEscape();
      expect(mounted.log.slice(start)).toEqual([
        "workspaces ops a | c,b",
        "move leaf:b main->ops",
        "switch main->ops spring-load",
      ]);
    });
  });
});
