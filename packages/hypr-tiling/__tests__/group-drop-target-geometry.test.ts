/**
 * What a host's `groupDropTargetRef` element claims in its pane: its own rect, and only when it is a title bar by
 * the one shared rule (it starts within 4 px of the pane's top and spans at least 60 % of the pane's width) the whole
 * head row, full width, from the pane's top to the element's bottom. Everywhere else the pane reads as if no element
 * were registered: the centre stays `swap`, the edge bands stay `beside`.
 *
 * The oracle below states the rule with its own numbers (4 px, 60 %), not the library's constants, so moving the
 * threshold in the library turns this red.
 */
import { describe, expect, it } from "@jest/globals";
import { measureDragPartGeometry, nextDragHitSession, type DragHitInputs } from "../react/tiling-renderer";
import { TILING_INTERACTION_CAPABILITY_DEFAULTS } from "../engine/interaction-capabilities";
import type { TilingDragPartGeometry } from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode } from "../engine/types";

const STAGE_H = 800;
const config: TilingLayoutConfig = { gapPx: 0, minPaneSizePx: 20, handleSizePx: 0 };

const leaf = (id: string, tileId: string): TilingLayoutNode => ({ kind: "leaf", id, tileId }) as TilingLayoutNode;

/** A pane "needs" on top (`needsH` tall, the stage's whole width), two panes below it; "l-next" is the one dragged. */
const treeOf = (needsH: number, grouped: boolean = false): TilingLayoutNode =>
  ({
    kind: "split",
    id: "root",
    axis: "vertical",
    ratio: needsH / STAGE_H,
    // With `grouped`, the pane is the active member of a two-member group (a tab strip over it).
    first: grouped
      ? { kind: "group", id: "g", members: [leaf("l-needs", "needs"), leaf("l-m2", "m2")], activeMemberId: "l-needs" }
      : leaf("l-needs", "needs"),
    second: { kind: "split", id: "low", axis: "horizontal", ratio: 0.5, first: leaf("l-a", "a"), second: leaf("l-next", "next") },
  }) as TilingLayoutNode;

const inputsOf = (layout: TilingLayoutNode, width: number, footprints: DragHitInputs["footprints"]): DragHitInputs => ({
  layout,
  config,
  width,
  height: STAGE_H,
  basis: "lift",
  geometry: TILING_INTERACTION_CAPABILITY_DEFAULTS.dropHitZoneGeometry,
  gated: new Set<string>(),
  grouping: true,
  footprints,
  foldOrder: [],
});

const domRect = (x: number, y: number, w: number, h: number): DOMRect =>
  ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y }) as DOMRect;

