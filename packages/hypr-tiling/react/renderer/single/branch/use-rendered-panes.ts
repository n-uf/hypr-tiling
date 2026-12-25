import type { RendererInput } from "../input/use-renderer-input";
import { type DrawnPanes, drawPanes } from "./draw-panes";
import { type CommitFocus, useCommitFocus } from "./use-commit-focus";
import { type PaneShortWords, usePaneShortPlace } from "./use-pane-short-place";
import { type BranchRenderer, useRenderBranch } from "./use-render-branch";
import { type FoldedSplitRenderer, useRenderFoldedSplit } from "./use-render-folded-split";
import { type StablePaneEntries, useStablePaneEntries } from "./use-stable-pane-entries";

/** The panes as elements: the tree, the lifted pane, and the pool behind them. */
export interface RenderedPanes extends RendererInput {
  readonly folded: FoldedSplitRenderer;
  readonly branch: BranchRenderer;
  readonly keeper: CommitFocus;
  readonly drawn: DrawnPanes;
  readonly panes: StablePaneEntries;
  readonly words: PaneShortWords;
}

export function useRenderedPanes(stage: RendererInput): RenderedPanes {
  const folded: FoldedSplitRenderer = useRenderFoldedSplit(stage);
  const branch: BranchRenderer = useRenderBranch({ ...stage, folded });
  const keeper: CommitFocus = useCommitFocus(stage);
  const drawn: DrawnPanes = drawPanes({ ...stage, branch });
  const panes: StablePaneEntries = useStablePaneEntries({ ...stage, drawn });
  const words: PaneShortWords = usePaneShortPlace(stage);
  return { ...stage, folded, branch, keeper, drawn, panes, words };
}
