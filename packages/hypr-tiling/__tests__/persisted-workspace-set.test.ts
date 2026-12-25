/**
 * A saved workspace set comes back through one call: `parseWorkspaceSet`,
 * the `orphanTiles` / `geometry` options and `details` of `repairWorkspaceSet`,
 * and `createPersistedTilingWorkspaceSet`. Properties use the seeded
 * generators of `golden/cases.ts`; each has a control arm and a minimum count
 * of cases where the rule fires, so a helper that does nothing fails them.
 */
import { describe, expect, it } from "@jest/globals";
import { seeded, randomTree } from "./golden/cases";
import { assertLayoutIntegrity } from "../engine/layout-normalize";
import { createPersistedTilingLayout, type TilingLayoutStorage } from "../engine/persisted-layout";
import { readStoredLayoutNode } from "../engine/persisted-shared";
import { createPersistedTilingWorkspaceSet } from "../engine/persisted-workspace-set";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingSplitNode } from "../engine/types";
import {
  createWorkspace,
  deleteWorkspace,
  hideTileFromWorkspace,
  moveTileToWorkspace,
  parseWorkspaceSet,
  renameWorkspace,
  repairWorkspaceSet,
  showTileInWorkspace,
  switchWorkspace,
  workspaceSetEquals,
  workspaceSetIssues,
  type RepairWorkspaceSetOptions,
  type TilingWorkspace,
  type TilingWorkspaceSet,
  type TilingWorkspaceSetRepairResult,
} from "../engine/workspace-set";

// ── helpers ──────────────────────────────────────────────────────────────────

const CONFIG: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8 };
const DESK = { config: CONFIG, containerWidthPx: 1440, containerHeightPx: 900 } as const;

function leaf(tileId: string, id: string = `leaf:${tileId}`): TilingLeafNode {
  return { kind: "leaf", id, tileId };
}

function split(id: string, ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode {
  return { kind: "split", id, axis: "horizontal", ratio, first, second };
}

function seatsOf(tree: TilingLayoutNode | null): Array<{ leafId: string; tileId: string }> {
  if (tree == null) {
    return [];
  }
  if (tree.kind === "leaf") {
    return [{ leafId: tree.id, tileId: tree.tileId }];
  }
  if (tree.kind === "group") {
    return tree.members.map((member: TilingLeafNode) => ({ leafId: member.id, tileId: member.tileId }));
  }
  return [...seatsOf(tree.first), ...seatsOf(tree.second)];
}

function tilesShown(set: TilingWorkspaceSet): Set<string> {
  return new Set(set.workspaces.flatMap((workspace: TilingWorkspace) => seatsOf(workspace.layout).map((seat) => seat.tileId)));
}

function leafIdsShown(set: TilingWorkspaceSet): Set<string> {
  return new Set(set.workspaces.flatMap((workspace: TilingWorkspace) => seatsOf(workspace.layout).map((seat) => seat.leafId)));
}

/** A storage that records writes; `failWrites` makes every write throw. */
function spyStorage(initial: Record<string, string> = {}, failWrites: boolean = false) {
  const map = new Map<string, string>(Object.entries(initial));
  const writes: string[] = [];
  const storage: TilingLayoutStorage = {
    getItem: (key: string): string | null => map.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      writes.push(`set ${key}`);
      if (failWrites) {
        throw new Error("QuotaExceededError");
      }
      map.set(key, value);
    },
    removeItem: (key: string): void => {
      writes.push(`remove ${key}`);
      if (failWrites) {
        throw new Error("SecurityError");
      }
      map.delete(key);
    },
  };
  return { storage, writes, map };
}

const POOL: ReadonlyArray<string> = ["A", "B", "C", "D", "E", "F", "G", "H"];

/** A sound random set over POOL: 1..4 workspaces, rich trees, leaf ids `L-<tile>` everywhere (one binding per tile). */
function randomSet(r: () => number): TilingWorkspaceSet {
  const count: number = 1 + Math.floor(r() * 4);
  const workspaces: TilingWorkspace[] = [];
  for (let index = 0; index < count; index += 1) {
    const tiles: string[] = POOL.filter((): boolean => r() < 0.5);
    const layout: TilingLayoutNode | null = tiles.length === 0 ? null : randomTree(r, tiles, true, `w${index}s`);
    workspaces.push({ id: `ws-${index}`, name: `Space ${index + 1}`, layout });
  }
  return { workspaces, activeId: workspaces[Math.floor(r() * count)].id };
}

/** The group members `randomTree` adds are tiles `<tile>x`: the expected list for a set is every tile it shows. */
function expectedOf(set: TilingWorkspaceSet): string[] {
  return [...tilesShown(set)].sort();
}

/** Set-level defects the parse accepts and the repair fixes. */
function damage(r: () => number, set: TilingWorkspaceSet): unknown {
  const json = JSON.parse(JSON.stringify(set)) as {
    activeId: string;
    workspaces: Array<{ id: string; name: string; layout: unknown }>;
  };
  const roll: number = r();
  if (roll < 0.15) {
    json.activeId = "gone";
  } else if (roll < 0.3) {
    json.workspaces[0].name = "   ";
  } else if (roll < 0.45 && json.workspaces.length > 1) {
    json.workspaces[1].id = json.workspaces[0].id;
  } else if (roll < 0.6) {
    json.workspaces[0].layout = { kind: "leaf", id: "stranger", tileId: "Z" };
  } else if (roll < 0.75) {
    const walk = (node: unknown): void => {
      const record = node as { kind?: string; ratio?: number; first?: unknown; second?: unknown };
      if (record?.kind === "split") {
        record.ratio = r() < 0.5 ? 0.004 : 1.5;
        return;
      }
    };
    walk(json.workspaces.find((workspace) => workspace.layout != null)?.layout);
  } else {
    json.workspaces[0].id = "";
  }
  return json;
}

