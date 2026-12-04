/**
 * The pane root of a leaf: the first element, in document order, that carries `data-leaf-id` equal to the leaf's id,
 * under the leaf's wrapper (`[data-hpt-leaf]`) or, for a reader that knows only the leaf id, in the renderer's root.
 * The first match is the outermost, so a header that also carries the attribute is never taken for the pane. Copies the
 * renderer draws for a moment (a workspace transition's snapshot, a fold flip's clone) and the hidden pane pool are
 * never a pane root. Every reader asks these functions: the drag source, the measure, the focus moves, the maximize
 * focus, the size pin, the measurement port and the development check of a custom pane's root.
 *
 * Any element can be the root; the attribute is the contract, not the tag. `TilingPaneRoot` renders one.
 *
 * Internal: no entry exports this module.
 */
import { FOLD_FLIP_CLONE_ATTR, WORKSPACE_TRANSITION_LAYER_ATTR } from "./dom-view-capture";

/** Where a match is a picture or a parked pane, not the drawn one. */
const NOT_A_PANE_ROOT: string = `[${WORKSPACE_TRANSITION_LAYER_ATTR}], [${FOLD_FLIP_CLONE_ATTR}], [data-hpt-pane-pool], [data-hpt-undrawn]`;

/**
 * `id` as a CSS string (the body of `"…"`). `CSS.escape` where the environment has it (jsdom does not), else a local
 * escape of what can end or break a double-quoted string: backslashes, quotes, line breaks and control characters.
 */
export function escapeAttributeValue(id: string): string {
  const css: { escape?: (value: string) => string } | undefined = (
    globalThis as unknown as { CSS?: { escape?: (value: string) => string } }
  ).CSS;
  if (typeof css?.escape === "function") {
    return css.escape(id);
  }
  let out: string = "";
  for (const char of id) {
    const code: number = char.codePointAt(0) ?? 0;
    if (char === "\\" || char === '"') {
      out += `\\${char}`;
    } else if (code < 0x20 || code === 0x7f) {
      out += `\\${code.toString(16)} `;
    } else {
      out += char;
    }
  }
  return out;
}

function leafSelector(leafId: string): string {
  return `[data-leaf-id="${escapeAttributeValue(leafId)}"]`;
}

function isDrawn(element: Element): boolean {
  return element.closest(NOT_A_PANE_ROOT) == null;
}

/** The pane root of `leafId` under one wrapper, or `null`. */
export function paneRootIn(wrapper: Element, leafId: string): HTMLElement | null {
  for (const element of Array.from(wrapper.querySelectorAll<HTMLElement>(leafSelector(leafId)))) {
    if (isDrawn(element)) {
      return element;
    }
  }
  return null;
}

/** The pane root of `leafId` anywhere in `scope` (the renderer's root or viewport), or `null`. */
export function findPaneRoot(scope: ParentNode | null | undefined, leafId: string): HTMLElement | null {
  if (scope == null) {
    return null;
  }
  for (const element of Array.from(scope.querySelectorAll<HTMLElement>(leafSelector(leafId)))) {
    if (isDrawn(element)) {
      return element;
    }
  }
  return null;
}

/**
 * Whether `pane` (a pane root, or `null`) can take document focus: it carries a `tabindex` (as `TilingPaneRoot` and
 * the default tile do), or is focusable by nature (a link, a button, a field). A root that is neither ignores
 * `focus()`, so a focus move to it changes nothing.
 */
export function isFocusablePane(pane: HTMLElement | null): boolean {
  if (pane == null || pane.matches(":disabled")) {
    return false;
  }
  return pane.hasAttribute("tabindex") || pane.tabIndex >= 0;
}

/**
 * The leaf whose drawn pane under `root` holds document focus (its pane root or anything inside it), or `null`: what
 * the command router compares a focus move against.
 */
export function paneOfDocumentFocus(root: HTMLElement | null): string | null {
  const active: Element | null = root?.ownerDocument.activeElement ?? null;
  if (root == null || active == null || !root.contains(active)) {
    return null;
  }
  const leafId: string | null = active.closest("[data-leaf-id]")?.getAttribute("data-leaf-id") ?? null;
  return leafId != null && findPaneRoot(root, leafId)?.contains(active) === true ? leafId : null;
}

