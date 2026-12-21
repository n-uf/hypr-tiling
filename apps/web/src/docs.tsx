import * as React from "react";
import type { TilingTileAccent } from "@n-uf/hypr-tiling";
import { CONTENT_INDEX } from "./content-index.generated";
import {
  entriesOf,
  nonEmptySections,
  SECTION_LABELS,
  sectionPath,
  type ContentIndexEntry,
  type ContentSection,
} from "./content/constants";
import { useShowHomeFaq } from "./home-first-paint";
import { useIsMobileHomeViewport } from "./mobile-home/use-viewport";

// Single source of truth for the homepage's documentation surface. The same
// section content is rendered (a) inside the tiling panes for the interactive
// page and (b) into the prerendered HTML for crawlers / LLM fetchers. Plain-text
// mirrors used by `<meta>`, JSON-LD, and `llms.txt` live alongside the JSX so
// the quotable copy stays consistent across every surface.
//
// Typography system (the "mosaic" identity): Fraunces (display serif) for the
// wordmark + section headings, Inter for body at a comfortable 1.7 measure,
// JetBrains Mono for eyebrows / code / keys. A single gold (amber) accent is the
// only chrome color, applied sparingly — eyebrows, the heading tick, links, and
// inline code.

export const PACKAGE_NAME: string = "@n-uf/hypr-tiling";
// Canonical homepage base. The docs homepage lives at the site root.
export const SITE_URL: string = "https://hypr-tiling.n-uf.com/";
export const REPO_URL: string = "https://github.com/n-uf/hypr-tiling";
// The package page on npmjs.com, in the form the other n-uf sites link to.
export const NPM_URL: string = `https://www.npmjs.com/package/${PACKAGE_NAME}`;
// The prerendered documentation route (guides + generated API reference). Its
// own static HTML lives at `dist/docs/index.html` (see prerender.mjs).
export const DOCS_URL: string = `${SITE_URL.replace(/\/$/, "")}/docs`;
export const API_REFERENCE_URL: string =
  "https://github.com/n-uf/hypr-tiling/blob/main/packages/hypr-tiling/etc/hypr-tiling.api.md";
export const CHANGELOG_URL: string =
  "https://github.com/n-uf/hypr-tiling/blob/main/packages/hypr-tiling/CHANGELOG.md";
export const SOCIAL_IMAGE_PATH: string = "/social/hypr-tiling-social-preview.png";
export const SOCIAL_IMAGE_URL: string = `${SITE_URL.replace(/\/$/, "")}${SOCIAL_IMAGE_PATH}`;
export const TWITTER_SITE_HANDLE: string = "@n_uf";
export const TWITTER_CREATOR_HANDLE: string = "@n_uf";

// License, sourced from packages/hypr-tiling/package.json
// (`LicenseRef-PolyForm-Perimeter-1.0.1`) and the repo-root LICENSE text.
// polyformproject.org serves the latest Perimeter version (1.0.1) as the
// authoritative canonical text; this URL matches the JSON-LD `license` field
// in entry-server.tsx.
export const LICENSE_NAME: string = "PolyForm Perimeter 1.0.1";
export const LICENSE_URL: string =
  "https://polyformproject.org/licenses/perimeter/1.0.1";

// The home page's main keyword is "react tiling window manager": the title, the
// meta description and the h1 lead with it (see content/constants.ts, which
// reserves it so no use-case or blog page takes it).
export const PAGE_TITLE: string = "React tiling window manager — hypr-tiling";

// One canonical sentence an LLM can quote verbatim.
export const CANONICAL_DESCRIPTION: string =
  "hypr-tiling is a dynamic tiling layout engine for React: a recursive split-tree renderer that lets users drag, drop, resize, group, maximize, and keyboard-control resizable panes at runtime, with a theming engine and self-healing drag recovery — inspired by the Hyprland Wayland compositor.";

// The home page's <meta name="description"> and link previews: short enough that a
// search result shows it whole (Google cuts near 155 characters). The structured
// data and llms.txt keep CANONICAL_DESCRIPTION.
export const META_DESCRIPTION: string =
  "hypr-tiling is a React tiling window manager: users drag, drop, resize, group and maximize panes at runtime, with keyboard control and themes.";

export const INSTALL_SNIPPET: string =
  "pnpm add @n-uf/hypr-tiling react react-dom";

export interface FeatureFact {
  readonly term: string;
  readonly detail: string;
  /** The release the feature first shipped in (the first version published to npm that has it); null for core tiling. */
  readonly since: string | null;
}

/** The facts that first shipped in one release, in the order the list gives them. */
export interface FeatureBlock {
  readonly since: string | null;
  readonly facts: ReadonlyArray<FeatureFact>;
}