/** Values that are not a set at all. */
function garbage(r: () => number): unknown {
  const choices: ReadonlyArray<unknown> = [
    null,
    42,
    "set",
    [],
    { activeId: "a" },
    { activeId: "a", workspaces: [] },
    { activeId: 1, workspaces: [{ id: "a", name: "A", layout: null }] },
    { activeId: "a", workspaces: [{ id: "a", name: "A", layout: { kind: "split", id: "s", axis: "x", ratio: 0.5 } }] },
    { activeId: "a", workspaces: [{ id: "a", name: "A", layout: { kind: "leaf", id: "l", tileId: "t", sizing: "wide" } }] },
    { activeId: "a", workspaces: [{ id: "a", name: 7, layout: null }] },
    { activeId: "a", workspaces: Array.from({ length: 1_025 }, (_, i) => ({ id: `w${i}`, name: "W", layout: null })) },
  ];
  return choices[Math.floor(r() * choices.length)];
}

// ── parseWorkspaceSet ────────────────────────────────────────────────────────

describe("parseWorkspaceSet", (): void => {
  const sound: TilingWorkspaceSet = {
    activeId: "home",
    workspaces: [
      { id: "home", name: "Home", layout: split("root", 0.4, leaf("a"), leaf("b")) },
      { id: "empty", name: "Empty", layout: null },
    ],
  };

  it("returns a checked copy of a set, dropping unknown fields", (): void => {
    const input = JSON.parse(JSON.stringify(sound)) as Record<string, unknown>;
    (input as { extra?: string }).extra = "x";
    (input.workspaces as Array<Record<string, unknown>>)[0].colour = "red";
    const parsed: TilingWorkspaceSet | null = parseWorkspaceSet(input);
    expect(parsed).toEqual(sound);
    expect(parsed).not.toBe(input);
    expect(Object.keys(parsed as object).sort()).toEqual(["activeId", "workspaces"]);
  });

  it("accepts what the repair fixes: empty and duplicate ids, a blank name, a ratio outside [0, 1], a dangling active id", (): void => {
    const odd = {
      activeId: "gone",
      workspaces: [
        { id: "", name: " ", layout: split("s", 1.5, leaf("a"), leaf("b")) },
        { id: "x", name: "X", layout: null },
        { id: "x", name: "X again", layout: null },
      ],
    };
    expect(parseWorkspaceSet(odd)).not.toBeNull();
  });

  it.each([
    ["not an object", 5],
    ["an array", []],
    ["no active id", { workspaces: [{ id: "a", name: "A", layout: null }] }],
    ["no workspaces", { activeId: "a", workspaces: [] }],
    ["more than 1024 workspaces", { activeId: "w0", workspaces: Array.from({ length: 1_025 }, (_, i) => ({ id: `w${i}`, name: "W", layout: null })) }],
    ["a missing layout", { activeId: "a", workspaces: [{ id: "a", name: "A" }] }],
    ["a split without its second child", { activeId: "a", workspaces: [{ id: "a", name: "A", layout: { kind: "split", id: "s", axis: "horizontal", ratio: 0.5, first: leaf("a") } }] }],
    ["a group holding a split", { activeId: "a", workspaces: [{ id: "a", name: "A", layout: { kind: "group", id: "g", activeMemberId: "l", members: [split("s", 0.5, leaf("a"), leaf("b"))] } }] }],
    ["a mistyped sizing", { activeId: "a", workspaces: [{ id: "a", name: "A", layout: { ...leaf("a"), sizing: "x" } }] }],
    ["a mistyped collapsed", { activeId: "a", workspaces: [{ id: "a", name: "A", layout: { ...leaf("a"), collapsed: "y" } }] }],
    ["a mistyped gap", { activeId: "a", workspaces: [{ id: "a", name: "A", layout: { ...split("s", 0.5, leaf("a"), leaf("b")), gapPx: "z" } }] }],
    ["an unknown layout mode", { activeId: "a", workspaces: [{ id: "a", name: "A", layout: { ...split("s", 0.5, leaf("a"), leaf("b")), layoutMode: 5 } }] }],
    ["a non-finite ratio", { activeId: "a", workspaces: [{ id: "a", name: "A", layout: { ...split("s", 0.5, leaf("a"), leaf("b")), ratio: "0.5" } }] }],
  ])("rejects %s", (_label: string, value: unknown): void => {
    expect(parseWorkspaceSet(value)).toBeNull();
  });

  it("rejects a tree deeper than 1024 levels, and keeps a deep real layout", (): void => {
    let tree: TilingLayoutNode = leaf("t0");
    for (let depth = 1; depth < 1030; depth += 1) {
      tree = split(`s${depth}`, 0.5, tree, leaf(`t${depth}`));
    }
    expect(parseWorkspaceSet({ activeId: "a", workspaces: [{ id: "a", name: "A", layout: tree }] })).toBeNull();
    // A dwindle of 120 tiles is 120 levels deep: the shared check (both helpers, load and commit) keeps it.
    let deep: TilingLayoutNode = leaf("t0");
    for (let depth = 1; depth < 120; depth += 1) {
      deep = split(`s${depth}`, 0.5, deep, leaf(`t${depth}`));
    }
    expect(parseWorkspaceSet({ activeId: "a", workspaces: [{ id: "a", name: "A", layout: deep }] })).not.toBeNull();
    expect(readStoredLayoutNode(deep)).toEqual(deep);
  });

  it("round-trips the rich trees the library builds (every optional field)", (): void => {
    const r = seeded(7);
    let rich = 0;
    for (let index = 0; index < 200; index += 1) {
      const set: TilingWorkspaceSet = randomSet(r);
      const parsed = parseWorkspaceSet(JSON.parse(JSON.stringify(set)));
      expect(parsed).toEqual(JSON.parse(JSON.stringify(set)));
      if (JSON.stringify(set).match(/sizing|minBBoxPx|collapsed|gapPx|layoutMode/)) {
        rich += 1;
      }
    }
    expect(rich).toBeGreaterThan(60);
  });

  /** The single-tree helper's check as of 26.11.15, kept here as the reference the new check must not be looser than. */
  function previousCheck(value: unknown): boolean {
    if (typeof value !== "object" || value === null) {
      return false;
    }
    const node = value as Record<string, unknown>;
    if (node.kind === "leaf") {
      return typeof node.id === "string" && typeof node.tileId === "string";
    }
    if (node.kind === "split") {
      return (
        typeof node.id === "string" &&
        (node.axis === "horizontal" || node.axis === "vertical") &&
        typeof node.ratio === "number" &&
        Number.isFinite(node.ratio) &&
        previousCheck(node.first) &&
        previousCheck(node.second)
      );
    }
    if (node.kind === "group") {
      return (
        typeof node.id === "string" &&
        typeof node.activeMemberId === "string" &&
        Array.isArray(node.members) &&
        node.members.length > 0 &&
        node.members.every(previousCheck)
      );
    }
    return false;
  }

  /** Random damage to one field of a tree, as a stored value could carry. */
  function mutateTree(r: () => number, tree: TilingLayoutNode): unknown {
    const json = JSON.parse(JSON.stringify(tree)) as Record<string, unknown>;
    const nodes: Array<Record<string, unknown>> = [];
    const walk = (node: Record<string, unknown>): void => {
      nodes.push(node);
      for (const key of ["first", "second"]) {
        if (typeof node[key] === "object" && node[key] !== null) {
          walk(node[key] as Record<string, unknown>);
        }
      }
      if (Array.isArray(node.members)) {
        (node.members as Array<Record<string, unknown>>).forEach(walk);
      }
    };
    walk(json);
    const target = nodes[Math.floor(r() * nodes.length)];
    const keys: string[] = ["kind", "id", "tileId", "axis", "ratio", "first", "second", "members", "activeMemberId", "sizing", "collapsed", "gapPx", "layoutMode"];
    const key: string = keys[Math.floor(r() * keys.length)];
    const values: unknown[] = [undefined, null, 3, "x", [], {}, Number.NaN, true];
    target[key] = values[Math.floor(r() * values.length)];
    return json;
  }

  it("is no looser than the single-tree check: whatever it accepts, the previous check and the single-tree load accept", (): void => {
    const r = seeded(11);
    let accepted = 0;
    let rejected = 0;
    for (let index = 0; index < 600; index += 1) {
      const tree: TilingLayoutNode = randomTree(r, POOL.slice(0, 2 + Math.floor(r() * 6)), true);
      const stored: unknown = r() < 0.8 ? mutateTree(r, tree) : JSON.parse(JSON.stringify(tree));
      const parsed = parseWorkspaceSet({ activeId: "a", workspaces: [{ id: "a", name: "A", layout: stored }] });
      if (parsed === null) {
        rejected += 1;
        continue;
      }
      accepted += 1;
      expect(previousCheck(stored)).toBe(true);
      // The single-tree load shares the check: an accepted value is not reset as malformed.
      const { storage, writes } = spyStorage({ k: JSON.stringify(stored) });
      const fallback: TilingLayoutNode = leaf("fallback");
      const loaded = createPersistedTilingLayout({
        storageKey: "k",
        expectedTileIds: seatsOf(parsed.workspaces[0].layout).map((seat) => seat.tileId),
        fallbackLayout: fallback,
        config: CONFIG,
        storage,
        resolveContainerSize: () => ({ containerWidthPx: 4000, containerHeightPx: 3000 }),
      }).load();
      if (loaded === fallback || writes.length > 0) {
        // Only an integrity rebuild may reset it, never the shape check.
        expect(assertLayoutIntegrity(parsed.workspaces[0].layout as TilingLayoutNode).requiresRebuild).toBe(true);
      }
    }
    expect(accepted).toBeGreaterThan(100);
    expect(rejected).toBeGreaterThan(100);
  });
});

