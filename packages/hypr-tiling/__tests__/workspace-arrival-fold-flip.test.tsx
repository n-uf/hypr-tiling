/**
 * @jest-environment jsdom
 *
 * Set mode at a phone width with folding on: a fold that turns after a workspace switch but before the switched-to
 * workspace's first painted frame does not slide (no frame showed where it would slide from). The same turn one frame
 * later slides as usual. Under React's StrictMode, back from an empty workspace (the renderer mounts again), the same
 * holds.
 *
 * jsdom has no layout and no Web Animations: the viewport's client size is `VIEWPORT`, every box is the viewport, and
 * `animate` is a stub that records each slide it is asked for.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingSplitNode, TilingTile } from "../engine/types";

const VIEWPORT: { width: number; height: number } = { width: 390, height: 844 };
const originals: Array<[string, PropertyDescriptor | undefined]> = [];
type Proto = { animate?: unknown; getBoundingClientRect: unknown };
let savedAnimate: unknown;
let savedRect: unknown;
/** Each slide the fold flip asked for since the last reset. */
let slides: number = 0;

beforeAll((): void => {
  for (const [name, read] of [
    ["clientWidth", (): number => VIEWPORT.width],
    ["clientHeight", (): number => VIEWPORT.height],
  ] as const) {
    originals.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: read });
  }
  if (typeof window.requestAnimationFrame !== "function") {
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      window.setTimeout((): void => callback(Date.now()), 16) as unknown as number;
    window.cancelAnimationFrame = (handle: number): void => window.clearTimeout(handle);
  }
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
    addListener: (): void => undefined,
    removeListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof scope.ResizeObserver === "undefined") {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
  const proto = HTMLElement.prototype as unknown as Proto;
  savedAnimate = proto.animate;
  savedRect = proto.getBoundingClientRect;
  // Every box is the viewport: enough for the flip to capture and slide.
  proto.getBoundingClientRect = (): DOMRect =>
    ({ x: 0, y: 0, left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844, toJSON: () => ({}) }) as DOMRect;
  proto.animate = function (): unknown {
    slides += 1;
    const animation = {
      onfinish: null as null | (() => void),
      oncancel: null as null | (() => void),
      cancel(): void {
        animation.oncancel?.();
      },
      finish(): void {
        animation.onfinish?.();
      },
    };
    return animation;
  };
});

afterAll((): void => {
  for (const [name, descriptor] of originals) {
    if (descriptor != null) Object.defineProperty(HTMLElement.prototype, name, descriptor);
  }
  const proto = HTMLElement.prototype as unknown as Proto;
  proto.animate = savedAnimate;
  proto.getBoundingClientRect = savedRect;
});

beforeEach((): void => {
  slides = 0;
});

afterEach((): void => {
  cleanup();
});

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const split = (id: string, axis: "horizontal" | "vertical", ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis,
  ratio,
  first,
  second,
});
// The site's home tree: at 390 × 844 the root folds, and the focus picks the open side.
const HOME: TilingLayoutNode = split(
  "home-root",
  "horizontal",
  0.26,
  split("home-intro-stack", "vertical", 0.675, leaf("intro"), leaf("discoverability")),
  split("home-features-rest", "horizontal", 0.365, leaf("features"), split("home-install-uses", "horizontal", 0.585, leaf("install"), leaf("usecases"))),
);
const TILES: TilingTile[] = ["intro", "discoverability", "features", "install", "usecases", "b1", "b2"].map(
  (id: string): TilingTile => ({ id, title: id }),
);
const FOLD: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: { width: 220, height: 200 } } };

const nextFrames = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 50));

/** The edge the root's spine sits on: "right" while the intro side is open, "left" while the features side is. */
function rootSpineEdge(): string | null {
  return document.querySelector('[data-hpt-fold-spine="home-root"]')?.getAttribute("data-hpt-spine-edge") ?? null;
}

/**
 * A host that holds the set and the focus and applies every report. With `focusOnArrival`, it focuses that pane from
 * its own layout effect in the commit that switches to A: after the switch, before the browser paints, which turns
 * the root fold.
 */
