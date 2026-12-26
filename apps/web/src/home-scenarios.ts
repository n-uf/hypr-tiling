import type {
  TilingCommand,
  TilingLayoutNode,
} from "@n-uf/hypr-tiling";
import type {
  PersistedTilingWorkspaceSetLoad,
  PersistedTilingWorkspaceSetStatus,
  TilingWorkspace,
  TilingWorkspaceSet,
  TilingWorkspaceSetRepairDetail,
  TilingWorkspaceSetRepairReason,
} from "@n-uf/hypr-tiling/engine";
import { HOME_HERO_GROUP_ID, HOME_LAYOUT_FIT_SIZE } from "./home-workspaces";

// Scripted Home demos. The runner only calls the injected host, so a test
// can record commands without a DOM. The React tile owns timing, abort, and
// the live controller.

const SCENARIO_STEP_MS: number = 450;

const HOME_LAYOUT_SNAPSHOT_KEY: string =
  "hypr-tiling-home-layout-snapshot";

export type HomeScenarioId =
  | "corrupt-heal"
  | "split-group"
  | "keyboard-tour"
  | "reset-all";

export interface ScenarioHost {
  dispatch: (command: TilingCommand) => void;
  resetAll: () => void;
  holdSnapshot: () => void;
  writeBrokenLayout: () => void;
  loadAndHeal: () => ReadonlyArray<string>;
  atDefaults: boolean;
  /** Whether the renderer groups panes (off on phones and in the Phone view): scenarios and steps that group are left out without it. */
  groupingEnabled: boolean;
}

interface HomeScenarioStep {
  readonly label: string;
  readonly run: (host: ScenarioHost) => ReadonlyArray<string>;
  /** The step forms or breaks a group: skipped where grouping is off. */
  readonly needsGrouping?: boolean;
}

export interface HomeScenario {
  readonly id: HomeScenarioId;
  readonly title: string;
  readonly description: string;
  readonly steps: ReadonlyArray<HomeScenarioStep>;
  readonly finalLine: string;
  /** The whole scenario is about grouping: not offered where grouping is off. */
  readonly needsGrouping?: boolean;
  /** The description where grouping is off and the grouping steps are left out. */
  readonly descriptionWithoutGrouping?: string;
}

export interface HomeScenarioRunOptions {
  readonly stepMs: number;
  readonly signal: AbortSignal;
  /** Whether panes group right now: turning the Phone view on mid-run ends a scenario about grouping. */
  readonly canGroup: () => boolean;
  readonly onStep: (line: string) => void;
  readonly onDetail: (line: string) => void;
  readonly onFinal: (line: string) => void;
}

/** The workspace id the broken set makes active: no workspace has it. */
export const BROKEN_ACTIVE_WORKSPACE_ID: string = "ws-gone";

function breakTree(node: TilingLayoutNode): TilingLayoutNode {
  if (node.kind === "leaf") {
    return node;
  }
  if (node.kind === "group") {
    if (node.id !== HOME_HERO_GROUP_ID) {
      return node;
    }
    return {
      ...node,
      members: [...node.members, { kind: "leaf", id: "missing-seat", tileId: "missing-tile" }],
    };
  }
  return {
    ...node,
    ratio: node.id === "home-root" ? 0.01 : node.ratio,
    first: breakTree(node.first),
    second: breakTree(node.second),
  };
}

// Three defects the library repairs on load: Home's root split collapsed to
// 1%, a hero tab whose tile the page doesn't have, and an active workspace id
// that names no workspace.
export function corruptHomeWorkspaceSet(
  set: TilingWorkspaceSet,
): TilingWorkspaceSet {
  return {
    activeId: BROKEN_ACTIVE_WORKSPACE_ID,
    workspaces: set.workspaces.map(
      (workspace: TilingWorkspace): TilingWorkspace =>
        workspace.layout == null ? workspace : { ...workspace, layout: breakTree(workspace.layout) },
    ),
  };
}

const LOAD_STATUS_LINES: Readonly<Record<PersistedTilingWorkspaceSetStatus, string>> = {
  absent: "Nothing is saved yet: the page shows its seed.",
  unreadable: "The saved layout could not be read: the page shows its seed.",
  outdated: "The saved layout is from an older version of this page: the page shows its seed.",
  sound: "The saved layout needed no repair.",
  repaired: "The saved layout was repaired:",
};

const REPAIR_LINES: Readonly<
  Record<TilingWorkspaceSetRepairReason, (detail: TilingWorkspaceSetRepairDetail, name: string) => string>
