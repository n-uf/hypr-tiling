import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  TilingRenderer,
  type TilingLayoutConfig,
  type TilingLayoutNode,
  type TilingTile,
} from "@n-uf/hypr-tiling";
import { resolveFoldPlan, resolveLayoutGeometry, type TilingRect } from "@n-uf/hypr-tiling/engine";
import { resolveTilingTheme, type TilingTheme } from "@n-uf/hypr-tiling/themes";
import ledgerCss from "./host-ledger.css?raw";
import tailwind3Css from "./host-tw3.css?raw";
import tailwind4Css from "./host-tw4.css?raw";

/**
 * Dev-only page for scripts/structural-css-spec.mjs (see structural-css-spec.html).
 * Query parameters:
 *   - `tailwind=0|1` (default 0): whether to load Tailwind (`../index.css`)
 *   - `scene=nested|fold|maximized|override` (default `nested`)
 *   - `hostCss=ledger|tw4|tw4-cors|tw3|tw3-cors`: a host's `<link rel="stylesheet">`, loaded before the renderer mounts.
 *     The `-cors` ones come from another origin that sends no CORS headers (the script answers for it), so the page
 *     can't read their rules; `tw3-cors` also states its layer order inline, as the package's README says.
 */

const OTHER_ORIGIN = "https://cdn.example.invalid";
const HOST_CSS: Readonly<Record<string, { readonly css?: string; readonly href?: string; readonly inline?: string }>> = {
  ledger: { css: ledgerCss },
  tw4: { css: tailwind4Css },
  "tw4-cors": { href: `${OTHER_ORIGIN}/host-tw4.css` },
  tw3: { css: tailwind3Css },
  "tw3-cors": { href: `${OTHER_ORIGIN}/host-tw3.css`, inline: "@layer reset, base;" },
};

interface StructureSpecState {
  ready: boolean;
  tailwindLoaded: boolean;
  scene: string;
  stage: { readonly width: number; readonly height: number };
  stripHeightPx: number;
  gutterPx: number;
  expectedLeaves: Record<string, TilingRect>;
  expectedGroupSlot: TilingRect | null;
  expectedFold: {
    readonly openLeaves: Record<string, TilingRect>;
    readonly rails: ReadonlyArray<{ readonly splitId: string; readonly rect: TilingRect }>;
    readonly folds: ReadonlyArray<{
      readonly splitId: string;
      readonly spineRect: TilingRect;
      readonly leafIds: ReadonlyArray<string>;
    }>;
  } | null;
}

declare global {
  interface Window {
    __structureSpec: StructureSpecState;
  }
}

const STAGE_WIDE = { width: 960, height: 600 } as const;
const STAGE_FOLD = { width: 420, height: 500 } as const;
const GROUP_STRIP_HEIGHT_PX = 32;

const NESTED_CONFIG: TilingLayoutConfig = {
  gapPx: 8,
  handleSizePx: 6,
  minPaneSizePx: 120,
};

const FOLD_CONFIG: TilingLayoutConfig = {
  gapPx: 6,
  handleSizePx: 6,
  minPaneSizePx: 120,
  fold: { minPanePx: 260, spineSizePx: 24 },
};

const NESTED_LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.45,
  first: {
    kind: "split",
    id: "left-col",
    axis: "vertical",
    ratio: 0.5,
    first: { kind: "leaf", id: "leaf-a", tileId: "a" },
    second: { kind: "leaf", id: "leaf-b", tileId: "b" },
  },
  second: {
    kind: "group",
    id: "grp-1",
    activeMemberId: "leaf-c",
    members: [
      { kind: "leaf", id: "leaf-c", tileId: "c" },
      { kind: "leaf", id: "leaf-d", tileId: "d" },
    ],
  },
};

const FOLD_LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "fold-root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "leaf", id: "leaf-a", tileId: "a" },
  second: {
    kind: "split",
    id: "fold-right",
    axis: "vertical",
    ratio: 0.5,
    first: { kind: "leaf", id: "leaf-b", tileId: "b" },
    second: { kind: "leaf", id: "leaf-c", tileId: "c" },
  },
};

const TILES: ReadonlyArray<TilingTile> = [
  { id: "a", title: "Alpha", rows: ["alpha body"] },
  { id: "b", title: "Beta", rows: ["beta body"] },
  { id: "c", title: "Gamma", rows: ["gamma body"] },
  { id: "d", title: "Delta", rows: ["delta body"] },
];

const params = new URLSearchParams(window.location.search);
const loadTailwind: boolean = params.get("tailwind") === "1";
const scene: string = params.get("scene") ?? "nested";
const hostCss: string | null = params.get("hostCss");

/** A theme whose looks are the classes of `host-ledger.css`. */
const LEDGER_THEME: TilingTheme = {
  ...resolveTilingTheme("clean-flat"),
  id: "ledger",
  root: { container: "lu-t-root", viewport: "lu-t-viewport" },
  paneShell: { ...resolveTilingTheme("clean-flat").paneShell, surface: "lu-t-pane lu-t-bare" },
  fold: { spine: "lu-t-surf" },
};

