"use client";

import * as React from "react";
import { SWIPE_PAGES_ATTRIBUTE } from "@n-uf/motion/browser";
import type { TilingFold, TilingFoldPlan, TilingFoldSide } from "../engine/fold-plan";
import { captureViewClone, FOLD_FLIP_CLONE_ATTR } from "./dom-view-capture";

/**
 * The fold flip, drawn like a workspace switch: when a fold's open side changes (a tapped segment, a swipe, a focus
 * command), the pane that was open slides out toward the rail it folds into while the pane now open slides in beside
 * it, the two edge to edge, as one strip. After a swipe both start where the finger left them.
 *
 * The outgoing pane is gone from view once React commits (its side is hidden), so it is captured BEFORE the commit
 * (`getSnapshotBeforeUpdate`) as an inert clone, the same capture the workspace transition uses, and animated over
 * the section after it. Only the outermost fold that turned animates; folds nested in it turn inside the moving
 * strip. Nothing runs under reduced motion or without the Web Animations API.
 */

/** The full slide's length (ms); a swipe that already moved part of the way gets the remaining share of it. */
export const FOLD_FLIP_SLIDE_MS: number = 300;
/** The shortest slide (ms), however far the swipe went. */
const FOLD_FLIP_MIN_SLIDE_MS: number = 140;
export const FOLD_FLIP_SLIDE_EASING: string = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const OPEN_SIDE_SELECTOR: string = ':scope > [data-hpt-fold-side="open"]';

/** The fold attributes a clone must not carry (the swipe and focus code look them up; the swipe's own pages too). */
const FOLD_DATA_ATTRIBUTES: ReadonlyArray<string> = [
  SWIPE_PAGES_ATTRIBUTE,
  "data-hpt-fold-side",
  "data-hpt-fold-flip",
  "data-hpt-fold-split",
  "data-hpt-fold-spine",
  "data-hpt-fold-spine-leaf",
  "data-hpt-fold-rail",
  "data-hpt-folded",
];

/** Ends a clone's slide at once: removes it and gives its section its styles back. */
const settleClone: WeakMap<HTMLElement, () => void> = new WeakMap<HTMLElement, () => void>();

/** A section's own inline overflow / position while one or more clones slide in it. */
const heldSections: WeakMap<HTMLElement, { count: number; overflow: string; position: string }> = new WeakMap();

function holdSection(section: HTMLElement): void {
  const held = heldSections.get(section);
  if (held != null) {
    held.count += 1;
    return;
  }
  heldSections.set(section, { count: 1, overflow: section.style.overflow, position: section.style.position });
  section.style.overflow = "hidden";
  if (getComputedStyle(section).position === "static") section.style.position = "relative";
}

function releaseSection(section: HTMLElement): void {
  const held = heldSections.get(section);
  if (held == null) return;
  held.count -= 1;
  if (held.count > 0) return;
  heldSections.delete(section);
  section.style.overflow = held.overflow;
  section.style.position = held.position;
}

/** Ends every slide still running inside `root` (a flip on top of a flip starts from what is really there). */
function settleClonesWithin(root: HTMLElement): void {
  for (const clone of root.querySelectorAll<HTMLElement>(`[${FOLD_FLIP_CLONE_ATTR}]`)) {
    settleClone.get(clone)?.();
  }
}

function stripFoldAttributes(root: HTMLElement): void {
  for (const element of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
    for (const name of FOLD_DATA_ATTRIBUTES) element.removeAttribute(name);
  }
}

interface FoldFlipCaptureProps {
  readonly plan: TilingFoldPlan | null;
  /** The `<section>` a folded split renders into, by split id. */
  readonly sectionOf: (splitId: string) => HTMLElement | undefined;
  readonly reducedMotion: () => boolean;
  readonly children: React.ReactNode;
}

