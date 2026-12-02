/**
 * @jest-environment jsdom
 *
 * Set mode: a workspace comes back as you left it. The renderer remembers what each workspace last drew (the focused
 * pane and the maximized pane, or none), for both kinds of host. On arriving at a workspace, a held value the host did
 * not change in that render (inherited) is replaced by what the workspace remembers, where that can still be drawn;
 * where it remembers nothing, a value that can be drawn is kept (`null` included) and a stale one gets the fallback (the
 * first pane; no maximize). A value the host sets in the switching render is its choice. Each replacement is reported
 * once, before paint, with the reason "switch".
 */
import { afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { removeLeafTile } from "../engine/state";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import type {
  TilingCommandHandle,
  TilingControlledChangeReason,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingRenderTileProps,
  TilingSplitNode,
  TilingTile,
} from "../engine/types";
import { seeded } from "./golden/cases";

beforeAll((): void => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof scope.ResizeObserver === "undefined") {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});

afterEach((): void => {
  cleanup();
});

const leaf = (id: string, tileId: string = id): TilingLeafNode => ({ kind: "leaf", id, tileId });
const split = (id: string, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis: "horizontal",
  ratio: 0.5,
  first,
  second,
});
const group = (id: string, activeMemberId: string, members: TilingLeafNode[]): TilingGroupNode => ({
  kind: "group",
  id,
  activeMemberId,
  members,
});
const CONFIG: TilingLayoutConfig = { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 };
/** The random walks render a few hundred switches; a busy runner needs more than jest's 5 s. */
const WALK_TIMEOUT_MS: number = 120_000;
const tilesFor = (ids: ReadonlyArray<string>): TilingTile[] => ids.map((id: string): TilingTile => ({ id, title: id }));

/** The pane drawn focused and the pane drawn maximized (or null), read from the panes in the document. */
interface Drawn {
  focus: string | null;
  maximize: string | null;
}

function drawnFrom(container: HTMLElement): Drawn {
  const panes: HTMLElement[] = [...container.querySelectorAll<HTMLElement>("article[data-leaf-id]")].filter(
    (pane: HTMLElement): boolean => pane.closest("[data-hpt-pane-pool]") == null,
  );
  const one = (flag: string): string | null => {
    const ids: string[] = panes
      .filter((pane: HTMLElement): boolean => pane.hasAttribute(flag))
      .map((pane: HTMLElement): string => pane.getAttribute("data-leaf-id") ?? "");
    expect(ids.length).toBeLessThanOrEqual(1);
    return ids[0] ?? null;
  };
  return { focus: one("data-focused"), maximize: one("data-maximized") };
}

function renderPane(args: TilingRenderTileProps): React.ReactNode {
  return (
    <article
      data-leaf-id={args.leafId}
      data-focused={args.isFocused ? "" : undefined}
      data-maximized={args.isMaximized ? "" : undefined}
      tabIndex={-1}
      onFocus={args.onFocus}
    >
      <header onPointerDown={args.onHandlePointerDown}>{args.tile.title}</header>
    </article>
  );
}

/** What the host lets a test do to it. */
interface HostControls {
  setSet: (update: (set: TilingWorkspaceSet) => TilingWorkspaceSet) => void;
  /** Switch, and optionally set a value in the same render (the host's choice for the workspace). */
  switchTo: (activeId: string, chosen?: { focus?: string | null; maximize?: string | null }) => void;
  setFocus: (leafId: string | null) => void;
  setMaximize: (leafId: string | null) => void;
  rerender: () => void;
}

/** The test's hand on a host: its controls, and whether it applies reports. */
interface Driver extends HostControls {
  echo: boolean;
  readonly ref: React.RefObject<HostControls | null>;
}

interface HostProps {
  driver: Driver;
  initial: TilingWorkspaceSet;
  tiles: TilingTile[];
  focus?: string | null;
  maximize?: string | null;
  /** Which kinds the host controls; the others are left to the renderer. */
  controls?: { focus: boolean; maximize: boolean };
  reports: string[];
  handle?: React.RefObject<TilingCommandHandle | null>;
  keepMounted?: boolean;
  /** Called from the host's passive effect after each commit that changes the active workspace. */
  onPassive?: (activeId: string) => void;
}

