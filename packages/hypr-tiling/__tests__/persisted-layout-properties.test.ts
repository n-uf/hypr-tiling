/**
 * Property tests for `createPersistedTilingLayout` and `layoutsEquivalent`:
 *
 * - **P1, read-only `load` / `loadWithStatus` / `has`, status partition, lazy `fallbackLayout`:**
 *   Never writes on `load()`, `loadWithStatus()`, or `has()`; `load()` agrees with
 *   `loadWithStatus().layout`; `saved === (status === "sound" || status === "repaired")`;
 *   `has() === loadWithStatus().saved` across all 5 statuses (`absent`, `unreadable`,
 *   `incompatible`, `sound`, `repaired`) and throwing storage; function `fallbackLayout`
 *   is evaluated 0 times on `has()`, `"sound"`, and `"repaired"` and reflects the latest
 *   value whenever the default is needed.
 *
 * - **P2, `has`, `clear`, `reset`, `onError`, and SSR-to-DOM lazy default storage:**
 *   `clear()` removes `storageKey` (zero `setItem`) and returns the resolved fallback;
 *   `reset()` persists and returns the resolved fallback; storage errors on `getItem`,
 *   `setItem`, and `removeItem` route to `onError(error, operation)` without throwing;
 *   an adapter constructed with no `window` picks up `window.localStorage` once a DOM exists.
 *
 * - **P3, `heal` mode, container-size fallback, and dynamic `tiles` in sized healing:**
 *   `heal: "structure"` never invokes `resolveContainerSize` and leaves split ratios
 *   bit-identical while healing structure/pins; `heal: "structure+size"` with caller-supplied
 *   degenerate (`<= 1` or non-finite) container degrades cleanly to structure-only (never
 *   fabricating `1280×800`); valid container and omitted resolver run sized ratio repair;
 *   dynamic `tiles` getter updates sized healing live.
 *
 * - **P4, 3-part `layoutsEquivalent` invariants, live `tiles`, and `commit()` `omitDefault`:**
 *   Reflexive and symmetric across normal, `0×0`, and omitted containers; invariant to
 *   renamed `leafId`/`splitId`/`groupId`, ratio jitter within tolerance, and same-axis
 *   flexible binary re-association; rejects edge delta > tolerancePx, group partition /
 *   hidden tab order / active tab, `collapsed` (+ `collapsedDimension`/`collapsedRestore`),
 *   static pins at same drawn width, clamped static pins with different `widthPx`, clamped
 *   stored ratios (`0.2` vs `0.5`), tree `minBBoxPx`, `resizeFloor`, static split sizing,
 *   and `layoutMode: "master"` mismatches; forwards live `tiles` (static and dynamic getter)
 *   in both `layoutsEquivalent` and `createPersistedTilingLayout`; `commit()` with
 *   `omitDefault` removes `storageKey` and returns `healed` (preserving live node ids) when
 *   equivalent to default and writes otherwise, while `omitDefault: false` always writes.
 */
import { describe, expect, it } from "@jest/globals";
import { layoutsEquivalent } from "../engine/layout-equivalence";
import {
  assertLayoutIntegrity,
  buildDefaultDwindleLayout,
  normalizeLayout,
} from "../engine/layout-normalize";
import { resolveLeafRects } from "../engine/leaf-geometry";
import {
  createPersistedTilingLayout,
  type PersistedTilingLayoutErrorOperation,
  type PersistedTilingLayoutStatus,
  type TilingLayoutContainerSize,
  type TilingLayoutStorage,
} from "../engine/persisted-layout";
import type {
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitAxis,
  TilingSplitNode,
  TilingTileMinBBoxSource,
} from "../engine/types";
import { layoutsEqual } from "../engine/workspace-set";
import { seeded } from "./golden/cases";

type Random = () => number;

const pick = <T,>(random: Random, values: ReadonlyArray<T>): T =>
  values[Math.floor(random() * values.length)]!;

const BASE_CONFIG: TilingLayoutConfig = {
  gapPx: 8,
  minPaneSizePx: 140,
  handleSizePx: 4,
};

const BODY_CONFIG: TilingLayoutConfig = {
  gapPx: 8,
  minPaneSizePx: 140,
  handleSizePx: 4,
  resizeFloor: "body",
};

const ZERO_GAP_BODY_CONFIG: TilingLayoutConfig = {
  gapPx: 0,
  minPaneSizePx: 50,
  handleSizePx: 0,
  resizeFloor: "body",
};

const STORAGE_KEY: string = "test.persisted.properties";

interface SpyStorage {
  readonly storage: TilingLayoutStorage;
  readonly map: Map<string, string>;
  getCalls: number;
  setCalls: number;
  removeCalls: number;
}

function createSpyStorage(
  seed?: Record<string, string>,
  throws?: {
    get?: Error;
    set?: Error;
    remove?: Error;
  },
): SpyStorage {
  const map = new Map<string, string>(Object.entries(seed ?? {}));
  const state: SpyStorage = {
    map,
    getCalls: 0,
    setCalls: 0,
    removeCalls: 0,
    storage: {
      getItem: (key: string): string | null => {
        state.getCalls += 1;
        if (throws?.get != null) throw throws.get;
        return map.get(key) ?? null;
      },
      setItem: (key: string, value: string): void => {
        state.setCalls += 1;
        if (throws?.set != null) throw throws.set;
        map.set(key, value);
      },
      removeItem: (key: string): void => {
        state.removeCalls += 1;
        if (throws?.remove != null) throw throws.remove;
        map.delete(key);
      },
    },
  };
  return state;
}

function cloneTree<T extends TilingLayoutNode>(node: T): T {
  return JSON.parse(JSON.stringify(node)) as T;
}

function makeLeaf(tileId: string, id: string = `leaf-${tileId}`, extra: Partial<TilingLeafNode> = {}): TilingLeafNode {
  return { kind: "leaf", id, tileId, ...extra };
}

function makeSplit(
  id: string,
  axis: TilingSplitAxis,
  ratio: number,
  first: TilingLayoutNode,
  second: TilingLayoutNode,
  extra: Partial<TilingSplitNode> = {},
): TilingSplitNode {
  return { kind: "split", id, axis, ratio, first, second, ...extra };
}

function makeGroup(
  id: string,
  members: ReadonlyArray<TilingLeafNode>,
  activeMemberId: string = members[0]!.id,
  extra: Partial<TilingGroupNode> = {},
): TilingGroupNode {
  return { kind: "group", id, members: [...members], activeMemberId, ...extra };
}

function buildRandomTree(
  random: Random,
  tileIds: ReadonlyArray<string>,
  prefix: string = "n",
): TilingLayoutNode {
  let nextId = 0;
  const mint = (kind: string): string => `${prefix}-${kind}-${nextId++}`;

  const build = (ids: ReadonlyArray<string>): TilingLayoutNode => {
    if (ids.length === 1) {
      return makeLeaf(ids[0]!, mint("leaf"));
    }
    if (ids.length >= 2 && ids.length <= 3 && random() < 0.25) {
      const members: TilingLeafNode[] = ids.map((tid) => makeLeaf(tid, mint("mem")));
      const active: TilingLeafNode = pick(random, members);
      return makeGroup(mint("grp"), members, active.id);
    }
    const splitIndex: number = 1 + Math.floor(random() * (ids.length - 1));
    const axis: TilingSplitAxis = random() < 0.5 ? "horizontal" : "vertical";
    const ratio: number = Number((0.25 + random() * 0.5).toFixed(4));
    return makeSplit(
      mint("split"),
      axis,
      ratio,
      build(ids.slice(0, splitIndex)),
      build(ids.slice(splitIndex)),
    );
  };

  return build(tileIds);
}

function renameAllIds(node: TilingLayoutNode, prefix: string): TilingLayoutNode {
  let seq = 0;
  const visit = (cur: TilingLayoutNode): TilingLayoutNode => {
    seq += 1;
    if (cur.kind === "leaf") {
      return { ...cur, id: `${prefix}-leaf-${seq}` };
    }
    if (cur.kind === "group") {
      let nextActive: string = cur.activeMemberId;
      const members: TilingLeafNode[] = cur.members.map((member) => {
        seq += 1;
        const nextId = `${prefix}-member-${seq}`;
        if (member.id === cur.activeMemberId) {
          nextActive = nextId;
        }
        return { ...member, id: nextId };
      });
      return { ...cur, id: `${prefix}-group-${seq}`, members, activeMemberId: nextActive };
    }
    return {
      ...cur,
      id: `${prefix}-split-${seq}`,
      first: visit(cur.first),
      second: visit(cur.second),
    };
  };
  return visit(node);
}

