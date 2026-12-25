/**
 * @jest-environment jsdom
 *
 * `createContentSizes` against observers, frames and fonts the test drives by hand: what asks for a reading, what a
 * gate holds back, when listeners hear a value, and what is left on the page at the end.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { createContentSizes, type ContentSizes, type ContentSizesOptions } from "../dom";

class FakeResizeObserver {
  static all: FakeResizeObserver[] = [];
  readonly targets: Set<Element> = new Set<Element>();
  constructor(private readonly callback: (entries: ReadonlyArray<{ readonly target: Element }>) => void) {
    FakeResizeObserver.all.push(this);
  }
  observe(target: Element): void {
    this.targets.add(target);
  }
  unobserve(target: Element): void {
    this.targets.delete(target);
  }
  disconnect(): void {
    this.targets.clear();
  }
  fire(targets: ReadonlyArray<Element>): void {
    this.callback(targets.map((target: Element) => ({ target })));
  }
}

let frames: Map<number, () => void>;
let nextFrame: number;
let fontsReady: () => void;

/** Fires the resize for the targets some live observer watches. */
function resize(...targets: Element[]): void {
  for (const observer of FakeResizeObserver.all) {
    const watched: Element[] = targets.filter((target: Element) => observer.targets.has(target));
    if (watched.length > 0) observer.fire(watched);
  }
}

function watchedTargets(): Element[] {
  return FakeResizeObserver.all.flatMap((observer: FakeResizeObserver) => [...observer.targets]);
}

function runFrame(): void {
  const due: Array<() => void> = [...frames.values()];
  frames.clear();
  for (const callback of due) callback();
}

/** Lets mutation records and settled promises be delivered. */
async function flush(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

function tile(parent: HTMLElement = document.body.appendChild(document.createElement("div"))): HTMLElement {
  return parent.appendChild(document.createElement("div"));
}

const root: HTMLElement = document.documentElement;
const saved = {
  ResizeObserver: globalThis.ResizeObserver,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
};

/** Sizes whose readings the test sets per id; `reads` lists the ids in reading order. */
function setup<T>(heights: Record<string, T | null>, options: Partial<ContentSizesOptions<T>> = {}) {
  const reads: string[] = [];
  const heard: Array<readonly [string, T | undefined]> = [];
  const sizes: ContentSizes<T> = createContentSizes<T>({
    measure: (id: string): T | null => {
      reads.push(id);
      return heights[id] ?? null;
    },
    ...options,
  });
  sizes.subscribe((id: string, value: T | undefined) => heard.push([id, value]));
  return { sizes, reads, heard, heights };
}

beforeEach(() => {
  FakeResizeObserver.all = [];
  frames = new Map<number, () => void>();
  nextFrame = 1;
  globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback): number => {
    const handle: number = nextFrame++;
    frames.set(handle, () => callback(0));
    return handle;
  };
  globalThis.cancelAnimationFrame = (handle: number): void => {
    frames.delete(handle);
  };
  const ready: Promise<void> = new Promise<void>((resolve) => {
    fontsReady = resolve;
  });
  Object.defineProperty(document, "fonts", { configurable: true, value: { ready } });
});

afterEach(() => {
  Object.assign(globalThis, saved);
  Reflect.deleteProperty(document, "fonts");
  for (const name of root.getAttributeNames()) root.removeAttribute(name);
  document.body.replaceChildren();
});