> = {
  "workspace-created": (_detail, name) => `The set had no workspace; ${name} was added.`,
  "workspace-dropped": () => "A workspace with a missing or repeated id was removed; its panes moved to the first workspace.",
  "workspace-renamed": (_detail, name) => `${name}: the saved name was not valid and was replaced.`,
  "tree-rebuilt": (_detail, name) => `${name}: the layout was not valid and was rebuilt from its panes.`,
  "leaf-rebound": (detail, name) => `${name}: pane "${detail.leafId ?? ""}" now uses the id tile "${detail.tileId ?? ""}" has elsewhere.`,
  "leaf-removed": (detail, name) => `${name}: a second pane for tile "${detail.tileId ?? ""}" was removed.`,
  "unknown-tile-pruned": (detail, name) => `${name}: tile "${detail.tileId ?? ""}" is not one of this page's tiles; its pane was removed.`,
  "orphan-seated": (detail, name) => `${name}: tile "${detail.tileId ?? ""}" was shown again.`,
  "geometry-repaired": (_detail, name) =>
    `${name}: split sizes were fitted to the default ${HOME_LAYOUT_FIT_SIZE.containerWidthPx} × ${HOME_LAYOUT_FIT_SIZE.containerHeightPx} size.`,
  "active-reset": (_detail, name) => `The active workspace no longer existed; ${name} is active.`,
};

/**
 * The page's sentences for what the library's load found: one line for the
 * status, then one per repair. Workspace names come from the loaded set, else
 * from `current`, else the id.
 */
export function describeHomeWorkspaceLoad(
  loaded: PersistedTilingWorkspaceSetLoad,
  current: TilingWorkspaceSet,
): ReadonlyArray<string> {
  const nameOf = (workspaceId: string): string =>
    loaded.set.workspaces.find((workspace: TilingWorkspace): boolean => workspace.id === workspaceId)?.name ??
    current.workspaces.find((workspace: TilingWorkspace): boolean => workspace.id === workspaceId)?.name ??
    workspaceId;
  return [
    LOAD_STATUS_LINES[loaded.status],
    ...loaded.details.map((detail: TilingWorkspaceSetRepairDetail): string =>
      REPAIR_LINES[detail.reason](detail, nameOf(detail.workspaceId)),
    ),
  ];
}

export function readHomeLayoutSnapshot(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.sessionStorage.getItem(HOME_LAYOUT_SNAPSHOT_KEY);
  } catch {
    return null;
  }
}

export function writeHomeLayoutSnapshot(raw: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(HOME_LAYOUT_SNAPSHOT_KEY, raw);
  } catch {
    // Private-mode storage: the in-memory Restore flag still shows the button.
  }
}

export function clearHomeLayoutSnapshot(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.removeItem(HOME_LAYOUT_SNAPSHOT_KEY);
  } catch {
    // The button hides from React state even if the key remains.
  }
}

function commandStep(
  label: string,
  commands: ReadonlyArray<TilingCommand>,
): HomeScenarioStep {
  return {
    label,
    run: (host: ScenarioHost): ReadonlyArray<string> => {
      for (const command of commands) {
        host.dispatch(command);
      }
      return [];
    },
  };
}

const CORRUPT_HEAL: HomeScenario = {
  id: "corrupt-heal",
  title: "Corrupt and heal",
  description:
    "Snapshot the persisted layout, write a broken blob, then load it through the same heal path as boot.",
  finalLine: "Healed layout applied. Restore puts the snapshot back.",
  steps: [
    {
      label: "snapshot persisted layout",
      run: (host: ScenarioHost): ReadonlyArray<string> => {
        host.holdSnapshot();
        return [];
      },
    },
    {
      label: "write broken layout",
      run: (host: ScenarioHost): ReadonlyArray<string> => {
        host.writeBrokenLayout();
        return [];
      },
    },
    {
      label: "load and heal",
      run: (host: ScenarioHost): ReadonlyArray<string> => host.loadAndHeal(),
    },
  ],
};

const SPLIT_GROUP: HomeScenario = {
  id: "split-group",
  title: "Split and group",
  description:
    "Eject Proof and Scenarios from the hero group into their own panes, group the two, cycle the group tab, then ungroup.",
  finalLine: "Group created, cycled, and ungrouped.",
  needsGrouping: true,
  steps: [
    commandStep("eject proof", [
      { kind: "focus-pane", leafId: "intro" },
      {
        kind: "remove-from-group",
        groupId: HOME_HERO_GROUP_ID,
        memberId: "proof",
      },
    ]),
    commandStep("eject scenarios", [
      {
        kind: "remove-from-group",
        groupId: HOME_HERO_GROUP_ID,
        memberId: "scenarios",
      },
    ]),
    commandStep("group panes", [
      { kind: "focus-pane", leafId: "proof" },
      {
        kind: "group-leaves",
        leafIds: ["proof", "scenarios"],
        hostLeafId: "proof",
      },
    ]),
    commandStep("cycle group tab", [
      { kind: "focus-pane", leafId: "proof" },
      {
        kind: "group-tab-cycle",
        groupId: "group-proof",
        direction: "next",
      },
    ]),
    commandStep("ungroup", [
      { kind: "focus-pane", leafId: "proof" },
      { kind: "ungroup", groupId: "group-proof" },
    ]),
  ],
};

