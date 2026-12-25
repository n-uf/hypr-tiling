import type { Rect } from "@n-uf/placement";
import type { PlacementContext, PlacementLayout, PlacementSolver, PlacementSubject } from "@n-uf/placement/solver";
import { scrollingStrip, type Strip, type StripPlace, type StripRefusal } from "@n-uf/placement/strip";
import { paneLeastSize, positivePx, tileSizingEntryForSource } from "../least-size";
import { splitBoundaryGutterPx } from "../pane-sizing";
import type { TilingFitToContent, TilingLeafNode, TilingPaneFit } from "../types";
import type { SpaceArrival, SpaceCargo, SpaceChange, SpaceContext, SpaceDriver, SpaceHandle, SpaceSeat } from "./driver";
import {
  holds,
  insertInto,
  modelOf,
  readStrip,
  sameStrip,
  seatsOf,
  soundStrip,
  stacksOf,
  stripOf,
  writeStrip,
  type StripArrivalRules,
  type StripModel,
  type StripSpaceColumn,
} from "./strip-model";

/** Options of {@link stripSpaceDriver}. */
export interface StripSpaceOptions {
  /** The width of a column for a pane that brings no pin, px. Default 480. */
  readonly columnPx?: number;
  /** Whether panes may share a column as tabs. Default true. */
  readonly stacks?: boolean;
  /** The width of a drop zone past the last column, px. Default 0: none. */
  readonly appendPx?: number;
}

type Model = StripModel | null;
type Layout = PlacementLayout<string>;
type Context<S> = PlacementContext<S, string, Layout>;
type Solver<S> = PlacementSolver<S, string, StripPlace, Layout, StripRefusal>;

const VERSION: number = 1;

/** The least and most size of a column: the largest its panes ask for, so switching tabs never moves it. */
interface ColumnBounds {
  readonly leastWidth: number;
  readonly mostWidth: number;
}

/** A pane as its size rules read it. A strip draws no pane collapsed, so a collapse asks for nothing here. */
const openLeaf = ({ leafId, tileId, traits }: SpaceSeat): TilingLeafNode => ({
  kind: "leaf",
  id: leafId,
  tileId,
  ...(traits.minBBoxPx != null ? { minBBoxPx: traits.minBBoxPx } : {}),
});

const leastOf = (seat: SpaceSeat, { config, tiles }: SpaceContext): { readonly width: number; readonly height: number } =>
  paneLeastSize(openLeaf(seat), config, tiles)(seat.tileId);

function boundsOf(column: StripSpaceColumn, context: SpaceContext): ColumnBounds {
  const least: ReadonlyArray<number> = column.seats.map((seat: SpaceSeat): number => leastOf(seat, context).width);
  const caps = tileSizingEntryForSource(context.tiles).map;
  const most: ReadonlyArray<number> = column.seats.map(
    (seat: SpaceSeat): number => positivePx(caps?.get(seat.tileId)?.maxBBoxPx?.widthPx) ?? Infinity,
  );
  return { leastWidth: Math.max(1, ...least), mostWidth: Math.max(...most) };
}

/** `width` within the column's bounds; the least wins. */
const bounded = (width: number, { leastWidth, mostWidth }: ColumnBounds): number => Math.max(leastWidth, Math.min(mostWidth, width));

const gapOf = ({ config }: SpaceContext): number => splitBoundaryGutterPx(config.gapPx, config.handleSizePx);

/** `model` with each column's width from `widthOf`; the same object where none changes. */
function withWidths(model: StripModel, widthOf: (column: StripSpaceColumn, index: number) => number): StripModel {
  const columns: ReadonlyArray<StripSpaceColumn> = model.columns.map((column: StripSpaceColumn, index: number): StripSpaceColumn => {
    const width: number = widthOf(column, index);
    return width === column.width ? column : { ...column, width };
  });
  return columns.every((column: StripSpaceColumn, index: number): boolean => column === model.columns[index]) ? model : { columns };
}

/**
 * placement's strip solver with the seats kept beside it. No column is drawn under its panes' least width; a state holds
 * the columns' own widths, so a least width goes with the pane that asks for it.
 */