// ── repairWorkspaceSet: details, orphanTiles, geometry ────────────────────────

describe("repairWorkspaceSet details", (): void => {
  const cases: ReadonlyArray<{
    readonly reason: string;
    readonly set: TilingWorkspaceSet;
    readonly options?: RepairWorkspaceSetOptions;
    readonly detail: Record<string, string>;
  }> = [
    { reason: "workspace-created", set: { activeId: "x", workspaces: [] }, detail: { workspaceId: "main" } },
    {
      reason: "workspace-dropped",
      set: { activeId: "a", workspaces: [{ id: "a", name: "A", layout: null }, { id: "a", name: "B", layout: null }] },
      detail: { workspaceId: "a" },
    },
    { reason: "workspace-renamed", set: { activeId: "a", workspaces: [{ id: "a", name: "  ", layout: null }] }, detail: { workspaceId: "a" } },
    {
      reason: "tree-rebuilt",
      set: { activeId: "a", workspaces: [{ id: "a", name: "A", layout: split("s", 1.5, leaf("p"), leaf("q")) }] },
      detail: { workspaceId: "a" },
    },
    {
      reason: "leaf-rebound",
      set: {
        activeId: "a",
        workspaces: [
          { id: "a", name: "A", layout: leaf("p", "one") },
          { id: "b", name: "B", layout: leaf("p", "two") },
        ],
      },
      detail: { workspaceId: "b", leafId: "two", tileId: "p" },
    },
    {
      reason: "leaf-removed",
      set: {
        activeId: "a",
        workspaces: [
          { id: "a", name: "A", layout: leaf("p", "one") },
          { id: "b", name: "B", layout: split("s", 0.5, leaf("q", "one"), leaf("r")) },
        ],
      },
      detail: { workspaceId: "b", leafId: "one", tileId: "q" },
    },
    {
      reason: "unknown-tile-pruned",
      set: { activeId: "a", workspaces: [{ id: "a", name: "A", layout: split("s", 0.5, leaf("p"), leaf("z")) }] },
      options: { expectedTileIds: ["p"], orphanTiles: "ignore" },
      detail: { workspaceId: "a", leafId: "leaf:z", tileId: "z" },
    },
    {
      reason: "orphan-seated",
      set: { activeId: "a", workspaces: [{ id: "a", name: "A", layout: leaf("p") }] },
      options: { expectedTileIds: ["p", "q"] },
      detail: { workspaceId: "a", leafId: "leaf:q", tileId: "q" },
    },
    {
      reason: "geometry-repaired",
      set: { activeId: "a", workspaces: [{ id: "a", name: "A", layout: split("s", 0.004, leaf("p"), leaf("q")) }] },
      options: { geometry: DESK },
      detail: { workspaceId: "a" },
    },
    { reason: "active-reset", set: { activeId: "gone", workspaces: [{ id: "a", name: "A", layout: null }] }, detail: { workspaceId: "a" } },
  ];

  it("covers every reason", (): void => {
    expect(new Set(cases.map((entry) => entry.reason)).size).toBe(10);
  });

  it.each(cases.map((entry) => [entry.reason, entry] as const))("%s carries the documented ids", (reason, entry): void => {
    const result: TilingWorkspaceSetRepairResult = repairWorkspaceSet(entry.set, entry.options);
    const detail = result.details.find((candidate) => candidate.reason === reason);
    expect(detail).toBeDefined();
    expect(detail).toMatchObject(entry.detail);
    expect(result.details.map((candidate) => candidate.reason)).toEqual(result.reasons);
  });

  it("geometry-repaired comes before active-reset, in the union order", (): void => {
    const result = repairWorkspaceSet(
      { activeId: "gone", workspaces: [{ id: "a", name: "A", layout: split("s", 0.004, leaf("p"), leaf("q")) }] },
      { geometry: DESK },
    );
    expect(result.reasons).toEqual(["geometry-repaired", "active-reset"]);
  });
});

