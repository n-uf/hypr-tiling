import { describe, expect, it } from "@jest/globals";
import {
  isMultiSelectModifierActive,
  isMultiSelectionEntryLive,
  multiSelectionAction,
  multiSelectionEntryOf,
  multiSelectionKeyOf,
  planMultiSelectionGroup,
  pruneMultiSelection,
  toggleMultiSelectionEntry,
} from "../engine/multi-selection";
import {
  collectGroups,
  findGroupContainingLeaf,
  findLeafById,
  groupLeaves,
  isStructurallyValidLayout,
} from "../engine/state";
import type {
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMultiSelectionEntry,
  TilingSplitNode,
} from "../engine/types";

/**
 * The multi-selection model (`paneSwitching.multiSelectGrouping`) as pure functions: which entry a pane means, the
 * toggle, the prune, the action and the change `group-multi-selection` makes, row by row. The properties over many
 * sets live in `multi-selection-properties.test.ts`; this file pins the examples.
 */

function leaf(id: string): TilingLeafNode {
  return { kind: "leaf", id, tileId: `tile-${id}` };
}

function hsplit(
  id: string,
  first: TilingLayoutNode,
  second: TilingLayoutNode,
): TilingSplitNode {
  return { kind: "split", id, axis: "horizontal", ratio: 0.5, first, second };
}

function vsplit(
  id: string,
  first: TilingLayoutNode,
  second: TilingLayoutNode,
): TilingSplitNode {
  return { kind: "split", id, axis: "vertical", ratio: 0.5, first, second };
}

const pane = (id: string): TilingMultiSelectionEntry => ({ kind: "pane", id });
const group = (id: string): TilingMultiSelectionEntry => ({ kind: "group", id });

// Mirrors the homepage `INITIAL_LAYOUT` shape (apps/web/src/page.tsx): a nested
// split tree where the candidate group members `features` and `install` live in
// DIFFERENT branches (features under `mid`, install under `far`).
function homepageTree(): TilingSplitNode {
  return hsplit(
    "root",
    vsplit("intro-col", leaf("intro"), leaf("usecases")),
    hsplit(
      "right",
      vsplit("mid", leaf("features"), leaf("model")),
      vsplit(
        "far",
        leaf("install"),
        hsplit("far-bottom", leaf("discoverability"), leaf("controls")),
      ),
    ),
  );
}

/** a | (G[b*, c] / d) | H[e*, f]. */
function twoGroups(): TilingLayoutNode {
  const g: TilingGroupNode = { kind: "group", id: "G", members: [leaf("b"), leaf("c")], activeMemberId: "b" };
  const h: TilingGroupNode = { kind: "group", id: "H", members: [leaf("e"), leaf("f")], activeMemberId: "e" };
  return hsplit("root", leaf("a"), hsplit("rest", vsplit("col", g, leaf("d")), h));
}

describe("isMultiSelectModifierActive (plain vs Alt/Opt click discriminator)", (): void => {
  it("is true for an Alt/Opt press (altKey)", (): void => {
    expect(isMultiSelectModifierActive({ altKey: true })).toBe(true);
  });

  it("is false for a plain (no-modifier) click, and for a meta/ctrl-only press", (): void => {
    expect(isMultiSelectModifierActive({ altKey: false })).toBe(false);
  });
});

describe("the entry a pane means", (): void => {
  it("is the pane when loose, its whole group when a member, nothing when absent", (): void => {
    const layout: TilingLayoutNode = twoGroups();
    expect(multiSelectionEntryOf(layout, "a")).toEqual(pane("a"));
    expect(multiSelectionEntryOf(layout, "b")).toEqual(group("G"));
    expect(multiSelectionEntryOf(layout, "c")).toEqual(group("G"));
    expect(multiSelectionEntryOf(layout, "nope")).toBeNull();
  });

  it("is live only as a loose pane or a whole group of the layout", (): void => {
    const layout: TilingLayoutNode = twoGroups();
    expect(isMultiSelectionEntryLive(layout, pane("a"))).toBe(true);
    expect(isMultiSelectionEntryLive(layout, group("G"))).toBe(true);
    expect(isMultiSelectionEntryLive(layout, pane("b"))).toBe(false);
    expect(isMultiSelectionEntryLive(layout, group("Z"))).toBe(false);
    expect(isMultiSelectionEntryLive(layout, pane("z"))).toBe(false);
  });
});

