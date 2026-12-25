import type { AnySpaceDriver, SpaceRegistry, SpaceSeat } from "../spaces/driver";
import type { TilingAnyWorkspace, TilingWorkspaceSet } from "../spaces/workspace";
import { readStoredSet, readStoredWorkspace } from "../workspaces/integrity";
import type { TilingWorkspace, TilingWorkspaceId } from "../workspaces/types";
import { openSpace, withModel, workspaceSeats, type OpenSpace } from "./access";
import { repairSpaceSet, type SpaceSetRepair, type SpaceSetRepairDetail } from "./repair";

/** A workspace of a kind of space, as stored: its panes beside its model, so a reader that can't read the model still knows them. */
export interface StoredSpaceWorkspace {
  readonly id: TilingWorkspaceId;
  readonly name: string;
  readonly space: {
    readonly kind: string;
    /** The driver's version of `model`. */
    readonly version: number;
    /** Every pane of the workspace, in reading order. */
    readonly seats: ReadonlyArray<{ readonly leafId: string; readonly tileId: string }>;
    /** What the driver wrote; `null` for an empty workspace. */
    readonly model: unknown;
  };
}

/** A set as stored. A workspace with a `layout` tree is stored as it is. */
export interface StoredSpaceSet {
  readonly activeId: TilingWorkspaceId;
  readonly workspaces: ReadonlyArray<TilingWorkspace | StoredSpaceWorkspace>;
}

/** `set` as JSON-ready data. Throws on a kind the registry doesn't know: written without its panes, they would be lost. */
export function writeSpaceSet(spaces: SpaceRegistry, set: TilingWorkspaceSet<TilingAnyWorkspace>): StoredSpaceSet {
  const workspaces = set.workspaces.map((workspace: TilingAnyWorkspace): TilingWorkspace | StoredSpaceWorkspace => {
    if (!("space" in workspace)) {
      return workspace;
    }
    const { id, name, space } = workspace;
    const open: OpenSpace | null = openSpace(spaces, workspace);
    if (open == null) {
      throw new Error(`writeSpaceSet: workspace "${id}" is of the unknown kind "${space.kind}"`);
    }
    const seats = workspaceSeats(spaces, workspace).map(({ leafId, tileId }: SpaceSeat) => ({ leafId, tileId }));
    const model: unknown = open.model == null ? null : open.driver.write(open.model);
    return { id, name, space: { kind: space.kind, version: open.driver.version, seats, model } };
  });
  return { activeId: set.activeId, workspaces };
}

/** The well-formed entries of a stored `seats` list, each tile once. */
function readSeats(value: unknown): ReadonlyArray<SpaceSeat> {
  const seats: Map<string, SpaceSeat> = new Map<string, SpaceSeat>();
  for (const entry of Array.isArray(value) ? (value as ReadonlyArray<unknown>) : []) {
    const { leafId, tileId } = (entry ?? {}) as { readonly leafId?: unknown; readonly tileId?: unknown };
    if (typeof leafId === "string" && typeof tileId === "string" && tileId.length > 0 && !seats.has(tileId)) {
      seats.set(tileId, { leafId, tileId, traits: {} });
    }
  }
  return [...seats.values()];
}

/** `value` as `driver` reads it, or `null`: a driver that throws can't read it either. */
function readModel(driver: AnySpaceDriver | null, value: unknown, version: number): unknown {
  try {
    const model: unknown = driver?.read(value, version) ?? null;
    return driver != null && model != null && driver.sound(model) ? model : null;
  } catch {
    return null;
  }
}

/**
 * One stored workspace of a kind of space. Where its kind is unknown here, or its model can't be read or holds other panes
 * than the ones stored beside it, it comes back as a `layout` tree of every pane either of them names, and joins `rebuilt`.
 */
function readSpace(
  spaces: SpaceRegistry,
  { id, name }: { readonly id: TilingWorkspaceId; readonly name: string },
  space: unknown,
  rebuilt: WeakSet<TilingAnyWorkspace>,
): TilingAnyWorkspace | null {
  const { kind, version, seats, model } = (space ?? {}) as { readonly [Key in keyof StoredSpaceWorkspace["space"]]?: unknown };
  if (typeof kind !== "string") {
    return null;
  }
  const stored: ReadonlyArray<SpaceSeat> = readSeats(seats);
  const driver: AnySpaceDriver | null = spaces.get(kind);
  if (driver != null && model === null && stored.length === 0) {
    return { id, name, space: { kind, model: null } };
  }
  const read: unknown = readModel(driver, model, typeof version === "number" ? version : NaN);
  const held: ReadonlyArray<SpaceSeat> = read == null ? [] : (driver?.seats(read) ?? []);
  const heldTiles: ReadonlySet<string> = new Set<string>(held.map((seat: SpaceSeat): string => seat.tileId));
  const missing: ReadonlyArray<SpaceSeat> = stored.filter((seat: SpaceSeat): boolean => !heldTiles.has(seat.tileId));
  if (read != null && missing.length === 0) {
    return { id, name, space: { kind, model: read } };
  }
  const tree: TilingAnyWorkspace = withModel<TilingAnyWorkspace>({ id, name, layout: null }, spaces.layout.build([...held, ...missing]));
  rebuilt.add(tree);
  return tree;
}

/**
 * What {@link writeSpaceSet} gave, read back and repaired, or `null` where it is no set at all. A workspace that can't be
 * read as its kind never costs the set, nor a tile. Never throws and changes nothing it is given.
 */
export function readSpaceSet(spaces: SpaceRegistry, value: unknown): SpaceSetRepair | null {
  const rebuilt: WeakSet<TilingAnyWorkspace> = new WeakSet<TilingAnyWorkspace>();
  const set = readStoredSet<TilingAnyWorkspace>(value, (entry: unknown): TilingAnyWorkspace | null => {
    const { id, name, space } = (entry ?? {}) as { readonly id?: unknown; readonly name?: unknown; readonly space?: unknown };
    if (space === undefined) {
      return readStoredWorkspace(entry);
    }
    if (typeof id !== "string" || typeof name !== "string") {
      return null;
    }
    return readSpace(spaces, { id, name }, space, rebuilt);
  });
  if (set == null) {
    return null;
  }
  const repaired: SpaceSetRepair = repairSpaceSet(spaces, set);
  // A repair keeps every workspace in its place, so the one rebuilt here is found under the id it has now. The repair may
  // have built the same one anew once more; that is still one rebuild to report.
  const ids: ReadonlySet<TilingWorkspaceId> = new Set<TilingWorkspaceId>(
    repaired.set.workspaces.filter((_, index: number): boolean => rebuilt.has(set.workspaces[index])).map(({ id }): TilingWorkspaceId => id),
  );
  return {
    set: repaired.set,
    details: [
      ...[...ids].map((workspaceId: TilingWorkspaceId): SpaceSetRepairDetail => ({ reason: "space-rebuilt", workspaceId })),
      ...repaired.details.filter(({ reason, workspaceId }: SpaceSetRepairDetail): boolean => reason !== "space-rebuilt" || !ids.has(workspaceId)),
    ],
  };
}