describe("createContentSizes: the measure callback", () => {
  it("reads a tile when it is observed, with its id and element", () => {
    const measure = jest.fn((_id: string, _element: HTMLElement): number | null => 120);
    const sizes = createContentSizes<number>({ measure });
    const element = tile();
    sizes.observe("a", element);
    expect(measure.mock.calls).toEqual([["a", element]]);
    expect(sizes.get("a")).toBe(120);
  });

  it("keeps the prior value on null, and has none before the first one", () => {
    const { sizes, heights, heard } = setup<number>({ a: null });
    sizes.observe("a", tile());
    expect(sizes.get("a")).toBeUndefined();
    heights.a = 80;
    sizes.remeasure("a");
    heights.a = null;
    sizes.remeasure("a");
    expect(sizes.get("a")).toBe(80);
    expect(heard).toEqual([["a", 80]]);
  });

  it("takes a zero as a value: only null means there is nothing to read", () => {
    const { sizes, heights } = setup<{ natural: number }>({ a: { natural: 80 } });
    sizes.observe("a", tile());
    heights.a = { natural: 0 };
    sizes.remeasure("a");
    expect(sizes.get("a")).toEqual({ natural: 0 });
  });

  it("holds values of several fields, a different set per tile", () => {
    type Size = { natural: number; core?: number; firstRowH?: number };
    const { sizes } = setup<Size>({ a: { natural: 200, core: 90 }, b: { natural: 300, firstRowH: 64 } });
    sizes.observe("a", tile());
    sizes.observe("b", tile());
    expect(sizes.get("a")).toEqual({ natural: 200, core: 90 });
    expect(sizes.get("b")).toEqual({ natural: 300, firstRowH: 64 });
  });

  it("does not read an element that is out of the page", () => {
    const { sizes, reads } = setup<number>({ a: 1 });
    const element = document.createElement("div");
    sizes.observe("a", element);
    expect(reads).toEqual([]);
    document.body.appendChild(element);
    resize(element);
    expect(reads).toEqual(["a"]);
  });
});