function solver(context: SpaceContext, stacks: boolean, appendPx: number): Solver<Model> {
  const inner: Solver<Strip<string>> = scrollingStrip<string>({ gap: gapOf(context), stacks, append: appendPx });

  const strips: WeakMap<StripModel, Strip<string>> = new WeakMap();
  const nothing: Strip<string> = stripOf(null);
  const of = (model: Model): Strip<string> => {
    if (model == null) {
      return nothing;
    }
    let strip: Strip<string> | undefined = strips.get(model);
    if (strip == null) {
      strip = stripOf(withWidths(model, (column): number => Math.max(column.width, boundsOf(column, context).leastWidth)));
      strips.set(model, strip);
    }
    return strip;
  };
  /** `drag` over strips, each state's as `strip` gives it: `of` for what is drawn, `stripOf` for what is stored. */
  const within = ({ lift, base, ...drag }: Context<Model>, strip: (model: Model) => Strip<string>): Context<Strip<string>> => ({
    ...drag,
    lift: { state: strip(lift.state), layout: lift.layout },
    base: { state: strip(base.state), layout: base.layout },
  });

  return {
    solve: (model: Model, area: Rect): Layout => inner.solve(of(model), area),
    candidates: (drag, basis) => inner.candidates(within(drag, of), basis),
    preview(drag, place) {
      const lift: Model = drag.lift.state;
      const seen = inner.preview(within(drag, stripOf), place);
      if (seen == null || lift == null) {
        return null;
      }
      if (seen.refusal != null) {
        return { ...seen, state: lift };
      }
      // A least width follows its pane into another column, so the layout is the new state's own.
      const next: Model = modelOf(seen.state, lift);
      const layout: Layout = inner.solve(of(next), drag.area);
      const subjectKey: string = drag.subject.kind === "pane" ? drag.subject.pane : drag.subject.stack.active;
      const active: string | undefined = next?.columns.find((column: StripSpaceColumn): boolean => holds(column, subjectKey))?.activeTileId;
      return { state: next, layout, refusal: null, landing: active != null ? (layout.panes.get(active) ?? null) : null };
    },
    release: (model: Model, subject: PlacementSubject<string>): Model =>
      model == null ? null : modelOf(inner.release(stripOf(model), subject), model),
    subjects: (model: Model) => inner.subjects(of(model)),
    placeKey: (place: StripPlace): string => inner.placeKey(place),
    arrangement: (model: Model): string => inner.arrangement(of(model)),
    stackOf: (model: Model, tileId: string) => inner.stackOf?.(of(model), tileId) ?? null,
    withholds: false,
  };
}

function remove(model: StripModel, tileIds: ReadonlyArray<string>): Model {
  const present: ReadonlyArray<string> = seatsOf(model)
    .map((seat: SpaceSeat): string => seat.tileId)
    .filter((tileId: string): boolean => tileIds.includes(tileId));
  if (present.length === 0) {
    return model;
  }
  const inner: Solver<Strip<string>> = scrollingStrip<string>();
  return modelOf(
    present.reduce((strip: Strip<string>, pane: string): Strip<string> => inner.release(strip, { kind: "pane", pane }), stripOf(model)),
    model,
  );
}

/** The gutter right of each column; the last one's lies inside its edge, where the content ends. */
function handles(model: StripModel, layout: Layout, context: SpaceContext): ReadonlyArray<SpaceHandle> {
  const grip: number = gapOf(context);
  return model.columns.flatMap((column: StripSpaceColumn, index: number): ReadonlyArray<SpaceHandle> => {
    const pane: Rect | undefined = layout.panes.get(column.activeTileId);
    if (pane == null) {
      return [];
    }
    const x: number = pane.x + pane.width - (index === model.columns.length - 1 ? grip : 0);
    return [{ id: column.id, rect: { x, y: pane.y, width: grip, height: pane.height }, axis: "x" }];
  });
}

