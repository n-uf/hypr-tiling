import { API_REFERENCE_SECTIONS } from "./api-reference/generated";
import { apiGroupOf } from "./api-groups";
import { N_UF_ORG, N_UF_REF, SOFTWARE_NODE_ID, WEBSITE_REF } from "./content-head";
import { SITE_NAME, SITE_ORIGIN } from "./content/constants";
import {
  PACKAGE_NAME,
  REPO_URL,
  SOCIAL_IMAGE_URL,
  TWITTER_CREATOR_HANDLE,
  TWITTER_SITE_HANDLE,
} from "./docs";
import {
  DOCS_API_PATH,
  DOCS_HUB_PATH,
  DOCS_PAGES,
  apiGroupPath,
  docsPageByPath,
  docsPageUrl,
  movedDocsAnchorTarget,
  type DocsPageEntry,
} from "./docs-pages";

// The <head> of every docs page: meta tags, the canonical, the JSON-LD graph
// (the n-uf node, a TechArticle and the breadcrumb), and on the hub and the API
// index the script that forwards an old `/docs#anchor` to its new page. Pure
// string building (no React), so a unit test can read it; entry-server.tsx
// re-exports `renderDocsHead` for the prerender.

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** JSON inside a <script>: `<` escaped so the text can never close the tag. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/**
 * Old `/docs#id` → its new URL, for every id that moved somewhere other than a
 * page's prefix rule: the ids a page took over, and each API symbol straight to
 * its group page (one hop). Releases, concepts and examples keep their ids and
 * are forwarded by prefix in the script itself.
 */
export function oldAnchorMap(): Readonly<Record<string, string>> {
  const map: Record<string, string> = {};
  for (const page of DOCS_PAGES) {
    for (const id of page.oldIds) {
      const target: string | null = movedDocsAnchorTarget(id);
      if (target != null) {
        map[id] = target;
      }
    }
  }
  for (const section of API_REFERENCE_SECTIONS) {
    map[section.id] = `${apiGroupPath(apiGroupOf(section.name))}#${section.id}`;
  }
  return map;
}

/**
 * Runs in the <head> before paint, on the hub and the API index: an old link
 * such as `/docs#howto-save-restore` or `/docs#api-tilingrenderer` replaces
 * itself with the page that holds that content now. A hash it doesn't know
 * stays where it is.
 */
export function oldAnchorScript(): string {
  const prefixes: ReadonlyArray<readonly [string, string]> = [
    ["concept-", "/docs/concepts"],
    ["examples-", "/docs/examples"],
    ["changelog-", "/docs/changelog"],
  ];
  return (
    `<script>(function(){var h=location.hash.slice(1);if(!h)return;try{h=decodeURIComponent(h)}catch(e){}` +
    `var m=${scriptJson(oldAnchorMap())},p=${scriptJson(prefixes)},t=Object.prototype.hasOwnProperty.call(m,h)?m[h]:null;` +
    `for(var i=0;!t&&i<p.length;i++){if(h.indexOf(p[i][0])===0&&h.length>p[i][0].length){t=p[i][1]+"#"+h}}` +
    `if(t&&t!==location.pathname+location.hash){location.replace(t)}})();</script>`
  );
}

interface Crumb {
  readonly name: string;
  readonly item: string;
}

function breadcrumbTrail(page: DocsPageEntry): ReadonlyArray<Crumb> {
  const trail: Array<Crumb> = [
    { name: "Home", item: `${SITE_ORIGIN}/` },
    { name: "Docs", item: `${SITE_ORIGIN}${DOCS_HUB_PATH}` },
  ];
  if (page.kind === "api-group") {
    trail.push({ name: "API reference", item: `${SITE_ORIGIN}${DOCS_API_PATH}` });
  }
  if (page.kind !== "hub") {
    trail.push({ name: page.navLabel, item: docsPageUrl(page) });
  }
  return trail;
}

function docsGraph(page: DocsPageEntry): Readonly<Record<string, unknown>> {
  const url: string = docsPageUrl(page);
  const article: Record<string, unknown> = {
    "@type": "TechArticle",
    "@id": `${url}#article`,
    headline: page.h1,
    description: page.description,
    author: N_UF_REF,
    publisher: N_UF_REF,
    isPartOf: WEBSITE_REF,
    url,
    mainEntityOfPage: url,
    image: SOCIAL_IMAGE_URL,
    inLanguage: "en",
    about: {
      "@type": "SoftwareSourceCode",
      "@id": SOFTWARE_NODE_ID,
      name: PACKAGE_NAME,
      codeRepository: REPO_URL,
    },
    breadcrumb: { "@id": `${url}#breadcrumb` },
  };
  if (page.kind === "hub") {
    article.hasPart = DOCS_PAGES.filter((part): boolean => part.kind !== "hub").map(
      (part): Record<string, string> => ({
        "@type": "WebPage",
        name: part.title,
        description: part.description,
        url: docsPageUrl(part),
      }),
    );
  }
  return {
    "@context": "https://schema.org",
    "@graph": [
      N_UF_ORG,
      article,
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: breadcrumbTrail(page).map((crumb, index): Record<string, unknown> => ({
          "@type": "ListItem",
          position: index + 1,
          name: crumb.name,
          item: crumb.item,
        })),
      },
    ],
  };
}

/** The <head> of the docs page at `path` (the hub when omitted). Throws for a path with no page. */
export function renderDocsHead(path: string = DOCS_HUB_PATH): string {
  const page: DocsPageEntry | undefined = docsPageByPath(path);
  if (page == null) {
    throw new Error(`docs-head: no docs page at ${path}`);
  }
  const url: string = escapeHtml(docsPageUrl(page));
  const title: string = escapeHtml(page.title);
  const description: string = escapeHtml(page.description);
  const forwards: boolean = page.kind === "hub" || page.kind === "api-index";
  return [
    ...(forwards ? [oldAnchorScript()] : []),
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<meta name="robots" content="index,follow,max-image-preview:large" />`,
    `<meta name="author" content="n-uf" />`,
    `<link rel="canonical" href="${url}" />`,
    `<link rel="sitemap" type="application/xml" href="/sitemap.xml" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${escapeHtml(SOCIAL_IMAGE_URL)}" />`,
    `<meta property="og:image:alt" content="hypr-tiling social preview" />`,
    `<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${escapeHtml(SOCIAL_IMAGE_URL)}" />`,
    `<meta name="twitter:site" content="${escapeHtml(TWITTER_SITE_HANDLE)}" />`,
    `<meta name="twitter:creator" content="${escapeHtml(TWITTER_CREATOR_HANDLE)}" />`,
    `<link rel="alternate" type="text/markdown" href="/llms.txt" />`,
    `<script type="application/ld+json">${scriptJson(docsGraph(page))}</script>`,
  ].join("\n    ");
}
