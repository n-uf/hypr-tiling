/**
 * The pane title-bar controls as commands: each control of a pane's title bar is one {@link TilingCommand} for that
 * pane, so a press does what dispatching the command does (the same refusals, reports and chaining), and whether a
 * press would change anything is `canRun` of the same command. The default tile and a custom `renderTile`'s
 * callbacks both dispatch what this returns.
 *
 * @internal No entry exports this module.
 */

import type { TilingCommandGates } from "./commands";
import {
  routeTilingCommandVerdict,
  type TilingCommandMeasure,
  type TilingCommandState,
  type TilingCommandVerdict,
} from "./command-router";
import { EMPTY_FOCUS_HISTORY } from "./focus-history";
import { findGroupContainingLeaf, readGroupMemberIds, readLeafNodeIds } from "./state";
import type {
  TilingCommand,
  TilingFocusDirection,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingTileMinBBoxSource,
  TilingTitleBarSizingMode,
} from "./types";

/** One control of a pane's title bar. @internal */
export type TilingPaneControl =
  | { readonly kind: "maximize" }
  | { readonly kind: "collapse" }
  | { readonly kind: "sizing"; readonly mode: TilingTitleBarSizingMode }
  | { readonly kind: "acquire-space"; readonly direction: TilingFocusDirection };

/** The command a press of `control` on the pane `leafId` dispatches. @internal */
export function paneControlCommand(leafId: string, control: TilingPaneControl): TilingCommand {
  switch (control.kind) {
    case "maximize":
      return { kind: "toggle-maximize", leafId };
    case "collapse":
      return { kind: "toggle-collapse", leafId };
    case "sizing":
      return { kind: "set-sizing", leafId, mode: control.mode };
    case "acquire-space":
      return { kind: "acquire-space", leafId, direction: control.direction };
  }
}

/**
 * How a pane's title bar draws a control that asks the router: `hidden` (its capability is off, or the pane cannot
 * have it), `disabled` (drawn in place, but the router would change nothing), or `live`. @internal
 */
export type TilingPaneControlAvailability = "hidden" | "disabled" | "live";

/**
 * The title-bar controls of one pane that follow the router's verdict: how the default tile draws them, and the
 * answers the render args carry (`canToggleCollapse`, `canAcquireSpace`). @internal
 */
export interface TilingPaneControlsAvailability {
  readonly collapse: TilingPaneControlAvailability;
  readonly acquireSpace: Readonly<Record<TilingFocusDirection, TilingPaneControlAvailability>>;
  /**
   * Whether `toggle-collapse` of this pane would change anything: the router's answer for the state drawn. A pane in a
   * tab group does not collapse; the answer there is the router's, as everywhere (the control is hidden there).
   * `false` with the capability off and where an expand has no room (the one
   * place the default tile's control stays live where this is `false`: its press says why).
   */
  readonly canToggleCollapse: boolean;
  /** For each direction, whether `acquire-space` of this pane would change anything. Before a measure: the capability. */
  readonly canAcquireSpace: Readonly<Record<TilingFocusDirection, boolean>>;
}

/**
 * What the availability reads, and nothing else: the layout, the capability gates, the gap and minimum pane size,
 * the collapsed extent and the viewport, and where given the renderer's whole `config`. Both commands asked name their
 * pane, and the router reads neither focus nor the maximize for them, nor the fold (it refuses only move commands), so
 * the answer is the one `canRun` gives whatever those are. A caller that keys a memo on these values keys it on
 * everything the answer depends on (the drag frame's tree is not in it).
 * @internal
 */
export interface TilingPaneControlsInputs {
  readonly layout: TilingLayoutNode;
  readonly gates: TilingCommandGates;
  readonly gapPx: number;
  readonly minPaneSizePx: number;
  readonly collapsedExtentPx: number;
  /** The observed viewport, in whole pixels, or `null` before it has a size (then no arrow is drawn disabled). */
  readonly viewport: { readonly width: number; readonly height: number } | null;
  /** The renderer's `config`; absent: one built from `gapPx` and `minPaneSizePx`. */
  readonly config?: TilingLayoutConfig;
  /** Optional live per-tile minimum bounding boxes. */
  readonly tiles?: TilingTileMinBBoxSource;
}

const ACQUIRE_DIRECTIONS: ReadonlyArray<TilingFocusDirection> = ["left", "up", "down", "right"];

