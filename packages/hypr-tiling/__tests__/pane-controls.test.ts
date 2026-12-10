/**
 * How a pane's title bar draws the controls that follow the command router: an acquire-space arrow the router refuses
 * is `disabled` (drawn in place), a control whose capability is off is `hidden`, collapse is `hidden` inside a tab
 * group, and before the viewport has a size no arrow is `disabled`.
 *
 * Layout: `A | (B / group G of D, E)`; the viewport is 1000 × 800.
 */
import { describe, expect, it } from "@jest/globals";
import type { TilingCommandGates } from "../engine/commands";
import {
  paneControlsAvailability,
  type TilingPaneControlAvailability,
  type TilingPaneControlsAvailability,
  type TilingPaneControlsInputs,
} from "../engine/pane-controls";
import type { TilingFocusDirection, TilingLayoutNode, TilingLeafNode } from "../engine/types";
import { randomTree, seeded, tilesOf } from "./golden/cases";

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: `t${id}` });
const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: leaf("A"),
  second: {
    kind: "split",
    id: "col",
    axis: "vertical",
    ratio: 0.5,
    first: leaf("B"),
    second: { kind: "group", id: "G", activeMemberId: "D", members: [leaf("D"), leaf("E")] },
  },
};
const GATES_ON: TilingCommandGates = {
  maximizeEnabled: true,
  paneSwitchingEnabled: true,
  focusEnabled: true,
  rearrangeEnabled: true,
  sizingEnabled: true,
  acquireSpaceEnabled: true,
  collapseEnabled: true,
  resizeEnabled: true,
  layoutEnabled: true,
  groupingEnabled: true,
  workspacesEnabled: true,
};
const INPUTS: TilingPaneControlsInputs = {
  layout: LAYOUT,
  gates: GATES_ON,
  gapPx: 0,
  minPaneSizePx: 100,
  collapsedExtentPx: 40,
  viewport: { width: 1000, height: 800 },
};

type Arrows = Readonly<Record<TilingFocusDirection, TilingPaneControlAvailability>>;
const arrows = (left: TilingPaneControlAvailability, up: TilingPaneControlAvailability, down: TilingPaneControlAvailability, right: TilingPaneControlAvailability): Arrows => ({
  left,
  up,
  down,
  right,
});

function availabilityOf(inputs: TilingPaneControlsInputs, leafId: string): TilingPaneControlsAvailability {
  const found: TilingPaneControlsAvailability | undefined = paneControlsAvailability(inputs).get(leafId);
  if (found == null) {
    throw new Error(`no pane ${leafId}`);
  }
  return found;
}

