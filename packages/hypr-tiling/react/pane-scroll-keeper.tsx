"use client";

import * as React from "react";
import { createPaneScrollMemory, type PaneScrollCapture, type PaneScrollMemory } from "./scroll-offsets";

/** The attribute the stable pool's pane wrapper carries (its tile id). */
export const STABLE_PANE_ATTRIBUTE: string = "data-hpt-pane";
/** The attribute of the hidden pool a pane is parked in. */
export const STABLE_PANE_POOL_ATTRIBUTE: string = "data-hpt-pane-pool";

const isParkedInPool = (element: Element): boolean => element.closest(`[${STABLE_PANE_POOL_ATTRIBUTE}]`) != null;

/**
 * An element, of any window. `instanceof Element` is false for an element of another window's document (a renderer
 * drawn into an iframe or a popup while this code runs in the opener), so the node type is read instead.
 */
const isElementNode = (target: EventTarget | null): target is Element => (target as Node | null)?.nodeType === 1;

interface PaneScrollKeeperProps {
  /** The renderer's root: one delegated `scroll` listener there hears every pane's scrollers. */
  readonly rootRef: React.RefObject<HTMLElement | null>;
  /**
   * What the renderer committed that can move panes (the displayed tree, the fold plan, the maximized leaf, the lifted
   * subject…). Compared with the previous commit's, by identity; a change lets every pane be checked for a reset.
   */
  readonly moveKey: ReadonlyArray<unknown>;
  /** Pane wrappers the pool relocated in this commit (filled by the pool's layout effects, cleared here). */
  readonly relocatedRef: React.RefObject<Set<Element>>;
}

interface Snapshot {
  readonly capture: PaneScrollCapture;
  readonly keyChanged: boolean;
}

function sameKey(a: ReadonlyArray<unknown>, b: ReadonlyArray<unknown>): boolean {
  return a.length === b.length && a.every((value: unknown, index: number): boolean => Object.is(value, b[index]));
}

/**
 * Keeps the scroll offsets of stable panes through the moves of a commit. The browser resets the offset of a node
 * that is removed and inserted again, and of one that passes through the `display: none` pool even when it keeps the
 * move (`moveBefore`). Most of a pane's moves pass through the pool: whenever the slot that held it goes or shows
 * another tile, the pane is taken out into the pool first and seated again in the same commit. A stable pane's node is
 * moved between slots, into the lifted layer and into the pool; React may also delete the container that holds it,
 * or move a keyed ancestor.
 *
 * Rendered after the pool, so in each commit:
 * - `getSnapshotBeforeUpdate` reads the pane scrollers' live offsets before any DOM work of the commit (every
 *   container still holds its pane);
 * - `componentDidUpdate` runs after the pool's relocation effects and the panes' own layout effects, and writes back,
 *   before paint, the offsets the browser reset (`PaneScrollMemory.restore`).
 */
export class PaneScrollKeeper extends React.Component<PaneScrollKeeperProps> {
  private readonly memory: PaneScrollMemory = createPaneScrollMemory({ isParked: isParkedInPool });
  private listeningOn: Document | null = null;

  private readonly onScroll = (event: Event): void => {
    const target: EventTarget | null = event.target;
    const root: HTMLElement | null = this.props.rootRef.current;
    if (
      isElementNode(target) &&
      root != null &&
      root.contains(target) &&
      target.closest(`[${STABLE_PANE_ATTRIBUTE}]`) != null
    ) {
      this.memory.noteScroll(target);
    }
  };

  /**
   * One capture listener on the document (`scroll` doesn't bubble, capture reaches every scroller). The document, not
   * the root: this mounts before the root element's ref is attached, and a scroll before the first update must count.
   * The root's own document is known only from the first update: until then this listens on the global `document`, so
   * in a renderer drawn into another window's document (an iframe, a popup) a scroll made before its first update is
   * not heard.
   */
  private listen(): void {
    const doc: Document | null =
      this.props.rootRef.current?.ownerDocument ?? (typeof document === "undefined" ? null : document);
    if (doc === this.listeningOn) return;
    this.listeningOn?.removeEventListener("scroll", this.onScroll, { capture: true });
    doc?.addEventListener("scroll", this.onScroll, { capture: true, passive: true });
    this.listeningOn = doc;
  }

  componentDidMount(): void {
    this.listen();
    // The pool's first placements; nothing to keep yet.
    this.props.relocatedRef.current.clear();
  }

  getSnapshotBeforeUpdate(previous: PaneScrollKeeperProps): Snapshot {
    // Relocations recorded before this commit (a commit of a pane host alone) are not this commit's.
    this.props.relocatedRef.current.clear();
    return { capture: this.memory.capture(), keyChanged: !sameKey(previous.moveKey, this.props.moveKey) };
  }

  componentDidUpdate(_previous: PaneScrollKeeperProps, _state: unknown, snapshot: Snapshot): void {
    this.listen();
    const relocated: Set<Element> = this.props.relocatedRef.current;
    this.memory.restore(
      snapshot.capture,
      snapshot.keyChanged
        ? (): boolean => true
        : (element: Element): boolean => {
            for (const wrapper of relocated) if (wrapper.contains(element)) return true;
            return false;
          },
    );
    relocated.clear();
  }

  componentWillUnmount(): void {
    this.listeningOn?.removeEventListener("scroll", this.onScroll, { capture: true });
    this.listeningOn = null;
  }

  render(): null {
    return null;
  }
}
