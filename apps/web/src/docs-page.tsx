import * as React from "react";
import {
  API_REFERENCE_URL,
  CHANGELOG_URL,
  Code,
  Eyebrow,
  INSTALL_SNIPPET,
  LICENSE_NAME,
  LICENSE_URL,
  Link,
  NPM_URL,
  PACKAGE_NAME,
  PHONE_LINK_TAP_CLASS,
  Pre,
  REPO_URL,
  SectionLead,
} from "./docs";
import {
  CHANGELOG_NAV_LEAVES,
  CHANGELOG_RELEASES,
  changelogInlinesText,
  type ChangelogBlock,
  type ChangelogBullet,
  type ChangelogCell,
  type ChangelogInline,
  type ChangelogRelease,
} from "./changelog";
import {
  API_REFERENCE_SECTIONS,
  type ApiReferenceSection,
} from "./api-reference/generated";
import { apiGroupOf } from "./api-groups";
import {
  API_GROUP_IDS,
  DOCS_API_PATH,
  DOCS_GUIDE_PAGES,
  DOCS_HUB_PATH,
  DOCS_PAGES,
  apiGroupPath,
  docsPageByPath,
  type ApiGroupId,
  type DocsNavGroup,
  type DocsPageEntry,
} from "./docs-pages";
import { CONTENT_INDEX } from "./content-index.generated";
import {
  entriesOf,
  nonEmptySections,
  SECTION_LABELS,
  sectionPath,
  type ContentIndexEntry,
  type ContentSection,
} from "./content/constants";
import { PHONE_PATH } from "./phone-route";
import { EXAMPLE_SOURCES, type ExampleId } from "./docs-examples/sources";
import { STYLING_VARIABLE_ROWS, type StylingVariableRow } from "./styling-contract-rows";
import { Quickstart } from "./docs-examples/quickstart";
import { RenderTileExample } from "./docs-examples/render-tile";
import { CustomChromeExample } from "./docs-examples/custom-chrome";
import { ThemingExample } from "./docs-examples/theming";
import { CapabilitiesExample } from "./docs-examples/capabilities";
import { CommandsExample } from "./docs-examples/commands";
import { CommandBarExample } from "./docs-examples/command-bar";
import { GroupSplitMaximizeExample } from "./docs-examples/group-split-maximize";
import { DashboardApp } from "./docs-examples/dashboard-app";
import { TerminalGridApp } from "./docs-examples/terminal-grid";
import { WorkspacesExample } from "./docs-examples/workspaces";

// The prerendered /docs pages: a TASK-FIRST consumer documentation experience.
// Since 2026-12 the docs are one page per topic (`docs-pages.ts` lists them):
// `DocsPage` renders the page at a path inside the shared frame (top bar,
// sidebar of pages, on-this-page rail). The section notes below describe the
// order the pages keep.
// A "consumer" is a developer who USES `@n-uf/hypr-tiling` in their app; the docs
// describe only the public API surface (the hand-authored `.` facade enforced by
// API Extractor). Contributor material (architecture / internals) and the @beta
// `/engine` escape hatch live off this site — see CONTRIBUTING.md and
// apps/web/_agent/docs-ia.md.
//
// NAV MODEL — the left sidebar lists every docs page (Get started · Guides ·
// Learn · API reference) and marks the current one. A right-rail "on this page"
// mini-TOC lists the current page's own anchors (concepts, examples, releases,
// symbols), tracked by an IntersectionObserver scroll-spy. Every link is a plain
// href, so each prerendered page reads fully with no JS.
//
// Governing principle: consumer docs are TASK-FIRST, not symbol-first. Reading
// order leads with the graceful path and DEMOTES the generated reference to last:
//   1. Overview    — one value sentence + a live layout + its copy-paste source.
//   2. Quickstart  — the golden path, numbered + runnable, to a working layout.
//   3. How do I…    — outcome-framed recipes (the heart).
//   4. Concepts    — only what unblocks the recipes (tree / ownership / caps).
//   5. Examples    — whole runnable apps to copy wholesale.
//   6. Changelog   — release notes rendered from packages/hypr-tiling/CHANGELOG.md.
//   7. Reference   — the generated per-symbol reference, DEMOTED and grouped by
//                    category (Renderer · Layout & query · Theming · Commands ·
//                    Advanced helpers): "for when you already know the name."
//
// The guide snippets are the RAW SOURCE of real, type-checked modules under
// `docs-examples/` (embedded via Vite `?raw`, inlined at build for the SSR
// prerender), so what renders IS the compiled file — a snippet cannot silently
// rot against the current public API without breaking `pnpm typecheck` / CI.
//
// Styling reuses the homepage "mosaic" vocabulary (graphite canvas, single gold
// accent, Fraunces headings, Inter body, JetBrains Mono code). The injected API
// HTML is styled through the scoped `.ht-api` rules below.

// Authored config snippet (a Tailwind config, not a runnable module — kept as an
// authored string). The runnable TS/TSX snippets are all compiled examples.
const TAILWIND_CONTENT_SNIPPET: string = `// tailwind.config.{js,ts}
export default {
  content: [
    "./src/**/*.{ts,tsx}",
    // For the built-in themes (the default one included): their colours,
    // borders and focus frame are Tailwind classes in the package's dist.
    // Without this glob Tailwind purges them. Layout works without it.
    "./node_modules/@n-uf/hypr-tiling/dist/**/*.{js,mjs,cjs}",
  ],
};`;

// --- Primitives -----------------------------------------------------------

// A sized, bordered frame that hosts a LIVE demo. The demo is a real, controlled
// TilingRenderer app from `docs-examples/`; the same file's source is shown next
// to it. TilingRenderer renders its pre-measurement tree during SSR (no effects),
// so the frame prerenders cleanly and hydrates. Every embedded demo uses default
// or fully-wired pane chrome, so the whole surface is interactive — the hint
// advertises the three headline gestures.
function DemoFrame({
  height = 300,
  hint = "drag \u00b7 resize \u00b7 group",
  children,
}: {
  height?: number;
  hint?: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-amber-300/70">
          live result
        </span>
        {hint !== "" ? (
          <span className="font-mono text-[10px] tracking-[0.1em] text-stone-500">
            {hint}
          </span>
        ) : null}
      </div>
      <div
        className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#0a0b0d] p-2"
        style={{ height }}
      >
        {children}
      </div>
    </div>
  );
}

// Embed the compiled source of a `docs-examples/` module. The text IS the file.
function ExampleSource({ id }: { id: ExampleId }): React.ReactElement {
  return <Pre>{EXAMPLE_SOURCES[id]}</Pre>;
}

/** A symbol's place in the reference: its API page plus its anchor there. */
function referenceHref(section: ApiReferenceSection): string {
  return `${apiGroupPath(apiGroupOf(section.name))}#${section.id}`;
}

// Related-links row for a guide: resolves each symbol name against
// API_REFERENCE_SECTIONS and emits a deep link only when the symbol is actually
// on the public barrel — broken anchors and accidental `@internal` references
// are structurally impossible.
function ReferenceLinks({
  symbols,
}: {
  symbols: ReadonlyArray<string>;
}): React.ReactElement | null {
  const resolved: ReadonlyArray<ApiReferenceSection> = symbols
    .map(
      (name): ApiReferenceSection | undefined =>
        API_REFERENCE_SECTIONS.find(
          (section): boolean =>
            section.name === name || section.name === `${name}()`,
        ),
    )
    .filter((section): section is ApiReferenceSection => section != null);
  if (resolved.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1.5 pt-1">
      <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-stone-500">
        Related in the reference
      </span>
      <div className="flex flex-wrap gap-1.5">
        {resolved.map(
          (section): React.ReactElement => (
            <a
              key={section.id}
              href={referenceHref(section)}
              className="rounded-md border border-white/[0.08] bg-white/[0.02] px-2.5 py-1 font-mono text-[11px] text-amber-200/85 transition-colors hover:border-amber-300/40 hover:text-amber-100"
            >
              {section.name}
            </a>
          ),
        )}
      </div>
    </div>
  );
}

// A "How do I…" recipe: goal sentence → compiled snippet (+ optional live demo)
// → the knobs → related reference links. Outcome-framed, never API enumeration.
// Each recipe is a page of its own: the page's h1 carries the title, and the
// wrapper keeps the recipe's old anchor id. `sections` adds short titled
// sections after the knobs, each with its own anchor and one or more paragraphs.
interface HowToSection {
  readonly id: string;
  readonly title: string;
  readonly paragraphs: ReadonlyArray<React.ReactNode>;
}

function HowTo({
  id,
  goal,
  exampleId,
  demo,
  demoHeight,
  knobs,
  sections,
  symbols,
}: {
  id: string;
  /** The recipe's name in the source, for whoever reads it; the page's h1 shows it. */
  title?: string;
  goal: React.ReactNode;
  exampleId: ExampleId;
  demo?: React.ReactNode;
  demoHeight?: number;
  knobs: React.ReactNode;
  sections?: ReadonlyArray<HowToSection>;
  symbols: ReadonlyArray<string>;
}): React.ReactElement {
  return (
    <div className="flex flex-col gap-4 scroll-mt-24" id={id}>
      <SectionLead>{goal}</SectionLead>
      <ExampleSource id={exampleId} />
      {demo != null ? <DemoFrame height={demoHeight}>{demo}</DemoFrame> : null}
      <p className="max-w-[62ch] text-[12px] leading-[1.7] text-stone-400">
        {knobs}
      </p>
      {sections?.map(
        (section: HowToSection): React.ReactElement => (
          <section key={section.id} id={section.id} className="flex flex-col gap-2.5 scroll-mt-24">
            <h2 className="font-display text-[17px] font-medium text-stone-100">{section.title}</h2>
            {section.paragraphs.map(
              (paragraph: React.ReactNode, index: number): React.ReactElement => (
                <p key={index} className="max-w-[62ch] text-[12px] leading-[1.7] text-stone-400">{paragraph}</p>
              ),
            )}
          </section>
        ),
      )}
      <ReferenceLinks symbols={symbols} />
    </div>
  );
}

const STYLING_TABLE_LABELS: ReadonlyArray<string> = [
  "Field",
  "Custom property",
  "What draws with it",
  "When it shows",
  "Default",
];

