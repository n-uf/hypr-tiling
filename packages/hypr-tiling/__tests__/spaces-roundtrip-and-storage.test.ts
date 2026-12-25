/**
 * A set of mixed kinds: panes cross from a split tree to a strip and back with everything they own, the set operations
 * name no kind, and a stored space that can't be read comes back as a split tree with every tile.
 */
import { describe, expect, it } from "@jest/globals";
import { createPersistedSpaceSet, sameSpaceSet, type PersistedSpaceSet } from "../engine/set/persisted";
import { workspaceSetOps, type WorkspaceSetOps } from "../engine/set/ops";
import { readSpaceSet, writeSpaceSet, type StoredSpaceWorkspace } from "../engine/set/storage";
import { bspSpaceDriver } from "../engine/spaces/bsp";
import type { AnySpaceDriver, SpaceArrival, SpaceRegistry } from "../engine/spaces/driver";
import { createSpaceRegistry } from "../engine/spaces/registry";
import { stripSpaceDriver } from "../engine/spaces/strip";
import type { StripModel } from "../engine/spaces/strip-model";
import type { TilingAnyWorkspace, TilingSpaceWorkspace, TilingWorkspaceSet } from "../engine/spaces/workspace";
import { createPersistedTilingWorkspaceSet } from "../engine/persisted-workspace-set";
import { findLeafById, setLeafCollapsed } from "../engine/state";
import type { TilingLayoutNode, TilingLayoutStorage, TilingLeafNode, TilingSplitNode } from "../engine/types";
import { parseWorkspaceSet, workspaceSetIssues, type TilingWorkspace } from "../engine/workspace-set";

type AnySet = TilingWorkspaceSet<TilingAnyWorkspace>;

const strips = stripSpaceDriver() as AnySpaceDriver;
const spaces: SpaceRegistry = createSpaceRegistry({ layout: bspSpaceDriver, spaces: [strips] });
/** A build that only knows split trees. */
const treesOnly: SpaceRegistry = createSpaceRegistry({ layout: bspSpaceDriver });
const ops: WorkspaceSetOps = workspaceSetOps(spaces);

const leaf = (tileId: string, own: Partial<TilingLeafNode> = {}): TilingLeafNode => ({ kind: "leaf", id: `leaf:${tileId}`, tileId, ...own });
const split = (id: string, axis: "horizontal" | "vertical", first: TilingLayoutNode, second: TilingLayoutNode, ratio: number = 0.5): TilingSplitNode => ({
  kind: "split", id, axis, ratio, first, second,
});
const tree = (id: string, layout: TilingLayoutNode | null): TilingWorkspace => ({ id, name: id, layout });
const strip = (id: string, model: StripModel | null = null): TilingSpaceWorkspace => ({ id, name: id, space: { kind: "strip", model } });
const setOf = (...workspaces: ReadonlyArray<TilingAnyWorkspace>): AnySet => ({ workspaces, activeId: workspaces[0].id });

const seatsOf = (set: AnySet, id: string): ReadonlyArray<{ readonly leafId: string; readonly tileId: string }> => {
  const workspace = set.workspaces.find((candidate) => candidate.id === id)!;
  if ("space" in workspace) return workspace.space.model == null ? [] : strips.seats(workspace.space.model);
  return workspace.layout == null ? [] : bspSpaceDriver.seats(workspace.layout);
};
const tilesOf = (set: AnySet, id: string): ReadonlyArray<string> => seatsOf(set, id).map((seat) => seat.tileId);
const layoutOf = (set: AnySet, id: string): TilingLayoutNode => (set.workspaces.find((candidate) => candidate.id === id) as TilingWorkspace).layout!;

/** Every payload a leaf can carry. */
const PAYLOADS: ReadonlyArray<[string, Partial<TilingLeafNode>]> = [
  ["nothing", {}],
  ["a pin in both dimensions", { sizing: { width: "static", widthPx: 320, height: "static", heightPx: 240 } }],
  ["a least size and a floor", { minBBoxPx: { widthPx: 210, heightPx: 90 }, resizeFloor: "body" }],
  ["a collapse with a pin to come back to", {
    collapsed: true, collapsedDimension: "height", sizing: { height: "static", heightPx: 40 }, collapsedRestore: { height: "static", heightPx: 275 }, minBBoxPx: { heightPx: 80 },
  }],
];

