"use client";

import * as React from "react";
import { SWIPE_PAGES_ATTRIBUTE } from "@n-uf/motion/browser";
import type { TilingFold, TilingFoldPlan, TilingFoldSide } from "../engine/fold-plan";
import { foldStripOffsets } from "../engine/fold-swipe";
import { captureViewClone, FOLD_FLIP_CLONE_ATTR } from "./dom-view-capture";
import { beginFoldTurn, holdSection, releaseSection } from "./fold-section-hold";
import { foldStripOf, foldStripsWithin, type FoldStrip } from "./fold-strip";

/**
 * The fold flip, drawn like a workspace switch: when a fold's open side changes (a tapped segment, a swipe, a focus
 * command), the pane that was open slides out toward the rail it folds into while the pane now open slides in beside
 * it, as one strip (`foldStripOffsets`).
 *
 * The outgoing pane is gone from view once React commits (its side is hidden), so it is captured BEFORE the commit
 * (`getSnapshotBeforeUpdate`) as an inert clone, the same capture the workspace transition uses, and drawn over the
 * section after it. Only the outermost fold that turned animates; folds nested in it turn inside the moving strip.
 *
 * - **A tap, a key or a focus command:** a 300 ms slide (Web Animations), none under reduced motion or without the
 *   API.
 * - **A swipe's commit:** the swipe's strip (`fold-strip.ts`) already draws both panes from its settle value; it is
 *   handed the clone and keeps drawing, from where the finger left it, until it rests. Under reduced motion it is
 *   handed no clone and ends at once, so the old pane never shows again. Only the strip of the fold that turned, to
 *   the side it predicted, is handed over; any other strip in the section stops.
 */

/** The full slide's length (ms). */
export const FOLD_FLIP_SLIDE_MS: number = 300;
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
  "data-hpt-fold-incoming",
];

/** Ends a clone's slide at once: removes it and gives its section its styles back. */
const settleClone: WeakMap<HTMLElement, () => void> = new WeakMap<HTMLElement, () => void>();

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
  /** The side that was open (hidden after the commit) */
  readonly outgoing: HTMLElement;
  /** Its capture; null for a swipe's commit under reduced motion (nothing to draw) */
  readonly clone: HTMLElement | null;
  /** Where the outgoing side sat untransformed, relative to its section's border box */
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** Scroll offsets (top, left) inside the outgoing side, by document-order index, to restore on the clone */
  readonly scrolls: ReadonlyArray<readonly [number, number, number]>;
  /** The swipe's strip this commit is handed to, or null for a tap, a key or a focus command */
  readonly strip: FoldStrip | null;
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

/**
 * The slide of a turn that starts at offset `followPx` (0 for a tap): where each pane starts and ends, from
 * `foldStripOffsets`, so a tap's slide and a swipe's strip draw the same strip.
 */
export function flipSlideFrames(
  followPx: number,
  sign: 1 | -1,
  incomingPx: number,
  outgoingPx: number,
): { outgoingFrom: number; outgoingTo: number; incomingFrom: number; incomingTo: number } {
  const start = foldStripOffsets(followPx, sign, incomingPx);
  return { outgoingFrom: start.outgoingPx, outgoingTo: -sign * outgoingPx, incomingFrom: start.incomingPx, incomingTo: 0 };
}

/** The strip a commit of `fold` is handed to: the one turning it, committing, to the side it now opens. */
export function stripTaking(section: HTMLElement, fold: TilingFold): FoldStrip | null {
  const strip: FoldStrip | undefined = foldStripOf(section);
  return strip != null && strip.splitId === fold.splitId && strip.phase === "committing" && strip.opens === fold.openSide
    ? strip
    : null;
}

