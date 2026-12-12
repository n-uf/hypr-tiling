/**
 * @jest-environment jsdom
 *
 * The settle after a move (`LAYOUT_RECONCILE_IDLE_MS` later) works on the layout the host holds, and only once the host
 * holds what the renderer last reported. A host that has not applied the last report yet (it commits later than the
 * idle time, or ignores it) has an older layout, and a normalize of that would be reported over the newer edit.
 *
 * The layout starts unreconciled on purpose: a column ratio of 0.99 that 390x844 cannot honour. A reconciled start
 * gives the settle nothing to send, so it could not tell a host that is late from one that is current.
 *
 * - a host that commits 300 ms late keeps the move: one report, the host ends on the moved layout (red from an
 *   unreconciled start: the settle then reported the older layout over it);
 * - a host that answers at once is a control: one report, and the settle has nothing to add;
 * - a host that ignores the report is sent nothing more (red from an unreconciled start);
 * - known: a host that commits an unreconciled value in place of the report is left as it is until the next report
 *   (it was sent a normalize of it);
 * - a host that dispatches from inside a report (a control): the newer report is the one the settle compares with;
 * - set mode: the wrapper reports a layout too (a workspace switch after a move in the same handler), and the settle
 *   still reconciles the layout the host holds after it;
 * - a page too busy to draw the host's answer within the idle time gets its settle once it has (red: the settle came
 *   due, was skipped, and never ran again).
 *
 * jsdom has no layout: the viewport's client size is `VIEWPORT`. A host that answers later commits in a real timer,
 * outside `act` (inside it, a state update waits for the end of the act, so every host would answer late). Nothing
 * here waits a fixed time: `settled` watches the settle's own timer, so a loaded machine only makes it slower.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { LAYOUT_RECONCILE_IDLE_MS } from "../engine/layout-normalize";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import type {
  TilingCommand,
  TilingCommandHandle,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitNode,
  TilingTile,
} from "../engine/types";

const VIEWPORT: { width: number; height: number } = { width: 390, height: 844 };
const originals: Array<[string, PropertyDescriptor | undefined]> = [];
const actFlag = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };

beforeAll((): void => {
  for (const [name, read] of [
    ["clientWidth", (): number => VIEWPORT.width],
    ["clientHeight", (): number => VIEWPORT.height],
  ] as const) {
    originals.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: read });
  }
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
    addListener: (): void => undefined,
    removeListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  originals.push(["getBoundingClientRect", Object.getOwnPropertyDescriptor(HTMLElement.prototype, "getBoundingClientRect")]);
  Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value: (): DOMRect => new DOMRect(0, 0, VIEWPORT.width, VIEWPORT.height),
  });
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof globalScope.ResizeObserver === "undefined") {
    globalScope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});

afterAll((): void => {
  for (const [name, descriptor] of originals) {
    if (descriptor != null) Object.defineProperty(HTMLElement.prototype, name, descriptor);
  }
});

/** The settle's timers: those waiting now, and how many have run. */
const settles: { readonly waiting: Set<unknown>; ran: number } = { waiting: new Set<unknown>(), ran: 0 };

beforeEach((): void => {
  settles.waiting.clear();
  settles.ran = 0;
  const set = window.setTimeout.bind(window) as (run: () => void, ms?: number) => number;
  const clear = window.clearTimeout.bind(window) as (handle?: number) => void;
  jest.spyOn(window, "setTimeout").mockImplementation(((run: () => void, ms?: number): number => {
    if (ms !== LAYOUT_RECONCILE_IDLE_MS) return set(run, ms);
    const handle: number = set((): void => {
      settles.waiting.delete(handle);
      settles.ran += 1;
      run();
    }, ms);
    settles.waiting.add(handle);
    return handle;
  }) as unknown as typeof window.setTimeout);
  jest.spyOn(window, "clearTimeout").mockImplementation(((handle?: number): void => {
    settles.waiting.delete(handle);
    clear(handle);
  }) as unknown as typeof window.clearTimeout);
});

afterEach((): void => {
  cleanup();
  jest.restoreAllMocks();
  actFlag.IS_REACT_ACT_ENVIRONMENT = true;
});