function Host({
  activeId,
  other,
  focus,
  focusOnArrival,
  arrivalEffect,
}: {
  activeId: string;
  other: TilingLayoutNode | null;
  focus: string;
  focusOnArrival?: string;
  arrivalEffect: "layout" | "passive";
}): React.ReactElement {
  const [focused, setFocused] = React.useState<string>(focus);
  const shownRef = React.useRef<string>(activeId);
  const onArrival = (): void => {
    if (shownRef.current !== activeId) {
      shownRef.current = activeId;
      // An explicit value, not a toggle: a doubled effect sets the same thing.
      if (activeId === "A" && focusOnArrival != null) setFocused(focusOnArrival);
    }
  };
  // The host changes its state in the switching commit, before paint: from a layout effect, or from a passive effect,
  // which runs after StrictMode's second run of the renderer's effects on mount.
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect -- the case under test: runs when the workspace changes, and sets state before paint
  React.useLayoutEffect((): void => (arrivalEffect === "layout" ? onArrival() : undefined), [activeId, focusOnArrival]);
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect -- the case under test: runs when the workspace changes, and sets state before paint
  React.useEffect((): void => (arrivalEffect === "passive" ? onArrival() : undefined), [activeId, focusOnArrival]);
  React.useEffect((): void => {
    // A later focus from outside (the control case): applied after the frame it was asked for.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the prop is the host's own later input
    setFocused(focus);
  }, [focus]);
  const set: TilingWorkspaceSet = {
    activeId,
    workspaces: [
      { id: "A", name: "A", layout: HOME },
      { id: "B", name: "B", layout: other },
    ],
  };
  return (
    <TilingRenderer
      workspaces={set}
      onWorkspacesChange={(): void => undefined}
      tiles={TILES}
      config={FOLD}
      interaction={{ dragRecovery: { enable: false }, customCursor: false }}
      focusedLeafId={focused}
      onFocusedLeafChange={(leafId: string): void => {
        setFocused(leafId);
      }}
    />
  );
}

const B: TilingLayoutNode = split("rb", "vertical", 0.5, leaf("b1"), leaf("b2"));

describe("a fold that turns before a switched-to workspace's first paint", (): void => {
  // When the host turns the fold: from its layout or passive effect in the switching commit, or in the next render,
  // still before the frame. Back from an empty workspace the renderer mounts again, and its first plan is drawn before
  // the viewport is measured, so a fold turned in the switching commit appears rather than turns: only the next render
  // shows a turn there. Under StrictMode that render comes after the second run of the renderer's effects on mount.
  type When = "layout effect" | "passive effect" | "next render";
  const cases: ReadonlyArray<{ strict: boolean; when: When }> = [
    { strict: false, when: "layout effect" },
    { strict: false, when: "passive effect" },
    { strict: false, when: "next render" },
    { strict: true, when: "next render" },
  ];
  for (const { strict, when } of cases) {
    const where: string = strict ? "under StrictMode, back from an empty workspace" : "back from another workspace";
    it(`${where}: a focus the host sets before the first frame (${when}) turns the fold without a slide; one frame later it slides`, async () => {
      const other: TilingLayoutNode | null = strict ? null : B;
      const arrivalEffect: "layout" | "passive" = when === "passive effect" ? "passive" : "layout";
      const tree = (activeId: string, focus: string, focusOnArrival?: string): React.ReactElement => {
        const host: React.ReactElement = (
          <Host activeId={activeId} other={other} focus={focus} focusOnArrival={focusOnArrival} arrivalEffect={arrivalEffect} />
        );
        return strict ? <React.StrictMode>{host}</React.StrictMode> : host;
      };
      const view = render(tree("A", "intro"));
      await act(async (): Promise<void> => nextFrames());
      expect(rootSpineEdge()).toBe("right");
      act((): void => {
        view.rerender(tree("B", "intro"));
      });
      await act(async (): Promise<void> => nextFrames());
      slides = 0;
      if (when === "next render") {
        act((): void => {
          view.rerender(tree("A", "intro"));
        });
        expect(rootSpineEdge()).toBe("right");
        // No timer has run: the frame has not come yet.
        act((): void => {
          view.rerender(tree("A", "features"));
        });
      } else {
        act((): void => {
          view.rerender(tree("A", "intro", "features"));
        });
      }
      // The fold turned to the features side before the first frame, and nothing slid.
      expect(rootSpineEdge()).toBe("left");
      expect(slides).toBe(0);
      await act(async (): Promise<void> => nextFrames());
      expect(slides).toBe(0);
      // The control: the same kind of turn a frame later slides.
      act((): void => {
        view.rerender(tree("A", "discoverability", "features"));
      });
      await act(async (): Promise<void> => nextFrames());
      expect(rootSpineEdge()).toBe("right");
      expect(slides).toBeGreaterThan(0);
    });
  }
});
