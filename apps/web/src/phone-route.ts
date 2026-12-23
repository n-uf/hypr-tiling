import { SITE_URL } from "./docs";

// `/phone`: the home with the Phone view on. It's a view of the home and not a page of its own, so its canonical is the
// home's and neither sitemap.xml nor llms.txt lists it; its title and link preview are its own, so a shared link opens
// and reads as the view.

export const PHONE_PATH: string = "/phone";
export const PHONE_URL: string = `${SITE_URL.replace(/\/$/, "")}${PHONE_PATH}`;
export const PHONE_TITLE: string = "Phone view: a React tiling layout on a phone | hypr-tiling";
export const PHONE_DESCRIPTION: string =
  "Try hypr-tiling's phone layout on your desktop: swipe between panes with the mouse or a trackpad, as you would on a phone. The layout code stays the same.";

/**
 * What is wrong with the built `/phone`, one line each; none when it is sound. Every other page must be its own
 * canonical and be in the sitemap: this is the one exception.
 */
export function phonePageProblems({
  html,
  sitemap,
  llms,
}: {
  html: string;
  sitemap: string;
  llms: string;
}): ReadonlyArray<string> {
  const count = (part: string | RegExp): number => html.split(part).length - 1;
  const wants: ReadonlyArray<readonly [problem: string, sound: boolean]> = [
    ["its title is not the Phone view's", count(`<title>${PHONE_TITLE}</title>`) === 1 && count("<title>") === 1],
    ["its canonical is not the home's", count(`<link rel="canonical" href="${SITE_URL}" />`) === 1 && count('rel="canonical"') === 1],
    ["its og:url is not its own address", count(`<meta property="og:url" content="${PHONE_URL}" />`) === 1],
    ["it is noindex", !html.includes("noindex")],
    ["it repeats the home's structured data", !html.includes("application/ld+json")],
    ["it has not exactly one <h1>", count(/<h1\b/) === 1],
    ["its wide copy has no phone frame", /<main data-home-first-paint="phone"(?:(?!<main )[^])*data-phone-sim="active"/.test(html)],
    ["sitemap.xml lists it", !sitemap.includes(PHONE_URL)],
    ["llms.txt lists it", !llms.includes(PHONE_URL)],
  ];
  return wants.filter(([, sound]): boolean => !sound).map(([problem]): string => problem);
}