describe("repairWorkspaceSet orphanTiles", (): void => {
  const set: TilingWorkspaceSet = {
    activeId: "a",
    workspaces: [{ id: "a", name: "A", layout: split("s", 0.5, leaf("p"), leaf("z")) }],
  };

  it('"ignore" leaves a hidden tile hidden, is no issue, and still prunes an unknown tile', (): void => {
    const result = repairWorkspaceSet(set, { expectedTileIds: ["p", "q"], orphanTiles: "ignore" });
    expect(result.reasons).toEqual(["unknown-tile-pruned"]);
    expect([...tilesShown(result.set)]).toEqual(["p"]);
    expect(workspaceSetIssues(result.set, { expectedTileIds: ["p", "q"], orphanTiles: "ignore" })).toEqual([]);
    expect(workspaceSetIssues(result.set, { expectedTileIds: ["p", "q"] }).map((issue) => issue.kind)).toEqual(["orphan-tile"]);
  });

  it('"seat-in-active" (the default) shows it again, as today', (): void => {
    const result = repairWorkspaceSet(set, { expectedTileIds: ["p", "q"] });
    expect(result.reasons).toEqual(["unknown-tile-pruned", "orphan-seated"]);
    expect([...tilesShown(result.set)].sort()).toEqual(["p", "q"]);
  });
});

