import { describe, expect, it } from "@jest/globals";
import type {
  TilingCommand,
  TilingLayoutNode,
  TilingLeafNode,
} from "@n-uf/hypr-tiling";
import {
  assertLayoutIntegrity,
  isStructurallyValidLayout,
  type TilingLayoutStorage,
  type TilingWorkspaceSet,
} from "@n-uf/hypr-tiling/engine";
import {
  BROKEN_ACTIVE_WORKSPACE_ID,
  corruptHomeWorkspaceSet,
  describeHomeWorkspaceLoad,
  GROUPING_STOPPED_LINE,
  HOME_SCENARIOS,
  homeScenariosFor,
  homeScenarioById,
  runHomeScenario,
  scenarioRunDisabled,
  type HomeScenario,
  type HomeScenarioId,
  type ScenarioHost,
} from "./home-scenarios";
import {
  createHomeWorkspaceStore,
  HOME_LAYOUT_FIT_SIZE,
  HOME_WORKSPACE_SEED,
} from "./home-workspaces";

const HOME_TILE_IDS: ReadonlyArray<string> = [
  "intro",
  "discoverability",
  "features",
  "install",
  "usecases",
  "proof",
  "scenarios",
  "workspaces",
  "set-inspector",
  "swipe-meter",
  "release-timeline",
  "latest-release",
  "breaking-changes",
  "version-install",
];

const HOME_CONFIG = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8 };

function memoryStorage(): TilingLayoutStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key: string): string | null => map.get(key) ?? null,
    setItem: (key: string, value: string): void => void map.set(key, value),
    removeItem: (key: string): void => void map.delete(key),
  };
}

function leafTileIds(node: TilingLayoutNode | null): Array<string> {
  if (node == null) {
    return [];
  }
  if (node.kind === "leaf") {
    return [node.tileId];
  }
  if (node.kind === "group") {
    return node.members.map((member: TilingLeafNode): string => member.tileId);
  }
  return [...leafTileIds(node.first), ...leafTileIds(node.second)];
}

function recordingHost(
  commands: Array<TilingCommand>,
  calls: Array<string>,
): ScenarioHost {
  return {
    atDefaults: false,
    groupingEnabled: true,
    dispatch: (command: TilingCommand): void => {
      commands.push(command);
    },
    resetAll: (): void => {
      calls.push("reset-all");
    },
    holdSnapshot: (): void => {
      calls.push("hold");
    },
    writeBrokenLayout: (): void => {
      calls.push("write");
    },
    loadAndHeal: (): ReadonlyArray<string> => {
      calls.push("heal");
      return ["The saved layout was repaired:"];
    },
  };
}

async function runId(id: HomeScenarioId, host: ScenarioHost, canGroup: () => boolean = (): boolean => true): Promise<Array<string>> {
  const lines: Array<string> = [];
  const scenario: HomeScenario = homeScenarioById(id);
  await runHomeScenario(scenario, host, {
    stepMs: 0,
    signal: new AbortController().signal,
    canGroup,
    onStep: (line: string): void => {
      lines.push(line);
    },
    onDetail: (line: string): void => {
      lines.push(line);
    },
    onFinal: (line: string): void => {
      lines.push(line);
    },
  });
  return lines;
}