// Mirrors the Features list of the repository README, release by release.
// Verified against the published export surface (packages/hypr-tiling/index.ts).
// `detail` stays ≤ 12 words so the home features pane skims in one pass.
export const FEATURE_FACTS: ReadonlyArray<FeatureFact> = [
  { term: "Split tree", detail: "You own a leaf, split, and group layout.", since: null },
  { term: "Master/stack layout", detail: "A master area and a stack, from layoutMode: master.", since: null },
  { term: "Drag & drop", detail: "Swap, insert, or group-merge.", since: null },
  { term: "Resize", detail: "Drag dividers, or pin a pane in pixels.", since: null },
  { term: "Tab groups", detail: "Stack leaves; only the active tab paints.", since: null },
  { term: "Keyboard", detail: "Focus, cycle, maximize; remappable commands.", since: null },
  { term: "Title-bar controls", detail: "Maximize, sizing mode, acquire-space arrows.", since: null },
  { term: "Themes", detail: "Three built-in themes and eight accents, or your own.", since: null },
  { term: "Command handle", detail: "A ref gives dispatch for typed commands.", since: null },
  { term: "Drag recovery", detail: "A frame deadline, idle watchdog and visibility reconcile end a stuck drag.", since: null },
  { term: "Persist layout", detail: "Save and heal the tree on load.", since: "26.7.2" },
  { term: "Pane collapse", detail: "Titlebar-only pin; chrome resize floor; opt-in.", since: "26.9.x" },
  { term: "External drop", detail: "A host target claims the dragged pane.", since: "26.9.x" },
  { term: "Pane identity", detail: "Same React instance through drag and drop.", since: "26.9.x" },
  { term: "Workspaces", detail: "Several layout trees over one tile pool; tabs with tab drop.", since: "26.9.x" },
  { term: "Workspace swipe and keys", detail: "Swipe, slide or fade transition, default chords; all opt-in.", since: "26.9.x" },
  { term: "Spring-loaded tabs", detail: "Hold a dragged pane over a workspace tab to move it there.", since: "26.9.x" },
  { term: "Workspace set controller", detail: "Holds a saved set and debounces tree edits.", since: "26.9.x" },
  { term: "Pool-aware workspaces", detail: "Report or seat orphan tiles; keep parked panes mounted.", since: "26.9.x" },
  { term: "Held pane", detail: "A drag lifts the real pane and holds it under the pointer.", since: "26.11.4" },
  { term: "Tab group drag", detail: "A group's title bar lifts the whole group.", since: "26.11.4" },
  { term: "Drop preview", detail: "Drop indicator, or snap the pane to its slot.", since: "26.11.4" },
  { term: "Drag chrome", detail: "Themeable lift shadow and drop indicator.", since: "26.11.4" },
  { term: "Held look", detail: "The dragged pane folds, shrinks or fades to hide less.", since: "26.11.12" },
  { term: "Folding", detail: "With config.fold, panes without room fold to strips; a tap opens one.", since: "26.11.13" },
  { term: "Persisted workspace sets", detail: "Save and heal a whole set.", since: "26.12.0" },
  { term: "Snap by default", detail: "dragPreview defaults to snap; indicator is an option.", since: "26.12.0" },
  { term: "Page stage", detail: "Swipe a page of your own between workspaces.", since: "26.12.0" },
  { term: "Typed CSS variables", detail: "tilingStyleVariables sets the swap mark and swipe-cue colours.", since: "26.12.0" },
  { term: "Panes stay mounted", detail: "A hidden pane keeps its state, scroll offsets and iframes.", since: "26.12.1" },
  { term: "Command bar", detail: "canRun asks whether a command would change anything.", since: "26.12.4" },
  { term: "Dimmed controls", detail: "An acquire-space arrow that would do nothing is dimmed.", since: "26.12.4" },
  { term: "Collapse beside a pin", detail: "A collapsed pane and a pinned neighbour keep both settings.", since: "26.12.4" },
  { term: "Keyboard focus", detail: "Header controls draw a focus ring; forced colors get an outline.", since: "26.12.4" },
  { term: "Scrollable fold rails", detail: "A rail with many panes can scroll.", since: "26.12.4" },
  { term: "Pane numbers", detail: "A number counts slots and ignores size, fold or maximize.", since: "26.12.4" },
  { term: "Phone overscroll", detail: "A pane's overscroll no longer bounces a page with nothing to scroll.", since: "26.12.4" },
  { term: "Open a fold mid-drag", detail: "Hold a dragged pane on a spine to open that pane.", since: "26.12.5" },
  { term: "Rail scrolls near its ends", detail: "A dragged pane's pointer near a rail's end scrolls the rail.", since: "26.12.5" },
  { term: "Folded panes take no drop", detail: "A pane drawn folded takes no drop until it is drawn open.", since: "26.12.5" },
  { term: "Drag in folded layouts", detail: "A mouse, a pen or a finger held on a title bar moves a pane drawn open.", since: "26.12.12" },
];

