/**
 * The command router as a pure function: a renderer's command state and a {@link TilingCommand} in, the change the
 * command makes out, or `null` when it would change nothing. "Can this command run now" is defined from it
 * ({@link canRunTilingCommand}): the router would change something. The renderer takes a snapshot of its state
 * (`readCommandState`), asks the router, and applies the step it returns (its effect step), so a command bar or a key
 * asking first gets exactly the answer the dispatch acts on.
 *
 * A step holds only what changes, as a host or a pane can see it: the layout (compared by structure), the focused
 * pane, the maximized pane, keyboard move mode, the pane holding document focus, the workspace set. Focus history
 * rides along with a focus change and never makes a step on its own. The one step that is a request is
 * `fit-to-content`: it is given whenever the renderer has a `fitToContent` prop, and the renderer runs the fit.
 *
 * The router refuses, in this order: a command whose capability gate is off ({@link isCommandEnabled}); a move
 * command while the layout is folded; then the command's own state rules (no neighbour, nothing maximized, no move
 * mode, an id that is not in the layout, no workspace seed, a move the one move rule refuses).
 *
 * @internal Its inputs are measured by a mounted renderer (fold, sizes, document focus); the public question is the
 * renderer handle's `canRun`.
 */
import { commandRequiredCapability, isCommandEnabled, isWorkspaceNavigationCommand } from "../commands";
import { pushFocusHistory } from "../focus-history";
import { layoutWithMaximizedGroupMember, readLeafNodeIds } from "../state";
import type { TilingCommand, TilingLayoutNode, TilingMoveModeState } from "../types";
import { layoutsEqual } from "../workspace-set";
import { planCommand } from "./plan";
import { refusalFor } from "./targets";
import type {
  Candidate,
  TilingCommandState,
  TilingCommandStep,
  TilingCommandVerdict,
  TilingWorkspaceStep,
} from "./types";
import { routeWorkspaceCommand } from "./workspace";

/**
 * Whether `command` would change anything in `state`: exactly when {@link routeTilingCommand} returns a step.
 * @internal
 */
export function canRunTilingCommand(state: TilingCommandState, command: TilingCommand): boolean {
  return routeTilingCommand(state, command) !== null;
}

/**
 * The command router: what `command` changes in `state`, or `null` when it changes nothing. Pure: it reads only its
 * arguments (and the measure port's reads), writes nothing.
 * @internal
 */
export function routeTilingCommand(state: TilingCommandState, command: TilingCommand): TilingCommandStep | null {
  const verdict: TilingCommandVerdict = routeTilingCommandVerdict(state, command);
  return "step" in verdict ? verdict.step : null;
}

/**
 * {@link routeTilingCommand} with the reason of a refusal: the same step, or why there is none.
 * @internal
 */
export function routeTilingCommandVerdict(state: TilingCommandState, command: TilingCommand): TilingCommandVerdict {
  if (!isCommandEnabled(command, state.gates)) {
    return { refused: "gate" };
  }
  // A folded layout refuses every move command (a keyboard move has no rule for a spine yet); the drag reads the
  // layout as drawn, rails included, and takes a drop on a pane drawn open.
  if (state.folded && commandRequiredCapability(command) === "rearrangeEnabled") {
    return { refused: "folded" };
  }
  if (isWorkspaceNavigationCommand(command)) {
    if (state.workspaces == null) {
      return { refused: "no-workspaces" };
    }
    const workspaces: TilingWorkspaceStep | null = routeWorkspaceCommand(
      state.workspaces,
      state.focusedLeafId,
      command,
      state.maximizedLeafId,
    );
    return workspaces == null ? { refused: refusalFor(state, command, "rule") } : { step: { workspaces } };
  }
  const candidate: Candidate | null = planCommand(state, command);
  if (candidate == null) {
    return { refused: refusalFor(state, command, "rule") };
  }
  const step: TilingCommandStep | null = keepChanges(state, candidate);
  if (step == null) {
    // An expand that stays collapsed for want of room changes nothing, and says why.
    return candidate.paneShort != null && !candidate.paneShort.applied
      ? { refused: "fit", paneShort: candidate.paneShort }
      : { refused: refusalFor(state, command, "no-change") };
  }
  return { step };
}