function SetHost({
  driver,
  initial,
  tiles,
  focus = null,
  maximize = null,
  controls = { focus: true, maximize: true },
  reports,
  handle,
  keepMounted = false,
  onPassive,
}: HostProps): React.ReactElement {
  const [set, setSet] = React.useState<TilingWorkspaceSet>(initial);
  React.useEffect((): void => {
    onPassive?.(set.activeId);
  }, [onPassive, set.activeId]);
  const [focused, setFocused] = React.useState<string | null>(focus);
  const [maximized, setMaximized] = React.useState<string | null>(maximize);
  const [, setTick] = React.useState<number>(0);
  React.useImperativeHandle(
    driver.ref,
    (): HostControls => ({
      setSet,
      switchTo: (activeId, chosen): void => {
        setSet((current: TilingWorkspaceSet): TilingWorkspaceSet => ({ ...current, activeId }));
        if (chosen?.focus !== undefined) setFocused(chosen.focus);
        if (chosen?.maximize !== undefined) setMaximized(chosen.maximize);
      },
      setFocus: setFocused,
      setMaximize: setMaximized,
      rerender: (): void => setTick((tick: number): number => tick + 1),
    }),
    [],
  );
  return (
    <TilingRenderer
      ref={handle}
      workspaces={set}
      onWorkspacesChange={setSet}
      tiles={tiles}
      config={CONFIG}
      inactiveWorkspaces={keepMounted ? "keep-mounted" : "unmount"}
      focusedLeafId={controls.focus ? focused : undefined}
      maximizedLeafId={controls.maximize ? maximized : undefined}
      // A new function on every render, as an inline handler is.
      onFocusedLeafChange={(leafId: string, reason: TilingControlledChangeReason): void => {
        reports.push(`focus ${leafId} ${reason}`);
        if (driver.echo) setFocused(leafId);
      }}
      onMaximizedLeafChange={(leafId: string | null, reason: TilingControlledChangeReason): void => {
        reports.push(`maximize ${leafId ?? "none"} ${reason}`);
        if (driver.echo) setMaximized(leafId);
      }}
      renderTile={renderPane}
    />
  );
}

function newDriver(echo: boolean = true): Driver {
  const ref: React.RefObject<HostControls | null> = React.createRef<HostControls | null>();
  const host = (): HostControls => {
    if (ref.current == null) throw new Error("host not rendered");
    return ref.current;
  };
  return {
    echo,
    ref,
    setSet: (update): void => host().setSet(update),
    switchTo: (activeId, chosen): void => host().switchTo(activeId, chosen),
    setFocus: (leafId): void => host().setFocus(leafId),
    setMaximize: (leafId): void => host().setMaximize(leafId),
    rerender: (): void => host().rerender(),
  };
}

async function step(action: () => void): Promise<void> {
  await act(async (): Promise<void> => {
    action();
  });
}

// A: x | a1   B: b1 | b2   C: c1 | c2   (x is A's first pane)
const ABC_SET: TilingWorkspaceSet = {
  activeId: "A",
  workspaces: [
    { id: "A", name: "A", layout: split("ra", leaf("x"), leaf("a1")) },
    { id: "B", name: "B", layout: split("rb", leaf("b1"), leaf("b2")) },
    { id: "C", name: "C", layout: split("rc", leaf("c1"), leaf("c2")) },
  ],
};
const ABC_TILES: TilingTile[] = tilesFor(["x", "a1", "b1", "b2", "c1", "c2"]);

// A: n | a1   B: b1 | (b2 / n): the pane n is seated in both, under one leaf id.
const SHARED_SET: TilingWorkspaceSet = {
  activeId: "B",
  workspaces: [
    { id: "A", name: "A", layout: split("ra", leaf("n"), leaf("a1")) },
    { id: "B", name: "B", layout: split("rb", leaf("b1"), split("rb2", leaf("b2"), leaf("n"))) },
  ],
};
const SHARED_TILES: TilingTile[] = tilesFor(["n", "a1", "b1", "b2"]);

