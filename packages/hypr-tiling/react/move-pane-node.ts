/**
 * The one function that moves a stable pane's node (its `display: contents` wrapper) to another parent: the pool's
 * relocations, a return to the pool, a slot seating its pane, and the rescue of a pane out of a container React is
 * about to delete.
 *
 * Where the browser has `moveBefore` (desktop Chrome and Edge 133+, Firefox 144+, Chrome for Android 158+, Firefox for
 * Android 161+; not Safari, and not any browser on iOS, which are all WebKit) and both the node and the new parent are
 * in the document, the node is moved without being removed: an iframe in it keeps its page, and keyboard focus inside
 * it stays. Elsewhere, or for a node already detached, it is removed and inserted: the browser restarts its iframes
 * and drops focus (the renderer puts focus back after the commit). This is feature detection, not an option: there is
 * one behaviour, and the browser decides how much a move keeps. A node that passes through a `display: none` parent
 * has its scroll offsets reset either way, which the scroll keeper writes back.
 *
 * Internal: no entry exports this module.
 */
import { isDevelopment } from "./development";

export type PaneMove = "kept" | "reinserted";

interface KeepingMove {
  moveBefore?: (node: Node, child: Node | null) => void;
}

/** Whether `parent` can move `node` without removing it: `moveBefore` exists and both are in one document. */
export function canKeepOnMove(parent: Element, node: Node): boolean {
  return (
    typeof (parent as KeepingMove).moveBefore === "function" &&
    parent.isConnected &&
    node.isConnected &&
    parent.ownerDocument === node.ownerDocument &&
    !node.contains(parent)
  );
}

let refusalReported: boolean = false;

/**
 * Move `node` into `parent` before `before` (or last, for `null`). Returns `"kept"` when the browser moved it without
 * removing it, `"reinserted"` when it was removed and inserted.
 */
export function movePaneNode(parent: Element, node: Node, before: Node | null): PaneMove {
  if (canKeepOnMove(parent, node)) {
    try {
      (parent as KeepingMove).moveBefore?.(node, before);
      return "kept";
    } catch (error) {
      // A refusal `canKeepOnMove` doesn't foresee (a shadow-root boundary, a node type the browser refuses). The pane
      // still moves, by an insert; in development it is said once, so a lost iframe or focus has a visible cause.
      if (isDevelopment() && !refusalReported) {
        refusalReported = true;
        // eslint-disable-next-line no-console -- a development warning when the browser refuses the keeping move
        console.warn("hypr-tiling: the browser refused to keep a pane's node on a move; it was inserted again instead.", error);
      }
    }
  }
  parent.insertBefore(node, before);
  return "reinserted";
}
