/**
 * @jest-environment jsdom
 *
 * The page stage and the linear view. A page of the host's own swipes between workspaces and draws the swipe as the
 * set-mode renderer does: one drawer, compared frame by frame over generated finger paths. The frame is measured where
 * it is drawn; a peek runs nothing; a swipe only cycles the set; the stage never scrolls; nothing is left at rest.
 *
 * What the harness mocks (jsdom lays nothing out): `getBoundingClientRect` (one 800 × 600 box for every element, or
 * per element where a row says so), `clientWidth` (the swipe's size) and, where a row says so, `getComputedStyle`'s
 * `scroll-padding-*`. The real reads are covered by the hand-run browser spec (`apps/web/scripts/page-stage-spec.mjs`).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render, type RenderResult } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { TilingWorkspaceSwipeScope, useWorkspaceSwipe } from "../react/use-workspace-swipe";
import { TilingLinearView, TilingWorkspacePageStage, linearViewTiles, type TilingLinearViewSection } from "../react/workspace-page";
import { resolveTilingTheme, type TilingTheme } from "../react/theme";
import { WORKSPACE_TRANSITION_CLONE_ATTR } from "../react/dom-view-capture";
import { cycleWorkspace, type TilingWorkspace, type TilingWorkspaceSet } from "../engine/workspace-set";
import { tileOrderByLeafId } from "../engine/state";
import { TILING_SWIPE_DEFAULTS, type TilingWorkspaceSwipeSnapshot } from "../engine/swipe-config";
import type { TilingSwipeCuesBetween, TilingSwipeCuesEnds } from "../engine/swipe-cues";
import type {
  TilingGroupNode,
  TilingInteractionCapabilities,
  TilingLayoutNode,
  TilingLeafNode,
  TilingRenderTileProps,
  TilingSplitNode,
  TilingTile,
} from "../engine/types";

const WIDTH = 800;
const HEIGHT = 600;
const BOX: DOMRect = { x: 0, y: 0, left: 0, top: 0, right: WIDTH, bottom: HEIGHT, width: WIDTH, height: HEIGHT, toJSON: () => ({}) };

function rectOf(top: number, left: number, width: number, height: number): DOMRect {
  return { x: left, y: top, left, top, right: left + width, bottom: top + height, width, height, toJSON: () => ({}) };
}

/** Per-element rects for a row; everything else is the 800 × 600 box. */
let rects: { root?: () => DOMRect; viewport?: () => DOMRect } = {};

beforeAll((): void => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (scope.ResizeObserver === undefined) {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement): DOMRect {
    if (rects.viewport != null && this.hasAttribute("data-hpt-workspace-transition-viewport")) return rects.viewport();
    if (rects.root != null && this.getAttribute("data-hpt-workspace-transition-geometry") === "page") return rects.root();
    return BOX;
  };
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: (): number => WIDTH });
  // The screen (the document element's client box) is 800 × 600.
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: (): number => HEIGHT });
  // Once for the file: motion's frame loop (the band's spring) is made once and keeps the timers it was made with.
  jest.useFakeTimers();
});

beforeEach((): void => {
  rects = {};
});

afterEach((): void => {
  cleanup();
  // Drained, not cleared: the shared frame loop must see its pending frame through.
  act((): void => {
    jest.advanceTimersByTime(2000);
  });
  jest.restoreAllMocks();
  delete (window as { matchMedia?: unknown }).matchMedia;
  mounts.clear();
});


// ---------------------------------------------------------------------------------------------------------------
// Fixtures

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id: `leaf:${id}`, tileId: id });
const split = (id: string, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis: "horizontal",
  ratio: 0.5,
  first,
  second,
});
const group = (id: string, members: ReadonlyArray<string>): TilingGroupNode => ({
  kind: "group",
  id,
  members: members.map(leaf),
  activeMemberId: `leaf:${members[0]}`,
});

const TILE_IDS: ReadonlyArray<string> = ["a", "b", "c", "d", "e", "f", "g"];
const TILES: ReadonlyArray<TilingTile> = TILE_IDS.map((id: string): TilingTile => ({ id, title: `tile-${id}`, accent: "amber" }));

// main: a | b      ops: c | (d e f g as a tab group)      spare: e. No tile is shared between main and ops.
function threeWorkspaces(activeId: string = "main"): TilingWorkspaceSet {
  return {
    workspaces: [
      { id: "main", name: "Main", layout: split("main-root", leaf("a"), leaf("b")) },
      { id: "ops", name: "Ops", layout: split("ops-root", leaf("c"), group("ops-group", ["d", "f", "g"])) },
      { id: "spare", name: "Spare", layout: leaf("e") },
    ],
    activeId,
  };
}

/** How many times each tile's content has mounted. */
const mounts: Map<string, number> = new Map<string, number>();

function Pane({ id, title, leafId }: { id: string; title: string; leafId?: string }): React.ReactElement {
  React.useEffect((): void => {
    mounts.set(id, (mounts.get(id) ?? 0) + 1);
  }, [id]);
  return React.createElement("article", { "data-tile-id": id, "data-leaf-id": leafId }, title);
}

function renderTile(args: TilingRenderTileProps): React.ReactNode {
  return React.createElement(Pane, { id: args.tile.id, title: args.tile.title, leafId: args.leafId });
}

const CONTENT_TILES: ReadonlyArray<TilingTile> = TILES.map(
  (tile: TilingTile): TilingTile => ({ ...tile, content: React.createElement(Pane, { id: tile.id, title: tile.title }) }),
);

const SLOW: TilingTheme = { ...resolveTilingTheme(undefined), workspaceTransition: { durationMs: 200 } };
const OTHER: TilingTheme = {
  ...resolveTilingTheme(undefined),
  workspaceTransition: { durationMs: 120 },
  paneShell: { ...resolveTilingTheme(undefined).paneShell, surface: "test-card-surface" },
};