describe("home scenarios", () => {
  it("lists corrupt, split, keyboard, and reset steps", async () => {
    const commands: Array<TilingCommand> = [];
    const calls: Array<string> = [];
    const host: ScenarioHost = recordingHost(commands, calls);
    const corruptLines: Array<string> = await runId("corrupt-heal", host);
    expect(calls).toEqual(["hold", "write", "heal"]);
    expect(corruptLines[0]).toBe("1/3 snapshot persisted layout");
    expect(corruptLines[1]).toBe("2/3 write broken layout");
    expect(corruptLines[2]).toBe("3/3 load and heal");
    expect(corruptLines).toContain("The saved layout was repaired:");
    expect(corruptLines[corruptLines.length - 1]).toBe(
      "Healed layout applied. Restore puts the snapshot back.",
    );

    commands.length = 0;
    const splitLines: Array<string> = await runId(
      "split-group",
      recordingHost(commands, []),
    );
    expect(splitLines.slice(0, 5)).toEqual([
      "1/5 eject proof",
      "2/5 eject scenarios",
      "3/5 group panes",
      "4/5 cycle group tab",
      "5/5 ungroup",
    ]);
    expect(commands.map((command: TilingCommand): TilingCommand["kind"] => command.kind)).toEqual([
      "focus-pane",
      "remove-from-group",
      "remove-from-group",
      "focus-pane",
      "group-leaves",
      "focus-pane",
      "group-tab-cycle",
      "focus-pane",
      "ungroup",
    ]);

    commands.length = 0;
    const tourLines: Array<string> = await runId(
      "keyboard-tour",
      recordingHost(commands, []),
    );
    expect(tourLines.slice(0, 6)).toEqual([
      "1/6 Alt+G",
      "2/6 Alt+]",
      "3/6 Alt+[",
      "4/6 Alt+ArrowRight",
      "5/6 Alt+ArrowLeft",
      "6/6 reset-workspace",
    ]);
    expect(commands.map((command: TilingCommand): TilingCommand["kind"] => command.kind)).toEqual([
      "toggle-group",
      "focus-cycle",
      "focus-cycle",
      "cycle-workspace",
      "cycle-workspace",
      "reset-workspace",
    ]);

    calls.length = 0;
    const resetLines: Array<string> = await runId(
      "reset-all",
      recordingHost([], calls),
    );
    expect(resetLines[0]).toBe("1/1 reset all");
    expect(calls).toEqual(["reset-all"]);
    expect(HOME_SCENARIOS.map((scenario: HomeScenario): HomeScenarioId => scenario.id)).toEqual([
      "corrupt-heal",
      "split-group",
      "keyboard-tour",
      "reset-all",
    ]);
  });

  it("without grouping (phones): no grouping scenario, and the tour skips Alt+G", () => {
    expect(homeScenariosFor(true)).toBe(HOME_SCENARIOS);
    const phone: ReadonlyArray<HomeScenario> = homeScenariosFor(false);
    expect(phone.map((scenario: HomeScenario): HomeScenarioId => scenario.id)).toEqual([
      "corrupt-heal",
      "keyboard-tour",
      "reset-all",
    ]);
    const tour: HomeScenario | undefined = phone.find((scenario: HomeScenario): boolean => scenario.id === "keyboard-tour");
    expect(tour?.steps.map((step) => step.label)).not.toContain("Alt+G");
    expect(tour?.description).not.toContain("Alt+G");
  });

  it("ends the grouping scenario, and says so, when grouping goes off during it", async () => {
    const commands: Array<TilingCommand> = [];
    const host: ScenarioHost = recordingHost(commands, []);
    // The Phone view comes on after the second pane is ejected.
    const lines: Array<string> = await runId("split-group", host, (): boolean => commands.length < 3);
    expect(lines).toEqual(["1/5 eject proof", "2/5 eject scenarios", GROUPING_STOPPED_LINE]);
    // The others don't need it.
    expect(await runId("keyboard-tour", host, (): boolean => false)).toContain(homeScenarioById("keyboard-tour").finalLine);
  });

  it("disables reset all only when the set is already the seed", () => {
    expect(scenarioRunDisabled("reset-all", true, false)).toBe(true);
    expect(scenarioRunDisabled("reset-all", false, false)).toBe(false);
    expect(scenarioRunDisabled("split-group", true, false)).toBe(false);
    expect(scenarioRunDisabled("split-group", false, true)).toBe(true);
  });

  it("corrupt and heal: the library repairs the three defects, and the page says so in its own sentences", () => {
    const storage: TilingLayoutStorage = memoryStorage();
    const store = createHomeWorkspaceStore(HOME_TILE_IDS, HOME_CONFIG, storage);
    const broken: TilingWorkspaceSet = corruptHomeWorkspaceSet(HOME_WORKSPACE_SEED);
    expect(broken.activeId).toBe(BROKEN_ACTIVE_WORKSPACE_ID);
    store.commit(broken);
    const loaded = store.load();
    expect(loaded.status).toBe("repaired");
    expect(loaded.reasons).toEqual(["unknown-tile-pruned", "geometry-repaired", "active-reset"]);
    expect(describeHomeWorkspaceLoad(loaded, broken)).toEqual([
      "The saved layout was repaired:",
      'Home: tile "missing-tile" is not one of this page\'s tiles; its pane was removed.',
      `Home: split sizes were fitted to the default ${HOME_LAYOUT_FIT_SIZE.containerWidthPx} × ${HOME_LAYOUT_FIT_SIZE.containerHeightPx} size.`,
      "The active workspace no longer existed; Home is active.",
    ]);
    const home: TilingLayoutNode | null = loaded.set.workspaces[0]?.layout ?? null;
    expect(home == null ? false : isStructurallyValidLayout(home)).toBe(true);
    expect(leafTileIds(home)).not.toContain("missing-tile");
    expect(leafTileIds(home).sort()).toEqual(leafTileIds(HOME_WORKSPACE_SEED.workspaces[0].layout).sort());
    expect(assertLayoutIntegrity(home as TilingLayoutNode, { config: HOME_CONFIG, ...HOME_LAYOUT_FIT_SIZE }).ok).toBe(true);
    // The other workspaces come back as saved.
    expect(loaded.set.workspaces.slice(1)).toEqual(HOME_WORKSPACE_SEED.workspaces.slice(1));
  });

  it("says what a load without repairs found", () => {
    const seed: TilingWorkspaceSet = HOME_WORKSPACE_SEED;
    const none = { set: seed, reasons: [], details: [] } as const;
    expect(describeHomeWorkspaceLoad({ ...none, status: "absent" }, seed)).toEqual([
      "Nothing is saved yet: the page shows its seed.",
    ]);
    expect(describeHomeWorkspaceLoad({ ...none, status: "outdated" }, seed)).toEqual([
      "The saved layout is from an older version of this page: the page shows its seed.",
    ]);
  });
});