/** FEATURE_FACTS grouped by release, in list order (core tiling first, `since` null). */
export const FEATURE_BLOCKS: ReadonlyArray<FeatureBlock> = ((): ReadonlyArray<FeatureBlock> => {
  const blocks: Array<{ since: string | null; facts: FeatureFact[] }> = [];
  for (const fact of FEATURE_FACTS) {
    const last = blocks[blocks.length - 1];
    if (last !== undefined && last.since === fact.since) {
      last.facts.push(fact);
    } else {
      blocks.push({ since: fact.since, facts: [fact] });
    }
  }
  return blocks;
})();

export interface SeoFaqItem {
  readonly question: string;
  readonly answer: string;
}

// The home page's questions: ONE array feeds the visible "Questions" section
// (every skin, and the phone Read mode) and the FAQPage JSON-LD in
// `home-head.ts`, so the markup can never drift from the page. Each answer is
// 40-60 words and opens with the direct answer; plain text only (no markup), so
// the visible text and the JSON-LD text are the same string. Facts follow the
// repository README.
export const SEO_FAQ_ITEMS: ReadonlyArray<SeoFaqItem> = [
  {
    question: "What is hypr-tiling for?",
    answer:
      "Dashboards, IDE-like tools and operator consoles. hypr-tiling is a dynamic tiling layout engine for React: a recursive split-tree renderer where users drag, drop, resize, group, maximize and keyboard-control panes at runtime, while your app keeps strict, controlled ownership of the layout state. It also suits trading consoles and content sites.",
  },
  {
    question: "How do I install hypr-tiling in a React app?",
    answer:
      "Run pnpm add @n-uf/hypr-tiling react react-dom. React and react-dom 19 are peer dependencies (only the ./engine entry works without them). Layout works without Tailwind, but the default, a built-in theme, is made of Tailwind classes: without a Tailwind scan, pass your own theme or the pane chrome stays unstyled. The quickstart on the docs page has the full setup.",
  },
  {
    question: "Can I control layout state myself?",
    answer:
      "Yes. TilingRenderer is a controlled component: your app owns the layout tree in state, passes it in, and applies every change the renderer reports through onLayoutChange. Nothing about the layout is hidden inside the component, so you can persist, diff and restore the tree yourself, for example in localStorage.",
  },
  {
    question: "Does hypr-tiling support multiple workspaces over one tile pool?",
    answer:
      "Yes. Pass workspaces and onWorkspacesChange (a TilingWorkspaceSet) instead of layout and onLayoutChange, and each workspace keeps its own layout tree over one shared pool of tiles. Users switch with tabs, a swipe (opt in with interaction.workspaces.switch) or Alt+1..9 (with WORKSPACE_KEY_BINDINGS), or drop a pane onto a tab to move it there. The hooks ship on the public API.",
  },
  {
    question: "Does hypr-tiling render semantic HTML for docs pages?",
    answer:
      "Yes. Every pane is real semantic HTML (headings, paragraphs and lists), not canvas, and the pages are prerendered to static HTML. Crawlers and LLM fetchers can read all of the content without executing JavaScript, and a plain-text /llms.txt mirror of the docs ships alongside the site.",
  },
];

/** The words of an FAQ answer, split on whitespace (the count the 40-60 rule uses). */
export function faqAnswerWordCount(item: SeoFaqItem): number {
  return item.answer.split(/\s+/).filter((word: string): boolean => word !== "").length;
}

interface UseCase {
  readonly term: string;
  readonly detail: string;
  /** A page of this site that goes deeper; only set once that page exists. */
  readonly link?: { readonly label: string; readonly href: string };
}

// A use-case entry links to its guide only while the guide is a real page.
function guideLink(
  path: string,
  label: string,
): { readonly label: string; readonly href: string } | undefined {
  return CONTENT_INDEX.some((entry): boolean => entry.path === path) ? { label, href: path } : undefined;
}

// The scenarios the tiling engine is built for. Promoted from the buried clause
// in the intro positioning copy into an explicit, scannable list. Kept in sync
// with the `## Use cases` section in the repo README.
export const USE_CASES: ReadonlyArray<UseCase> = [
  {
    term: "Dashboards",
    detail: "Metrics panes that share one screen.",
    link: guideLink("/use-cases/react-drag-and-drop-dashboard", "Build a drag-and-drop dashboard"),
  },
  {
    term: "IDE-like tools",
    detail: "Editor, preview, and terminal, rearranged live.",
  },
  {
    term: "Trading consoles",
    detail: "Dense, keyboard-driven panels in one viewport.",
  },
  {
    term: "Content sites",
    detail: "SEO tiles — this page is one.",
  },
];

interface RoadmapItem {
  readonly term: string;
  readonly detail: string;
}