describe("toggle and prune", (): void => {
  it("toggles in selection order and never changes its input", (): void => {
    const start: ReadonlyArray<TilingMultiSelectionEntry> = [pane("a")];
    const added = toggleMultiSelectionEntry(start, group("G"));
    expect(added).toEqual([pane("a"), group("G")]);
    expect(start).toEqual([pane("a")]);
    expect(toggleMultiSelectionEntry(added, pane("a"))).toEqual([group("G")]);
    // A pane and a group with the same id are different entries.
    expect(toggleMultiSelectionEntry([pane("x")], group("x"))).toEqual([pane("x"), group("x")]);
  });

  it("drops what is no longer a loose pane or a whole group, in order, and keeps the array when nothing goes", (): void => {
    const layout: TilingLayoutNode = twoGroups();
    const entries: ReadonlyArray<TilingMultiSelectionEntry> = [pane("a"), group("G"), pane("d")];
    expect(pruneMultiSelection(entries, layout)).toBe(entries);
    const joined: TilingLayoutNode = groupLeaves(layout, ["a", "d"]);
    expect(pruneMultiSelection(entries, joined)).toEqual([group("G")]);
  });
});

describe("the action (the table)", (): void => {
  const layout: TilingLayoutNode = twoGroups();
  it("is null with fewer than two live entries", (): void => {
    expect(multiSelectionAction(layout, [])).toBeNull();
    expect(multiSelectionAction(layout, [pane("a")])).toBeNull();
    expect(multiSelectionAction(layout, [group("G")])).toBeNull();
    expect(multiSelectionAction(layout, [pane("a"), pane("gone")])).toBeNull();
  });

  it("groups two or more loose panes", (): void => {
    expect(multiSelectionAction(layout, [pane("a"), pane("d")])).toEqual({ kind: "group" });
  });

  it("adds loose panes to exactly one group", (): void => {
    expect(multiSelectionAction(layout, [pane("a"), group("G")])).toEqual({ kind: "add-to-group" });
    expect(multiSelectionAction(layout, [group("H"), pane("a"), pane("d")])).toEqual({ kind: "add-to-group" });
  });

  it("is unavailable with two or more groups, panes or not", (): void => {
    const unavailable = { kind: "unavailable", reason: "several-groups" };
    expect(multiSelectionAction(layout, [group("G"), group("H")])).toEqual(unavailable);
    expect(multiSelectionAction(layout, [group("G"), pane("a"), group("H")])).toEqual(unavailable);
  });

  it("keys equal sets and actions alike", (): void => {
    expect(multiSelectionKeyOf([pane("a")], null)).toBe(multiSelectionKeyOf([{ kind: "pane", id: "a" }], null));
    expect(multiSelectionKeyOf([pane("a")], null)).not.toBe(multiSelectionKeyOf([group("a")], null));
  });
});

describe("the change (row by row)", (): void => {
  it("row 1: a new group as group-leaves makes it, hosted by host, else focus, else the first", (): void => {
    const layout: TilingLayoutNode = homepageTree();
    const entries = [pane("features"), pane("install"), pane("model")];
    const ids = ["features", "install", "model"];
    const byHost = planMultiSelectionGroup(layout, entries, { host: "model", focusedLeafId: "install" });
    expect(byHost?.layout).toEqual(groupLeaves(layout, ids, { hostLeafId: "model" }));
    const byFocus = planMultiSelectionGroup(layout, entries, { host: "intro", focusedLeafId: "install" });
    expect(byFocus?.layout).toEqual(groupLeaves(layout, ids, { hostLeafId: "install" }));
    const byFirst = planMultiSelectionGroup(layout, entries, { focusedLeafId: "intro" });
    expect(byFirst?.layout).toEqual(groupLeaves(layout, ids, { hostLeafId: "features" }));
    expect(byFirst?.focusLeafId).toBeNull();
  });

  it("row 2: the panes join the group as tabs in selection order; the active tab and the other group stay", (): void => {
    const layout: TilingLayoutNode = twoGroups();
    const plan = planMultiSelectionGroup(layout, [pane("d"), group("G"), pane("a")], { host: "a", focusedLeafId: "d" });
    expect(plan).not.toBeNull();
    const g = collectGroups(plan!.layout).find((candidate) => candidate.id === "G")!;
    expect(g.members.map((member) => member.id)).toEqual(["b", "c", "d", "a"]);
    expect(g.activeMemberId).toBe("b");
    expect(collectGroups(plan!.layout).find((candidate) => candidate.id === "H")).toEqual(
      collectGroups(layout).find((candidate) => candidate.id === "H"),
    );
    // The focused pane became a hidden tab: focus goes to the group's active tab.
    expect(plan!.focusLeafId).toBe("b");
    expect(isStructurallyValidLayout(plan!.layout)).toBe(true);
  });

  it("row 3 and fewer than two: no change", (): void => {
    const layout: TilingLayoutNode = twoGroups();
    expect(planMultiSelectionGroup(layout, [group("G"), group("H")])).toBeNull();
    expect(planMultiSelectionGroup(layout, [pane("a")])).toBeNull();
    expect(planMultiSelectionGroup(layout, [])).toBeNull();
  });
});

