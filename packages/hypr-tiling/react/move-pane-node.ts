/**
 * The one function that moves a stable pane's node (its `display: contents` wrapper) to another parent: the pool's
 * relocations, a return to the pool, and the rescue of a pane out of a container React is about to delete.
 *
 * Where the browser has `moveBefore` (Chromium 133+, Firefox 144+; not Safari) and both the node and the new parent
 * are in the same document, the node is moved without being removed: an iframe in it keeps its page, and keyboard
 * focus inside it stays. Elsewhere, or for a node already detached (React removed its container first), it is
 * removed and inserted: the browser restarts its iframes and drops focus. Either way the browser resets the scroll
 * offsets of a node that passes through a `display: none` parent, which the scroll keeper writes back.
 *
 * Internal: no entry exports this module.
 */

export type PaneMove = "kept" | "reinserted";

interface KeepingMove {
  moveBefore?: (node: Node, child: Node | null) => void;
}

/** Whether `parent` can move `node` without removing it: `moveBefore` exists and both are in one document. */
export function canKeepOnMove(parent: Node, node: Node): boolean {
  return (
    typeof (parent as KeepingMove).moveBefore === "function" &&
    parent.isConnected &&
    node.isConnected &&
    parent.ownerDocument === node.ownerDocument &&
    !node.contains(parent)
  );
}

/**
 * Move `node` into `parent` before `before` (or last, for `null`). Returns `"kept"` when the browser moved it without
 * removing it, `"reinserted"` when it was removed and inserted.
 */
export function movePaneNode(parent: Node, node: Node, before: Node | null): PaneMove {
  if (canKeepOnMove(parent, node)) {
    try {
      (parent as KeepingMove).moveBefore?.(node, before);
      return "kept";
    } catch {
      // A state `canKeepOnMove` can't see (a shadow-root boundary, a node type the browser refuses): insert instead.
    }
  }
  parent.insertBefore(node, before);
  return "reinserted";
}

/**
 * The pane wrappers (`[paneAttribute]`) inside `container`, outermost only: a pane of a renderer nested inside one of
 * them moves with it and is left out.
 */
export function panesWithin(container: Element, paneAttribute: string): Element[] {
  return Array.from(container.querySelectorAll(`[${paneAttribute}]`)).filter((pane: Element): boolean => {
    const outer: Element | null = pane.parentElement?.closest(`[${paneAttribute}]`) ?? null;
    return outer == null || !container.contains(outer);
  });
}