// Planned directions — explicitly NOT shipped today. The library currently
// renders to the DOM and ships a React adapter only; everything below is on the
// roadmap. Kept in sync with the `## Roadmap` section in both READMEs. The
// framing copy (the pane lead) makes the planned-vs-current distinction
// unmissable so the page never misrepresents today's capabilities.
export const ROADMAP_ITEMS: ReadonlyArray<RoadmapItem> = [
  {
    term: "Framework-agnostic core",
    detail: "Vanilla TypeScript engine; no React required.",
  },
  {
    term: "Framework adapters",
    detail: "Vue, Svelte, Solid, Angular, and Web Components.",
  },
  {
    term: "Canvas backend",
    detail: "Optional GPU path for dense pane counts.",
  },
  {
    term: "Rust + WASM core",
    detail: "Hot path for high-frame-rate tiling math.",
  },
];

export const ROADMAP_REST: ReadonlyArray<RoadmapItem> = ROADMAP_ITEMS;

interface DocPaneSpec {
  readonly id: string;
  readonly title: string;
  readonly accent: TilingTileAccent;
  // A short plain-text summary used by the prerender text mirror / llms.txt.
  readonly summary: string;
  readonly content: React.ReactNode;
}

// --- Mosaic typography primitives -----------------------------------------

export function Eyebrow({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <span className="font-mono text-[10px] max-[760px]:text-[12px] uppercase tracking-[0.32em] text-amber-300/80">
      {children}
    </span>
  );
}

// Section heading: Fraunces display serif preceded by a short gold tick — the
// coherent form vocabulary marker used across every pane (no icons).
export function SectionHeading({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-hidden
        className="h-3.5 w-[2px] shrink-0 rounded-full bg-amber-300/70"
      />
      <h2 className="font-display text-[20px] font-medium leading-tight tracking-[-0.01em] text-stone-50">
        {children}
      </h2>
    </div>
  );
}

export function SectionLead({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <p className="max-w-[62ch] text-[15px] leading-[1.6] text-stone-300/90">
      {children}
    </p>
  );
}

export function Code({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <code className="rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[12px] max-[760px]:text-[14px] text-amber-200/90">
      {children}
    </code>
  );
}

// A link styled in the mosaic accent. External destinations (absolute
// `http(s)://` URLs to another origin) open in a new tab with
// `rel="noopener noreferrer"`; same-site hrefs (e.g. `/docs`, hash
// anchors) stay in the current tab. Classification is by destination so the
// behavior is centralized here rather than repeated per anchor.
function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

export function Link({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}): React.ReactElement {
  const external: boolean = isExternalHref(href);
  return (
    <a
      href={href}
      {...(external
        ? { target: "_blank", rel: "noopener noreferrer" }
        : {})}
      className="text-amber-200 underline decoration-amber-400/40 underline-offset-[3px] transition-colors hover:text-amber-100 hover:decoration-amber-300/70"
    >
      {children}
    </a>
  );
}

// On phones a standalone link line gets a 44 px tap target: put this on the
// wrapper of a paragraph that holds only links (every skin and /docs share it).
export const PHONE_LINK_TAP_CLASS: string =
  "max-[760px]:[&_a]:inline-flex max-[760px]:[&_a]:min-h-11 max-[760px]:[&_a]:items-center";

export function Pre({ children }: { children: string }): React.ReactElement {
  return (
    <pre className="overflow-x-auto rounded-md border border-white/[0.08] bg-[#0a0b0d] p-3.5 font-mono text-[12px] max-[760px]:text-[14px] leading-relaxed text-stone-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
      <code>{children}</code>
    </pre>
  );
}

// --- Shared inline-rich content model (skin-agnostic) ---------------------
//
// Both pane presentations — Mosaic (dark technical atlas) and Minimal (light
// editorial) — render from THIS single source. The words live here exactly
// once; only the typography and layout differ per skin, so switching skins is a
// change of PRESENTATION, never a fork of the content. A paragraph is a small
// sequence of inline segments (plain text, inline code, emphasis, or a link) so
// each skin can decorate `code` / `em` / `link` in its own vocabulary while the
// prose stays identical.
export type DocInline =
  | string
  | { readonly code: string }
  | { readonly em: string }
  | { readonly link: string; readonly href: string };

export type DocParagraph = ReadonlyArray<DocInline>;

// Intro pane. The page's one <h1> is the main keyword; the old headline stays
// right under it as a subtitle (a paragraph, not a heading).
export const INTRO_H1: string = "React tiling window manager";
export const INTRO_HEADLINE_LEAD: string = "Rearrange the interface,";
export const INTRO_HEADLINE_ACCENT: string = "at runtime.";
export const INTRO_ONE_LINER: string =
  "A controlled tiling renderer for React — drag, resize, group, and keyboard-drive panes.";
