/**
 * The page stage's frame, as pure functions: the part of the root on screen between the insets, checked against a
 * row-by-row count of the same picture; and `scroll-padding` read into px.
 */
import { describe, expect, it } from "@jest/globals";
import { pageFrame, scrollPaddingPx, type PageRectLike } from "../react/page-frame";

function rng(seed: number): () => number {
  let t: number = seed >>> 0;
  return (): number => {
    t += 0x6d2b79f5;
    let r: number = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const int = (random: () => number, lo: number, hi: number): number => lo + Math.floor(random() * (hi - lo + 1));

/**
 * The oracle: walk the screen's pixel rows and keep those inside the root, inside the layer's box (a containing block
 * may make it smaller than the screen) and between the screen's insets.
 */
function visibleRows(
  root: PageRectLike,
  viewport: PageRectLike,
  screen: PageRectLike,
  inset: { top: number; bottom: number },
): { first: number; count: number } | null {
  let first: number | null = null;
  let count: number = 0;
  for (let y = screen.top; y < screen.top + screen.height; y += 1) {
    const inRoot: boolean = y >= root.top && y < root.top + root.height;
    const inLayer: boolean = y >= viewport.top && y < viewport.top + viewport.height;
    const inBand: boolean = y >= screen.top + inset.top && y < screen.top + screen.height - inset.bottom;
    if (inRoot && inLayer && inBand) {
      first ??= y;
      count += 1;
    }
  }
  return first == null ? null : { first, count };
}

describe("pageFrame", () => {
  it("is the part of the root on screen between the insets, for any page, scroll, inset and viewport layer", () => {
    const random = rng(20261201);
    let nulls = 0;
    let partial = 0;
    let containingBlocks = 0;
    for (let i = 0; i < 2000; i += 1) {
      const screen: PageRectLike = { top: 0, left: 0, width: int(random, 320, 1400), height: int(random, 400, 900) };
      // The layer the frame is drawn in: the screen, or the box of a containing-block ancestor (offset, and as tall
      // as a whole scrolled page or as short as a panel).
      const viewport: PageRectLike =
        random() < 0.5
          ? screen
          : {
              top: int(random, -3000, 200),
              left: int(random, -40, 40),
              width: screen.width,
              height: int(random, 100, 5000),
            };
      if (viewport !== screen) containingBlocks += 1;
      const documentTop: number = int(random, 0, 400);
      const height: number = int(random, 0, 4000);
      const scroll: number = int(random, 0, 4000);
      const root: PageRectLike = { top: documentTop - scroll, left: int(random, -20, 60), width: int(random, 1, 900), height };
      const inset = { top: random() < 0.3 ? 0 : int(random, 0, 120), bottom: random() < 0.6 ? 0 : int(random, 0, 80) };
      const frame = pageFrame(root, viewport, screen, inset);
      const oracle = visibleRows(root, viewport, screen, inset);
      if (oracle == null) {
        expect(frame).toBeNull();
        nulls += 1;
        continue;
      }
      expect(frame).not.toBeNull();
      expect(viewport.top + (frame?.top ?? NaN)).toBe(oracle.first);
      expect(frame?.height).toBe(oracle.count);
      // Horizontally the root's own box, relative to the layer.
      expect(frame?.left).toBe(root.left - viewport.left);
      expect(frame?.width).toBe(root.width);
      // On the screen (in its own coordinates), below the top inset, above the bottom one.
      const onScreenTop: number = viewport.top + (frame?.top ?? 0);
      expect(onScreenTop).toBeGreaterThanOrEqual(screen.top + inset.top);
      expect(onScreenTop + (frame?.height ?? 0)).toBeLessThanOrEqual(screen.top + screen.height - inset.bottom);
      if (oracle.count < screen.height - inset.top - inset.bottom) partial += 1;
    }
    // The run covered pages wholly off screen, pages only partly on it, and containing blocks.
    expect(nulls).toBeGreaterThan(50);
    expect(partial).toBeGreaterThan(200);
    expect(containingBlocks).toBeGreaterThan(500);
  });

  it("under a containing block as tall as the page, is still only the part on screen", () => {
    // The page's box from −466 to 4960 (scrolled 500 under a 36 px top), the layer the same box, the screen 812 tall.
    const root: PageRectLike = { top: -466, left: 2, width: 371, height: 5426 };
    const viewport: PageRectLike = { top: -500, left: 0, width: 375, height: 5462 };
    const screen: PageRectLike = { top: 0, left: 0, width: 375, height: 812 };
    expect(pageFrame(root, viewport, screen, { top: 30, bottom: 0 })).toEqual({ top: 530, left: 2, width: 371, height: 782 });
  });

  it("is null for a root with no width or no height", () => {
    const viewport: PageRectLike = { top: 0, left: 0, width: 400, height: 800 };
    expect(pageFrame({ top: 10, left: 0, width: 0, height: 100 }, viewport, viewport, { top: 0, bottom: 0 })).toBeNull();
    expect(pageFrame({ top: 10, left: 0, width: 400, height: 0 }, viewport, viewport, { top: 0, bottom: 0 })).toBeNull();
  });
});

describe("scrollPaddingPx", () => {
  const cases: ReadonlyArray<readonly [string, number, boolean]> = [
    ["30px", 30, false],
    ["0px", 0, false],
    ["12.5px", 12.5, false],
    ["10%", 80, false],
    ["auto", 0, false],
    ["", 0, false],
    ["  30px ", 30, false],
    ["-4px", 0, false],
    // A calc that keeps a percentage is the computed value a browser can leave unresolved.
    ["calc(10% + 10px)", 0, true],
  ];
  for (const [value, px, unreadable] of cases) {
    it(`reads ${JSON.stringify(value)} at an 800 px viewport as ${px}`, () => {
      const told: string[] = [];
      expect(scrollPaddingPx(value, 800, (text: string): void => void told.push(text))).toBe(px);
      expect(told.length).toBe(unreadable ? 1 : 0);
    });
  }
});
