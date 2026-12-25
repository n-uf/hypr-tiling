"use client";

import * as React from "react";

import type { TilingSwipeBetweenFrame } from "../../engine/swipe-cues";
import { styleVariableRef } from "../../engine/style-variables";
import type { TilingWorkspaceTransitionDirection } from "../../engine/workspace-transition";
import {
  WORKSPACE_TRANSITION_END_ATTR,
  WORKSPACE_TRANSITION_LABEL_ATTR,
} from "../dom-view-capture";

/** The `cards` frame at `opacity` (none at 0). */
export function cueFrameStyle(opacity: number): React.CSSProperties {
  return opacity > 0
    ? { outline: `1.5px solid rgb(127 127 127 / ${Math.round(opacity * 1e4) / 1e4})`, outlineOffset: "-1px", borderRadius: 14 }
    : {};
}

/**
 * The slide with the `between` cue: the two layers a gap apart (`gapPx`), both scaled by `scale` (`cards`), so the
 * outgoing page leaves by one page plus the gap and the incoming one arrives from one page plus the gap away.
 */
export function slideStylesWithCues(
  unit: number,
  direction: TilingWorkspaceTransitionDirection,
  frame: TilingSwipeBetweenFrame,
  treeShown: boolean,
): { outgoing: React.CSSProperties; incoming: React.CSSProperties } {
  const sign: number = direction === "next" ? 1 : -1;
  const u: number = Math.min(1, Math.max(0, unit));
  const r = (value: number): number => Math.round(value * 1e4) / 1e4 + 0;
  const scale: string = frame.scale === 1 ? "" : ` scale(${r(frame.scale)})`;
  const framed: React.CSSProperties = cueFrameStyle(frame.frameOpacity);
  return {
    outgoing: {
      transform: `translateX(calc(${r(-sign * u * 100)}% + ${r(-sign * u * frame.gapPx)}px))${scale}`,
      opacity: 1,
      ...framed,
    },
    incoming: {
      transform: `translateX(calc(${r(sign * (1 - u) * 100)}% + ${r(sign * (1 - u) * frame.gapPx)}px))${scale}`,
      opacity: 1,
      ...(treeShown ? framed : {}),
    },
  };
}

/**
 * The name pill's look (`label`): CSS custom properties a host sets so the pill looks like its active workspace tab.
 */
const SWIPE_CHIP_STYLE: Readonly<Record<string, string>> = {
  background: styleVariableRef("swipeChipColor"),
  color: styleVariableRef("swipeChipText"),
  border: styleVariableRef("swipeChipBorder"),
  borderRadius: styleVariableRef("swipeChipRadius"),
  fontFamily: styleVariableRef("swipeChipFont"),
  textTransform: styleVariableRef("swipeChipTransform"),
  letterSpacing: styleVariableRef("swipeChipTracking"),
};

/**
 * The shaded strip between the two pages (`between: "gap"` and `"label"`): a flat tint, `--hpt-swipe-gap-color`. With
 * `label` it holds the incoming workspace's name in a pill styled by `--hpt-swipe-chip-*`, faded by the crossing.
 */
export function BetweenBand(props: {
  readonly name: string | null;
  readonly direction: TilingWorkspaceTransitionDirection;
  readonly unitProgress: number;
  readonly gapPx: number;
  readonly chipOpacity: number;
}): React.ReactElement {
  const u: number = Math.min(1, Math.max(0, props.unitProgress));
  const left: string =
    props.direction === "next"
      ? `calc(${(1 - u) * 100}% - ${u * props.gapPx}px)`
      : `calc(${u * 100}% + ${u * props.gapPx - props.gapPx}px)`;
  return (
    <div
      {...{ [WORKSPACE_TRANSITION_LABEL_ATTR]: "" }}
      aria-hidden="true"
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left,
        width: props.gapPx,
        zIndex: 3,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
        background: styleVariableRef("swipeGapColor"),
      }}
    >
      {props.name != null ? (
        <span
          style={{
            writingMode: "vertical-rl",
            transform: "rotate(180deg)",
            whiteSpace: "nowrap",
            fontSize: 12,
            padding: "10px 4px",
            ...SWIPE_CHIP_STYLE,
            opacity: props.chipOpacity,
          }}
        >
          {props.name}
        </span>
      ) : null}
    </div>
  );
}

/** The space a band uncovers past the first or last workspace: hatched, with the host's word for that end (`wall`). */
export function EndArea(props: {
  readonly pastEnd: "first" | "last";
  readonly widthPx: number;
  readonly label: string | null;
}): React.ReactElement {
  return (
    <div
      {...{ [WORKSPACE_TRANSITION_END_ATTR]: props.pastEnd }}
      aria-hidden="true"
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        ...(props.pastEnd === "first" ? { left: 0 } : { right: 0 }),
        width: props.widthPx,
        zIndex: 3,
        pointerEvents: "none",
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundImage: "repeating-linear-gradient(135deg, transparent 0 9px, rgb(127 127 127 / 0.25) 9px 12px)",
      }}
    >
      {props.label != null ? (
        <span
          style={{
            writingMode: "vertical-rl",
            transform: "rotate(180deg)",
            whiteSpace: "nowrap",
            fontSize: 12,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            opacity: 0.7,
          }}
        >
          {props.label}
        </span>
      ) : null}
    </div>
  );
}