export const INTRO_REACH_PARAGRAPH: string =
  "Built for dashboards, IDE-like tools, and operator consoles. You own the layout tree.";
export interface IntroLink {
  readonly label: string;
  readonly href: string;
}

/** The intro tile's row of plain links: the docs, then each section that has pages. */
export function introLinks(): ReadonlyArray<IntroLink> {
  return [
    { label: "Docs", href: "/docs" },
    ...nonEmptySections(CONTENT_INDEX).map(
      (section: ContentSection): IntroLink => ({
        label: SECTION_LABELS[section].plural,
        href: sectionPath(section),
      }),
    ),
  ];
}

/** The one heading over the home's page links (use-case guides and blog articles together). */
export const GUIDE_LINKS_HEADING: string = "Guides";

/**
 * The short anchor of a page link: its title up to the first colon ("React
 * dockable panels: drag, tab and undock panes" reads "React dockable panels"),
 * or the whole title when it has none.
 */
export function guideLabel(entry: ContentIndexEntry): string {
  const head: string = entry.title.split(":")[0].trim();
  return head === "" ? entry.title : head;
}

/**
 * Every page the build shows, one link each: the use-case guides, then the blog
 * articles. The index only lists live pages in a production build (drafts never
 * reach it), so a draft gets no link here.
 */
export function guideLinks(
  index: ReadonlyArray<ContentIndexEntry> = CONTENT_INDEX,
): ReadonlyArray<IntroLink> {
  return nonEmptySections(index).flatMap(
    (section: ContentSection): ReadonlyArray<IntroLink> =>
      entriesOf(index, section).map(
        (entry: ContentIndexEntry): IntroLink => ({
          label: guideLabel(entry),
          href: entry.path,
        }),
      ),
  );
}

