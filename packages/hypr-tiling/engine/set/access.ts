import type { AnySpaceDriver, SpaceCargo, SpaceRegistry, SpaceSeat, SpaceStack } from "../spaces/driver";
import type { TilingAnyWorkspace, TilingWorkspaceSet } from "../spaces/workspace";
import type { TilingLayoutNode } from "../types";
import type { TilingWorkspaceId } from "../workspaces/types";

/** A workspace's model with the driver that reads it. */
export interface OpenSpace {
  readonly driver: AnySpaceDriver;
  /** `null` for an empty workspace. */
  readonly model: unknown;
}

/** `workspace`'s driver and model, or `null` for a kind the registry doesn't know. */
export function openSpace(spaces: SpaceRegistry, workspace: TilingAnyWorkspace): OpenSpace | null {
  if (!("space" in workspace)) {
    return { driver: spaces.layout as AnySpaceDriver, model: workspace.layout };
  }
  const driver: AnySpaceDriver | null = spaces.get(workspace.space.kind);
  return driver == null ? null : { driver, model: workspace.space.model };
}

/** `workspace` with `model` in place of its own, which is of the same kind; the same object when it is the same model. */
export function withModel<W extends TilingAnyWorkspace>(workspace: W, model: unknown): W {
  if ("space" in workspace) {
    return workspace.space.model === model ? workspace : { ...workspace, space: { ...workspace.space, model } };
  }
  return workspace.layout === model ? workspace : { ...workspace, layout: model as TilingLayoutNode | null };
}

/** Every seat of `workspace` in reading order; none for a kind the registry doesn't know. */
export function workspaceSeats(spaces: SpaceRegistry, workspace: TilingAnyWorkspace): ReadonlyArray<SpaceSeat> {
  const open: OpenSpace | null = openSpace(spaces, workspace);
  return open?.model == null ? [] : open.driver.seats(open.model);
}

/** The workspaces to read a pane from: the active one, then the rest in tab order. */
function inReadingTurn<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>): ReadonlyArray<W> {
  const isActive = (workspace: W): boolean => workspace.id === set.activeId;
  return [...set.workspaces.filter(isActive), ...set.workspaces.filter((workspace: W): boolean => !isActive(workspace))];
}

/** The seat a tile's traits are read from: the active workspace's when it has one, else the first in tab order. */
export function findSeat(spaces: SpaceRegistry, set: TilingWorkspaceSet<TilingAnyWorkspace>, tileId: string): SpaceSeat | null {
  for (const workspace of inReadingTurn(set)) {
    const found: SpaceSeat | undefined = workspaceSeats(spaces, workspace).find((seat: SpaceSeat): boolean => seat.tileId === tileId);
    if (found != null) {
      return found;
    }
  }
  return null;
}

/** The stack `stackId` whole, from the workspace {@link findSeat} would read. */
export function findStack(
  spaces: SpaceRegistry,
  set: TilingWorkspaceSet<TilingAnyWorkspace>,
  stackId: string,
): Extract<SpaceCargo, { readonly kind: "stack" }> | null {
  for (const workspace of inReadingTurn(set)) {
    const open: OpenSpace | null = openSpace(spaces, workspace);
    const stack: SpaceStack | undefined =
      open?.model == null ? undefined : open.driver.stacks(open.model).find((candidate: SpaceStack): boolean => candidate.id === stackId);
    if (stack != null) {
      const seats: ReadonlyArray<SpaceSeat> = workspaceSeats(spaces, workspace).filter((seat: SpaceSeat): boolean =>
        stack.members.includes(seat.tileId),
      );
      return { kind: "stack", id: stack.id, seats, activeTileId: stack.active, ...(stack.sizing != null ? { sizing: stack.sizing } : {}) };
    }
  }
  return null;
}

/** `set` with each workspace passed through `change`; the same object when none changes. */
export function mapWorkspaces<W extends TilingAnyWorkspace>(set: TilingWorkspaceSet<W>, change: (workspace: W) => W): TilingWorkspaceSet<W> {
  const workspaces: ReadonlyArray<W> = set.workspaces.map(change);
  return workspaces.every((workspace: W, index: number): boolean => workspace === set.workspaces[index]) ? set : { ...set, workspaces };
}

/** `workspace` without those tiles. */
export function withoutTiles<W extends TilingAnyWorkspace>(spaces: SpaceRegistry, workspace: W, tileIds: ReadonlyArray<string>): W {
  const open: OpenSpace | null = openSpace(spaces, workspace);
  return open?.model == null ? workspace : withModel(workspace, open.driver.remove(open.model, tileIds));
}

/** The workspace `id` with its space open, or `null` where there is none or its kind is unknown. */
export function openWorkspace<W extends TilingAnyWorkspace>(
  spaces: SpaceRegistry,
  set: TilingWorkspaceSet<W>,
  id: TilingWorkspaceId,
): (OpenSpace & { readonly workspace: W }) | null {
  const workspace: W | undefined = set.workspaces.find((candidate: W): boolean => candidate.id === id);
  const open: OpenSpace | null = workspace == null ? null : openSpace(spaces, workspace);
  return workspace == null || open == null ? null : { ...open, workspace };
}
