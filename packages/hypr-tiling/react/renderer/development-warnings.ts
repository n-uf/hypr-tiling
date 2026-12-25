/** The renderer's development-only warnings, each printed once. */
import type { TilingInteractionCapabilities } from "../types";

/** Split ids already reported as drawn without the fold plan's entry. */
const reportedMissingKeptSplits: Set<string> = new Set<string>();

/**
 * Where a fold plan applies, every split drawn with a divider has the plan's entry; one without would be drawn on
 * the layout's floors instead of the plan's, unseen. Development builds say so, once per split id.
 */
export function reportMissingKeptSplit(splitId: string): void {
  if (typeof process === "undefined" || process.env == null || process.env.NODE_ENV === "production") {
    return;
  }
  if (reportedMissingKeptSplits.has(splitId)) {
    return;
  }
  reportedMissingKeptSplits.add(splitId);
  // eslint-disable-next-line no-console -- a development check: the fold plan and the drawing must agree
  console.error(`[hypr-tiling] split "${splitId}" is drawn without the fold plan's entry: it is laid out on the layout's floors, not the plan's.`);
}

let warnedWheelSwipeObject: boolean = false;

/** Development only, once: `switch.wheelSwipe` given a config object, the shape from before `interaction.swipe`. */
export function warnWheelSwipeObject(interaction: TilingInteractionCapabilities | undefined): void {
  const workspaces = interaction?.workspaces;
  const wheelSwipe: unknown = typeof workspaces === "object" && workspaces != null ? workspaces.switch?.wheelSwipe : undefined;
  if (warnedWheelSwipeObject || typeof wheelSwipe !== "object" || wheelSwipe == null) {
    return;
  }
  if (typeof process === "undefined" || process.env == null || process.env.NODE_ENV === "production") {
    return;
  }
  warnedWheelSwipeObject = true;
  // eslint-disable-next-line no-console -- a one-time warning for a config shape that is no longer read
  console.warn(
    "[hypr-tiling] interaction.workspaces.switch.wheelSwipe takes a boolean; its numbers (and `modifier`) now go in interaction.swipe. The object turns wheel swipe on and its fields are ignored.",
  );
}
