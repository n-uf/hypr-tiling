import type { Strip, StripColumn } from "@n-uf/placement/strip";
import { readStoredLayoutNode } from "../persisted-shared";
import type { TilingGroupNode, TilingLayoutNode, TilingPaneSizing } from "../types";
import { layoutsEqual } from "../workspaces/equality";
import type { SpaceArrival, SpaceCargo, SpaceSeat, SpaceStack } from "./driver";
import { freeId, leafOfSeat, seatOfLeaf, seatsAreUnique, seatsOfCargo } from "./seat";

/** One column of a strip: a pane, or several stacked as tabs. */
export interface StripSpaceColumn {
  /** Unique in the strip. Of a stack, also the stack's id. */
  readonly id: string;
  /** Px, above 0. */
  readonly width: number;
  /** In tab order, at least one. */
  readonly seats: ReadonlyArray<SpaceSeat>;
  /** The tile drawn: one of `seats`. */
  readonly activeTileId: string;
  /** The pin a stack came with, kept for the split tree it may go back to. */
  readonly sizing?: TilingPaneSizing;
}

/** A scrolling strip: columns side by side, each as high as the stage. How far it is scrolled is the host's to hold. */
export interface StripModel {
  readonly columns: ReadonlyArray<StripSpaceColumn>;
}

/** How arriving panes become columns. */
export interface StripArrivalRules {
  /** The width of a column for a pane that brings no pin, px. */
  readonly columnPx: number;
  /** Whether panes may share a column. */
  readonly stacks: boolean;
}

const tileOf = (seat: SpaceSeat): string => seat.tileId;

export const holds = (column: StripSpaceColumn, tileId: string): boolean =>
  column.seats.some((seat: SpaceSeat): boolean => seat.tileId === tileId);

export const seatsOf = (model: StripModel): ReadonlyArray<SpaceSeat> =>
  model.columns.flatMap((column: StripSpaceColumn): ReadonlyArray<SpaceSeat> => column.seats);

export function stacksOf(model: StripModel): ReadonlyArray<SpaceStack> {
  return model.columns
    .filter((column: StripSpaceColumn): boolean => column.seats.length > 1)
    .map(({ id, seats, activeTileId, sizing }): SpaceStack => ({
      id,
      members: seats.map(tileOf),
      active: activeTileId,
      ...(sizing != null ? { sizing } : {}),
    }));
}

/** The model as placement's strip, keyed by tile. */
export function stripOf(model: StripModel | null): Strip<string> {
  return {
    columns: (model?.columns ?? []).map(({ id, width, seats, activeTileId }): StripColumn<string> => ({
      id,
      width,
      panes: seats.map(tileOf),
      active: activeTileId,
    })),
  };
}

/** `strip` with the seats and pins of `from`, which holds every pane of it; `null` for an empty strip. */
export function modelOf(strip: Strip<string>, from: StripModel): StripModel | null {
  if (strip.columns.length === 0) {
    return null;
  }
  const seats: ReadonlyMap<string, SpaceSeat> = new Map(seatsOf(from).map((seat: SpaceSeat): [string, SpaceSeat] => [seat.tileId, seat]));
  const pins: ReadonlyMap<string, TilingPaneSizing | undefined> = new Map(from.columns.map((column) => [column.id, column.sizing]));
  return {
    columns: strip.columns.map(({ id, width, panes, active }): StripSpaceColumn => {
      const sizing: TilingPaneSizing | undefined = panes.length > 1 ? pins.get(id) : undefined;
      return {
        id,
        width,
        seats: panes.map((tileId: string): SpaceSeat | undefined => seats.get(tileId)).filter((seat): seat is SpaceSeat => seat != null),
        activeTileId: active ?? panes[0],
        ...(sizing != null ? { sizing } : {}),
      };
    }),
  };
}

const usablePx = (px: number | undefined): number | undefined => (px != null && Number.isFinite(px) && px > 0 ? px : undefined);

const pinnedWidth = (sizing: TilingPaneSizing | undefined): number | undefined =>
  sizing?.width === "static" ? usablePx(sizing.widthPx) : undefined;

/** The width a pane asks for on arrival: its pin (a collapsed pane's from before its collapse), else its least width or the default. */
function arrivalWidth({ traits }: SpaceSeat, columnPx: number): number {
  const pinned: number | undefined = pinnedWidth(traits.collapsed === true ? traits.collapsedRestore : traits.sizing);
  return pinned ?? Math.max(columnPx, usablePx(traits.minBBoxPx?.widthPx) ?? 0);
}

/** The tile `cargo` shows: a stack's active one, or its first where it holds no such tile. */
function shownOf(cargo: SpaceCargo): string {
  if (cargo.kind === "pane") {
    return cargo.seat.tileId;
  }
  return (cargo.seats.find((seat: SpaceSeat): boolean => seat.tileId === cargo.activeTileId) ?? cargo.seats[0]).tileId;
}