describe("a workspace comes back as you left it", (): void => {
  it("a pane the host focused and maximized by prop, never reported, comes back (not the first pane)", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const view = render(<SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} focus="a1" maximize="a1" reports={reports} />);
    await step((): void => undefined);
    expect(drawnFrom(view.container)).toEqual({ focus: "a1", maximize: "a1" });
    await step((): void => driver.switchTo("B"));
    expect(drawnFrom(view.container)).toEqual({ focus: "b1", maximize: null });
    reports.length = 0;
    await step((): void => driver.switchTo("A"));
    expect(drawnFrom(view.container)).toEqual({ focus: "a1", maximize: "a1" });
    expect(reports).toEqual(["focus a1 switch", "maximize a1 switch"]);
  });

  it("a focus and a maximize set by prop inside the workspace come back", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const view = render(<SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} focus="x" reports={reports} />);
    await step((): void => undefined);
    await step((): void => driver.setFocus("a1"));
    await step((): void => driver.setMaximize("a1"));
    await step((): void => driver.switchTo("B"));
    await step((): void => driver.switchTo("A"));
    expect(drawnFrom(view.container)).toEqual({ focus: "a1", maximize: "a1" });
  });

  it("the uncontrolled renderer: the same, and the host hears of it with the reason switch", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const handle: React.RefObject<TilingCommandHandle | null> = React.createRef<TilingCommandHandle | null>();
    const view = render(
      <SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} controls={{ focus: false, maximize: false }} reports={reports} handle={handle} />,
    );
    await step((): void => undefined);
    await step((): void => {
      fireEvent.focus(view.container.querySelector('[data-leaf-id="a1"]') as HTMLElement);
    });
    await step((): void => handle.current?.dispatch({ kind: "toggle-maximize", leafId: "a1" }));
    await step((): void => driver.switchTo("B"));
    expect(drawnFrom(view.container)).toEqual({ focus: "b1", maximize: null });
    reports.length = 0;
    await step((): void => driver.switchTo("A"));
    expect(drawnFrom(view.container)).toEqual({ focus: "a1", maximize: "a1" });
    expect(reports).toEqual(["focus a1 switch", "maximize a1 switch"]);
  });

  it("partial control: the controlled kind and the renderer's kind both come back", async () => {
    for (const controls of [
      { focus: true, maximize: false },
      { focus: false, maximize: true },
    ]) {
      const reports: string[] = [];
      const driver: Driver = newDriver();
      const handle: React.RefObject<TilingCommandHandle | null> = React.createRef<TilingCommandHandle | null>();
      const view = render(
        <SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} focus="x" controls={controls} reports={reports} handle={handle} />,
      );
      await step((): void => undefined);
      await step((): void => {
        fireEvent.focus(view.container.querySelector('[data-leaf-id="a1"]') as HTMLElement);
      });
      await step((): void => handle.current?.dispatch({ kind: "toggle-maximize", leafId: "a1" }));
      expect(drawnFrom(view.container)).toEqual({ focus: "a1", maximize: "a1" });
      await step((): void => driver.switchTo("B"));
      await step((): void => driver.switchTo("A"));
      expect(drawnFrom(view.container)).toEqual({ focus: "a1", maximize: "a1" });
      cleanup();
    }
  });

  it("a maximized group member comes back and shows that member", async () => {
    const set: TilingWorkspaceSet = {
      activeId: "A",
      workspaces: [
        { id: "A", name: "A", layout: split("ra", leaf("x"), group("g", "a1", [leaf("a1"), leaf("a2")])) },
        { id: "B", name: "B", layout: split("rb", leaf("b1"), leaf("b2")) },
      ],
    };
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const view = render(
      <SetHost driver={driver} initial={set} tiles={tilesFor(["x", "a1", "a2", "b1", "b2"])} focus="a2" maximize="a2" reports={reports} />,
    );
    await step((): void => undefined);
    expect(drawnFrom(view.container)).toEqual({ focus: "a2", maximize: "a2" });
    await step((): void => driver.switchTo("B"));
    await step((): void => driver.switchTo("A"));
    expect(drawnFrom(view.container)).toEqual({ focus: "a2", maximize: "a2" });
  });

  it("across an empty workspace, and not after a remount", async () => {
    const set: TilingWorkspaceSet = {
      ...ABC_SET,
      workspaces: [...ABC_SET.workspaces, { id: "E", name: "E", layout: null }],
    };
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const view = render(<SetHost driver={driver} initial={set} tiles={ABC_TILES} focus="a1" maximize="a1" reports={reports} />);
    await step((): void => undefined);
    await step((): void => driver.switchTo("B"));
    await step((): void => driver.switchTo("E"));
    await step((): void => driver.switchTo("A"));
    expect(drawnFrom(view.container)).toEqual({ focus: "a1", maximize: "a1" });

    // A remount forgets: a new renderer starts with no memory.
    await step((): void => driver.switchTo("B"));
    cleanup();
    const reports2: string[] = [];
    const driver2: Driver = newDriver();
    const view2 = render(
      <SetHost driver={driver2} initial={{ ...set, activeId: "B" }} tiles={ABC_TILES} focus="b1" reports={reports2} />,
    );
    await step((): void => undefined);
    await step((): void => driver2.switchTo("A"));
    expect(drawnFrom(view2.container)).toEqual({ focus: "x", maximize: null });
  });

  it("a removed workspace's memory goes with it", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const view = render(<SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} focus="x" reports={reports} />);
    await step((): void => undefined);
    await step((): void => driver.switchTo("B", { focus: "b2" }));
    expect(drawnFrom(view.container).focus).toBe("b2");
    await step((): void => driver.switchTo("A"));
    const workspaceB = ABC_SET.workspaces[1]!;
    await step((): void =>
      driver.setSet((current: TilingWorkspaceSet): TilingWorkspaceSet => ({
        ...current,
        workspaces: current.workspaces.filter((workspace): boolean => workspace.id !== "B"),
      })),
    );
    await step((): void =>
      driver.setSet((current: TilingWorkspaceSet): TilingWorkspaceSet => ({
        ...current,
        workspaces: [...current.workspaces, workspaceB],
      })),
    );
    await step((): void => driver.switchTo("B"));
    // A new workspace B: nothing remembered, so the stale held focus gets the first pane.
    expect(drawnFrom(view.container).focus).toBe("b1");
  });
});