describe("cross-kind-round-trip", (): void => {
  it.each(PAYLOADS)("a pane with %s goes split, strip, split with every field", (_name: string, own: Partial<TilingLeafNode>): void => {
    const before = leaf("p", own);
    const start = setOf(tree("trees", before), strip("strip"), tree("other", null));
    const across = ops.moveTile(start, "p", "strip");
    expect(seatsOf(across, "strip")).toEqual([{ leafId: "leaf:p", tileId: "p", traits: own }]);
    expect(layoutOf(across, "trees")).toBeNull();
    const back = ops.moveTile(across, "p", "other");
    expect(layoutOf(back, "other")).toEqual(before);
    expect(tilesOf(back, "strip")).toEqual([]);
    expect(ops.issues(across)).toEqual([]);
    expect(ops.issues(back)).toEqual([]);
    expect(workspaceSetIssues({ activeId: "trees", workspaces: back.workspaces.filter((w): w is TilingWorkspace => "layout" in w) })).toEqual([]);
  });

  it("goes strip, split, strip the same way", (): void => {
    for (const [, own] of PAYLOADS) {
      const { kind: _kind, id: leafId, tileId, ...traits } = leaf("p", own);
      const model: StripModel = { columns: [{ id: "column:p", width: 300, seats: [{ leafId, tileId, traits }], activeTileId: "p" }] };
      const back = ops.moveTile(ops.moveTile(setOf(strip("strip", model), tree("trees", null)), "p", "trees"), "p", "strip");
      expect(seatsOf(back, "strip")).toEqual([{ leafId, tileId, traits }]);
    }
  });

  it("a pane collapsed beside others expands to its old pin after the trip, under a split of the other axis too", (): void => {
    const pinned = split("r", "vertical", leaf("a", { sizing: { height: "static", heightPx: 260 } }), leaf("b"));
    const start = setOf(tree("trees", setLeafCollapsed(pinned, "leaf:a", true, 40)), strip("strip"), tree("other", leaf("c")));
    const back = ops.moveTile(ops.moveTile(start, "a", "strip"), "a", "other", { kind: "beside", tileId: "c", side: "left" });
    const landed = layoutOf(back, "other");
    expect(findLeafById(landed, "leaf:a")).toMatchObject({ collapsed: true, collapsedDimension: "width", collapsedRestore: { height: "static", heightPx: 260 } });
    expect(findLeafById(setLeafCollapsed(landed, "leaf:a", false, 40), "leaf:a")!.sizing).toEqual({ height: "static", heightPx: 260 });
  });

  it("a tab group crosses whole: its id, order, shown tab and pin", (): void => {
    const group: TilingLayoutNode = {
      kind: "group", id: "g", activeMemberId: "leaf:y", sizing: { width: "static", widthPx: 420 },
      members: [leaf("x", { minBBoxPx: { widthPx: 200 } }), leaf("y"), leaf("z")],
    };
    const start = setOf(tree("trees", split("r", "horizontal", leaf("a"), group)), strip("strip"), tree("other", null));
    const across = ops.moveStack(start, "g", "strip");
    expect(tilesOf(across, "strip")).toEqual(["x", "y", "z"]);
    expect(layoutOf(across, "trees")).toEqual(leaf("a"));
    expect((across.workspaces[1] as TilingSpaceWorkspace<"strip", StripModel>).space.model!.columns[0].width).toBe(420);
    expect(layoutOf(ops.moveStack(across, "g", "other"), "other")).toEqual(group);
  });

  it("random walks between kinds lose no tile, keep every leaf id, floor and pin to come back to, and stay sound", (): void => {
    let state = 7;
    const random = (): number => (state = (state * 1_664_525 + 1_013_904_223) >>> 0) / 2 ** 32;
    const pick = <T>(items: ReadonlyArray<T>): T => items[Math.floor(random() * items.length)];
    const tiles = ["a", "b", "c", "d", "e", "f"];
    const kept = (tileId: string): Partial<TilingLeafNode> => ({ minBBoxPx: { widthPx: 100 + tileId.charCodeAt(0) }, resizeFloor: "body" });
    for (let run = 0; run < 40; run += 1) {
      const collapsed = leaf("f", { ...kept("f"), sizing: { width: "static", widthPx: 40 }, collapsed: true, collapsedDimension: "width", collapsedRestore: { width: "static", widthPx: 301 } });
      let layout: TilingLayoutNode = collapsed;
      for (const [index, tileId] of tiles.slice(0, 5).entries()) {
        layout = split(`s${index}`, pick(["horizontal", "vertical"] as const), leaf(tileId, kept(tileId)), layout);
      }
      let set = setOf(tree("one", layout), strip("two"), tree("three", null), strip("four"));
      for (let step = 0; step < 30; step += 1) {
        const at = pick<SpaceArrival>([
          { kind: "start" }, { kind: "end" }, { kind: "beside", tileId: pick(tiles), side: pick(["left", "right", "top", "bottom"] as const) },
        ]);
        set = ops.moveTile(set, pick(tiles), pick(["one", "two", "three", "four"]), at);
        expect(ops.issues(set)).toEqual([]);
        const all = set.workspaces.flatMap((w) => ("space" in w ? (w.space.model == null ? [] : strips.seats(w.space.model)) : w.layout == null ? [] : bspSpaceDriver.seats(w.layout)));
        expect(all.map((seat) => [seat.leafId, seat.tileId]).sort()).toEqual(tiles.map((tileId) => [`leaf:${tileId}`, tileId]));
        for (const { tileId, traits } of all) {
          expect(traits).toMatchObject(kept(tileId));
        }
        expect(all.find((seat) => seat.tileId === "f")!.traits).toMatchObject({ collapsed: true, collapsedRestore: { width: "static", widthPx: 301 } });
      }
    }
  });
});