function interactionOf(options: {
  between?: TilingSwipeCuesBetween;
  ends?: TilingSwipeCuesEnds;
  transition?: "slide" | "fade" | "none";
  wrap?: boolean;
}): TilingInteractionCapabilities {
  return {
    dragRecovery: { enable: false },
    paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
    swipe: { wrap: options.wrap === true },
    workspaces: {
      switch: {
        wheelSwipe: false,
        touchSwipe: true,
        transition: options.transition ?? "slide",
        cues: { between: options.between ?? "label", ends: options.ends ?? "wall" },
        endLabels: { first: "Start", last: "End" },
      },
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Hosts

interface HostControl {
  set?: (next: TilingWorkspaceSet) => void;
}

/** Hands the host's setter to a test (a host's own switch, from a tab). */
function useHostControl(control: HostControl | undefined, set: (next: TilingWorkspaceSet) => void): void {
  React.useLayoutEffect((): void => {
    if (control != null) hand(control, set);
  }, [control, set]);
}

function hand(control: HostControl, set: (next: TilingWorkspaceSet) => void): void {
  control.set = set;
}

function SnapshotLog({ log }: { log: TilingWorkspaceSwipeSnapshot[] }): null {
  const snapshot: TilingWorkspaceSwipeSnapshot = useWorkspaceSwipe();
  React.useEffect((): void => {
    const last: TilingWorkspaceSwipeSnapshot | undefined = log[log.length - 1];
    if (last == null || JSON.stringify(last) !== JSON.stringify(snapshot)) log.push(snapshot);
  });
  return null;
}

function RendererHost(props: {
  initial: TilingWorkspaceSet;
  interaction: TilingInteractionCapabilities;
  theme: TilingTheme;
  log: TilingWorkspaceSwipeSnapshot[];
  control?: HostControl;
  onActive?: (activeId: string) => void;
}): React.ReactElement {
  const [value, setValue] = React.useState<TilingWorkspaceSet>(props.initial);
  useHostControl(props.control, setValue);
  const onActive = props.onActive;
  React.useLayoutEffect((): void => {
    onActive?.(value.activeId);
  }, [onActive, value.activeId]);
  return (
    <TilingWorkspaceSwipeScope>
      <SnapshotLog log={props.log} />
      <TilingRenderer
        workspaces={value}
        onWorkspacesChange={setValue}
        tiles={TILES}
        config={{ gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 }}
        theme={props.theme}
        paneIdentity="stable"
        interaction={props.interaction}
        renderTile={renderTile}
      />
    </TilingWorkspaceSwipeScope>
  );
}

function PageHost(props: {
  initial: TilingWorkspaceSet;
  interaction?: TilingInteractionCapabilities;
  theme?: TilingTheme;
  log?: TilingWorkspaceSwipeSnapshot[];
  control?: HostControl;
  changes?: Array<{ from: TilingWorkspaceSet; to: TilingWorkspaceSet }>;
  onHostLayout?: (activeId: string) => void;
}): React.ReactElement {
  const [value, setValue] = React.useState<TilingWorkspaceSet>(props.initial);
  useHostControl(props.control, setValue);
  const active: TilingWorkspace | undefined = value.workspaces.find((w: TilingWorkspace): boolean => w.id === value.activeId);
  const onHostLayout = props.onHostLayout;
  React.useLayoutEffect((): void => {
    onHostLayout?.(value.activeId);
  }, [onHostLayout, value.activeId]);
  return (
    <TilingWorkspaceSwipeScope>
      {props.log != null ? <SnapshotLog log={props.log} /> : null}
      <TilingWorkspacePageStage
        workspaces={value}
        onWorkspacesChange={(next: TilingWorkspaceSet): void => {
          props.changes?.push({ from: value, to: next });
          setValue(next);
        }}
        tiles={TILES}
        interaction={props.interaction}
        theme={props.theme}
      >
        <div data-page="">
          {(active?.layout == null ? [] : tileOrderByLeafId(active.layout)).map(
            (id: string): React.ReactElement => (
              <Pane key={id} id={id} title={`tile-${id}`} />
            ),
          )}
        </div>
      </TilingWorkspacePageStage>
    </TilingWorkspaceSwipeScope>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Input and reading

function touch(target: EventTarget, type: string, x: number): void {
  const finger = { identifier: 3, clientX: x, clientY: 300 };
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "changedTouches", { value: [finger] });
  Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [finger] });
  act((): void => {
    target.dispatchEvent(event);
  });
}

/** Let `ms` pass a frame at a time, rendering between frames as a browser does. */
function idle(ms: number): void {
  for (let left = ms; left > 0; left -= 16) {
    act((): void => {
      jest.advanceTimersByTime(Math.min(16, left));
    });
  }
}

const rendererRoot = (r: RenderResult): HTMLElement => r.container.querySelector<HTMLElement>(".hpt-root") as HTMLElement;
const pageRoot = (r: RenderResult): HTMLElement =>
  r.container.querySelector<HTMLElement>('[data-hpt-workspace-transition-geometry="page"]') as HTMLElement;

function cssOf(element: HTMLElement | null, name: string): string {
  const value: string = element?.style.getPropertyValue(name) ?? "";
  return value === "none" && name === "transform" ? "" : value === "1" && name === "opacity" ? "" : value;
}

/** What a stage draws now, the same way for both drawers. */
interface Drawn {
  readonly live: string;
  readonly liveOpacity: string;
  readonly liveHidden: boolean;
  readonly outgoing: string | null;
  readonly outgoingOpacity: string | null;
  readonly card: { text: string; opacity: string; outline: string; className: string; slot: string; slotOutline: string } | null;
  readonly band: { left: string; width: string; chip: string; chipOpacity: string } | null;
  readonly end: { side: string; width: string; word: string } | null;
}

function drawn(r: RenderResult, side: "renderer" | "page"): Drawn {
  const live: HTMLElement | null =
    side === "renderer"
      ? r.container.querySelector<HTMLElement>("[data-hpt-workspace-transition-incoming]")
      : pageRoot(r).querySelector<HTMLElement>(":scope > [data-hpt-workspace-transition-incoming]");
  const layer: HTMLElement | null = r.container.querySelector<HTMLElement>("[data-hpt-workspace-transition-layer]");
  const card: HTMLElement | null = r.container.querySelector<HTMLElement>("[data-hpt-workspace-card]");
  // The incoming side the card moves with: the renderer's live layer, the page's slot in the frame.
  const slot: HTMLElement | null =
    side === "renderer" ? live : r.container.querySelector<HTMLElement>("[data-hpt-workspace-transition-slot-incoming]");
  const band: HTMLElement | null = r.container.querySelector<HTMLElement>("[data-hpt-workspace-between]");
  const end: HTMLElement | null = r.container.querySelector<HTMLElement>("[data-hpt-workspace-end]");
  const chip: HTMLElement | null = band?.querySelector<HTMLElement>("span") ?? null;
  return {
    live: cssOf(live, "transform"),
    liveOpacity: cssOf(live, "opacity"),
    liveHidden: live?.style.visibility === "hidden",
    outgoing: layer == null ? null : cssOf(layer, "transform"),
    outgoingOpacity: layer == null ? null : cssOf(layer, "opacity"),
    card:
      card == null
        ? null
        : {
            text: card.textContent ?? "",
            opacity: card.style.opacity,
            outline: card.style.outline,
            className: card.className,
            slot: cssOf(slot, "transform"),
            slotOutline: slot?.style.outline ?? "",
          },
    band: band == null ? null : { left: band.style.left, width: band.style.width, chip: chip?.textContent ?? "", chipOpacity: chip?.style.opacity ?? "" },
    end: end == null ? null : { side: end.getAttribute("data-hpt-workspace-end") ?? "", width: end.style.width, word: end.textContent ?? "" },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Generated finger paths

function rng(seed: number): () => number {
  let t: number = seed >>> 0;
  return (): number => {
    t += 0x6d2b79f5;
    let r: number = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

type PathKind = "next" | "prev" | "nothing" | "back" | "flick" | "slow" | "short";
interface FingerPath {
  readonly kind: PathKind;
  readonly start: string;
  readonly xs: ReadonlyArray<number>;
  readonly gapMs: number;
  readonly releaseMs: number;
}

function generatePath(seed: number, kind: PathKind): FingerPath {
  const random = rng(seed);
  const xs: number[] = [];
  let x: number = 300 + Math.floor(random() * 200);
  const step = (dx: number): void => {
    x += dx;
    xs.push(x);
  };
  let start = "main";
  let gapMs = 16;
  if (kind === "next") {
    start = random() < 0.5 ? "main" : "ops";
    const n = 3 + Math.floor(random() * 10);
    for (let i = 0; i < n; i += 1) step(-(20 + Math.floor(random() * 50)));
  } else if (kind === "prev") {
    start = random() < 0.5 ? "ops" : "spare";
    const n = 3 + Math.floor(random() * 10);
    for (let i = 0; i < n; i += 1) step(20 + Math.floor(random() * 50));
  } else if (kind === "nothing") {
    start = random() < 0.5 ? "main" : "spare";
    const dir = start === "main" ? 1 : -1;
    const n = 3 + Math.floor(random() * 8);
    for (let i = 0; i < n; i += 1) step(dir * (20 + Math.floor(random() * 40)));
  } else if (kind === "back") {
    start = "ops";
    const out = 3 + Math.floor(random() * 4);
    for (let i = 0; i < out; i += 1) step(-(20 + Math.floor(random() * 30)));
    for (let i = 0; i < out + 3; i += 1) step(25 + Math.floor(random() * 30));
  } else if (kind === "flick") {
    start = random() < 0.5 ? "main" : "ops";
    gapMs = 8;
    for (let i = 0; i < 3; i += 1) step(-40);
  } else if (kind === "short") {
    // Under the commit share, then held still past the flick's rest before the release: a cancel.
    start = random() < 0.5 ? "main" : "ops";
    const n = 3 + Math.floor(random() * 3);
    for (let i = 0; i < n; i += 1) step(-(20 + Math.floor(random() * 15)));
    return { kind, start, xs, gapMs, releaseMs: TILING_SWIPE_DEFAULTS.flickRestMs + 60 + Math.floor(random() * 80) };
  } else {
    start = random() < 0.5 ? "ops" : "spare";
    gapMs = 32;
    const n = 10 + Math.floor(random() * 20);
    for (let i = 0; i < n; i += 1) step(4 + Math.floor(random() * 8));
  }
  return { kind, start, xs, gapMs, releaseMs: 2 + Math.floor(random() * 30) };
}

/** Drive a path into both hosts at once, in lockstep, and record what each draws after every input and frame. */
function runBoth(
  path: FingerPath,
  interaction: TilingInteractionCapabilities,
  theme: TilingTheme,
): {
  renderer: Drawn[];
  page: Drawn[];
  rendererLog: TilingWorkspaceSwipeSnapshot[];
  pageLog: TilingWorkspaceSwipeSnapshot[];
  rendererActive: string;
  pageActive: string;
  pageSettleFrames: number;
  rendererSettleFrames: number;
} {
  const rendererLog: TilingWorkspaceSwipeSnapshot[] = [];
  const pageLog: TilingWorkspaceSwipeSnapshot[] = [];
  const active = { id: path.start };
  const onActive = (id: string): void => {
    active.id = id;
  };
  const a = render(
    <RendererHost initial={threeWorkspaces(path.start)} interaction={interaction} theme={theme} log={rendererLog} onActive={onActive} />,
  );
  const b = render(<PageHost initial={threeWorkspaces(path.start)} interaction={interaction} theme={theme} log={pageLog} />);
  const renderer: Drawn[] = [];
  const page: Drawn[] = [];
  const sample = (): void => {
    renderer.push(drawn(a, "renderer"));
    page.push(drawn(b, "page"));
  };
  const first: number = (path.xs[0] ?? 400) - (path.xs[1] != null ? path.xs[1] - path.xs[0] : 0);
  touch(rendererRoot(a), "touchstart", first);
  touch(pageRoot(b), "touchstart", first);
  for (const x of path.xs) {
    idle(path.gapMs);
    touch(rendererRoot(a), "touchmove", x);
    touch(pageRoot(b), "touchmove", x);
    sample();
  }
  idle(path.releaseMs);
  touch(rendererRoot(a), "touchend", path.xs[path.xs.length - 1] ?? first);
  touch(pageRoot(b), "touchend", path.xs[path.xs.length - 1] ?? first);
  sample();
  let rendererSettleFrames = 0;
  let pageSettleFrames = 0;
  for (let i = 0; i < 80; i += 1) {
    idle(16);
    sample();
    const last = (list: Drawn[]): Drawn => list[list.length - 1] as Drawn;
    if (last(renderer).outgoing != null || last(renderer).card != null) rendererSettleFrames += 1;
    if (last(page).outgoing != null || last(page).card != null) pageSettleFrames += 1;
  }
  idle(TILING_SWIPE_DEFAULTS.lockoutMs + 600);
  sample();
  const rendererActive: string = active.id;
  const pageActive: string = b.container.querySelector("[data-page]")?.textContent ?? "";
  cleanup();
  return { renderer, page, rendererLog, pageLog, rendererActive, pageActive, pageSettleFrames, rendererSettleFrames };
}

/** The tiles the page shows for a workspace id, as the page host writes them. */
function pageTextOf(activeId: string): string {
  const workspace = threeWorkspaces(activeId).workspaces.find((w: TilingWorkspace): boolean => w.id === activeId);
  return (workspace?.layout == null ? [] : tileOrderByLeafId(workspace.layout)).map((id: string): string => `tile-${id}`).join("");
}

// ---------------------------------------------------------------------------------------------------------------

describe("one drawer: the page stage draws a swipe as the set-mode renderer does", () => {
  const KINDS: ReadonlyArray<PathKind> = ["next", "prev", "nothing", "back", "flick", "slow", "short"];
  const combos: Array<{ between: TilingSwipeCuesBetween; ends: TilingSwipeCuesEnds }> = [];
  for (const between of ["none", "gap", "label", "cards"] as const) {
    for (const ends of ["band", "hatch", "wall"] as const) combos.push({ between, ends });
  }

  function check(theme: TilingTheme, wrap: boolean, seedBase: number, only?: ReadonlyArray<(typeof combos)[number]>): void {
    const seen = { commit: 0, cancel: 0, pastEnd: 0, card: 0, settle: 0, drawn: 0 };
    let index = 0;
    for (const combo of only ?? combos) {
      for (const kind of KINDS) {
        index += 1;
        const path: FingerPath = generatePath(seedBase + index, kind);
        const run = runBoth(path, interactionOf({ ...combo, wrap }), theme);
        expect(run.page).toEqual(run.renderer);
        expect(run.pageLog).toEqual(run.rendererLog);
        expect(run.pageSettleFrames).toBe(run.rendererSettleFrames);
        // Where each ended: the renderer's active workspace, and the page's text for it.
        expect(run.pageActive).toBe(pageTextOf(run.rendererActive));
        const sawCard: boolean = run.page.some((d: Drawn): boolean => d.card != null);
        const sawEnd: boolean = run.page.some((d: Drawn): boolean => d.end != null);
        if (sawCard) seen.card += 1;
        if (run.pageSettleFrames > 0) seen.settle += 1;
        if (run.rendererActive !== path.start && sawCard) seen.commit += 1;
        if (run.rendererActive === path.start && sawCard) seen.cancel += 1;
        if (sawEnd || run.page.some((d: Drawn): boolean => /^translateX\(-?\d/.test(d.live) && d.card == null)) {
          seen.pastEnd += 1;
        }
        seen.drawn += run.page.filter((d: Drawn): boolean => d.live !== "" || d.outgoing != null).length;
      }
    }
    // Not vacuous: every outcome class was seen with its evidence, and something was drawn.
    expect(seen.commit).toBeGreaterThan(0);
    expect(seen.cancel).toBeGreaterThan(0);
    // Under wrap there is no end to be past.
    if (!wrap) expect(seen.pastEnd).toBeGreaterThan(0);
    expect(seen.card).toBeGreaterThan(0);
    expect(seen.settle).toBeGreaterThan(0);
    expect(seen.drawn).toBeGreaterThan(0);
  }

  it("for every between × ends and every kind of finger path, frame by frame, snapshots and settle included", () => {
    check(SLOW, false, 1000);
  });

  it("the same under wrap", () => {
    check(SLOW, true, 5000, [combos[7] as (typeof combos)[number], combos[11] as (typeof combos)[number]]);
  });

  it("the same under a theme with its own duration and card surface", () => {
    check(OTHER, false, 9000, [combos[8] as (typeof combos)[number], combos[11] as (typeof combos)[number]]);
    // The card takes the theme's surface on both.
    const run = runBoth(generatePath(9100, "next"), interactionOf({ between: "cards" }), OTHER);
    expect(run.page.some((d: Drawn): boolean => d.card?.className.includes("test-card-surface") === true)).toBe(true);
  });
});

describe("a host's own switch", () => {
  it("slides the same on the page stage as on the renderer", () => {
    const rendererControl: HostControl = {};
    const pageControl: HostControl = {};
    const interaction = interactionOf({ between: "gap" });
    const a = render(<RendererHost initial={threeWorkspaces()} interaction={interaction} theme={SLOW} log={[]} control={rendererControl} />);
    const b = render(<PageHost initial={threeWorkspaces()} interaction={interaction} theme={SLOW} control={pageControl} />);
    act((): void => {
      rendererControl.set?.(threeWorkspaces("ops"));
      pageControl.set?.(threeWorkspaces("ops"));
    });
    const rendererFrames: Drawn[] = [drawn(a, "renderer")];
    const pageFrames: Drawn[] = [drawn(b, "page")];
    for (let i = 0; i < 30; i += 1) {
      idle(16);
      rendererFrames.push(drawn(a, "renderer"));
      pageFrames.push(drawn(b, "page"));
    }
    expect(pageFrames).toEqual(rendererFrames);
    // It did slide.
    expect(pageFrames.some((d: Drawn): boolean => d.outgoing != null && d.outgoing !== "")).toBe(true);
  });
});

describe("the frame is measured where it is drawn", () => {
  it("moves 1 px for every px of the finger when the host pads the root: the frame is as wide as the root", () => {
    const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth") as PropertyDescriptor;
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get(this: HTMLElement): number {
        return this.hasAttribute("data-hpt-workspace-transition-incoming") ? WIDTH - 48 : WIDTH;
      },
    });
    try {
      const r = render(<PageHost initial={threeWorkspaces("main")} interaction={interactionOf({ between: "label" })} theme={SLOW} />);
      const root = pageRoot(r);
      touch(root, "touchstart", 700);
      for (const x of [660, 600, 500, 400, 550]) {
        idle(16);
        touch(root, "touchmove", x);
        const layer = r.container.querySelector<HTMLElement>("[data-hpt-workspace-transition-layer]") as HTMLElement;
        const [, share, px] = /calc\((-?[\d.]+)% \+ (-?[\d.]+)px\)/.exec(layer.style.transform) ?? [];
        expect((WIDTH * Number(share)) / 100 + Number(px)).toBeCloseTo(x - 700, 2);
      }
    } finally {
      Object.defineProperty(HTMLElement.prototype, "clientWidth", own);
    }
  });

  it("follows the page on screen through a scroll, with what was on screen at begin kept in the clone", () => {
    const random = rng(4242);
    for (let i = 0; i < 40; i += 1) {
      // The layer: the screen, or a containing block's box (offset, as tall as a scrolled page or shorter than the screen).
      const vp =
        random() < 0.5
          ? { top: 0, left: 0, height: HEIGHT }
          : { top: Math.floor(random() * 1600) - 1500, left: Math.floor(random() * 40) - 20, height: 300 + Math.floor(random() * 3000) };
      const documentTop: number = Math.floor(random() * 300);
      const pageHeight: number = 300 + Math.floor(random() * 3000);
      let scroll: number = Math.floor(random() * 1500);
      const inset: number = random() < 0.5 ? 0 : Math.floor(random() * 60);
      rects = {
        root: (): DOMRect => rectOf(documentTop - scroll, 0, WIDTH, pageHeight),
        viewport: (): DOMRect => rectOf(vp.top, vp.left, WIDTH, vp.height),
      };
      jest.spyOn(window, "getComputedStyle").mockImplementation((): CSSStyleDeclaration => {
        return { getPropertyValue: (name: string): string => (name === "scroll-padding-top" ? `${inset}px` : "") } as unknown as CSSStyleDeclaration;
      });
      const r = render(<PageHost initial={threeWorkspaces("main")} interaction={interactionOf({ between: "label" })} theme={SLOW} />);
      const root = pageRoot(r);
      const beginTop: number = documentTop - scroll;
      touch(root, "touchstart", 600);
      for (const x of [560, 520, 480, 440]) {
        idle(16);
        touch(root, "touchmove", x);
      }
      const check = (): void => {
        const frame = r.container.querySelector<HTMLElement>("[data-hpt-workspace-transition-frame]") as HTMLElement;
        const rootTop: number = documentTop - scroll;
        // The screen is 0..600; the layer (a containing block or the screen) is vp; the bar's inset is the screen's.
        const top: number = Math.max(rootTop, vp.top, inset);
        const bottom: number = Math.min(rootTop + pageHeight, vp.top + vp.height, HEIGHT);
        if (!(bottom > top)) {
          expect(frame.style.display).toBe("none");
          return;
        }
        expect(frame.style.display).toBe("");
        expect(Number.parseFloat(frame.style.top)).toBe(top - vp.top);
        expect(Number.parseFloat(frame.style.height)).toBe(bottom - top);
        // A marker at page y m in the clone sits where it was on screen at begin.
        const clone = r.container.querySelector<HTMLElement>(`[${WORKSPACE_TRANSITION_CLONE_ATTR}]`) as HTMLElement;
        const shift: number = Number(/translateY\((-?[\d.]+)px\)/.exec(clone.style.transform)?.[1] ?? NaN);
        for (const m of [0, 37, pageHeight / 2, pageHeight - 1]) {
          expect(vp.top + (top - vp.top) + shift + m).toBeCloseTo(beginTop + m, 6);
        }
      };
      check();
      // The page scrolls under the held swipe (or the host scrolls it after a commit): the next drawn frame follows.
      scroll = Math.max(0, scroll + Math.floor(random() * 600) - 300);
      act((): void => {
        window.dispatchEvent(new Event("scroll"));
      });
      check();
      idle(16);
      touch(root, "touchmove", 430);
      check();
      cleanup();
      jest.restoreAllMocks();
    }
  });

  it("the live page and the slot scale about the frame's centre under `cards`", () => {
    rects = {
      root: (): DOMRect => rectOf(-700, 0, WIDTH, 2400),
      viewport: (): DOMRect => rectOf(0, 0, WIDTH, HEIGHT),
    };
    const r = render(<PageHost initial={threeWorkspaces("main")} interaction={interactionOf({ between: "cards" })} theme={SLOW} />);
    const root = pageRoot(r);
    touch(root, "touchstart", 600);
    for (const x of [560, 500, 440, 380]) {
      idle(16);
      touch(root, "touchmove", x);
    }
    const live = root.querySelector<HTMLElement>(":scope > [data-hpt-workspace-transition-incoming]") as HTMLElement;
    const frame = r.container.querySelector<HTMLElement>("[data-hpt-workspace-transition-frame]") as HTMLElement;
    // The frame is the screen (0..600); its centre, in the live page's own box (top at −700), is 300 + 700.
    expect(frame.style.top).toBe("0px");
    expect(frame.style.height).toBe(`${HEIGHT}px`);
    expect(live.style.transformOrigin).toBe(`${WIDTH / 2}px ${HEIGHT / 2 + 700}px`);
    // The slot is the frame's size: its default origin, its centre, is the same point on screen.
    const slot = r.container.querySelector<HTMLElement>("[data-hpt-workspace-transition-slot-incoming]") as HTMLElement;
    expect(slot.style.transformOrigin).toBe("");
    expect(slot.style.transform).toBe(live.style.transform);
    expect(live.style.transform).toMatch(/scale\(/);
  });

  it("a viewport layer that is not at the window's origin warns once per mount", () => {
    rects = { viewport: (): DOMRect => rectOf(40, 0, WIDTH, HEIGHT) };
    const warn = jest.spyOn(console, "warn").mockImplementation((): void => {});
    const r = render(<PageHost initial={threeWorkspaces("main")} interaction={interactionOf({})} theme={SLOW} />);
    const root = pageRoot(r);
    for (let g = 0; g < 2; g += 1) {
      touch(root, "touchstart", 600);
      for (const x of [560, 520, 480]) {
        idle(16);
        touch(root, "touchmove", x);
      }
      touch(root, "touchend", 480);
      idle(1200);
    }
    const lines = warn.mock.calls.filter((call: unknown[]): boolean => String(call[0]).includes("containing block"));
    expect(lines.length).toBe(1);
  });
});

describe("at rest and in flight", () => {
  it("nothing is left after a swipe, a band's spring or a switch; the page is never remounted by a change of transition", () => {
    const r = render(<PageHost initial={threeWorkspaces("main")} interaction={interactionOf({})} theme={SLOW} />);
    const root = pageRoot(r);
    const atRest = (): void => {
      expect(root.querySelector("[data-hpt-workspace-transition-viewport]")).toBeNull();
      const live = root.querySelector<HTMLElement>(":scope > [data-hpt-workspace-transition-incoming]") as HTMLElement;
      expect(root.children.length).toBe(1);
      for (const name of ["transform", "transform-origin", "will-change", "visibility", "opacity"]) {
        expect(live.style.getPropertyValue(name)).toBe("");
      }
    };
    atRest();
    // A band past the first workspace, then its spring.
    touch(root, "touchstart", 300);
    for (const x of [340, 380, 420]) {
      idle(16);
      touch(root, "touchmove", x);
    }
    expect(root.querySelector("[data-hpt-workspace-transition-viewport]")).not.toBeNull();
    touch(root, "touchend", 420);
    idle(3000);
    atRest();
    // A committed swipe.
    touch(root, "touchstart", 600);
    for (const x of [500, 400, 300, 200]) {
      idle(16);
      touch(root, "touchmove", x);
    }
    touch(root, "touchend", 200);
    idle(3000);
    expect(r.container.querySelector("[data-page]")?.textContent).toBe(pageTextOf("ops"));
    atRest();
  });

  it("a change of transition keeps the host's page mounted", () => {
    function Toggle(props: { transition: "slide" | "none" }): React.ReactElement {
      return <PageHost initial={threeWorkspaces("main")} interaction={interactionOf({ transition: props.transition })} theme={SLOW} />;
    }
    const r = render(<Toggle transition="slide" />);
    const before = new Map(mounts);
    r.rerender(<Toggle transition="none" />);
    r.rerender(<Toggle transition="slide" />);
    expect(new Map(mounts)).toEqual(before);
  });
});

describe("a peek runs nothing", () => {
  it("while a swipe is held, no section of the workspace ahead is mounted; after the commit each is, once", () => {
    function View(): React.ReactElement {
      const [value, setValue] = React.useState<TilingWorkspaceSet>(threeWorkspaces("main"));
      return (
        <TilingLinearView workspaces={value} onWorkspacesChange={setValue} tiles={CONTENT_TILES} interaction={interactionOf({})} theme={SLOW} />
      );
    }
    const r = render(<View />);
    const root = pageRoot(r);
    // c, d, f, g are Ops's only.
    const ahead: ReadonlyArray<string> = ["c", "d", "f", "g"];
    touch(root, "touchstart", 600);
    for (const x of [560, 520, 480, 440]) {
      idle(16);
      touch(root, "touchmove", x);
    }
    expect(r.container.querySelector("[data-hpt-workspace-card]")).not.toBeNull();
    for (const id of ahead) expect(mounts.get(id) ?? 0).toBe(0);
    for (const x of [380, 300, 200]) {
      idle(16);
      touch(root, "touchmove", x);
    }
    touch(root, "touchend", 200);
    idle(3000);
    for (const id of ahead) expect(mounts.get(id)).toBe(1);
  });
});

describe("a swipe only switches", () => {
  it("every set handed back is the set cycled by one, with nothing else changed", () => {
    for (const wrap of [false, true]) {
      let handedBack = 0;
      for (let i = 0; i < 24; i += 1) {
        const kinds: ReadonlyArray<PathKind> = ["next", "prev", "flick", "slow"];
        const path: FingerPath = generatePath(300 + i, kinds[i % kinds.length] as PathKind);
        const changes: Array<{ from: TilingWorkspaceSet; to: TilingWorkspaceSet }> = [];
        const r = render(<PageHost initial={threeWorkspaces(path.start)} interaction={interactionOf({ wrap })} theme={SLOW} changes={changes} />);
        const root = pageRoot(r);
        touch(root, "touchstart", (path.xs[0] ?? 400) + 10);
        for (const x of path.xs) {
          idle(path.gapMs);
          touch(root, "touchmove", x);
        }
        touch(root, "touchend", path.xs[path.xs.length - 1] ?? 400);
        idle(3000);
        for (const { from, to } of changes) {
          const forward: TilingWorkspaceSet = cycleWorkspace(from, "next");
          const back: TilingWorkspaceSet = cycleWorkspace(from, "previous");
          expect([forward.activeId, back.activeId]).toContain(to.activeId);
          expect(to.workspaces).toBe(from.workspaces);
          const fromIndex = from.workspaces.findIndex((w: TilingWorkspace): boolean => w.id === from.activeId);
          const toIndex = to.workspaces.findIndex((w: TilingWorkspace): boolean => w.id === to.activeId);
          if (!wrap) expect(Math.abs(toIndex - fromIndex)).toBe(1);
        }
        handedBack += changes.length;
        cleanup();
      }
      // Not vacuous: swipes did commit.
      expect(handedBack).toBeGreaterThan(5);
    }
  });
});

describe("the type says what is read", () => {
  it("other interaction fields change nothing the stage draws, publishes or commits", () => {
    const random = rng(77);
    for (let i = 0; i < 8; i += 1) {
      const path: FingerPath = generatePath(700 + i, i % 2 === 0 ? "next" : "nothing");
      const plain = interactionOf({ between: "gap" });
      const noisy: TilingInteractionCapabilities = {
        ...plain,
        rearrange: random() < 0.5,
        resize: random() < 0.5 ? "none" : "both",
        focus: random() < 0.5,
        keyBindings: { bindings: [] },
        maximize: { enable: random() < 0.5 },
        workspaces: { ...(plain.workspaces as object), followMovedLeaf: random() < 0.5, springLoad: random() < 0.5 ? false : { dwellMs: 300 } },
      } as TilingInteractionCapabilities;
      const runOne = (interaction: TilingInteractionCapabilities): { frames: Drawn[]; log: TilingWorkspaceSwipeSnapshot[]; text: string } => {
        const log: TilingWorkspaceSwipeSnapshot[] = [];
        const r = render(<PageHost initial={threeWorkspaces(path.start)} interaction={interaction} theme={SLOW} log={log} />);
        const root = pageRoot(r);
        const frames: Drawn[] = [];
        touch(root, "touchstart", (path.xs[0] ?? 400) + 10);
        for (const x of path.xs) {
          idle(path.gapMs);
          touch(root, "touchmove", x);
          frames.push(drawn(r, "page"));
        }
        touch(root, "touchend", path.xs[path.xs.length - 1] ?? 400);
        for (let f = 0; f < 40; f += 1) {
          idle(16);
          frames.push(drawn(r, "page"));
        }
        const text: string = r.container.querySelector("[data-page]")?.textContent ?? "";
        cleanup();
        return { frames, log, text };
      };
      expect(runOne(noisy)).toEqual(runOne(plain));
    }
  });
});

describe("the stage never scrolls", () => {
  it("only the host writes the document's scroll, through every path and a host switch", () => {
    const writes: string[] = [];
    const scrollTo = jest.spyOn(window, "scrollTo").mockImplementation((): void => void writes.push("window.scrollTo"));
    const scrollBy = jest.spyOn(window, "scrollBy").mockImplementation((): void => void writes.push("window.scrollBy"));
    const intoView = jest.fn((): void => void writes.push("scrollIntoView"));
    Element.prototype.scrollIntoView = intoView;
    const hostScrolls: string[] = [];
    const control: HostControl = {};
    const onHostLayout = (activeId: string): void => {
      hostScrolls.push(activeId);
      window.scrollTo(0, 0);
    };
    const r = render(<PageHost initial={threeWorkspaces("main")} interaction={interactionOf({})} theme={SLOW} control={control} onHostLayout={onHostLayout} />);
    const root = pageRoot(r);
    for (const kind of ["next", "prev", "nothing", "back"] as const) {
      const path: FingerPath = generatePath(31, kind);
      touch(root, "touchstart", (path.xs[0] ?? 400) + 10);
      for (const x of path.xs) {
        idle(16);
        touch(root, "touchmove", x);
      }
      touch(root, "touchend", path.xs[path.xs.length - 1] ?? 400);
      idle(2000);
    }
    act((): void => {
      control.set?.(threeWorkspaces("spare"));
    });
    idle(2000);
    // Every write is one of the host's own (one per active workspace the host saw, the first render's included).
    expect(writes.length).toBe(hostScrolls.length);
    expect(writes.every((w: string): boolean => w === "window.scrollTo")).toBe(true);
    scrollTo.mockRestore();
    scrollBy.mockRestore();
  });
});

describe("a page with no sections", () => {
  function EmptyView(props: { height: number }): React.ReactElement {
    const [value, setValue] = React.useState<TilingWorkspaceSet>({
      workspaces: [
        { id: "empty", name: "Empty", layout: null },
        { id: "main", name: "Main", layout: leaf("a") },
      ],
      activeId: "empty",
    });
    void props;
    return (
      <TilingLinearView
        workspaces={value}
        onWorkspacesChange={setValue}
        tiles={CONTENT_TILES}
        interaction={interactionOf({})}
        theme={SLOW}
        renderEmptyWorkspace={(workspace: TilingWorkspace): React.ReactNode => <p data-empty="">{workspace.name} has no panes</p>}
      />
    );
  }

  it("draws renderEmptyWorkspace, and a swipe on a root of some height commits", () => {
    const r = render(<EmptyView height={HEIGHT} />);
    expect(r.container.querySelector("[data-empty]")?.textContent).toBe("Empty has no panes");
    const root = pageRoot(r);
    touch(root, "touchstart", 600);
    for (const x of [500, 400, 300, 200]) {
      idle(16);
      touch(root, "touchmove", x);
    }
    touch(root, "touchend", 200);
    idle(3000);
    expect(r.container.querySelector("[data-empty]")).toBeNull();
    expect(r.container.textContent).toContain("tile-a");
  });

  it("a root of no height draws nothing and throws nothing, and the swipe still switches", () => {
    rects = { root: (): DOMRect => rectOf(0, 0, WIDTH, 0) };
    const r = render(<EmptyView height={0} />);
    const root = pageRoot(r);
    touch(root, "touchstart", 600);
    for (const x of [500, 400, 300, 200]) {
      idle(16);
      touch(root, "touchmove", x);
      const frame = r.container.querySelector<HTMLElement>("[data-hpt-workspace-transition-frame]");
      expect(frame == null || frame.style.display === "none").toBe(true);
    }
    touch(root, "touchend", 200);
    idle(3000);
    expect(r.container.textContent).toContain("tile-a");
  });
});

describe("reading order", () => {
  function randomLayout(random: () => number, ids: string[], depth: number): TilingLayoutNode {
    if (ids.length === 1) return leaf(ids[0] as string);
    if (depth > 3 || random() < 0.25) {
      // A tab group of the rest.
      return group(`g-${ids.join("")}`, ids);
    }
    const cut: number = 1 + Math.floor(random() * (ids.length - 1));
    return {
      kind: "split",
      id: `s-${ids.join("")}`,
      axis: random() < 0.5 ? "horizontal" : "vertical",
      ratio: 0.5,
      first: randomLayout(random, ids.slice(0, cut), depth + 1),
      second: randomLayout(random, ids.slice(cut), depth + 1),
    };
  }

  it("is the layout's reading order less the omitted and the missing tiles, each once, in the rendered view too", () => {
    const random = rng(99);
    for (let i = 0; i < 200; i += 1) {
      const count: number = 1 + Math.floor(random() * 7);
      const ids: string[] = [...TILE_IDS, "missing"].sort(() => random() - 0.5).slice(0, count);
      const layout: TilingLayoutNode = randomLayout(random, ids, 0);
      const omitted: ReadonlySet<string> = new Set(ids.filter((): boolean => random() < 0.3));
      const workspace: TilingWorkspace = { id: "w", name: "W", layout };
      const expected: string[] = tileOrderByLeafId(layout).filter((id: string): boolean => !omitted.has(id) && id !== "missing");
      const shown = linearViewTiles(workspace, TILES, omitted).map((tile: TilingTile): string => tile.id);
      expect(shown).toEqual(expected);
      expect(new Set(shown).size).toBe(shown.length);
      if (i % 20 === 0) {
        const sections: TilingLinearViewSection[] = [];
        render(
          <TilingLinearView
            workspaces={{ workspaces: [workspace], activeId: "w" }}
            onWorkspacesChange={(): void => {}}
            tiles={TILES}
            omitTiles={[...omitted]}
            renderSection={(section: TilingLinearViewSection): React.ReactNode => {
              sections.push(section);
              return <section data-section={section.tile.id} />;
            }}
          />,
        );
        expect(sections.map((s: TilingLinearViewSection): string => s.tile.id)).toEqual(expected);
        expect(sections.map((s: TilingLinearViewSection): number => s.index)).toEqual(expected.map((_: string, n: number): number => n));
        expect(sections.every((s: TilingLinearViewSection): boolean => s.count === expected.length)).toBe(true);
        cleanup();
      }
    }
  });
});

describe("the card lists what the view shows", () => {
  it("the sections' titles in order, at most four then +N, with omitted and missing tiles left off", () => {
    function View(): React.ReactElement {
      const [value, setValue] = React.useState<TilingWorkspaceSet>({
        workspaces: [
          { id: "main", name: "Main", layout: leaf("a") },
          { id: "big", name: "Big", layout: group("big-group", ["b", "missing", "c", "d", "e", "f", "g"]) },
        ],
        activeId: "main",
      });
      return (
        <TilingLinearView workspaces={value} onWorkspacesChange={setValue} tiles={CONTENT_TILES} omitTiles={["c"]} interaction={interactionOf({ between: "gap" })} theme={SLOW} />
      );
    }
    const r = render(<View />);
    const root = pageRoot(r);
    touch(root, "touchstart", 600);
    for (const x of [560, 520, 480, 440]) {
      idle(16);
      touch(root, "touchmove", x);
    }
    // b, d, e, f shown; g is the fifth: "+1". c omitted, "missing" has no tile.
    expect(r.container.querySelector("[data-hpt-workspace-card]")?.textContent).toBe("Bigtile-btile-dtile-etile-f+1");
  });

  it("the renderer's card is unchanged: a tile the pool lacks shows by its id", () => {
    const a = render(
      <RendererHost
        initial={{
          workspaces: [
            { id: "main", name: "Main", layout: leaf("a") },
            { id: "big", name: "Big", layout: split("big-root", leaf("b"), leaf("missing")) },
          ],
          activeId: "main",
        }}
        interaction={interactionOf({ between: "gap" })}
        theme={SLOW}
        log={[]}
      />,
    );
    touch(rendererRoot(a), "touchstart", 600);
    for (const x of [560, 520, 480, 440]) {
      idle(16);
      touch(rendererRoot(a), "touchmove", x);
    }
    expect(a.container.querySelector("[data-hpt-workspace-card]")?.textContent).toBe("Bigtile-bmissing");
  });
});

describe("reduced motion", () => {
  it("draws nothing, and a committed swipe still switches", () => {
    (window as { matchMedia?: unknown }).matchMedia = (query: string): MediaQueryList =>
      ({
        matches: query.includes("prefers-reduced-motion"),
        media: query,
        onchange: null,
        addEventListener: (): void => {},
        removeEventListener: (): void => {},
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- the mock fills the whole MediaQueryList shape
        addListener: (): void => {},
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- as above
        removeListener: (): void => {},
        dispatchEvent: (): boolean => false,
      }) as MediaQueryList;
    const r = render(<PageHost initial={threeWorkspaces("main")} interaction={interactionOf({})} theme={SLOW} />);
    const root = pageRoot(r);
    // Past the first workspace: no band.
    touch(root, "touchstart", 300);
    for (const x of [340, 380, 420]) {
      idle(16);
      touch(root, "touchmove", x);
      expect(root.querySelector("[data-hpt-workspace-transition-viewport]")).toBeNull();
    }
    touch(root, "touchend", 420);
    idle(1000);
    touch(root, "touchstart", 600);
    for (const x of [500, 400, 300, 200]) {
      idle(16);
      touch(root, "touchmove", x);
      expect(root.querySelector("[data-hpt-workspace-transition-viewport]")).toBeNull();
      expect(r.container.querySelector("[data-hpt-workspace-card]")).toBeNull();
    }
    touch(root, "touchend", 200);
    idle(2000);
    expect(r.container.querySelector("[data-page]")?.textContent).toBe(pageTextOf("ops"));
  });
});

describe("a stage that is not the view", () => {
  it("wraps a host's own page: a swipe commits, and a finger past an end draws the end cue with the host's word", () => {
    const r = render(<PageHost initial={threeWorkspaces("main")} interaction={interactionOf({ ends: "wall" })} theme={SLOW} />);
    expect(r.container.querySelector("[data-hpt-linear-view]")).toBeNull();
    const root = pageRoot(r);
    touch(root, "touchstart", 300);
    for (const x of [340, 380, 420]) {
      idle(16);
      touch(root, "touchmove", x);
    }
    const end = r.container.querySelector<HTMLElement>("[data-hpt-workspace-end]");
    expect(end?.getAttribute("data-hpt-workspace-end")).toBe("first");
    expect(end?.textContent).toBe("Start");
    touch(root, "touchend", 420);
    idle(2000);
    touch(root, "touchstart", 600);
    for (const x of [500, 400, 300, 200]) {
      idle(16);
      touch(root, "touchmove", x);
    }
    touch(root, "touchend", 200);
    idle(2000);
    expect(r.container.querySelector("[data-page]")?.textContent).toBe(pageTextOf("ops"));
  });
});
