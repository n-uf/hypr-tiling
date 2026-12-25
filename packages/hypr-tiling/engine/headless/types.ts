/**
 * What the headless tiling controller (`./controller`) takes, what it says, and what it asks of a view. No DOM, no
 * framework: a view is a {@link TilingViewPort}, input is plain points, and what to draw is a {@link TilingSnapshot}.
 */
import type { ClockPort } from "@n-uf/motion/clock";
import type { DragPointerType } from "../drag-machine";
import type { TilingFoldEdge } from "../fold-types";
import type { TilingFrameLoop } from "../frame-loop";
import type { TilingRect } from "../leaf-geometry";
import type {
  TilingClientPoint,
  TilingCommand,
  TilingDimension,
  TilingDropAction,
  TilingFitToContent,
  TilingInteractionCapabilities,
  TilingKeyboardEventLike,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingMoveModeState,
  TilingMovePlacement,
  TilingPaneShortEvent,
  TilingSplitAxis,
  TilingTileSpec,
} from "../types";

/** A width and a height, CSS px. */
export interface TilingViewSize {
  readonly width: number;
  readonly height: number;
}

/**
 * What the host gives the controller. `layout`, `focusedLeafId` and `maximizedLeafId` are followed by identity: a value
 * other than the one given last replaces the controller's own, and the same value given again keeps what the
 * controller has reported since. So a host that applies every report and one that only seeds the layout both work; a
 * host that refuses a report gives its layout back as a new object.
 */
export interface TilingControllerInputs {
  readonly layout: TilingLayoutNode;
  readonly tiles: ReadonlyArray<TilingTileSpec> | ReadonlyMap<string, TilingTileSpec>;
  /** `fold.spineSegments` is read as `"shrink"`: the headless controller scrolls no rail. */
  readonly config: TilingLayoutConfig;
  readonly interaction?: TilingInteractionCapabilities;
  /** What `fit-to-content` reads; without it the command is refused. */
  readonly fitToContent?: TilingFitToContent;
  /** What `reset-layout` restores; without it the command is refused. */
  readonly defaultLayout?: TilingLayoutNode;
  readonly focusedLeafId?: string | null;
  readonly maximizedLeafId?: string | null;
  readonly onLayoutChange?: (layout: TilingLayoutNode) => void;
  readonly onFocusedLeafChange?: (leafId: string | null) => void;
  readonly onMaximizedLeafChange?: (leafId: string | null) => void;
  readonly onPaneShort?: (event: TilingPaneShortEvent) => void;
  readonly onDragActiveChange?: (active: boolean) => void;
}

/** The controller's clock, or a frame loop it shares with its host (which then owns the loop and disposes it). */
export type TilingControllerOptions = { readonly inputs: TilingControllerInputs } & (
  | { readonly clock: ClockPort; readonly loop?: undefined }
  | { readonly loop: TilingFrameLoop; readonly clock?: undefined }
);

/** The view as the controller asks it. Every answer may be "not there": a view that is not drawn yet, or no more. */
export interface TilingViewPort {
  /** The viewport's size, or `null` where it is not laid out. */
  readonly measure: () => TilingViewSize | null;
  /** The viewport's top-left corner in the coordinates pointer input comes in. */
  readonly origin: () => TilingClientPoint;
  /** Device pixels per CSS px (absent: 1). */
  readonly pixelRatio?: () => number;
  readonly capturePointer: (pointerId: number) => void;
  readonly releasePointer: (pointerId: number) => void;
  /** Whether the view still holds the pointer: the idle watchdog never ends a drag whose pointer it does. */
  readonly holdsPointer: (pointerId: number) => boolean;
  /** The pane that holds document focus, or `null`. */
  readonly focusedPane: () => string | null;
  /** Move document focus to a pane. */
  readonly focusPane: (leafId: string) => void;
}

/** One pointer sample, in the coordinates of {@link TilingViewPort.origin}. */
export interface TilingPointerInput {
  readonly pointerId: number;
  readonly pointerType: DragPointerType;
  readonly x: number;
  readonly y: number;
}

/** Why a gesture ends without a release. */
export type TilingInterruption = "cancel" | "lostcapture" | "visibility" | "blur" | "escape";

/** One leaf as it is drawn. Its object is the same from one snapshot to the next until one of these changes. */
export interface TilingSeat {
  readonly leafId: string;
  readonly tileId: string;
  /** The tab group it is a member of, or `null`. */
  readonly groupId: string | null;
  /**
   * Where it is laid out, viewport px. A hidden group member has its group's box, a pane under a maximized one its own
   * place, a pane folded into a spine or a viewport not measured yet none (`null`).
   */
  readonly rect: TilingRect | null;
  /** Not to be seen: a group's inactive member, folded, or under a maximized pane. */
  readonly hidden: boolean;
  readonly focused: boolean;
  readonly maximized: boolean;
  /** The dimension it is collapsed in, or `null` when it is open. */
  readonly collapsed: TilingDimension | null;
  /** Held by a drag: drawn at {@link TilingDragView.held}. */
  readonly held: boolean;
}