/** A rect in the pane's own px (x, y from the pane's top-left corner). */
interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The pane "needs" at `width` x `height`, with a host element at `element` (pane px), or none. With `stripPx` the pane
 * is the active member of a group whose tab strip (that tall, across the pane's top) is drawn over it, and the
 * element's px are still from the group's top edge.
 */
function paneWith(width: number, height: number, element: Box | null, stripPx: number | null = null) {
  const layout: TilingLayoutNode = treeOf(height, stripPx != null);
  const probe = nextDragHitSession(null, inputsOf(layout, width, new Map()), "l-next", undefined, () => ({}))!;
  const lift = probe.drag.lift.layout;
  const toId = (tile: string): string => (tile === "needs" ? "l-needs" : tile === "m2" ? "l-m2" : tile === "a" ? "l-a" : "l-next");
  const footprints = new Map([...lift].map(([tile, r]) => [toId(tile), { left: r.x, top: r.y, width: r.width, height: r.height }]));
  const slot = footprints.get("l-needs")!;
  const rect: DOMRect | null = element == null ? null : domRect(slot.left + element.x, slot.top + element.y, element.width, element.height);
  const strip: DOMRect | null = stripPx == null ? null : domRect(slot.left, slot.top, slot.width, stripPx);
  const port = {
    measureGroupTabStripRect: (): DOMRect | null => strip,
    measureGroupTabMemberRects: () => [],
    measureGroupDropTargetRects: (leafId: string): DOMRect[] => (leafId === "l-needs" && rect != null ? [rect] : []),
  };
  const inputs = inputsOf(layout, width, footprints);
  const parts: TilingDragPartGeometry = measureDragPartGeometry(port, inputs, { x: 0, y: 0, scale: 1 });
  const session = nextDragHitSession(null, inputs, "l-next", undefined, () => parts)!;
  const pane = session.drag.lift.layout.get("needs")!;
  return {
    pane: { width: pane.width, height: pane.height },
    /** The place read at a point given in the pane's px, e.g. `join:needs`, or `none`. */
    placeAt: (p: { x: number; y: number }): string => session.hit.placeAt({ x: pane.x + p.x, y: pane.y + p.y }) ?? "none",
    refusedAt: (p: { x: number; y: number }): boolean =>
      session.hit.read({ shown: null }, { x: pane.x + p.x, y: pane.y + p.y }).refused != null,
  };
}

const kindOf = (place: string): string => place.split(":")[0]!;

/** The rule, with its own numbers: is `el` a title bar of a pane `width` wide? */
const isTitleBar = (width: number, el: Box): boolean => el.y >= -0.5 && el.y <= 4 && el.y + el.height > 0 && el.width >= 0.6 * width;

/** The rects an element claims in a pane of this width: its own, plus the head row when it is a title bar. */
const claimsOf = (width: number, el: Box): Box[] =>
  isTitleBar(width, el) ? [el, { x: 0, y: 0, width, height: el.y + el.height }] : [el];

const inBox = (p: { x: number; y: number }, b: Box): boolean => p.x > b.x && p.x < b.x + b.width && p.y > b.y && p.y < b.y + b.height;
/** A point within `eps` of a rect's edge line is a boundary point: its side is the hit model's own tie-break. */
const nearEdge = (p: { x: number; y: number }, b: Box, eps: number): boolean =>
  (Math.abs(p.x - b.x) < eps || Math.abs(p.x - (b.x + b.width)) < eps || Math.abs(p.y - b.y) < eps || Math.abs(p.y - (b.y + b.height)) < eps) &&
  p.x > b.x - eps && p.x < b.x + b.width + eps && p.y > b.y - eps && p.y < b.y + b.height + eps;

/** Points worth reading: the corners, the centre, and either side of every edge the claims draw. */
function pointsOf(width: number, height: number, claims: ReadonlyArray<Box>): Array<{ x: number; y: number }> {
  const xs = new Set<number>([0.5, 3, width * 0.25, width / 2, width - 3, width - 0.5]);
  const ys = new Set<number>([0.5, 2, height / 2, height - 3, height - 0.5]);
  for (const b of claims) {
    for (const d of [-1.5, 1.5]) {
      xs.add(b.x + d);
      xs.add(b.x + b.width + d);
      ys.add(b.y + d);
      ys.add(b.y + b.height + d);
    }
    xs.add(b.x + b.width / 2);
    ys.add(b.y + b.height / 2);
  }
  const out: Array<{ x: number; y: number }> = [];
  for (const x of xs) {
    for (const y of ys) {
      if (x > 0 && x < width && y > 0 && y < height) {
        out.push({ x, y });
      }
    }
  }
  return out;
}

/** Everything the property asserts for one pane and one element; returns the number of points checked. */
function checkCase(width: number, height: number, el: Box): { points: number; failures: string[] } {
  const withEl = paneWith(width, height, el);
  const bare = paneWith(width, height, null);
  const claims = claimsOf(width, el);
  const failures: string[] = [];
  let points = 0;
  for (const p of pointsOf(width, height, claims)) {
    if (claims.some((b) => nearEdge(p, b, 0.01))) {
      continue;
    }
    if (withEl.refusedAt(p) || bare.refusedAt(p)) {
      continue;
    }
    points++;
    const got = withEl.placeAt(p);
    const claimed = claims.some((b) => inBox(p, b));
    if (claimed) {
      if (kindOf(got) !== "join") {
        failures.push(`${width}x${height} el ${JSON.stringify(el)} at ${p.x},${p.y}: inside a claim, read ${got}`);
      }
    } else if (got !== bare.placeAt(p)) {
      failures.push(`${width}x${height} el ${JSON.stringify(el)} at ${p.x},${p.y}: outside every claim, read ${got}, the pane with no element reads ${bare.placeAt(p)}`);
    }
  }
  return { points, failures };
}

/** A small seeded generator, so a red run names the same case every time. */
function seeded(seed: number): () => number {
  let a = seed;
  return (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("a host's drop element claims its own rect, and the head row only as a title bar", (): void => {
  it("property: any pane, any element rect: a point reads join only inside a claim, and reads as the bare pane elsewhere", (): void => {
    const next = seeded(1458);
    const failures: string[] = [];
    let points = 0;
    for (let i = 0; i < 160; i++) {
      const width = 80 + Math.floor(next() * 1921);
      const height = 30 + Math.floor(next() * 371);
      const w = Math.max(4, Math.floor(next() * (width - 4)));
      const h = Math.max(4, Math.floor(next() * Math.min(height - 4, 120)));
      // Tops are drawn from the title-bar slack and a little beyond it, because that is where the rule changes.
      const y = Math.min(height - h, Math.floor(next() * 14));
      const x = Math.floor(next() * (width - w));
      const r = checkCase(width, height, { x, y, width: w, height: h });
      points += r.points;
      failures.push(...r.failures);
    }
    expect(points).toBeGreaterThan(2000);
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it("property: the corner-grip sweep (heights 30-200, grips 12-32 px, tops 0-32, right, left and middle): the same", (): void => {
    const failures: string[] = [];
    let cases = 0;
    const W = 1440;
    for (let height = 30; height <= 200; height += 10) {
      for (const size of [12, 20, 32]) {
        for (const top of [0, 4, 5, 6, 12, 32]) {
          for (const side of ["right", "left", "mid"] as const) {
            if (top + size > height) {
              continue;
            }
            const x = side === "right" ? W - 4 - size : side === "left" ? 4 : W / 2 - size / 2;
            cases++;
            failures.push(...checkCase(W, height, { x, y: top, width: size, height: size }).failures);
          }
        }
      }
    }
    expect(cases).toBeGreaterThan(200);
    expect(failures.slice(0, 5)).toEqual([]);
  });

  describe("pinned rows", (): void => {
    const W = 1000;
    const H = 120;
    const bar = (width: number, y: number, height = 28): Box => ({ x: (W - width) / 2, y, width, height });

    it.each([
      [590, "59 %", "own rect only"],
      [600, "60 %", "the head row"],
      [610, "61 %", "the head row"],
    ])("an element %d px wide in a 1000 px pane (%s) claims %s", (width: number, _share: string, claim: string): void => {
      const pane = paneWith(W, H, bar(width, 0));
      // Left of the element, inside the head row's height: the head row's only.
      const beside = pane.placeAt({ x: 20, y: 14 });
      expect(kindOf(beside)).toBe(claim === "the head row" ? "join" : "beside");
      // Under the element: nobody's claim.
      expect(kindOf(pane.placeAt({ x: 500, y: 60 }))).not.toBe("join");
      // On the element: always its own.
      expect(kindOf(pane.placeAt({ x: 500, y: 14 }))).toBe("join");
    });

    it.each([
      [4, "join"],
      [5, "beside"],
    ])("a 700 px wide element starting %d px below the pane's top: its side reads %s", (top: number, kind: string): void => {
      const pane = paneWith(W, H, bar(700, top));
      expect(kindOf(pane.placeAt({ x: 20, y: top + 14 }))).toBe(kind);
    });

    it("a wide element 90 px tall at the top takes the full width for its whole height (accepted: the host declared most of the pane)", (): void => {
      const pane = paneWith(W, H, bar(700, 0, 90));
      expect(kindOf(pane.placeAt({ x: 20, y: 80 }))).toBe("join");
      expect(kindOf(pane.placeAt({ x: W - 20, y: 80 }))).toBe("join");
      expect(kindOf(pane.placeAt({ x: 20, y: 100 }))).not.toBe("join");
    });

    it("the minimal case: a 1440 x 46 pane, a 20 x 20 grip at top 6, right 4: the centre is swap, and the grip itself joins", (): void => {
      const pane = paneWith(1440, 46, { x: 1440 - 4 - 20, y: 6, width: 20, height: 20 });
      expect(pane.placeAt({ x: 720, y: 23 })).toBe("swap:needs");
      expect(kindOf(pane.placeAt({ x: 1440 - 14, y: 16 }))).toBe("join");
      // The old full-width band also took the row above the grip; now only the grip's own rect joins.
      expect(kindOf(pane.placeAt({ x: 600, y: 3 }))).not.toBe("join");
    });

    it("a real title bar on a short pane: a 24 px bar across 1400 of 1440 px on a 46 px pane joins at the centre and across the head row", (): void => {
      const pane = paneWith(1440, 46, { x: 20, y: 0, width: 1400, height: 24 });
      expect(pane.placeAt({ x: 720, y: 12 })).toBe("join:needs:");
      expect(kindOf(pane.placeAt({ x: 5, y: 12 }))).toBe("join");
      expect(kindOf(pane.placeAt({ x: 1435, y: 12 }))).toBe("join");
    });

    describe("a grouped pane: the pane's own top lies under the group's tab strip (28 px) and its header starts there", (): void => {
      const STRIP = 28;
      const header = (width: number): Box => ({ x: (W - width) / 2, y: STRIP, width, height: 28 });

      it("a header with side margins (900 of 1000 px) under the strip is a title bar: it takes the head row, full width", (): void => {
        const pane = paneWith(W, 160, header(900), STRIP);
        // Left of the header, in its row: the head row's, not a side band.
        expect(kindOf(pane.placeAt({ x: 20, y: STRIP + 14 }))).toBe("join");
        expect(kindOf(pane.placeAt({ x: W - 20, y: STRIP + 14 }))).toBe("join");
        // Under the header: nobody's claim.
        expect(kindOf(pane.placeAt({ x: 20, y: STRIP + 60 }))).not.toBe("join");
      });

      it("a header that is too narrow (500 of 1000 px) is not: its side reads as the pane body does", (): void => {
        const pane = paneWith(W, 160, header(500), STRIP);
        expect(kindOf(pane.placeAt({ x: 20, y: STRIP + 14 }))).not.toBe("join");
        expect(kindOf(pane.placeAt({ x: 500, y: STRIP + 14 }))).toBe("join");
      });

      it("a header that starts 5 px under the strip is not a title bar either", (): void => {
        const pane = paneWith(W, 160, { ...header(900), y: STRIP + 5 }, STRIP);
        expect(kindOf(pane.placeAt({ x: 20, y: STRIP + 5 + 14 }))).not.toBe("join");
      });
    });
  });
});
