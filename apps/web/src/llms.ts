import {
  API_REFERENCE_URL,
  CANONICAL_DESCRIPTION,
  DOC_PANES,
  DOCS_URL,
  FEATURE_FACTS,
  INSTALL_SNIPPET,
  LICENSE_NAME,
  LICENSE_URL,
  PACKAGE_NAME,
  REPO_URL,
  ROADMAP_ITEMS,
  SITE_URL,
} from "./docs";
import { CHANGELOG_MARKDOWN } from "./changelog";
import { API_REFERENCE_SECTIONS } from "./api-reference/generated";
import { apiGroupOf } from "./api-groups";
import { DOCS_PAGES, apiGroupPath, docsPageUrl } from "./docs-pages";
import { CONTENT_SECTIONS, SECTION_LINK_HEADINGS, SITE_ORIGIN } from "./content/constants";
import { escapeLinkText } from "./content/format";
import { pagesOf, type ContentSite } from "./content/types";

// Plain-text content mirror for /llms.txt (Markdown, LLM-fetch friendly). Lives
// in its own module — imported only by the SSR prerender entry — so the large
// generated API-reference bundle stays out of the homepage client chunk.
export function buildLlmsTxt(site: ContentSite): string {
  const lines: string[] = [];
  lines.push(`# ${PACKAGE_NAME}`);
  lines.push("");
  lines.push(`> ${CANONICAL_DESCRIPTION}`);
  lines.push("");
  lines.push(`Homepage: ${SITE_URL}`);
  lines.push(`Documentation: ${DOCS_URL}`);
  lines.push(`Repository: ${REPO_URL}`);
  lines.push(`Install: ${INSTALL_SNIPPET}`);
  lines.push(`License: ${LICENSE_NAME} (${LICENSE_URL})`);
  lines.push("");
  for (const pane of DOC_PANES) {
    lines.push(`## ${pane.title}`);
    lines.push("");
    lines.push(pane.summary);
    lines.push("");
  }
  lines.push("## Features");
  lines.push("");
  for (const fact of FEATURE_FACTS) {
    lines.push(`- ${fact.term}: ${fact.detail}`);
  }
  lines.push(
    "- Folding for small screens: `config.fold` (26.11.13) folds a split that doesn't fit into a spine, opened by a tap or the arrow keys (a side spine also by a sideways swipe); moving panes is off while the layout folds.",
  );
  lines.push("");
  lines.push("## Workspaces API");
  lines.push("");
  lines.push(
    "Several layout trees over one tile pool. Pass `workspaces` + `onWorkspacesChange` (`TilingWorkspaceSet`) instead of `layout` + `onLayoutChange`. Pure set ops: `createWorkspace`, `renameWorkspace`, `deleteWorkspace`, `switchWorkspace`, `cycleWorkspace`, `moveLeafToWorkspace`, `showInWorkspace`, `hideFromWorkspace`, tile-keyed `moveTileToWorkspace` / `showTileInWorkspace` / `hideTileFromWorkspace` / `removeTile` / `revealTile`, `queryWorkspaceSet`, `workspaceSetIssues`, `repairWorkspaceSet`. Host chrome: `useTilingWorkspaceTabs` (tablist + native tab drop via `rendererProps`), `useTilingWorkspaceSetController` (debounced persisted set: value/onCommit/create/rename/remove/switch/moveTile/reveal/flush/pending), `WORKSPACE_KEY_BINDINGS` (Alt+1..9, Alt+Arrow, Alt+Shift+Arrow). Renderer set-mode: `tiles` is the whole pool, `orphanTiles`, `inactiveWorkspaces`, `paneIdentity: \"stable\"`. Swipe: `interaction.workspaces.switch.{wheelSwipe,touchSwipe,transition}` (transition default `none`); `switch.cues` (`between` under `slide`, `ends` under `slide` and `fade`; nothing with `transition: \"none\"` or under reduced motion. `between`: `label` (default, a 44 px shaded band with the incoming workspace's name in a pill) | `gap` (a 32 px shaded band) | `cards` (both pages shrink a little, framed) | `none` (flush). `ends`: `wall` (default: a rubber band, a hatched strip and the `endLabels` word) | `hatch` (without the word) | `band` (the rubber band alone). The band, the name pill and the card take their colours from CSS custom properties set with `tilingStyleVariables`; /docs/styling-contract lists each with its default) and `switch.endLabels` (the wall's words; none by default); `useWorkspaceSwipe()` gives `{ progress, position, pastEnd, target, phase }`; its numbers and `modifier` in `interaction.swipe` (`TilingSwipeConfig`); a swipe goes to the nearest thing that way (scrollable content, a folded pane, the workspace); a page of your own the document scrolls: `TilingWorkspacePageStage` (the same swipe drawing around your page; the renderer's `interaction`, `theme`, `themeId`; a tab of yours slides too; it never scrolls, its box is the swipe area, a pinned bar sets `scroll-padding-top`) and `TilingLinearView` (that stage with the active workspace's panes in reading order: `renderSection`, `omitTiles`, `renderEmptyWorkspace`; recipe /docs/page-swipe); `useTilingWorkspaceSwipe` on any element to draw something else (headless `draw`), `TILING_KEEP_SWIPE_ATTRIBUTE` for content that keeps its gestures; `useWorkspaceSwipe` / `TilingWorkspaceSwipeScope`. Spring-load: `interaction.workspaces.springLoad`. Switch events: `onWorkspaceSwitch` + `TilingWorkspaceSwitchVia` (`key` | `command` | `swipe` | `spring-load` | `reveal` | `tab-drop`; `tab` reserved). With `followMovedLeaf: true`, tab drop moves and switches in one `onWorkspacesChange` — hosts must not switch again from `onMoveLeaf`. Recipe: /docs#howto-workspaces.",
  );
  lines.push("");
  lines.push("## Roadmap (planned, not yet shipped)");
  lines.push("");
  for (const item of ROADMAP_ITEMS) {
    lines.push(`- ${item.term}: ${item.detail}`);
  }
  lines.push("");
  for (const section of CONTENT_SECTIONS) {
    const pages = pagesOf(site, section);
    if (pages.length === 0) {
      continue;
    }
    // Distinct from the home pane headings above ("## use cases" is the home's
    // use-cases pane), so the file never has two sections with one name.
    lines.push(`## ${SECTION_LINK_HEADINGS[section]}`);
    lines.push("");
    for (const page of pages) {
      lines.push(`- [${escapeLinkText(page.title)}](${page.url}): ${page.description}`);
    }
    lines.push("");
  }
  lines.push(`## Documentation (${DOCS_URL})`);
  lines.push("");
  lines.push(
    "Consumer documentation, prerendered as static HTML: a hub at /docs and one page per topic below it, each readable with no JS. A consumer is a developer who uses @n-uf/hypr-tiling in their app; these docs cover only the public API surface (the hand-authored `.` facade). The information architecture is TASK-FIRST: it leads with the graceful path and frames every guide as an outcome, not an API list. Reading order — the Quickstart (the golden copy-paste path to a working layout), then the \"How do I…\" guides (the heart: one page per outcome, from defining the initial layout to swiping a page of your own), then a minimal Concepts page, a page of whole runnable apps, and the Changelog (rendered from packages/hypr-tiling/CHANGELOG.md). The generated per-symbol reference comes last — an A to Z index and five pages by subject, a fallback for when you already know a symbol name, not the way in. Every guide snippet is the raw source of a real, type-checked example module, so it always compiles against the current public API. The pages:",
  );
  lines.push("");
  for (const page of DOCS_PAGES) {
    lines.push(`- [${escapeLinkText(page.title)}](${docsPageUrl(page)}): ${page.summary}`);
  }
  lines.push("");
  lines.push("## Package changelog");
  lines.push("");
  lines.push(CHANGELOG_MARKDOWN.trim());
  lines.push("");
  lines.push("## API reference (fallback — for when you already know the name)");
  lines.push("");
  lines.push(
    `The curated public API surface, generated from source TSDoc. It comes after the guides above, on five pages by subject (renderer and panes, layout and persistence, theming, commands and interactions, workspaces) with an A to Z index at ${SITE_ORIGIN}/docs/api; each link below goes to the symbol on its page. Prefer the task-first guides; reach here to look up a symbol you already know. Full machine-readable report: ${API_REFERENCE_URL}`,
  );
  lines.push("");
  const apiKinds: ReadonlyArray<string> = [
    "variable",
    "function",
    "interface",
    "type",
  ];
  for (const kind of apiKinds) {
    const inKind = API_REFERENCE_SECTIONS.filter(
      (section): boolean => section.kind === kind,
    );
    if (inKind.length === 0) {
      continue;
    }
    lines.push(`### ${kind}s`);
    lines.push("");
    for (const section of inKind) {
      lines.push(`- [${section.name}](${SITE_ORIGIN}${apiGroupPath(apiGroupOf(section.name))}#${section.id})`);
    }
    lines.push("");
  }
  lines.push("## Contributing");
  lines.push("");
  lines.push(
    "hypr-tiling welcomes collaboration — framework adapters, rendering backends, bug reports, and roadmap ideas. Contributors working ON the library (architecture, internals, maintenance) start from CONTRIBUTING.md in the repository root; that material is intentionally kept off this consumer documentation site. To get involved, email metelin@gmail.com.",
  );
  lines.push("");
  return lines.join("\n");
}
