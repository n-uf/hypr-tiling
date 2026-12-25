import { escapeHtml } from "./content/markdown";

export function socialMetaTags(spec: {
  readonly ogType: "website" | "article";
  readonly title: string;
  readonly description: string;
  readonly url: string;
  readonly imageUrl: string;
  readonly imageAlt: string;
  readonly siteName: string;
  readonly twitterSite: string;
  readonly twitterCreator: string;
}): ReadonlyArray<string> {
  const image: string = escapeHtml(spec.imageUrl);
  return [
    `<meta property="og:type" content="${spec.ogType}" />`,
    `<meta property="og:title" content="${spec.title}" />`,
    `<meta property="og:description" content="${spec.description}" />`,
    `<meta property="og:url" content="${spec.url}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(spec.imageAlt)}" />`,
    `<meta property="og:site_name" content="${escapeHtml(spec.siteName)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${spec.title}" />`,
    `<meta name="twitter:description" content="${spec.description}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    `<meta name="twitter:site" content="${escapeHtml(spec.twitterSite)}" />`,
    `<meta name="twitter:creator" content="${escapeHtml(spec.twitterCreator)}" />`,
  ];
}