describe("the host's choice", (): void => {
  it("a value set in the switching render wins: kept, not reported, remembered", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const view = render(<SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} focus="x" reports={reports} />);
    await step((): void => undefined);
    await step((): void => driver.switchTo("B", { focus: "b1" }));
    await step((): void => driver.switchTo("A"));
    reports.length = 0;
    // B remembers b1; the host lands on b2, maximized, in the same render as the switch.
    await step((): void => driver.switchTo("B", { focus: "b2", maximize: "b2" }));
    expect(drawnFrom(view.container)).toEqual({ focus: "b2", maximize: "b2" });
    expect(reports).toEqual([]);
    await step((): void => driver.switchTo("A"));
    await step((): void => driver.switchTo("B"));
    expect(drawnFrom(view.container)).toEqual({ focus: "b2", maximize: "b2" });
  });

  it("the stated limit: a host that keeps the same value across a switch looks inherited and is told the remembered pane", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    // Start in B on b2, so B remembers b2; then focus the shared pane n in A.
    const view = render(<SetHost driver={driver} initial={SHARED_SET} tiles={SHARED_TILES} focus="b2" reports={reports} />);
    await step((): void => undefined);
    await step((): void => driver.switchTo("A", { focus: "n" }));
    reports.length = 0;
    // A deep link to n in B, while n is already held: the renderer can't tell it from a carried value.
    await step((): void => driver.switchTo("B", { focus: "n" }));
    expect(reports).toEqual(["focus b2 switch"]);
    expect(drawnFrom(view.container).focus).toBe("b2");
  });
});