function collectSplitRatios(node: TilingLayoutNode, out: number[] = []): number[] {
  if (node.kind === "split") {
    out.push(node.ratio);
    collectSplitRatios(node.first, out);
    collectSplitRatios(node.second, out);
  }
  return out;
}

function leafIdsInOrder(node: TilingLayoutNode, out: string[] = []): string[] {
  if (node.kind === "leaf") {
    out.push(node.id);
  } else if (node.kind === "group") {
    for (const member of node.members) out.push(member.id);
  } else {
    leafIdsInOrder(node.first, out);
    leafIdsInOrder(node.second, out);
  }
  return out;
}

// ============================================================================
// P1: loadWithStatus never writes, status partition, lazy fallbackLayout, has()
// ============================================================================

describe("P1: loadWithStatus never writes, status partition, has() === saved, lazy fallbackLayout", () => {
  it("satisfies read-only load, exact 5-status partition, has() === saved, and lazy fallback floors", () => {
    const random = seeded(154401);
    const tilePool: ReadonlyArray<string> = ["t0", "t1", "t2", "t3"];
    const statusCounts: Record<PersistedTilingLayoutStatus, number> = {
      absent: 0,
      unreadable: 0,
      incompatible: 0,
      sound: 0,
      repaired: 0,
    };
    let throwingCases = 0;
    let fnFallbackCases = 0;

    const container: TilingLayoutContainerSize = { containerWidthPx: 1200, containerHeightPx: 800 };

    // 1. absent (>= 25)
    for (let i = 0; i < 30; i += 1) {
      const tileIds = tilePool.slice(0, 2 + (i % 3));
      const fallback = buildDefaultDwindleLayout(tileIds);
      const spy = createSpyStorage();
      let fbCalls = 0;
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds,
        fallbackLayout: () => {
          fbCalls += 1;
          return fallback;
        },
        config: BASE_CONFIG,
        storage: spy.storage,
        resolveContainerSize: () => container,
      });

      expect(persisted.has()).toBe(false);
      expect(fbCalls).toBe(0);
      const res = persisted.loadWithStatus();
      const loaded = persisted.load();
      expect(res.status).toBe("absent");
      expect(res.saved).toBe(false);
      expect(res.layout).toBe(fallback);
      expect(loaded).toBe(fallback);
      expect(spy.setCalls).toBe(0);
      expect(spy.removeCalls).toBe(0);
      statusCounts.absent += 1;
      fnFallbackCases += 1;
    }

    // 2. unreadable (>= 25)
    const unreadablePayloads: ReadonlyArray<string> = [
      "}{not json",
      "",
      "null",
      "42",
      '"string"',
      "[]",
      JSON.stringify({ kind: "unknown" }),
      JSON.stringify({ kind: "split", id: "s1" }),
      JSON.stringify({ kind: "leaf", id: 123, tileId: "t0" }),
      JSON.stringify({ kind: "group", id: "g1", members: [], activeMemberId: "a" }),
      JSON.stringify({ kind: "split", id: "s", axis: "diagonal", ratio: 0.5, first: makeLeaf("t0"), second: makeLeaf("t1") }),
      JSON.stringify({ kind: "leaf", id: "l", tileId: "t0", sizing: { width: "bogus" } }),
    ];
    for (let i = 0; i < 30; i += 1) {
      const tileIds = tilePool.slice(0, 2 + (i % 3));
      const fallback = buildDefaultDwindleLayout(tileIds);
      const raw = unreadablePayloads[i % unreadablePayloads.length]!;
      const spy = createSpyStorage({ [STORAGE_KEY]: raw });
      let fbCalls = 0;
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds,
        fallbackLayout: () => {
          fbCalls += 1;
          return fallback;
        },
        config: BASE_CONFIG,
        storage: spy.storage,
        resolveContainerSize: () => container,
      });

      expect(persisted.has()).toBe(false);
      expect(fbCalls).toBe(0);
      const res = persisted.loadWithStatus();
      const loaded = persisted.load();
      expect(res.status).toBe("unreadable");
      expect(res.saved).toBe(false);
      expect(res.layout).toBe(fallback);
      expect(loaded).toBe(fallback);
      expect(spy.setCalls).toBe(0);
      expect(spy.removeCalls).toBe(0);
      expect(spy.map.get(STORAGE_KEY)).toBe(raw);
      statusCounts.unreadable += 1;
    }

    // 3. incompatible (>= 25): missing, duplicate, unknown, empty tileId
    for (let i = 0; i < 30; i += 1) {
      const tileIds = ["t0", "t1", "t2"];
      const fallback = buildDefaultDwindleLayout(tileIds);
      let broken: TilingLayoutNode;
      const mode = i % 4;
      if (mode === 0) {
        broken = makeSplit("s", "horizontal", 0.5, makeLeaf("t0"), makeLeaf("t1")); // missing t2
      } else if (mode === 1) {
        broken = makeSplit("s", "horizontal", 0.5, makeLeaf("t0", "l0"), makeSplit("s2", "vertical", 0.5, makeLeaf("t0", "l1"), makeLeaf("t2", "l2"))); // duplicate t0
      } else if (mode === 2) {
        broken = makeSplit("s", "horizontal", 0.5, makeLeaf("t0"), makeSplit("s2", "vertical", 0.5, makeLeaf("t1"), makeSplit("s3", "horizontal", 0.5, makeLeaf("t2"), makeLeaf("ghost")))); // unknown ghost
      } else {
        broken = makeSplit("s", "horizontal", 0.5, makeLeaf(""), makeSplit("s2", "vertical", 0.5, makeLeaf("t1"), makeLeaf("t2"))); // empty tileId
      }
      const raw = JSON.stringify(broken);
      const spy = createSpyStorage({ [STORAGE_KEY]: raw });
      let fbCalls = 0;
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds,
        fallbackLayout: () => {
          fbCalls += 1;
          return fallback;
        },
        config: BASE_CONFIG,
        storage: spy.storage,
        resolveContainerSize: () => container,
      });

      expect(persisted.has()).toBe(false);
      expect(fbCalls).toBe(0);
      const res = persisted.loadWithStatus();
      const loaded = persisted.load();
      expect(res.status).toBe("incompatible");
      expect(res.saved).toBe(false);
      expect(res.layout).toBe(fallback);
      expect(loaded).toBe(fallback);
      expect(spy.setCalls).toBe(0);
      expect(spy.removeCalls).toBe(0);
      expect(spy.map.get(STORAGE_KEY)).toBe(raw);
      statusCounts.incompatible += 1;
    }

    // 4. sound (>= 25)
    for (let i = 0; i < 30; i += 1) {
      const tileIds = tilePool.slice(0, 2 + (i % 3));
      const rawTree = buildRandomTree(random, tileIds, `s${i}`);
      const soundTree = normalizeLayout(rawTree, {
        containerWidthPx: container.containerWidthPx,
        containerHeightPx: container.containerHeightPx,
        config: BASE_CONFIG,
        expectedTileIds: tileIds,
      });
      const spy = createSpyStorage({ [STORAGE_KEY]: JSON.stringify(soundTree) });
      let fbCalls = 0;
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds,
        fallbackLayout: () => {
          fbCalls += 1;
          return buildDefaultDwindleLayout(tileIds);
        },
        config: BASE_CONFIG,
        storage: spy.storage,
        resolveContainerSize: () => container,
      });

      expect(persisted.has()).toBe(true);
      const res = persisted.loadWithStatus();
      const loaded = persisted.load();
      expect(res.status).toBe("sound");
      expect(res.saved).toBe(true);
      expect(layoutsEqual(loaded, res.layout)).toBe(true);
      expect(layoutsEqual(res.layout, soundTree)).toBe(true);
      expect(fbCalls).toBe(0);
      expect(spy.setCalls).toBe(0);
      expect(spy.removeCalls).toBe(0);
      statusCounts.sound += 1;
    }

    // 5. repaired (>= 25): mix of structural repair (both-static / sub-pixel pin / stale collapse pin) and ratio repair
    for (let i = 0; i < 30; i += 1) {
      const tileIds = ["t0", "t1", "t2"];
      let needsRepair: TilingLayoutNode;
      if (i % 3 === 0) {
        // Both siblings static along split axis → normalizeStaticAxisFill demotes second
        needsRepair = makeSplit(
          "root",
          "horizontal",
          0.5,
          makeLeaf("t0", "l0", { sizing: { width: "static", widthPx: 300 } }),
          makeSplit(
            "inner",
            "horizontal",
            0.5,
            makeLeaf("t1", "l1", { sizing: { width: "static", widthPx: 250 } }),
            makeLeaf("t2", "l2", { sizing: { width: "static", widthPx: 250 } }),
          ),
        );
      } else if (i % 3 === 1) {
        // Sub-pixel pin (< 1 px) → dropped by settleSubPixelPins
        needsRepair = makeSplit(
          "root",
          "horizontal",
          0.5,
          makeLeaf("t0", "l0", { sizing: { width: "static", widthPx: 0.4 } }),
          makeSplit("inner", "vertical", 0.5, makeLeaf("t1", "l1"), makeLeaf("t2", "l2")),
        );
      } else {
        // Squeezed ratio under body floor → ratio repaired at 1200×800
        needsRepair = makeSplit(
          "root",
          "horizontal",
          0.01,
          makeLeaf("t0", "l0"),
          makeSplit("inner", "vertical", 0.5, makeLeaf("t1", "l1"), makeLeaf("t2", "l2")),
        );
      }
      const raw = JSON.stringify(needsRepair);
      const spy = createSpyStorage({ [STORAGE_KEY]: raw });
      let fbCalls = 0;
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds,
        fallbackLayout: () => {
          fbCalls += 1;
          return buildDefaultDwindleLayout(tileIds);
        },
        config: BODY_CONFIG,
        storage: spy.storage,
        resolveContainerSize: () => container,
      });

      expect(persisted.has()).toBe(true);
      const res = persisted.loadWithStatus();
      const loaded = persisted.load();
      expect(res.status).toBe("repaired");
      expect(res.saved).toBe(true);
      expect(layoutsEqual(loaded, res.layout)).toBe(true);
      expect(layoutsEqual(res.layout, needsRepair)).toBe(false);
      expect(fbCalls).toBe(0);
      expect(spy.setCalls).toBe(0);
      expect(spy.removeCalls).toBe(0);
      expect(spy.map.get(STORAGE_KEY)).toBe(raw);
      statusCounts.repaired += 1;
    }

    // 6. Throwing getItem (>= 20) + dynamic fallbackLayout tracking latest value
    for (let i = 0; i < 25; i += 1) {
      const err = new Error(`read-fail-${i}`);
      const spy = createSpyStorage({}, { get: err });
      const errors: Array<{ error: unknown; op: PersistedTilingLayoutErrorOperation }> = [];
      let currentFallback: TilingLayoutNode = buildDefaultDwindleLayout(["t0", "t1"], i % 2 === 0 ? "horizontal" : "vertical");
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: ["t0", "t1"],
        fallbackLayout: () => currentFallback,
        config: BASE_CONFIG,
        storage: spy.storage,
        onError: (error, op) => {
          errors.push({ error, op });
        },
      });

      expect(persisted.has()).toBe(false);
      const res = persisted.loadWithStatus();
      expect(res.status).toBe("absent");
      expect(res.saved).toBe(false);
      expect(res.layout).toBe(currentFallback);

      const updatedFallback = buildDefaultDwindleLayout(["t0", "t1"], i % 2 === 0 ? "vertical" : "horizontal");
      currentFallback = updatedFallback;
      expect(persisted.load()).toBe(updatedFallback);
      expect(errors.length).toBe(3);
      for (const entry of errors) {
        expect(entry.error).toBe(err);
        expect(entry.op).toBe("load");
      }
      expect(spy.setCalls).toBe(0);
      expect(spy.removeCalls).toBe(0);
      throwingCases += 1;
      fnFallbackCases += 1;
    }

    expect(statusCounts.absent).toBeGreaterThanOrEqual(25);
    expect(statusCounts.unreadable).toBeGreaterThanOrEqual(25);
    expect(statusCounts.incompatible).toBeGreaterThanOrEqual(25);
    expect(statusCounts.sound).toBeGreaterThanOrEqual(25);
    expect(statusCounts.repaired).toBeGreaterThanOrEqual(25);
    expect(throwingCases).toBeGreaterThanOrEqual(20);
    expect(fnFallbackCases).toBeGreaterThanOrEqual(20);
  });
});