describe("paneControlsAvailability", () => {
  it("has every pane: each loose pane and each tab of a group, the hidden one too (it can be drawn, maximized)", () => {
    expect([...paneControlsAvailability(INPUTS).keys()].sort()).toEqual(["A", "B", "D", "E"]);
  });

  it("dims the arrows toward an edge the pane already reaches, and keeps the others live", () => {
    expect(availabilityOf(INPUTS, "A").acquireSpace).toEqual(arrows("disabled", "disabled", "disabled", "live"));
    expect(availabilityOf(INPUTS, "B").acquireSpace).toEqual(arrows("live", "disabled", "live", "disabled"));
    expect(availabilityOf(INPUTS, "D").acquireSpace).toEqual(arrows("live", "live", "disabled", "disabled"));
    // The hidden tab of the group answers as a pane of the group's place does.
    expect(availabilityOf(INPUTS, "E").acquireSpace).toEqual(arrows("live", "live", "disabled", "disabled"));
  });

  it("hides collapse inside a tab group, every tab of it, and draws it live for a loose pane", () => {
    expect(availabilityOf(INPUTS, "A").collapse).toBe("live");
    expect(availabilityOf(INPUTS, "B").collapse).toBe("live");
    expect(availabilityOf(INPUTS, "D").collapse).toBe("hidden");
    expect(availabilityOf(INPUTS, "E").collapse).toBe("hidden");
  });

  it("hides what a capability switch turns off, for every pane", () => {
    const noArrows = paneControlsAvailability({ ...INPUTS, gates: { ...GATES_ON, acquireSpaceEnabled: false } });
    const noCollapse = paneControlsAvailability({ ...INPUTS, gates: { ...GATES_ON, collapseEnabled: false } });
    for (const id of ["A", "B", "D", "E"]) {
      expect(noArrows.get(id)!.acquireSpace).toEqual(arrows("hidden", "hidden", "hidden", "hidden"));
      expect(noArrows.get(id)!.collapse).toBe(id === "D" || id === "E" ? "hidden" : "live");
      expect(noCollapse.get(id)!.collapse).toBe("hidden");
      expect(noCollapse.get(id)!.acquireSpace).not.toEqual(arrows("hidden", "hidden", "hidden", "hidden"));
    }
  });

  it("draws no arrow disabled before the viewport has a size, but still hides a switched-off group", () => {
    for (const viewport of [null, { width: 0, height: 0 }, { width: 1, height: 1 }, { width: 1000, height: 0 }]) {
      expect(availabilityOf({ ...INPUTS, viewport }, "A").acquireSpace).toEqual(arrows("live", "live", "live", "live"));
      expect(availabilityOf({ ...INPUTS, viewport }, "D").collapse).toBe("hidden");
      const off = availabilityOf({ ...INPUTS, viewport, gates: { ...GATES_ON, acquireSpaceEnabled: false } }, "A");
      expect(off.acquireSpace).toEqual(arrows("hidden", "hidden", "hidden", "hidden"));
    }
  });

  it("draws collapse live on a loose pane beside a pinned one, in either order", () => {
    // L-C, collapsed, is the second child of a split whose first child, L-B, is pinned 190 px wide: L-C can expand
    // and L-B can collapse.
    const layout: TilingLayoutNode = randomTree(seeded(4 * 7919), tilesOf(6), true);
    const inputs: TilingPaneControlsInputs = { ...INPUTS, layout, gapPx: 6, minPaneSizePx: 96 };
    expect(availabilityOf(inputs, "L-C").collapse).toBe("live");
    expect(availabilityOf(inputs, "L-B").collapse).toBe("live");
  });

  it("answers from the layout it is given: a lone pane reaches every edge", () => {
    const single: TilingLayoutNode = leaf("S");
    expect(availabilityOf({ ...INPUTS, layout: single }, "S").acquireSpace).toEqual(arrows("disabled", "disabled", "disabled", "disabled"));
    expect(availabilityOf({ ...INPUTS, layout: single }, "S").collapse).toBe("live");
  });

  it("reports canToggleCollapse === false for tab-group members even when another branch is unsettled", () => {
    const unsettledWithGroup: TilingLayoutNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: {
        kind: "split",
        id: "stale-collapsed",
        axis: "horizontal",
        ratio: 0.5,
        first: {
          kind: "leaf",
          id: "C",
          tileId: "tC",
          collapsed: true,
          collapsedDimension: "height",
          sizing: { height: "static", heightPx: 40 },
        },
        second: leaf("B"),
      },
      second: { kind: "group", id: "G", activeMemberId: "D", members: [leaf("D"), leaf("E")] },
    };
    const inputs: TilingPaneControlsInputs = { ...INPUTS, layout: unsettledWithGroup };
    expect(availabilityOf(inputs, "D").collapse).toBe("hidden");
    expect(availabilityOf(inputs, "D").canToggleCollapse).toBe(false);
    expect(availabilityOf(inputs, "E").collapse).toBe("hidden");
    expect(availabilityOf(inputs, "E").canToggleCollapse).toBe(false);
    // Loose panes outside the group remain toggleable.
    expect(availabilityOf(inputs, "B").canToggleCollapse).toBe(true);
    expect(availabilityOf(inputs, "C").canToggleCollapse).toBe(true);
  });
});