describe("repairWorkspaceSet geometry", (): void => {
  const collapsed: TilingWorkspaceSet = {
    activeId: "a",
    workspaces: [
      { id: "a", name: "A", layout: split("s", 0.004, leaf("p"), leaf("q")) },
      { id: "b", name: "B", layout: split("t", 0.5, leaf("r"), leaf("s")) },
    ],
  };

  it("fits a collapsed ratio and keeps every other tree by reference", (): void => {
    const result = repairWorkspaceSet(collapsed, { geometry: DESK });
    expect(result.reasons).toEqual(["geometry-repaired"]);
    expect(result.set.workspaces[1].layout).toBe(collapsed.workspaces[1].layout);
    expect(assertLayoutIntegrity(result.set.workspaces[0].layout as TilingLayoutNode, DESK).ok).toBe(true);
    expect(seatsOf(result.set.workspaces[0].layout)).toEqual(seatsOf(collapsed.workspaces[0].layout));
  });

  it("is off without the option, and at a size of 1 px or less", (): void => {
    expect(repairWorkspaceSet(collapsed).reasons).toEqual([]);
    expect(repairWorkspaceSet(collapsed, { geometry: { ...DESK, containerWidthPx: 1 } }).reasons).toEqual([]);
    expect(repairWorkspaceSet(collapsed, { geometry: { ...DESK, containerHeightPx: 0 } }).set).toBe(collapsed);
  });

  it("checks each tree alone: set-wide expected tiles never make a tree look broken", (): void => {
    const sound: TilingWorkspaceSet = { activeId: "b", workspaces: [collapsed.workspaces[1]] };
    const result = repairWorkspaceSet(sound, { geometry: DESK, expectedTileIds: ["r", "s", "elsewhere"], orphanTiles: "ignore" });
    expect(result.reasons).toEqual([]);
    expect(result.set).toBe(sound);
  });

  it("a tree that does not fit the size stays as saved, also where the size-free settle would change it (two pins in one row)", (): void => {
    // The smallest tree the properties found: B and C pinned side by side in a row of four panes at 240 px, where the
    // short room leaves B no width. The settle drops C's pin, and the settled tree does not fit either.
    const row: TilingLayoutNode = {
      kind: "split",
      id: "w2s0",
      axis: "horizontal",
      ratio: 0.42,
      first: {
        kind: "split",
        id: "w2s1",
        axis: "horizontal",
        ratio: 0.616,
        first: {
          kind: "split",
          id: "w2s2",
          axis: "horizontal",
          ratio: 0.208,
          first: { kind: "leaf", id: "L-B", tileId: "B", sizing: { width: "static", widthPx: 173 } },
          second: { kind: "leaf", id: "L-C", tileId: "C", sizing: { width: "static", widthPx: 227 } },
        },
        second: {
          kind: "group",
          id: "G-D",
          members: [
            { kind: "leaf", id: "L-D", tileId: "D" },
            { kind: "leaf", id: "L-Dx", tileId: "Dx" },
          ],
          activeMemberId: "L-D",
        },
      },
      second: { kind: "leaf", id: "L-H", tileId: "H", resizeFloor: "body" },
      gapPx: 13,
    };
    const geometry = { config: CONFIG, containerWidthPx: 240, containerHeightPx: 160 };
    expect(assertLayoutIntegrity(row, geometry).ok).toBe(false);
    const saved: TilingWorkspaceSet = { activeId: "w", workspaces: [{ id: "w", name: "W", layout: row }] };
    const result = repairWorkspaceSet(saved, { geometry });
    expect(result.reasons).toEqual([]);
    expect(result.set).toBe(saved);
  });
});

// ── properties of the repair ─────────────────────────────────────────────────

