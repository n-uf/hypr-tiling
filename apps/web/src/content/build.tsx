import * as React from "react";
import { renderToString } from "react-dom/server";
import { resolve } from "node:path";
import { DocsPage } from "../docs-page";
import { DOCS_PAGES } from "../docs-pages";
import { QUICKSTART_HREF, RAIL_DOCS_LINKS } from "../content-page";
import { loadContentSite } from "./site";
import { ContentProblemsError, type ContentSite } from "./types";

// Build-time loader shared by the prebuild script (content-index.mjs, render-og.mjs)
// and the prerender (via entry-server.tsx). Server only: it reads files and
// renders /docs, so nothing in the browser bundle imports it.

/**
 * Every `id` on each prerendered docs page, by path: what a `/docs/<page>#anchor`
 * link may name. Pass the pages' HTML when the caller already rendered it.
 */
export function docsAnchorIds(
  docsHtmlByPath?: ReadonlyMap<string, string>,
): ReadonlyMap<string, ReadonlySet<string>> {
  const anchors = new Map<string, ReadonlySet<string>>();
  for (const page of DOCS_PAGES) {
    const html: string =
      docsHtmlByPath?.get(page.path) ??
      renderToString(
        <React.StrictMode>
          <DocsPage path={page.path} />
        </React.StrictMode>,
      );
    const ids = new Set<string>();
    for (const match of html.matchAll(/\sid="([^"]+)"/g)) {
      ids.add(match[1]);
    }
    anchors.set(page.path, ids);
  }
  return anchors;
}

/** Load and check `apps/web/content`. `webRoot` is the `apps/web` folder. Throws `ContentProblemsError`. */
export function loadSite(
  webRoot: string,
  docsHtmlByPath?: ReadonlyMap<string, string>,
  options: { readonly skipImageChecks?: boolean; readonly showDrafts?: boolean } = {},
): ContentSite {
  const docsAnchors: ReadonlyMap<string, ReadonlySet<string>> = docsAnchorIds(docsHtmlByPath);
  // The docs links the page chrome itself carries must exist too.
  const missing: ReadonlyArray<string> = [
    ...RAIL_DOCS_LINKS.map((link): string => link.href),
    QUICKSTART_HREF,
  ].filter((href): boolean => {
    const [path, hash] = href.split("#");
    const ids: ReadonlySet<string> | undefined = docsAnchors.get(path);
    return ids == null || (hash != null && !ids.has(hash));
  });
  if (missing.length > 0) {
    throw new ContentProblemsError(
      missing.map((href): string => `content-page.tsx: the page chrome links to ${href}, which is not a docs page or one of its anchors`),
    );
  }
  return loadContentSite({
    contentRoot: resolve(webRoot, "content"),
    publicRoot: resolve(webRoot, "public"),
    docsAnchors,
    skipImageChecks: options.skipImageChecks,
    showDrafts: options.showDrafts,
  });
}

export { renderIndexModule } from "./index-module";
export { ContentProblemsError } from "./types";
export { SECTION_INDEX_COPY, SECTION_LABELS } from "./constants";
