import { SITE_ORIGIN } from "./content/constants";

// The /docs page registry: one entry per prerendered docs URL. It is the single
// source for the routes, the prerender, every docs <head>, the sidebar, the hub's
// cards, the sitemap, llms.txt, the content layer's link checks, and the map that
// forwards an old `/docs#anchor` (from the single-page docs) to its new page.
// Pure data with no React and no `?raw` import, so the content layer, the client
// router and the unit tests can all import it.

export type DocsPageKind =
  | "hub"
  | "guide"
  | "concepts"
  | "examples"
  | "changelog"
  | "api-index"
  | "api-group";

/** Which sidebar group a page sits in. */
export type DocsNavGroup = "start" | "guides" | "learn" | "reference";

/** A link from a docs page to a use-case or blog page about the same job. */
export interface DocsRelatedPage {
  readonly href: string;
  readonly label: string;
}

export interface DocsPageEntry {
  /** The page's path, no trailing slash (`/docs/quickstart`). */
  readonly path: string;
  readonly kind: DocsPageKind;
  /** The body to render: a guide's old anchor id, or an API group id. */
  readonly key: string;
  readonly navGroup: DocsNavGroup;
  /** Sidebar and breadcrumb label. */
  readonly navLabel: string;
  /** `<title>`: at most 60 characters. */
  readonly title: string;
  /** Meta description: 120 to 155 characters, one sentence. */
  readonly description: string;
  readonly h1: string;
  /** What the page covers, in full sentences, for llms.txt (the hub's cards show the description). */
  readonly summary: string;
  /** Ids of the old single-page /docs that this page took over. */
  readonly oldIds: ReadonlyArray<string>;
  /** Use-case or blog pages about the same job, linked from the page (each shown only while live). */
  readonly related?: ReadonlyArray<DocsRelatedPage>;
}

export const DOCS_HUB_PATH: string = "/docs";
/** The tab title of an unknown `/docs/<x>` (it answers 404 on the live host). */
export const DOCS_NOT_FOUND_TITLE: string = "Page not found - hypr-tiling docs";
export const DOCS_API_PATH: string = "/docs/api";

/** The five API reference pages, by subject. */
export type ApiGroupId = "renderer" | "layout" | "theming" | "interaction" | "workspaces";

export const API_GROUP_IDS: ReadonlyArray<ApiGroupId> = [
  "renderer",
  "layout",
  "theming",
  "interaction",
  "workspaces",
];

export function apiGroupPath(group: ApiGroupId): string {
  return `${DOCS_API_PATH}/${group}`;
}

const DASHBOARD_USE_CASE: DocsRelatedPage = {
  href: "/use-cases/react-drag-and-drop-dashboard",
  label: "React drag and drop dashboard",
};
const DOCKABLE_USE_CASE: DocsRelatedPage = {
  href: "/use-cases/react-dockable-panels",
  label: "React dockable panels",
};
const SPLIT_PANES_USE_CASE: DocsRelatedPage = {
  href: "/use-cases/react-resizable-split-panes",
  label: "React resizable split panes",
};

function guide(
  slug: string,
  oldId: string,
  fields: Omit<DocsPageEntry, "path" | "kind" | "key" | "navGroup" | "oldIds">,
): DocsPageEntry {
  return {
    path: `/docs/${slug}`,
    kind: "guide",
    key: oldId,
    navGroup: "guides",
    oldIds: [oldId],
    ...fields,
  };
}

function apiGroup(
  group: ApiGroupId,
  oldIds: ReadonlyArray<string>,
  fields: Omit<DocsPageEntry, "path" | "kind" | "key" | "navGroup" | "oldIds">,
): DocsPageEntry {
  return {
    path: apiGroupPath(group),
    kind: "api-group",
    key: group,
    navGroup: "reference",
    oldIds,
    ...fields,
  };
}