describe("the set operations over mixed kinds", (): void => {
  const model: StripModel = { columns: [{ id: "column:b", width: 300, seats: [{ leafId: "leaf:b", tileId: "b", traits: { minBBoxPx: { widthPx: 90 } } }], activeTileId: "b" }] };
  const start = setOf(tree("trees", split("r", "horizontal", leaf("a"), leaf("b"))), strip("strip", model));

  it("moving takes a tile out of every workspace, with the traits of the one in view", (): void => {
    const moved = ops.moveTile(start, "b", "strip", { kind: "start" });
    expect(layoutOf(moved, "trees")).toEqual(leaf("a"));
    expect(seatsOf(moved, "strip")).toEqual([{ leafId: "leaf:b", tileId: "b", traits: {} }]);
    expect(seatsOf(ops.moveTile({ ...start, activeId: "strip" }, "b", "trees"), "trees")).toContainEqual({ leafId: "leaf:b", tileId: "b", traits: { minBBoxPx: { widthPx: 90 } } });
  });

  it("showing adds a bare seat, hiding takes one away, and neither touches the other workspace", (): void => {
    const shown = ops.showTile(start, "a", "strip");
    expect(seatsOf(shown, "strip")).toContainEqual({ leafId: "leaf:a", tileId: "a", traits: {} });
    expect(shown.workspaces[0]).toBe(start.workspaces[0]);
    expect(ops.hideTile(shown, "a", "strip").workspaces[1]).toEqual(start.workspaces[1]);
    expect(ops.showTile(start, "b", "strip")).toBe(start);
  });

  it("what can't be done gives the same set back", (): void => {
    for (const same of [
      ops.moveTile(start, "nowhere", "strip"), ops.moveTile(start, "a", "nowhere"), ops.moveStack(start, "nowhere", "strip"),
      ops.moveTile(start, "a", "trees", { kind: "beside", tileId: "a", side: "left" }), ops.hideTile(start, "a", "strip"),
      ops.showTile(start, "a", "nowhere"), ops.setModel(start, "strip", { columns: [] }), ops.setModel(start, "nowhere", model),
      ops.create(start, tree("strip", null)), ops.create(start, { ...strip("x"), space: { kind: "grid", model: null } }), ops.create(start, tree("x", null), { max: 2 }),
      workspaceSetOps(treesOnly).moveTile(start, "a", "strip"),
    ]) {
      expect(same).toBe(start);
    }
  });

  it("creates without a limit unless the host sets one, and takes the new workspace's tiles from the others", (): void => {
    let many: AnySet = setOf(tree("w0", null));
    for (let index = 1; index < 40; index += 1) {
      many = ops.create(many, index % 2 === 0 ? tree(`w${index}`, null) : strip(`w${index}`));
    }
    expect(many.workspaces).toHaveLength(40);
    expect(ops.create(many, tree("over", null), { max: 40 })).toBe(many);
    const taken = ops.create(start, tree("new", leaf("b")), { at: 0, activate: true });
    expect(taken.workspaces.map((w) => w.id)).toEqual(["new", "trees", "strip"]);
    expect(taken.activeId).toBe("new");
    expect([tilesOf(taken, "trees"), tilesOf(taken, "strip")]).toEqual([["a"], []]);
  });

  it("stores a model a drag or a resize gives back", (): void => {
    const wider: StripModel = { columns: [{ ...model.columns[0], width: 555 }] };
    expect((ops.setModel(start, "strip", wider).workspaces[1] as TilingSpaceWorkspace).space.model).toBe(wider);
    expect(tilesOf(ops.setModel(start, "strip", null), "strip")).toEqual([]);
  });

  it("names what is wrong, a kind it doesn't know included", (): void => {
    expect(workspaceSetOps(treesOnly).issues(start).map((issue) => issue.kind)).toEqual(["unknown-space-kind"]);
    const broken = setOf(tree("x", leaf("a")), { ...strip("x", { columns: [{ ...model.columns[0], width: -1, seats: [{ leafId: "other", tileId: "a", traits: {} }] }] }), name: " " });
    expect(ops.issues({ ...broken, activeId: "gone" }).map((issue) => issue.kind)).toEqual([
      "duplicate-workspace-id", "invalid-workspace-name", "invalid-tree", "active-workspace-missing", "leaf-tile-binding-mismatch",
    ]);
  });
});