// ============================================================================
// P2: has, clear, reset, onError, and SSR-to-DOM lazy default storage
// ============================================================================

describe("P2: has, clear, reset, onError, and SSR-to-DOM lazy localStorage", () => {
  it("runs seeded operation sequences and error injections with exact floors", () => {
    const random = seeded(154402);
    const tileIds: ReadonlyArray<string> = ["a", "b", "c"];
    const container: TilingLayoutContainerSize = { containerWidthPx: 1200, containerHeightPx: 800 };
    const opCounts = { commit: 0, clear: 0, reset: 0, has: 0, loadWithStatus: 0 };
    let errorInjectionCases = 0;

    for (let seq = 0; seq < 35; seq += 1) {
      const spy = createSpyStorage();
      let currentFallback: TilingLayoutNode = normalizeLayout(
        buildRandomTree(random, tileIds, `fb${seq}`),
        { containerWidthPx: 1200, containerHeightPx: 800, config: BASE_CONFIG, expectedTileIds: tileIds },
      );
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds,
        fallbackLayout: () => currentFallback,
        config: BASE_CONFIG,
        storage: spy.storage,
        resolveContainerSize: () => container,
      });

      // commit
      const candidate = buildRandomTree(random, tileIds, `c${seq}`);
      const committed = persisted.commit(candidate);
      opCounts.commit += 1;
      expect(assertLayoutIntegrity(committed, { expectedTileIds: tileIds }).requiresRebuild).toBe(false);
      expect(persisted.has()).toBe(true);
      opCounts.has += 1;
      const afterCommit = persisted.loadWithStatus();
      opCounts.loadWithStatus += 1;
      expect(afterCommit.saved).toBe(true);
      expect(afterCommit.status).toBe("sound");
      expect(layoutsEqual(afterCommit.layout, committed)).toBe(true);

      // clear
      const setBeforeClear = spy.setCalls;
      const removeBeforeClear = spy.removeCalls;
      const nextFallback = normalizeLayout(
        buildRandomTree(random, tileIds, `fb2-${seq}`),
        { containerWidthPx: 1200, containerHeightPx: 800, config: BASE_CONFIG, expectedTileIds: tileIds },
      );
      currentFallback = nextFallback;
      const cleared = persisted.clear();
      opCounts.clear += 1;
      expect(cleared).toBe(nextFallback);
      expect(spy.setCalls).toBe(setBeforeClear);
      expect(spy.removeCalls).toBe(removeBeforeClear + 1);
      expect(persisted.has()).toBe(false);
      expect(persisted.loadWithStatus().status).toBe("absent");
      expect(persisted.loadWithStatus().saved).toBe(false);

      // reset
      const setBeforeReset = spy.setCalls;
      const resetTree = persisted.reset();
      opCounts.reset += 1;
      expect(resetTree).toBe(nextFallback);
      expect(spy.setCalls).toBe(setBeforeReset + 1);
      expect(persisted.has()).toBe(true);
      const afterReset = persisted.loadWithStatus();
      expect(afterReset.saved).toBe(true);
      expect(afterReset.status).toBe("sound");
      expect(layoutsEqual(afterReset.layout, nextFallback)).toBe(true);
    }

    // Error injection across getItem / setItem / removeItem (>= 20)
    for (let i = 0; i < 24; i += 1) {
      const mode = i % 3;
      const err = new Error(`quota-or-blocked-${i}`);
      const initial = JSON.stringify(buildDefaultDwindleLayout(tileIds));
      const fallback = buildDefaultDwindleLayout(tileIds, "vertical");
      const spy = createSpyStorage(
        { [STORAGE_KEY]: initial },
        mode === 0 ? { get: err } : mode === 1 ? { set: err } : { remove: err },
      );
      const reported: Array<{ error: unknown; op: PersistedTilingLayoutErrorOperation }> = [];
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds,
        fallbackLayout: fallback,
        config: BASE_CONFIG,
        storage: spy.storage,
        resolveContainerSize: () => container,
        omitDefault: mode === 2,
        onError: (error, op) => {
          reported.push({ error, op });
        },
      });

      if (mode === 0) {
        expect(() => persisted.has()).not.toThrow();
        expect(persisted.has()).toBe(false);
        expect(persisted.loadWithStatus().status).toBe("absent");
        expect(reported.every((r) => r.error === err && r.op === "load")).toBe(true);
        expect(reported.length).toBe(3);
      } else if (mode === 1) {
        expect(() => persisted.commit(buildDefaultDwindleLayout(tileIds))).not.toThrow();
        expect(() => persisted.reset()).not.toThrow();
        expect(spy.map.get(STORAGE_KEY)).toBe(initial);
        expect(reported).toEqual([
          { error: err, op: "commit" },
          { error: err, op: "reset" },
        ]);
      } else {
        expect(() => persisted.clear()).not.toThrow();
        expect(persisted.clear()).toBe(fallback);
        expect(persisted.commit(cloneTree(fallback))).toBeDefined();
        expect(spy.map.get(STORAGE_KEY)).toBe(initial);
        expect(reported).toEqual([
          { error: err, op: "clear" },
          { error: err, op: "clear" },
          { error: err, op: "commit" },
        ]);
      }
      errorInjectionCases += 1;
    }

    expect(opCounts.commit).toBeGreaterThanOrEqual(30);
    expect(opCounts.clear).toBeGreaterThanOrEqual(30);
    expect(opCounts.reset).toBeGreaterThanOrEqual(30);
    expect(opCounts.has).toBeGreaterThanOrEqual(30);
    expect(opCounts.loadWithStatus).toBeGreaterThanOrEqual(30);
    expect(errorInjectionCases).toBeGreaterThanOrEqual(20);
  });

  it("switches lazily from per-adapter SSR memory store to window.localStorage once a DOM appears", () => {
    const tileIds: ReadonlyArray<string> = ["a", "b"];
    const fallback: TilingLayoutNode = makeSplit("root", "horizontal", 0.5, makeLeaf("a"), makeLeaf("b"));
    const customTree: TilingLayoutNode = makeSplit("root", "horizontal", 0.72, makeLeaf("a"), makeLeaf("b"));
    const domTree: TilingLayoutNode = makeSplit("root", "horizontal", 0.31, makeLeaf("a"), makeLeaf("b"));

    const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, "window");
    const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");

    try {
      // Simulate SSR: no `window` at construction time.
      Object.defineProperty(globalThis, "window", {
        value: undefined,
        configurable: true,
        writable: true,
      });

      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds,
        fallbackLayout: fallback,
        config: BASE_CONFIG,
        heal: "structure",
      });

      expect(persisted.has()).toBe(false);
      persisted.commit(customTree);
      expect(persisted.has()).toBe(true);
      expect(layoutsEqual(persisted.load(), customTree)).toBe(true);

      // Now simulate hydration: `window.localStorage` appears on the SAME adapter.
      const domStore = createSpyStorage({ [STORAGE_KEY]: JSON.stringify(domTree) });
      Object.defineProperty(globalThis, "window", {
        value: {
          localStorage: domStore.storage,
          innerWidth: 1280,
          innerHeight: 800,
        },
        configurable: true,
        writable: true,
      });

      expect(persisted.has()).toBe(true);
      const fromDom = persisted.loadWithStatus();
      expect(fromDom.saved).toBe(true);
      expect(fromDom.status).toBe("sound");
      expect(layoutsEqual(fromDom.layout, domTree)).toBe(true);
      expect(domStore.getCalls).toBeGreaterThanOrEqual(2);

      persisted.clear();
      expect(domStore.removeCalls).toBe(1);
      expect(domStore.map.has(STORAGE_KEY)).toBe(false);
      expect(persisted.has()).toBe(false);
    } finally {
      if (hadWindow && originalWindowDescriptor != null) {
        Object.defineProperty(globalThis, "window", originalWindowDescriptor);
      } else {
        delete (globalThis as { window?: unknown }).window;
      }
    }
  });
});