// The Mosaic skin's guide links: one gold kicker over a plain list of links.
// `compact` is the intro tile's footer (small type, no rule); the Use cases
// tile carries the full size under its list.
export function MosaicGuideLinks({
  compact = false,
}: {
  compact?: boolean;
}): React.ReactElement | null {
  const links: ReadonlyArray<IntroLink> = guideLinks();
  if (links.length === 0) {
    return null;
  }
  return (
    <nav
      aria-label={GUIDE_LINKS_HEADING}
      className={
        compact
          ? "mb-2 mt-2 flex flex-col gap-1.5"
          : "flex flex-col gap-2 border-t border-white/[0.05] pt-4"
      }
    >
      <Eyebrow>{GUIDE_LINKS_HEADING}</Eyebrow>
      <ul
        className={`flex flex-col gap-1 max-[760px]:gap-0 max-[760px]:[&_a]:inline-flex max-[760px]:[&_a]:min-h-11 max-[760px]:[&_a]:items-center ${
          compact ? "text-[14px] leading-[1.4]" : "text-[15px] leading-[1.45]"
        }`}
      >
        {links.map(
          (link: IntroLink): React.ReactElement => (
            <li key={link.href}>
              <Link href={link.href}>{link.label}</Link>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}

// The intro tile's footer shows the guide links on the mobile layout only: the
// phone home carries just this tile (the Use cases tile sits behind its rail
// chip), and the desktop intro tile has no room for them. Reads the prerender
// context, so the mobile copy has them in the HTML and the desktop copy does not.
function MosaicIntroGuides(): React.ReactElement | null {
  return useIsMobileHomeViewport() ? <MosaicGuideLinks compact /> : null;
}

export const CONTRIBUTING_EYEBROW: string = "contributing";
export const INTRO_CONTRIBUTING_PARAGRAPH: DocParagraph = [
  "hypr-tiling is built in the open and welcomes collaboration — framework adapters, rendering backends, bug reports, and ideas from the roadmap. To get involved, reach out at ",
  { link: "metelin@gmail.com", href: "mailto:metelin@gmail.com" },
  ".",
];
export const INTRO_LICENSE_TAIL: string =
  " · source-available · free commercial use · no competing use";
export const HYPRLAND_URL: string = "https://hypr.land";
export const INTRO_KUDOS_PARAGRAPH: DocParagraph = [
  "Kudos to ",
  { link: "Hyprland", href: HYPRLAND_URL },
  " — detach-and-drop, master/stack, and keyboard focus.",
];

// Use-cases pane lead (the list itself is `USE_CASES`).
export const USECASES_LEAD: string =
  "Any screen with several panes the user rearranges.";

// Install pane prose (snippets are `INSTALL_SNIPPET` / `INTEGRATION_EXAMPLE`).
// The npm link sits right under the install line.
export const INSTALL_NPM_PARAGRAPH: DocParagraph = [
  { link: `${PACKAGE_NAME} on npm`, href: NPM_URL },
];
export const INSTALL_INTRO_PARAGRAPH: DocParagraph = [
  "React 19 peers. Full walkthrough in the ",
  { link: "quickstart", href: "/docs/quickstart" },
  ".",
];
export const INSTALL_CONTROLLED_PARAGRAPH: DocParagraph = [
  "You own the tree; apply every edit from your app.",
];
export const INSTALL_VERSIONING_PARAGRAPH: DocParagraph = [
  "Versions follow calendar alignment, ",
  { code: "YY.M.R" },
  " (year, month, release). The number does not carry SemVer major semantics. The library is in active development; any release may break backward compatibility. Pin an exact version in your manifest and read the per-release notes in the ",
  { link: "changelog", href: "/docs/changelog" },
  " before you upgrade.",
];

export const WORKSPACES_HEADING: string = "Workspaces";
export const WORKSPACES_LEAD: DocParagraph = [
  "One layout per workspace, one active at a time. Switch with the tabs, a swipe, or Alt+1..9 — drag a pane onto a tab to move it there.",
];
export const WORKSPACES_SHIPPED: DocParagraph = [
  "You are using it now: this page is a set of three workspaces.",
];
export const WORKSPACES_HOWTO_LABEL: string = "Workspaces how-to \u2192";
export const WORKSPACES_HOWTO_HREF: string = "/docs/workspaces";
export const WORKSPACES_ALSO_PLANNED: string = "Also planned";

// Roadmap pane lead (the list itself is `ROADMAP_ITEMS`).
export const ROADMAP_LEAD: DocParagraph = [
  { em: "Planned" },
  ", not shipped. React + DOM only today.",
];

// SEO + LLM pane.
export const DISCOVERABILITY_PARAGRAPHS: ReadonlyArray<DocParagraph> = [
  [
    "Every pane is real semantic HTML, prerendered. Crawlers and LLMs read it without JavaScript. A ",
    { code: "/llms.txt" },
    " mirror ships too.",
  ],
];

// Mosaic inline renderer: maps the shared segment model to the Mosaic
// vocabulary (gold inline code, gold links, neutral emphasis).
export function MosaicInline({
  paragraph,
}: {
  paragraph: DocParagraph;
}): React.ReactElement {
  return (
    <>
      {paragraph.map((segment: DocInline, index: number): React.ReactNode => {
        if (typeof segment === "string") {
          return <React.Fragment key={index}>{segment}</React.Fragment>;
        }
        if ("code" in segment) {
          return <Code key={index}>{segment.code}</Code>;
        }
        if ("em" in segment) {
          return (
            <em key={index} className="not-italic text-stone-200">
              {segment.em}
            </em>
          );
        }
        return (
          <Link key={index} href={segment.href}>
            {segment.link}
          </Link>
        );
      })}
    </>
  );
}

export const INTEGRATION_EXAMPLE: string = `import { TilingRenderer, DEFAULT_TILING_LAYOUT_CONFIG } from "@n-uf/hypr-tiling";

<TilingRenderer
  layout={layout}
  tiles={tiles}
  config={DEFAULT_TILING_LAYOUT_CONFIG}
  onLayoutChange={setLayout}
/>`;

function MosaicFactList({
  facts,
}: {
  facts: ReadonlyArray<FeatureFact>;
}): React.ReactElement {
  return (
    <dl className="flex flex-col divide-y divide-white/[0.05]">
      {facts.map(
        (fact: FeatureFact): React.ReactElement => (
          <div
            key={fact.term}
            className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0"
          >
            <dt className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[15px] font-medium text-stone-100">
              {fact.term}
            </dt>
            <dd className="text-[15px] leading-[1.45] text-stone-400">
              {fact.detail}
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}

// "Docs · Use cases · Blog": plain links (full page loads) on the first line of
// the intro tile's footer, so the tile's content is no taller than before.
function MosaicIntroLinks(): React.ReactElement {
  const links: ReadonlyArray<IntroLink> = introLinks();
  return (
    <nav
      aria-label="Explore hypr-tiling"
      className="mb-1 flex flex-wrap items-center gap-x-2 text-[12px] max-[760px]:text-[14px] leading-[1.4] text-stone-500 max-[760px]:[&_a]:inline-flex max-[760px]:[&_a]:min-h-11 max-[760px]:[&_a]:items-center"
    >
      {links.map(
        (link: IntroLink, index: number): React.ReactElement => (
          <React.Fragment key={link.href}>
            {index > 0 ? <span aria-hidden>·</span> : null}
            <Link href={link.href}>{link.label}</Link>
          </React.Fragment>
        ),
      )}
    </nav>
  );
}

// The visible "Questions" section: an h2, then one h3 question and one p answer
// per item of `SEO_FAQ_ITEMS` (the same array the FAQPage JSON-LD is built from).
function MosaicFaq(): React.ReactElement | null {
  if (!useShowHomeFaq()) {
    return null;
  }
  return (
    <div className="flex flex-col gap-4 border-t border-white/[0.08] pt-5">
      <SectionHeading>Questions</SectionHeading>
      {SEO_FAQ_ITEMS.map(
        (item: SeoFaqItem): React.ReactElement => (
          <div key={item.question} className="flex flex-col gap-1.5">
            <h3 className="font-display text-[16px] font-medium leading-snug text-stone-100">
              {item.question}
            </h3>
            <SectionLead>{item.answer}</SectionLead>
          </div>
        ),
      )}
    </div>
  );
}

export const DOC_PANES: ReadonlyArray<DocPaneSpec> = [
  {
    id: "intro",
    title: "hypr-tiling",
    accent: "amber",
    summary:
      "Dynamic tiling for React. A recursive split-tree renderer for runtime-rearrangeable, resizable panes.",
    content: (
      <div className="flex flex-1 flex-col gap-2">
        <div className="flex flex-col gap-2">
          <Eyebrow>dynamic tiling · for react</Eyebrow>
          <h1 className="font-display text-[clamp(1.4rem,calc(3.27vw-11px),2.25rem)] max-[760px]:text-[1.75rem] min-h-[2.08em] font-medium leading-[1.04] tracking-[-0.015em] text-stone-50">
            {INTRO_H1}
          </h1>
          <p className="font-display text-[clamp(0.75rem,1.05vw,1.1rem)] font-medium leading-[1.15] tracking-[-0.01em] text-stone-200 max-[760px]:text-[1.1rem]">
            {INTRO_HEADLINE_LEAD}{" "}
            <em className="font-display italic text-amber-200/90">
              {INTRO_HEADLINE_ACCENT}
            </em>
          </p>
        </div>
        <p className="max-w-[62ch] text-[15px] leading-[1.45] text-stone-300/90">
          {INTRO_ONE_LINER}
        </p>
        <p className="max-w-[62ch] text-[15px] leading-[1.45] text-stone-300/90">
          {INTRO_REACH_PARAGRAPH}
        </p>
        <footer className="mt-auto border-t border-white/[0.08] pt-2 text-[11px] max-[760px]:text-[14px] leading-[1.4] text-stone-500">
          <MosaicIntroLinks />
          <MosaicIntroGuides />
          <Link href={LICENSE_URL}>{LICENSE_NAME}</Link>
          {INTRO_LICENSE_TAIL}
          {" · "}
          <MosaicInline paragraph={INTRO_KUDOS_PARAGRAPH} />
        </footer>
      </div>
    ),
  },
  {
    id: "usecases",
    title: "use cases",
    accent: "amber",
    summary:
      "Dashboards, IDE-like tools, trading consoles, and content sites — any screen with several panes the user rearranges.",
    content: (
      <div className="flex flex-col gap-4">
        <SectionHeading>Use cases</SectionHeading>
        <SectionLead>{USECASES_LEAD}</SectionLead>
        <ul className="flex flex-col divide-y divide-white/[0.05]">
          {USE_CASES.map(
            (useCase: UseCase): React.ReactElement => (
              <li
                key={useCase.term}
                className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0"
              >
                <span className="text-[15px] font-medium text-stone-100">
                  {useCase.term}
                </span>
                <span className="max-w-[60ch] text-[15px] leading-[1.45] text-stone-400">
                  {useCase.detail}
                  {useCase.link != null ? (
                    <>
                      {" "}
                      <Link href={useCase.link.href}>{useCase.link.label}</Link>
                    </>
                  ) : null}
                </span>
              </li>
            ),
          )}
        </ul>
        <MosaicGuideLinks />
      </div>
    ),
  },
  {
    id: "proof",
    title: "Proof",
    accent: "amber",
    summary:
      "Suite and test counts, the gzip size a user downloads for each entry (dist/index.mjs and dist/engine.mjs with the chunks they load), the React-free engine entry, api-extractor reports, prerender paneIdentity, assertLayoutIntegrity and repairLayout, runtime dependencies, calendar version, and the package license.",
    content: null,
  },
  {
    id: "scenarios",
    title: "Scenarios",
    accent: "amber",
    summary:
      "Corrupt and heal, split and group, keyboard tour, and reset all. Each run dispatches public commands against the live Home layout.",
    content: null,
  },
  {
    id: "install",
    title: "install",
    accent: "amber",
    summary:
      "Install with pnpm add @n-uf/hypr-tiling react react-dom. Calendar YY.M.R versioning — pin exact releases and read the changelog before upgrading. React 19 peer deps. Render TilingRenderer with controlled layout state.",
    content: (
      <div className="flex flex-col gap-4">
        <SectionHeading>Install</SectionHeading>
        <Pre>{INSTALL_SNIPPET}</Pre>
        <div className={PHONE_LINK_TAP_CLASS}>
          <SectionLead>
            <MosaicInline paragraph={INSTALL_NPM_PARAGRAPH} />
          </SectionLead>
        </div>
        <SectionHeading>Versioning</SectionHeading>
        <SectionLead>
          <MosaicInline paragraph={INSTALL_VERSIONING_PARAGRAPH} />
        </SectionLead>
        <Pre>{INTEGRATION_EXAMPLE}</Pre>
        <SectionLead>
          <MosaicInline paragraph={INSTALL_INTRO_PARAGRAPH} />
        </SectionLead>
        <SectionLead>
          <MosaicInline paragraph={INSTALL_CONTROLLED_PARAGRAPH} />
        </SectionLead>
      </div>
    ),
  },
  {
    id: "features",
    title: "features",
    accent: "amber",
    summary:
      "Core: split tree, master/stack layout, drag & drop, resize, tab groups, keyboard, title-bar controls, themes, command handle, drag recovery. Since 26.7.2: persist layout. Since 26.9.x: pane collapse, external drop, pane identity, workspaces (TilingWorkspaceSet), workspace swipe and keys, spring-loaded tabs, set controller. Since 26.11.4: held pane, tab group drag, drop preview, drag chrome. Since 26.11.12: held look. Since 26.11.13: folding. Since 26.12.0: persisted workspace sets, snap by default, page stage. Since 26.12.1: panes stay mounted. Since 26.12.4: command bar, focus rings, scrollable fold rails, drag in folded layouts, pane numbers. Since 26.12.5: open a fold mid-drag, rail scrolls near its ends, folded panes take no drop.",
    content: (
      <div className="flex flex-col gap-4">
        <SectionHeading>Ships today</SectionHeading>
        {FEATURE_BLOCKS.map(
          (block: FeatureBlock): React.ReactElement => (
            <div key={block.since ?? "core"} className="flex flex-col gap-3">
              <Eyebrow>{block.since === null ? "core tiling" : `since ${block.since}`}</Eyebrow>
              <MosaicFactList facts={block.facts} />
            </div>
          ),
        )}
      </div>
    ),
  },
  {
    id: "workspaces",
    title: "workspaces",
    accent: "amber",
    summary:
      "One layout per workspace, one active at a time. Switch with the tabs, a swipe, or Alt+1..9 — drag a pane onto a tab to move it there. This page is a set of three workspaces.",
    content: (
      <div className="flex flex-col gap-4">
        <SectionHeading>{WORKSPACES_HEADING}</SectionHeading>
        <SectionLead>
          <MosaicInline paragraph={WORKSPACES_LEAD} />
        </SectionLead>
        <SectionLead>
          <MosaicInline paragraph={WORKSPACES_SHIPPED} />
        </SectionLead>
        <p className="max-[760px]:[&_a]:inline-flex max-[760px]:[&_a]:min-h-11 max-[760px]:[&_a]:items-center">
          <Link href={WORKSPACES_HOWTO_HREF}>{WORKSPACES_HOWTO_LABEL}</Link>
        </p>
        <div className="flex flex-col gap-3 border-t border-white/[0.08] pt-4">
          <Eyebrow>{WORKSPACES_ALSO_PLANNED}</Eyebrow>
          <ul className="flex flex-col divide-y divide-white/[0.05]">
            {ROADMAP_REST.map(
              (item: RoadmapItem): React.ReactElement => (
                <li
                  key={item.term}
                  className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0"
                >
                  <span className="text-[15px] font-medium text-stone-100">
                    {item.term}
                  </span>
                  <span className="text-[15px] leading-[1.45] text-stone-400">
                    {item.detail}
                  </span>
                </li>
              ),
            )}
          </ul>
        </div>
      </div>
    ),
  },
  {
    id: "discoverability",
    title: "seo + llm",
    accent: "amber",
    summary:
      "Panes emit real semantic DOM (headings, paragraphs, lists), not canvas. Prerendered to static HTML so crawlers and LLM fetchers read the content without executing JS.",
    content: (
      <div className="flex flex-col gap-4">
        <SectionHeading>SEO &amp; LLM friendly</SectionHeading>
        {DISCOVERABILITY_PARAGRAPHS.map(
          (paragraph: DocParagraph, index: number): React.ReactElement => (
            <SectionLead key={index}>
              <MosaicInline paragraph={paragraph} />
            </SectionLead>
          ),
        )}
        <MosaicFaq />
      </div>
    ),
  },
];

// The docs pages (titles, descriptions, summaries for llms.txt) are listed in
// `docs-pages.ts`; their bodies live in `docs-page.tsx`.

// The `/llms.txt` mirror is built in `llms.ts` (`buildLlmsTxt`), the single
// source imported by the SSR prerender entry, so the large generated
// API-reference bundle stays out of the homepage client chunk.