describe("createContentSizes: what asks for a reading", () => {
  it.each(["the element", "its parent"])("reads now and in the next frame when %s resizes", (which) => {
    const { sizes, reads, heights } = setup<number>({ a: 1 });
    const element = tile();
    sizes.observe("a", element);
    reads.length = 0;
    heights.a = 2;
    resize(which === "the element" ? element : element.parentElement!);
    expect(reads).toEqual(["a"]);
    expect(sizes.get("a")).toBe(2);
    heights.a = 3;
    runFrame();
    expect(reads).toEqual(["a", "a"]);
    expect(sizes.get("a")).toBe(3);
    expect(frames.size).toBe(0);
  });

  it("asks for one frame however many resizes come before it", () => {
    const { sizes, reads } = setup<number>({ a: 1, b: 2 });
    const a = tile();
    const b = tile();
    sizes.observe("a", a);
    sizes.observe("b", b);
    resize(a);
    resize(a);
    resize(b);
    expect(frames.size).toBe(1);
    reads.length = 0;
    runFrame();
    expect(reads).toEqual(["a", "b"]);
  });

  it("reads only the tiles that resized; a shared parent reads all of its tiles", () => {
    const { sizes, reads } = setup<number>({ a: 1, b: 2, c: 3 });
    const parent = document.body.appendChild(document.createElement("div"));
    const a = tile(parent);
    sizes.observe("a", a);
    sizes.observe("b", tile(parent));
    sizes.observe("c", tile());
    reads.length = 0;
    resize(a);
    expect(reads).toEqual(["a"]);
    reads.length = 0;
    resize(parent);
    expect(reads).toEqual(["a", "b"]);
  });

  it("keeps watching a shared parent until its last tile is released", () => {
    const { sizes } = setup<number>({});
    const parent = document.body.appendChild(document.createElement("div"));
    const a = tile(parent);
    const b = tile(parent);
    const releaseA = sizes.observe("a", a);
    const releaseB = sizes.observe("b", b);
    releaseA();
    expect(new Set(watchedTargets())).toEqual(new Set([parent, b]));
    releaseB();
    expect(watchedTargets()).toEqual([]);
  });

  it("follows a tile to its new parent", () => {
    const { sizes } = setup<number>({ a: 1 });
    const element = tile();
    const before = element.parentElement!;
    sizes.observe("a", element);
    const after = document.body.appendChild(document.createElement("section"));
    after.appendChild(element);
    resize(element);
    expect(watchedTargets()).toContain(after);
    expect(watchedTargets()).not.toContain(before);
  });

  it("reads every tile when a listed attribute of the document's root changes, and only then", async () => {
    const { sizes, reads } = setup<number>({ a: 1, b: 2 }, { attributeFilter: ["data-look", "data-theme", "data-look-profile"] });
    sizes.observe("a", tile());
    sizes.observe("b", tile());
    for (const name of ["data-look", "data-theme", "data-look-profile"]) {
      reads.length = 0;
      root.setAttribute(name, "x");
      await flush();
      expect(reads).toEqual(["a", "b"]);
    }
    reads.length = 0;
    root.setAttribute("data-other", "x");
    await flush();
    expect(reads).toEqual([]);
  });

  it("watches every attribute without a filter, and none with an empty one", async () => {
    const every = setup<number>({ a: 1 });
    const none = setup<number>({ a: 1 }, { attributeFilter: [] });
    every.sizes.observe("a", tile());
    none.sizes.observe("a", tile());
    every.reads.length = 0;
    none.reads.length = 0;
    root.setAttribute("class", "dark");
    await flush();
    expect(every.reads).toEqual(["a"]);
    expect(none.reads).toEqual([]);
  });

  it("watches the scope element instead of the root when given one", async () => {
    const scope = document.body.appendChild(document.createElement("main"));
    const { sizes, reads } = setup<number>({ a: 1 }, { scope, attributeFilter: ["data-look"] });
    sizes.observe("a", tile());
    reads.length = 0;
    root.setAttribute("data-look", "x");
    await flush();
    expect(reads).toEqual([]);
    scope.setAttribute("data-look", "x");
    await flush();
    expect(reads).toEqual(["a"]);
  });

  it("reads every tile when the fonts are ready", async () => {
    const { sizes, reads } = setup<number>({ a: 1, b: 2 });
    sizes.observe("a", tile());
    sizes.observe("b", tile());
    reads.length = 0;
    fontsReady();
    await flush();
    expect(reads).toEqual(["a", "b"]);
  });

  it("works on a page without fonts or a ResizeObserver", () => {
    Reflect.deleteProperty(document, "fonts");
    Reflect.deleteProperty(globalThis, "ResizeObserver");
    const { sizes } = setup<number>({ a: 7 });
    const release = sizes.observe("a", tile());
    expect(sizes.get("a")).toBe(7);
    expect(release).not.toThrow();
  });

  it("works where the document's fonts have no ready promise", () => {
    Object.defineProperty(document, "fonts", { configurable: true, value: {} });
    const { sizes } = setup<number>({ a: 7 });
    sizes.observe("a", tile());
    expect(sizes.get("a")).toBe(7);
  });

  it("reads a resize at once, and only then, where there are no animation frames", () => {
    Reflect.deleteProperty(globalThis, "requestAnimationFrame");
    Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
    expect([typeof requestAnimationFrame, typeof cancelAnimationFrame]).toEqual(["undefined", "undefined"]);
    const { sizes, reads, heights } = setup<number>({ a: 1 });
    const element = tile();
    const release = sizes.observe("a", element);
    heights.a = 2;
    resize(element);
    expect(sizes.get("a")).toBe(2);
    expect(reads).toEqual(["a", "a"]);
    expect(release).not.toThrow();
  });

  it("a frame that can't be cancelled reads nothing after the release", () => {
    Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
    const { sizes, reads } = setup<number>({ a: 1 });
    const element = tile();
    const release = sizes.observe("a", element);
    resize(element);
    expect(release).not.toThrow();
    reads.length = 0;
    expect(frames.size).toBe(1);
    runFrame();
    expect(reads).toEqual([]);
  });

  it("remeasure reads one tile or all of them, at once", () => {
    const { sizes, reads, heights } = setup<number>({ a: 1, b: 2 });
    sizes.observe("a", tile());
    sizes.observe("b", tile());
    reads.length = 0;
    heights.b = 5;
    sizes.remeasure("b");
    expect(reads).toEqual(["b"]);
    expect(sizes.get("b")).toBe(5);
    sizes.remeasure();
    expect(reads).toEqual(["b", "a", "b"]);
    sizes.remeasure("unknown");
    expect(reads).toHaveLength(3);
  });
});