/** A store that counts its writes. */
function counting(text: string | null = null): { readonly storage: TilingLayoutStorage; readonly writes: () => number; readonly text: () => string | null } {
  let held = text;
  let count = 0;
  const write = (next: string | null): void => {
    count += 1;
    held = next;
  };
  return { storage: { getItem: () => held, setItem: (_key, value) => write(value), removeItem: () => write(null) }, writes: () => count, text: () => held };
}
const helper = (registry: SpaceRegistry, storage: TilingLayoutStorage, onError?: (error: unknown) => void): PersistedSpaceSet =>
  createPersistedSpaceSet({ spaces: registry, storageKey: "k", version: 1, defaults: setOf(tree("home", null)), storage, onError });

describe("unknown-kind-keeps-tiles", (): void => {
  const seats = ["p", "q", "r"].map((tileId) => ({ leafId: `leaf:${tileId}`, tileId, traits: { minBBoxPx: { widthPx: 111 } } }));
  const mixed = setOf(
    tree("trees", split("r", "horizontal", leaf("a"), leaf("b"), 0.3)),
    strip("strip", { columns: [{ id: "column:p", width: 300, seats: seats.slice(0, 2), activeTileId: "q" }, { id: "column:r", width: 400, seats: seats.slice(2), activeTileId: "r" }] }),
    strip("empty"),
  );
  const saved = (): string => {
    const store = counting();
    helper(spaces, store.storage).commit(mixed);
    return store.text()!;
  };

  it("a set both builds know comes back as it was, split trees stored as they always were", (): void => {
    const store = counting(saved());
    expect(helper(spaces, store.storage).load()).toEqual({ set: mixed, status: "sound", details: [] });
    const stored = writeSpaceSet(spaces, mixed);
    expect(stored.workspaces[0]).toBe(mixed.workspaces[0]);
    expect(stored.workspaces[1]).toMatchObject({ space: { kind: "strip", version: 1, seats: ["p", "q", "r"].map((tileId) => ({ leafId: `leaf:${tileId}`, tileId })) } });
  });

  it("a build without the kind shows every tile in a split tree, leaves the siblings alone, and writes nothing", (): void => {
    const store = counting(saved());
    const { set, status, details } = helper(treesOnly, store.storage).load();
    expect(status).toBe("repaired");
    expect(details).toEqual([{ reason: "space-rebuilt", workspaceId: "strip" }, { reason: "space-rebuilt", workspaceId: "empty" }]);
    expect(seatsOf(set, "strip").map(({ leafId, tileId }) => [leafId, tileId])).toEqual([["leaf:p", "p"], ["leaf:q", "q"], ["leaf:r", "r"]]);
    expect(set.workspaces[1]).toHaveProperty("layout");
    expect(set.workspaces[2]).toEqual(tree("empty", null));
    expect(set.workspaces[0]).toEqual(mixed.workspaces[0]);
    expect(workspaceSetIssues(set as TilingWorkspaceSet)).toEqual([]);
    expect(store.writes()).toBe(0);
    // The newer build still finds its own strip.
    expect(helper(spaces, store.storage).load().status).toBe("sound");
  });

  type StoredStrip = { space: { -readonly [Key in keyof StoredSpaceWorkspace["space"]]: unknown } };
  const damaged = (change: (stored: StoredStrip) => void): ReturnType<typeof readSpaceSet> => {
    const value = JSON.parse(JSON.stringify(writeSpaceSet(spaces, mixed))) as { workspaces: StoredStrip[] };
    change(value.workspaces[1]);
    return readSpaceSet(spaces, value);
  };

  it.each<[string, (stored: StoredStrip) => void]>([
    ["a model of a later version", (stored) => (stored.space.version = 9)],
    ["no version", (stored) => (stored.space.version = undefined)],
    ["a model that is gone", (stored) => (stored.space.model = null)],
    ["a model that is garbage", (stored) => (stored.space.model = { columns: [{ id: 4 }] })],
    ["an unsound model", (stored) => (stored.space.model = { columns: [{ id: "c", width: -3, slot: { kind: "group", id: "c", members: [leaf("p")], activeMemberId: "leaf:p" } }] })],
    ["an unsound model of every pane", (stored) => ((stored.space.model as { columns: Array<{ width: number }> }).columns[0].width = -3)],
    ["a model short of a pane", (stored) => (stored.space.model as { columns: unknown[] }).columns.pop()],
  ])("%s: rebuilt with every tile", (_name: string, change: (stored: StoredStrip) => void): void => {
    const read = damaged(change)!;
    expect(read.details).toEqual([{ reason: "space-rebuilt", workspaceId: "strip" }]);
    expect(tilesOf(read.set, "strip")).toEqual(["p", "q", "r"]);
    expect(read.set.workspaces[1]).toHaveProperty("layout");
    expect(read.set.workspaces[0]).toEqual(mixed.workspaces[0]);
    expect(ops.issues(read.set)).toEqual([]);
  });

  it.each<[string, string, string]>([
    ["no id", "", "workspace"],
    ["a taken id", "trees", "trees:2"],
  ])("a rebuilt workspace with %s is reported under the id it got", (_name: string, id: string, minted: string): void => {
    const { set, details } = damaged((stored) => Object.assign(stored, { id }).space.version = 9)!;
    expect(set.workspaces.map((w) => w.id)).toEqual(["trees", minted, "empty"]);
    expect(details).toEqual([{ reason: "space-rebuilt", workspaceId: minted }, { reason: "workspace-id-minted", workspaceId: minted }]);
    expect(tilesOf(set, minted)).toEqual(["p", "q", "r"]);
  });

  it.each<[string, string]>([["no leaf id", ""], ["another pane's leaf id", "leaf:p"]])("a rebuilt workspace with a stored pane of %s is reported once",(_name: string, leafId: string): void => {
    const { set, details } = damaged((stored) => {
      stored.space.version = 9;
      stored.space.seats = [{ leafId: "leaf:p", tileId: "p" }, { leafId, tileId: "q" }, { leafId: "leaf:r", tileId: "r" }];
    })!;
    expect(details).toEqual([{ reason: "space-rebuilt", workspaceId: "strip" }]);
    expect(tilesOf(set, "strip")).toEqual(["p", "q", "r"]);
    expect(ops.issues(set)).toEqual([]);
  });

  it("a readable model needs no list beside it, and a bad list costs nothing it holds", (): void => {
    for (const list of [undefined, "x", [null, { leafId: 3, tileId: "p" }]]) {
      expect(damaged((stored) => (stored.space.seats = list))).toEqual({ set: mixed, details: [] });
    }
  });

  it("a driver that throws can't read either", (): void => {
    const throwing = { ...strips, read: (): never => { throw new Error("boom"); } } as AnySpaceDriver;
    const read = readSpaceSet(createSpaceRegistry({ layout: bspSpaceDriver, spaces: [throwing] }), writeSpaceSet(spaces, mixed));
    expect(tilesOf(read!.set, "strip")).toEqual(["p", "q", "r"]);
  });

  it("ids, names, bindings and a dangling active workspace are mended without dropping a pane", (): void => {
    const odd = {
      activeId: "gone",
      workspaces: [
        tree("x", split("r", "horizontal", leaf("a"), leaf("b"))),
        { ...tree("x", split("r", "horizontal", { ...leaf("a"), id: "leaf:b" }, leaf("c"))), name: "  " },
        { ...tree("", leaf("d")), name: "n".repeat(60) },
        tree("x:2", split("r", "horizontal", leaf("e"), leaf("f"), 4)),
      ],
    };
    const { set, details } = readSpaceSet(spaces, odd)!;
    expect(set.workspaces.map((w) => w.id)).toEqual(["x", "x:3", "workspace", "x:2"]);
    expect(set.workspaces.map((w) => w.name.length > 0 && w.name.length <= 40)).toEqual([true, true, true, true]);
    expect(set.workspaces.map((w) => tilesOf(set, w.id))).toEqual([["a", "b"], ["a", "c"], ["d"], ["e", "f"]]);
    expect(set.activeId).toBe("x");
    expect(details.map((d) => `${d.reason} ${d.workspaceId}`)).toEqual([
      "workspace-id-minted x:3", "workspace-renamed x:3", "workspace-id-minted workspace", "workspace-renamed workspace", "leaf-rebound x:3", "space-rebuilt x:2", "active-reset x",
    ]);
    expect(ops.issues(set)).toEqual([]);
  });

  it("a set that is no set gives the defaults, and a kind it can't write is an error, never a silent loss", (): void => {
    const cases: ReadonlyArray<[string | null, string]> = [
      [null, "absent"], ["{", "unreadable"], ["null", "unreadable"], ['{"set":{}}', "unreadable"], ['{"version":2,"set":{}}', "outdated"], ['{"version":1,"set":{"activeId":"a","workspaces":[{"id":"a","name":"A","space":{}}]}}', "unreadable"],
    ];
    for (const [text, status] of cases) {
      const store = counting(text);
      expect(helper(spaces, store.storage).load().status).toBe(status);
      expect(store.writes()).toBe(0);
    }
    const errors: unknown[] = [];
    const store = counting("kept");
    helper(treesOnly, store.storage, (error) => errors.push(error)).commit(mixed);
    expect(errors).toHaveLength(1);
    expect(store.text()).toBe("kept");
  });

  it("commit removes the key for the defaults, and sets are compared by their own kinds", (): void => {
    const store = counting("old");
    helper(spaces, store.storage).commit(setOf(tree("home", null)));
    expect(store.text()).toBeNull();
    expect(sameSpaceSet(spaces, mixed, readSpaceSet(spaces, JSON.parse(JSON.stringify(writeSpaceSet(spaces, mixed))))!.set)).toBe(true);
    expect(sameSpaceSet(spaces, mixed, ops.moveTile(mixed, "p", "empty"))).toBe(false);
  });
});