describe("repairWorkspaceSet properties", (): void => {
  const SIZES = [
    { containerWidthPx: 1440, containerHeightPx: 900 },
    { containerWidthPx: 390, containerHeightPx: 700 },
    { containerWidthPx: 240, containerHeightPx: 160 },
  ];

  function randomInput(r: () => number): TilingWorkspaceSet {
    const set: TilingWorkspaceSet = randomSet(r);
    if (r() < 0.6) {
      const damaged = parseWorkspaceSet(damage(r, set));
      if (damaged != null) {
        return damaged;
      }
    }
    return set;
  }

  it("settles: repairing a repaired set changes nothing and gives no reasons (with and without geometry)", (): void => {
    const r = seeded(21);
    let fired = 0;
    let geometryFired = 0;
    for (let index = 0; index < 400; index += 1) {
      const input: TilingWorkspaceSet = randomInput(r);
      const expected: string[] = expectedOf(input).filter((): boolean => r() < 0.9);
      const options: RepairWorkspaceSetOptions = {
        expectedTileIds: r() < 0.7 ? expected : undefined,
        orphanTiles: r() < 0.5 ? "ignore" : "seat-in-active",
        geometry: r() < 0.7 ? { config: CONFIG, ...SIZES[Math.floor(r() * SIZES.length)] } : undefined,
      };
      const once = repairWorkspaceSet(input, options);
      const twice = repairWorkspaceSet(once.set, options);
      expect(twice.reasons).toEqual([]);
      expect(twice.set).toBe(once.set);
      expect(workspaceSetIssues(once.set, options)).toEqual([]);
      if (once.reasons.length > 0) {
        fired += 1;
      }
      if (once.reasons.includes("geometry-repaired")) {
        geometryFired += 1;
      }
    }
    expect(fired).toBeGreaterThan(150);
    // Only trees the repair can fix are replaced (36 of these runs at this seed).
    expect(geometryFired).toBeGreaterThan(25);
  });

  it('leave means leave: under "ignore" no tile is shown that the input did not show, and no unknown tile remains', (): void => {
    const r = seeded(22);
    let pruned = 0;
    for (let index = 0; index < 300; index += 1) {
      const input: TilingWorkspaceSet = randomInput(r);
      const expected: string[] = expectedOf(input).filter((): boolean => r() < 0.7);
      const ignore = repairWorkspaceSet(input, { expectedTileIds: expected, orphanTiles: "ignore" });
      const before: Set<string> = tilesShown(input);
      for (const tile of tilesShown(ignore.set)) {
        expect(before.has(tile)).toBe(true);
        expect(expected.includes(tile)).toBe(true);
      }
      expect(ignore.reasons).not.toContain("orphan-seated");
      if (ignore.reasons.includes("unknown-tile-pruned")) {
        pruned += 1;
      }
      // Control arm: "seat-in-active" shows every expected tile.
      const seat = repairWorkspaceSet(input, { expectedTileIds: expected });
      const shown: Set<string> = tilesShown(seat.set);
      for (const tile of expected) {
        expect(shown.has(tile)).toBe(true);
      }
    }
    expect(pruned).toBeGreaterThan(100);
  });

  it("details match reasons and name real workspaces and seats", (): void => {
    const r = seeded(23);
    let seatDetails = 0;
    for (let index = 0; index < 400; index += 1) {
      const input: TilingWorkspaceSet = randomInput(r);
      const expected: string[] = expectedOf(input).filter((): boolean => r() < 0.8);
      const result = repairWorkspaceSet(input, {
        expectedTileIds: r() < 0.7 ? [...expected, "extra"] : undefined,
        geometry: r() < 0.5 ? DESK : undefined,
      });
      expect(result.details.map((detail) => detail.reason)).toEqual(result.reasons);
      const ids = new Set([...input.workspaces, ...result.set.workspaces].map((workspace) => workspace.id));
      const inputLeaves: Set<string> = leafIdsShown(input);
      const resultLeaves: Set<string> = leafIdsShown(result.set);
      for (const detail of result.details) {
        expect(detail.workspaceId).toBeDefined();
        expect(ids.has(detail.workspaceId)).toBe(true);
        if (detail.reason === "leaf-rebound" || detail.reason === "leaf-removed" || detail.reason === "unknown-tile-pruned") {
          expect(inputLeaves.has(detail.leafId as string)).toBe(true);
          seatDetails += 1;
        }
        if (detail.reason === "orphan-seated") {
          expect(resultLeaves.has(detail.leafId as string)).toBe(true);
          seatDetails += 1;
        }
      }
    }
    expect(seatDetails).toBeGreaterThan(100);
  });

  it("geometry keeps every seat, and a replaced tree always passes the size check", (): void => {
    const r = seeded(24);
    let replaced = 0;
    let keptAsSaved = 0;
    // The two smallest sizes come up more often: a tree that cannot be fixed at a size is what the kept-as-saved arm needs.
    const pressure = [SIZES[0], SIZES[1], SIZES[1], SIZES[2], SIZES[2], SIZES[2]];
    for (let index = 0; index < 900; index += 1) {
      const input: TilingWorkspaceSet = randomInput(r);
      const size = pressure[Math.floor(r() * pressure.length)];
      const geometry = { config: CONFIG, ...size };
      const without = repairWorkspaceSet(input);
      const withGeometry = repairWorkspaceSet(input, { geometry });
      expect(without.reasons).not.toContain("geometry-repaired");
      withGeometry.set.workspaces.forEach((workspace: TilingWorkspace, at: number): void => {
        const before: TilingLayoutNode | null = without.set.workspaces[at].layout;
        expect(seatsOf(workspace.layout)).toEqual(seatsOf(before));
        const fitted: boolean = withGeometry.details.some(
          (detail) => detail.reason === "geometry-repaired" && detail.workspaceId === workspace.id,
        );
        if (fitted) {
          expect(assertLayoutIntegrity(workspace.layout as TilingLayoutNode, geometry).ok).toBe(true);
          replaced += 1;
        } else if (before != null && !assertLayoutIntegrity(before, geometry).ok) {
          // Not fixable at this size: kept as saved.
          expect(workspace.layout).toEqual(before);
          keptAsSaved += 1;
        }
      });
    }
    expect(replaced).toBeGreaterThan(40);
    // Measured at this seed: 31 kept as saved (10 with 300 draws over the three sizes evenly).
    expect(keptAsSaved).toBeGreaterThan(20);
    // Control arm: a collapsed ratio in a tree that fits the desk is fitted (nearly always; the
    // repair cannot fix every such tree, and those stay as saved).
    let fitted = 0;
    let tried = 0;
    for (let index = 0; index < 60; index += 1) {
      const tiles: string[] = POOL.slice(0, 2 + Math.floor(r() * 3));
      const tree = randomTree(r, tiles, false) as TilingLayoutNode;
      if (tree.kind !== "split") {
        continue;
      }
      tried += 1;
      const broken: TilingLayoutNode = { ...tree, ratio: r() < 0.5 ? 0.005 : 0.995 };
      const result = repairWorkspaceSet({ activeId: "a", workspaces: [{ id: "a", name: "A", layout: broken }] }, { geometry: DESK });
      if (result.reasons.includes("geometry-repaired")) {
        expect(assertLayoutIntegrity(result.set.workspaces[0].layout as TilingLayoutNode, DESK).ok).toBe(true);
        fitted += 1;
      } else {
        expect(result.set.workspaces[0].layout).toBe(broken);
      }
    }
    expect(fitted).toBeGreaterThan(tried * 0.9);
  });
});