/** The measure of a snapshot built in render: nothing is measured and no pane takes focus. */
const UNMEASURED: TilingCommandMeasure = {
  paneSize: (): null => null,
  viewport: (): null => null,
  paneFocusable: (): boolean => false,
};

/**
 * How a control is drawn from the router's verdict for its command: `live` where it would change something, `hidden`
 * where its capability is off, else `disabled`. An expand with no room for its pane stays `live`: its press changes
 * nothing but says why (`onPaneShort`). A viewport not measured yet draws nothing disabled: the answer would rest on a
 * 1 px container and could differ between the server's markup and the first client render.
 */
function availabilityOf(verdict: TilingCommandVerdict, unmeasured: boolean): TilingPaneControlAvailability {
  if ("step" in verdict || verdict.refused === "fit") return "live";
  if (verdict.refused === "gate") return "hidden";
  return unmeasured ? "live" : "disabled";
}

/**
 * The availability of the controls of every pane of `inputs.layout` (a group's hidden tabs too), from the router's
 * verdict for the command each control dispatches ({@link paneControlCommand}). The acquire-space arrows are
 * `disabled` where the router would change nothing (an edge already reached); collapse is `hidden` for a pane inside
 * a tab group, which cannot collapse, and for a pane outside one follows the same verdict (live: a loose pane can
 * always collapse or expand, beside a pinned one too, but the answer is still the router's).
 * Sizing and maximize are not here: the static sizing modes and maximize stay live whenever their capability is on.
 * @internal
 */
export function paneControlsAvailability(
  inputs: TilingPaneControlsInputs,
): ReadonlyMap<string, TilingPaneControlsAvailability> {
  const unmeasured: boolean = inputs.viewport == null || inputs.viewport.width <= 1 || inputs.viewport.height <= 1;
  const state: TilingCommandState = {
    gates: inputs.gates,
    folded: false,
    layout: inputs.layout,
    focusedLeafId: null,
    maximizedLeafId: null,
    focusHistory: EMPTY_FOCUS_HISTORY,
    moveMode: null,
    domFocusLeafId: null,
    stage: inputs.viewport ?? { width: 0, height: 0 },
    config: inputs.config ?? { gapPx: inputs.gapPx, handleSizePx: 0, minPaneSizePx: inputs.minPaneSizePx },
    expectedTileIds: [],
    ...(inputs.tiles != null ? { tiles: inputs.tiles } : {}),
    collapsedExtentPx: inputs.collapsedExtentPx,
    measure: UNMEASURED,
    workspaces: null,
  };
  const out = new Map<string, TilingPaneControlsAvailability>();
  // Every leaf, a group's tabs included: a hidden tab can be drawn (maximized), and then it needs its answer.
  const leafIds: ReadonlySet<string> = new Set([...readLeafNodeIds(inputs.layout), ...readGroupMemberIds(inputs.layout)]);
  for (const leafId of leafIds) {
    const inGroup: boolean = findGroupContainingLeaf(inputs.layout, leafId) != null;
    // Asked in a group too: the answer is `canRun`'s wherever the pane is (a member's collapse changes nothing of the
    // member, so it is `false` unless the tree itself still had something to settle); only the control is hidden.
    const collapseVerdict: TilingCommandVerdict = routeTilingCommandVerdict(state, paneControlCommand(leafId, { kind: "collapse" }));
    const collapse: TilingPaneControlAvailability = inGroup ? "hidden" : availabilityOf(collapseVerdict, false);
    const acquireSpace = {} as Record<TilingFocusDirection, TilingPaneControlAvailability>;
    const canAcquireSpace = {} as Record<TilingFocusDirection, boolean>;
    for (const direction of ACQUIRE_DIRECTIONS) {
      const verdict: TilingCommandVerdict = routeTilingCommandVerdict(
        state,
        paneControlCommand(leafId, { kind: "acquire-space", direction }),
      );
      acquireSpace[direction] = availabilityOf(verdict, unmeasured);
      // Before a measure nothing is refused for room: the capability alone, as the arrow is drawn.
      canAcquireSpace[direction] = "step" in verdict || (unmeasured && verdict.refused !== "gate");
    }
    out.set(leafId, {
      collapse,
      acquireSpace,
      canToggleCollapse: "step" in collapseVerdict,
      canAcquireSpace,
    });
  }
  return out;
}
