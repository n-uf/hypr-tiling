import type { PlacementLayout } from "@n-uf/placement/solver";
import { neighbor } from "@n-uf/placement/tiling";
import type { TilingFocusDirection } from "../types";
import type { SpaceContext, SpaceDriver } from "./driver";

/** The tile focus moves to from `from` in `direction`, by the kind's own rule or else the nearest pane drawn that way. */
export function spaceNeighbor<TModel, TPlace, TLayout extends PlacementLayout<string>>(
  driver: SpaceDriver<TModel, TPlace, TLayout>,
  model: TModel,
  from: string,
  direction: TilingFocusDirection,
  context: SpaceContext,
): string | null {
  const layout: TLayout = driver.solver(context).solve(model, context.area, context.keepOpen);
  return driver.neighbor != null ? driver.neighbor(model, layout, from, direction) : neighbor(layout.panes, from, direction);
}
