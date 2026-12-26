import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  TilingRenderer,
  type TilingLayoutConfig,
  type TilingLayoutNode,
  type TilingLeafNode,
  type TilingTile,
} from "@n-uf/hypr-tiling";
import { TILING_THEMES, type TilingThemeId } from "@n-uf/hypr-tiling/themes";
import "../index.css";

/**
 * Dev-only scene for scripts/fold-spine-touch-spec.mjs (see fold-spine-touch-spec.html): a seeded layout on a phone's
 * fold config, built-in tiles with their title-bar controls, tab groups with their strips. `?seed=<n>` picks the
 * layout. `window.__foldSpec` reports the focused pane and how many layout changes the host was told of, so a tap can
 * be read as "opened that pane" and "started no resize".
 *
 * scripts/fold-spine-contrast-spec.mjs reads the spines' labels on it: `?theme=<id>` picks a built-in theme, and
 * `?page=light` makes the page white with dark text (the page is dark with light text otherwise).
 */

interface FoldSpec {
  ready: boolean;
  focused: string | null;
  layoutChanges: number;
}

declare global {
  interface Window {
    __foldSpec: FoldSpec;
  }
}

const PHONE: TilingLayoutConfig = {
  gapPx: 2,
  minPaneSizePx: 120,
  handleSizePx: 2,
  fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 },
};

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tree(random: () => number, slots: number, ids: { leaf: number; split: number; group: number }): TilingLayoutNode {
  if (slots === 1) {
    if (random() < 0.3) {
      const members: TilingLeafNode[] = [0, 1].map((): TilingLeafNode => {
        const n: number = ids.leaf++;
        return { kind: "leaf", id: `L${n}`, tileId: `t${n}` };
      });
      return { kind: "group", id: `G${ids.group++}`, members, activeMemberId: members[0].id };
    }
    const n: number = ids.leaf++;
    return { kind: "leaf", id: `L${n}`, tileId: `t${n}` };
  }
  const first: number = 1 + Math.floor(random() * (slots - 1));
  return {
    kind: "split",
    id: `S${ids.split++}`,
    axis: random() < 0.5 ? "horizontal" : "vertical",
    ratio: [0.3, 0.5, 0.6][Math.floor(random() * 3)],
    first: tree(random, first, ids),
    second: tree(random, slots - first, ids),
  };
}

function tilesOf(node: TilingLayoutNode): TilingTile[] {
  if (node.kind === "leaf") return [{ id: node.tileId, title: `pane ${node.id}` }];
  if (node.kind === "group") return node.members.map((member: TilingLeafNode): TilingTile => ({ id: member.tileId, title: `tab ${member.id}` }));
  return [...tilesOf(node.first), ...tilesOf(node.second)];
}

const query: URLSearchParams = new URLSearchParams(window.location.search);
const themeId: TilingThemeId | undefined = (query.get("theme") as TilingThemeId | null) ?? undefined;
if (themeId != null && !TILING_THEMES.some((theme): boolean => theme.id === themeId)) throw new Error(`no built-in theme "${themeId}"`);
Object.assign(document.body.style, query.get("page") === "light" ? { backgroundColor: "#ffffff", color: "#1c1917" } : { color: "#e7e5e4" });

const seed: number = Number(query.get("seed") ?? "1");
const random = seeded(seed * 7919);
const INITIAL: TilingLayoutNode = tree(random, 3 + Math.floor(random() * 4), { leaf: 0, split: 0, group: 0 });
const TILES: ReadonlyArray<TilingTile> = tilesOf(INITIAL);

window.__foldSpec = { ready: false, focused: null, layoutChanges: 0 };

function Scene(): React.ReactElement {
  const [layout, setLayout] = React.useState<TilingLayoutNode>(INITIAL);
  const [focused, setFocused] = React.useState<string | null>(null);
  React.useEffect((): void => {
    window.__foldSpec.focused = focused;
    window.__foldSpec.ready = true;
  }, [focused]);
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <TilingRenderer
        layout={layout}
        tiles={TILES}
        config={PHONE}
        themeId={themeId}
        focusedLeafId={focused}
        onFocusedLeafChange={setFocused}
        onLayoutChange={(next: TilingLayoutNode): void => {
          window.__foldSpec.layoutChanges += 1;
          setLayout(next);
        }}
        interaction={{
          customCursor: false,
          paneTitleBarControls: { collapse: true, acquireSpace: true },
          maximize: { enable: true },
          paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
        }}
      />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Scene />);