// Every CSS custom property a host sets, as a table (the API reference's table
// look). The rows are the README's "Styling contract" (styling-contract-rows.ts).
function StylingContract(): React.ReactElement {
  return (
    <div className="flex flex-col gap-4 scroll-mt-24" id="howto-styling-contract">
      <SectionLead>
        The swap mark and the workspace swipe&apos;s band, name pill and card
        have no pane or tab of yours to borrow a look from. They take it from
        CSS custom properties on the renderer or any ancestor. Write them with{" "}
        <Code>tilingStyleVariables</Code>: its fields are typed, so a mistyped
        name is a type error, and it leaves unset and empty fields out, so a
        value set higher up still applies.
      </SectionLead>
      <div className="ht-api">
        <div className="ht-api-table" tabIndex={0} role="region" aria-label="Styling contract">
          <table>
            <thead>
              <tr>
                {STYLING_TABLE_LABELS.map(
                  (label: string): React.ReactElement => (
                    <th key={label} scope="col">{label}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {STYLING_VARIABLE_ROWS.map(
                (row: StylingVariableRow): React.ReactElement => (
                  <tr key={row.name}>
                    <td data-label={STYLING_TABLE_LABELS[0]}><code>{row.field}</code></td>
                    <td data-label={STYLING_TABLE_LABELS[1]}><code>{row.name}</code></td>
                    <td data-label={STYLING_TABLE_LABELS[2]}>{row.draws}</td>
                    <td data-label={STYLING_TABLE_LABELS[3]}>{row.when}</td>
                    <td data-label={STYLING_TABLE_LABELS[4]}>{row.fallback}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p className="max-w-[62ch] text-[12px] leading-[1.7] text-stone-400">
        Under reduced motion, or with <Code>transition: &quot;none&quot;</Code>{" "}
        (the default), no swipe cue is drawn. The card reads its two
        properties when it appears, so set them before the swipe starts. The
        library also writes custom properties of its own, inline on the
        element that draws with them: 21 <Code>--hpt-group-tab-*</Code> names
        on each tab strip (one per strip-theme field, and the strip&apos;s
        height), <Code>--hpt-tab-strip-nested</Code> and{" "}
        <Code>--hpt-divider-hit-extend</Code>. Set the strip theme&apos;s
        fields instead. CSS inside a strip, such as a{" "}
        <Code>renderTabLabel</Code> of yours, may read them.
      </p>
      <ReferenceLinks symbols={["tilingStyleVariables", "TilingStyleVariableValues", "TilingGroupTabStripTheme"]} />
    </div>
  );
}

// --- Nav model ------------------------------------------------------------
// The sidebar lists the pages (docs-pages.ts); the "on this page" rail lists
// the current page's own anchors, and those anchor ids drive the scroll-spy.

interface NavLeaf {
  readonly id: string;
  readonly label: string;
}

const NAV_GROUP_LABELS: ReadonlyArray<{ readonly group: DocsNavGroup; readonly label: string }> = [
  { group: "start", label: "Get started" },
  { group: "guides", label: "Guides" },
  { group: "learn", label: "Learn" },
  { group: "reference", label: "API reference" },
];

// The reference pages by subject (api-groups.ts): every public symbol lands on
// exactly one of the five pages, in the generated (alphabetical) order.
const API_SECTIONS_BY_GROUP: ReadonlyMap<ApiGroupId, ReadonlyArray<ApiReferenceSection>> = new Map(
  API_GROUP_IDS.map((group): [ApiGroupId, ReadonlyArray<ApiReferenceSection>] => [
    group,
    API_REFERENCE_SECTIONS.filter((section): boolean => apiGroupOf(section.name) === group),
  ]),
);

const API_GROUP_LEAVES: ReadonlyMap<ApiGroupId, ReadonlyArray<NavLeaf>> = new Map(
  API_GROUP_IDS.map((group): [ApiGroupId, ReadonlyArray<NavLeaf>] => [
    group,
    (API_SECTIONS_BY_GROUP.get(group) ?? []).map(
      (section): NavLeaf => ({ id: section.id, label: section.name }),
    ),
  ]),
);

const CONCEPT_LEAVES: ReadonlyArray<NavLeaf> = [
  { id: "concept-tree", label: "Layout tree" },
  { id: "concept-interactions", label: "Interactions" },
  { id: "concept-capabilities", label: "Capabilities" },
];

const EXAMPLE_LEAVES: ReadonlyArray<NavLeaf> = [
  { id: "examples-dashboard", label: "Metrics dashboard" },
  { id: "examples-terminal", label: "Terminal grid" },
  { id: "examples-site-source", label: "This site's source" },
];

/** A file or folder of this site on GitHub (the repository is public). */
function sourceUrl(path: string): string {
  const isFile: boolean = /\.[a-z]+$/.test(path);
  return `${REPO_URL}/${isFile ? "blob" : "tree"}/main/${path}`;
}

/** The files that wire hypr-tiling into this site, with one line on each. */
const SITE_SOURCE_FILES: ReadonlyArray<{ readonly path: string; readonly label: string; readonly what: string }> = [
  {
    path: "apps/web/src/page.tsx",
    label: "page.tsx",
    what: "The shell: one TilingRenderer over the workspace set, its interaction settings, the three skins, and each skin's swipe-cue colours (the pill and card custom properties).",
  },
  {
    path: "apps/web/src/home-workspaces.ts",
    label: "home-workspaces.ts",
    what: "The three workspaces (Home, Workspaces, Changelog) and their seed layouts, stored in localStorage.",
  },
  {
    path: "apps/web/src/home-workspace-tabs.tsx",
    label: "home-workspace-tabs.tsx",
    what: "The workspace tabs, from useTilingWorkspaceTabs, with a tick and optional dots that follow useWorkspaceSwipe.",
  },
  {
    path: "apps/web/src/tile.tsx",
    label: "tile.tsx",
    what: "The Mosaic skin's pane, a custom renderTile.",
  },
  {
    path: "apps/web/src/editorial-tile.tsx",
    label: "editorial-tile.tsx",
    what: "The Editorial skin's pane.",
  },
  {
    path: "apps/web/src/canvas-tile.tsx",
    label: "canvas-tile.tsx",
    what: "The Canvas skin's pane, used with its own TilingTheme.",
  },
  {
    path: "apps/web/src/mobile-home",
    label: "mobile-home/",
    what: "The phone bar and its Read mode. The swipe-cue settings in its menu (Flush, Gap, Label, Cards; Stretch, Hatch, Wall; the dots) are this site's, not library options.",
  },
];

const HUB_LEAVES: ReadonlyArray<NavLeaf> = [
  { id: "get-started", label: "Get started" },
  { id: "howto", label: "How do I…" },
  { id: "learn", label: "Learn" },
  { id: "api", label: "API reference" },
];

const API_INDEX_LEAVES: ReadonlyArray<NavLeaf> = [
  { id: "api-pages", label: "Pages by subject" },
  { id: "api-a-to-z", label: "A to Z" },
];

const NO_LEAVES: ReadonlyArray<NavLeaf> = [];

/** The current page's own anchors: the rail's list and the scroll-spy's order. */
function railLeavesOf(page: DocsPageEntry | undefined): ReadonlyArray<NavLeaf> {
  switch (page?.kind) {
    case "hub":
      return HUB_LEAVES;
    case "concepts":
      return CONCEPT_LEAVES;
    case "examples":
      return EXAMPLE_LEAVES;
    case "changelog":
      return CHANGELOG_NAV_LEAVES;
    case "api-index":
      return API_INDEX_LEAVES;
    case "api-group":
      return API_GROUP_LEAVES.get(page.key as ApiGroupId) ?? NO_LEAVES;
    default:
      return NO_LEAVES;
  }
}

// Smooth-scroll to an anchor, enhancing the plain `#id` link (which already works
// with JS disabled / before hydration). scroll-mt on every target absorbs the
// sticky header offset.
function scrollToAnchor(
  event: React.MouseEvent<HTMLAnchorElement>,
  id: string,
): void {
  if (typeof document === "undefined") {
    return;
  }
  const target = document.getElementById(id);
  if (target == null) {
    return;
  }
  event.preventDefault();
  target.scrollIntoView({ behavior: "smooth", block: "start" });
  if (typeof history !== "undefined") {
    history.replaceState(null, "", `#${id}`);
  }
}

// --- Scroll-spy -----------------------------------------------------------
// One IntersectionObserver over every anchor. The active band sits just below the
// sticky header (top) and ~60% down the viewport (bottom); the FIRST anchor (in
// document order) intersecting that band wins. Between anchors the last active id
// is held. SSR + first client render both start at the first anchor, so there is
// no hydration mismatch; the observer refines it after mount.
function useScrollSpy(order: ReadonlyArray<string>): string {
  const [activeId, setActiveId] = React.useState<string>(order[0] ?? "");
  React.useEffect((): (() => void) | undefined => {
    if (typeof IntersectionObserver === "undefined") {
      return undefined;
    }
    const intersecting = new Set<string>();
    const rank = new Map<string, number>(
      order.map((id, index): [string, number] => [id, index]),
    );
    const observer = new IntersectionObserver(
      (entries): void => {
        for (const entry of entries) {
          const id = entry.target.id;
          if (entry.isIntersecting) {
            intersecting.add(id);
          } else {
            intersecting.delete(id);
          }
        }
        let best: string | null = null;
        let bestRank = Number.POSITIVE_INFINITY;
        for (const id of intersecting) {
          const r = rank.get(id) ?? Number.POSITIVE_INFINITY;
          if (r < bestRank) {
            bestRank = r;
            best = id;
          }
        }
        if (best != null) {
          setActiveId(best);
        }
      },
      { rootMargin: "-72px 0px -55% 0px", threshold: 0 },
    );
    for (const id of order) {
      const element = document.getElementById(id);
      if (element != null) {
        observer.observe(element);
      }
    }
    return (): void => observer.disconnect();
  }, [order]);
  return activeId;
}

// --- Sidebar spine --------------------------------------------------------

/**
 * A same-site link that moves within the app when it can (no reload; the
 * router remounts the docs page), and is a plain href before hydration or with
 * a modifier key.
 */
function PageLink({
  href,
  navigate,
  className,
  current,
  children,
}: {
  href: string;
  navigate?: (to: string) => void;
  className: string;
  current?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <a
      href={href}
      aria-current={current === true ? "page" : undefined}
      onClick={(event: React.MouseEvent<HTMLAnchorElement>): void => {
        if (navigate == null || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return;
        }
        event.preventDefault();
        navigate(href);
      }}
      className={className}
    >
      {children}
    </a>
  );
}

function Sidebar({
  currentPath,
  navigate,
}: {
  currentPath: string;
  navigate?: (to: string) => void;
}): React.ReactElement {
  const navRef = React.useRef<HTMLElement>(null);
  // Bring the current page's link into view WITHIN the sidebar (not the page).
  React.useEffect((): void => {
    const container = navRef.current;
    if (container == null) {
      return;
    }
    const activeElement = container.querySelector<HTMLElement>('[aria-current="page"]');
    if (activeElement != null) {
      activeElement.scrollIntoView({ block: "nearest" });
    }
  }, [currentPath]);
  return (
    <aside className="hidden lg:block">
      <nav
        ref={navRef}
        aria-label="Documentation"
        className="sticky top-[68px] flex max-h-[calc(100vh-84px)] flex-col gap-5 overflow-y-auto pr-2 pb-10 text-[13px]"
      >
        {nonEmptySections(CONTENT_INDEX).map(
          (section: ContentSection): React.ReactElement => (
            <div key={section} className="flex flex-col gap-1.5">
              <a
                href={sectionPath(section)}
                className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber-300/70 transition-colors hover:text-amber-100"
              >
                {SECTION_LABELS[section].plural}
              </a>
              {entriesOf(CONTENT_INDEX, section).map(
                (entry: ContentIndexEntry): React.ReactElement => (
                  <a
                    key={entry.path}
                    href={entry.path}
                    title={entry.title}
                    className="block truncate rounded px-2 py-[3px] text-stone-400 transition-colors hover:text-amber-100"
                  >
                    {entry.title}
                  </a>
                ),
              )}
            </div>
          ),
        )}
        {NAV_GROUP_LABELS.map(({ group, label }): React.ReactElement => (
          <div key={group} className="flex flex-col gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber-300/70">
              {label}
            </span>
            {DOCS_PAGES.filter((page): boolean => page.navGroup === group).map(
              (page): React.ReactElement => {
                const current: boolean = page.path === currentPath;
                return (
                  <PageLink
                    key={page.path}
                    href={page.path}
                    navigate={navigate}
                    current={current}
                    className={`block truncate rounded px-2 py-[3px] transition-colors ${
                      current
                        ? "bg-amber-300/10 text-amber-100"
                        : "text-stone-400 hover:text-amber-100"
                    }`}
                  >
                    {page.navLabel}
                  </PageLink>
                );
              },
            )}
          </div>
        ))}
      </nav>
    </aside>
  );
}

// --- Right rail: "on this page" -------------------------------------------
// Lists the current page's own anchors (a page with none shows no rail).
function OnThisPage({
  leaves,
  heading,
  activeId,
}: {
  leaves: ReadonlyArray<NavLeaf>;
  heading: string;
  activeId: string;
}): React.ReactElement | null {
  if (leaves.length === 0) {
    return null;
  }
  return (
    <aside className="hidden xl:block">
      <div className="sticky top-[68px] flex max-h-[calc(100vh-84px)] flex-col gap-2 overflow-y-auto pb-10 text-[12px]">
        <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-stone-500">
          On this page
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-amber-300/60">
          {heading}
        </span>
        <div className="flex flex-col gap-0.5 border-l border-white/[0.08] pl-2.5">
          {leaves.map(
            (leaf): React.ReactElement => (
              <a
                key={leaf.id}
                href={`#${leaf.id}`}
                onClick={(event): void => scrollToAnchor(event, leaf.id)}
                className={`truncate transition-colors ${
                  activeId === leaf.id
                    ? "text-amber-100"
                    : "text-stone-500 hover:text-amber-100"
                }`}
              >
                {leaf.label}
              </a>
            ),
          )}
        </div>
      </div>
    </aside>
  );
}

// --- Top nav bar ----------------------------------------------------------

function DocsNav({
  navigate,
}: {
  navigate?: (to: string) => void;
}): React.ReactElement {
  return (
    <header className="sticky top-0 z-20 border-b border-white/[0.08] bg-[#0c0d0f]/90 backdrop-blur">
      <div className="mx-auto flex max-w-[92rem] items-center justify-between gap-4 px-5 py-3.5">
        <a
          href="/"
          onClick={(event: React.MouseEvent<HTMLAnchorElement>): void => {
            if (navigate != null) {
              event.preventDefault();
              navigate("/");
            }
          }}
          className="flex items-center gap-2.5 max-[760px]:min-h-11 font-display text-[15px] font-medium text-stone-50 transition-colors hover:text-amber-100"
        >
          <span
            aria-hidden
            className="h-3.5 w-[2px] shrink-0 rounded-full bg-amber-300/70"
          />
          hypr-tiling
          <span className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber-300/70">
            docs
          </span>
        </a>
        <nav className="flex items-center gap-4 font-mono text-[11px] uppercase tracking-[0.16em] text-stone-400 max-[760px]:text-[12px] max-[760px]:[&_a]:inline-flex max-[760px]:[&_a]:min-h-11 max-[760px]:[&_a]:items-center">
          <a
            href="/"
            onClick={(event: React.MouseEvent<HTMLAnchorElement>): void => {
              if (navigate != null) {
                event.preventDefault();
                navigate("/");
              }
            }}
            className="transition-colors hover:text-amber-100"
          >
            Home
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors hover:text-amber-100"
          >
            GitHub
          </a>
        </nav>
      </div>
    </header>
  );
}

// --- API reference (DEMOTED, last) ----------------------------------------
// The generated per-symbol reference, on five pages by subject (api-groups.ts)
// plus an A-to-Z index. Every public symbol lands on exactly one page.

const HTML_ATTRIBUTE_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  '"': "&quot;",
  "<": "&lt;",
  ">": "&gt;",
};

// The generated tables are plain `<table><thead><tr><th><p>Label</p></th>…`.
// On a phone the `.ht-api` CSS below stacks each row as a card, so every cell
// needs its column label: copy it onto the cell as `data-label` (the CSS shows
// it as a small caption). Pure string work on the generated HTML, so the
// prerender and the client render the same markup, and the generated file
// stays untouched.
function labelReferenceTableCells(html: string): string {
  return html.replace(/<table>([\s\S]*?)<\/table>/g, (_table: string, inner: string): string => {
    const labels: string[] = Array.from(
      inner.matchAll(/<th><p>([\s\S]*?)<\/p>\s*<\/th>/g),
      (match: RegExpMatchArray): string => match[1].replace(/<[^>]*>/g, "").trim(),
    );
    const labelled: string = inner.replace(/<tr>([\s\S]*?)<\/tr>/g, (_row: string, cells: string): string => {
      let column: number = 0;
      return `<tr>${cells.replace(/<td>/g, (): string => {
        const label: string = (labels[column] ?? "").replace(
          /[&"<>]/g,
          (char: string): string => HTML_ATTRIBUTE_ESCAPES[char],
        );
        column += 1;
        return `<td data-label="${label}">`;
      })}</tr>`;
    });
    // A wide table scrolls inside its own box instead of widening the page
    // (tablets, between the phone cards and the desktop width).
    return `<div class="ht-api-table" tabindex="0" role="region" aria-label="Reference table"><table>${labelled}</table></div>`;
  });
}

const API_GROUP_BY_SECTION_ID: ReadonlyMap<string, ApiGroupId> = new Map(
  API_REFERENCE_SECTIONS.map((section): [string, ApiGroupId] => [section.id, apiGroupOf(section.name)]),
);

function escapeHtmlText(text: string): string {
  return text.replace(/[&"<>]/g, (char: string): string => HTML_ATTRIBUTE_ESCAPES[char]);
}

// The generated HTML's own headings ("Properties", "Parameters", "Example",
// "Methods", "Remarks") repeat on every card; on the page they become h3s that
// name the symbol ("TilingRenderer properties"), under the card's h2. A link to
// a symbol on another API page points at that page. String work only, so the
// prerender and the client render the same markup.
export function adaptReferenceHtml(section: ApiReferenceSection, group: ApiGroupId): string {
  const name: string = escapeHtmlText(section.name);
  return section.html
    .replace(/<h2>([\s\S]*?)<\/h2>/g, (_heading: string, text: string): string => `<h3>${name} ${text.trim().toLowerCase()}</h3>`)
    .replace(/href="#(api-[^"]+)"/g, (whole: string, id: string): string => {
      const target: ApiGroupId | undefined = API_GROUP_BY_SECTION_ID.get(id);
      return target == null || target === group ? whole : `href="${apiGroupPath(target)}#${id}"`;
    });
}

function ReferenceCard({
  section,
  group,
}: {
  section: ApiReferenceSection;
  group: ApiGroupId;
}): React.ReactElement {
  return (
    <article
      id={section.id}
      className="ht-api scroll-mt-24 rounded-lg border border-white/[0.07] bg-white/[0.015] p-5"
    >
      <div className="mb-3 flex items-baseline gap-2.5 max-[760px]:flex-wrap max-[760px]:gap-x-2.5 max-[760px]:gap-y-1">
        <h2 className="max-[760px]:min-w-0 max-[760px]:break-words font-mono text-[15px] font-medium text-stone-50">
          {section.name}
        </h2>
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-stone-500">
          {section.kind}
        </span>
      </div>
      <div
        dangerouslySetInnerHTML={{ __html: labelReferenceTableCells(adaptReferenceHtml(section, group)) }}
      />
    </article>
  );
}

const API_GROUP_LEADS: Readonly<Record<ApiGroupId, React.ReactNode>> = {
  renderer: (
    <>
      The <Code>TilingRenderer</Code> component and its props, the tile and
      custom render-prop contract, the pane primitives for a{" "}
      <Code>renderTile</Code> of your own, drag and drop types, and folding.
    </>
  ),
  layout: (
    <>
      The layout tree node kinds you own in state, the config,{" "}
      <Code>queryTilingLayout</Code> for reading structure back out, and the
      helpers that save, load and repair a layout.
    </>
  ),
  theming: (
    <>
      Built-in themes, per-pane accents, the theme provider,{" "}
      <Code>useTilingTheme</Code> for reading tokens inside a custom pane, the
      tab-strip themes and the CSS custom properties.
    </>
  ),
  interaction: (
    <>
      The imperative command handle and the typed command union you dispatch from
      your own controls (with <Code>canRun</Code> to ask first), the interaction
      capabilities and presets, the keymap, and <Code>isCommandEnabled</Code>{" "}
      with the command gates for what the capabilities allow at all.
    </>
  ),
  workspaces: (
    <>
      Several layouts over one tile pool: the workspace set and its pure
      operations, the tabs hook, the set controller, saving and repairing a set,
      swipe input, transitions and the page stage.
    </>
  ),
};

function ApiGroupBody({ group }: { group: ApiGroupId }): React.ReactElement {
  return (
    <>
      <SectionLead>{API_GROUP_LEADS[group]}</SectionLead>
      <SectionLead>
        Generated from the library&rsquo;s TSDoc; every entry is part of the
        supported consumer contract. The guides are the way in; the{" "}
        <Link href={DOCS_API_PATH}>A to Z index</Link> lists every symbol.
      </SectionLead>
      <div className="flex flex-col gap-5">
        {(API_SECTIONS_BY_GROUP.get(group) ?? []).map(
          (section): React.ReactElement => (
            <ReferenceCard key={section.id} section={section} group={group} />
          ),
        )}
      </div>
    </>
  );
}

function ApiIndexBody({ navigate }: { navigate?: (to: string) => void }): React.ReactElement {
  return (
    <>
      <SectionLead>
        The generated per-symbol reference for the curated public API surface,
        produced from the library&rsquo;s source TSDoc via API Extractor and API
        Documenter. This is a{" "}
        <em className="not-italic text-stone-200">fallback</em> — reach for it
        once you already know a symbol name; the{" "}
        <Link href={DOCS_HUB_PATH}>guides</Link> are the way in. Internal and
        devtools-only symbols are excluded, so every entry is part of the
        supported consumer contract. The full machine-readable report lives in
        the <Link href={API_REFERENCE_URL}>API report</Link>.
      </SectionLead>
      <section className="flex flex-col gap-4 scroll-mt-24" id="api-pages">
        <h2 className="font-display text-[22px] font-medium leading-tight text-stone-50">
          Pages by subject
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {API_GROUP_IDS.map((group): React.ReactElement | null => {
            const page: DocsPageEntry | undefined = docsPageByPath(apiGroupPath(group));
            if (page == null) {
              return null;
            }
            return (
              <PageLink
                key={group}
                href={page.path}
                navigate={navigate}
                className="flex flex-col gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.015] p-4 transition-colors hover:border-amber-300/40"
              >
                <span className="text-[14px] font-medium text-amber-100">
                  {page.navLabel}{" "}
                  <span className="font-mono text-[11px] text-stone-500">
                    {(API_SECTIONS_BY_GROUP.get(group) ?? []).length}
                  </span>
                </span>
                <span className="text-[13px] leading-[1.6] text-stone-400">{page.summary}</span>
              </PageLink>
            );
          })}
        </div>
      </section>
      <section className="flex flex-col gap-4 scroll-mt-24" id="api-a-to-z">
        <h2 className="font-display text-[22px] font-medium leading-tight text-stone-50">
          A to Z
        </h2>
        <ul className="grid gap-x-6 gap-y-1 font-mono text-[12px] sm:grid-cols-2 xl:grid-cols-3">
          {API_REFERENCE_SECTIONS.map(
            (section): React.ReactElement => (
              <li key={section.id} id={section.id} className="scroll-mt-24 truncate">
                <a
                  href={referenceHref(section)}
                  className="text-amber-200/90 transition-colors hover:text-amber-100"
                >
                  {section.name}
                </a>{" "}
                <span className="text-[10px] uppercase tracking-[0.16em] text-stone-600">
                  {section.kind}
                </span>
              </li>
            ),
          )}
        </ul>
      </section>
    </>
  );
}

function ChangelogInlineView({
  inline,
}: {
  inline: ChangelogInline;
}): React.ReactElement {
  if (inline.kind === "code") {
    return <Code>{inline.text}</Code>;
  }
  if (inline.kind === "strong") {
    return <strong className="font-medium text-stone-100">{inline.text}</strong>;
  }
  if (inline.kind === "link") {
    return <Link href={inline.href}>{inline.text}</Link>;
  }
  return <>{inline.text}</>;
}

function ChangelogInlines({
  inlines,
}: {
  inlines: ReadonlyArray<ChangelogInline>;
}): React.ReactElement {
  return (
    <>
      {inlines.map(
        (inline: ChangelogInline, index: number): React.ReactElement => (
          <ChangelogInlineView key={`${inline.kind}-${index}`} inline={inline} />
        ),
      )}
    </>
  );
}

function ChangelogBlockView({
  block,
}: {
  block: ChangelogBlock;
}): React.ReactElement {
  if (block.kind === "heading") {
    return (
      <h3 className="font-display text-[16px] font-medium text-stone-100">
        {block.text}
      </h3>
    );
  }
  if (block.kind === "paragraph") {
    return (
      <p className="max-w-[68ch] text-[13px] leading-[1.7] text-stone-300/90">
        <ChangelogInlines inlines={block.inlines} />
      </p>
    );
  }
  if (block.kind === "code") {
    return <Pre>{block.text}</Pre>;
  }
  if (block.kind === "table") {
    // The API reference's table look (API_PROSE_STYLES), which stacks rows on a phone.
    const labels: ReadonlyArray<string> = block.header.map(changelogInlinesText);
    return (
      <div className="ht-api">
        <div className="ht-api-table" tabIndex={0} role="region" aria-label="Changelog table">
          <table>
            <thead>
              <tr>
                {block.header.map(
                  (cell: ChangelogCell, index: number): React.ReactElement => (
                    <th key={index} scope="col">
                      <ChangelogInlines inlines={cell} />
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {block.rows.map(
                (row: ReadonlyArray<ChangelogCell>, rowIndex: number): React.ReactElement => (
                  <tr key={rowIndex}>
                    {row.map(
                      (cell: ChangelogCell, index: number): React.ReactElement => (
                        <td key={index} data-label={labels[index] ?? ""}>
                          <ChangelogInlines inlines={cell} />
                        </td>
                      ),
                    )}
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
  const ListTag: "ol" | "ul" = block.ordered ? "ol" : "ul";
  return (
    <ListTag className="flex flex-col gap-2.5">
      {block.bullets.map(
        (bullet: ChangelogBullet, index: number): React.ReactElement => (
          <li
            key={index}
            className="flex flex-col gap-1.5 border-l border-white/[0.08] pl-3"
          >
            {bullet.isBreaking ? (
              <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-rose-300/85">
                breaking
              </span>
            ) : null}
            <span className="max-w-[68ch] text-[13px] leading-[1.65] text-stone-300/90">
              {block.ordered ? (
                <span className="font-mono text-stone-500">{`${index + 1}. `}</span>
              ) : null}
              <ChangelogInlines inlines={bullet.inlines} />
            </span>
          </li>
        ),
      )}
    </ListTag>
  );
}

function ChangelogReleaseView({
  release,
}: {
  release: ChangelogRelease;
}): React.ReactElement {
  return (
    <article className="flex flex-col gap-3 scroll-mt-24" id={release.id}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-display text-[19px] font-medium text-stone-100">
          {release.versionLabel}
        </h2>
        {release.date !== null ? (
          <span className="font-mono text-[11px] tracking-[0.08em] text-stone-500">
            {release.date}
          </span>
        ) : null}
      </div>
      {release.blocks.map(
        (block: ChangelogBlock, index: number): React.ReactElement => (
          <ChangelogBlockView key={`${release.id}-${block.kind}-${index}`} block={block} />
        ),
      )}
    </article>
  );
}

function ChangelogBody(): React.ReactElement {
  return (
    <>
      <SectionLead>
        Newest first, including Unreleased. Calendar versioning (
        <Code>YY.M.R</Code>) cannot signal a SemVer major — breaking changes are
        flagged in the notes below, not by the version number. This page renders{" "}
        <Link href={CHANGELOG_URL}>packages/hypr-tiling/CHANGELOG.md</Link>{" "}
        directly.
      </SectionLead>
      <div className="flex flex-col gap-8">
        {CHANGELOG_RELEASES.map(
          (release: ChangelogRelease): React.ReactElement => (
            <ChangelogReleaseView key={release.id} release={release} />
          ),
        )}
      </div>
    </>
  );
}

// Phone-only type floor for the docs page chrome and guides (the page's many
// one-off `text-[Npx]` classes keep their desktop sizes): body-size text goes
// to 14px, the small mono labels to 12px, and long identifiers wrap instead of
// pushing the page sideways. Scoped by `.ht-docs`; the live demos use their own
// styles and are left alone.
const DOCS_PHONE_STYLES: string = `
@media (max-width: 760px) {
  .ht-docs [class*="text-[11px]"], .ht-docs [class*="text-[11.5px]"], .ht-docs [class*="text-[12px]"], .ht-docs [class*="text-[13px]"] { font-size: 14px; }
  .ht-docs [class*="text-[9px]"], .ht-docs [class*="text-[10px]"] { font-size: 12px; }
  .ht-docs :not(pre) > code { white-space: normal; overflow-wrap: anywhere; }
  .ht-docs header nav a[class] { font-size: 12px; }
}
`;

const API_PROSE_STYLES: string = `
.ht-api p { margin: 0 0 0.75rem; font-size: 13px; line-height: 1.7; color: rgb(214 211 209 / 0.9); }
.ht-api p:last-child { margin-bottom: 0; }
.ht-api h3 { margin: 1.25rem 0 0.5rem; font-family: Fraunces, ui-serif, Georgia, serif; font-size: 15px; font-weight: 500; color: rgb(250 250 249); }
.ht-api a { color: rgb(253 230 138); text-decoration: underline; text-decoration-color: rgb(251 191 36 / 0.4); text-underline-offset: 3px; }
.ht-api a:hover { color: rgb(254 243 199); }
.ht-api code { font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 12px; color: rgb(253 230 138 / 0.92); }
.ht-api pre { overflow-x: auto; margin: 0.5rem 0 0.9rem; border-radius: 0.5rem; border: 1px solid rgb(255 255 255 / 0.08); background: #0a0b0d; padding: 0.85rem 0.9rem; }
.ht-api pre code { color: rgb(214 211 209); font-size: 12px; line-height: 1.65; }
.ht-api-table { max-width: 100%; overflow-x: auto; margin: 0.5rem 0 0.9rem; }
.ht-api .ht-api-table table { margin: 0; }
.ht-api table { width: 100%; border-collapse: collapse; margin: 0.5rem 0 0.9rem; font-size: 12px; }
.ht-api th, .ht-api td { border: 1px solid rgb(255 255 255 / 0.08); padding: 0.45rem 0.6rem; text-align: left; vertical-align: top; }
.ht-api th { color: rgb(214 211 209); font-weight: 500; background: rgb(255 255 255 / 0.02); }
.ht-api th p, .ht-api td p { margin: 0; font-size: 12px; }
.ht-api ul, .ht-api ol { margin: 0 0 0.75rem; padding-left: 1.15rem; font-size: 13px; line-height: 1.7; color: rgb(214 211 209 / 0.9); }
@media (max-width: 760px) {
  .ht-api p, .ht-api ul, .ht-api ol, .ht-api table, .ht-api th p, .ht-api td p { font-size: 14px; }
  .ht-api code, .ht-api pre code { font-size: 14px; overflow-wrap: anywhere; }
  .ht-api pre code { overflow-wrap: normal; }
  .ht-api table, .ht-api tbody, .ht-api tr, .ht-api td { display: block; width: 100%; }
  .ht-api thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .ht-api tr { margin: 0 0 0.6rem; padding: 0.25rem 0.75rem; border: 1px solid rgb(255 255 255 / 0.08); border-radius: 0.5rem; }
  .ht-api td { border: 0; padding: 0.4rem 0; }
  .ht-api td:empty { display: none; }
  .ht-api td + td { border-top: 1px solid rgb(255 255 255 / 0.05); }
  .ht-api td::before { content: attr(data-label); display: block; margin-bottom: 0.15rem; font: 500 12px/1.4 "JetBrains Mono", ui-monospace, monospace; letter-spacing: 0.14em; text-transform: uppercase; color: rgb(168 162 158); }
  .ht-api a { overflow-wrap: anywhere; }
}
`;

// --- Numbered quickstart step ---------------------------------------------

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2.5">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-amber-300/40 bg-amber-300/[0.08] font-mono text-[11px] text-amber-100">
          {n}
        </span>
        <h2 className="font-display text-[17px] font-medium text-stone-100">
          {title}
        </h2>
      </div>
      <div className="flex flex-col gap-2.5 border-l border-white/[0.08] pl-[1.85rem]">
        {children}
      </div>
    </div>
  );
}

// --- Concepts card --------------------------------------------------------

function ConceptCard({
  id,
  term,
  children,
}: {
  id: string;
  term: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div
      id={id}
      className="flex scroll-mt-24 flex-col gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.015] p-4"
    >
      <h2 className="text-[13px] font-medium text-stone-100">{term}</h2>
      <span className="max-w-[62ch] text-[12px] leading-[1.7] text-stone-400">
        {children}
      </span>
    </div>
  );
}

// --- Page frame -------------------------------------------------------------

function Breadcrumbs({
  page,
  navigate,
}: {
  page: DocsPageEntry;
  navigate?: (to: string) => void;
}): React.ReactElement | null {
  if (page.kind === "hub") {
    return <Eyebrow>consumer documentation</Eyebrow>;
  }
  const trail: Array<{ readonly href: string; readonly label: string }> = [
    { href: DOCS_HUB_PATH, label: "Docs" },
  ];
  if (page.kind === "api-group") {
    trail.push({ href: DOCS_API_PATH, label: "API reference" });
  }
  return (
    <nav aria-label="Breadcrumb" className="font-mono text-[10px] uppercase tracking-[0.24em] text-stone-500">
      {trail.map(
        (crumb): React.ReactElement => (
          <React.Fragment key={crumb.href}>
            <PageLink
              href={crumb.href}
              navigate={navigate}
              className="text-amber-300/70 transition-colors hover:text-amber-100"
            >
              {crumb.label}
            </PageLink>
            <span aria-hidden className="px-2 text-stone-600">
              /
            </span>
          </React.Fragment>
        ),
      )}
      <span>{page.navLabel}</span>
    </nav>
  );
}

// "Used in": the use-case pages about the same job, shown while they are live
// (the content index lists only the pages this build shows).
function RelatedPages({ page }: { page: DocsPageEntry }): React.ReactElement | null {
  const live = (page.related ?? []).filter((related): boolean =>
    CONTENT_INDEX.some((entry: ContentIndexEntry): boolean => entry.path === related.href),
  );
  if (live.length === 0) {
    return null;
  }
  return (
    <p className="max-w-[62ch] text-[13px] leading-[1.7] text-stone-400">
      Put to work in{" "}
      {live.map(
        (related, index): React.ReactElement => (
          <React.Fragment key={related.href}>
            {index > 0 ? " and " : null}
            <Link href={related.href}>{related.label}</Link>
          </React.Fragment>
        ),
      )}
      .
    </p>
  );
}

function PrevNext({
  page,
  navigate,
}: {
  page: DocsPageEntry;
  navigate?: (to: string) => void;
}): React.ReactElement | null {
  const index: number = DOCS_GUIDE_PAGES.findIndex((candidate): boolean => candidate.path === page.path);
  if (index < 0) {
    return null;
  }
  const previous: DocsPageEntry | undefined = DOCS_GUIDE_PAGES[index - 1];
  const next: DocsPageEntry | undefined = DOCS_GUIDE_PAGES[index + 1];
  const linkClass: string =
    "flex min-h-11 flex-col gap-0.5 rounded-lg border border-white/[0.07] px-4 py-3 transition-colors hover:border-amber-300/40";
  return (
    <nav aria-label="Guides" className="grid gap-3 border-t border-white/[0.08] pt-6 sm:grid-cols-2">
      {previous != null ? (
        <PageLink href={previous.path} navigate={navigate} className={linkClass}>
          <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-stone-500">Previous</span>
          <span className="text-[14px] text-amber-100">{previous.navLabel}</span>
        </PageLink>
      ) : (
        <span />
      )}
      {next != null ? (
        <PageLink href={next.path} navigate={navigate} className={`${linkClass} sm:text-right`}>
          <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-stone-500">Next</span>
          <span className="text-[14px] text-amber-100">{next.navLabel}</span>
        </PageLink>
      ) : null}
    </nav>
  );
}

// --- The hub ------------------------------------------------------------------
// A short page that links every docs page. Each card carries the old anchor id
// its page took over from the single-page docs, so an old `/docs#howto-…` link
// still lands on the right card without JavaScript (with it, the head script
// in docs-head.ts moves the reader to the page itself).

function HubCards({
  pages,
  navigate,
}: {
  pages: ReadonlyArray<DocsPageEntry>;
  navigate?: (to: string) => void;
}): React.ReactElement {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {pages.map(
        (page): React.ReactElement => (
          <div key={page.path} id={page.oldIds[0]} className="scroll-mt-24">
            <PageLink
              href={page.path}
              navigate={navigate}
              className="flex h-full flex-col gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.015] p-4 transition-colors hover:border-amber-300/40"
            >
              <span className="text-[14px] font-medium text-amber-100">{page.navLabel}</span>
              <span className="text-[13px] leading-[1.6] text-stone-400">{page.description}</span>
            </PageLink>
          </div>
        ),
      )}
    </div>
  );
}

function HubSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <section className="flex flex-col gap-4 scroll-mt-24" id={id}>
      <h2 className="font-display text-[22px] font-medium leading-tight text-stone-50">{title}</h2>
      {children}
    </section>
  );
}

function HubBody({ navigate }: { navigate?: (to: string) => void }): React.ReactElement {
  const guides: ReadonlyArray<DocsPageEntry> = DOCS_PAGES.filter(
    (page): boolean => page.navGroup === "guides",
  );
  const learn: ReadonlyArray<DocsPageEntry> = DOCS_PAGES.filter((page): boolean => page.navGroup === "learn");
  const reference: ReadonlyArray<DocsPageEntry> = DOCS_PAGES.filter(
    (page): boolean => page.navGroup === "reference",
  );
  const quickstart: ReadonlyArray<DocsPageEntry> = DOCS_PAGES.filter(
    (page): boolean => page.navGroup === "start" && page.kind !== "hub",
  );
  return (
    <>
      <div id="overview" className="scroll-mt-24">
        <SectionLead>
          {PACKAGE_NAME} is a controlled tiling renderer for React: you own a
          layout tree in state, and the component drags, drops, resizes, groups
          and keyboard-controls its panes at runtime. Start with the quickstart,
          then pick the guide for what you want to do. These docs cover only the
          public API; contributors working on the library start from{" "}
          <Code>CONTRIBUTING.md</Code>.
        </SectionLead>
      </div>
      <HubSection id="get-started" title="Get started">
        <HubCards pages={quickstart} navigate={navigate} />
      </HubSection>
      <HubSection id="howto" title="How do I…">
        <SectionLead>
          Each guide is an outcome you want, a complete snippet that compiles
          against the current public API, the two or three knobs that matter, and
          where to look next.
        </SectionLead>
        <HubCards pages={guides} navigate={navigate} />
      </HubSection>
      <HubSection id="learn" title="Concepts, examples and releases">
        <HubCards pages={learn} navigate={navigate} />
      </HubSection>
      <HubSection id="api" title="API reference">
        <HubCards pages={reference} navigate={navigate} />
      </HubSection>
    </>
  );
}

function NotFoundBody({ navigate }: { navigate?: (to: string) => void }): React.ReactElement {
  return (
    <SectionLead>
      There is no docs page at this address. The{" "}
      <PageLink href={DOCS_HUB_PATH} navigate={navigate} className="text-amber-200 underline">
        docs overview
      </PageLink>{" "}
      links every page.
    </SectionLead>
  );
}

function PageBody({
  page,
  navigate,
}: {
  page: DocsPageEntry;
  navigate?: (to: string) => void;
}): React.ReactElement {
  switch (page.kind) {
    case "hub":
      return <HubBody navigate={navigate} />;
    case "concepts":
      return <ConceptsBody />;
    case "examples":
      return <ExamplesBody />;
    case "changelog":
      return <ChangelogBody />;
    case "api-index":
      return <ApiIndexBody navigate={navigate} />;
    case "api-group":
      return <ApiGroupBody group={page.key as ApiGroupId} />;
    case "guide": {
      if (page.key === "quickstart") {
        return <QuickstartBody />;
      }
      const Body: (() => React.ReactElement) | undefined = GUIDE_BODIES[page.key];
      return Body != null ? <Body /> : <NotFoundBody navigate={navigate} />;
    }
  }
}

/**
 * One docs page inside the shared frame. `path` is the page's path (`/docs`,
 * `/docs/quickstart`); a path with no page renders the docs not-found body.
 * The router keys this component by path, so moving to another docs page
 * mounts it fresh (scroll-spy and hash handling start over).
 */
export function DocsPage({
  path = DOCS_HUB_PATH,
  navigate,
}: {
  path?: string;
  navigate?: (to: string) => void;
}): React.ReactElement {
  const page: DocsPageEntry | undefined = docsPageByPath(path);
  const railLeaves: ReadonlyArray<NavLeaf> = railLeavesOf(page);
  const order: ReadonlyArray<string> = React.useMemo(
    (): ReadonlyArray<string> => railLeaves.map((leaf): string => leaf.id),
    [railLeaves],
  );
  const activeId = useScrollSpy(order);

  React.useEffect((): void => {
    const raw: string = window.location.hash;
    if (raw.length < 2) {
      return;
    }
    const id: string = raw.slice(1);
    const target: HTMLElement | null = document.getElementById(id);
    if (target == null) {
      return;
    }
    const reduceMotion: boolean = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    target.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  }, []);
  return (
    <div className="ht-docs min-h-screen bg-[#0c0d0f] font-sans text-stone-100">
      <style dangerouslySetInnerHTML={{ __html: API_PROSE_STYLES + DOCS_PHONE_STYLES }} />
      <DocsNav navigate={navigate} />
      <div className="mx-auto grid max-w-[92rem] grid-cols-1 gap-10 px-5 py-10 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_200px]">
        <Sidebar currentPath={path} navigate={navigate} />
        <main className="flex min-w-0 flex-col gap-10">
          <article className="flex min-w-0 flex-col gap-6">
            <header className="flex flex-col gap-3">
              {page != null ? <Breadcrumbs page={page} navigate={navigate} /> : null}
              <h1 className="font-display text-[clamp(2rem,3vw,2.6rem)] font-medium leading-[1.05] tracking-[-0.015em] text-stone-50">
                {page?.h1 ?? "Page not found"}
              </h1>
            </header>
            {page != null ? <PageBody page={page} navigate={navigate} /> : <NotFoundBody navigate={navigate} />}
            {page != null ? <RelatedPages page={page} /> : null}
            {page != null ? <PrevNext page={page} navigate={navigate} /> : null}
          </article>
          <DocsFooter />
        </main>
        <OnThisPage leaves={railLeaves} heading={page?.navLabel ?? ""} activeId={activeId} />
      </div>
    </div>
  );
}

function DocsFooter(): React.ReactElement {
  return (
    <footer className="border-t border-white/[0.08] pt-6 text-[12px] leading-[1.7] text-stone-500">
      hypr-tiling follows calendar versioning; breaking changes and release
      notes live in the{" "}
      <Link href="/docs/changelog">Changelog</Link>
      {" · "}
      <Link href={CHANGELOG_URL}>CHANGELOG.md</Link>. Source-available under{" "}
      <Link href={LICENSE_URL}>{LICENSE_NAME}</Link> · free commercial use ·
      no competing use.
    </footer>
  );
}

// The quickstart: the golden path, numbered + runnable, under a live result.
function QuickstartBody(): React.ReactElement {
  return (
    <>
          <div className="flex flex-col gap-5" id="quickstart">
            <SectionLead>
              {PACKAGE_NAME} is a controlled tiling renderer: you own a layout
              tree in state, and the component drags, drops, resizes, groups,
              and keyboard-controls its panes at runtime. The three steps below
              give you the working, resizable layout shown here — the guides
              take it from there.
            </SectionLead>
            <DemoFrame height={260}>
              <Quickstart />
            </DemoFrame>
          </div>
          <div className="flex flex-col gap-4">
            <SectionLead>
              Three steps to the layout above. Every step is runnable; there are
              no concept detours here — those come after, only as needed.
            </SectionLead>
            <Step n={1} title="Install">
              <SectionLead>
                Add the package and its React 19 peers.
              </SectionLead>
              <Pre>{INSTALL_SNIPPET}</Pre>
              <div className={PHONE_LINK_TAP_CLASS}>
                <SectionLead>
                  <Link href={NPM_URL}>{PACKAGE_NAME} on npm</Link>
                </SectionLead>
              </div>
            </Step>
            <Step n={2} title="Let Tailwind scan the package for the built-in themes">
              <SectionLead>
                Layout works without Tailwind, but the default look doesn&apos;t:
                the built-in themes, including the default that step 3 uses, are
                Tailwind classes in the package&apos;s <Code>dist</Code>. Add that
                directory to your Tailwind <Code>content</Code> globs (or an{" "}
                <Code>@source</Code> line in v4), or their colours, borders and
                focus frame get purged. Skip this step only if your own theme uses
                no Tailwind classes.
              </SectionLead>
              <Pre>{TAILWIND_CONTENT_SNIPPET}</Pre>
            </Step>
            <Step n={3} title="Render a controlled TilingRenderer">
              <SectionLead>
                Own the layout tree in state, pass a <Code>config</Code>, and apply
                every edit the renderer reports through <Code>onLayoutChange</Code>.
                This is the exact source behind the live panes above — drag a
                header to rearrange, drag the divider to resize.
              </SectionLead>
              <ExampleSource id="quickstart" />
            </Step>
            <SectionLead>
              Next: paint your own pane content in{" "}
              <Link href="/docs/render-pane-content">Render your own content</Link>, then
              skim <Link href="/docs/concepts">Concepts</Link> when you want the mental
              model.
            </SectionLead>
          </div>
    </>
  );
}

// The "How do I…" recipes, one page each, by the recipe's old anchor id
// (docs-pages.ts `key`): outcome-framed, never API enumeration.
const GUIDE_BODIES: Readonly<Record<string, () => React.ReactElement>> = {
  "howto-initial-layout": (): React.ReactElement => (
            <HowTo
              id="howto-initial-layout"
              title="Define the initial layout"
              goal={
                <>
                  Describe the starting arrangement as a plain, serialisable tree
                  you own in state — a leaf holds one tile, a split divides space
                  by a ratio, a group stacks leaves behind a tab strip.
                </>
              }
              exampleId="initial-layout"
              knobs={
                <>
                  Every node needs a stable <Code>id</Code>; a leaf&rsquo;s{" "}
                  <Code>tileId</Code> points into your <Code>tiles</Code>. Splits
                  carry an <Code>axis</Code> (<Code>"horizontal"</Code> /{" "}
                  <Code>"vertical"</Code>) and a <Code>ratio</Code> in{" "}
                  <Code>[0,1]</Code>; groups carry an <Code>activeMemberId</Code>.
                  The whole object is JSON — persist and restore it verbatim.
                </>
              }
              symbols={[
                "TilingLayoutNode",
                "TilingLeafNode",
                "TilingSplitNode",
                "TilingGroupNode",
                "TilingTile",
              ]}
            />
  ),
  "howto-render-tile": (): React.ReactElement => (
            <HowTo
              id="howto-render-tile"
              title="Render your own content in a pane"
              goal={
                <>
                  Take over what each pane draws with a <Code>renderTile</Code>{" "}
                  callback while the renderer keeps owning layout, resize, and drag.
                </>
              }
              exampleId="render-tile"
              demo={<RenderTileExample />}
              knobs={
                <>
                  Root the pane on <Code>TilingPaneRoot</Code>, which carries{" "}
                  <Code>data-leaf-id</Code> (the renderer finds the pane by it
                  for the drag, the focus and the measure, and warns once in
                  development for a pane without it) and the focus and hover
                  handlers; make the header a <Code>TilingDragHandle</Code> and
                  the body a <Code>TilingPaneBody</Code>. By hand, any element
                  with <Code>data-leaf-id</Code> and the handlers is a root, as
                  the example&apos;s second pane shows. Everything else on{" "}
                  <Code>TilingRenderTileProps</Code> (<Code>isFocused</Code>,{" "}
                  <Code>isMaximized</Code>, the <Code>tile</Code> payload) is
                  presentation state you style from. <Code>renderTile</Code> is a{" "}
                  full-pane render prop, not a content slot — to draw your own
                  header, buttons, and frame, see{" "}
                  <Link href="/docs/custom-pane-chrome">
                    Render your own pane frame &amp; header
                  </Link>
                  .
                </>
              }
              symbols={["TilingRenderTileProps", "TilingRendererProps", "TilingTile"]}
            />
  ),
  "howto-custom-chrome": (): React.ReactElement => (
            <HowTo
              id="howto-custom-chrome"
              title="Render your own pane frame & header (full custom look-and-feel)"
              goal={
                <>
                  Own the ENTIRE pane, not just its body: draw your own frame,
                  header, and controls, and wire them to the renderer&rsquo;s drag,
                  maximize, focus, and grouping handlers. Same generic{" "}
                  <Code>renderTile</Code> prop as above — it returns the whole pane
                  and hands you every interaction handle and state flag — no
                  extra host-only prop is involved.
                </>
              }
              exampleId="custom-chrome"
              demo={<CustomChromeExample />}
              knobs={
                <>
                  Easiest path: the optional helper primitives.{" "}
                  <Code>TilingPaneRoot</Code> spreads{" "}
                  <Code>data-leaf-id</Code> + the focus/hover handlers,{" "}
                  <Code>TilingDragHandle</Code> wires the drag pickup with{" "}
                  <Code>touch-action: pinch-zoom</Code> and the Alt/Opt+click group
                  toggle, <Code>TilingPaneAction</Code> is a header button that
                  stops propagation so it never starts a drag or steals focus, and{" "}
                  <Code>TilingPaneBody</Code> renders its children only in{" "}
                  <Code>"render-content"</Code> mode. They encode the wiring rules
                  so a custom pane can&rsquo;t get them wrong; the raw{" "}
                  <Code>renderTile</Code> args remain the full escape hatch. By
                  hand: root on any element with <Code>data-leaf-id</Code> (the
                  renderer finds the pane by it) and forward{" "}
                  <Code>onFocus</Code>, <Code>onPointerMove</Code>,{" "}
                  <Code>onPointerLeave</Code>. Put <Code>onHandlePointerDown</Code>{" "}
                  on your header, expose <Code>onToggleMaximize</Code>, and add
                  grouping via a title-bar group icon, Alt/Opt+click (
                  <Code>onToggleMultiSelect</Code> +{" "}
                  <Code>onGroupMultiSelection</Code>, gate the click with{" "}
                  <Code>isMultiSelectModifierActive</Code>), or drag a header onto
                  a title bar (<Code>groupDropTargetRef</Code>). Style from the state
                  flags (<Code>isFocused</Code>, <Code>isMaximized</Code>,{" "}
                  <Code>isDragSource</Code>) and compose with theme tokens from{" "}
                  <Code>useTilingTheme()</Code> (<Code>resolveAccentText</Code>,{" "}
                  <Code>resolveFocusFrame</Code>). Render the body only when{" "}
                  <Code>paneBodyRenderMode</Code> is <Code>"render-content"</Code>.
                  A dragged pane is your own pane, lifted and held under the
                  pointer (<Code>isDragSource</Code> is true), so it keeps its
                  look and state through the drag. The homepage&rsquo;s own tiles
                  are built exactly this way — and the &ldquo;panes&rdquo; switch on
                  the homepage flips them to a light minimalist variant built with
                  these primitives.
                </>
              }
              symbols={[
                "TilingRenderTileProps",
                "TilingPaneRoot",
                "TilingDragHandle",
                "TilingPaneAction",
                "TilingPaneBody",
                "TilingPaneTitleBarContent",
                "useTilingTheme",
                "TilingTheme",
                "isMultiSelectModifierActive",
                "TilingPaneBodyRenderMode",
              ]}
            />
  ),
  "howto-theming": (): React.ReactElement => (
            <HowTo
              id="howto-theming"
              title="Theme & color panes"
              goal={
                <>
                  Restyle the whole surface with a built-in theme, or give an
                  individual pane its own accent — switching is live, with no
                  remount.
                </>
              }
              exampleId="theming"
              demo={<ThemingExample />}
              knobs={
                <>
                  Set <Code>themeId</Code> (<Code>"neon-terminal"</Code> /{" "}
                  <Code>"clean-flat"</Code> / <Code>"mosaic"</Code>) for the whole
                  renderer; set <Code>tile.accent</Code> for one pane.{" "}
                  <Code>useTilingTheme()</Code> reads the active theme inside a
                  pane; <Code>resolveTilingTheme</Code> maps an id to its token
                  object for <Code>TilingThemeProvider</Code>. Theme class
                  tokens stay literal strings (Tailwind JIT) — that is not a
                  portal constraint. Host CSS variables, <Code>data-theme</Code>,
                  or a scoped <Code>dark</Code> class on a wrapper must pass
                  that wrapper as <Code>overlayPortalContainer</Code> (element
                  or thunk; default <Code>document.body</Code>) so the drag
                  cursor inherits them. The container must not sit under a{" "}
                  <Code>transform</Code> / <Code>filter</Code> /{" "}
                  <Code>backdrop-filter</Code> / <Code>contain: paint</Code>{" "}
                  ancestor; the cursor&rsquo;s z-index 230 is relative to that
                  stacking context.
                </>
              }
              symbols={[
                "TilingThemeProvider",
                "useTilingTheme",
                "resolveTilingTheme",
                "TilingThemeId",
                "TilingTheme",
                "TilingRendererProps",
              ]}
            />
  ),
  "howto-custom-theme": (): React.ReactElement => (
            <HowTo
              id="howto-custom-theme"
              title="Give the renderer your own look"
              goal={
                <>
                  Restyle panes, headers, dividers and tab strips, and set the
                  colours of the swap mark and, once you use workspaces, of a
                  workspace swipe.
                </>
              }
              exampleId="custom-theme"
              knobs={
                <>
                  The renderer takes its look through three channels. A{" "}
                  <Code>TilingTheme</Code> passed as <Code>theme</Code> holds
                  Tailwind class strings; make one by spreading a built-in
                  theme from <Code>resolveTilingTheme</Code> and replacing
                  fields. Your
                  Tailwind build must scan your own source for them, and this
                  package&apos;s <Code>dist</Code> for the built-in ones. A{" "}
                  <Code>TilingGroupTabStripTheme</Code> holds CSS values for
                  the group strip (<Code>interaction.grouping.groupTabStrip</Code>)
                  and the pane strip (<Code>interaction.paneSwitching.tabStrip</Code>).{" "}
                  <Code>tilingStyleVariables</Code> sets the CSS custom
                  properties listed in{" "}
                  <Link href="/docs/styling-contract">
                    Colour what the library draws
                  </Link>
                  . The theme
                  styles the default pane chrome; a <Code>renderTile</Code> of
                  your own draws its pane itself and reads the theme with{" "}
                  <Code>useTilingTheme</Code>.
                </>
              }
              symbols={[
                "TilingTheme",
                "resolveTilingTheme",
                "TilingGroupTabStripTheme",
                "tilingStyleVariables",
                "TilingStyleVariableValues",
              ]}
            />
  ),
  "howto-styling-contract": (): React.ReactElement => <StylingContract />,
  "howto-capabilities": (): React.ReactElement => (
    <>
            <HowTo
              id="howto-capabilities"
              title="Choose which interactions are allowed"
              goal={
                <>
                  Turn interactions on or off — nearly everything is enabled by
                  default, so you subtract what you don&rsquo;t want through one
                  prop.
                </>
              }
              exampleId="capabilities"
              demo={<CapabilitiesExample />}
              knobs={
                <>
                  Pass a partial <Code>TilingInteractionCapabilities</Code> to the{" "}
                  <Code>interaction</Code> prop, or spread a preset like{" "}
                  <Code>TILING_DASHBOARD_PRESET</Code> and override.{" "}
                  <Code>resolveInteractionCapabilities</Code> returns the
                  fully-defaulted shape when you need to read effective values.
                  Every interaction is on by default except{" "}
                  <Code>paneTitleBarControls.collapse</Code>,{" "}
                  <Code>folds.wheelSwipe</Code>,{" "}
                  <Code>maximize.titleBarDoubleClick</Code>,{" "}
                  <Code>grouping.swipeTabs</Code>, the workspace
                  swipes and transition (<Code>workspaces.switch</Code>),{" "}
                  <Code>workspaces.springLoad</Code> and the tab strip&rsquo;s
                  dev-only content toggle
                  (<Code>paneSwitching.showContentToggle</Code>); those are off
                  unless you ask for them.
                </>
              }
              symbols={[
                "TilingInteractionCapabilities",
                "TILING_DASHBOARD_PRESET",
                "resolveInteractionCapabilities",
                "TilingResizeCapability",
              ]}
            />
            <SectionLead>
              How a drag looks is set on the renderer, not in{" "}
              <Code>interaction</Code>. <Code>dragPreview</Code> picks how a
              held drop is shown: <Code>&quot;snap&quot;</Code> (the default)
              draws the layout the release would commit,{" "}
              <Code>&quot;indicator&quot;</Code> keeps the layout as it was and
              marks the place. It is more than a look: the drop zones are laid out once,
              at the lift, on the layout the preview draws, so the same pointer
              path can hold different places under the two (a release on a given
              place commits the same tree under either).{" "}
              <Code>heldLook</Code> picks how the dragged pane looks so it never
              hides what it is over (<Code>&quot;auto&quot;</Code>,{" "}
              <Code>&quot;title-bar&quot;</Code>,{" "}
              <Code>&quot;thumbnail&quot;</Code>, <Code>&quot;fade&quot;</Code>{" "}
              or <Code>&quot;none&quot;</Code>; a tile can set its own). The
              fade shows the drop indicator through the pane, so under snap it
              falls back to <Code>&quot;auto&quot;</Code>;{" "}
              <Code>heldLookForPreview</Code> tells a settings menu which looks
              apply. It changes drawing only. To let users drop a pane on your own UI
              outside the tiling (a tab, a side panel), report the hover with{" "}
              <Code>externalDragHover</Code> and take the pane in{" "}
              <Code>onExternalDrop</Code>; return <Code>false</Code> to refuse
              it. The home page sets <Code>dragPreview</Code> and{" "}
              <Code>heldLook</Code> from its drag switches. For both options in
              full, see{" "}
              <Link href="/docs/drag-look">Choose how a drag looks</Link>.
            </SectionLead>
            <ReferenceLinks symbols={["TilingDragPreview", "TilingHeldLook", "TilingRendererProps"]} />
    </>
  ),
  "howto-save-restore": (): React.ReactElement => (
            <HowTo
              id="howto-save-restore"
              title="Save & restore a layout"
              goal={
                <>
                  Persist the arrangement across reloads, and heal a saved tree
                  that no longer matches your tiles.
                </>
              }
              exampleId="save-restore"
              knobs={
                <>
                  <Code>createPersistedTilingLayout</Code> owns one storage key:{" "}
                  <Code>load()</Code> reads the saved tree, checks it against{" "}
                  <Code>expectedTileIds</Code> and returns a repaired copy, or
                  your <Code>fallbackLayout</Code> when nothing is saved or the
                  tree can&rsquo;t be repaired; <Code>commit()</Code> repairs and
                  saves what <Code>onLayoutChange</Code> reports;{" "}
                  <Code>reset()</Code> saves the fallback. A tree saved before
                  you added or removed a tile, or by an older release, is healed
                  this way, as this page heals its own saved workspaces. To store
                  the JSON elsewhere (your API, a database), pass a{" "}
                  <Code>storage</Code> with <Code>getItem</Code> /{" "}
                  <Code>setItem</Code> / <Code>removeItem</Code>, or call{" "}
                  <Code>assertLayoutIntegrity</Code> and{" "}
                  <Code>repairLayout</Code> from{" "}
                  <Code>@n-uf/hypr-tiling/engine</Code> yourself.
                </>
              }
              symbols={["createPersistedTilingLayout", "TilingLayoutNode", "TilingRendererProps"]}
            />
  ),
  "howto-save-restore-set": (): React.ReactElement => (
            <HowTo
              id="howto-save-restore-set"
              title="Save & restore a workspace set"
              goal={
                <>
                  Persist several workspaces across reloads, and repair a saved
                  set that no longer matches your tiles.
                </>
              }
              exampleId="save-restore-set"
              knobs={
                <>
                  <Code>createPersistedTilingWorkspaceSet</Code> owns one storage
                  key and a <Code>version</Code>. <Code>load()</Code> returns the
                  saved set and a <Code>status</Code>: <Code>sound</Code>,{" "}
                  <Code>repaired</Code> (with the <Code>reasons</Code> and{" "}
                  <Code>details</Code> of <Code>repairWorkspaceSet</Code>), or your{" "}
                  <Code>defaults</Code> when it is <Code>absent</Code>,{" "}
                  <Code>unreadable</Code> or <Code>outdated</Code>. It never
                  writes; <Code>commit()</Code> saves the set as given and removes
                  the key when it equals the defaults. Unlike the single-tree
                  helper, <Code>commit()</Code> does not repair: the set
                  operations keep a set sound. <Code>orphanTiles: &quot;ignore&quot;</Code>{" "}
                  keeps a closed tile closed; <Code>geometry</Code> also fits
                  split sizes to a container on load. Tabs of one app share the
                  key, and the last save wins. This page loads its own set this
                  way.
                </>
              }
              symbols={["createPersistedTilingWorkspaceSet", "parseWorkspaceSet", "repairWorkspaceSet"]}
            />
  ),
  "howto-workspaces": (): React.ReactElement => (
            <HowTo
              id="howto-workspaces"
              title="Run multiple workspaces over one tile pool"
              goal={
                <>
                  Switch between several saved arrangements that share the same
                  tiles — like a tiling window manager — without remounting panes
                  that exist in both workspaces.
                </>
              }
              exampleId="workspaces"
              demo={<WorkspacesExample />}
              demoHeight={320}
              knobs={
                <>
                  Pass <Code>workspaces</Code> +{" "}
                  <Code>onWorkspacesChange</Code> instead of{" "}
                  <Code>layout</Code> + <Code>onLayoutChange</Code>.{" "}
                  <Code>tiles</Code> is the whole pool (every tile any workspace
                  seats). Pair with <Code>useTilingWorkspaceTabs</Code> for
                  tablist ARIA, keyboard, and native tab drop targets (
                  <Code>tabs.rendererProps</Code>). Spread{" "}
                  <Code>WORKSPACE_KEY_BINDINGS</Code> into{" "}
                  <Code>interaction.keyBindings.bindings</Code> for default
                  chords; dispatch <Code>switch-workspace</Code>,{" "}
                  <Code>cycle-workspace</Code>,{" "}
                  <Code>move-leaf-to-workspace</Code>, and{" "}
                  <Code>reveal-tile</Code> through a{" "}
                  <Code>TilingCommandHandle</Code> ref. Opt into trackpad swipe,
                  slide/fade transition, and spring-loaded tab drop via{" "}
                  <Code>interaction.workspaces</Code>:{" "}
                  <Code>switch.wheelSwipe</Code> /{" "}
                  <Code>switch.touchSwipe</Code> (a swipe goes to the nearest
                  thing that way: content that can still scroll, then a folded
                  pane, then the workspace; a trackpad opens folded panes only
                  with <Code>interaction.folds.wheelSwipe</Code>; its numbers and an optional{" "}
                  <Code>modifier: &quot;meta&quot;</Code> are in{" "}
                  <Code>interaction.swipe</Code>),{" "}
                  <Code>switch.transition</Code> (default{" "}
                  <Code>&quot;none&quot;</Code>), <Code>switch.cues</Code> and{" "}
                  <Code>springLoad</Code>.{" "}
                  <Code>switch.cues</Code> sets what a swipe draws:{" "}
                  <Code>between</Code> under <Code>slide</Code>,{" "}
                  <Code>ends</Code> under <Code>slide</Code> and{" "}
                  <Code>fade</Code>; with <Code>transition: &quot;none&quot;</Code>{" "}
                  or under reduced motion nothing is drawn. <Code>between</Code>:{" "}
                  <Code>&quot;label&quot;</Code> (default), a 44 px shaded band
                  with the incoming workspace&apos;s name in a pill;{" "}
                  <Code>&quot;gap&quot;</Code>, a 32 px shaded band;{" "}
                  <Code>&quot;cards&quot;</Code>, both pages shrink a little,
                  framed; <Code>&quot;none&quot;</Code>, the two pages flush.{" "}
                  <Code>ends</Code>: <Code>&quot;wall&quot;</Code> (default), a
                  rubber band, a hatched strip and the word from{" "}
                  <Code>switch.endLabels</Code> (none by default);{" "}
                  <Code>&quot;hatch&quot;</Code>, without the word;{" "}
                  <Code>&quot;band&quot;</Code>, the rubber band alone. The
                  band, the pill and the card that stands in for the workspace
                  ahead take their colours from{" "}
                  <Code>tilingStyleVariables</Code> (see{" "}
                  <Link href="/docs/styling-contract">
                    Colour what the library draws
                  </Link>
                  ).{" "}
                  <Code>followMovedLeaf: true</Code> moves and switches in one{" "}
                  <Code>onWorkspacesChange</Code> (
                  <Code>onWorkspaceSwitch</Code>{" "}
                  <Code>via: &quot;tab-drop&quot;</Code>) — do not switch again
                  from <Code>onMoveLeaf</Code>. For a persisted document use{" "}
                  <Code>useTilingWorkspaceSetController</Code> (
                  <Code>value</Code> / <Code>onCommit</Code>, debounced tree
                  edits); to save a whole set across reloads see{" "}
                  <Link href="/docs/save-restore-workspaces">
                    Save &amp; restore a workspace set
                  </Link>
                  . For a page of your own that swipes between workspaces see{" "}
                  <Link href="/docs/page-swipe">Swipe a page of your own</Link>.
                  Set-wide orphan handling: <Code>orphanTiles</Code> +{" "}
                  <Code>onIntegrityIssues</Code>.
                </>
              }
              symbols={[
                "TilingWorkspaceSet",
                "useTilingWorkspaceTabs",
                "WORKSPACE_KEY_BINDINGS",
                "useTilingWorkspaceSetController",
                "useWorkspaceSwipe",
                "useTilingWorkspaceSwipe",
                "resolveCommandGates",
                "TilingCommandGates",
                "TilingWorkspaceSwitchVia",
              ]}
            />
  ),
  "howto-commands": (): React.ReactElement => (
            <HowTo
              id="howto-commands"
              title="Trigger actions from your own buttons"
              goal={
                <>
                  Drive the layout from a toolbar, menu, or any control you build —
                  split, group, resize, maximize — without touching the tree by
                  hand.
                </>
              }
              exampleId="commands"
              demo={<CommandsExample />}
              knobs={
                <>
                  Take the renderer&rsquo;s <Code>TilingCommandHandle</Code> with a
                  ref and call <Code>dispatch</Code> with a typed{" "}
                  <Code>TilingCommand</Code> (<Code>set-split-ratio</Code>,{" "}
                  <Code>toggle-split-axis</Code>, <Code>group-leaves</Code>, …). A
                  command targeting a disabled capability is a safe no-op, so you
                  never have to guard the happy path. To show a control only when
                  it would do something, see{" "}
                  <Link href="/docs/command-bar-shortcuts">
                    Build a command bar / shortcuts
                  </Link>
                  .
                </>
              }
              symbols={["TilingCommandHandle", "TilingCommand"]}
            />
  ),
  "howto-command-bar": (): React.ReactElement => (
            <HowTo
              id="howto-command-bar"
              title="Build a command bar / keyboard shortcuts"
              goal={
                <>
                  <span className="mr-2 rounded border border-amber-300/40 bg-amber-300/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-amber-200">
                    advanced
                  </span>
                  Wire your own command bar or key bindings that only enable — and
                  only fire — when the target command would change something.
                </>
              }
              exampleId="command-bar"
              demo={<CommandBarExample />}
              knobs={
                <>
                  Ask the handle: <Code>canRun(command)</Code> is{" "}
                  <Code>true</Code> exactly when <Code>dispatch(command)</Code>{" "}
                  would change the layout, focus, maximize, move mode or
                  workspaces now. It runs the same router as{" "}
                  <Code>dispatch</Code>, so it covers the capabilities and the
                  layout&rsquo;s state (a folded layout for moves, no neighbour,
                  nothing maximized). Re-read with{" "}
                  <Code>useSyncExternalStore(handle.subscribe, handle.version)</Code>{" "}
                  to disable dead controls, and keep a key binding
                  browser-graceful: <Code>preventDefault</Code> only when{" "}
                  <Code>canRun</Code> says so. To dispatch commands from your own
                  buttons, see{" "}
                  <Link href="/docs/commands">
                    Trigger actions from your own buttons
                  </Link>
                  .
                </>
              }
              symbols={["TilingCommandHandle", "TilingCommand"]}
            />
  ),
  "howto-group-split-maximize": (): React.ReactElement => (
            <HowTo
              id="howto-group-split-maximize"
              title="Group, split & maximize panes"
              goal={
                <>
                  Fold panes into a tabbed group, split space, or maximize a pane —
                  as built-in gestures and from your own code.
                </>
              }
              exampleId="group-split-maximize"
              demo={<GroupSplitMaximizeExample />}
              knobs={
                <>
                  Users can group with the title-bar group icon, Alt/Opt+click,
                  Alt/Opt+G, or by dragging a header onto a title bar; drag a
                  header to split, and Alt+Enter to maximize out of the box. From
                  code, dispatch{" "}
                  <Code>group-leaves</Code>, <Code>insert-adjacent</Code>, and{" "}
                  <Code>toggle-maximize</Code>. For custom multi-select affordances,{" "}
                  <Code>isMultiSelectModifierActive</Code> reports whether the
                  platform modifier is held.
                </>
              }
              symbols={[
                "TilingCommand",
                "TilingCommandHandle",
                "isMultiSelectModifierActive",
                "MultiSelectModifierState",
              ]}
            />
  ),
  "howto-drag-look": (): React.ReactElement => (
            <HowTo
              id="howto-drag-look"
              title="Choose how a drag looks"
              goal={
                <>
                  Pick how the layout shows where a dragged pane will land, and
                  how the pane looks under the pointer.
                </>
              }
              exampleId="drag-look"
              knobs={
                <>
                  <Code>dragPreview</Code>: <Code>&quot;snap&quot;</Code> (the
                  default) draws the layout the release would commit, with the
                  other panes moved aside; <Code>&quot;indicator&quot;</Code>{" "}
                  keeps the layout as it was at the lift and marks the place
                  with a drop indicator. <Code>heldLook</Code>:{" "}
                  <Code>&quot;auto&quot;</Code> (the default) is the title bar
                  when the pane was picked up by a strip across its top, else a
                  thumbnail; <Code>&quot;title-bar&quot;</Code>,{" "}
                  <Code>&quot;thumbnail&quot;</Code>, <Code>&quot;fade&quot;</Code>{" "}
                  and <Code>&quot;none&quot;</Code> fix one look. A faded pane
                  shows the drop indicator through it, and{" "}
                  <Code>&quot;snap&quot;</Code> draws none, so{" "}
                  <Code>heldLookForPreview</Code> turns{" "}
                  <Code>&quot;fade&quot;</Code> into <Code>&quot;auto&quot;</Code>{" "}
                  under <Code>&quot;snap&quot;</Code>. Offer a look in a menu
                  when it returns the look unchanged.
                </>
              }
              symbols={["TilingDragPreview", "TilingHeldLook", "heldLookForPreview"]}
            />
  ),
  "howto-phone": (): React.ReactElement => (
            <HowTo
              id="howto-phone"
              title="Fit a phone screen"
              goal={
                <>
                  Keep one layout at every width: on a narrow screen the panes
                  that don&apos;t fit fold to thin spines instead of shrinking.
                  On a desktop, you can try this layout in the{" "}
                  <Link href={PHONE_PATH}>Phone view</Link>.
                </>
              }
              exampleId="phone-fold"
              knobs={
                <>
                  With <Code>config.fold</Code>, a split that can&apos;t give
                  both sides <Code>minPanePx</Code> (one number, or a width and
                  a height) folds: the side with focus stays open and the other
                  becomes a spine <Code>spineSizePx</Code> thick on its edge. A
                  tap on the spine, or a finger&rsquo;s swipe towards it, opens that
                  pane (a trackpad&rsquo;s swipe too, with{" "}
                  <Code>interaction.folds.wheelSwipe</Code>).
                  Folds come from the container&apos;s size and the panes
                  focused most recently, in order: the renderer keeps that
                  order itself, and a drop sets it to the order its preview
                  showed. The layout you store never changes. Panes on one
                  rail share its length (<Code>spineSegments: &quot;shrink&quot;</Code>,
                  the default); with <Code>&quot;scroll&quot;</Code> no segment
                  is shorter than <Code>spineSegmentMinPx</Code> (44 by
                  default) and a rail too long for its box scrolls. A mouse, a
                  pen, or a finger held on a title bar (
                  <Code>interaction.touchDrag.longPressMs</Code>) can move a
                  pane drawn open while the layout folds; a sideways swipe still
                  turns the fold. The phone recipe is
                  yours to tune: a breakpoint (a media query), thin gutters, a
                  wider floor side by side so an open pane stays readable, and
                  grouping off. On a coarse pointer (a finger), a divider
                  thinner than 32 px gets an invisible hit area 32 px wide, so
                  a 2 px handle can still be grabbed; a mouse hits only what is
                  painted. Size the renderer&apos;s box to the visible screen,{" "}
                  <Code>height: 100dvh</Code> with <Code>100vh</Code> before it
                  as the fallback: on a phone <Code>100vh</Code> is the height
                  with the browser&apos;s toolbars hidden, so the bottom of the
                  layout sits under them. A pane&apos;s vertical overscroll
                  never reaches a page with nothing to scroll: where nothing
                  above the renderer can scroll, its root gets{" "}
                  <Code>overscroll-behavior-y: contain</Code> when a gesture
                  starts, and a long page still scrolls; your own value on the
                  root, the document&apos;s own{" "}
                  <Code>overscroll-behavior</Code> and the sideways back
                  gesture stay yours. For the first paint of a server render on
                  a phone, see{" "}
                  <Link href="/docs/server-rendering">Render on the server</Link>.
                </>
              }
              sections={[
                {
                  id: "howto-phone-drag-open",
                  title: "Open a fold during a drag",
                  paragraphs: [
                    <>
                      Hold a dragged pane on another pane&apos;s spine for half
                      a second and that pane opens, as a click on the spine
                      would; it stays open until a later open needs its room.
                      Until the pointer leaves that spine, no drop is offered
                      and no new wait starts: a release there places nothing,
                      and Escape puts the pane back. A drop then lands with the
                      held pane first and the opened pane second.
                    </>,
                    <>
                      The switch is <Code>fold.springLoad</Code>, on by default
                      as <Code>{"{ dwellMs: 500 }"}</Code>; pass{" "}
                      <Code>{"{ dwellMs }"}</Code> to change the wait, or{" "}
                      <Code>false</Code> (or <Code>null</Code>) to turn it
                      off. Under <Code>spineSegments: &quot;scroll&quot;</Code>,
                      while a pane is held with the pointer within 24 px of
                      either end of a rail (a quarter of the rail at most), the
                      rail scrolls, faster the nearer the end, up to 800 px a
                      second; the switch turns this off too.
                    </>,
                    <>
                      A pane drawn folded is not a drop target: a drag cannot
                      be dropped on it or beside it until that pane is drawn
                      open; with the switch off, such a pane is reached only
                      where the layout as drawn shows it open. A drag starts
                      with the pane held at its original position, so a
                      release before the pointer reaches another place puts
                      the pane back; a fold opened on the way stays open.
                    </>,
                  ],
                },
              ]}
              symbols={["TilingLayoutConfig", "TilingFoldConfig", "TilingFoldMinPanePx"]}
            />
  ),
  "howto-server-render": (): React.ReactElement => (
            <HowTo
              id="howto-server-render"
              title="Render on the server"
              goal={
                <>
                  Send pane content in the server&apos;s HTML, then keep each
                  pane&apos;s state through drags once the page has hydrated.
                </>
              }
              exampleId="server-render"
              knobs={
                <>
                  Nothing to pass: <Code>paneIdentity</Code>&apos;s default,{" "}
                  <Code>&quot;auto&quot;</Code>, renders each pane&apos;s body
                  in its slot on the server and while hydrating, so the HTML
                  carries it, and switches to one instance per tile inside the
                  hydration commit, before paint and before any input. The
                  cost: each pane mounts twice at load, so its effects run
                  twice, and a scroll offset, typed text or a selection inside
                  a pane from before the script loaded is lost. Keyboard focus
                  inside a pane is kept. A pane that must not load twice waits
                  for the mount that stays (the example reads it from{" "}
                  <Code>useSyncExternalStore</Code>).{" "}
                  <Code>&quot;slot&quot;</Code> keeps panes in place for the
                  life of the page. A server can&apos;t measure the screen, so
                  without help a folding layout renders unfolded and folds once
                  the page hydrates; until then a phone shows the columns
                  squeezed to its width. Pass{" "}
                  <Code>assumedSize</Code>, the size the panes&apos; area most
                  likely has: the server and the hydration render lay the panes
                  out at it, so the first paint is already folded, which is
                  what this site does on a phone. For the fold itself and sizing to the screen, see{" "}
                  <Link href="/docs/phone-screens">Fit a phone screen</Link>.
                </>
              }
              symbols={["TilingPaneIdentityMode", "TilingRendererProps"]}
            />
  ),
  "howto-page-stage": (): React.ReactElement => (
            <HowTo
              id="howto-page-stage"
              title="Swipe a page of your own"
              goal={
                <>
                  Swipe between workspaces on a page the document scrolls,
                  drawn as the renderer draws it, or show the active
                  workspace&apos;s panes as one page.
                </>
              }
              exampleId="page-stage"
              knobs={
                <>
                  <Code>TilingWorkspacePageStage</Code> wraps your page; pass
                  the renderer&apos;s <Code>interaction</Code>,{" "}
                  <Code>theme</Code> and <Code>themeId</Code>, so the slide, the
                  cues, the card for the workspace ahead and the timing are the
                  renderer&apos;s. A tab of yours slides too. Every set it hands
                  to <Code>onWorkspacesChange</Code> is a committed swipe.{" "}
                  <Code>TilingLinearView</Code> is that stage with the active
                  workspace&apos;s panes in reading order: you draw each
                  section (<Code>renderSection</Code>; it takes its
                  content&apos;s own height), list the tiles to leave out
                  (<Code>omitTiles</Code>) and draw an empty workspace. The
                  stage never scrolls: start a new workspace at its top in a
                  layout effect. Its box is the swipe area, so give it a
                  minimum height. A pinned bar sets{" "}
                  <Code>scroll-padding-top</Code> on the document, and{" "}
                  <Code>overscroll-behavior-x: none</Code> there stops the back
                  gesture.
                </>
              }
              symbols={[
                "TilingWorkspacePageStage",
                "TilingWorkspacePageStageProps",
                "TilingLinearView",
                "TilingLinearViewProps",
                "TilingLinearViewSection",
              ]}
            />
  ),
};

// Concepts: only what unblocks the recipes.
function ConceptsBody(): React.ReactElement {
  return (
    <>
            <SectionLead>
              Three ideas unblock every guide. That is deliberately all — there
              is no architecture here.
            </SectionLead>
            <div className="flex flex-col gap-3">
              <ConceptCard id="concept-tree" term="The layout is a tree you own">
                A layout is a recursive tree of three node kinds:{" "}
                <Code>leaf</Code> (one tile), <Code>split</Code> (two children
                divided by a ratio along an axis), and <Code>group</Code> (leaves
                stacked behind a tab strip). It is plain, serialisable data held in{" "}
                <em className="not-italic text-stone-200">your</em> state.
              </ConceptCard>
              <ConceptCard
                id="concept-interactions"
                term="The renderer runs interactions; you own the tree"
              >
                <Code>TilingRenderer</Code> is controlled. It performs drag, resize,
                grouping, focus, and keyboard control, then reports the resulting
                tree through <Code>onLayoutChange</Code> — it never mutates state
                behind your back. You apply the edit (or persist / diff / veto it).
              </ConceptCard>
              <ConceptCard
                id="concept-capabilities"
                term="Interactions are capabilities, on by default"
              >
                Every interaction is enabled unless you narrow it. The single{" "}
                <Code>interaction</Code> prop (
                <Code>TilingInteractionCapabilities</Code>) subtracts or reshapes
                behavior; presets are just pre-filled partials. You configure by
                turning things off, not wiring things on — the few opt-ins
                (<Code>paneTitleBarControls.collapse</Code>,{" "}
                <Code>folds.wheelSwipe</Code>,{" "}
                <Code>maximize.titleBarDoubleClick</Code>,{" "}
                <Code>grouping.swipeTabs</Code>, the workspace
                swipes and transition, <Code>workspaces.springLoad</Code>, the
                dev-only pane-content toggle) are off by default.
              </ConceptCard>
            </div>
    </>
  );
}

// Examples: whole runnable apps to copy wholesale.
function ExamplesBody(): React.ReactElement {
  return (
    <>
            <SectionLead>
              Complete, controlled <Code>TilingRenderer</Code> apps. Each file is
              runnable as-is and type-checked against the public API — copy one and
              start editing. Neither passes <Code>renderTile</Code>, so each uses
              the renderer&rsquo;s default pane chrome and is fully interactive:
              drag a header, drag a divider, Alt/Opt-click headers then group.
            </SectionLead>

            <div className="flex flex-col gap-4 scroll-mt-24" id="examples-dashboard">
              <h2 className="font-display text-[19px] font-medium text-stone-100">
                Metrics dashboard
              </h2>
              <SectionLead>
                A 2 x 2 grid of accented metric panes on the{" "}
                <Code>clean-flat</Code> theme.
              </SectionLead>
              <DemoFrame height={340}>
                <DashboardApp />
              </DemoFrame>
              <ExampleSource id="dashboard-app" />
            </div>

            <div className="flex flex-col gap-4 scroll-mt-24" id="examples-terminal">
              <h2 className="font-display text-[19px] font-medium text-stone-100">
                Terminal grid
              </h2>
              <SectionLead>
                Monospace shell / logs / htop panes on the{" "}
                <Code>neon-terminal</Code> theme — the Hyprland homage, in the
                terminal.
              </SectionLead>
              <DemoFrame height={340}>
                <TerminalGridApp />
              </DemoFrame>
              <ExampleSource id="terminal-grid" />
            </div>

            <div className="flex flex-col gap-4 scroll-mt-24" id="examples-site-source">
              <h2 className="font-display text-[19px] font-medium text-stone-100">
                This site&rsquo;s source
              </h2>
              <SectionLead>
                This site is built with hypr-tiling, and its source is public. For
                a minimal setup, start from the{" "}
                <Link href="/docs/quickstart">quickstart</Link> (about 40 lines) or the{" "}
                <Link href="/docs/workspaces">workspaces guide</Link> (about 120).
              </SectionLead>
              <ul className="flex flex-col gap-2 text-[14px] leading-[1.6] text-stone-300">
                {SITE_SOURCE_FILES.map((file): React.ReactElement => (
                  <li key={file.path}>
                    <Link href={sourceUrl(file.path)}>
                      <Code>{file.label}</Code>
                    </Link>{" "}
                    — {file.what}
                  </li>
                ))}
              </ul>
              <p className="text-[14px] leading-[1.6] text-stone-400">
                Setting up the library takes about 570 lines here: the workspace
                controller and tabs, the renderer&rsquo;s props and interaction
                settings, the seed layouts, the tile props each skin&rsquo;s pane
                reads, and the swipe-cue colours. About 300 of them are in
                page.tsx. The rest of the site&rsquo;s roughly 16,000 lines is
                mostly its own chrome, demos and content, including three skins
                (about 1,100 lines), the shortcut strip (750), the demo settings
                menus (610), the sample scenarios and the repair of a corrupt
                saved layout (870), the phone bar and Read mode (480), saving and
                resetting the layout (300), and this documentation.
              </p>
            </div>
    </>
  );
}