describe("parse-unlimited-workspaces", (): void => {
  const trees = (count: number): TilingWorkspaceSet => ({
    activeId: "w0", workspaces: Array.from({ length: count }, (_, i) => tree(`w${i}`, i % 3 === 0 ? leaf(`t${i}`) : null)),
  });

  it.each([13, 20, 33, 64])("a stored set of %i workspaces loads sound, unchanged", (count: number): void => {
    const set = trees(count);
    const plain = counting();
    const persisted = createPersistedTilingWorkspaceSet({ storageKey: "k", version: 1, defaults: trees(1), storage: plain.storage });
    persisted.commit(set);
    expect(persisted.load()).toMatchObject({ set, status: "sound" });

    const mixed: AnySet = { ...set, workspaces: set.workspaces.map((w, i) => (i % 2 === 0 ? w : strip(w.id))) };
    const store = counting();
    helper(spaces, store.storage).commit(mixed);
    expect(helper(spaces, store.storage).load()).toEqual({ set: mixed, status: "sound", details: [] });
  });

  it("1024 is read and 1025 is refused, by both readers", (): void => {
    expect(parseWorkspaceSet(trees(1_024))?.workspaces).toHaveLength(1_024);
    expect(parseWorkspaceSet(trees(1_025))).toBeNull();
    expect(readSpaceSet(spaces, trees(1_024))?.set.workspaces).toHaveLength(1_024);
    expect(readSpaceSet(spaces, trees(1_025))).toBeNull();
  });
});
