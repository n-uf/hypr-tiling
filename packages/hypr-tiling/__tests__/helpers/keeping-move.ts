/**
 * A stand-in for the browser's keeping move (`Element.prototype.moveBefore`, Chromium 133+, Firefox 144+), which jsdom
 * lacks. Like the browser, it throws a `HierarchyRequestError` unless the node and the new parent are both connected
 * (or both not) in one document; otherwise it moves the node, keeping focus inside it. It records each move it made, and every plain
 * `insertBefore` / `appendChild` / `removeChild` that took a watched node outside it, so a test can tell a kept move from
 * one where the node was removed and inserted (which, in a browser, reloads its iframes and drops focus).
 */

export interface KeepingMoveRecorder {
  /** Watched nodes moved by the keeping move. */
  readonly kept: Node[];
  /** Plain DOM ops that took a watched node (itself, or an element holding it) outside the keeping move. */
  readonly plain: Array<{ op: string; node: Node }>;
  /** Watch these nodes (pane wrappers): ops that carry them are recorded. */
  watch(nodes: Iterable<Node>): void;
  uninstall(): void;
}

export function installKeepingMove(): KeepingMoveRecorder {
  const watched: Set<Node> = new Set<Node>();
  const kept: Node[] = [];
  const plain: Array<{ op: string; node: Node }> = [];
  /* eslint-disable @typescript-eslint/unbound-method -- the originals, called back with their own `this` */
  const insertBefore = Node.prototype.insertBefore;
  const appendChild = Node.prototype.appendChild;
  const removeChild = Node.prototype.removeChild;
  /* eslint-enable @typescript-eslint/unbound-method */
  const proto = Element.prototype as unknown as { moveBefore?: (node: Node, child: Node | null) => void };
  const hadMoveBefore: boolean = Object.prototype.hasOwnProperty.call(proto, "moveBefore");
  const previousMoveBefore = proto.moveBefore;
  let inKeepingMove: boolean = false;
  const carries = (node: Node): Node | null => {
    for (const target of watched) {
      if (node === target || node.contains(target)) return target;
    }
    return null;
  };
  const note = (op: string, node: Node): void => {
    if (inKeepingMove) return;
    const target: Node | null = carries(node);
    if (target != null) plain.push({ op, node: target });
  };
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, child: Node | null): T {
    note("insertBefore", node);
    return insertBefore.call(this, node, child) as T;
  };
  Node.prototype.appendChild = function <T extends Node>(this: Node, node: T): T {
    note("appendChild", node);
    return appendChild.call(this, node) as T;
  };
  Node.prototype.removeChild = function <T extends Node>(this: Node, node: T): T {
    note("removeChild", node);
    return removeChild.call(this, node) as T;
  };
  proto.moveBefore = function (this: Element, node: Node, child: Node | null): void {
    if (this.isConnected !== node.isConnected || this.ownerDocument !== node.ownerDocument) {
      throw new DOMException("the node and the new parent are not both connected", "HierarchyRequestError");
    }
    // jsdom drops focus when it removes and inserts; the browser's keeping move doesn't, so focus inside the node is
    // put back here, as if it had never left.
    const active: Element | null = node.ownerDocument?.activeElement ?? null;
    inKeepingMove = true;
    try {
      insertBefore.call(this, node, child);
    } finally {
      inKeepingMove = false;
    }
    if (active instanceof HTMLElement && node.contains(active) && node.ownerDocument?.activeElement !== active) {
      active.focus({ preventScroll: true });
    }
    const target: Node | null = carries(node);
    if (target != null) kept.push(target);
  };
  return {
    kept,
    plain,
    watch(nodes: Iterable<Node>): void {
      for (const node of nodes) watched.add(node);
    },
    uninstall(): void {
      Node.prototype.insertBefore = insertBefore;
      Node.prototype.appendChild = appendChild;
      Node.prototype.removeChild = removeChild;
      if (hadMoveBefore) proto.moveBefore = previousMoveBefore;
      else delete proto.moveBefore;
    },
  };
}
