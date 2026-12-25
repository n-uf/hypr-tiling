import { paneOwnedFields } from "../split/leaf-fields";
import type { TilingLeafNode } from "../types";
import type { SpaceCargo, SpaceSeat } from "./driver";

/** A leaf as a seat: its ids, and every other field it sets as its traits. */
export function seatOfLeaf(leaf: TilingLeafNode): SpaceSeat {
  return { leafId: leaf.id, tileId: leaf.tileId, traits: paneOwnedFields(leaf) };
}

/** The leaf {@link seatOfLeaf} read, field for field. */
export function leafOfSeat(seat: SpaceSeat): TilingLeafNode {
  return { kind: "leaf", id: seat.leafId, tileId: seat.tileId, ...seat.traits };
}

/** The seats `cargo` brings, in tab order. */
export function seatsOfCargo(cargo: SpaceCargo): ReadonlyArray<SpaceSeat> {
  return cargo.kind === "pane" ? [cargo.seat] : cargo.seats;
}

/** `base`, or `base:2`, `base:3`… where it is taken. */
export function freeId(base: string, taken: ReadonlySet<string>): string {
  let id: string = base;
  for (let n: number = 2; taken.has(id); n += 1) {
    id = `${base}:${n}`;
  }
  return id;
}

/** Whether every leaf id and every tile id is there and names one seat. */
export function seatsAreUnique(seats: ReadonlyArray<SpaceSeat>): boolean {
  const leafIds: Set<string> = new Set<string>(seats.map((seat: SpaceSeat): string => seat.leafId));
  const tileIds: Set<string> = new Set<string>(seats.map((seat: SpaceSeat): string => seat.tileId));
  return leafIds.size === seats.length && tileIds.size === seats.length && !leafIds.has("") && !tileIds.has("");
}