describe("a pane seated in two workspaces", (): void => {
  it("carried in, it is told what the workspace remembers: B's focus, and no maximize", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const view = render(<SetHost driver={driver} initial={SHARED_SET} tiles={SHARED_TILES} focus="b2" reports={reports} />);
    await step((): void => undefined);
    await step((): void => driver.switchTo("A", { focus: "n", maximize: "n" }));
    expect(drawnFrom(view.container)).toEqual({ focus: "n", maximize: "n" });
    reports.length = 0;
    await step((): void => driver.switchTo("B"));
    expect(reports).toEqual(["focus b2 switch", "maximize none switch"]);
    expect(drawnFrom(view.container)).toEqual({ focus: "b2", maximize: null });
  });

  it("a maximize is never carried in: on a first visit the shared pane is focused there, not maximized", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const set: TilingWorkspaceSet = { ...SHARED_SET, activeId: "A" };
    const view = render(<SetHost driver={driver} initial={set} tiles={SHARED_TILES} focus="n" maximize="n" reports={reports} />);
    await step((): void => undefined);
    await step((): void => driver.switchTo("B"));
    expect(reports).toEqual(["maximize none switch"]);
    expect(drawnFrom(view.container)).toEqual({ focus: "n", maximize: null });
  });

  it("on a first visit it is kept, and that is remembered", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const set: TilingWorkspaceSet = { ...SHARED_SET, activeId: "A" };
    const view = render(<SetHost driver={driver} initial={set} tiles={SHARED_TILES} focus="n" reports={reports} />);
    await step((): void => undefined);
    await step((): void => driver.switchTo("B"));
    expect(reports).toEqual([]);
    expect(drawnFrom(view.container).focus).toBe("n");
    await step((): void => driver.switchTo("A", { focus: "a1" }));
    await step((): void => driver.switchTo("B"));
    expect(drawnFrom(view.container).focus).toBe("n");
  });
});