const KEYBOARD_TOUR: HomeScenario = {
  id: "keyboard-tour",
  title: "Keyboard tour",
  description:
    "Dispatch the default chords Alt+G, Alt+], Alt+[, workspace next, workspace previous, then reset-workspace.",
  finalLine: "Chords dispatched. Active workspace layout is the seed.",
  descriptionWithoutGrouping:
    "Dispatch the default chords Alt+], Alt+[, workspace next, workspace previous, then reset-workspace.",
  steps: [
    { ...commandStep("Alt+G", [{ kind: "toggle-group" }]), needsGrouping: true },
    commandStep("Alt+]", [{ kind: "focus-cycle", direction: "next" }]),
    commandStep("Alt+[", [{ kind: "focus-cycle", direction: "previous" }]),
    commandStep("Alt+ArrowRight", [
      { kind: "cycle-workspace", direction: "next" },
    ]),
    commandStep("Alt+ArrowLeft", [
      { kind: "cycle-workspace", direction: "previous" },
    ]),
    commandStep("reset-workspace", [{ kind: "reset-workspace" }]),
  ],
};

const RESET_ALL: HomeScenario = {
  id: "reset-all",
  title: "Reset all",
  description: "Replace every workspace from the seed.",
  finalLine: "All workspaces replaced from the seed.",
  steps: [
    {
      label: "reset all",
      run: (host: ScenarioHost): ReadonlyArray<string> => {
        host.resetAll();
        return [];
      },
    },
  ],
};

export const HOME_SCENARIOS: ReadonlyArray<HomeScenario> = [
  CORRUPT_HEAL,
  SPLIT_GROUP,
  KEYBOARD_TOUR,
  RESET_ALL,
];

/**
 * The scenarios a host can run: where grouping is off (phones, the Phone view) the grouping
 * scenario isn't offered, and grouping steps are left out of the others (so a
 * run never reports a group it couldn't make).
 */
export function homeScenariosFor(groupingEnabled: boolean): ReadonlyArray<HomeScenario> {
  if (groupingEnabled) {
    return HOME_SCENARIOS;
  }
  return HOME_SCENARIOS.filter((scenario: HomeScenario): boolean => scenario.needsGrouping !== true).map(
    (scenario: HomeScenario): HomeScenario =>
      scenario.steps.some((step: HomeScenarioStep): boolean => step.needsGrouping === true)
        ? {
            ...scenario,
            description: scenario.descriptionWithoutGrouping ?? scenario.description,
            steps: scenario.steps.filter((step: HomeScenarioStep): boolean => step.needsGrouping !== true),
          }
        : scenario,
  );
}

export function homeScenarioById(id: HomeScenarioId): HomeScenario {
  const found: HomeScenario | undefined = HOME_SCENARIOS.find(
    (scenario: HomeScenario): boolean => scenario.id === id,
  );
  if (found == null) {
    throw new Error(`home scenario: missing id ${id}`);
  }
  return found;
}

export function scenarioRunDisabled(
  id: HomeScenarioId,
  atDefaults: boolean,
  running: boolean,
): boolean {
  if (running) {
    return true;
  }
  return id === "reset-all" && atDefaults;
}

function abortError(): Error {
  return new Error("scenario aborted");
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject): void => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const timer: ReturnType<typeof setTimeout> = setTimeout((): void => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort);
  });
}

export function scenarioStepDelayMs(): number {
  if (typeof window === "undefined") {
    return SCENARIO_STEP_MS;
  }
  const reduce: boolean = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  return reduce ? 0 : SCENARIO_STEP_MS;
}

/** The last line of a grouping scenario that the Phone view stopped. */
export const GROUPING_STOPPED_LINE: string = "Stopped: panes don't group in the phone layout.";

export async function runHomeScenario(
  scenario: HomeScenario,
  host: ScenarioHost,
  options: HomeScenarioRunOptions,
): Promise<void> {
  const count: number = scenario.steps.length;
  for (let index: number = 0; index < count; index += 1) {
    if (options.signal.aborted) {
      return;
    }
    if (scenario.needsGrouping === true && !options.canGroup()) {
      options.onFinal(GROUPING_STOPPED_LINE);
      return;
    }
    const step: HomeScenarioStep = scenario.steps[index];
    options.onStep(`${index + 1}/${count} ${step.label}`);
    const details: ReadonlyArray<string> = step.run(host);
    for (const detail of details) {
      options.onDetail(detail);
    }
    if (index < count - 1) {
      await sleep(options.stepMs, options.signal);
    }
  }
  if (options.signal.aborted) {
    return;
  }
  options.onFinal(scenario.finalLine);
}
