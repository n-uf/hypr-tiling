import type { ApiGroupId } from "./docs-pages";

// Which of the five API reference pages a public symbol sits on, by subject.
// The core names are listed; every other symbol is matched by name, the first
// rule that matches wins, and a symbol no rule names lands on the renderer page,
// so a new export always has a page (api-groups.test.ts checks the split).

const CORE_NAMES: ReadonlyArray<{ readonly group: ApiGroupId; readonly names: ReadonlyArray<string> }> = [
  {
    group: "renderer",
    names: ["TilingRenderer", "TilingRendererProps", "TilingRenderTileProps", "TilingTile", "TilingTileAccent"],
  },
  {
    group: "layout",
    names: [
      "TilingLayoutNode",
      "TilingLeafNode",
      "TilingSplitNode",
      "TilingGroupNode",
      "TilingLayoutConfig",
      "DEFAULT_TILING_LAYOUT_CONFIG",
      "queryTilingLayout()",
      "TilingLayoutQuery",
    ],
  },
  {
    group: "theming",
    names: [
      "TilingThemeProvider()",
      "TilingTheme",
      "useTilingTheme()",
      "TilingThemeId",
      "TILING_THEMES",
      "DEFAULT_TILING_THEME_ID",
      "resolveTilingTheme()",
    ],
  },
  { group: "interaction", names: ["TilingCommand", "TilingCommandHandle"] },
];

const NAME_RULES: ReadonlyArray<{ readonly group: ApiGroupId; readonly pattern: RegExp }> = [
  {
    group: "workspaces",
    pattern:
      /workspace|swipe|transition|unitprogress|foldpendingtrees|adoptincoming|classifyincoming|springload|spring_load|pagestage|linearview|keep_swipe/i,
  },
  {
    group: "theming",
    pattern: /theme|accent|focusoutline|resolvedragchrome|stylevariable/i,
  },
  {
    group: "interaction",
    pattern:
      /capabilit|preset|keymap|keybinding|keychord|commandenabled|commandgates|multiselect|jumpedpane|focusdirection|panecycle|drag_animation|draganimation/i,
  },
  {
    group: "layout",
    pattern:
      /persist|layoutstorage|removetile|revealtile|orphantile|layoutcontainersize|layouthealmode|layoutsequivalent|layoutequivalence|splitaxis|moveplacement|hidetile|layoutmode|controlledchangereason/i,
  },
];

/** The API page a symbol (by its reference name, `useTilingTheme()`) sits on. */
export function apiGroupOf(name: string): ApiGroupId {
  for (const core of CORE_NAMES) {
    if (core.names.includes(name)) {
      return core.group;
    }
  }
  for (const rule of NAME_RULES) {
    if (rule.pattern.test(name)) {
      return rule.group;
    }
  }
  return "renderer";
}