describe("reports", (): void => {
  it("once per arrival, before paint, for a host that does not apply them", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const order: string[] = [];
    const onPassive = (activeId: string): void => {
      order.push(`passive ${activeId}`);
    };
    const tracked: string[] = new Proxy(reports, {
      get(target: string[], key: string | symbol): unknown {
        if (key === "push") {
          return (...items: string[]): number => {
            order.push(...items);
            return target.push(...items);
          };
        }
        return Reflect.get(target, key) as unknown;
      },
    });
    render(
      <SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} focus="a1" maximize="a1" reports={tracked} onPassive={onPassive} />,
    );
    await step((): void => undefined);
    await step((): void => driver.switchTo("B"));
    driver.echo = false;
    reports.length = 0;
    order.length = 0;
    // Back to A holding b1 (stale there) and no maximize: A remembers a1, maximized.
    await step((): void => driver.switchTo("A"));
    expect(reports).toEqual(["focus a1 switch", "maximize a1 switch"]);
    expect(order).toEqual(["focus a1 switch", "maximize a1 switch", "passive A"]);
    for (let round: number = 0; round < 5; round += 1) {
      await step((): void => driver.rerender());
    }
    expect(reports).toEqual(["focus a1 switch", "maximize a1 switch"]);
    // A was left drawing what this host held there: no focus (stale b1), no maximize. It comes back so.
    reports.length = 0;
    await step((): void => driver.switchTo("B"));
    await step((): void => driver.switchTo("A"));
    expect(reports).toEqual(["focus x switch"]);
  });

  it("the same counts under StrictMode", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    render(
      <React.StrictMode>
        <SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} focus="a1" maximize="a1" reports={reports} />
      </React.StrictMode>,
    );
    await step((): void => undefined);
    await step((): void => driver.switchTo("B"));
    driver.echo = false;
    reports.length = 0;
    await step((): void => driver.switchTo("A"));
    expect(reports).toEqual(["focus a1 switch", "maximize a1 switch"]);
  });

  it("a host that never draws a value is never told one by a switch", async () => {
    const r: () => number = seeded(29);
    for (const kind of ["focus", "maximize"] as const) {
      const reports: string[] = [];
      const driver: Driver = newDriver();
      const handle: React.RefObject<TilingCommandHandle | null> = React.createRef<TilingCommandHandle | null>();
      // This host holds null for one kind and never applies a report of it; it applies the other kind's.
      function Holder(): React.ReactElement {
        return <SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} reports={reports} handle={handle} />;
      }
      const view = render(<Holder />);
      await step((): void => undefined);
      driver.echo = false;
      for (let index: number = 0; index < 30; index += 1) {
        const roll: number = r();
        const active: string = view.container.querySelector("[data-hpt-workspace-id]")?.getAttribute("data-hpt-workspace-id") ?? "A";
        const panes: string[] = [...view.container.querySelectorAll<HTMLElement>("article[data-leaf-id]")].map(
          (pane: HTMLElement): string => pane.getAttribute("data-leaf-id") ?? "",
        );
        const pane: string = panes[Math.floor(r() * panes.length)] ?? "x";
        if (roll < 0.35) {
          await step((): void => {
            fireEvent.focus(view.container.querySelector(`[data-leaf-id="${pane}"]`) as HTMLElement);
          });
        } else if (roll < 0.6) {
          await step((): void => handle.current?.dispatch({ kind: "toggle-maximize", leafId: pane }));
        } else {
          const others: string[] = ["A", "B", "C"].filter((id: string): boolean => id !== active);
          await step((): void => driver.switchTo(others[Math.floor(r() * others.length)]!));
        }
      }
      expect(reports.filter((report: string): boolean => report.startsWith(kind) && report.endsWith("switch"))).toEqual([]);
      cleanup();
    }
  }, WALK_TIMEOUT_MS);

  it("one rule for both nulls: an inherited null is replaced exactly when the workspace remembers a pane", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const view = render(<SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} reports={reports} />);
    await step((): void => undefined);
    // A drew nothing; B is new: the held nulls are kept.
    await step((): void => driver.switchTo("B"));
    await step((): void => driver.switchTo("A"));
    expect(reports).toEqual([]);
    expect(drawnFrom(view.container)).toEqual({ focus: null, maximize: null });
    // Now A draws a1, maximized; the host leaves for B choosing nulls there, and comes back holding them.
    await step((): void => driver.setFocus("a1"));
    await step((): void => driver.setMaximize("a1"));
    await step((): void => driver.switchTo("B", { focus: null, maximize: null }));
    expect(drawnFrom(view.container)).toEqual({ focus: null, maximize: null });
    await step((): void => driver.switchTo("A"));
    expect(reports).toEqual(["focus a1 switch", "maximize a1 switch"]);
    expect(drawnFrom(view.container)).toEqual({ focus: "a1", maximize: "a1" });
  });

  it("each report names its occasion: input, stale, switch", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    const handle: React.RefObject<TilingCommandHandle | null> = React.createRef<TilingCommandHandle | null>();
    const view = render(<SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} focus="x" reports={reports} handle={handle} />);
    await step((): void => undefined);
    await step((): void => {
      fireEvent.focus(view.container.querySelector('[data-leaf-id="a1"]') as HTMLElement);
    });
    await step((): void => driver.switchTo("B"));
    await step((): void => driver.switchTo("A"));
    await step((): void =>
      driver.setSet((current: TilingWorkspaceSet): TilingWorkspaceSet => ({
        ...current,
        workspaces: current.workspaces.map((workspace) =>
          workspace.id === "A" && workspace.layout != null ? { ...workspace, layout: removeLeafTile(workspace.layout, "a1") } : workspace,
        ),
      })),
    );
    expect(reports).toEqual(["focus a1 input", "focus b1 switch", "focus a1 switch", "focus x stale"]);
  });

  it("uncontrolled, the first focus is reported at mount as stale, and the wrapper takes any report as its own focus", async () => {
    const reports: string[] = [];
    const driver: Driver = newDriver();
    render(
      <SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} controls={{ focus: false, maximize: false }} reports={reports} />,
    );
    await step((): void => undefined);
    // At mount nothing is held yet: the renderer picks the first pane and reports it, reason "stale".
    expect(reports).toEqual(["focus x stale"]);
    // The wrapper holds x from that report, whatever its reason, and hands it in as a held value: the first switch
    // goes through the arrival rule (reason "switch"). Left without it, the renderer would find x stale in B.
    await step((): void => driver.switchTo("B"));
    expect(reports).toEqual(["focus x stale", "focus b1 switch"]);
  });
});