// ── createPersistedTilingWorkspaceSet ────────────────────────────────────────

describe("createPersistedTilingWorkspaceSet", (): void => {
  const DEFAULTS: TilingWorkspaceSet = {
    activeId: "home",
    workspaces: [
      { id: "home", name: "Home", layout: split("root", 0.4, leaf("a"), leaf("b")) },
      { id: "more", name: "More", layout: leaf("c") },
    ],
  };
  const TILES: ReadonlyArray<string> = ["a", "b", "c", "d"];
  const envelope = (set: unknown, version: unknown = 3): string => JSON.stringify({ version, set });
  const make = (storage: TilingLayoutStorage, extra: object = {}) =>
    createPersistedTilingWorkspaceSet({
      storageKey: "k",
      version: 3,
      defaults: DEFAULTS,
      expectedTileIds: TILES,
      orphanTiles: "ignore",
      storage,
      ...extra,
    });

  it("the defaults are sound with the helper's own options", (): void => {
    expect(workspaceSetIssues(DEFAULTS, { expectedTileIds: TILES, orphanTiles: "ignore" })).toEqual([]);
  });

  it("absent, unreadable and outdated give the defaults by reference and write nothing", (): void => {
    const values: ReadonlyArray<[string | undefined, string]> = [
      [undefined, "absent"],
      ["{not json", "unreadable"],
      ["[1,2]", "unreadable"],
      [JSON.stringify({ set: DEFAULTS }), "unreadable"],
      [envelope(DEFAULTS, "3"), "unreadable"],
      [envelope({ activeId: "a" }), "unreadable"],
      [envelope(DEFAULTS, 6), "outdated"],
    ];
    for (const [raw, status] of values) {
      const { storage, writes } = spyStorage(raw === undefined ? {} : { k: raw });
      const loaded = make(storage).load();
      expect(loaded.status).toBe(status);
      expect(loaded.set).toBe(DEFAULTS);
      expect(loaded.reasons).toEqual([]);
      expect(writes).toEqual([]);
    }
  });

  it("a stored set from an older version is outdated even when the new check would reject it", (): void => {
    const { storage } = spyStorage({ k: envelope({ legacy: true }, 2) });
    expect(make(storage).load().status).toBe("outdated");
  });

  it("an unreadable storage counts as absent", (): void => {
    const storage: TilingLayoutStorage = {
      getItem: (): string | null => {
        throw new Error("SecurityError");
      },
      setItem: (): void => undefined,
      removeItem: (): void => undefined,
    };
    expect(make(storage).load()).toEqual({ set: DEFAULTS, status: "absent", reasons: [], details: [] });
  });

  it("repairs on load, reports the library's reasons, and does not write (the next commit does)", (): void => {
    const broken = {
      activeId: "gone",
      workspaces: [
        { id: "home", name: "Home", layout: split("root", 0.004, leaf("a"), { kind: "group", id: "g", activeMemberId: "leaf:b", members: [leaf("b"), leaf("stranger")] }) },
      ],
    };
    const { storage, writes } = spyStorage({ k: envelope(broken) });
    const loaded = make(storage, { geometry: { config: CONFIG, resolveContainerSize: () => ({ containerWidthPx: 1440, containerHeightPx: 900 }) } }).load();
    expect(loaded.status).toBe("repaired");
    expect(loaded.reasons).toEqual(["unknown-tile-pruned", "geometry-repaired", "active-reset"]);
    expect(loaded.details[0]).toEqual({ reason: "unknown-tile-pruned", workspaceId: "home", leafId: "leaf:stranger", tileId: "stranger" });
    expect(writes).toEqual([]);
  });

  it("commit stores { version, set } and removes the key for the defaults; clear removes it", (): void => {
    const { storage, map } = spyStorage();
    const saved = make(storage);
    const edited: TilingWorkspaceSet = switchWorkspace(DEFAULTS, "more");
    saved.commit(edited);
    expect(map.get("k")).toBe(JSON.stringify({ version: 3, set: edited }));
    saved.commit(DEFAULTS);
    expect(map.has("k")).toBe(false);
    saved.commit(edited);
    expect(saved.clear()).toBe(DEFAULTS);
    expect(map.has("k")).toBe(false);
  });

  it("a failed save calls onError and leaves storage as it was", (): void => {
    const { storage, map } = spyStorage({ k: "previous" }, true);
    const errors: string[] = [];
    const saved = make(storage, { onError: (_error: unknown, operation: string): void => void errors.push(operation) });
    expect((): void => saved.commit(switchWorkspace(DEFAULTS, "more"))).not.toThrow();
    expect((): void => saved.commit(DEFAULTS)).not.toThrow();
    expect(saved.clear()).toBe(DEFAULTS);
    expect(errors).toEqual(["commit", "commit", "clear"]);
    expect(map.get("k")).toBe("previous");
  });

  it("never throws and never writes on load; usable values come back, garbage gives the defaults", (): void => {
    const r = seeded(31);
    let sound = 0;
    let repaired = 0;
    let rejected = 0;
    for (let index = 0; index < 500; index += 1) {
      const set: TilingWorkspaceSet = randomSet(r);
      const tiles: string[] = expectedOf(set);
      const roll: number = r();
      const value: unknown = roll < 0.35 ? set : roll < 0.75 ? damage(r, set) : garbage(r);
      const { storage, writes } = spyStorage({ k: envelope(value) });
      const saved = createPersistedTilingWorkspaceSet({
        storageKey: "k",
        version: 3,
        defaults: DEFAULTS,
        expectedTileIds: tiles,
        orphanTiles: "ignore",
        geometry: r() < 0.5 ? { config: CONFIG, resolveContainerSize: () => ({ containerWidthPx: 1440, containerHeightPx: 900 }) } : undefined,
        storage,
      });
      const loaded = saved.load();
      expect(writes).toEqual([]);
      if (loaded.status === "unreadable" || loaded.status === "outdated" || loaded.status === "absent") {
        expect(loaded.set).toBe(DEFAULTS);
        expect(roll >= 0.75 || parseWorkspaceSet(value) === null).toBe(true);
        rejected += 1;
        continue;
      }
      expect(workspaceSetIssues(loaded.set, { expectedTileIds: tiles, orphanTiles: "ignore" })).toEqual([]);
      if (roll < 0.35) {
        // A usable stored set is not thrown away: sound, or only fitted.
        expect(loaded.reasons.filter((reason) => reason !== "geometry-repaired")).toEqual([]);
        if (loaded.status === "sound") {
          expect(workspaceSetEquals(loaded.set, set)).toBe(true);
        }
      }
      if (loaded.status === "sound") {
        sound += 1;
      } else {
        repaired += 1;
        // Seats survive: every tile it shows was stored.
        const stored = tilesShown(parseWorkspaceSet(value) as TilingWorkspaceSet);
        for (const tile of tilesShown(loaded.set)) {
          expect(stored.has(tile)).toBe(true);
        }
      }
    }
    expect(sound).toBeGreaterThan(80);
    expect(repaired).toBeGreaterThan(80);
    expect(rejected).toBeGreaterThan(60);
  });

  it("round trip: a set reached by the library's operations comes back sound and equal under orphanTiles \"ignore\"", (): void => {
    const r = seeded(32);
    let compared = 0;
    for (let run = 0; run < 120; run += 1) {
      let set: TilingWorkspaceSet = randomSet(r);
      const tiles: string[] = [...POOL, ...POOL.map((tile) => `${tile}x`)];
      for (let step = 0; step < 12; step += 1) {
        const ids: string[] = set.workspaces.map((workspace) => workspace.id);
        const pickId = (): string => ids[Math.floor(r() * ids.length)];
        const tile: string = tiles[Math.floor(r() * tiles.length)];
        const roll: number = r();
        if (roll < 0.2) {
          set = hideTileFromWorkspace(set, tile, pickId()).set;
        } else if (roll < 0.35) {
          set = moveTileToWorkspace(set, tile, pickId());
        } else if (roll < 0.5) {
          set = showTileInWorkspace(set, tile, pickId());
        } else if (roll < 0.6) {
          set = createWorkspace(set, { id: `n${run}-${step}`, name: "New", activate: r() < 0.5 });
        } else if (roll < 0.7) {
          set = deleteWorkspace(set, pickId()).set;
        } else if (roll < 0.85) {
          set = switchWorkspace(set, pickId());
        } else {
          set = renameWorkspace(set, pickId(), "Renamed");
        }
      }
      const { storage, map } = spyStorage();
      const saved = createPersistedTilingWorkspaceSet({
        storageKey: "k",
        version: 1,
        defaults: DEFAULTS,
        expectedTileIds: tiles,
        orphanTiles: "ignore",
        storage,
      });
      saved.commit(set);
      const loaded = saved.load();
      if (workspaceSetEquals(set, DEFAULTS)) {
        expect(loaded.status).toBe("absent");
        continue;
      }
      expect(map.get("k")).toBe(JSON.stringify({ version: 1, set }));
      expect(loaded.status).toBe("sound");
      expect(loaded.set).toEqual(JSON.parse(JSON.stringify(set)));
      compared += 1;
    }
    expect(compared).toBeGreaterThan(100);
  });

  it("a helper made without a window works with a memory store, then with localStorage once a window exists", (): void => {
    const globals = globalThis as { window?: unknown };
    expect(globals.window).toBeUndefined();
    const saved = createPersistedTilingWorkspaceSet({ storageKey: "k", version: 1, defaults: DEFAULTS });
    expect(saved.load().status).toBe("absent");
    expect((): void => saved.commit(switchWorkspace(DEFAULTS, "more"))).not.toThrow();
    expect(saved.load().status).toBe("sound");
    const { storage, map } = spyStorage();
    globals.window = { localStorage: storage };
    try {
      expect(saved.load().status).toBe("absent");
      saved.commit(switchWorkspace(DEFAULTS, "more"));
      expect(map.has("k")).toBe(true);
      expect(saved.load().set.activeId).toBe("more");
    } finally {
      delete globals.window;
    }
  });
});