describe("createContentSizes: the gates", () => {
  it("setPaused holds every reading, keeps the values, and reads what was missed on resume", async () => {
    const { sizes, reads, heights } = setup<number>({ a: 100, b: 200 });
    const a = tile();
    sizes.observe("a", a);
    sizes.observe("b", tile());
    sizes.setPaused(true);
    expect(sizes.isPaused()).toBe(true);
    expect(sizes.isPaused("a")).toBe(true);
    reads.length = 0;
    heights.a = 0;
    resize(a);
    runFrame();
    sizes.remeasure("a");
    expect(reads).toEqual([]);
    expect(sizes.get("a")).toBe(100);

    heights.a = 140;
    sizes.setPaused(false);
    expect(sizes.isPaused()).toBe(false);
    expect(reads).toEqual(["a"]);
    expect(sizes.get("a")).toBe(140);
    // The layout a gate's end brings may be drawn a frame later.
    heights.a = 150;
    runFrame();
    expect(sizes.get("a")).toBe(150);
  });

  it("holds the attribute and font readings too", async () => {
    const { sizes, reads } = setup<number>({ a: 1 }, { paused: true });
    sizes.observe("a", tile());
    root.setAttribute("data-look", "x");
    fontsReady();
    await flush();
    expect(reads).toEqual([]);
    sizes.setPaused(false);
    expect(reads).toEqual(["a"]);
  });

  it("skips the follow-up reading of a tile gated after its resize", () => {
    const { sizes, reads, heights } = setup<number>({ a: 100 });
    const element = tile();
    sizes.observe("a", element);
    resize(element);
    sizes.setEnabled("a", false);
    reads.length = 0;
    heights.a = 0;
    runFrame();
    expect(reads).toEqual([]);
    expect(sizes.get("a")).toBe(100);
  });

  it("setEnabled gates one tile and leaves the others", () => {
    const { sizes, reads, heights } = setup<number>({ a: 100, b: 200 });
    const a = tile();
    const b = tile();
    sizes.observe("a", a);
    sizes.observe("b", b);
    sizes.setEnabled("a", false);
    expect([sizes.isPaused("a"), sizes.isPaused("b"), sizes.isPaused()]).toEqual([true, false, false]);
    reads.length = 0;
    heights.a = 0;
    resize(a, b);
    expect(reads).toEqual(["b"]);
    expect(sizes.get("a")).toBe(100);
    heights.a = 110;
    sizes.setEnabled("a", true);
    expect(sizes.get("a")).toBe(110);
  });

  it("does not read on resume when nothing was missed", () => {
    const { sizes, reads } = setup<number>({ a: 1 });
    sizes.observe("a", tile());
    reads.length = 0;
    sizes.setPaused(true);
    sizes.setPaused(false);
    sizes.setEnabled("a", false);
    sizes.setEnabled("a", true);
    expect(reads).toEqual([]);
    expect(frames.size).toBe(0);
  });

  it("keeps a tile off through a remount and before its first observe", () => {
    const { sizes, reads } = setup<number>({ a: 1 });
    sizes.setEnabled("a", false);
    sizes.observe("a", tile())();
    sizes.observe("a", tile());
    expect(reads).toEqual([]);
    sizes.setEnabled("a", true);
    expect(reads).toEqual(["a"]);
  });

  it("a tile stays gated while any gate holds it", () => {
    const { sizes, reads } = setup<number>({ a: 1 }, { paused: true });
    sizes.setEnabled("a", false);
    sizes.observe("a", tile());
    sizes.setPaused(false);
    expect(reads).toEqual([]);
    sizes.setEnabled("a", true);
    expect(reads).toEqual(["a"]);
  });

  it("asks the host's isPaused before each reading, per tile and for all", () => {
    let frozen: string | undefined = "a";
    let dragging: boolean = false;
    const isPaused = (id?: string): boolean => dragging || (id != null && id === frozen);
    const { sizes, reads } = setup<number>({ a: 1, b: 2 }, { isPaused });
    sizes.observe("a", tile());
    sizes.observe("b", tile());
    expect(reads).toEqual(["b"]);
    expect([sizes.isPaused("a"), sizes.isPaused("b"), sizes.isPaused()]).toEqual([true, false, false]);
    dragging = true;
    expect(sizes.isPaused()).toBe(true);
    sizes.remeasure();
    expect(reads).toEqual(["b"]);
    dragging = false;
    frozen = undefined;
    sizes.remeasure();
    expect(reads).toEqual(["b", "a", "b"]);
  });

  it("a host's isPaused that answers for all tiles only without an id gates each of them", () => {
    let dragging: boolean = false;
    const frozen: Set<string> = new Set<string>(["b"]);
    const isPaused = (id?: string): boolean => (id == null ? dragging : frozen.has(id));
    const { sizes, reads, heights } = setup<number>({ a: 100, b: 200 }, { isPaused });
    const a = tile();
    sizes.observe("a", a);
    sizes.observe("b", tile());
    expect(reads).toEqual(["a"]);
    expect([sizes.isPaused(), sizes.isPaused("a"), sizes.isPaused("b")]).toEqual([false, false, true]);

    dragging = true;
    expect([sizes.isPaused(), sizes.isPaused("a"), sizes.isPaused("b")]).toEqual([true, true, true]);
    heights.a = 0;
    resize(a);
    runFrame();
    sizes.remeasure();
    expect(reads).toEqual(["a"]);
    expect(sizes.get("a")).toBe(100);

    dragging = false;
    heights.a = 140;
    sizes.remeasure();
    expect(sizes.get("a")).toBe(140);
    expect(sizes.get("b")).toBeUndefined();
  });
});