interface CapturedFlip {
  readonly fold: TilingFold;
  readonly section: HTMLElement;
  /** The side that was open (hidden after the commit), its follow transform still on it after a swipe */
  readonly outgoing: HTMLElement;
  readonly clone: HTMLElement;
  /** Where the outgoing side sat, relative to its section's border box */
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** How far a swipe had already moved it along the fold's axis (px), 0 for a tap */
  readonly followPx: number;
  /** Scroll offsets (top, left) inside the outgoing side, by document-order index, to restore on the clone */
  readonly scrolls: ReadonlyArray<readonly [number, number, number]>;
}

function openSides(plan: TilingFoldPlan | null): Map<string, TilingFoldSide> {
  const sides: Map<string, TilingFoldSide> = new Map<string, TilingFoldSide>();
  for (const fold of plan?.folds ?? []) sides.set(fold.splitId, fold.openSide);
  return sides;
}

/** The folds whose open side changed, leaving out any nested in another that changed. */
export function outermostFlippedFolds(
  previous: TilingFoldPlan | null,
  next: TilingFoldPlan | null,
): ReadonlyArray<TilingFold> {
  const before: Map<string, TilingFoldSide> = openSides(previous);
  const flipped: TilingFold[] = (next?.folds ?? []).filter((fold: TilingFold): boolean => {
    const side: TilingFoldSide | undefined = before.get(fold.splitId);
    return side != null && side !== fold.openSide;
  });
  const flippedIds: Set<string> = new Set<string>(flipped.map((fold: TilingFold): string => fold.splitId));
  const parentOf: Map<string, string | null> = new Map<string, string | null>(
    (next?.folds ?? []).map((fold: TilingFold): [string, string | null] => [fold.splitId, fold.parentSplitId]),
  );
  return flipped.filter((fold: TilingFold): boolean => {
    for (let parent: string | null = fold.parentSplitId; parent != null; parent = parentOf.get(parent) ?? null) {
      if (flippedIds.has(parent)) return false;
    }
    return true;
  });
}

function translateAlong(horizontal: boolean, px: number): string {
  return horizontal ? `translateX(${px}px)` : `translateY(${px}px)`;
}

/** A swipe's follow offset from the inline transform `use-fold-swipe` writes (`translateX(<n>px)`), else 0. */
function followOffsetPx(element: HTMLElement): number {
  const match: RegExpExecArray | null = /translate[XY]\((-?[\d.]+)px\)/.exec(element.style.transform);
  return match == null ? 0 : Number(match[1]);
}

function scrollOffsets(root: HTMLElement): Array<readonly [number, number, number]> {
  const offsets: Array<readonly [number, number, number]> = [];
  const all: HTMLElement[] = [root, ...root.querySelectorAll<HTMLElement>("*")];
  all.forEach((element: HTMLElement, index: number): void => {
    if (element.scrollTop !== 0 || element.scrollLeft !== 0) {
      offsets.push([index, element.scrollTop, element.scrollLeft]);
    }
  });
  return offsets;
}

function restoreScrollOffsets(root: HTMLElement, offsets: ReadonlyArray<readonly [number, number, number]>): void {
  if (offsets.length === 0) return;
  const all: HTMLElement[] = [root, ...root.querySelectorAll<HTMLElement>("*")];
  for (const [index, top, left] of offsets) {
    const element: HTMLElement | undefined = all[index];
    if (element != null) {
      element.scrollTop = top;
      element.scrollLeft = left;
    }
  }
}