/** Puts the host's sheet on the page, and waits until its rules apply. */
async function loadHostCss(name: string): Promise<void> {
  const host = HOST_CSS[name];
  if (host == null) throw new Error(`structural-css-spec: no host style sheet "${name}"`);
  if (host.inline != null) {
    const order: HTMLStyleElement = document.createElement("style");
    order.textContent = host.inline;
    document.head.append(order);
  }
  const link: HTMLLinkElement = document.createElement("link");
  link.rel = "stylesheet";
  link.setAttribute("data-spec-host-css", name);
  link.href = host.href ?? URL.createObjectURL(new Blob([host.css ?? ""], { type: "text/css" }));
  const loaded = new Promise<void>((resolve, reject): void => {
    link.onload = (): void => resolve();
    link.onerror = (): void => reject(new Error(`structural-css-spec: "${name}" did not load`));
  });
  document.head.append(link);
  await loaded;
}

function rootClassName(): string | undefined {
  if (scene !== "override") return undefined;
  return hostCss?.startsWith("tw4") === true ? "tw4-h-320" : "h-[320px]";
}

function computeExpected(): Omit<StructureSpecState, "ready" | "tailwindLoaded"> {
  if (scene === "fold") {
    const plan = resolveFoldPlan(
      FOLD_LAYOUT,
      { x: 0, y: 0, width: STAGE_FOLD.width, height: STAGE_FOLD.height },
      FOLD_CONFIG,
      "leaf-a",
    );
    const openLeaves: Record<string, TilingRect> = {};
    for (const [leafId, rect] of plan.leaves) {
      openLeaves[leafId] = rect;
    }
    const rails: Array<{ splitId: string; rect: TilingRect }> = [];
    const folds: Array<{ splitId: string; spineRect: TilingRect; leafIds: ReadonlyArray<string> }> = [];
    for (const fold of plan.folds) {
      if (fold.railSplitId === fold.splitId) {
        rails.push({ splitId: fold.splitId, rect: fold.railRect });
      }
      folds.push({ splitId: fold.splitId, spineRect: fold.spineRect, leafIds: fold.leafIds });
    }
    return {
      scene,
      stage: STAGE_FOLD,
      stripHeightPx: GROUP_STRIP_HEIGHT_PX,
      gutterPx: FOLD_CONFIG.gapPx + FOLD_CONFIG.handleSizePx,
      expectedLeaves: openLeaves,
      expectedGroupSlot: null,
      expectedFold: { openLeaves, rails, folds },
    };
  }

  const geometry = resolveLayoutGeometry(
    NESTED_LAYOUT,
    { x: 0, y: 0, width: STAGE_WIDE.width, height: STAGE_WIDE.height },
    NESTED_CONFIG,
  );
  const expectedLeaves: Record<string, TilingRect> = {};
  for (const [leafId, rect] of geometry.leaves) {
    expectedLeaves[leafId] = rect;
  }
  return {
    scene,
    stage: STAGE_WIDE,
    stripHeightPx: GROUP_STRIP_HEIGHT_PX,
    gutterPx: NESTED_CONFIG.gapPx + NESTED_CONFIG.handleSizePx,
    expectedLeaves,
    expectedGroupSlot: expectedLeaves["leaf-c"] ?? null,
    expectedFold: null,
  };
}

function SceneApp({ tailwindLoaded }: { tailwindLoaded: boolean }): React.ReactElement {
  const [layout, setLayout] = React.useState<TilingLayoutNode>(
    scene === "fold" ? FOLD_LAYOUT : NESTED_LAYOUT,
  );
  const [focused, setFocused] = React.useState<string | null>("leaf-a");
  const [maximized, setMaximized] = React.useState<string | null>(
    scene === "maximized" ? "leaf-b" : null,
  );

  const stage = scene === "fold" ? STAGE_FOLD : STAGE_WIDE;
  const config = scene === "fold" ? FOLD_CONFIG : NESTED_CONFIG;
  const tiles = scene === "fold" ? TILES.slice(0, 3) : TILES;

  React.useEffect((): void => {
    window.__structureSpec = {
      ...computeExpected(),
      tailwindLoaded,
      ready: true,
    };
  }, [tailwindLoaded]);

  return (
    <div
      data-spec-stage=""
      style={{
        position: "relative",
        width: stage.width,
        height: stage.height,
        margin: 0,
        padding: 0,
      }}
    >
      <TilingRenderer
        layout={layout}
        tiles={tiles}
        config={config}
        themeId="clean-flat"
        theme={hostCss === "ledger" ? LEDGER_THEME : undefined}
        dragPreview="indicator"
        className={rootClassName()}
        focusedLeafId={focused}
        onFocusedLeafChange={setFocused}
        maximizedLeafId={maximized}
        onMaximizedLeafChange={setMaximized}
        onLayoutChange={setLayout}
        interaction={{
          rearrange: true,
          customCursor: true,
          maximize: { enable: true },
          grouping: {
            enable: true,
            groupTabStrip: {
              height: GROUP_STRIP_HEIGHT_PX,
              showEject: true,
              showUngroup: true,
            },
          },
          paneSwitching: {
            showTabStrip: false,
            showSwitcherOverlay: true,
          },
          paneTitleBarControls: {
            collapse: true,
            acquireSpace: true,
          },
        }}
      />
    </div>
  );
}

async function boot(): Promise<void> {
  if (loadTailwind) {
    await import("../index.css");
  }
  if (hostCss != null) {
    await loadHostCss(hostCss);
  }
  window.__structureSpec = {
    ...computeExpected(),
    tailwindLoaded: loadTailwind,
    ready: false,
  };
  createRoot(document.getElementById("root")!).render(<SceneApp tailwindLoaded={loadTailwind} />);
}

void boot();