describe("createContentSizes: changes", () => {
  it.each<readonly [string, unknown, unknown]>([
    ["numbers", 10, 10],
    ["NaN", NaN, NaN],
    ["objects", { natural: 10, core: 4 }, { core: 4, natural: 10 }],
    ["arrays", [1, 2], [1, 2]],
  ])("does not tell listeners about equal %s, and keeps the first value and snapshot", (_name, first, second) => {
    const { sizes, heights, heard } = setup<unknown>({ a: first });
    sizes.observe("a", tile());
    const snapshot = sizes.snapshot();
    heights.a = second;
    sizes.remeasure("a");
    expect(heard).toHaveLength(1);
    expect(sizes.get("a")).toBe(first);
    expect(sizes.snapshot()).toBe(snapshot);
  });

  class Box {
    readonly #height: number;
    constructor(height: number) {
      this.#height = height;
    }
    get height(): number {
      return this.#height;
    }
  }

  it.each<readonly [string, unknown, unknown]>([
    ["a field", { natural: 10 }, { natural: 11 }],
    ["a field more", { natural: 10 }, { natural: 10, core: 4 }],
    ["another field of the same count", { natural: 10, core: undefined }, { natural: 10, firstRowH: undefined }],
    ["a nested object", { box: { h: 1 } }, { box: { h: 1 } }],
    ["an array's length", [1], [1, 2]],
    ["an array for an object", { 0: 1 }, [1]],
    ["a number for an object", { natural: 10 }, 10],
    ["zero's sign", 0, -0],
    ["an object with no fields of its own, as a DOMRect", new Box(1), new Box(2)],
  ])("tells listeners about %s", (_name, first, second) => {
    const { sizes, heights, heard } = setup<unknown>({ a: first });
    sizes.observe("a", tile());
    heights.a = second;
    sizes.remeasure("a");
    expect(heard).toHaveLength(2);
    expect(sizes.get("a")).toBe(second);
  });

  it("reads all tiles before it tells about any, from one new snapshot", () => {
    const { sizes, heights, reads } = setup<number>({ a: 1, b: 2 });
    sizes.observe("a", tile());
    sizes.observe("b", tile());
    const before = sizes.snapshot();
    reads.length = 0;
    const seen: Array<readonly [string[], Array<readonly [string, number]>]> = [];
    sizes.subscribe(() => seen.push([[...reads], [...sizes.snapshot()]]));
    heights.a = 10;
    heights.b = 20;
    sizes.remeasure();
    const after: readonly [string[], Array<readonly [string, number]>] = [["a", "b"], [["a", 10], ["b", 20]]];
    expect(seen).toEqual([after, after]);
    expect([...before]).toEqual([["a", 1], ["b", 2]]);
  });

  it("a listener that remeasures ends, and one that forgets a tile silences its older value", () => {
    const { sizes, heights, heard } = setup<number>({ a: 1, b: 2 });
    sizes.observe("a", tile());
    sizes.observe("b", tile());
    sizes.subscribe((id) => {
      sizes.remeasure();
      if (id === "a") sizes.forget("b");
    });
    heard.length = 0;
    heights.a = 10;
    heights.b = 20;
    sizes.remeasure();
    expect(heard).toEqual([["a", 10], ["b", undefined]]);
  });

  it("the same listener twice is two subscriptions, each ended on its own", () => {
    const { sizes, heights } = setup<number>({ a: 1 });
    const listener = jest.fn();
    const first = sizes.subscribe(listener);
    const second = sizes.subscribe(listener);
    sizes.observe("a", tile());
    expect(listener).toHaveBeenCalledTimes(2);
    first();
    first();
    heights.a = 2;
    sizes.remeasure();
    expect(listener).toHaveBeenCalledTimes(3);
    second();
    heights.a = 3;
    sizes.remeasure();
    expect(listener).toHaveBeenCalledTimes(3);
  });
});

