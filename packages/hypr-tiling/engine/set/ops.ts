import type { SpaceArrival, SpaceCargo, SpaceRegistry, SpaceSeat } from "../spaces/driver";
import { seatsOfCargo } from "../spaces/seat";
import type { TilingAnyWorkspace, TilingWorkspaceSet } from "../spaces/workspace";
import { workspaceViewIssues, type TilingWorkspaceSetIssue, type WorkspaceView } from "../workspaces/integrity";
import { admitWorkspace } from "../workspaces/internal";
import type { TilingWorkspaceId } from "../workspaces/types";
import {
  findSeat,
  findStack,
  mapWorkspaces,
  openSpace,
  openWorkspace,
  withModel,
  withoutTiles,
  workspaceSeats,
  type OpenSpace,
} from "./access";

/** Options of {@link WorkspaceSetOps.create}. */
export interface CreateSpaceWorkspaceOptions {
  /** Insertion index in tab order. Default: last. */
  readonly at?: number;
  /** Make the new workspace active. Default false. */
  readonly activate?: boolean;
  /** Refuse once the set holds this many workspaces: the host's own policy. Default: no limit. */
  readonly max?: number;
}

/** One finding of {@link WorkspaceSetOps.issues}: a set's usual ones, or a workspace of a kind the registry doesn't know. */
export type SpaceSetIssue =
  | TilingWorkspaceSetIssue
  | { readonly kind: "unknown-space-kind"; readonly workspaceId: TilingWorkspaceId; readonly message: string };

/**
 * The set operations over any mix of kinds. Each is pure and total: a workspace or a tile that is not there, or a kind
 * the registry doesn't know, gives the same set back. A pane's leaf id is the same in every workspace that shows it.
 */
export interface WorkspaceSetOps {
  /**
   * Add `workspace`. Refused where its id is empty or taken, its name invalid, its model unsound, or the set is at `max`.
   * Tiles it brings leave the workspaces they were in.
   */
  create<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, workspace: W, options?: CreateSpaceWorkspaceOptions): TilingWorkspaceSet<W>;
  /** Store a model of the workspace's own kind: what a drag, a resize or a fit there commits. Refused when unsound. */
  setModel<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, id: TilingWorkspaceId, model: unknown): TilingWorkspaceSet<W>;
  /** The tile leaves every workspace and is seated once in `to`, with all its traits. Default at the end. */
  moveTile<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, tileId: string, to: TilingWorkspaceId, at?: SpaceArrival): TilingWorkspaceSet<W>;
  /** {@link WorkspaceSetOps.moveTile} for a whole tab group: its order and shown tab go with it. */
  moveStack<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, stackId: string, to: TilingWorkspaceId, at?: SpaceArrival): TilingWorkspaceSet<W>;
  /** Show the tile in `to` as well. The new seat has no traits: sizes and collapse are each workspace's own. */
  showTile<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, tileId: string, to: TilingWorkspaceId, at?: SpaceArrival): TilingWorkspaceSet<W>;
  /** Remove the tile's seat from `from`. */
  hideTile<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, tileId: string, from: TilingWorkspaceId): TilingWorkspaceSet<W>;
  /** Everything wrong with the set; empty for a sound one. */
  issues(set: TilingWorkspaceSet<TilingAnyWorkspace>): ReadonlyArray<SpaceSetIssue>;
}

const AT_END: SpaceArrival = { kind: "end" };

