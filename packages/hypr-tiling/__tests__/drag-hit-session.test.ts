/**
 * The drag's hit session (`nextDragHitSession`): built once per drag, its parts measured once at the lift; kept through
 * a new `config` object with the same values and a preview switched mid-drag; rebuilt from the lift's part measures,
 * on the same basis and with no DOM read, when the layout or the viewport itself changes under the drag.
 */
import { measureDragPartGeometry, nextDragHitSession, type DragHitInputs, type DragHitSession } from "../react/tiling-renderer";
import { TILING_INTERACTION_CAPABILITY_DEFAULTS } from "../engine/interaction-capabilities";
import { tilingDragParts, type TilingDragPartGeometry } from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode } from "../engine/types";
import { paintedSpines } from "@n-uf/placement/tiling";
import { goldenTrees } from "./golden/cases";

const L = (id: string, tileId: string): TilingLayoutNode => ({ kind: "leaf", id, tileId }) as TilingLayoutNode;
const layout: TilingLayoutNode = { kind: "split", id: "root", axis: "horizontal", ratio: 0.5, first: L("la", "a"), second: { kind: "split", id: "right", axis: "vertical", ratio: 0.5, first: L("lb", "b"), second: L("lc", "c") } } as TilingLayoutNode;
const config: TilingLayoutConfig = { gapPx: 6, minPaneSizePx: 96, handleSizePx: 4 };

const inputsOf = (more: Partial<DragHitInputs> = {}): DragHitInputs => ({
  layout,
  config,
  width: 1000,
  height: 700,
  basis: "lift",
  geometry: TILING_INTERACTION_CAPABILITY_DEFAULTS.dropHitZoneGeometry,
  gated: new Set<string>(),
  grouping: true,
  footprints: new Map(),
  foldOrder: [],
  ...more,
});

/** A counting measure: how often the parts were read from the DOM. */
function counted(): { measure: () => TilingDragPartGeometry; calls: () => number } {
  let n = 0;
  const parts: TilingDragPartGeometry = { bands: new Map([["b", [{ left: 0, top: 0, right: 0, height: 30 }]]]) };
  return { measure: (): TilingDragPartGeometry => (n++, parts), calls: (): number => n };
}