describe("an echo host sees what an uncontrolled host sees, set mode", (): void => {
  /** 2-4 workspaces of 2-4 panes; some panes are seated in two workspaces under one leaf id; one may be empty. */
  function randomSet(r: () => number): { set: TilingWorkspaceSet; tiles: string[] } {
    const count: number = 2 + Math.floor(r() * 3);
    const tiles: string[] = [];
    const workspaces: TilingWorkspaceSet["workspaces"][number][] = [];
    for (let index: number = 0; index < count; index += 1) {
      const size: number = index === count - 1 && r() < 0.25 ? 0 : 2 + Math.floor(r() * 3);
      const ids: string[] = Array.from({ length: size }, (_: unknown, n: number): string => `w${index}p${n}`);
      tiles.push(...ids);
      // A third of the time, the previous workspace's first pane is seated here too.
      const shared: string | undefined = index > 0 && r() < 0.35 ? workspaces[index - 1]?.layout != null ? tiles.find((id: string): boolean => id.startsWith(`w${index - 1}p`)) : undefined : undefined;
      const all: string[] = shared != null && size > 0 ? [...ids, shared] : ids;
      let seq: number = 0;
      const build = (list: string[]): TilingLayoutNode =>
        list.length === 1 ? leaf(list[0]!) : split(`s${index}-${seq++}`, build(list.slice(0, 1)), build(list.slice(1)));
      workspaces.push({ id: `W${index}`, name: `W${index}`, layout: all.length === 0 ? null : build(all) });
    }
    return { set: { activeId: "W0", workspaces }, tiles };
  }

  it("for random sets and walks of presses, maximizes, switches, removals, reveals and moves", async () => {
    for (const seed of [3, 17, 41, 58, 77, 91]) {
      for (const keepMounted of [false, true]) {
        const r: () => number = seeded(seed);
        const { set, tiles } = randomSet(r);
        const tileList: TilingTile[] = tilesFor(tiles);
        const echoReports: string[] = [];
        const freeReports: string[] = [];
        const echo: Driver = newDriver();
        const free: Driver = newDriver();
        const echoHandle: React.RefObject<TilingCommandHandle | null> = React.createRef<TilingCommandHandle | null>();
        const freeHandle: React.RefObject<TilingCommandHandle | null> = React.createRef<TilingCommandHandle | null>();
        // The uncontrolled renderer focuses its first pane on mount; the echo host starts there too.
        const firstOf = (node: TilingLayoutNode): string =>
          node.kind === "leaf" ? node.id : node.kind === "group" ? node.activeMemberId : firstOf(node.first);
        const firstPane: string | null = set.workspaces[0]?.layout != null ? firstOf(set.workspaces[0].layout) : null;
        const echoView = render(
          <SetHost driver={echo} initial={set} tiles={tileList} reports={echoReports} handle={echoHandle} keepMounted={keepMounted} focus={firstPane} />,
        );
        const freeView = render(
          <SetHost
            driver={free}
            initial={set}
            tiles={tileList}
            reports={freeReports}
            handle={freeHandle}
            keepMounted={keepMounted}
            controls={{ focus: false, maximize: false }}
          />,
        );
        await step((): void => undefined);
        const both = async (act: (driver: Driver, handle: TilingCommandHandle | null, container: HTMLElement) => void): Promise<void> => {
          await step((): void => act(echo, echoHandle.current, echoView.container));
          await step((): void => act(free, freeHandle.current, freeView.container));
        };
        // Align the starting focus (the echo host may start on a pane the uncontrolled renderer did not pick).
        expect(drawnFrom(freeView.container).maximize).toBe(drawnFrom(echoView.container).maximize);
        for (let index: number = 0; index < 24; index += 1) {
          const roll: number = r();
          const active: string = freeView.container.querySelector("[data-hpt-workspace-id]")?.getAttribute("data-hpt-workspace-id") ?? "W0";
          const panes: string[] = [...freeView.container.querySelectorAll<HTMLElement>("article[data-leaf-id]")]
            .filter((pane: HTMLElement): boolean => pane.closest("[data-hpt-pane-pool]") == null)
            .map((pane: HTMLElement): string => pane.getAttribute("data-leaf-id") ?? "");
          const pane: string | undefined = panes[Math.floor(r() * panes.length)];
          const others: string[] = set.workspaces.map((workspace): string => workspace.id).filter((id: string): boolean => id !== active);
          const other: string = others[Math.floor(r() * others.length)] ?? active;
          if (roll < 0.25 && pane != null) {
            await both((_driver, _handle, container): void => {
              fireEvent.focus(container.querySelector(`[data-leaf-id="${pane}"]`) as HTMLElement);
            });
          } else if (roll < 0.4 && pane != null) {
            await both((_driver, handle): void => handle?.dispatch({ kind: "toggle-maximize", leafId: pane }));
          } else if (roll < 0.6) {
            await both((_driver, handle): void => handle?.dispatch({ kind: "switch-workspace", workspaceId: other }));
          } else if (roll < 0.75) {
            await both((driver): void => driver.switchTo(other));
          } else if (roll < 0.83 && pane != null && panes.length > 1) {
            await both((driver): void =>
              driver.setSet((current: TilingWorkspaceSet): TilingWorkspaceSet => ({
                ...current,
                workspaces: current.workspaces.map((workspace) =>
                  workspace.id === active && workspace.layout != null
                    ? { ...workspace, layout: removeLeafTile(workspace.layout, pane) }
                    : workspace,
                ),
              })),
            );
          } else if (roll < 0.92) {
            const tile: string | undefined = tiles[Math.floor(r() * tiles.length)];
            if (tile != null) await both((_driver, handle): void => handle?.dispatch({ kind: "reveal-tile", tileId: tile }));
          } else if (pane != null && other !== active) {
            await both((_driver, handle): void =>
              handle?.dispatch({ kind: "move-leaf-to-workspace", leafId: pane, workspaceId: other, follow: true }),
            );
          }
          const free_: Drawn = drawnFrom(freeView.container);
          const echo_: Drawn = drawnFrom(echoView.container);
          expect({ seed, keepMounted, index, ...echo_ }).toEqual({ seed, keepMounted, index, ...free_ });
        }
        cleanup();
      }
    }
  }, WALK_TIMEOUT_MS);
});

