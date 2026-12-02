"use client";

import * as React from "react";

/**
 * Where a pane is mounted but not visible: a place the frame doesn't draw (behind a maximized pane, a group's
 * inactive tab), a fold's folded side, the stable pane pool.
 */
export const HIDDEN_PANE_PLACE_SELECTOR: string =
  '[data-hpt-undrawn], [data-hpt-fold-side="folded"], [data-hpt-pane-pool]';

interface HiddenFocusKeeperProps {
  /** The renderer's root. */
  readonly rootRef: React.RefObject<HTMLElement | null>;
  /**
   * Called after every commit (and once after mount, with `null`), with the element that had keyboard focus inside the
   * root before the commit's DOM work, or `null`, and whether this commit moved it: whether it, or any element between
   * it and the root, has another parent now (the renderer moved its pane, or React moved an ancestor). Read before the
   * commit: a browser may move the focus of an element it hides to the body before a layout effect runs.
   *
   * The renderer's own keyed places never make React move an element that holds a pane: a master-stack slot that
   * changes order gets a new element, and the pane moves there through the move function, which changes its parent
   * (counted). A reorder of keyed siblings elsewhere (inside a pane) keeps the parent and is not counted: React puts
   * focus back itself after its own DOM work, before any layout effect. A sibling inserted or removed beside an
   * ancestor is not a move either, so a pane that blurs itself in such a commit stays blurred.
   */
  readonly onCommit: (focusedBefore: Element | null, moved: boolean) => void;
}

interface FocusSnapshot {
  readonly element: Element;
  /** The element and each ancestor up to the root, with the parent each had before the commit. */
  readonly chain: ReadonlyArray<readonly [Node, Node | null]>;
}

/**
 * Hands the renderer, after each commit, where keyboard focus was before it, so focus is never left inside a pane
 * the commit hid, and a move that dropped it can put it back. Rendered last in the root: its `componentDidUpdate`
 * runs after the pool's placements.
 */
export class HiddenFocusKeeper extends React.Component<HiddenFocusKeeperProps> {
  componentDidMount(): void {
    this.props.onCommit(null, false);
  }

  getSnapshotBeforeUpdate(): FocusSnapshot | null {
    const root: HTMLElement | null = this.props.rootRef.current;
    const active: Element | null = root?.ownerDocument.activeElement ?? null;
    if (root == null || active == null || active === root || !root.contains(active)) {
      return null;
    }
    const chain: Array<readonly [Node, Node | null]> = [];
    for (let at: Node | null = active; at != null && at !== root; at = at.parentNode) {
      chain.push([at, at.parentNode]);
    }
    return { element: active, chain };
  }

  componentDidUpdate(_previous: HiddenFocusKeeperProps, _state: unknown, snapshot: FocusSnapshot | null): void {
    const moved: boolean =
      snapshot != null && snapshot.chain.some(([node, parent]): boolean => node.parentNode !== parent);
    this.props.onCommit(snapshot?.element ?? null, moved);
  }

  render(): null {
    return null;
  }
}
