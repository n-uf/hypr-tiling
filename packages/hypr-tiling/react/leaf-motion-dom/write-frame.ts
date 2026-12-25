/** Drawing a leaf motion frame on a leaf's wrapper and on its group's strip. */
import type { LeafMotionFrame } from "../../engine/leaf-motion";
import {
  beginMove,
  endMove,
  frameLayerOf,
  type MovingLeaf,
  movingLeaves,
  type OverriddenProperty,
  resolveLeafContent,
} from "./chrome-swap";

/** Whether a frame draws the leaf exactly at its layout, fully open: nothing to write. */
function isAtRest(frame: LeafMotionFrame): boolean {
  const r = frame.reveal;
  return (
    !frame.moving &&
    frame.pop == null &&
    frame.look == null &&
    r.dx === 0 &&
    r.dy === 0 &&
    r.clipRight === 0 &&
    r.clipBottom === 0 &&
    r.width === frame.target.width &&
    r.height === frame.target.height
  );
}

const px = (value: number): string => `${Math.round(value * 100) / 100}px`;

/**
 * Draw one frame of a leaf on its wrapper. A frame at rest clears everything
 * leaf motion wrote, so a resting leaf carries no inline transform, clip or
 * frame layer.
 */
export function writeLeafMotionFrame(wrapper: HTMLElement, frame: LeafMotionFrame): void {
  if (isAtRest(frame)) {
    if (movingLeaves.has(wrapper) || wrapper.style.transform !== "") {
      endMove(wrapper);
    }
    return;
  }
  const layer: HTMLElement | null = frameLayerOf(wrapper);
  let moving: MovingLeaf | null = movingLeaves.get(wrapper) ?? null;
  if (moving != null && moving.content !== resolveLeafContent(wrapper)) {
    endMove(wrapper);
    moving = null;
  }
  if (moving == null) {
    moving = beginMove(wrapper, layer);
  }
  const r = frame.reveal;
  const pop = frame.pop;
  const look = frame.look;
  if (look != null) {
    // A held pane landing from its look: scaled about the drawn rect's
    // top-left (the wrapper's, once translated), uniformly, and faded.
    wrapper.style.transform = `translate(${px(r.dx)}, ${px(r.dy)}) scale(${look.scale})`;
    wrapper.style.transformOrigin = "0 0";
    if (look.opacity === 1) {
      wrapper.style.removeProperty("opacity");
    } else {
      wrapper.style.opacity = String(look.opacity);
    }
  } else {
    wrapper.style.transform =
      pop == null ? `translate(${px(r.dx)}, ${px(r.dy)})` : `translate(${px(r.dx)}, ${px(r.dy)}) scale(${pop.scale})`;
    if (pop == null) {
      wrapper.style.removeProperty("transform-origin");
      wrapper.style.removeProperty("opacity");
    } else {
      wrapper.style.transformOrigin = "50% 50%";
      wrapper.style.opacity = String(pop.opacity);
    }
  }
  if (moving == null) {
    return;
  }
  if (layer != null) {
    layer.style.display = "block";
    layer.style.position = "absolute";
    layer.style.boxSizing = "border-box";
    layer.style.pointerEvents = "none";
    layer.style.zIndex = "-1";
    layer.style.left = px(moving.insetLeft);
    layer.style.top = px(moving.insetTop);
    layer.style.width = px(Math.max(0, r.width - moving.insetWidth));
    layer.style.height = px(Math.max(0, r.height - moving.insetHeight));
  }
  const clip: OverriddenProperty | undefined = moving.overrides.find(
    (override: OverriddenProperty): boolean => override.property === "clip-path",
  );
  moving.content.style.setProperty(
    "clip-path",
    r.clipRight > 0 || r.clipBottom > 0 ? `inset(0 ${px(r.clipRight)} ${px(r.clipBottom)} 0 round ${moving.radius})` : "none",
  );
  if (clip != null) {
    clip.written = moving.content.style.getPropertyValue("clip-path");
  }
}

/** Clear whatever leaf motion wrote on a wrapper (unmount, reset). */
export function clearLeafMotion(wrapper: HTMLElement): void {
  endMove(wrapper);
  writeGroupStripMotion(wrapper, null);
}

/** The tab strip of the group whose active pane is `wrapper`, or `null`. */
function groupStripOf(wrapper: HTMLElement): HTMLElement | null {
  // A stable renderer wraps each member in its own place (`display: contents`).
  const parent: HTMLElement | null = wrapper.parentElement;
  const box: HTMLElement | null = parent?.hasAttribute("data-hpt-group-member") === true ? parent.parentElement : parent;
  if (box == null || !box.hasAttribute("data-hpt-group-content-box")) {
    return null;
  }
  return box.parentElement?.querySelector<HTMLElement>(":scope > [data-hpt-group-tab-placement]") ?? null;
}

/**
 * A group's tab strip moves with its active pane, so a group (held by its
 * frame while dragged, or settling into a new slot) moves as one: the strip is
 * translated with the pane, kept on the pane's top (or bottom) edge at the
 * pane's drawn width. `null` (or a frame at rest) clears what was written.
 */
export function writeGroupStripMotion(wrapper: HTMLElement, frame: LeafMotionFrame | null): void {
  const strip: HTMLElement | null = groupStripOf(wrapper);
  if (strip == null) {
    return;
  }
  if (frame == null || isAtRest(frame)) {
    if (strip.style.transform !== "" || strip.style.width !== "" || strip.style.opacity !== "") {
      strip.style.removeProperty("transform");
      strip.style.removeProperty("transform-origin");
      strip.style.removeProperty("width");
      strip.style.removeProperty("opacity");
    }
    return;
  }
  const r = frame.reveal;
  const bottom: boolean = strip.getAttribute("data-hpt-group-tab-placement") === "bottom";
  const look = frame.look;
  if (look == null) {
    const dy: number = bottom ? r.dy + (r.height - frame.target.height) : r.dy;
    strip.style.transform = `translate(${px(r.dx)}, ${px(dy)})`;
    strip.style.removeProperty("transform-origin");
    strip.style.removeProperty("opacity");
  } else {
    // Landing from a held look: the strip is scaled and faded with the pane,
    // kept on its (scaled) top or bottom edge.
    const dy: number = bottom ? r.dy + (r.height * look.scale - frame.target.height) : r.dy;
    strip.style.transform = `translate(${px(r.dx)}, ${px(dy)}) scale(${look.scale})`;
    strip.style.transformOrigin = bottom ? "0 0" : "0 100%";
    if (look.opacity === 1) {
      strip.style.removeProperty("opacity");
    } else {
      strip.style.opacity = String(look.opacity);
    }
  }
  strip.style.width = px(r.width);
}
