import * as React from "react";
import { Analytics } from "@vercel/analytics/react";
import { stripQuery } from "./analytics";
import {
  DOCS_URL,
  META_DESCRIPTION,
  PAGE_TITLE,
  SITE_URL,
  SOCIAL_IMAGE_URL,
} from "./docs";
import { DocsRoute, normalizePath, splitHref } from "./docs-route";
import {
  DOCS_NOT_FOUND_TITLE,
  docsPageByPath,
  docsPageUrl,
  isDocsPath,
  type DocsPageEntry,
} from "./docs-pages";
import { HomePage } from "./page";
import { PHONE_DESCRIPTION, PHONE_PATH, PHONE_TITLE, PHONE_URL } from "./phone-route";

// Tiny client-side router. `/` renders the docs homepage (the SEO / prerender
// surface) and `/phone` the same page with the Phone view on (one element, so
// moving between the two keeps the arranged panes); `/docs` and every `/docs/<page>` render the prerendered docs pages
// (docs-pages.ts lists them).
// The docs chunk is code-split so the homepage bundle stays light. Navigation
// is pushState-based (no full reload) with a popstate listener. `to` may carry
// a `#anchor` (home Changelog timeline → `/docs/changelog#changelog-26-9-6`).

export { preloadRoute } from "./docs-route";

function DocsFallback(): React.ReactElement {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-[#0c0d0f] font-mono text-[12px] uppercase tracking-[0.22em] text-stone-400">
      loading docs…
    </div>
  );
}

interface MetaTagSpec {
  readonly name?: string;
  readonly property?: string;
  readonly content: string;
}

function upsertCanonicalLink(href: string): void {
  const selector: string = 'link[rel="canonical"]';
  const existing: HTMLLinkElement | null = document.head.querySelector(selector);
  if (existing != null) {
    existing.href = href;
    return;
  }
  const link: HTMLLinkElement = document.createElement("link");
  link.rel = "canonical";
  link.href = href;
  document.head.appendChild(link);
}

function upsertMetaTag(spec: MetaTagSpec): void {
  const attr: "name" | "property" = spec.name != null ? "name" : "property";
  const key: string | undefined = spec.name ?? spec.property;
  if (key == null) {
    return;
  }
  const selector: string = `meta[${attr}="${key}"]`;
  const existing: HTMLMetaElement | null = document.head.querySelector(selector);
  if (existing != null) {
    existing.content = spec.content;
    return;
  }
  const tag: HTMLMetaElement = document.createElement("meta");
  tag.setAttribute(attr, key);
  tag.content = spec.content;
  document.head.appendChild(tag);
}

// The one place Vercel Web Analytics mounts, so the home skins and /docs all
// count. It renders nothing, so the prerendered markup still hydrates as is;
// the script loads in production only (the component skips development mode).
// The article pages ship no app JavaScript: prerender.mjs gives them the same
// script by hand.
export function App(): React.ReactElement {
  return (
    <>
      <AppRoutes />
      <Analytics beforeSend={stripQuery} />
    </>
  );
}

function AppRoutes(): React.ReactElement {
  const [path, setPath] = React.useState<string>((): string =>
    normalizePath(window.location.pathname),
  );

  React.useEffect((): (() => void) => {
    const onPopState = (): void => {
      setPath(normalizePath(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return (): void => {
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  const navigate = React.useCallback((to: string): void => {
    const parts: {
      readonly pathname: string;
      readonly search: string;
      readonly hash: string;
    } = splitHref(to);
    const next: string = `${parts.pathname}${parts.search}${parts.hash}`;
    const current: string = `${normalizePath(window.location.pathname)}${window.location.search}${window.location.hash}`;
    if (next === current) {
      return;
    }
    window.history.pushState({}, "", next);
    setPath(parts.pathname);
    if (parts.hash === "") {
      window.scrollTo(0, 0);
    }
  }, []);

  React.useEffect((): void => {
    // A docs page's head comes from the same registry as its prerendered head
    // (docs-head.ts), so a client-side move never shows another page's title.
    const isDocs: boolean = isDocsPath(path);
    const docsPage: DocsPageEntry | undefined = isDocs ? docsPageByPath(path) : undefined;
    // `/phone` is a view of the home: its own words and address, the home's canonical.
    const isPhone: boolean = path === PHONE_PATH;
    const pageTitle: string = isDocs
      ? (docsPage?.title ?? DOCS_NOT_FOUND_TITLE)
      : isPhone
        ? PHONE_TITLE
        : PAGE_TITLE;
    const pageDescription: string = isPhone ? PHONE_DESCRIPTION : (docsPage?.description ?? META_DESCRIPTION);
    const canonicalHref: string = isDocs
      ? docsPage != null
        ? docsPageUrl(docsPage)
        : DOCS_URL
      : SITE_URL;

    document.title = pageTitle;
    upsertCanonicalLink(canonicalHref);
    upsertMetaTag({
      name: "robots",
      // An unknown /docs/<x> is a soft 404 (DOCS_NOT_FOUND_TITLE): not indexed.
      content: isDocs && docsPage == null ? "noindex" : "index,follow,max-image-preview:large",
    });
    upsertMetaTag({ property: "og:url", content: isPhone ? PHONE_URL : canonicalHref });
    upsertMetaTag({ property: "og:image", content: SOCIAL_IMAGE_URL });
    upsertMetaTag({ name: "twitter:image", content: SOCIAL_IMAGE_URL });
    upsertMetaTag({ name: "description", content: pageDescription });
    upsertMetaTag({ property: "og:description", content: pageDescription });
    upsertMetaTag({ name: "twitter:description", content: pageDescription });
    upsertMetaTag({ property: "og:title", content: pageTitle });
    upsertMetaTag({ name: "twitter:title", content: pageTitle });
  }, [path]);

  if (isDocsPath(path)) {
    // Keyed by path: moving to another docs page mounts it fresh, so its
    // scroll-spy and hash handling start over.
    if (DocsRoute.isLoaded()) {
      return <DocsRoute key={path} path={path} navigate={navigate} />;
    }
    return (
      <React.Suspense fallback={<DocsFallback />}>
        <DocsRoute key={path} path={path} navigate={navigate} />
      </React.Suspense>
    );
  }
  return <HomePage navigate={navigate} phoneViewOn={path === PHONE_PATH} />;
}
