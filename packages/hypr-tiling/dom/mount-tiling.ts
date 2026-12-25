/**
 * A whole tiling on plain elements: `mountTiling(container, options)` draws the headless controller
 * (`../engine/headless/controller`) with no framework. The host fills each pane once, in `renderPane`; from then on the
 * pane's element is the same one through every split, swap, move, resize, fit and maximize.
 *
 * The container decides the size: give it a height. A drag marks where the pane would land (the look the React
 * renderer calls `"indicator"`), whatever `interaction.dragMode` says; a tab group shows its active member, with no tab
 * strip of its own; a rail of folded panes does not scroll.
 */
import { createBrowserClock, prefersReducedMotion } from "@n-uf/motion/browser";
import type { ClockPort } from "@n-uf/motion/clock";
import { createTilingFrameLoop, type TilingFrameLoop } from "../engine/frame-loop";
import { createTilingController } from "../engine/headless/controller";
import type { TilingController, TilingControllerInputs, TilingSnapshot, TilingViewPort } from "../engine/headless/types";
import type { TilingClientPoint, TilingCommand, TilingLayoutConfig, TilingThemeId, TilingTileAccent, TilingTileSpec } from "../engine/types";
import { createDomViewPort, type DomViewPort } from "./dom-view-port";
import { createPaneStage, type PaneStage, type RenderPane } from "./pane-stage";
import { bindStageInput } from "./stage-input";
import type { StyleRoot } from "./style-injector";
import { mountHyprTilingStyles } from "./theme-styles";

export interface TilingMountOptions extends Omit<TilingControllerInputs, "config"> {
  /** Fill a pane. Read once per mount; see {@link RenderPane}. */
  readonly renderPane: RenderPane;
  /** Gaps and sizes, over `{ gapPx: 6, minPaneSizePx: 96, handleSizePx: 4 }`. */
  readonly config?: Partial<TilingLayoutConfig>;
  /** Default `"neon-terminal"`. */
  readonly theme?: TilingThemeId;
  /** The accent of every pane whose tile names none. */
  readonly accent?: TilingTileAccent;
  /** `false`: the host loads the style sheet itself. Read once per mount. */
  readonly injectStyles?: boolean;
  /**
   * `false`: no title bar; `renderPane` gets the whole pane, and a drag starts on any element in it that carries
   * `data-hpt-drag-handle`. Read once per mount.
   */
  readonly paneHeader?: boolean;
  /** The clock every frame and timer comes from (default: the browser's). Read once per mount. */
  readonly clock?: ClockPort;
}

export interface TilingMount {
  /** The tiling's root, the container's child. */
  readonly element: HTMLElement;
  /** Change some options; the ones left out stay. No pane is filled again. */
  readonly update: (next: Partial<TilingMountOptions>) => void;
  /** Whether `command` would do something now. */
  readonly canRun: (command: TilingCommand) => boolean;
  /** Run `command`; the page is drawn when this returns, but for what glides. */
  readonly dispatch: (command: TilingCommand) => void;
  readonly getSnapshot: () => TilingSnapshot;
  /** Told after each change is drawn. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Take everything off the page and out of the clock. Calling it again does nothing. */
  readonly dispose: () => void;
}

const DEFAULT_CONFIG: TilingLayoutConfig = { gapPx: 6, minPaneSizePx: 96, handleSizePx: 4 };

/** The document or shadow root `container` is in: where its style sheet applies. */
function styleRootOf(container: HTMLElement): StyleRoot {
  const root: Node = container.getRootNode();
  return root.nodeType === 11 && "host" in root ? (root as ShadowRoot) : container.ownerDocument;
}

function tileIn(tiles: TilingControllerInputs["tiles"], tileId: string): TilingTileSpec | undefined {
  return "get" in tiles ? tiles.get(tileId) : tiles.find((tile: TilingTileSpec): boolean => tile.id === tileId);
}

