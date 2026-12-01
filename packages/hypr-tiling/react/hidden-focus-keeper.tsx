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
   * root before the commit's DOM work, or `null`. Read before the commit: a browser may move the focus of an element
   * it hides to the body before a layout effect runs.
   */
  readonly onCommit: (focusedBefore: Element | null) => void;
}

/**
 * Hands the renderer, after each commit, where keyboard focus was before it, so focus is never left inside a pane
 * the commit hid. Rendered last in the root: its `componentDidUpdate` runs after the pool's placements.
 */
export class HiddenFocusKeeper extends React.Component<HiddenFocusKeeperProps> {
  componentDidMount(): void {
    this.props.onCommit(null);
  }

  getSnapshotBeforeUpdate(): Element | null {
    const root: HTMLElement | null = this.props.rootRef.current;
    const active: Element | null = root?.ownerDocument.activeElement ?? null;
    return root != null && active != null && active !== root && root.contains(active) ? active : null;
  }

  componentDidUpdate(_previous: HiddenFocusKeeperProps, _state: unknown, focusedBefore: Element | null): void {
    this.props.onCommit(focusedBefore);
  }

  render(): null {
    return null;
  }
}
