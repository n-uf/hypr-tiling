/**
 * Frozen viewport capture for the workspace-switch transition stage.
 *
 * `cloneNode(true)` does not copy `<canvas>` bitmaps and would leave
 * duplicate `id` / hit-test `data-*` attributes that the live incoming tree
 * still owns. This module clones, copies canvases, and strips identity so
 * the overlay is inert. Lives in `react/` — `engine/**` stays React- and
 * DOM-free.
 */

/**
 * Pixel-area budget for a single canvas copy (`width * height`). Above this
 * the capture is marked `degraded` so the caller falls back from `"slide"`
 * to `"fade"` (a 16 megapixel bitmap is too large to snapshot synchronously).
 */
export const VIEW_CAPTURE_CANVAS_PIXEL_BUDGET: number = 16_000_000;

/**
 * Renderer pane / leaf / drag attributes used for hit-testing and
 * measurement (`[data-leaf-id]`, `[data-hpt-pane]`, the lifted pane, …).
 * Stripped from the clone so `querySelector` / pointer hit-tests on the
 * live viewport never resolve into the overlay.
 */
export const HIT_TEST_DATA_ATTRIBUTES: ReadonlyArray<string> = [
  "data-leaf-id",
  // Leaf motion collects `[data-hpt-leaf]` wrappers under the viewport; a
  // clone's wrappers must not register as panes.
  "data-hpt-leaf",
  "data-hpt-leaf-raised",
  "data-hpt-lifted",
  "data-hpt-drop-indicator",
  "data-drag-held-slot",
  "data-drag-held-slot-leaf",
  "data-hpt-pane",
  "data-hpt-pane-pool",
  "data-hpt-pane-slot",
  "data-hpt-resize-cursor",
  "data-drag-source-pane",
  "data-drop-target-pane",
  "data-drag-cursor",
  "data-drag-cursor-kind",
];

/**
 * Overlay the transition stage mounts inside the viewport. Removed from a
 * clone so a mid-flight second `begin` captures the live view, not the
 * previous overlay (which would recurse).
 */
export const WORKSPACE_TRANSITION_LAYER_ATTR = "data-hpt-workspace-transition-layer" as const;

/**
 * A fold flip's outgoing clone while it slides (`fold-flip-capture.tsx`).
 * Removed from a clone too: a capture mid-slide would otherwise freeze it as
 * a ghost (a cloned node doesn't carry its animation).
 */
export const FOLD_FLIP_CLONE_ATTR = "data-hpt-fold-flip-clone" as const;

/**
 * Marker written onto the captured clone root so tests and the stage can
 * find it. Not a hit-test attribute.
 */
export const WORKSPACE_TRANSITION_CLONE_ATTR = "data-hpt-workspace-transition-clone" as const;

/** Result of {@link captureViewClone}. */
export interface CapturedViewClone {
  /** Inert clone of `root` (ids / hit-test attrs stripped; canvases copied). */
  readonly node: HTMLElement;
  /**
   * `true` when a canvas bitmap could not be copied (tainted `drawImage`,
   * `getContext("2d")` missing, canvas over {@link VIEW_CAPTURE_CANVAS_PIXEL_BUDGET},
   * or source/clone canvas counts differ). Caller should resolve `"slide"`
   * to `"fade"`.
   */
  readonly degraded: boolean;
}

interface InertAssignable {
  inert: boolean;
}

function stripElementIdentity(el: Element): void {
  el.removeAttribute("id");
  for (const name of HIT_TEST_DATA_ATTRIBUTES) {
    el.removeAttribute(name);
  }
}

/**
 * Strip `id` and renderer hit-test `data-*` attributes from `root` and every
 * descendant so the clone cannot steal `getElementById` / `[data-leaf-id]`
 * queries from the live incoming tree.
 */
export function stripCloneIdentity(root: HTMLElement): void {
  stripElementIdentity(root);
  const descendants: NodeListOf<Element> = root.querySelectorAll("*");
  for (let i: number = 0; i < descendants.length; i += 1) {
    stripElementIdentity(descendants[i]);
  }
}

/**
 * Drop any existing transition overlay from `root` so a capture of the
 * viewport (which contains the stage) does not recurse into the previous
 * clone.
 */
export function removeTransitionLayers(root: HTMLElement): void {
  const layers: NodeListOf<Element> = root.querySelectorAll(
    `[${WORKSPACE_TRANSITION_LAYER_ATTR}], [${FOLD_FLIP_CLONE_ATTR}], [${WORKSPACE_TRANSITION_CARD_ATTR}], [${WORKSPACE_TRANSITION_LABEL_ATTR}], [${WORKSPACE_TRANSITION_END_ATTR}], [${WORKSPACE_TRANSITION_VIEWPORT_ATTR}]`,
  );
  for (let i: number = 0; i < layers.length; i += 1) {
    layers[i].remove();
  }
  // A capture taken mid-flight shows the live tree where it rests, not where a transition had moved or hidden it. A
  // page stage captures its live layer itself, so the root counts too.
  const incomings: HTMLElement[] = [...root.querySelectorAll<HTMLElement>("[data-hpt-workspace-transition-incoming]")];
  if (root.matches("[data-hpt-workspace-transition-incoming]")) {
    incomings.push(root);
  }
  for (const incoming of incomings) {
    for (const name of [
      "transform",
      "transform-origin",
      "visibility",
      "outline",
      "outline-offset",
      "border-radius",
      "will-change",
    ]) {
      incoming.style.removeProperty(name);
    }
  }
}

