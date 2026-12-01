import {
  DEFAULT_TILING_LAYOUT_CONFIG,
  TILING_DASHBOARD_PRESET,
  TilingRenderer,
  WORKSPACE_KEY_BINDINGS,
  useTilingWorkspaceSetController,
  useTilingWorkspaceTabs,
  type TilingInteractionCapabilities,
  type TilingLayoutConfig,
  type TilingWorkspaceSet,
} from "@n-uf/hypr-tiling";
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { DashboardDataProvider } from "./dashboard-data";
import { DEFAULT_WORKSPACES, LAYOUT_STORAGE_KEY, TILE_IDS } from "./layout";
import { ColorSchemeSwitch, useColorScheme } from "./lib/color-scheme";
import { createPersistedWorkspaceSet } from "./lib/persist";
import { appTabStripTheme, appTilingTheme } from "./lib/tiling-theme";
import { tiles } from "./tiles";

const SCHEME_KEY = "dashboard-template.scheme";
const LOCK_KEY = "dashboard-template.locked";

const persisted = createPersistedWorkspaceSet({
  storageKey: LAYOUT_STORAGE_KEY,
  defaults: DEFAULT_WORKSPACES,
  expectedTileIds: TILE_IDS,
});

const config: TilingLayoutConfig = { ...DEFAULT_TILING_LAYOUT_CONFIG, gapPx: 10, minPaneSizePx: 110 };

// What the user can do: drag a header to move a pane, drag a divider to resize,
// maximize, and group panes behind tabs (Alt+click headers, then Group).
// Alt+1..9 jumps to a workspace, Alt+arrows cycle through them, and
// Alt+Shift+arrows send the focused pane to the previous or next workspace.
const OPEN: TilingInteractionCapabilities = {
  keyBindings: { bindings: [...WORKSPACE_KEY_BINDINGS] },
  workspaces: { followMovedLeaf: true, switch: { transition: "fade" } },
  // The per-pane size and nudge buttons are for tools; a dashboard header keeps maximize.
  paneTitleBarControls: { sizing: false, acquireSpace: false, collapse: false },
  // The strip that lists every pane only shows while one pane is maximized.
  paneSwitching: { showTabStrip: "maximized", tabStrip: { theme: appTabStripTheme } },
  grouping: { groupTabStrip: { theme: appTabStripTheme } },
};

// The library's dashboard preset on top: panes can no longer be moved, grouped or
// maximized, and only the vertical axis resizes. Workspaces still switch, but the
// Alt+Shift+arrow chords that send a pane to another workspace are dropped: the
// preset does not gate them.
const LOCKED: TilingInteractionCapabilities = {
  ...OPEN,
  ...TILING_DASHBOARD_PRESET,
  grouping: false,
  keyBindings: { bindings: WORKSPACE_KEY_BINDINGS.filter((binding) => binding.command.kind !== "move-leaf-to-workspace") },
};

function readLocked(): boolean {
  try {
    return window.localStorage.getItem(LOCK_KEY) === "1";
  } catch {
    return false;
  }
}

function ToolbarButton({
  onClick,
  pressed,
  disabled,
  children,
}: {
  readonly onClick: () => void;
  readonly pressed?: boolean;
  readonly disabled?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      disabled={disabled}
      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-panel px-2.5 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:text-fg focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-45 disabled:hover:border-line disabled:hover:text-muted aria-pressed:border-accent/50 aria-pressed:bg-accent/10 aria-pressed:text-fg"
    >
      {children}
    </button>
  );
}

export function App(): ReactElement {
  const [scheme, setScheme] = useColorScheme(SCHEME_KEY);
  const [live, setLive] = useState(true);
  const [locked, setLocked] = useState(readLocked);
  const [saved, setSaved] = useState<TilingWorkspaceSet>(() => persisted.load());

  // The controller holds the set while the user drags, saves it a moment after
  // the last change, and knows how to reset it to the default.
  const workspaces = useTilingWorkspaceSetController({
    value: saved,
    defaults: DEFAULT_WORKSPACES,
    onCommit: (next) => {
      setSaved(next);
      persisted.save(next);
    },
    mintWorkspaceId: () => crypto.randomUUID(),
    nextWorkspaceName: (existing) => `Workspace ${existing.length + 1}`,
  });
  const tabs = useTilingWorkspaceTabs({
    workspaces: workspaces.set,
    onWorkspacesChange: workspaces.onWorkspacesChange,
    theme: appTilingTheme,
  });

  // Save a layout change still waiting for its moment when the page closes.
  const { flush } = workspaces;
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
    };
  }, [flush]);

  const toggleLocked = (): void => {
    const next = !locked;
    setLocked(next);
    try {
      window.localStorage.setItem(LOCK_KEY, next ? "1" : "0");
    } catch {
      // Storage is blocked: the lock lasts until the page closes.
    }
  };

  return (
    <DashboardDataProvider live={live}>
      <div className="flex h-dvh min-h-0 flex-col bg-canvas text-fg">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pb-2 pt-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-accent/15 text-accent" aria-hidden="true">
              <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                <rect x="2.5" y="2.5" width="6.5" height="15" rx="1.5" />
                <rect x="11" y="2.5" width="6.5" height="6.5" rx="1.5" />
                <rect x="11" y="11" width="6.5" height="6.5" rx="1.5" />
              </svg>
            </span>
            <div className="leading-tight">
              <h1 className="text-sm font-semibold">Meridian dashboard</h1>
              <p className="text-[11px] text-muted">Simulated data: every number and name here is made up</p>
            </div>
          </div>

          <div {...tabs.tablistProps} aria-label="Workspaces">
            {tabs.tabs.map((tab, i) => (
              <button key={tab.workspace.id} {...tab.tabProps} title={`${tab.workspace.name} (Alt+${i + 1})`}>
                {tab.workspace.name}
              </button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-2">
            <ToolbarButton
              pressed={live}
              onClick={() => {
                setLive(!live);
              }}
            >
              <span className={`h-2 w-2 rounded-full ${live ? "bg-good" : "bg-line-strong"}`} aria-hidden="true" />
              {live ? "Live" : "Paused"}
            </ToolbarButton>
            <ToolbarButton pressed={locked} onClick={toggleLocked}>
              {locked ? "Layout locked" : "Lock layout"}
            </ToolbarButton>
            <ToolbarButton
              disabled={workspaces.atDefaults}
              onClick={() => {
                workspaces.reset("all");
              }}
            >
              Reset layout
            </ToolbarButton>
            <ColorSchemeSwitch scheme={scheme} onChange={setScheme} />
          </div>
        </header>

        <main {...tabs.panelProps(workspaces.set.activeId)} className="min-h-0 flex-1 px-4 pb-4">
          <TilingRenderer
            workspaces={workspaces.set}
            onWorkspacesChange={workspaces.onWorkspacesChange}
            workspaceDefaults={DEFAULT_WORKSPACES}
            tiles={tiles}
            config={config}
            theme={appTilingTheme}
            paneIdentity="stable"
            interaction={locked ? LOCKED : OPEN}
            {...tabs.rendererProps}
          />
        </main>
      </div>
    </DashboardDataProvider>
  );
}