export class FoldFlipCapture extends React.Component<FoldFlipCaptureProps> {
  getSnapshotBeforeUpdate(previous: FoldFlipCaptureProps): ReadonlyArray<CapturedFlip> | null {
    if (previous.plan === this.props.plan || this.props.reducedMotion()) return null;
    const captured: CapturedFlip[] = [];
    for (const fold of outermostFlippedFolds(previous.plan, this.props.plan)) {
      const section: HTMLElement | undefined = this.props.sectionOf(fold.splitId);
      const outgoing: Element | null = section?.querySelector(OPEN_SIDE_SELECTOR) ?? null;
      if (section == null || !(outgoing instanceof HTMLElement) || typeof outgoing.animate !== "function") continue;
      // A flip on top of a flip: end the slides still running here first.
      settleClonesWithin(section);
      const box: DOMRect = outgoing.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const sectionBox: DOMRect = section.getBoundingClientRect();
      const followPx: number = followOffsetPx(outgoing);
      const horizontal: boolean = fold.axis === "horizontal";
      const clone: HTMLElement = captureViewClone(outgoing).node;
      stripFoldAttributes(clone);
      captured.push({
        fold,
        section,
        outgoing,
        clone,
        // The box includes the follow transform; the clone carries it too, so place it where it sat untransformed.
        left: box.left - sectionBox.left - section.clientLeft - (horizontal ? followPx : 0),
        top: box.top - sectionBox.top - section.clientTop - (horizontal ? 0 : followPx),
        width: box.width,
        height: box.height,
        followPx,
        scrolls: scrollOffsets(outgoing),
      });
    }
    return captured.length === 0 ? null : captured;
  }

  componentDidUpdate(
    _previous: FoldFlipCaptureProps,
    _state: unknown,
    snapshot: ReadonlyArray<CapturedFlip> | null,
  ): void {
    for (const flip of snapshot ?? []) {
      // The swipe left its follow on the side now folded: clear it (the clone carries it).
      flip.outgoing.style.transform = "";
      const incoming: Element | null = flip.section.querySelector(OPEN_SIDE_SELECTOR);
      if (!(incoming instanceof HTMLElement) || typeof incoming.animate !== "function") continue;
      const horizontal: boolean = flip.fold.axis === "horizontal";
      // The new open side comes in from the edge its spine was on: from the far edge when the second side opened.
      const sign: number = flip.fold.openSide === "second" ? 1 : -1;
      const incomingBox: DOMRect = incoming.getBoundingClientRect();
      const incomingPx: number = horizontal ? incomingBox.width : incomingBox.height;
      const outgoingPx: number = horizontal ? flip.width : flip.height;
      if (incomingPx === 0) continue;
      const travelled: number = Math.min(1, Math.abs(flip.followPx) / Math.max(1, outgoingPx));
      const duration: number = Math.max(FOLD_FLIP_MIN_SLIDE_MS, FOLD_FLIP_SLIDE_MS * (1 - travelled));

      const { clone } = flip;
      clone.setAttribute(FOLD_FLIP_CLONE_ATTR, "");
      Object.assign(clone.style, {
        position: "absolute",
        left: `${flip.left}px`,
        top: `${flip.top}px`,
        width: `${flip.width}px`,
        height: `${flip.height}px`,
        margin: "0",
        pointerEvents: "none",
        zIndex: "1",
        display: "flex",
      });
      const section: HTMLElement = flip.section;
      // Clip the slide to the section; its own styles come back when the last
      // clone sliding in it is gone (two flips may overlap).
      holdSection(section);
      section.appendChild(clone);
      restoreScrollOffsets(clone, flip.scrolls);

      const outgoingTo: number = -sign * outgoingPx;
      const outAnimation: Animation = clone.animate(
        [{ transform: translateAlong(horizontal, flip.followPx) }, { transform: translateAlong(horizontal, outgoingTo) }],
        { duration, easing: FOLD_FLIP_SLIDE_EASING, fill: "forwards" },
      );
      // Edge to edge with the outgoing pane: it starts one pane-length past where that one stood.
      incoming.animate(
        [{ transform: translateAlong(horizontal, flip.followPx + sign * incomingPx) }, { transform: "none" }],
        { duration, easing: FOLD_FLIP_SLIDE_EASING },
      );
      let settled: boolean = false;
      const finish = (): void => {
        if (settled) return;
        settled = true;
        settleClone.delete(clone);
        clone.remove();
        releaseSection(section);
      };
      settleClone.set(clone, (): void => {
        finish();
        outAnimation.cancel();
      });
      outAnimation.onfinish = finish;
      outAnimation.oncancel = finish;
    }
  }

  render(): React.ReactNode {
    return this.props.children;
  }
}