/** Mount a tiling in `container`. */
export function mountTiling(container: HTMLElement, options: TilingMountOptions): TilingMount {
  const page: Document = container.ownerDocument;
  const win: (Window & typeof globalThis) | null = page.defaultView;
  let current: TilingMountOptions = options;
  let config: TilingLayoutConfig = { ...DEFAULT_CONFIG, ...options.config };
  let disposed: boolean = false;

  const root: HTMLElement = page.createElement("div");
  const viewport: HTMLElement = page.createElement("div");
  root.className = "hpt-root";
  root.style.boxSizing = "border-box";
  viewport.className = "hpt-viewport";
  viewport.setAttribute("data-hpt-viewport", "");

  const applyLook = (): void => {
    root.setAttribute("data-hpt-theme", current.theme ?? "neon-terminal");
    if (current.accent == null) root.removeAttribute("data-hpt-accent");
    else root.setAttribute("data-hpt-accent", current.accent);
  };
  applyLook();
  root.append(viewport);
  // The sheet first: the viewport is measured with it.
  const releaseStyles: () => void = mountHyprTilingStyles({ injectStyles: options.injectStyles, root: styleRootOf(container) });
  container.append(root);

  const view: DomViewPort = createDomViewPort(viewport);
  const loop: TilingFrameLoop = createTilingFrameLoop(options.clock ?? createBrowserClock({ host: win ?? window }));
  const { renderPane, config: _config, theme: _theme, accent: _accent, injectStyles: _inject, paneHeader = true, clock: _clock, ...given } = options;
  const controller: TilingController = createTilingController({ loop, inputs: { ...given, config } });
  const stage: PaneStage = createPaneStage({
    viewport,
    loop,
    paneHeader,
    renderPane,
    reducedMotion: prefersReducedMotion(win ?? window),
    tileOf: (tileId: string): TilingTileSpec | undefined => tileIn(current.tiles, tileId),
  });

  const port: TilingViewPort = {
    measure: () => view.measureContainer(),
    origin(): TilingClientPoint {
      const box = view.measureContainerRect();
      return { x: box?.left ?? 0, y: box?.top ?? 0 };
    },
    pixelRatio: (): number => win?.devicePixelRatio || 1,
    capturePointer: (pointerId: number): void => void view.pointerCapture.capture(pointerId),
    releasePointer: (pointerId: number): void => view.pointerCapture.release(pointerId),
    holdsPointer: (pointerId: number): boolean => view.pointerCapture.has(pointerId),
    focusedPane(): string | null {
      const at = stage.targetOf((root.getRootNode() as Document | ShadowRoot).activeElement ?? null);
      return at?.kind === "pane" ? at.id : null;
    },
    focusPane: stage.focusPane,
  };

  let drawing: boolean = false;
  const draw = (): void => {
    // A host that changes the tiling from inside `renderPane` is drawn by the loop it interrupted.
    if (disposed || drawing) return;
    let snapshot: TilingSnapshot;
    do {
      snapshot = controller.getSnapshot();
      drawing = true;
      try {
        stage.draw(snapshot, config.handleSizePx);
      } finally {
        drawing = false;
      }
    } while (!disposed && snapshot !== controller.getSnapshot());
    controller.committed(snapshot.revision);
  };

  controller.subscribe(draw);
  controller.attach(port);
  draw();
  view.onResize(controller.resized);
  bindStageInput(root, view, stage, controller);

  return {
    element: root,
    update(next: Partial<TilingMountOptions>): void {
      if (disposed) return;
      current = { ...current, ...next, layout: next.layout ?? current.layout, tiles: next.tiles ?? current.tiles };
      if (next.config !== undefined) config = { ...DEFAULT_CONFIG, ...next.config };
      applyLook();
      const { renderPane: _r, config: _c, theme: _t, accent: _a, injectStyles: _i, paneHeader: _p, clock: _k, ...inputs } = next;
      controller.setInputs(next.config === undefined ? inputs : { ...inputs, config });
      // Titles and accents are the stage's own reading of the tiles.
      draw();
    },
    canRun: controller.canRun,
    dispatch: controller.dispatch,
    getSnapshot: controller.getSnapshot,
    subscribe: controller.subscribe,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      view.dispose();
      controller.dispose();
      stage.dispose();
      loop.dispose();
      root.remove();
      releaseStyles();
    },
  };
}