describe("as you left it, with by-prop steps (controlled hosts only)", (): void => {
  it("at every return the drawn focus and maximize are those drawn when the workspace was last left, where drawable", async () => {
    for (const seed of [5, 23, 64]) {
      const r: () => number = seeded(seed);
      const reports: string[] = [];
      const driver: Driver = newDriver();
      const handle: React.RefObject<TilingCommandHandle | null> = React.createRef<TilingCommandHandle | null>();
      const view = render(<SetHost driver={driver} initial={ABC_SET} tiles={ABC_TILES} focus="x" reports={reports} handle={handle} />);
      await step((): void => undefined);
      const left: Map<string, Drawn> = new Map<string, Drawn>();
      for (let index: number = 0; index < 30; index += 1) {
        const active: string = view.container.querySelector("[data-hpt-workspace-id]")?.getAttribute("data-hpt-workspace-id") ?? "A";
        const panes: string[] = [...view.container.querySelectorAll<HTMLElement>("article[data-leaf-id]")].map(
          (pane: HTMLElement): string => pane.getAttribute("data-leaf-id") ?? "",
        );
        const pane: string = panes[Math.floor(r() * panes.length)] ?? "x";
        const roll: number = r();
        if (roll < 0.2) {
          await step((): void => driver.setFocus(pane));
        } else if (roll < 0.35) {
          await step((): void => driver.setMaximize(r() < 0.5 ? pane : null));
        } else if (roll < 0.5) {
          await step((): void => {
            fireEvent.focus(view.container.querySelector(`[data-leaf-id="${pane}"]`) as HTMLElement);
          });
        } else {
          const target: string = ["A", "B", "C"].filter((id: string): boolean => id !== active)[Math.floor(r() * 2)]!;
          left.set(active, drawnFrom(view.container));
          await step((): void => driver.switchTo(target));
          const remembered: Drawn | undefined = left.get(target);
          const now: Drawn = drawnFrom(view.container);
          if (remembered != null) {
            if (remembered.focus != null) expect({ seed, index, focus: now.focus }).toEqual({ seed, index, focus: remembered.focus });
            expect({ seed, index, maximize: now.maximize }).toEqual({ seed, index, maximize: remembered.maximize });
          }
        }
      }
      cleanup();
    }
  }, WALK_TIMEOUT_MS);
});
