/** The controller's one waiting fit (`../fit-step`), run on the layout of now once its gate opens. */
import { fitLayoutToContent } from "../fit-layout";
import { createFitSlotState, firstShortLeafId, flushFitSlot, queueFitRequest, queueResetForFit, type FitGate, type FitSlotState } from "../fit-step";
import type { TilingFitToContent, TilingLayoutConfig, TilingLayoutNode, TilingPaneShortEvent, TilingTileSizingSource } from "../types";
import type { TilingViewSize } from "./types";

/** What a fit reads, live. */
interface FitScene {
  readonly layout: TilingLayoutNode;
  readonly size: TilingViewSize;
  readonly config: TilingLayoutConfig;
  readonly tiles: TilingTileSizingSource;
  readonly fitToContent: TilingFitToContent | undefined;
}

export interface FitQueueHost {
  readonly scene: () => FitScene;
  readonly gate: () => FitGate;
  readonly commit: (layout: TilingLayoutNode) => void;
  readonly paneShort: (event: TilingPaneShortEvent) => void;
}

export interface FitQueue {
  readonly ask: () => void;
  /** Store `layout` with the next flush. A fit asked for before it was for the layout it replaces, and is dropped. */
  readonly reset: (layout: TilingLayoutNode) => void;
  /** Whether a fit waits. */
  readonly waiting: () => boolean;
  /** Run what the gate lets through. */
  readonly flush: () => void;
}

export function createFitQueue(host: FitQueueHost): FitQueue {
  let slot: FitSlotState = createFitSlotState();
  return {
    ask: (): void => void (slot = queueFitRequest(slot, true)),
    reset: (layout: TilingLayoutNode): void => void (slot = queueResetForFit(slot, layout)),
    waiting: (): boolean => slot.held,
    flush(): void {
      if (!slot.held && slot.pendingReset == null) return;
      const { layout, size, config, tiles, fitToContent } = host.scene();
      const result = flushFitSlot(slot, layout, host.gate(), fitToContent != null, (tree: TilingLayoutNode) =>
        fitToContent == null ? { layout: tree, short: null } : fitLayoutToContent(tree, size, config, fitToContent, { tiles }),
      );
      slot = result.state;
      if (!result.commit) return;
      host.commit(result.layout);
      const leafId: string | null = result.short == null ? null : firstShortLeafId(result.layout, result.short);
      if (result.short != null && leafId != null) host.paneShort({ cause: "fit-to-content", leafId, applied: true, short: result.short });
    },
  };
}