describe("createContentSizes: the end of a tile, and of all", () => {
  it("a release stops watching and keeps the value", () => {
    const { sizes, reads } = setup<number>({ a: 60 });
    const element = tile();
    const release = sizes.observe("a", element);
    resize(element);
    release();
    release();
    reads.length = 0;
    runFrame();
    sizes.remeasure();
    expect(reads).toEqual([]);
    expect(sizes.get("a")).toBe(60);
  });

  it("the release of a replaced element leaves the new one watched", () => {
    const { sizes, reads } = setup<number>({ a: 1 });
    const first = tile();
    const second = tile();
    const release = sizes.observe("a", first);
    sizes.observe("a", second);
    expect(watchedTargets()).not.toContain(first);
    release();
    reads.length = 0;
    resize(second);
    expect(reads).toEqual(["a"]);
  });

  it("watches nothing once every tile is released, and starts again with the next", async () => {
    const disconnect = jest.spyOn(MutationObserver.prototype, "disconnect");
    const { sizes, reads } = setup<number>({ a: 1 });
    const element = tile();
    const release = sizes.observe("a", element);
    resize(element);
    release();
    expect(watchedTargets()).toEqual([]);
    expect(frames.size).toBe(0);
    expect(disconnect).toHaveBeenCalledTimes(1);
    disconnect.mockRestore();
    sizes.observe("a", element);
    reads.length = 0;
    root.setAttribute("data-look", "x");
    await flush();
    resize(element);
    expect(reads).toEqual(["a", "a"]);
  });

  it("reads once when the fonts are ready, however often the tiles were released and observed before", async () => {
    const { sizes, reads } = setup<number>({ a: 1 });
    const element = tile();
    sizes.observe("a", element)();
    sizes.observe("a", element)();
    sizes.observe("a", element);
    reads.length = 0;
    fontsReady();
    await flush();
    expect(reads).toEqual(["a"]);
  });

  it("forget drops the value and tells the listeners, once", () => {
    const { sizes, heard } = setup<number>({ a: 1, b: 2 });
    sizes.observe("a", tile());
    sizes.observe("b", tile());
    sizes.setEnabled("a", false);
    sizes.forget("a");
    sizes.forget("a");
    expect([...sizes.snapshot()]).toEqual([["b", 2]]);
    expect(sizes.isPaused("a")).toBe(false);
    expect(heard).toEqual([["a", 1], ["b", 2], ["a", undefined]]);
  });

  it("dispose cancels the frame, disconnects, ignores late fonts, and keeps the last values", async () => {
    const { sizes, reads, heard, heights } = setup<number>({ a: 1 });
    const element = tile();
    sizes.observe("a", element);
    resize(element);
    expect(frames.size).toBe(1);
    sizes.dispose();
    sizes.dispose();
    expect(frames.size).toBe(0);
    expect(watchedTargets()).toEqual([]);
    reads.length = 0;
    heard.length = 0;
    heights.a = 9;
    fontsReady();
    root.setAttribute("data-look", "x");
    await flush();
    sizes.remeasure();
    sizes.setPaused(true);
    sizes.setPaused(false);
    expect(reads).toEqual([]);
    expect(heard).toEqual([]);
    expect(sizes.get("a")).toBe(1);
  });

  it("forget changes nothing after dispose", () => {
    const { sizes } = setup<number>({ a: 1 });
    sizes.observe("a", tile());
    sizes.dispose();
    const snapshot = sizes.snapshot();
    sizes.forget("a");
    expect(sizes.get("a")).toBe(1);
    expect(sizes.snapshot()).toBe(snapshot);
  });

  it("nothing starts after dispose", () => {
    const { sizes, reads } = setup<number>({ a: 1 });
    sizes.dispose();
    const listener = jest.fn();
    sizes.subscribe(listener)();
    sizes.observe("a", tile())();
    expect(reads).toEqual([]);
    expect(watchedTargets()).toEqual([]);
  });

  it("a listener can dispose in the middle of a change", () => {
    const { sizes, heights, heard } = setup<number>({ a: 1, b: 2 });
    const a = tile();
    sizes.observe("a", a);
    sizes.observe("b", tile());
    sizes.subscribe(() => sizes.dispose());
    heard.length = 0;
    heights.a = 10;
    heights.b = 20;
    resize(a, a.parentElement!);
    sizes.remeasure();
    expect(heard).toEqual([["a", 10]]);
    expect(frames.size).toBe(0);
  });
});