/** The columns `cargo` fills: one, or a stack's panes a column each where the strip stacks none. */
function columnsOf(cargo: SpaceCargo, taken: ReadonlySet<string>, rules: StripArrivalRules): ReadonlyArray<StripSpaceColumn> {
  const seats: ReadonlyArray<SpaceSeat> = seatsOfCargo(cargo);
  if (cargo.kind === "stack" && seats.length > 1 && rules.stacks) {
    const width: number = pinnedWidth(cargo.sizing) ?? Math.max(...seats.map((seat: SpaceSeat): number => arrivalWidth(seat, rules.columnPx)));
    const pin = cargo.sizing != null ? { sizing: cargo.sizing } : {};
    return [{ id: freeId(cargo.id, taken), width, seats, activeTileId: shownOf(cargo), ...pin }];
  }
  const used: Set<string> = new Set<string>(taken);
  return seats.map((seat: SpaceSeat): StripSpaceColumn => {
    const id: string = freeId(`column:${seat.tileId}`, used);
    used.add(id);
    return { id, width: arrivalWidth(seat, rules.columnPx), seats: [seat], activeTileId: seat.tileId };
  });
}

/**
 * `model` with `cargo` at `at`. A strip has no rows, so a pane that arrives above a pane stands before its column and one
 * below it after; where the strip stacks none, one that arrives into a pane stands after it too.
 */
export function insertInto(model: StripModel | null, cargo: SpaceCargo, at: SpaceArrival, rules: StripArrivalRules): StripModel {
  const columns: ReadonlyArray<StripSpaceColumn> = model?.columns ?? [];
  const target: number = "tileId" in at ? columns.findIndex((column: StripSpaceColumn): boolean => holds(column, at.tileId)) : -1;
  if (at.kind === "into" && rules.stacks && target >= 0) {
    const seats: ReadonlyArray<SpaceSeat> = seatsOfCargo(cargo);
    const activeTileId: string = shownOf(cargo);
    return {
      columns: columns.map((column: StripSpaceColumn, index: number): StripSpaceColumn =>
        index === target ? { ...column, seats: [...column.seats, ...seats], activeTileId } : column,
      ),
    };
  }
  const arriving = columnsOf(cargo, new Set<string>(columns.map((column: StripSpaceColumn): string => column.id)), rules);
  const before: boolean = at.kind === "beside" && (at.side === "left" || at.side === "top");
  const index: number = at.kind === "start" ? 0 : target < 0 ? columns.length : before ? target : target + 1;
  return { columns: [...columns.slice(0, index), ...arriving, ...columns.slice(index)] };
}

/** Whether every column has an id of its own, a width and a drawn pane, and no pane sits twice. */
export function soundStrip(model: StripModel): boolean {
  const ids: ReadonlySet<string> = new Set<string>(model.columns.map((column: StripSpaceColumn): string => column.id));
  return (
    model.columns.length > 0 &&
    ids.size === model.columns.length &&
    !ids.has("") &&
    model.columns.every((column: StripSpaceColumn): boolean => usablePx(column.width) != null && holds(column, column.activeTileId)) &&
    seatsAreUnique(seatsOf(model))
  );
}

/** A column's panes as the tab group they would be in a split tree, so that the tree's reader and comparison do for both. */
const slotOf = ({ id, seats, activeTileId, sizing }: StripSpaceColumn): TilingGroupNode => ({
  kind: "group",
  id,
  members: seats.map(leafOfSeat),
  activeMemberId: seats.find((seat: SpaceSeat): boolean => seat.tileId === activeTileId)?.leafId ?? "",
  ...(sizing != null ? { sizing } : {}),
});

/** The model as stored. */
export function writeStrip(model: StripModel): unknown {
  return { columns: model.columns.map((column: StripSpaceColumn) => ({ id: column.id, width: column.width, slot: slotOf(column) })) };
}

export function sameStrip(a: StripModel, b: StripModel): boolean {
  const sameColumn = (column: StripSpaceColumn, index: number): boolean =>
    column.width === b.columns[index].width && layoutsEqual(slotOf(column), slotOf(b.columns[index]));
  return a === b || (a.columns.length === b.columns.length && a.columns.every(sameColumn));
}

function readColumn(value: unknown): StripSpaceColumn | null {
  const { id, width, slot } = (value ?? {}) as { readonly id?: unknown; readonly width?: unknown; readonly slot?: unknown };
  const group: TilingLayoutNode | null = readStoredLayoutNode(slot);
  if (typeof id !== "string" || typeof width !== "number" || group?.kind !== "group") {
    return null;
  }
  const seats: ReadonlyArray<SpaceSeat> = group.members.map(seatOfLeaf);
  const active: SpaceSeat | undefined = seats.find((seat: SpaceSeat): boolean => seat.leafId === group.activeMemberId);
  if (active == null) {
    return null;
  }
  return { id, width, seats, activeTileId: active.tileId, ...(group.sizing != null ? { sizing: group.sizing } : {}) };
}

/** What {@link writeStrip} gave, or `null` where any part of it is not what it should be. */
export function readStrip(value: unknown): StripModel | null {
  const stored: unknown = (value as { readonly columns?: unknown } | null | undefined)?.columns;
  if (!Array.isArray(stored)) {
    return null;
  }
  const columns: ReadonlyArray<StripSpaceColumn | null> = stored.map(readColumn);
  return columns.every((column): column is StripSpaceColumn => column != null) ? { columns } : null;
}
