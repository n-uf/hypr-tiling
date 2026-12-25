import type { LeafMotionTick } from "../../engine/leaf-motion";

/**
 * Dev hook for frame-sampled browser specs (`apps/web/scripts/motion-spec.mjs`):
 * when the page defines `window.__HPT_MOTION_PROBE__ = {}` before the renderer
 * mounts, every leaf-motion write (once per animation frame while leaves move,
 * and once right after a layout commit) stores the stepped time and tempo there
 * and calls its `onWrite`, after the frame is drawn, so the spec samples the
 * page in the same frame and pairs it with the time the motion was stepped by.
 * Absent (always, in production use) it costs one property read per write.
 */
export interface LeafMotionProbe {
  time?: number;
  omega?: number;
  writes?: number;
  onWrite?: (time: number, delta: number) => void;
}

export function reportLeafMotionProbe(tick: LeafMotionTick, omega: number): void {
  const probe: LeafMotionProbe | undefined = (globalThis as { __HPT_MOTION_PROBE__?: LeafMotionProbe }).__HPT_MOTION_PROBE__;
  if (probe == null) {
    return;
  }
  probe.time = tick.time;
  probe.omega = omega;
  probe.writes = (probe.writes ?? 0) + 1;
  probe.onWrite?.(tick.time, tick.delta);
}
