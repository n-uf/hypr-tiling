import * as React from "react";
import { defaultPaneShortLabel } from "../../../../engine/pane-short";
import type { TilingLayoutNode, TilingPaneCollapsedChangeEvent, TilingPaneShortEvent } from "../../../types";
import type { PaneShortNote } from "../../pane-short-place";
import { resolveTile } from "../../tile-lookup";
import { type LatestRef, useLatestRef } from "../../../use-latest-ref";
import type { RendererInputs } from "./renderer-props";

/** The latest layout and pane reports of the host, and the words for a pane that came up short. */
export interface PaneShortReports {
  readonly onLayoutChangeRef: LatestRef<(layout: TilingLayoutNode) => void>;
  readonly onPaneCollapsedChangeRef: LatestRef<((event: TilingPaneCollapsedChangeEvent) => void) | undefined>;
  readonly paneShortNote: PaneShortNote | null;
  readonly setPaneShortNote: React.Dispatch<React.SetStateAction<PaneShortNote | null>>;
  readonly reportPaneShort: (events: ReadonlyArray<TilingPaneShortEvent>) => void;
}

export function usePaneShortReports(stage: RendererInputs): PaneShortReports {
  const {
    props: { tiles, onLayoutChange, onPaneCollapsedChange, onPaneShort, paneShortLabel },
  } = stage;
  const onLayoutChangeRef = useLatestRef(onLayoutChange);
  const onPaneCollapsedChangeRef = useLatestRef(onPaneCollapsedChange);
  const onPaneShortRef = useLatestRef(onPaneShort);
  const paneShortLabelRef = useLatestRef(paneShortLabel);
  const paneShortTilesRef = useLatestRef(tiles);
  // The words for a pane that came up short (`onPaneShort`), shown by that
  // pane in the one status element, until the next action or
  // `TILING_PANE_SHORT_MESSAGE_MS`.
  const [paneShortNote, setPaneShortNote] = React.useState<PaneShortNote | null>(null);
  const paneShortReportsRef = React.useRef<number>(0);
  // Once per request: `onPaneShort` for each report, then the words of those
  // the label gives words for (one request may report two panes: the divider).
  const reportPaneShort = React.useCallback(
    (events: ReadonlyArray<TilingPaneShortEvent>): void => {
      if (events.length === 0) {
        return;
      }
      const words: string[] = [];
      let tile: string | null = null;
      for (const event of events) {
        onPaneShortRef.current?.(event);
        // The words are about the pane that is short, and sit on it: not the pane acted on (a drop's dragged pane).
        const pane: string = event.short.pane;
        // A blank title is no title: the label is told `null`, as the default words say "this pane".
        const named: string | undefined = resolveTile(paneShortTilesRef.current, pane)?.title;
        const title: string | null = named?.trim() ? named : null;
        const label = paneShortLabelRef.current;
        const text: string | null = label != null ? label(event, title) : defaultPaneShortLabel(event, title);
        if (text != null && text !== "") {
          words.push(text);
          tile ??= pane;
        }
      }
      // Each report is a new note with its own number: the element that holds the words is replaced, so equal
      // words are announced again.
      paneShortReportsRef.current += 1;
      setPaneShortNote(tile == null ? null : { text: words.join(" "), tile, report: paneShortReportsRef.current });
    },
    [onPaneShortRef, paneShortLabelRef, paneShortTilesRef],
  );
  return { onLayoutChangeRef, onPaneCollapsedChangeRef, paneShortNote, setPaneShortNote, reportPaneShort };
}