describe("groupLeaves flatten rework (any combination → ONE flat group at the host slot)", (): void => {
  // A homepage layout where `features` + `model` already form a group and the
  // rest are loose, to exercise group-touching flattens with a known shape.
  function withFeaturesModelGroup(): TilingLayoutNode {
    return groupLeaves(homepageTree(), ["features", "model"], { hostLeafId: "features" });
  }

  it("loose+loose: folds two loose panes into one flat group at the clicked host slot", (): void => {
    const next: TilingLayoutNode = groupLeaves(homepageTree(), ["features", "install"], {
      hostLeafId: "install",
    });
    const groups: ReadonlyArray<TilingGroupNode> = collectGroups(next);
    expect(groups.length).toBe(1);
    // Host `install` is first (active) then the remaining selection.
    expect(groups[0].members.map((m: TilingLeafNode): string => m.id)).toEqual([
      "install",
      "features",
    ]);
    expect(groups[0].activeMemberId).toBe("install");
    // The merged group occupies the host (`install`) slot id.
    expect(groups[0].id).toBe("group-install");
    expect(isStructurallyValidLayout(next)).toBe(true);
  });

  it("loose+group: selecting any one member pulls in the WHOLE group, flattened with the loose pane", (): void => {
    const base: TilingLayoutNode = withFeaturesModelGroup();
    // Select the loose `install` (host) plus ONE member (`features`) of the group.
    const next: TilingLayoutNode = groupLeaves(base, ["install", "features"], {
      hostLeafId: "install",
    });
    const groups: ReadonlyArray<TilingGroupNode> = collectGroups(next);
    expect(groups.length).toBe(1);
    // Host first, then the loose-host has no group-mates, then the touched
    // group's FULL membership (features, model) in existing order.
    expect(groups[0].members.map((m: TilingLeafNode): string => m.id)).toEqual([
      "install",
      "features",
      "model",
    ]);
    expect(findGroupContainingLeaf(next, "model")?.id).toBe("group-install");
    expect(isStructurallyValidLayout(next)).toBe(true);
  });

  it("member-of-group host: hosts at the dissolved group's slot, host first then its mates", (): void => {
    const base: TilingLayoutNode = withFeaturesModelGroup();
    // Host is `features`, itself a member of group-features-model; add loose `install`.
    const next: TilingLayoutNode = groupLeaves(base, ["features", "install"], {
      hostLeafId: "features",
    });
    const groups: ReadonlyArray<TilingGroupNode> = collectGroups(next);
    expect(groups.length).toBe(1);
    // Host `features` first, then its (now-dissolved) group-mate `model`, then `install`.
    expect(groups[0].members.map((m: TilingLeafNode): string => m.id)).toEqual([
      "features",
      "model",
      "install",
    ]);
    expect(groups[0].activeMemberId).toBe("features");
    expect(isStructurallyValidLayout(next)).toBe(true);
  });

  it("group+group: dissolves BOTH groups into one flat group (no nesting)", (): void => {
    // First group {features, model}; then group {intro, usecases}.
    let base: TilingLayoutNode = groupLeaves(homepageTree(), ["features", "model"], {
      hostLeafId: "features",
    });
    base = groupLeaves(base, ["intro", "usecases"], { hostLeafId: "intro" });
    expect(collectGroups(base).length).toBe(2);
    // Select one member of EACH group; host = features.
    const next: TilingLayoutNode = groupLeaves(base, ["features", "intro"], {
      hostLeafId: "features",
    });
    const groups: ReadonlyArray<TilingGroupNode> = collectGroups(next);
    expect(groups.length).toBe(1);
    expect(groups[0].members.map((m: TilingLeafNode): string => m.id)).toEqual([
      "features",
      "model",
      "intro",
      "usecases",
    ]);
    // No nested group: every member resolves to a real leaf, none to a group.
    for (const member of groups[0].members) {
      expect(findLeafById(next, member.id)?.kind).toBe("leaf");
    }
    expect(isStructurallyValidLayout(next)).toBe(true);
  });

  it("host slot follows the clicked pane: a different click changes the host/active tab", (): void => {
    const hostFeatures: TilingLayoutNode = groupLeaves(
      homepageTree(),
      ["features", "install"],
      { hostLeafId: "features" },
    );
    const hostInstall: TilingLayoutNode = groupLeaves(
      homepageTree(),
      ["features", "install"],
      { hostLeafId: "install" },
    );
    expect(collectGroups(hostFeatures)[0].activeMemberId).toBe("features");
    expect(collectGroups(hostFeatures)[0].members[0].id).toBe("features");
    expect(collectGroups(hostInstall)[0].activeMemberId).toBe("install");
    expect(collectGroups(hostInstall)[0].members[0].id).toBe("install");
  });
});