const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId });
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c", "d", "e"].map((id): TilingTile => ({ id, title: id, rows: [id] }));
const CONFIG = { gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 };
/** A beside a column of B over C; the column's 0.99 is more than 390x844 can honour (a reconcile clamps it). */
const UNRECONCILED: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: leaf("A", "a"),
  second: { kind: "split", id: "col", axis: "vertical", ratio: 0.99, first: leaf("B", "b"), second: leaf("C", "c") },
};
const SWAP: TilingCommand = { kind: "swap-panes", sourceLeafId: "A", targetLeafId: "B" };
const sleep = (ms: number): Promise<void> => new Promise((resolve): void => void setTimeout(resolve, ms));
/** Under jest's own limit (`jest.setup.js`), so a settle that never comes says what it waited for. */
const SETTLE_TIMEOUT_MS: number = 8_000;

/**
 * Waits until a settle has run, none is waiting, and the host holds what it last took (`answered`), for a few turns of
 * the event loop in a row: what a settle reports, and one armed by the host's answer, come in the turn after.
 */
async function settled(answered: () => boolean): Promise<void> {
  const deadline: number = Date.now() + SETTLE_TIMEOUT_MS;
  for (let quiet = 0; quiet < 5; ) {
    if (Date.now() > deadline) {
      throw new Error(`not settled after ${SETTLE_TIMEOUT_MS} ms: ${settles.ran} settles ran, ${settles.waiting.size} waiting, host answered: ${answered()}`);
    }
    await sleep(10);
    quiet = settles.ran > 0 && settles.waiting.size === 0 && answered() ? quiet + 1 : 0;
  }
}

/** Keeps the page busy: timers come due, and React draws nothing. */
function busy(ms: number): void {
  const end: number = Date.now() + ms;
  while (Date.now() < end) {
    // Nothing: the time is the point.
  }
}

const tileOrder = (node: TilingLayoutNode): string =>
  node.kind === "leaf" ? node.tileId : node.kind === "split" ? `${tileOrder(node.first)},${tileOrder(node.second)}` : "group";
const columnOf = (node: TilingLayoutNode, id: string): number => {
  if (node.kind !== "split") return Number.NaN;
  if (node.id === id) return node.ratio;
  return Number.isNaN(columnOf(node.first, id)) ? columnOf(node.second, id) : columnOf(node.first, id);
};
/** The tiles in reading order and whether the column's ratio is the host's raw 0.99 or reconciled. */
const sig = (node: TilingLayoutNode, id: string = "col"): string =>
  `${tileOrder(node)} ${id}=${columnOf(node, id) >= 0.99 ? "raw" : "clamped"}`;

/** `nested`: an echo host that, on the first report, dispatches a split edit the viewport cannot honour from inside it. */
type HostKind = "echo" | "late" | "ignore" | "edit" | "nested";

/** Mount a controlled host that answers each report as `kind` says: at once, 300 ms later in order, never, or with its own unreconciled edit of it. */
async function swapAndSettle(kind: HostKind): Promise<{ reports: string[]; held: string }> {
  const reports: string[] = [];
  let held: TilingLayoutNode = UNRECONCILED;
  // What the host has taken, held once it is drawn.
  let taken: TilingLayoutNode = UNRECONCILED;
  const ref = React.createRef<TilingCommandHandle>();
  const raw = (node: TilingLayoutNode): TilingLayoutNode =>
    node.kind === "split"
      ? { ...node, ratio: node.id === "col" ? 0.99 : node.ratio, first: raw(node.first), second: raw(node.second) }
      : node;
  function Host(): React.ReactElement {
    const [layout, setLayout] = React.useState<TilingLayoutNode>(UNRECONCILED);
    held = layout;
    return (
      <TilingRenderer
        ref={ref}
        layout={layout}
        tiles={TILES.slice(0, 3)}
        config={CONFIG}
        interaction={{ dragRecovery: { enable: false }, customCursor: false }}
        onLayoutChange={(next: TilingLayoutNode): void => {
          reports.push(sig(next));
          if (kind === "ignore") return;
          const applied: TilingLayoutNode = kind === "edit" ? raw(next) : next;
          taken = applied;
          if (kind === "late") {
            setTimeout((): void => setLayout(applied), 300);
          } else {
            setLayout(applied);
          }
          // After it applied this report: the host's own edit then reports a newer layout, which it applies too.
          if (kind === "nested" && reports.length === 1) {
            ref.current?.dispatch({ kind: "set-split-ratio", splitId: "col", ratio: 0.99 });
          }
        }}
      />
    );
  }
  actFlag.IS_REACT_ACT_ENVIRONMENT = false;
  render(<Host />);
  ref.current?.dispatch(SWAP);
  await settled((): boolean => held === taken);
  return { reports, held: sig(held) };
}

