import { describe, expect, it } from "@jest/globals";
import { previewFoldFlip, resolveFoldPlan, type TilingFold, type TilingFoldPlan } from "../engine/fold-plan";
import { EMPTY_FOCUS_HISTORY, pushFocusHistory, type FocusHistory } from "../engine/focus-history";
import type { TilingLayoutConfig, TilingLayoutNode } from "../engine/types";
import { randomTree, seeded, tilesOf } from "./golden/cases";

// The plan once a fold has turned (`previewFoldFlip`): the renderer draws a fold's folded side from it, so the pane
// coming in during a swipe is already laid out as it will be open.

const PHONES = [
  { x: 0, y: 0, width: 390, height: 844 },
  { x: 0, y: 0, width: 360, height: 740 },
  { x: 0, y: 0, width: 844, height: 390 },
];
const CONFIG: TilingLayoutConfig = { gapPx: 8, handleSizePx: 6, minPaneSizePx: 96, fold: { minPanePx: { width: 220, height: 200 } } };

interface Case {
  readonly tree: TilingLayoutNode;
  readonly plan: TilingFoldPlan;
  readonly history: FocusHistory;
  readonly area: (typeof PHONES)[number];
}

function cases(): Case[] {
  const out: Case[] = [];
  for (let seed = 0; seed < 160; seed += 1) {
    const r = seeded(61_000 + seed);
    const tree: TilingLayoutNode = randomTree(r, tilesOf(3 + Math.floor(r() * 7)), seed % 3 === 0);
    const leafIds: string[] = collectLeafIds(tree);
    let history: FocusHistory = EMPTY_FOCUS_HISTORY;
    for (let i = 0; i < 4; i += 1) history = pushFocusHistory(history, leafIds[Math.floor(r() * leafIds.length)] ?? leafIds[0]);
    const focus: string | null = history.entries[history.entries.length - 1] ?? null;
    const area = PHONES[seed % PHONES.length];
    out.push({ tree, history, area, plan: resolveFoldPlan(tree, area, CONFIG, focus, [...history.entries].reverse()) });
  }
  return out;
}

function collectLeafIds(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.id];
  if (node.kind === "group") return node.members.map((member) => member.id);
  return [...collectLeafIds(node.first), ...collectLeafIds(node.second)];
}

function ancestorsOf(plan: TilingFoldPlan, fold: TilingFold): TilingFold[] {
  const byId = new Map(plan.folds.map((f): [string, TilingFold] => [f.splitId, f]));
  const out: TilingFold[] = [];
  for (let id = fold.parentSplitId; id != null; id = byId.get(id)?.parentSplitId ?? null) {
    const parent = byId.get(id);
    if (parent != null) out.push(parent);
  }
  return out;
}

describe("previewFoldFlip", () => {
  it("property: the fold turns to its folded side, its target opens, and every fold around it stays as it is", () => {
    let checked: number = 0;
    for (const { tree, plan, history, area } of cases()) {
      for (const fold of plan.folds) {
        const preview: TilingFoldPlan | null = previewFoldFlip(tree, area, CONFIG, fold, history);
        if (fold.targetLeafId == null) {
          expect(preview).toBeNull();
          continue;
        }
        expect(preview).not.toBeNull();
        if (preview == null) continue;
        checked += 1;
        const turned = preview.folds.find((f) => f.splitId === fold.splitId);
        expect(turned?.openSide).toBe(fold.openSide === "first" ? "second" : "first");
        expect(preview.foldedLeafIds.has(fold.targetLeafId)).toBe(false);
        for (const ancestor of ancestorsOf(plan, fold)) {
          expect(preview.folds.find((f) => f.splitId === ancestor.splitId)?.openSide).toBe(ancestor.openSide);
        }
      }
    }
    expect(checked).toBeGreaterThan(40);
  });

  it("a fold with no pane to open has no preview", () => {
    const fold = { targetLeafId: null } as unknown as TilingFold;
    expect(previewFoldFlip({ kind: "leaf", id: "a", tileId: "a" }, PHONES[0], CONFIG, fold, EMPTY_FOCUS_HISTORY)).toBeNull();
  });
});