/** Keep only what differs from `state`; an empty result is "no change". */
function keepChanges(state: TilingCommandState, candidate: Candidate): TilingCommandStep | null {
  const layout: TilingLayoutNode | undefined =
    candidate.layout != null && !layoutsEqual(candidate.layout, state.layout) ? candidate.layout : undefined;
  const moveMode: TilingMoveModeState | null | undefined =
    candidate.moveMode !== undefined && !sameMoveMode(candidate.moveMode, state.moveMode)
      ? candidate.moveMode
      : undefined;
  // Focus and maximize follow their capabilities: with focus off nothing takes focus, with maximize off nothing is
  // maximized (pane switching then moves only a maximized pane, and with both off it moves nothing).
  const maximizedLeafId: string | null | undefined =
    candidate.maximizedLeafId !== undefined &&
    state.gates.maximizeEnabled &&
    candidate.maximizedLeafId !== state.maximizedLeafId
      ? candidate.maximizedLeafId
      : undefined;
  // Focus rests only on a pane drawn after the step (a group's hidden member is not, unless it is maximized): the
  // renderer hands focus on an undrawn pane straight back, so such a move changes nothing.
  const drawnAfter: ReadonlyArray<string> = readLeafNodeIds(
    layoutWithMaximizedGroupMember(
      layout ?? state.layout,
      maximizedLeafId !== undefined ? maximizedLeafId : state.maximizedLeafId,
    ),
  );
  const focusLeafId: string | undefined =
    candidate.focusLeafId != null &&
    state.gates.focusEnabled &&
    candidate.focusLeafId !== state.focusedLeafId &&
    drawnAfter.includes(candidate.focusLeafId)
      ? candidate.focusLeafId
      : undefined;
  const domFocusLeafId: string | undefined =
    candidate.domFocusLeafId != null &&
    candidate.domFocusLeafId !== state.domFocusLeafId &&
    state.measure.paneFocusable(candidate.domFocusLeafId)
      ? candidate.domFocusLeafId
      : undefined;
  // The multi-selection is cleared only when the tree changed.
  const clearMultiSelection: boolean = candidate.clearMultiSelection === true && layout !== undefined;
  // Emptied on its own: a change only where the set has an entry.
  const emptiesSet: boolean = candidate.emptyMultiSelection === true && (state.multiSelection?.length ?? 0) > 0;
  if (
    layout === undefined &&
    moveMode === undefined &&
    focusLeafId === undefined &&
    maximizedLeafId === undefined &&
    domFocusLeafId === undefined &&
    !clearMultiSelection &&
    !emptiesSet &&
    candidate.fitToContent !== true
  ) {
    return null;
  }
  return {
    ...(moveMode !== undefined ? { moveMode } : {}),
    ...(layout !== undefined ? { layout } : {}),
    ...(layout !== undefined && candidate.settle === true ? { settle: true as const } : {}),
    ...(focusLeafId !== undefined
      ? { focus: { leafId: focusLeafId, history: pushFocusHistory(state.focusHistory, focusLeafId) } }
      : {}),
    ...(maximizedLeafId !== undefined ? { maximizedLeafId } : {}),
    ...(domFocusLeafId !== undefined ? { domFocusLeafId } : {}),
    ...(layout !== undefined && candidate.paneShort?.applied === true ? { paneShort: candidate.paneShort } : {}),
    ...(clearMultiSelection || emptiesSet ? { clearMultiSelection: true as const } : {}),
    ...(candidate.fitToContent === true ? { fitToContent: true as const } : {}),
  };
}

function sameMoveMode(a: TilingMoveModeState | null, b: TilingMoveModeState | null): boolean {
  if (a === b) {
    return true;
  }
  return (
    a != null &&
    b != null &&
    a.sourceLeafId === b.sourceLeafId &&
    a.targetLeafId === b.targetLeafId &&
    a.placement === b.placement
  );
}