function translateAlong(horizontal: boolean, px: number): string {
  return horizontal ? `translateX(${px}px)` : `translateY(${px}px)`;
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

/** Puts a captured clone over its section where the outgoing side stood; returns how to take it away again. */
function placeClone(flip: CapturedFlip, clone: HTMLElement): () => void {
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
  let removed: boolean = false;
  return (): void => {
    if (removed) return;
    removed = true;
    settleClone.delete(clone);
    clone.remove();
    releaseSection(section);
  };
}

export class FoldFlipCapture extends React.Component<FoldFlipCaptureProps> {
  getSnapshotBeforeUpdate(previous: FoldFlipCaptureProps): ReadonlyArray<CapturedFlip> | null {
    if (previous.plan === this.props.plan) return null;
    const reduced: boolean = this.props.reducedMotion();
    const captured: CapturedFlip[] = [];
    for (const fold of outermostFlippedFolds(previous.plan, this.props.plan)) {
      const section: HTMLElement | undefined = this.props.sectionOf(fold.splitId);
      const outgoing: Element | null = section?.querySelector(OPEN_SIDE_SELECTOR) ?? null;
      if (section == null || !(outgoing instanceof HTMLElement)) continue;
      const strip: FoldStrip | null = stripTaking(section, fold);
      // Any other strip turning in here (another fold's, or one not committing this turn) stops.
      for (const other of foldStripsWithin(section)) if (other !== strip) other.abort();
      if (strip == null && (reduced || typeof outgoing.animate !== "function")) continue;
      // A flip on top of a flip: end the slides still running here first.
      settleClonesWithin(section);
      const box: DOMRect = outgoing.getBoundingClientRect();
      if (strip == null && (box.width === 0 || box.height === 0)) continue;
      const sectionBox: DOMRect = section.getBoundingClientRect();
      // The swipe draws the open side at the strip's offset: the clone stands where it is untransformed.
      const followPx: number = strip?.offset ?? 0;
      const horizontal: boolean = fold.axis === "horizontal";
      const clone: HTMLElement | null = strip != null && reduced ? null : captureViewClone(outgoing).node;
      if (clone != null) stripFoldAttributes(clone);
      captured.push({
        fold,
        section,
        outgoing,
        clone,
        left: box.left - sectionBox.left - section.clientLeft - (horizontal ? followPx : 0),
        top: box.top - sectionBox.top - section.clientTop - (horizontal ? 0 : followPx),
        width: box.width,
        height: box.height,
        scrolls: scrollOffsets(outgoing),
        strip,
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
      if (flip.strip != null) {
        const clone: HTMLElement | null = flip.clone;
        const remove: () => void = clone == null ? (): void => undefined : placeClone(flip, clone);
        const strip: FoldStrip = flip.strip;
        if (clone != null) settleClone.set(clone, (): void => strip.settleNow());
        if (!strip.adopt(clone, remove)) remove();
        continue;
      }
      const incoming: Element | null = flip.section.querySelector(OPEN_SIDE_SELECTOR);
      if (flip.clone == null || !(incoming instanceof HTMLElement) || typeof incoming.animate !== "function") continue;
      const horizontal: boolean = flip.fold.axis === "horizontal";
      // The new open side comes in from the edge its spine was on: from the far edge when the second side opened.
      const sign: 1 | -1 = flip.fold.openSide === "second" ? 1 : -1;
      const incomingBox: DOMRect = incoming.getBoundingClientRect();
      const incomingPx: number = horizontal ? incomingBox.width : incomingBox.height;
      const outgoingPx: number = horizontal ? flip.width : flip.height;
      if (incomingPx === 0) continue;
      const frames = flipSlideFrames(0, sign, incomingPx, outgoingPx);
      const remove: () => void = placeClone(flip, flip.clone);
      const endTurn: () => void = beginFoldTurn(flip.section);
      const outAnimation: Animation = flip.clone.animate(
        [{ transform: translateAlong(horizontal, frames.outgoingFrom) }, { transform: translateAlong(horizontal, frames.outgoingTo) }],
        { duration: FOLD_FLIP_SLIDE_MS, easing: FOLD_FLIP_SLIDE_EASING, fill: "forwards" },
      );
      // Edge to edge with the outgoing pane: it starts one pane-length past where that one stood.
      incoming.animate(
        [{ transform: translateAlong(horizontal, frames.incomingFrom) }, { transform: "none" }],
        { duration: FOLD_FLIP_SLIDE_MS, easing: FOLD_FLIP_SLIDE_EASING },
      );
      const finish = (): void => {
        remove();
        endTurn();
      };
      settleClone.set(flip.clone, (): void => {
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