/** The attribute on the incoming slot's card (what a held swipe shows instead of the workspace's panes). */
export const WORKSPACE_TRANSITION_CARD_ATTR = "data-hpt-workspace-card" as const;
/** The attribute on the shaded band between the two pages (`between: "gap"` / `"label"`), with the name pill. */
export const WORKSPACE_TRANSITION_LABEL_ATTR = "data-hpt-workspace-between" as const;
/** The attribute on the end cue's area (`ends: "hatch"` / `"wall"`). */
export const WORKSPACE_TRANSITION_END_ATTR = "data-hpt-workspace-end" as const;
/**
 * The attribute on a page stage's fixed viewport layer (it holds the frame the cues are drawn in while a swipe is in
 * flight). Never part of a capture.
 */
export const WORKSPACE_TRANSITION_VIEWPORT_ATTR = "data-hpt-workspace-transition-viewport" as const;
/** The attribute on the frame inside it: the part of the page on screen, clipping the cues. */
export const WORKSPACE_TRANSITION_FRAME_ATTR = "data-hpt-workspace-transition-frame" as const;

/**
 * The panes a picture of the view never shows: places the frame does not draw
 * (behind a maximized pane, a group's inactive tab) and the stable pane pool.
 * They stay mounted while hidden; a capture leaves them out, so no canvas is
 * copied and no iframe is cloned for them.
 */
export const HIDDEN_PANES_SELECTOR: string = "[data-hpt-undrawn], [data-hpt-pane-pool]";

/** Remove the hidden panes ({@link HIDDEN_PANES_SELECTOR}) from a clone, before it is inserted anywhere. */
export function removeHiddenPanes(root: HTMLElement): void {
  for (const hidden of Array.from(root.querySelectorAll(HIDDEN_PANES_SELECTOR))) {
    hidden.remove();
  }
}

/**
 * Canvases under `root` that are not inside a transition overlay. A
 * mid-flight second `begin` captures the live view; pairing must ignore
 * bitmaps that belong to the outgoing clone already in the overlay.
 */
export function liveCanvases(root: HTMLElement): HTMLCanvasElement[] {
  const all: NodeListOf<HTMLCanvasElement> = root.querySelectorAll("canvas");
  const live: HTMLCanvasElement[] = [];
  for (let i: number = 0; i < all.length; i += 1) {
    // Same exclusions as `removeTransitionLayers` and `removeHiddenPanes`, so source and clone counts match.
    if (
      all[i].closest(
        `[${WORKSPACE_TRANSITION_LAYER_ATTR}], [${FOLD_FLIP_CLONE_ATTR}], [${WORKSPACE_TRANSITION_VIEWPORT_ATTR}], ${HIDDEN_PANES_SELECTOR}`,
      ) == null
    ) {
      live.push(all[i]);
    }
  }
  return live;
}

/**
 * Copy each source `<canvas>` bitmap onto the matching clone canvas
 * (`getContext("2d").drawImage(source, 0, 0)` at the source intrinsic
 * size). Returns `true` when any canvas could not be copied.
 */
export function copyCanvasBitmaps(
  sourceRoot: HTMLElement,
  cloneRoot: HTMLElement,
  pixelBudget: number = VIEW_CAPTURE_CANVAS_PIXEL_BUDGET,
): boolean {
  const sources: HTMLCanvasElement[] = liveCanvases(sourceRoot);
  const clones: HTMLCanvasElement[] = liveCanvases(cloneRoot);
  if (sources.length !== clones.length) {
    return true;
  }
  let degraded: boolean = false;
  for (let i: number = 0; i < sources.length; i += 1) {
    const source: HTMLCanvasElement = sources[i];
    const clone: HTMLCanvasElement = clones[i];
    const width: number = source.width;
    const height: number = source.height;
    if (width * height > pixelBudget) {
      degraded = true;
      continue;
    }
    clone.width = width;
    clone.height = height;
    try {
      const ctx: CanvasRenderingContext2D | null = clone.getContext("2d");
      if (ctx == null) {
        degraded = true;
        continue;
      }
      ctx.drawImage(source, 0, 0);
    } catch {
      degraded = true;
    }
  }
  return degraded;
}

function markCloneInert(node: HTMLElement): void {
  node.style.pointerEvents = "none";
  node.setAttribute("aria-hidden", "true");
  const inertTarget: HTMLElement & Partial<InertAssignable> = node;
  if ("inert" in inertTarget) {
    inertTarget.inert = true;
  } else {
    node.setAttribute("inert", "");
  }
  node.setAttribute(WORKSPACE_TRANSITION_CLONE_ATTR, "");
}

function emptyDegradedClone(): CapturedViewClone {
  const node: HTMLElement = document.createElement("div");
  markCloneInert(node);
  return { node, degraded: true };
}

/**
 * Freeze `root` (typically the set-mode viewport) as an inert overlay clone.
 *
 * Steps: `cloneNode(true)` → drop existing transition layers → copy canvas
 * bitmaps → strip `id` + hit-test `data-*` → `pointer-events: none`,
 * `aria-hidden`, `inert`. A failed / oversized canvas sets `degraded`.
 */
export function captureViewClone(root: HTMLElement): CapturedViewClone {
  const cloned: Node = root.cloneNode(true);
  if (!(cloned instanceof HTMLElement)) {
    return emptyDegradedClone();
  }
  removeTransitionLayers(cloned);
  removeHiddenPanes(cloned);
  const degraded: boolean = copyCanvasBitmaps(root, cloned);
  stripCloneIdentity(cloned);
  markCloneInert(cloned);
  return { node: cloned, degraded };
}