/** A split's divider as it is drawn. */
export interface TilingHandle {
  /** The split's id. */
  readonly id: string;
  /** The split's axis: a `"horizontal"` split's divider is a vertical bar that moves sideways. */
  readonly axis: TilingSplitAxis;
  /** The gutter, viewport px. */
  readonly rect: TilingRect;
  /** The first side's share as drawn, and the least and most a drag can give it. */
  readonly ratio: number;
  readonly minRatio: number;
  readonly maxRatio: number;
  /** Whether it can be dragged (`interaction.resize`), and whether its bar shows (`resizeHandlesVisible`). */
  readonly interactive: boolean;
  readonly visible: boolean;
}

/** A folded pane's segment of a spine: activating it (`focus-pane`) opens the pane. */
export interface TilingSpine {
  readonly leafId: string;
  readonly tileId: string;
  readonly edge: TilingFoldEdge;
  readonly rect: TilingRect;
}

/** Where a move would land: a drag's held place, or move mode's aim. */
export interface TilingDropView {
  /** The pane it lands on or beside. */
  readonly leafId: string;
  readonly action: TilingDropAction;
  /** The side of an insert, else `null`. */
  readonly side: TilingMovePlacement | null;
  /** The region to mark, viewport px. */
  readonly rect: TilingRect;
}

/** A pane drag as it is drawn. */
export interface TilingDragView {
  readonly sourceLeafId: string;
  /** The box the pointer holds, kept on the stage, viewport px. */
  readonly held: TilingRect;
  /** The pointer is over a place that takes no drop. */
  readonly refused: boolean;
}

/** All a view draws. A part that did not change is the same object as in the snapshot before. */
export interface TilingSnapshot {
  /** Goes up by one with every snapshot. A view answers it with `committed(revision)` once it has drawn it. */
  readonly revision: number;
  readonly layout: TilingLayoutNode;
  /** The viewport's size the layout is drawn at, or `null` before the first measure. */
  readonly size: TilingViewSize | null;
  readonly focusedLeafId: string | null;
  readonly maximizedLeafId: string | null;
  /** Every leaf by id, group members included, in reading order. */
  readonly seats: ReadonlyMap<string, TilingSeat>;
  readonly handles: ReadonlyArray<TilingHandle>;
  readonly spines: ReadonlyArray<TilingSpine>;
  readonly drag: TilingDragView | null;
  readonly drop: TilingDropView | null;
  /** The divider being dragged, or `null`. */
  readonly resizingHandleId: string | null;
  readonly moveMode: TilingMoveModeState | null;
}

/** The headless controller: the whole of a tiling but its drawing. */
export interface TilingController {
  /** Give it some inputs; the ones left out stay. */
  readonly setInputs: (next: Partial<TilingControllerInputs>) => void;
  /** Connect a view (one at a time) and measure it. Returns the disconnect. */
  readonly attach: (port: TilingViewPort) => () => void;
  /** The viewport has a new size. A size of zero (a hidden view) keeps the last one drawn. */
  readonly resized: (size: TilingViewSize) => void;
  /** The view has drawn the snapshot of `revision`. A held fit waits for the layout's own. */
  readonly committed: (revision: number) => void;
  /** End the gesture in flight without a drop. */
  readonly interrupted: (reason: TilingInterruption) => void;
  /** Document focus, or a press, came to a pane. */
  readonly focused: (leafId: string) => void;
  /** Whether `command` would do something now. */
  readonly canRun: (command: TilingCommand) => boolean;
  /** Run `command`; its reports and the new snapshot are out when this returns. */
  readonly dispatch: (command: TilingCommand) => void;
  /** A press on a pane's grip: it may become a drag. A group member's grip moves its whole group. */
  readonly pointerDownPane: (leafId: string, event: TilingPointerInput) => void;
  /** A press on a divider. */
  readonly pointerDownHandle: (handleId: string, event: TilingPointerInput) => void;
  /** A move, coalesced: the last one before a frame is the one that counts. */
  readonly pointerMove: (event: TilingPointerInput) => void;
  /** The release. It commits what the last frame showed; a move still waiting for its frame is dropped. */
  readonly pointerUp: (event: TilingPointerInput) => void;
  readonly pointerCancel: (event: TilingPointerInput) => void;
  /** Move a divider to `ratio`, within its bounds (a key on a focused divider). Whether it moved. */
  readonly setHandleRatio: (handleId: string, ratio: number) => boolean;
  /** A key. `true` when it did something: the view then keeps it from the page. */
  readonly keyDown: (event: TilingKeyboardEventLike) => boolean;
  /** Whether a press, a drag or a resize is in flight. */
  readonly isGestureLive: () => boolean;
  readonly getSnapshot: () => TilingSnapshot;
  /** Told of every new snapshot. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Told when the seat of `leafId` changed, came or went. */
  readonly subscribeSeat: (leafId: string, listener: () => void) => () => void;
  /** Ends the gesture, drops every frame, timer and listener. Nothing it is told later does anything. */
  readonly dispose: () => void;
}