describe("the drag's hit session", (): void => {
  it("is built once per drag: re-renders, a new config object with the same values and a preview switch keep it", (): void => {
    const m = counted();
    const first: DragHitSession | null = nextDragHitSession(null, inputsOf(), "la", undefined, m.measure);
    expect(first).not.toBeNull();
    let s: DragHitSession | null = first;
    for (const inputs of [inputsOf(), inputsOf({ config: { ...config } }), inputsOf({ basis: "base" }), inputsOf()]) {
      s = nextDragHitSession(s, inputs, "la", undefined, m.measure);
      expect(s).toBe(first);
    }
    expect(s!.basis).toBe("lift");
    expect(m.calls()).toBe(1);
  });

  it("the machine leaves the subject out where the render names it \"pane\": one session for both", (): void => {
    const m = counted();
    const first = nextDragHitSession(null, inputsOf(), "la", undefined, m.measure);
    expect(nextDragHitSession(first, inputsOf(), "la", "pane", m.measure)).toBe(first);
    expect(m.calls()).toBe(1);
  });

  it("a new layout or viewport rebuilds the hit from the lift's part measures, on the same basis, reading no DOM", (): void => {
    const m = counted();
    const first = nextDragHitSession(null, inputsOf({ basis: "base" }), "la", undefined, m.measure)!;
    // The same tree handed back as a new object is the same layout: the drag keeps its hit and its hold.
    const copy = JSON.parse(JSON.stringify(layout)) as TilingLayoutNode;
    expect(nextDragHitSession(first, inputsOf({ layout: { ...(layout as object) } as TilingLayoutNode }), "la", undefined, m.measure)).toBe(first);
    expect(nextDragHitSession(first, inputsOf({ layout: copy }), "la", undefined, m.measure)).toBe(first);
    // Another tree rebuilds it.
    const right = (layout as Extract<TilingLayoutNode, { kind: "split" }>).second as Extract<TilingLayoutNode, { kind: "split" }>;
    const reshaped = { ...(layout as object), second: { ...right, axis: "horizontal" } } as TilingLayoutNode;
    const moved = nextDragHitSession(first, inputsOf({ layout: reshaped, basis: "lift" }), "la", undefined, m.measure)!;
    expect(moved).not.toBe(first);
    expect(moved.drag[moved.hit.basis].layout.get("b")).not.toEqual(first.drag[first.hit.basis].layout.get("b"));
    expect(moved.parts).toBe(first.parts);
    expect(moved.basis).toBe("base");
    const resized = nextDragHitSession(moved, inputsOf({ layout: moved.layout, width: 1200 }), "la", undefined, m.measure)!;
    expect(resized).not.toBe(moved);
    expect(resized.parts).toBe(first.parts);
    expect(resized.drag[resized.hit.basis].layout.get("b")!.width).toBeGreaterThan(moved.drag[moved.hit.basis].layout.get("b")!.width);
    const other = nextDragHitSession(resized, inputsOf({ layout: resized.layout, width: 1200, config: { ...config, gapPx: 12 } }), "la", undefined, m.measure)!;
    expect(other).not.toBe(resized);
    expect(m.calls()).toBe(1);
  });

  it("each group's tab strip is measured with its own tabs: a tab with no measure takes the mean of its own group's", (): void => {
    const G = (id: string, members: TilingLayoutNode[]): TilingLayoutNode => ({ kind: "group", id, members, activeMemberId: (members[0] as { id: string }).id }) as TilingLayoutNode;
    const two: TilingLayoutNode = { kind: "split", id: "root", axis: "horizontal", ratio: 0.5, first: G("g1", [L("la", "a"), L("lb", "b")]), second: G("g2", [L("lc", "c"), L("ld", "d")]) } as TilingLayoutNode;
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top }) as DOMRect;
    // g1's tabs are 100 px wide, g2's 300 px.
    const port = {
      measureGroupTabStripRect: (id: string) => (id === "g1" ? rect(0, 0, 500, 30) : rect(500, 0, 500, 30)),
      measureGroupTabMemberRects: (id: string) =>
        id === "g1"
          // eslint-disable-next-line @typescript-eslint/no-misused-spread -- rect() builds a plain object typed as DOMRect; there is no prototype to lose
          ? [{ index: 0, ...rect(0, 0, 100, 30) }, { index: 1, ...rect(104, 0, 100, 30) }]
          // eslint-disable-next-line @typescript-eslint/no-misused-spread -- as above
          : [{ index: 0, ...rect(500, 0, 300, 30) }],
      measureGroupDropTargetRects: () => [],
    };
    const footprints = new Map([["la", { left: 0, top: 0, width: 500, height: 700 }], ["lc", { left: 500, top: 0, width: 500, height: 700 }]]);
    const geometry = measureDragPartGeometry(port, inputsOf({ layout: two, footprints }), { x: 0, y: 0, scale: 1 });
    expect([...geometry.strips!.get("g1")!.widths.keys()].sort()).toEqual(["a", "b"]);
    expect([...geometry.strips!.get("g2")!.widths.keys()]).toEqual(["c"]);
    // "d" has no measure: it takes g2's mean (300), not one across both groups.
    const parts = tilingDragParts(geometry)(two, "c", { x: 500, y: 0, width: 1000, height: 700 });
    const slots = parts.find((p) => p.key === "strip")!.slots!;
    expect(slots[0]!.width).toBe(300);
    expect(slots[1]!.width).toBe(300);
  });

  // A drag starts at home when there is one. Whatever point the first move lands on, the read is the hit's read from
  // home at that point. Over a strip of the lift: the hold stays home, the frame stays the lift, the strip is named,
  // and a park there opens it after the usual wait. A rebuilt session is not primed.
  describe("where a session's hold starts", (): void => {
    const PHONE: TilingLayoutConfig = { gapPx: 2, minPaneSizePx: 180, handleSizePx: 2, fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 } };
    const RICH: TilingLayoutNode = goldenTrees().find((t) => t.name === "rich-117")!.tree;
    /** rich-117 at 740 x 360 on the phone config, on the base basis (the snap preview). */
    const rich = (more: Partial<DragHitInputs> = {}): DragHitInputs => inputsOf({ layout: RICH, config: PHONE, width: 740, height: 360, basis: "base", ...more });
    /** A point on the first strip the lift paints, and that strip's pane. */
    const onLiftStrip = (s: DragHitSession): { pane: string; at: { x: number; y: number } } => {
      const [pane, r] = [...paintedSpines(s.drag.lift)][0]!;
      return { pane, at: { x: r.x + 20, y: r.y + r.height / 2 } };
    };

    it("a pickup's first move onto a strip of the lift (rich-117, 740 x 360, phone, L-A) holds home and names the strip", (): void => {
      const s = nextDragHitSession(null, rich(), "L-A", undefined, counted().measure)!;
      const { pane, at } = onLiftStrip(s);
      // From nothing held the base is drawn there, and the hold is the place beside C, not home.
      expect(s.hit.hold(null, at)?.place).toBe("beside:left:C");
      const read = s.hit.read({ shown: null }, at);
      expect([read.held, read.folded?.pane]).toEqual([{ kind: "home" }, pane]);
    });

    it("rich-117 (740 x 360, phone, L-A): pressed inside home under a strip the base paints, the first read at the press point stays home", (): void => {
      const s = nextDragHitSession(null, rich(), "L-A", undefined, counted().measure)!;
      const home = s.hit.home!;
      const press = { x: home.x + 20, y: home.y + 10 };
      // The base paints a strip over the press point; the lift, drawn at home, does not.
      const over = (frame: typeof s.drag.lift): boolean =>
        [...paintedSpines(frame).values()].some((r) => press.x >= r.x && press.x <= r.x + r.width && press.y >= r.y && press.y <= r.y + r.height);
      expect([over(s.drag.base), over(s.drag.lift)]).toEqual([true, false]);
      expect(s.hit.read({ shown: null }, press)).toEqual({ held: { kind: "home" }, refused: null, mark: null, folded: null });
    });

    it("a rebuilt session (a new stage size) is not primed: the same kind of point is read from nothing held", (): void => {
      const m = counted();
      const first = nextDragHitSession(null, rich(), "L-A", undefined, m.measure)!;
      const rebuilt = nextDragHitSession(first, rich({ width: 741 }), "L-A", undefined, m.measure)!;
      expect(rebuilt).not.toBe(first);
      const { at } = onLiftStrip(rebuilt);
      // From nothing held the hold there is the place beside C; primed, it would stay home.
      expect(rebuilt.hit.hold(null, at)?.place).toBe("beside:left:C");
      // The hold starts there (`from`), so the first read holds nothing yet: not home.
      expect(rebuilt.hit.read({ shown: null }, at)).toMatchObject({ held: null, refused: null, folded: null });
    });

    it("a pane carried in (rich-117, L-A carried) is not primed: its first read over a strip of the lift is the read from nothing held", (): void => {
      const s = nextDragHitSession(null, rich({ carried: ["A"] }), "L-A", undefined, counted().measure)!;
      expect(s.carried).toEqual(["A"]);
      const { at } = onLiftStrip(s);
      // From nothing held the hold there is the place beside C; from home it would stay home.
      expect(s.hit.hold(null, at)?.place).toBe("beside:left:C");
      // The hold starts there (`from`), so the first read holds nothing yet: not home.
      expect(s.hit.read({ shown: null }, at)).toMatchObject({ held: null, refused: null, folded: null });
    });
  });

  it("a new drag (another pane) measures its parts anew", (): void => {
    const m = counted();
    const first = nextDragHitSession(null, inputsOf(), "la", undefined, m.measure);
    const next = nextDragHitSession(first, inputsOf(), "lb", undefined, m.measure);
    expect(next).not.toBe(first);
    expect(m.calls()).toBe(2);
  });
});