/** Every docs page, in reading order (the sidebar's order and the guides' prev/next). */
export const DOCS_PAGES: ReadonlyArray<DocsPageEntry> = [
  {
    path: DOCS_HUB_PATH,
    kind: "hub",
    key: "hub",
    navGroup: "start",
    navLabel: "Overview",
    title: "hypr-tiling documentation: React tiling layout guides",
    description:
      "hypr-tiling documentation: a quickstart, step-by-step guides for a React tiling layout, the concepts, runnable examples, the changelog and the API.",
    h1: "hypr-tiling documentation",
    summary:
      "Every page of the hypr-tiling docs: the quickstart, the how-to guides, the concepts, runnable examples, the changelog and the API reference.",
    oldIds: ["overview", "howto"],
  },
  {
    path: "/docs/quickstart",
    kind: "guide",
    key: "quickstart",
    navGroup: "start",
    navLabel: "Quickstart",
    title: "Quickstart: a React tiling layout in one paste",
    description:
      "Install hypr-tiling and render a controlled TilingRenderer: a working React tiling layout in minutes. Layout needs no Tailwind; the default theme does.",
    h1: "Render a tiling layout in React in one paste",
    summary:
      "The golden path in numbered, runnable steps: pnpm add @n-uf/hypr-tiling react react-dom, let Tailwind scan the package dist for the built-in themes, then render a minimal controlled TilingRenderer with a layout config and a renderTile callback — a working, resizable tiling layout in about 30 seconds.",
    oldIds: ["quickstart"],
  },
  guide("initial-layout", "howto-initial-layout", {
    navLabel: "Define the initial layout",
    title: "Define a React tiling layout tree: leaf, split, group",
    description:
      "Build the starting layout of a React tiling layout as a plain, serialisable tree of leaf, split and group nodes that you own in state and can save as JSON.",
    h1: "Define the initial layout",
    summary:
      "Build the starting layout as a plain, serialisable tree of leaf, split, and group nodes (TilingLayoutNode) that you own in state: a leaf holds one tile, a split divides space along an axis by a ratio, a group stacks leaves behind a tab strip.",
    related: [SPLIT_PANES_USE_CASE],
  }),
  guide("render-pane-content", "howto-render-tile", {
    navLabel: "Render your own content in a pane",
    title: "Render your own content in a React tiling pane",
    description:
      "Paint each pane of a React tiling layout with a renderTile callback, while the renderer keeps owning layout, resize, drag and focus.",
    h1: "Render your own content in a pane",
    summary:
      "Pass a renderTile callback (TilingRenderTileProps) to paint each pane's body and chrome. Root the pane on TilingPaneRoot (or any element with data-leaf-id) and forward onFocus / onHandlePointerDown / onPointerMove so drag, focus, and resize keep working while you own the visuals; in development the renderer warns once for a pane whose root it can't find.",
  }),
  guide("custom-pane-chrome", "howto-custom-chrome", {
    navLabel: "Render your own pane frame & header",
    title: "Custom pane frame and header for a React tiling layout",
    description:
      "Own the whole pane in a React tiling layout: draw your own frame, header and buttons with renderTile and keep drag, maximize and grouping.",
    h1: "Render your own pane frame and header",
    summary:
      "renderTile is a FULL-PANE render prop, not a content slot — it returns the whole pane (frame + header + body) and receives every handle and state flag, so you can own the ENTIRE pane look-and-feel. Take the easy path with the optional helper primitives (TilingPaneRoot, TilingDragHandle, TilingPaneAction, TilingPaneBody), which encode the wiring rules so they can't be gotten wrong, or wire the raw DOM by hand: root on any element with data-leaf-id; wire onHandlePointerDown on your header (drag), onToggleMaximize, onFocus, and onToggleMultiSelect + onGroupMultiSelection + onClearMultiSelection (title-bar group icon, Alt/Opt+click, or drag a header onto a title bar via groupDropTargetRef); style from isFocused / isMaximized / isDragSource and compose with theme tokens from useTilingTheme (resolveAccentText, resolveFocusFrame). Render the body only when paneBodyRenderMode is render-content. A dragged pane is your own pane, lifted and held under the pointer (isDragSource is true), so it keeps its look and state through the drag.",
  }),
  guide("theming", "howto-theming", {
    navLabel: "Theme & color panes",
    title: "Theme and color panes in a React tiling layout",
    description:
      "Restyle a React tiling layout with a built-in theme through themeId, give one pane its own accent, and read the theme with useTilingTheme.",
    h1: "Theme and color panes",
    summary:
      "Pick a built-in theme with the themeId prop (live switching, no remount), give a pane its own accent via tile.accent, or wrap a subtree in TilingThemeProvider and read the active TilingTheme with useTilingTheme. resolveTilingTheme maps an id to its token object. Host CSS variables / scoped dark must pass overlayPortalContainer (default document.body) so the drag cursor inherits them.",
  }),
  guide("custom-theme", "howto-custom-theme", {
    navLabel: "Give the renderer your own look",
    title: "Give a React tiling layout your own theme",
    description:
      "Restyle panes, headers, dividers and tab strips of a React tiling layout with your own TilingTheme, a tab-strip theme and typed CSS custom properties.",
    h1: "Give the renderer your own look",
    summary:
      "Your own look through the renderer's three styling channels: a TilingTheme made by spreading a built-in one (resolveTilingTheme) and replacing its Tailwind class strings for panes, headers, dividers and focus; a TilingGroupTabStripTheme with CSS values for the group and pane tab strips; and tilingStyleVariables for the CSS custom properties of the swap mark and the workspace swipe's band, name pill and card.",
  }),
  guide("styling-contract", "howto-styling-contract", {
    navLabel: "Colour what the library draws",
    title: "CSS variables for the swap mark and swipe cues",
    description:
      "Every CSS custom property hypr-tiling reads for what it draws on its own, the swap mark and the swipe's band, pill and card, and how to set them.",
    h1: "Colour what the library draws on its own",
    summary:
      "The swap mark and the workspace swipe's band, name pill and card take their look from CSS custom properties, written with tilingStyleVariables: --hpt-swap-color, --hpt-swipe-gap-color, seven --hpt-swipe-chip-* properties for the pill and two --hpt-swipe-card-* properties for the card. The table gives each one's field, what draws with it, when it shows and its default. The library writes --hpt-group-tab-*, --hpt-tab-strip-nested and --hpt-divider-hit-extend itself; set the strip theme instead.",
  }),
  guide("interaction-capabilities", "howto-capabilities", {
    navLabel: "Choose which interactions are allowed",
    title: "Turn pane drag, resize and keyboard actions on or off",
    description:
      "Every interaction of a React tiling layout is on by default: narrow drag, resize, keyboard, grouping and maximize through one interaction prop or a preset.",
    h1: "Choose which interactions are allowed",
    summary:
      "Every interaction (drag, resize, keyboard, grouping, maximize) is on by default. Narrow behavior through the single interaction prop (TilingInteractionCapabilities): pass a partial, or start from a preset like TILING_DASHBOARD_PRESET and override. resolveInteractionCapabilities gives you the fully-resolved shape.",
    related: [DASHBOARD_USE_CASE],
  }),
  guide("save-restore-layout", "howto-save-restore", {
    navLabel: "Save & restore a layout",
    title: "Save and restore a React tiling layout",
    description:
      "Save a React tiling layout to localStorage or your own store with createPersistedTilingLayout, load it on mount, and repair a tree that no longer fits.",
    h1: "Save and restore a layout",
    summary:
      "The layout is plain JSON you own. createPersistedTilingLayout saves it to localStorage (or any key/value store) from onLayoutChange and loads it on mount, and it repairs a saved tree that no longer fits your tiles (a tile added or removed since it was saved) through assertLayoutIntegrity and repairLayout, falling back to your default when it can't. Writing the JSON yourself works too; then repair it on load the same way.",
    related: [DASHBOARD_USE_CASE],
  }),
  guide("save-restore-workspaces", "howto-save-restore-set", {
    navLabel: "Save & restore a workspace set",
    title: "Save and restore a workspace set in React",
    description:
      "Persist several workspaces of a React tiling layout with createPersistedTilingWorkspaceSet, and repair a saved set that no longer matches your tiles.",
    h1: "Save and restore a workspace set",
    summary:
      "createPersistedTilingWorkspaceSet saves a whole workspace set under your key and version. load() never throws or writes: it returns the saved set, repaired when needed with the reasons, or your defaults when nothing usable is saved. commit() saves each set the controller commits, and the controller saves the last edit when the page is hidden.",
  }),
  guide("workspaces", "howto-workspaces", {
    navLabel: "Run multiple workspaces",
    title: "Run multiple workspaces over one tile pool in React",
    description:
      "Switch between several layouts that share one pool of tiles, like a tiling window manager: workspace tabs, key bindings, swipes and transitions in React.",
    h1: "Run multiple workspaces over one tile pool",
    summary:
      "Swap layout + onLayoutChange for workspaces + onWorkspacesChange (TilingWorkspaceSet): one active tree at a time, the whole tile pool in tiles, useTilingWorkspaceTabs for tablist semantics and tab drop targets, optional WORKSPACE_KEY_BINDINGS, interaction.workspaces for swipe / slide transition / swipe cues / springLoad, and useTilingWorkspaceSetController when the set is persisted with debounced tree commits.",
  }),
  guide("commands", "howto-commands", {
    navLabel: "Trigger actions from your own buttons",
    title: "Trigger tiling layout actions from your own buttons",
    description:
      "Drive a React tiling layout from your own toolbar or menu: take the TilingCommandHandle with a ref and dispatch commands to split, group or maximize.",
    h1: "Trigger actions from your own buttons",
    summary:
      "Take the renderer's imperative TilingCommandHandle with a ref and dispatch typed TilingCommand values (set-split-ratio, group-leaves, toggle-maximize, …) from your own toolbar or menu — the same command set the keyboard and drag layers use. A command on a disabled capability is a safe no-op.",
    related: [DOCKABLE_USE_CASE],
  }),
  guide("command-bar-shortcuts", "howto-command-bar", {
    navLabel: "Build a command bar / shortcuts",
    title: "Build a command bar and keyboard shortcuts for panes",
    description:
      "Build a command bar or key bindings for a React tiling layout that show and fire only when the command can run, with the handle's canRun.",
    h1: "Build a command bar or keyboard shortcuts",
    summary:
      "ADVANCED. Build your own command bar or key bindings: the handle's canRun(command) is true exactly when dispatch(command) would change something now (the same router, so capabilities and the layout's state both count). Re-read it with useSyncExternalStore(handle.subscribe, handle.version) to disable dead controls, and preventDefault a key only when canRun says so.",
  }),
  guide("group-split-maximize", "howto-group-split-maximize", {
    navLabel: "Group, split & maximize panes",
    title: "Group, split and maximize panes in a React layout",
    description:
      "Fold panes into a tabbed group, split space and maximize a pane in a React tiling layout, with the built-in gestures or from your own code.",
    h1: "Group, split and maximize panes",
    summary:
      "Grouping (title-bar group icon, Alt/Opt+click, Alt/Opt+G, or drag a header onto a title bar), splitting (drag a header), and maximizing (Alt+Enter) are built-in, and you can also drive them from code: dispatch group-leaves to fold leaves into a tabbed group, insert-adjacent to split, and toggle-maximize to maximize/restore a leaf. isMultiSelectModifierActive detects the platform multi-select modifier for your own affordances.",
    related: [DOCKABLE_USE_CASE],
  }),
  guide("drag-look", "howto-drag-look", {
    navLabel: "Choose how a drag looks",
    title: "Choose how a dragged pane looks in a React layout",
    description:
      "Pick how a React tiling layout shows where a dragged pane will land, snap or indicator, and how the held pane looks under the pointer.",
    h1: "Choose how a drag looks",
    summary:
      "dragPreview picks where the layout shows a drop: snap moves the other panes aside as you drag, indicator draws a box where the pane will land. heldLook picks how the pane under the pointer looks (auto, title-bar, thumbnail, fade or none). heldLookForPreview gives the look a preview can show: fade falls back to auto under snap.",
  }),
  guide("phone-screens", "howto-phone", {
    navLabel: "Fit a phone screen",
    title: "Fit a React tiling layout on a phone screen",
    description:
      "Keep one React tiling layout at every width: with config.fold, panes that don't fit a narrow screen fold to thin spines that open with a tap or a swipe.",
    h1: "Fit a phone screen",
    summary:
      "config.fold makes one layout work at every width: a split that can't give both sides minPanePx folds, the focused side stays open and the other becomes a spine of spineSizePx on its edge, which a tap or a finger's swipe opens. Folds come from the container size and the panes focused most recently, and are never stored; spineSegments \"scroll\" keeps each spine segment at least spineSegmentMinPx long and lets a long rail scroll. During a drag, holding the pane on a spine for half a second opens that pane (fold.springLoad, on by default; false turns it off), and a scrolling rail scrolls near its ends. The recipe for a phone: a media-query breakpoint of your own, thin gutters (a finger gets a wider hit area than the painted handle), a wider floor side by side, and grouping off.",
  }),
  guide("server-rendering", "howto-server-render", {
    navLabel: "Render on the server",
    title: "Render a React tiling layout on the server (SSR)",
    description:
      "Send the pane content of a React tiling layout in the server's HTML and keep each pane's state through drags once the page has hydrated.",
    h1: "Render on the server",
    summary:
      "Under server rendering, pass nothing: paneIdentity=\"auto\" (the default) renders each pane's body in its slot on the server and while hydrating, so the HTML carries it and hydration matches, then switches to stable identity inside the hydration commit, before paint and before any input, so a drag keeps a pane's state from then on. The cost: each pane mounts twice at load, so its effects run twice, and a scroll offset, typed text or a selection inside a pane from before the script loaded is lost; keyboard focus inside a pane is kept. A pane that must not load twice waits for the mount that stays (useSyncExternalStore reads false in the first). The fold layout can't be measured on the server: from the next release, assumedSize lays it out at a likely size so the first paint is already folded; without it the page folds once it hydrates.",
  }),
  guide("page-swipe", "howto-page-stage", {
    navLabel: "Swipe a page of your own",
    title: "Swipe between workspace pages in a React tiling layout",
    description:
      "Swipe between workspaces on a page the document scrolls with TilingWorkspacePageStage, or show a workspace's panes as one page with TilingLinearView.",
    h1: "Swipe a page of your own",
    summary:
      "TilingWorkspacePageStage wraps a page the document scrolls and swipes it between workspaces, drawn as the set-mode renderer draws it (the slide, the cues, the card for the workspace ahead, the end cue, the timing); a tab of yours slides too. Pass the renderer's interaction, theme and themeId. TilingLinearView is that stage with the active workspace's panes in reading order: renderSection draws each, omitTiles leaves some out, renderEmptyWorkspace draws an empty one. The stage never scrolls; its box is the swipe area (give it a minimum height); a pinned bar sets scroll-padding-top on the document.",
  }),
  {
    path: "/docs/concepts",
    kind: "concepts",
    key: "concepts",
    navGroup: "learn",
    navLabel: "Concepts",
    title: "hypr-tiling concepts: the layout tree and capabilities",
    description:
      "The three ideas behind hypr-tiling: the layout is a tree you own, the renderer runs interactions and reports edits, and almost every interaction starts on.",
    h1: "Concepts",
    summary:
      "The minimum that unblocks the recipes: the layout tree (leaf / split / group nodes you own in state), who owns interactions (the renderer runs them; your app owns and persists the tree via onLayoutChange), and the capabilities model (nearly everything on by default, narrowed through one interaction prop).",
    oldIds: ["concepts"],
  },
  {
    path: "/docs/examples",
    kind: "examples",
    key: "examples",
    navGroup: "learn",
    navLabel: "Examples",
    title: "React tiling layout examples: dashboard, terminal grid",
    description:
      "Two whole React tiling layout apps to copy and edit, a metrics dashboard and a terminal grid, each type-checked and live, plus this site's own source.",
    h1: "Examples",
    summary:
      "Whole runnable apps to copy wholesale: a metrics dashboard (2 x 2 grid of accented metric panes) and a terminal grid (monospace shell / logs / htop panes) — each a complete, controlled TilingRenderer.",
    oldIds: ["examples"],
    related: [DASHBOARD_USE_CASE],
  },
  {
    path: "/docs/changelog",
    kind: "changelog",
    key: "changelog",
    navGroup: "learn",
    navLabel: "Changelog",
    title: "hypr-tiling changelog: release notes",
    description:
      "Release notes for hypr-tiling, newest first. Versions follow the calendar (YY.M.R), so a breaking change is flagged in the notes, not by the number.",
    h1: "Changelog",
    summary:
      "Release notes for @n-uf/hypr-tiling, newest first, rendered from packages/hypr-tiling/CHANGELOG.md. Calendar versioning (YY.M.R) cannot signal a SemVer major — breaking changes are flagged in the notes.",
    oldIds: ["changelog"],
  },
  {
    path: DOCS_API_PATH,
    kind: "api-index",
    key: "api",
    navGroup: "reference",
    navLabel: "API index",
    title: "hypr-tiling API reference: every public symbol",
    description:
      "The hypr-tiling API reference: every public symbol from A to Z, generated from the source TSDoc, in five pages by subject from the renderer to workspaces.",
    h1: "API reference",
    summary:
      "The generated per-symbol reference for the curated public API, from source TSDoc via API Extractor and API Documenter: an A to Z index and five pages by subject. Internal and devtools-only symbols are excluded.",
    oldIds: ["reference", "reference-advanced"],
  },
  apiGroup("renderer", ["reference-renderer"], {
    navLabel: "Renderer and panes",
    title: "TilingRenderer API: props, tiles and pane primitives",
    description:
      "API reference for TilingRenderer: its props, the tile and renderTile contract, the pane primitives, drag and drop types and the fold settings.",
    h1: "Renderer and panes API",
    summary:
      "TilingRenderer and its props, the tile and renderTile contract, the pane primitives (TilingPaneRoot, TilingDragHandle, TilingPaneAction, TilingPaneBody), drag and drop types, and folding.",
  }),
  apiGroup("layout", ["reference-layout"], {
    navLabel: "Layout and persistence",
    title: "Layout tree API: nodes, config, query and persistence",
    description:
      "API reference for the hypr-tiling layout tree: leaf, split and group nodes, the layout config, queryTilingLayout and the helpers that save a layout.",
    h1: "Layout and persistence API",
    summary:
      "The layout tree node kinds you own in state, the layout config, queryTilingLayout for reading structure back out, and the helpers that save, load and repair a layout.",
  }),
  apiGroup("theming", ["reference-theming"], {
    navLabel: "Theming",
    title: "Theming API: themes, accents and theme tokens",
    description:
      "API reference for hypr-tiling theming: built-in themes, the theme provider, useTilingTheme, pane accents, the theme tokens and the CSS properties.",
    h1: "Theming API",
    summary:
      "Built-in themes, the theme provider and useTilingTheme, per-pane accents, the theme token groups, the tab-strip themes and the CSS custom properties.",
  }),
  apiGroup("interaction", ["reference-commands"], {
    navLabel: "Commands and interactions",
    title: "Commands and interaction capabilities API",
    description:
      "API reference for hypr-tiling commands and interactions: TilingCommandHandle, the commands, capabilities and presets, key bindings and command gates.",
    h1: "Commands and interactions API",
    summary:
      "The imperative command handle and the typed command union, the interaction capabilities and presets, the keymap and key bindings, and the command gates for your own command bar.",
  }),
  apiGroup("workspaces", [], {
    navLabel: "Workspaces",
    title: "Workspaces API: workspace sets, tabs, swipe, transitions",
    description:
      "API reference for hypr-tiling workspaces: the workspace set and its operations, the tabs hook, the set controller, swipes and switch transitions.",
    h1: "Workspaces API",
    summary:
      "The workspace set and its pure operations, the workspace tabs hook, the set controller, saving and repairing a set, swipe input, transitions and the page stage.",
  }),
];