/**
 * Whether `wrapper` holds something the host rendered: an element that is not the renderer's own (the motion frame,
 * the move affordance) and, in stable mode, a relocated pane host (`[data-hpt-pane]`) that has children. A stable slot
 * whose pane is not placed yet, or a pane that renders nothing, holds none.
 */
function holdsHostElement(wrapper: Element): boolean {
  for (const child of Array.from(wrapper.children)) {
    if (child.hasAttribute("data-hpt-leaf-frame") || child.hasAttribute("data-hpt-leaf-affordance")) {
      continue;
    }
    if (child.hasAttribute("data-hpt-pane")) {
      if (child.children.length > 0) {
        return true;
      }
      continue;
    }
    return true;
  }
  return false;
}

/** What the development check of custom pane roots keeps for one renderer mount. */
export interface PaneRootCheckState {
  /** Leaf ids already judged (found, or warned about): each is judged once per mount. */
  readonly judged: Set<string>;
  /** Leaves to look at again on the next frame, with the wrapper they were seen in. */
  readonly pending: Map<string, { readonly tileId: string; readonly wrapper: Element }>;
  frame: number | null;
}

export function createPaneRootCheckState(): PaneRootCheckState {
  return { judged: new Set<string>(), pending: new Map(), frame: null };
}

/**
 * Development only, from the renderer's commit walk: every drawn wrapper (by tile id) and the drawn leaf of each tile.
 * A pane whose root is there is fine. Any other (no host element yet, as a stable slot before its pane is placed, or a
 * root missing) is looked at again one frame later, when the pane's own commits are done: a root still missing under a
 * wrapper that holds a host element warns once for that leaf.
 */
export function reviewPaneRoots(
  state: PaneRootCheckState,
  wrappers: ReadonlyMap<string, Element>,
  leafOfTile: ReadonlyMap<string, string>,
): void {
  for (const [tileId, wrapper] of wrappers) {
    const leafId: string | undefined = leafOfTile.get(tileId);
    if (leafId == null || state.judged.has(leafId) || !isDrawn(wrapper)) {
      continue;
    }
    if (paneRootIn(wrapper, leafId) != null) {
      state.judged.add(leafId);
      state.pending.delete(leafId);
      continue;
    }
    state.pending.set(leafId, { tileId, wrapper });
  }
  if (state.pending.size > 0 && state.frame == null && typeof requestAnimationFrame === "function") {
    state.frame = requestAnimationFrame((): void => {
      state.frame = null;
      settlePaneRoots(state);
    });
  }
}

/** The frame after a review: warn for each pending leaf whose wrapper holds a host element and still no root. */
export function settlePaneRoots(state: PaneRootCheckState): void {
  for (const [leafId, { tileId, wrapper }] of state.pending) {
    if (!wrapper.isConnected || state.judged.has(leafId)) {
      continue;
    }
    if (paneRootIn(wrapper, leafId) != null) {
      state.judged.add(leafId);
      continue;
    }
    if (!holdsHostElement(wrapper)) {
      continue; // nothing rendered yet: the next commit's review looks again
    }
    state.judged.add(leafId);
    // eslint-disable-next-line no-console -- a development warning for a custom pane the renderer can't find
    console.warn(
      `[hypr-tiling] pane "${leafId}" (tile "${tileId}") has no element with data-leaf-id="${leafId}" under it: its drag, focus and size pins can't find it. Render its root with TilingPaneRoot (outside any Suspense boundary), or put data-leaf-id={leafId} and its handlers on the root element yourself.`,
    );
  }
  state.pending.clear();
}

/** Unmount: drop a frame still pending. */
export function disposePaneRootCheck(state: PaneRootCheckState): void {
  if (state.frame != null && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(state.frame);
  }
  state.frame = null;
  state.pending.clear();
}

/**
 * The pane root of `leafId` for an element inside that pane (the drag source: the header that was pressed): the root
 * under the wrapper that holds `target`, else the nearest ancestor with that id.
 */
export function paneRootFromElement(target: Element, leafId: string): HTMLElement | null {
  const wrapper: Element | null = target.closest("[data-hpt-leaf]");
  if (wrapper != null) {
    const root: HTMLElement | null = paneRootIn(wrapper, leafId);
    if (root != null) {
      return root;
    }
  }
  return target.closest<HTMLElement>(leafSelector(leafId));
}
