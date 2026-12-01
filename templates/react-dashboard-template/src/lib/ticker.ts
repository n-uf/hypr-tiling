import { useEffect, useState } from "react";

/**
 * A counter that goes up every `intervalMs` while `running`. Drive simulated
 * "live" data from it: derive the new value from the tick and a seeded random
 * generator, so the sequence is the same on every load.
 *
 * This is the one place to swap in a real feed: replace the tick with a
 * WebSocket or polling hook that returns your data instead.
 */
export function useTicker(intervalMs: number, running = true): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!running) return undefined;
    const id = window.setInterval(() => {
      setTick((value) => value + 1);
    }, intervalMs);
    return () => {
      window.clearInterval(id);
    };
  }, [intervalMs, running]);
  return tick;
}