/** The set operations over the kinds of `spaces`. Everything about a kind is asked of its driver. */
export function workspaceSetOps(spaces: SpaceRegistry): WorkspaceSetOps {
  /** `cargo` out of every workspace and into `to`. */
  function move<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, cargo: SpaceCargo | null, to: TilingWorkspaceId, at: SpaceArrival): TilingWorkspaceSet<W> {
    const target = openWorkspace(spaces, set, to);
    if (cargo == null || target == null) {
      return set;
    }
    const tileIds: ReadonlyArray<string> = seatsOfCargo(cargo).map((seat: SpaceSeat): string => seat.tileId);
    // Beside or into itself: it is there already.
    if ("tileId" in at && tileIds.includes(at.tileId) && workspaceSeats(spaces, target.workspace).some((seat): boolean => seat.tileId === at.tileId)) {
      return set;
    }
    return mapWorkspaces(set, (workspace: W): W => {
      const left: W = withoutTiles(spaces, workspace, tileIds);
      return workspace.id !== to ? left : withModel(left, target.driver.insert(openSpace(spaces, left)?.model ?? null, cargo, at));
    });
  }

  return {
    create<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, workspace: W, options: CreateSpaceWorkspaceOptions = {}): TilingWorkspaceSet<W> {
      const name: string | null = admitWorkspace(set.workspaces, workspace, options.max);
      const open: OpenSpace | null = openSpace(spaces, workspace);
      if (name == null || open == null || (open.model != null && !open.driver.sound(open.model))) {
        return set;
      }
      const brought: ReadonlyArray<string> = workspaceSeats(spaces, workspace).map((seat: SpaceSeat): string => seat.tileId);
      const workspaces: W[] = set.workspaces.map((other: W): W => withoutTiles(spaces, other, brought));
      workspaces.splice(Math.max(0, options.at ?? workspaces.length), 0, { ...workspace, name });
      return { workspaces, activeId: options.activate === true ? workspace.id : set.activeId };
    },

    setModel<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, id: TilingWorkspaceId, model: unknown): TilingWorkspaceSet<W> {
      const target = openWorkspace(spaces, set, id);
      if (target == null || (model != null && !target.driver.sound(model))) {
        return set;
      }
      return mapWorkspaces(set, (workspace: W): W => (workspace.id === id ? withModel(workspace, model ?? null) : workspace));
    },

    moveTile<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, tileId: string, to: TilingWorkspaceId, at: SpaceArrival = AT_END): TilingWorkspaceSet<W> {
      const seat: SpaceSeat | null = findSeat(spaces, set, tileId);
      return move(set, seat == null ? null : { kind: "pane", seat }, to, at);
    },

    moveStack: <W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, stackId: string, to: TilingWorkspaceId, at: SpaceArrival = AT_END): TilingWorkspaceSet<W> =>
      move(set, findStack(spaces, set, stackId), to, at),

    showTile<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, tileId: string, to: TilingWorkspaceId, at: SpaceArrival = AT_END): TilingWorkspaceSet<W> {
      const target = openWorkspace(spaces, set, to);
      const seat: SpaceSeat | null = findSeat(spaces, set, tileId);
      if (target == null || seat == null || workspaceSeats(spaces, target.workspace).some((shown): boolean => shown.tileId === tileId)) {
        return set;
      }
      const model: unknown = target.driver.insert(target.model, { kind: "pane", seat: { ...seat, traits: {} } }, at);
      return mapWorkspaces(set, (workspace: W): W => (workspace.id === to ? withModel(workspace, model) : workspace));
    },

    hideTile: <W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, tileId: string, from: TilingWorkspaceId): TilingWorkspaceSet<W> =>
      mapWorkspaces(set, (workspace: W): W => (workspace.id === from ? withoutTiles(spaces, workspace, [tileId]) : workspace)),

    issues(set: TilingWorkspaceSet<TilingAnyWorkspace>): ReadonlyArray<SpaceSetIssue> {
      const unknown: SpaceSetIssue[] = [];
      const views: ReadonlyArray<WorkspaceView> = set.workspaces.map((workspace: TilingAnyWorkspace): WorkspaceView => {
        const { id, name } = workspace;
        const open: OpenSpace | null = openSpace(spaces, workspace);
        if (open == null) {
          unknown.push({ kind: "unknown-space-kind", workspaceId: id, message: `workspace ${id} is of a kind this registry doesn't know` });
        }
        const seats = workspaceSeats(spaces, workspace).map(({ leafId, tileId }: SpaceSeat) => ({ id: leafId, tileId }));
        return { id, name, seats, sound: open?.model == null || open.driver.sound(open.model) };
      });
      return [...workspaceViewIssues(views, set.activeId), ...unknown];
    },
  };
}