// ============================================================================
// P3: heal mode, container-size fallback, and dynamic tiles in sized healing
// ============================================================================

describe("P3: heal mode, container-size fallback, and live dynamic tiles", () => {
  it("enforces structure-only, degenerate caller fallback, valid sized repair, omitted resolver, and dynamic tiles", () => {
    const random = seeded(154403);
    const tileIds: ReadonlyArray<string> = ["a", "b", "c"];
    let structureCases = 0;
    let degenerateCases = 0;
    let validSizedCases = 0;
    let omittedResolverCases = 0;
    let dynamicTilesCases = 0;

    // 1. heal: "structure" (>= 30)
    for (let i = 0; i < 35; i += 1) {
      const squeezedRatio = Number((0.01 + random() * 0.03).toFixed(4));
      const innerRatio = Number((0.96 + random() * 0.03).toFixed(4));
      const tree = makeSplit(
        "root",
        "horizontal",
        squeezedRatio,
        makeLeaf("a", "la", i % 2 === 0 ? { sizing: { width: "static", widthPx: 0.4 } } : {}),
        makeSplit("inner", "vertical", innerRatio, makeLeaf("b", "lb"), makeLeaf("c", "lc")),
      );
      const expectedRatios = collectSplitRatios(tree);
      const spy = createSpyStorage({ [STORAGE_KEY]: JSON.stringify(tree) });
      let sizeCalls = 0;
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds,
        fallbackLayout: buildDefaultDwindleLayout(tileIds),
        config: BODY_CONFIG,
        storage: spy.storage,
        heal: "structure",
        resolveContainerSize: () => {
          sizeCalls += 1;
          return { containerWidthPx: 1200, containerHeightPx: 800 };
        },
      });

      const loaded = persisted.loadWithStatus();
      const committed = persisted.commit(cloneTree(tree));
      expect(sizeCalls).toBe(0);
      expect(collectSplitRatios(loaded.layout)).toEqual(expectedRatios);
      expect(collectSplitRatios(committed)).toEqual(expectedRatios);
      if (i % 2 === 0) {
        // Sub-pixel pin was still healed structurally!
        expect(loaded.status).toBe("repaired");
        expect((loaded.layout as TilingSplitNode).first.sizing?.width).not.toBe("static");
      } else {
        expect(loaded.status).toBe("sound");
      }
      structureCases += 1;
    }

    // 2. heal: "structure+size" with caller-supplied degenerate container (>= 30)
    const degenerateSizes: ReadonlyArray<TilingLayoutContainerSize> = [
      { containerWidthPx: 0, containerHeightPx: 0 },
      { containerWidthPx: 1, containerHeightPx: 500 },
      { containerWidthPx: 800, containerHeightPx: 1 },
      { containerWidthPx: 800, containerHeightPx: 0 },
      { containerWidthPx: Number.NaN, containerHeightPx: 800 },
      { containerWidthPx: 1200, containerHeightPx: Number.POSITIVE_INFINITY },
      { containerWidthPx: -50, containerHeightPx: 800 },
    ];
    for (let i = 0; i < 35; i += 1) {
      const squeezedRatio = Number((0.01 + random() * 0.03).toFixed(4));
      const tree = makeSplit(
        "root",
        "horizontal",
        squeezedRatio,
        makeLeaf("a", "la"),
        makeSplit("inner", "vertical", 0.5, makeLeaf("b", "lb"), makeLeaf("c", "lc")),
      );
      const expectedRatios = collectSplitRatios(tree);
      const spy = createSpyStorage({ [STORAGE_KEY]: JSON.stringify(tree) });
      const degen = degenerateSizes[i % degenerateSizes.length]!;
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds,
        fallbackLayout: buildDefaultDwindleLayout(tileIds),
        config: BODY_CONFIG,
        storage: spy.storage,
        resolveContainerSize: () => degen,
      });

      const loaded = persisted.loadWithStatus();
      const committed = persisted.commit(cloneTree(tree));
      expect(loaded.status).toBe("sound");
      expect(collectSplitRatios(loaded.layout)).toEqual(expectedRatios);
      expect(collectSplitRatios(committed)).toEqual(expectedRatios);
      degenerateCases += 1;
    }

    // 3. heal: "structure+size" with valid container (>= 30)
    for (let i = 0; i < 35; i += 1) {
      const widthPx = 900 + Math.floor(random() * 600);
      const heightPx = 600 + Math.floor(random() * 400);
      const squeezedRatio = Number((0.005 + random() * 0.02).toFixed(4));
      const tree = makeSplit(
        "root",
        "horizontal",
        squeezedRatio,
        makeLeaf("a", "la"),
        makeSplit("inner", "vertical", 0.5, makeLeaf("b", "lb"), makeLeaf("c", "lc")),
      );
      const spy = createSpyStorage({ [STORAGE_KEY]: JSON.stringify(tree) });
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds,
        fallbackLayout: buildDefaultDwindleLayout(tileIds),
        config: BODY_CONFIG,
        storage: spy.storage,
        resolveContainerSize: () => ({ containerWidthPx: widthPx, containerHeightPx: heightPx }),
      });

      const loaded = persisted.loadWithStatus();
      expect(loaded.status).toBe("repaired");
      expect(loaded.saved).toBe(true);
      expect((loaded.layout as TilingSplitNode).ratio).toBeGreaterThan(squeezedRatio);
      expect(
        assertLayoutIntegrity(loaded.layout, {
          expectedTileIds: tileIds,
          containerWidthPx: widthPx,
          containerHeightPx: heightPx,
          config: BODY_CONFIG,
        }).ok,
      ).toBe(true);
      validSizedCases += 1;
    }

    // 4. heal: "structure+size" with omitted resolveContainerSize (>= 30)
    for (let i = 0; i < 30; i += 1) {
      const squeezedRatio = Number((0.005 + random() * 0.02).toFixed(4));
      const tree = makeSplit(
        "root",
        "horizontal",
        squeezedRatio,
        makeLeaf("a", "la"),
        makeSplit("inner", "vertical", 0.5, makeLeaf("b", "lb"), makeLeaf("c", "lc")),
      );
      const spy = createSpyStorage({ [STORAGE_KEY]: JSON.stringify(tree) });
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds,
        fallbackLayout: buildDefaultDwindleLayout(tileIds),
        config: BODY_CONFIG,
        storage: spy.storage,
      });

      const loaded = persisted.loadWithStatus();
      expect(loaded.status).toBe("repaired");
      expect((loaded.layout as TilingSplitNode).ratio).toBeGreaterThan(squeezedRatio);
      omittedResolverCases += 1;
    }

    // 5. Dynamic `tiles` getter in sized healing (>= 20)
    for (let i = 0; i < 20; i += 1) {
      const tree = makeSplit("root", "horizontal", 0.2, makeLeaf("a", "la"), makeLeaf("b", "lb"));
      const spy = createSpyStorage({ [STORAGE_KEY]: JSON.stringify(tree) });
      let currentMinWidthPx = 100;
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: ["a", "b"],
        fallbackLayout: buildDefaultDwindleLayout(["a", "b"]),
        config: ZERO_GAP_BODY_CONFIG,
        storage: spy.storage,
        resolveContainerSize: () => ({ containerWidthPx: 1000, containerHeightPx: 600 }),
        tiles: (): TilingTileMinBBoxSource => [{ id: "a", minBBoxPx: { widthPx: currentMinWidthPx } }],
      });

      // At 100px min, 0.2 * 1000 = 200px fits cleanly → sound, ratio stays 0.2
      const first = persisted.loadWithStatus();
      expect(first.status).toBe("sound");
      expect((first.layout as TilingSplitNode).ratio).toBe(0.2);

      // Raise live tile minBBoxPx to 400px → ratio repairs to ~0.4
      currentMinWidthPx = 400 + i * 5;
      const second = persisted.loadWithStatus();
      expect(second.status).toBe("repaired");
      expect((second.layout as TilingSplitNode).ratio).toBeCloseTo(currentMinWidthPx / 1000, 4);

      const committed = persisted.commit(cloneTree(tree));
      expect((committed as TilingSplitNode).ratio).toBeCloseTo(currentMinWidthPx / 1000, 4);
      dynamicTilesCases += 1;
    }

    expect(structureCases).toBeGreaterThanOrEqual(30);
    expect(degenerateCases).toBeGreaterThanOrEqual(30);
    expect(validSizedCases).toBeGreaterThanOrEqual(30);
    expect(omittedResolverCases).toBeGreaterThanOrEqual(30);
    expect(dynamicTilesCases).toBeGreaterThanOrEqual(20);
  });
});

