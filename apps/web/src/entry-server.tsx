import * as React from "react";
import { renderToString } from "react-dom/server";
import { HomePage } from "./page";
import { DocsPage } from "./docs-page";
import { DOCS_PAGES } from "./docs-pages";
import { buildLlmsTxt } from "./llms";
import { ArticlePage, NotFoundPage, SectionIndexPage } from "./content-page";
import { renderContentHead, renderSectionHead } from "./content-head";
import { buildSitemap } from "./content/sitemap";
import type { ContentSection } from "./content/constants";
import type { ContentPage, ContentSite } from "./content/types";
import { homeFirstPaintCss, joinPrerenderedHomeCopies } from "./home-first-paint";
import {
  PrerenderedHomeLayoutContext,
  type HomeLayout,
} from "./mobile-home/use-viewport";

function renderHome(layout: HomeLayout): string {
  return renderToString(
    <React.StrictMode>
      <PrerenderedHomeLayoutContext.Provider value={layout}>
        <HomePage phoneViewOn={layout === "phone"} />
      </PrerenderedHomeLayoutContext.Provider>
    </React.StrictMode>,
  );
}

// Build-time prerender entry. `prerender.mjs` imports this, renders the homepage
// to static HTML, and injects it (plus the SEO <head>) into the dist template so
// the documentation content ships in the initial response. Effects do not run
// during renderToString, so the emitted markup is the pre-measurement tree — the
// same tree the client produces before hydration. Both layouts ship, desktop
// first; CSS shows the one that fits the viewport (see `home-first-paint.ts`).
export function render(): string {
  return joinPrerenderedHomeCopies(renderHome("desktop"), renderHome("mobile"));
}

// `/phone`, the home with the Phone view on: the same two copies, after one
// with the phone frame drawn for windows wide enough for the view.
export function renderPhone(): string {
  return joinPrerenderedHomeCopies(renderHome("desktop"), renderHome("mobile"), renderHome("phone"));
}

// What is wrong with the built `/phone` (title, canonical, sitemap…):
// `prerender.mjs` fails the build on any.
export { PHONE_PATH, phonePageProblems } from "./phone-route";

// The phone layout's words (the columns beside the Phone view and, in the
// desktop copy, the Features pane's "On a phone" section; in the mobile copy
// the section ends the Intro pane): `prerender.mjs` fails the build when either
// home copy of `/` lacks any of them, each copy checked on its own.
export { phoneCopyProblems } from "./phone-view-copy";

// Inline <style> for the home <head>: shows only the home copy that fits the
// viewport, before any script runs.
export function renderHomeFirstPaintStyle(options?: { readonly phone?: boolean }): string {
  return `<style>${homeFirstPaintCss(options)}</style>`;
}

// Prerender entry for the docs pages. `prerender.mjs` writes each page of
// `DOCS_PAGES` into `dist/<path>/index.html` (the hub at `dist/docs/index.html`)
// so the guides + generated API reference ship as static HTML. No `navigate`
// prop is passed, so links stay plain hrefs.
export function renderDocs(path?: string): string {
  return renderToString(
    <React.StrictMode>
      <DocsPage path={path} />
    </React.StrictMode>,
  );
}

/** Every docs page's path, the hub first. */
export function docsPagePaths(): ReadonlyArray<string> {
  return DOCS_PAGES.map((page): string => page.path);
}

// SEO <head> content of the home page and of each docs page (meta tags +
// JSON-LD), built from the single content source so meta copy never drifts from
// the page. Injected at the `<!--app-head-->` marker.
export { renderHead, renderPhoneHead } from "./home-head";
export { renderDocsHead } from "./docs-head";

export function llmsTxt(site: ContentSite): string {
  return buildLlmsTxt(site);
}

export function sitemapXml(site: ContentSite): string {
  return buildSitemap(site);
}

// Use-case and blog pages (see content/ and content-page.tsx): static HTML with
// no tiling script. `prerender.mjs` writes each into the built template.
export function renderContentPage(page: ContentPage, site: ContentSite): string {
  return renderToString(<ArticlePage page={page} site={site} />);
}

export function renderContentPageHead(page: ContentPage): string {
  return renderContentHead(page);
}

export function renderSectionIndex(section: ContentSection, site: ContentSite): string {
  return renderToString(<SectionIndexPage section={section} site={site} />);
}

export function renderSectionIndexHead(section: ContentSection, site: ContentSite): string {
  return renderSectionHead(section, site);
}

// The 404 page: `prerender.mjs` writes it to dist/404.html, which Vercel serves,
// with a 404 status, for any path that has no file.
export function renderNotFound(site: ContentSite): string {
  return renderToString(<NotFoundPage site={site} />);
}

export { renderNotFoundHead } from "./content-head";
// `loadSite` is used by `prerender.mjs`; `renderIndexModule`,
// `SECTION_INDEX_COPY`, and `SECTION_LABELS` are consumed by build scripts
// (`content-index.mjs`, `render-og.mjs`). Re-exporting them from
// `entry-server.tsx` keeps those build-script exports recognized by knip
// (exempting them from unused-export checks) until `content/build.tsx` is
// declared as a `knip.json` entrypoint and these extra re-exports are removed.
export {
  loadSite,
  renderIndexModule,
  SECTION_INDEX_COPY,
  SECTION_LABELS,
} from "./content/build";
export { hiddenPublicFiles } from "./content/site";

// Snippet-only docs examples: embedded via `?raw` on /docs and compiled
// standalone against the packed package by scripts/check-packed-examples.mjs
// (which imports `ServerRenderExample`). Re-exporting them from
// `entry-server.tsx` keeps those docs-snippet exports recognized by knip
// (exempting them from unused-export checks) without entering the client
// bundle, until `docs-examples/*.tsx` are declared as `knip.json` entrypoints
// and these re-exports are removed.
export { RawPane } from "./docs-examples/render-tile";
export { isGroupingEnabled } from "./docs-examples/capabilities";
export { tiles, initialLayout } from "./docs-examples/initial-layout";
export { SaveRestoreExample } from "./docs-examples/save-restore";
export { SaveRestoreSetExample } from "./docs-examples/save-restore-set";
export { CustomThemeExample } from "./docs-examples/custom-theme";
export { PhoneFoldExample } from "./docs-examples/phone-fold";
export { DragLookExample } from "./docs-examples/drag-look";
export { ServerRenderExample } from "./docs-examples/server-render";
export { CardsPage, ReadingPage } from "./docs-examples/page-stage";