/** The page at a path (no trailing slash), or undefined. */
export function docsPageByPath(path: string): DocsPageEntry | undefined {
  return DOCS_PAGES.find((page): boolean => page.path === path);
}

/** Is this path one of the docs routes (`/docs` or below it)? Unknown `/docs/x` paths count: they render the docs not-found page. */
export function isDocsPath(path: string): boolean {
  return path === DOCS_HUB_PATH || path.startsWith(`${DOCS_HUB_PATH}/`);
}

export function docsPageUrl(page: DocsPageEntry): string {
  return `${SITE_ORIGIN}${page.path}`;
}

/** The guides in reading order (quickstart first): the prev/next chain. */
export const DOCS_GUIDE_PAGES: ReadonlyArray<DocsPageEntry> = DOCS_PAGES.filter(
  (page): boolean => page.kind === "guide",
);

// --- Old anchors ------------------------------------------------------------
// The docs were one page until 2026-12; people and other sites link to its
// anchors. Ids a page took over go to that page; ids inside a page that moved
// whole (a concept, an example, a release) keep their id on the new page.

const MOVED_WITH_PREFIX: ReadonlyArray<{ readonly prefix: string; readonly path: string }> = [
  { prefix: "concept-", path: "/docs/concepts" },
  { prefix: "examples-", path: "/docs/examples" },
  { prefix: "changelog-", path: "/docs/changelog" },
  // A symbol id goes to the A-to-Z index, whose entry links (and forwards) to
  // the symbol's group page. The hub's forwarding script goes straight there.
  { prefix: "api-", path: DOCS_API_PATH },
];

/**
 * Where an id of the old single-page /docs lives now (`/docs/quickstart`,
 * `/docs/changelog#changelog-26-9-6`), or null when it stays on the hub or
 * never existed.
 */
export function movedDocsAnchorTarget(id: string): string | null {
  for (const page of DOCS_PAGES) {
    if (page.kind !== "hub" && page.oldIds.includes(id)) {
      return page.path;
    }
  }
  for (const { prefix, path } of MOVED_WITH_PREFIX) {
    if (id.startsWith(prefix) && id.length > prefix.length) {
      return `${path}#${id}`;
    }
  }
  return null;
}