// ============================================================================
// P4: layoutsEquivalent invariants, 3-part checks, live tiles, & omitDefault
// ============================================================================

describe("P4: layoutsEquivalent 3-part invariants, live tiles, and commit omitDefault", () => {
  it("satisfies reflexivity, symmetry, invariance, semantic/ratio/drawn rejections, live tiles, and omitDefault floors", () => {
    const random = seeded(154404);
    const tileIds3: ReadonlyArray<string> = ["a", "b", "c"];
    const tileIds4: ReadonlyArray<string> = ["a", "b", "c", "d"];
    const container = { width: 1200, height: 800 };

    let reflexiveSymmetricCount = 0;
    let renameWithinTolCount = 0;
    let beyondTolCount = 0;
    let groupMismatchCount = 0;
    let collapsedMismatchCount = 0;
    let staticPinSameWidthCount = 0;
    let clampedStaticPinPxCount = 0;
    let clampedRatioCount = 0;
    let degenerateAndOmittedCount = 0;
    let liveTilesEquivCount = 0;
    let omitDefaultTrueCount = 0;
    let omitDefaultFalseCount = 0;

    // 1. Reflexivity & symmetry across normal, 0×0, and omitted containers (>= 40)
    for (let i = 0; i < 45; i += 1) {
      const a = buildRandomTree(random, tileIds4, `rA${i}`);
      const b = buildRandomTree(random, tileIds4, `rB${i}`);
      const cloneA = cloneTree(a);

      expect(layoutsEquivalent(a, a, { container, config: BASE_CONFIG })).toBe(true);
      expect(layoutsEquivalent(a, cloneA, { container, config: BASE_CONFIG })).toBe(true);
      expect(layoutsEquivalent(a, cloneA, { container: { width: 0, height: 0 }, config: BASE_CONFIG })).toBe(true);
      expect(layoutsEquivalent(a, cloneA)).toBe(true);

      const abNormal = layoutsEquivalent(a, b, { container, config: BASE_CONFIG });
      const baNormal = layoutsEquivalent(b, a, { container, config: BASE_CONFIG });
      expect(abNormal).toBe(baNormal);

      const abZero = layoutsEquivalent(a, b, { container: { width: 0, height: 0 }, config: BASE_CONFIG });
      const baZero = layoutsEquivalent(b, a, { container: { width: 0, height: 0 }, config: BASE_CONFIG });
      expect(abZero).toBe(baZero);

      const abOmitted = layoutsEquivalent(a, b);
      const baOmitted = layoutsEquivalent(b, a);
      expect(abOmitted).toBe(baOmitted);

      reflexiveSymmetricCount += 1;
    }

    // 2. Renamed leafId/splitId/groupId + within-tolerance ratio jitter & re-association (>= 40)
    for (let i = 0; i < 45; i += 1) {
      const r1 = Number((0.25 + random() * 0.45).toFixed(4));
      const base = makeSplit(
        "s-root",
        i % 2 === 0 ? "horizontal" : "vertical",
        r1,
        makeLeaf("a", "orig-a"),
        makeSplit("s-sub", i % 2 === 0 ? "vertical" : "horizontal", 0.5, makeLeaf("b", "orig-b"), makeLeaf("c", "orig-c")),
      );
      const renamed = renameAllIds(base, `fresh${i}`) as TilingSplitNode;
      // Add tiny jitter producing <= 1.2 px delta (< default tolerancePx = 2)
      const jitter = (random() * 2 - 1) * 0.0008;
      const jittered: TilingSplitNode = { ...renamed, ratio: renamed.ratio + jitter };

      expect(layoutsEquivalent(base, jittered, { container, config: BASE_CONFIG })).toBe(true);
      expect(layoutsEquivalent(jittered, base, { container, config: BASE_CONFIG })).toBe(true);

      // Binary re-association of same-axis flexible run ((a|b)|c) ≡ (a|(b|c))
      if (i < 15) {
        const wA = 0.2 + random() * 0.2;
        const wB = 0.2 + random() * 0.2;
        const leftAssoc = makeSplit(
          "l1",
          "horizontal",
          wA + wB,
          makeSplit("l2", "horizontal", wA / (wA + wB), makeLeaf("a", "la1"), makeLeaf("b", "lb1")),
          makeLeaf("c", "lc1"),
        );
        const rightAssoc = makeSplit(
          "r1",
          "horizontal",
          wA,
          makeLeaf("a", "ra1"),
          makeSplit("r2", "horizontal", wB / (1 - wA), makeLeaf("b", "rb1"), makeLeaf("c", "rc1")),
        );
        expect(layoutsEquivalent(leftAssoc, rightAssoc)).toBe(true);
        expect(layoutsEquivalent(leftAssoc, rightAssoc, { container, config: ZERO_GAP_BODY_CONFIG })).toBe(true);
      }
      renameWithinTolCount += 1;
    }

    // 3. Edge delta > tolerancePx → false (>= 40)
    for (let i = 0; i < 45; i += 1) {
      const r1 = Number((0.25 + random() * 0.45).toFixed(4));
      const a = makeSplit("s1", "horizontal", r1, makeLeaf("a", "la"), makeLeaf("b", "lb"));
      const deltaPx = 5 + random() * 60;
      const b = makeSplit("s2", "horizontal", r1 + deltaPx / container.width, makeLeaf("a", "la2"), makeLeaf("b", "lb2"));

      expect(layoutsEquivalent(a, b, { container, config: BASE_CONFIG, tolerancePx: 2 })).toBe(false);
      expect(layoutsEquivalent(b, a, { container, config: BASE_CONFIG, tolerancePx: 2 })).toBe(false);
      beyondTolCount += 1;
    }

    // 4a. Group membership / hidden tab order / active tab mismatch with identical drawn rects (>= 40)
    for (let i = 0; i < 45; i += 1) {
      const mA = makeLeaf("a", `ma-${i}`);
      const mB = makeLeaf("b", `mb-${i}`);
      const mC = makeLeaf("c", `mc-${i}`);
      const other = makeLeaf("d", `md-${i}`);

      const treeA = makeSplit("s1", "horizontal", 0.5, makeGroup("g1", [mA, mB, mC], mA.id), other);
      let treeB: TilingLayoutNode;
      if (i % 3 === 0) {
        // Reorder hidden tabs (b, c → c, b) while keeping active tab `a` identical!
        treeB = makeSplit("s2", "horizontal", 0.5, makeGroup("g2", [cloneTree(mA), cloneTree(mC), cloneTree(mB)], mA.id), cloneTree(other));
      } else if (i % 3 === 1) {
        // Change active tab to `b`
        treeB = makeSplit("s2", "horizontal", 0.5, makeGroup("g2", [cloneTree(mA), cloneTree(mB), cloneTree(mC)], mB.id), cloneTree(other));
      } else {
        // Change group sizing to static while matching drawn width
        const rects = resolveLeafRects(treeA, { x: 0, y: 0, width: container.width, height: container.height }, BASE_CONFIG);
        const drawnW = rects.get(mA.id)!.width;
        treeB = makeSplit(
          "s2",
          "horizontal",
          0.5,
          makeGroup("g2", [cloneTree(mA), cloneTree(mB), cloneTree(mC)], mA.id, {
            sizing: { width: "static", widthPx: drawnW },
          }),
          cloneTree(other),
        );
      }

      expect(layoutsEquivalent(treeA, treeB, { container, config: BASE_CONFIG })).toBe(false);
      expect(layoutsEquivalent(treeB, treeA, { container, config: BASE_CONFIG })).toBe(false);
      groupMismatchCount += 1;
    }

    // 4b. Collapsed state / collapsedDimension / collapsedRestore mismatch (>= 40)
    for (let i = 0; i < 45; i += 1) {
      const a = makeSplit("s1", "horizontal", 0.5, makeLeaf("a", "la"), makeLeaf("b", "lb"));
      let b: TilingLayoutNode;
      if (i % 3 === 0) {
        // Collapsed vs expanded (even at same drawn width when pinned to collapsedExtentPx)
        const aPin = makeSplit(
          "s1",
          "horizontal",
          0.5,
          makeLeaf("a", "la", { sizing: { width: "static", widthPx: 36 } }),
          makeLeaf("b", "lb"),
        );
        b = makeSplit(
          "s2",
          "horizontal",
          0.5,
          makeLeaf("a", "la2", {
            collapsed: true,
            collapsedDimension: "width",
            sizing: { width: "static", widthPx: 36 },
          }),
          makeLeaf("b", "lb2"),
        );
        expect(layoutsEquivalent(aPin, b, { container, config: BASE_CONFIG })).toBe(false);
        expect(layoutsEquivalent(b, aPin, { container, config: BASE_CONFIG })).toBe(false);
      } else if (i % 3 === 1) {
        // Different collapsedDimension
        const c1 = makeSplit(
          "s1",
          "horizontal",
          0.5,
          makeLeaf("a", "la", { collapsed: true, collapsedDimension: "width", sizing: { width: "static", widthPx: 36 } }),
          makeLeaf("b", "lb"),
        );
        const c2 = makeSplit(
          "s2",
          "horizontal",
          0.5,
          makeLeaf("a", "la2", { collapsed: true, collapsedDimension: "height", sizing: { width: "static", widthPx: 36 } }),
          makeLeaf("b", "lb2"),
        );
        expect(layoutsEquivalent(c1, c2, { container, config: BASE_CONFIG })).toBe(false);
      } else {
        // Different collapsedRestore
        const c1 = makeSplit(
          "s1",
          "horizontal",
          0.5,
          makeLeaf("a", "la", {
            collapsed: true,
            collapsedDimension: "width",
            collapsedRestore: { width: "static", widthPx: 260 },
            sizing: { width: "static", widthPx: 36 },
          }),
          makeLeaf("b", "lb"),
        );
        const c2 = makeSplit(
          "s2",
          "horizontal",
          0.5,
          makeLeaf("a", "la2", {
            collapsed: true,
            collapsedDimension: "width",
            collapsedRestore: { width: "static", widthPx: 420 },
            sizing: { width: "static", widthPx: 36 },
          }),
          makeLeaf("b", "lb2"),
        );
        expect(layoutsEquivalent(c1, c2, { container, config: BASE_CONFIG })).toBe(false);
      }
      // Also verify non-collapsed basic tree differs from collapsed
      expect(
        layoutsEquivalent(
          a,
          makeSplit("s2", "horizontal", 0.5, makeLeaf("a", "la2", { collapsed: true }), makeLeaf("b", "lb2")),
          { container, config: BASE_CONFIG },
        ),
      ).toBe(false);
      collapsedMismatchCount += 1;
    }

    // 4c. Static sizing pin at exact same drawn width vs flexible (>= 40)
    for (let i = 0; i < 45; i += 1) {
      const r = Number((0.25 + random() * 0.5).toFixed(4));
      const flexTree = makeSplit("s1", "horizontal", r, makeLeaf("a", "la"), makeLeaf("b", "lb"));
      const rects = resolveLeafRects(
        flexTree,
        { x: 0, y: 0, width: container.width, height: container.height },
        BASE_CONFIG,
      );
      const drawnW = rects.get("la")!.width;
      const pinnedTree = makeSplit(
        "s2",
        "horizontal",
        r,
        makeLeaf("a", "la2", { sizing: { width: "static", widthPx: drawnW } }),
        makeLeaf("b", "lb2"),
      );
      // Drawn rects are identical, yet static pin vs flexible MUST return false
      const rectsPinned = resolveLeafRects(
        pinnedTree,
        { x: 0, y: 0, width: container.width, height: container.height },
        BASE_CONFIG,
      );
      expect(Math.abs(rectsPinned.get("la2")!.width - drawnW)).toBeLessThan(0.01);
      expect(layoutsEquivalent(flexTree, pinnedTree, { container, config: BASE_CONFIG })).toBe(false);
      expect(layoutsEquivalent(pinnedTree, flexTree, { container, config: BASE_CONFIG })).toBe(false);
      staticPinSameWidthCount += 1;
    }

    // 4d. Static pins with DIFFERENT widthPx clamped to the same narrow container width (>= 40)
    for (let i = 0; i < 45; i += 1) {
      const narrow = { width: 400, height: 600 };
      const pin1 = 320 + i * 5;
      const pin2 = pin1 + 120;
      const treeA = makeSplit(
        "s1",
        "horizontal",
        0.5,
        makeLeaf("a", "la1", { sizing: { width: "static", widthPx: pin1 } }),
        makeLeaf("b", "lb1"),
      );
      const treeB = makeSplit(
        "s2",
        "horizontal",
        0.5,
        makeLeaf("a", "la2", { sizing: { width: "static", widthPx: pin2 } }),
        makeLeaf("b", "lb2"),
      );
      // Both pins give way identically to leave sibling `b` its 140px least size in 400px container
      const rA = resolveLeafRects(treeA, { x: 0, y: 0, width: narrow.width, height: narrow.height }, BODY_CONFIG);
      const rB = resolveLeafRects(treeB, { x: 0, y: 0, width: narrow.width, height: narrow.height }, BODY_CONFIG);
      expect(Math.abs(rA.get("la1")!.width - rB.get("la2")!.width)).toBeLessThan(0.01);
      expect(layoutsEquivalent(treeA, treeB, { container: narrow, config: BODY_CONFIG })).toBe(false);
      clampedStaticPinPxCount += 1;
    }

    // 4e. Additional semantic checks: tree minBBoxPx, resizeFloor, static split sizing, master layoutMode
    {
      const base = makeSplit("s1", "horizontal", 0.5, makeLeaf("a", "la"), makeLeaf("b", "lb"));
      const withMin = makeSplit("s2", "horizontal", 0.5, makeLeaf("a", "la2", { minBBoxPx: { widthPx: 220 } }), makeLeaf("b", "lb2"));
      const withFloor = makeSplit("s2", "horizontal", 0.5, makeLeaf("a", "la2", { resizeFloor: "body" }), makeLeaf("b", "lb2"));
      const withMaster = makeSplit("s2", "horizontal", 0.5, makeLeaf("a", "la2"), makeLeaf("b", "lb2"), {
        layoutMode: "master",
        masterCount: 1,
        masterOrientation: "left",
      });
      expect(layoutsEquivalent(base, withMin, { container, config: BASE_CONFIG })).toBe(false);
      expect(layoutsEquivalent(base, withFloor, { container, config: BASE_CONFIG })).toBe(false);
      expect(layoutsEquivalent(base, withMaster, { container, config: BASE_CONFIG })).toBe(false);

      const outerBase = makeSplit(
        "r1",
        "horizontal",
        0.5,
        makeSplit("sub1", "vertical", 0.5, makeLeaf("a", "la1"), makeLeaf("b", "lb1")),
        makeLeaf("c", "lc1"),
      );
      const outerStaticSub = makeSplit(
        "r2",
        "horizontal",
        0.5,
        makeSplit("sub2", "vertical", 0.5, makeLeaf("a", "la2"), makeLeaf("b", "lb2"), {
          sizing: { width: "static", widthPx: 594 },
        }),
        makeLeaf("c", "lc2"),
      );
      expect(layoutsEquivalent(outerBase, outerStaticSub, { container, config: BASE_CONFIG })).toBe(false);
    }

    // 5. Clamped stored ratios (e.g. 0.2 vs 0.5) drawing identically at a narrow container (>= 40)
    for (let i = 0; i < 45; i += 1) {
      const narrow = { width: 292, height: 600 }; // 292 - 12 gutter = 280 = 140 + 140
      const lowRatio = Number((0.1 + random() * 0.2).toFixed(4));
      const highRatio = Number((0.45 + random() * 0.1).toFixed(4));
      const treeA = makeSplit("s1", "horizontal", lowRatio, makeLeaf("a", "la1"), makeLeaf("b", "lb1"));
      const treeB = makeSplit("s2", "horizontal", highRatio, makeLeaf("a", "la2"), makeLeaf("b", "lb2"));

      // Verify drawn rects are identical at narrow container under body floor
      const rA = resolveLeafRects(treeA, { x: 0, y: 0, width: narrow.width, height: narrow.height }, BODY_CONFIG);
      const rB = resolveLeafRects(treeB, { x: 0, y: 0, width: narrow.width, height: narrow.height }, BODY_CONFIG);
      expect(Math.abs(rA.get("la1")!.width - rB.get("la2")!.width)).toBeLessThan(0.01);

      // Unclamped unit-box ratio check MUST catch the difference!
      expect(layoutsEquivalent(treeA, treeB, { container: narrow, config: BODY_CONFIG })).toBe(false);
      expect(layoutsEquivalent(treeB, treeA, { container: narrow, config: BODY_CONFIG })).toBe(false);
      clampedRatioCount += 1;
    }

    // 6. Omitted and 0×0 containers with renamed leafIds (>= 40)
    for (let i = 0; i < 45; i += 1) {
      const tree = buildRandomTree(random, tileIds3, `degA${i}`);
      const renamed = renameAllIds(tree, `degB${i}`);
      const altered = makeSplit(
        "diff-root",
        "horizontal",
        0.12,
        makeLeaf("a", "da"),
        makeSplit("diff-sub", "vertical", 0.88, makeLeaf("b", "db"), makeLeaf("c", "dc")),
      );

      expect(layoutsEquivalent(tree, renamed)).toBe(true);
      expect(layoutsEquivalent(tree, renamed, { container: { width: 0, height: 0 }, config: BASE_CONFIG })).toBe(true);
      expect(layoutsEquivalent(tree, altered)).toBe(false);
      expect(layoutsEquivalent(tree, altered, { container: { width: 0, height: 0 }, config: BASE_CONFIG })).toBe(false);
      degenerateAndOmittedCount += 1;
    }

    // 7. Live `tiles` in `layoutsEquivalent` AND dynamic `tiles` getter in `createPersistedTilingLayout` (>= 25)
    for (let i = 0; i < 25; i += 1) {
      // Binary re-association ((a|b)|c) vs (a|(b|c)) with equal unit shares (0.25, 0.25, 0.50):
      // Under zero-gap body floor at 600px:
      // - Without `tiles`: both draw a=150, b=150, c=300 → equivalent!
      // - With `tiles = [{ id: "a", minBBoxPx: { widthPx: 220 + i } }]`:
      //   leftAssoc draws a=220+i, b=80-i, c=300; rightAssoc draws a=220+i, b=(380-i)/3, c=2*(380-i)/3 → diverge!
      const leftAssoc = makeSplit(
        "l1",
        "horizontal",
        0.5,
        makeSplit("l2", "horizontal", 0.5, makeLeaf("a", "la1"), makeLeaf("b", "lb1")),
        makeLeaf("c", "lc1"),
      );
      const rightAssoc = makeSplit(
        "r1",
        "horizontal",
        0.25,
        makeLeaf("a", "ra1"),
        makeSplit("r2", "horizontal", 1 / 3, makeLeaf("b", "rb1"), makeLeaf("c", "rc1")),
      );
      const liveMin = 210 + i;
      const smallTiles: TilingTileMinBBoxSource = [{ id: "a", minBBoxPx: { widthPx: 100 } }];
      const largeTiles: TilingTileMinBBoxSource = [{ id: "a", minBBoxPx: { widthPx: liveMin } }];
      const box = { width: 600, height: 400 };

      expect(layoutsEquivalent(leftAssoc, rightAssoc, { container: box, config: ZERO_GAP_BODY_CONFIG })).toBe(true);
      expect(
        layoutsEquivalent(leftAssoc, rightAssoc, { container: box, config: ZERO_GAP_BODY_CONFIG, tiles: smallTiles }),
      ).toBe(true);
      expect(
        layoutsEquivalent(leftAssoc, rightAssoc, { container: box, config: ZERO_GAP_BODY_CONFIG, tiles: largeTiles }),
      ).toBe(false);

      // Dynamic `tiles` getter on `createPersistedTilingLayout({ omitDefault: true })`:
      let activeTiles: TilingTileMinBBoxSource = smallTiles;
      const spy = createSpyStorage();
      const persisted = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds3,
        fallbackLayout: leftAssoc,
        config: ZERO_GAP_BODY_CONFIG,
        storage: spy.storage,
        resolveContainerSize: () => ({ containerWidthPx: box.width, containerHeightPx: box.height }),
        heal: "structure",
        omitDefault: true,
        tiles: () => activeTiles,
      });

      // With smallTiles: rightAssoc matches fallback → removes key, zero setItem, returns healed (rightAssoc ids)
      const c1 = persisted.commit(rightAssoc);
      expect(spy.setCalls).toBe(0);
      expect(spy.removeCalls).toBe(1);
      expect(leafIdsInOrder(c1)).toEqual(leafIdsInOrder(rightAssoc));

      // Switch getter to largeTiles: rightAssoc diverges from fallback → writes key!
      activeTiles = largeTiles;
      const c2 = persisted.commit(rightAssoc);
      expect(spy.setCalls).toBe(1);
      expect(persisted.has()).toBe(true);
      expect(leafIdsInOrder(c2)).toEqual(leafIdsInOrder(rightAssoc));

      liveTilesEquivCount += 1;
    }

    // 8. commit() with omitDefault: true vs omitDefault: false (>= 40 pairs each)
    for (let i = 0; i < 45; i += 1) {
      const fallback = normalizeLayout(
        buildRandomTree(random, tileIds3, `od-fb-${i}`),
        { containerWidthPx: container.width, containerHeightPx: container.height, config: BASE_CONFIG, expectedTileIds: tileIds3 },
      );
      const equivalentLive = renameAllIds(fallback, `od-live-${i}`);
      const different = makeSplit(
        `od-diff-${i}`,
        "horizontal",
        0.18,
        makeLeaf("a", `diff-a-${i}`),
        makeSplit(`od-diff-sub-${i}`, "vertical", 0.82, makeLeaf("b", `diff-b-${i}`), makeLeaf("c", `diff-c-${i}`)),
      );

      // omitDefault: true (and object form `{ tolerancePx: 2 }`)
      const spyTrue = createSpyStorage({ [STORAGE_KEY]: JSON.stringify(different) });
      const persistedTrue = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds3,
        fallbackLayout: fallback,
        config: BASE_CONFIG,
        storage: spyTrue.storage,
        resolveContainerSize: () => ({ containerWidthPx: container.width, containerHeightPx: container.height }),
        omitDefault: i % 2 === 0 ? true : { tolerancePx: 2 },
      });

      const returnedMatch = persistedTrue.commit(equivalentLive);
      // Removed key (zero setItem), returned `healed` preserving live leafIds (NOT fallback's ids!)
      expect(spyTrue.setCalls).toBe(0);
      expect(spyTrue.removeCalls).toBe(1);
      expect(spyTrue.map.has(STORAGE_KEY)).toBe(false);
      expect(leafIdsInOrder(returnedMatch)).toEqual(leafIdsInOrder(equivalentLive));

      // Non-equivalent writes to storage
      if (!layoutsEquivalent(different, fallback, { container, config: BASE_CONFIG })) {
        const returnedDiff = persistedTrue.commit(different);
        expect(spyTrue.setCalls).toBe(1);
        expect(spyTrue.map.has(STORAGE_KEY)).toBe(true);
        expect(persistedTrue.has()).toBe(true);
        expect(leafIdsInOrder(returnedDiff)).toEqual(leafIdsInOrder(different));
      }

      // Hard integrity failure under omitDefault removes key (zero extra setItem) and returns fallback
      const setsBeforeBroken = spyTrue.setCalls;
      const removesBeforeBroken = spyTrue.removeCalls;
      const broken = makeLeaf("a", "broken-only");
      const fromBroken = persistedTrue.commit(broken);
      expect(fromBroken).toBe(fallback);
      expect(spyTrue.setCalls).toBe(setsBeforeBroken);
      expect(spyTrue.removeCalls).toBe(removesBeforeBroken + 1);
      expect(spyTrue.map.has(STORAGE_KEY)).toBe(false);
      omitDefaultTrueCount += 1;

      // omitDefault: false (default) ALWAYS writes even when equal to fallback
      const spyFalse = createSpyStorage();
      const persistedFalse = createPersistedTilingLayout({
        storageKey: STORAGE_KEY,
        expectedTileIds: tileIds3,
        fallbackLayout: fallback,
        config: BASE_CONFIG,
        storage: spyFalse.storage,
        resolveContainerSize: () => ({ containerWidthPx: container.width, containerHeightPx: container.height }),
      });
      persistedFalse.commit(equivalentLive);
      expect(spyFalse.setCalls).toBe(1);
      expect(spyFalse.removeCalls).toBe(0);
      expect(spyFalse.map.has(STORAGE_KEY)).toBe(true);
      omitDefaultFalseCount += 1;
    }

    expect(reflexiveSymmetricCount).toBeGreaterThanOrEqual(40);
    expect(renameWithinTolCount).toBeGreaterThanOrEqual(40);
    expect(beyondTolCount).toBeGreaterThanOrEqual(40);
    expect(groupMismatchCount).toBeGreaterThanOrEqual(40);
    expect(collapsedMismatchCount).toBeGreaterThanOrEqual(40);
    expect(staticPinSameWidthCount).toBeGreaterThanOrEqual(40);
    expect(clampedStaticPinPxCount).toBeGreaterThanOrEqual(40);
    expect(clampedRatioCount).toBeGreaterThanOrEqual(40);
    expect(degenerateAndOmittedCount).toBeGreaterThanOrEqual(40);
    expect(liveTilesEquivCount).toBeGreaterThanOrEqual(20);
    expect(omitDefaultTrueCount).toBeGreaterThanOrEqual(40);
    expect(omitDefaultFalseCount).toBeGreaterThanOrEqual(40);
  });

  it("supports exact tolerancePx <= 0 and keeps heal:'structure' + omitDefault viewport-independent", () => {
    const a = makeSplit("s1", "horizontal", 0.5, makeLeaf("a", "la1"), makeLeaf("b", "lb1"));
    const tinyDrift = makeSplit("s2", "horizontal", 0.5005, makeLeaf("a", "la2"), makeLeaf("b", "lb2"));
    const exactCopy = makeSplit("s3", "horizontal", 0.5, makeLeaf("a", "la3"), makeLeaf("b", "lb3"));

    // Within default tolerancePx = 2 → true; with tolerancePx <= 0 → exact match only
    expect(layoutsEquivalent(a, tinyDrift, { container: { width: 1200, height: 800 }, config: BASE_CONFIG })).toBe(true);
    expect(layoutsEquivalent(a, tinyDrift, { container: { width: 1200, height: 800 }, config: BASE_CONFIG, tolerancePx: 0 })).toBe(false);
    expect(layoutsEquivalent(a, tinyDrift, { container: { width: 1200, height: 800 }, config: BASE_CONFIG, tolerancePx: -1 })).toBe(false);
    expect(layoutsEquivalent(a, exactCopy, { container: { width: 1200, height: 800 }, config: BASE_CONFIG, tolerancePx: 0 })).toBe(true);
    expect(layoutsEquivalent(a, tinyDrift, { tolerancePx: 0 })).toBe(false);
    expect(layoutsEquivalent(a, exactCopy, { tolerancePx: 0 })).toBe(true);

    // Under heal: "structure" with no resolveContainerSize, omitDefault never uses window dimensions
    // (comparison container is undefined → only semantic + unclamped unit-box ratios run).
    // Here leftAssoc and rightAssoc are identical in unit-box ratios, but diverge in drawn rects at
    // 600px when `a` has live `minBBoxPx: 250`. Under heal: "structure" with no resolveContainerSize,
    // omitDefault compares with `container: undefined`, so they still match (viewport-independent).
    const leftAssoc = makeSplit(
      "l1",
      "horizontal",
      0.5,
      makeSplit("l2", "horizontal", 0.5, makeLeaf("a", "la1"), makeLeaf("b", "lb1")),
      makeLeaf("c", "lc1"),
    );
    const rightAssoc = makeSplit(
      "r1",
      "horizontal",
      0.25,
      makeLeaf("a", "ra1"),
      makeSplit("r2", "horizontal", 1 / 3, makeLeaf("b", "rb1"), makeLeaf("c", "rc1")),
    );
    const spy = createSpyStorage();
    const persisted = createPersistedTilingLayout({
      storageKey: STORAGE_KEY,
      expectedTileIds: ["a", "b", "c"],
      fallbackLayout: leftAssoc,
      config: ZERO_GAP_BODY_CONFIG,
      storage: spy.storage,
      heal: "structure",
      omitDefault: true,
      tiles: [{ id: "a", minBBoxPx: { widthPx: 250 } }],
    });
    const committed = persisted.commit(rightAssoc);
    expect(spy.setCalls).toBe(0);
    expect(spy.removeCalls).toBe(1);
    expect(leafIdsInOrder(committed)).toEqual(leafIdsInOrder(rightAssoc));
  });
});