describe("the idle settle works on a layout that holds the last report", () => {
  it("a host that commits 300 ms late keeps the move: the settle does not report the older layout over it", async () => {
    const { reports, held } = await swapAndSettle("late");
    expect(reports).toEqual(["b,a,c col=clamped"]);
    expect(held).toBe("b,a,c col=clamped");
  });

  it("control: a host that answers at once is sent the move once, and the settle has nothing to add", async () => {
    const { reports, held } = await swapAndSettle("echo");
    expect(reports).toEqual(["b,a,c col=clamped"]);
    expect(held).toBe("b,a,c col=clamped");
  });

  it("a host that ignores the report is sent nothing more, from an unreconciled start too", async () => {
    const { reports, held } = await swapAndSettle("ignore");
    expect(reports).toEqual(["b,a,c col=clamped"]);
    expect(held).toBe("a,b,c col=raw");
  });

  it("known: a host that commits an unreconciled value in place of the report is left as it is until the next report", async () => {
    const { reports, held } = await swapAndSettle("edit");
    expect(reports).toEqual(["b,a,c col=clamped"]);
    expect(held).toBe("b,a,c col=raw");
  });
});

describe("a host that dispatches from inside a report", () => {
  it("the newer report is the one the settle compares with: it reconciles what the host holds after both", async () => {
    // The first report is the swap; the host's own edit inside it leaves the column's 0.99, which the settle clamps.
    const { reports, held } = await swapAndSettle("nested");
    expect(reports).toEqual(["b,a,c col=clamped", "b,a,c col=raw", "b,a,c col=clamped"]);
    expect(held).toBe("b,a,c col=clamped");
  });
});

describe("the idle settle in a workspace set", () => {
  /** w1 reconciled; w2 a stack of D over E whose 0.99 a reconcile clamps. */
  const W1: TilingLayoutNode = {
    kind: "split",
    id: "root",
    axis: "horizontal",
    ratio: 0.5,
    first: leaf("A", "a"),
    second: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("B", "b"), second: leaf("C", "c") },
  };
  const W2: TilingSplitNode = { kind: "split", id: "w2col", axis: "vertical", ratio: 0.99, first: leaf("D", "d"), second: leaf("E", "e") };

  it.each([
    ["", 0],
    [", also on a page busy past the idle time", LAYOUT_RECONCILE_IDLE_MS * 2],
  ])("a move and then a switch in one handler: the settle reconciles the workspace the host shows%s", async (_when: string, busyMs: number) => {
    const sets: TilingWorkspaceSet[] = [];
    let held: TilingWorkspaceSet = {
      activeId: "w1",
      workspaces: [
        { id: "w1", name: "One", layout: W1 },
        { id: "w2", name: "Two", layout: W2 },
      ],
    };
    const ref = React.createRef<TilingCommandHandle>();
    function Host(): React.ReactElement {
      const [set, setSet] = React.useState<TilingWorkspaceSet>(held);
      held = set;
      return (
        <TilingRenderer
          ref={ref}
          tiles={TILES}
          config={CONFIG}
          interaction={{ dragRecovery: { enable: false }, customCursor: false, workspaces: { enable: true, switch: { transition: "none" } } }}
          workspaces={set}
          onWorkspacesChange={(next: TilingWorkspaceSet): void => {
            sets.push(next);
            setSet(next);
          }}
        />
      );
    }
    actFlag.IS_REACT_ACT_ENVIRONMENT = false;
    render(<Host />);
    // The move arms the settle; the switch reports the other workspace's layout through the wrapper.
    ref.current?.dispatch({ kind: "swap-panes", sourceLeafId: "A", targetLeafId: "B" });
    ref.current?.dispatch({ kind: "switch-workspace", workspaceId: "w2" });
    busy(busyMs);
    await settled((): boolean => held === sets.at(-1));
    expect(held.activeId).toBe("w2");
    const shown: TilingLayoutNode | null = held.workspaces.find((workspace) => workspace.id === "w2")?.layout ?? null;
    expect(shown).not.toBeNull();
    expect(columnOf(shown as TilingLayoutNode, "w2col")).toBeLessThan(0.99);
    expect(sets.length).toBeGreaterThanOrEqual(2);
  });
});
