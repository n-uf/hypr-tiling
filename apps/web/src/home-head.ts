import {
  API_REFERENCE_URL,
  CANONICAL_DESCRIPTION,
  DOCS_URL,
  FEATURE_FACTS,
  META_DESCRIPTION,
  NPM_URL,
  PACKAGE_NAME,
  PAGE_TITLE,
  REPO_URL,
  SEO_FAQ_ITEMS,
  SITE_URL,
  SOCIAL_IMAGE_URL,
  TWITTER_CREATOR_HANDLE,
  TWITTER_SITE_HANDLE,
} from "./docs";
import { N_UF_ORG, N_UF_REF, SOFTWARE_NODE_ID, WEBSITE_NODE } from "./content-head";
import { SITE_NAME } from "./content/constants";
import { escapeHtml } from "./content/markdown";
import { PHONE_DESCRIPTION, PHONE_TITLE, PHONE_URL } from "./phone-route";
import { socialMetaTags } from "./social-meta";

// The <head> of the home page: meta tags and the JSON-LD graph. Pure string
// building (no React), so a unit test can read it; entry-server.tsx re-exports
// it for the prerender. The docs pages' heads are in docs-head.ts.

interface StructuredDataGraph {
  readonly "@context": "https://schema.org";
  readonly "@graph": ReadonlyArray<Record<string, unknown>>;
}

function structuredData(): StructuredDataGraph {
  const featureList: ReadonlyArray<string> = FEATURE_FACTS.map(
    (fact): string => fact.term,
  );
  const howToSteps: ReadonlyArray<Record<string, string>> = [
    {
      "@type": "HowToStep",
      name: "Install package",
      text: "pnpm add @n-uf/hypr-tiling react react-dom",
    },
    {
      "@type": "HowToStep",
      name: "Render controlled layout",
      text: "Render TilingRenderer and apply updates from onLayoutChange into your layout state.",
    },
  ];
  const faqEntities: ReadonlyArray<Record<string, unknown>> = SEO_FAQ_ITEMS.map(
    (item): Record<string, unknown> => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    }),
  );
  return {
    "@context": "https://schema.org",
    "@graph": [
      N_UF_ORG,
      WEBSITE_NODE,
      {
        "@type": "SoftwareSourceCode",
        "@id": SOFTWARE_NODE_ID,
        name: PACKAGE_NAME,
        description: CANONICAL_DESCRIPTION,
        codeRepository: REPO_URL,
        programmingLanguage: "TypeScript",
        runtimePlatform: "React",
        url: SITE_URL,
        license: "https://polyformproject.org/licenses/perimeter/1.0.1",
        sameAs: [NPM_URL],
        author: N_UF_REF,
      },
      {
        "@type": "SoftwareApplication",
        name: PACKAGE_NAME,
        description: CANONICAL_DESCRIPTION,
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Web",
        url: SITE_URL,
        softwareHelp: SITE_URL,
        installUrl: SITE_URL,
        featureList: featureList,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        author: N_UF_REF,
      },
      {
        "@type": "TechArticle",
        headline: PAGE_TITLE,
        description: CANONICAL_DESCRIPTION,
        author: N_UF_REF,
        publisher: N_UF_REF,
        url: DOCS_URL,
        mainEntityOfPage: DOCS_URL,
        image: SOCIAL_IMAGE_URL,
        about: {
          "@type": "SoftwareSourceCode",
          name: PACKAGE_NAME,
          codeRepository: REPO_URL,
        },
      },
      {
        "@type": "HowTo",
        name: "Install hypr-tiling in React",
        description:
          "Install hypr-tiling and wire it as a controlled layout renderer in React.",
        step: howToSteps,
        totalTime: "PT5M",
      },
      {
        "@type": "FAQPage",
        mainEntity: faqEntities,
      },
    ],
  };
}

// SEO <head> content built from the single content source so meta copy never
// drifts from the page. Injected at the `<!--app-head-->` marker.
export function renderHead(): string {
  return homeHead({ pageTitle: PAGE_TITLE, pageDescription: META_DESCRIPTION, url: SITE_URL, withGraph: true });
}

/**
 * The head of `/phone`, the home with the Phone view on: its own title and link
 * preview, and the home's canonical (phone-route.ts). The home's JSON-LD graph
 * stays on the home.
 */
export function renderPhoneHead(): string {
  return homeHead({ pageTitle: PHONE_TITLE, pageDescription: PHONE_DESCRIPTION, url: PHONE_URL, withGraph: false });
}

function homeHead({
  pageTitle,
  pageDescription,
  url,
  withGraph,
}: {
  pageTitle: string;
  pageDescription: string;
  url: string;
  withGraph: boolean;
}): string {
  const title: string = escapeHtml(pageTitle);
  const description: string = escapeHtml(pageDescription);
  const keywords: string = escapeHtml(
    [
      "react tiling",
      "dynamic tiling",
      "split layout",
      "resizable panes",
      "drag and drop layout",
      "tiling window manager react",
      "split pane",
      "dock layout",
      "window manager ui",
      "hyprland",
      PACKAGE_NAME,
    ].join(", "),
  );
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<meta name="keywords" content="${keywords}" />`,
    `<meta name="robots" content="index,follow,max-image-preview:large" />`,
    `<meta name="author" content="n-uf" />`,
    `<link rel="canonical" href="${SITE_URL}" />`,
    `<link rel="sitemap" type="application/xml" href="/sitemap.xml" />`,
    ...socialMetaTags({
      ogType: "website",
      title,
      description,
      url,
      imageUrl: SOCIAL_IMAGE_URL,
      imageAlt: "hypr-tiling social preview",
      siteName: SITE_NAME,
      twitterSite: TWITTER_SITE_HANDLE,
      twitterCreator: TWITTER_CREATOR_HANDLE,
    }),
    `<link rel="alternate" type="application/json" href="${escapeHtml(API_REFERENCE_URL)}" />`,
    `<link rel="alternate" type="text/markdown" href="/llms.txt" />`,
    ...(withGraph ? [`<script type="application/ld+json">${JSON.stringify(structuredData())}</script>`] : []),
  ].join("\n    ");
}
