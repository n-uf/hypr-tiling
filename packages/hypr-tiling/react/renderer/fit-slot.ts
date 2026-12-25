/** The renderer's one fit slot, and how long a fit or a reset waits for the host. */
import { createFitSlotState, type FitSlotState } from "../../engine/fit-step";

/** The holder of a renderer's one fit slot (`engine/fit-step`): written by commands and commits, never by a render. */
export interface TilingFitSlot {
  readonly read: () => FitSlotState;
  readonly write: (next: FitSlotState) => void;
}

export function createTilingFitSlot(workspaceId: string): TilingFitSlot {
  let state: FitSlotState = createFitSlotState(workspaceId);
  return {
    read: (): FitSlotState => state,
    write: (next: FitSlotState): void => {
      state = next;
    },
  };
}

/**
 * How long a fit waits for the host's answer to the layout last reported (ms). A host that answers late still gets
 * the fit of its new layout; one that refuses the report (its layout never changes) gets the fit after this time.
 */
export const FIT_HOST_ANSWER_MS: number = 1_000;

/** A host that puts back the layout from before a reset within this time (ms) did so by mistake, not by an undo. */
export const RESET_OVERWRITE_MS: number = 150;