/** The first pane the stage is too low for. Widths are never short: a column is at least as wide as its panes need. */
function firstLow(model: StripModel, context: SpaceContext): TilingPaneFit | null {
  const gets: number | undefined = positivePx(context.area.height);
  if (gets == null) {
    return null;
  }
  for (const seat of seatsOf(model)) {
    const needs: number = leastOf(seat, context).height;
    if (needs > gets) {
      return { code: "fit", pane: seat.tileId, dimension: "height", needs, gets };
    }
  }
  return null;
}

/**
 * Each column as wide as its widest pane asks, within its bounds; one whose panes ask for nothing keeps its width. The
 * columns that grow share the room left on the stage, if any. A stage without a size fits nothing and asks no pane.
 */
function fit(model: StripModel, { natural, grows, axes = "both" }: TilingFitToContent, context: SpaceContext): SpaceChange<StripModel> {
  if (positivePx(context.area.width) == null || positivePx(context.area.height) == null) {
    return { model, short: null };
  }
  if (axes === "vertical") {
    return { model, short: firstLow(model, context) };
  }
  const bounds: ReadonlyArray<ColumnBounds> = model.columns.map((column: StripSpaceColumn): ColumnBounds => boundsOf(column, context));
  const asked: ReadonlyArray<number> = model.columns.map((column: StripSpaceColumn, index: number): number => {
    const widest: number = Math.max(0, ...column.seats.map((seat: SpaceSeat): number => natural(seat.tileId).width).filter(Number.isFinite));
    return bounded(widest > 0 ? widest : column.width, bounds[index]);
  });
  const growing: ReadonlyArray<boolean> = model.columns.map((column: StripSpaceColumn): boolean =>
    column.seats.some((seat: SpaceSeat): boolean => grows?.(seat.tileId, "width") === true),
  );
  const used: number = asked.reduce((sum: number, width: number): number => sum + width, 0) + gapOf(context) * (asked.length - 1);
  const share: number = Math.max(0, context.area.width - used) / Math.max(1, growing.filter(Boolean).length);
  return {
    model: withWidths(model, (_column, index: number): number => (growing[index] ? bounded(asked[index] + share, bounds[index]) : asked[index])),
    short: axes === "horizontal" ? null : firstLow(model, context),
  };
}

/**
 * A scrolling strip as a kind of space, on placement's `scrollingStrip`: columns of their own widths, side by side, as high
 * as the stage. Handles are column ids. Layouts, handles and drops are in content coordinates; the host scrolls, and tells
 * a drag how far.
 */
export function stripSpaceDriver(options: StripSpaceOptions = {}): SpaceDriver<StripModel, StripPlace, Layout, StripRefusal> {
  const { stacks = true, appendPx = 0, columnPx = 480 } = options;
  const rules: StripArrivalRules = { columnPx, stacks };
  const insert = (model: Model, cargo: SpaceCargo, at: SpaceArrival): StripModel => insertInto(model, cargo, at, rules);
  return {
    kind: "strip",
    version: VERSION,
    seats: seatsOf,
    stacks: stacksOf,
    insert,
    remove,
    build: (seats: ReadonlyArray<SpaceSeat>): Model =>
      seats.reduce((model: Model, seat: SpaceSeat): Model => insert(model, { kind: "pane", seat }, { kind: "end" }), null),
    sound: soundStrip,
    solver: (context: SpaceContext): Solver<Model> => solver(context, stacks, appendPx),
    write: writeStrip,
    read: (value: unknown, version: number): Model => (version === VERSION ? readStrip(value) : null),
    same: sameStrip,
    resize: {
      handles,
      drag(model: StripModel, handleId: string, deltaPx: number, context: SpaceContext): StripModel {
        if (!Number.isFinite(deltaPx) || deltaPx === 0) {
          return model;
        }
        return withWidths(model, (column): number => {
          if (column.id !== handleId) {
            return column.width;
          }
          const bounds: ColumnBounds = boundsOf(column, context);
          return bounded(Math.max(column.width, bounds.leastWidth) + deltaPx, bounds);
        });
      },
    },
    fit,
  };
}
