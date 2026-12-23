import { describe, expect, it } from "@jest/globals";
import { PAGE_TITLE, SITE_URL } from "./docs";
import { homeFirstPaintCss, joinPrerenderedHomeCopies } from "./home-first-paint";
import { renderHead, renderPhoneHead } from "./home-head";
import { PHONE_DESCRIPTION, PHONE_TITLE, PHONE_URL, phonePageProblems } from "./phone-route";

// `/phone` is a view of the home: its own title and link preview, the home's canonical, in no list of pages.

const copy = (body: string): string => `<main class="m"><h1>React tiling window manager</h1>${body}</main>`;
const body: string = joinPrerenderedHomeCopies(copy(""), copy(""), copy('<div data-phone-sim="active"></div>'));
const page = (head: string, html: string = body): string => `<head>${head}</head><body>${html}</body>`;
const sound = { html: page(renderPhoneHead()), sitemap: `<loc>${SITE_URL}</loc>`, llms: SITE_URL };

describe("the head of /phone", (): void => {
  it("has its own title, description and shared address, and the home's canonical", (): void => {
    const head: string = renderPhoneHead();
    expect(head).toContain(`<title>${PHONE_TITLE}</title>`);
    expect(head).toContain(`<meta property="og:title" content="${PHONE_TITLE}" />`);
    expect(head).toContain(`<meta name="description" content="${PHONE_DESCRIPTION}" />`);
    expect(head).toContain('<meta property="og:url" content="https://hypr-tiling.n-uf.com/phone" />');
    expect(head).toContain('<link rel="canonical" href="https://hypr-tiling.n-uf.com/" />');
    expect(head).not.toContain("ld+json");
    expect(head).not.toContain("noindex");
  });

  it("the home's head is the home's", (): void => {
    const head: string = renderHead();
    expect(head).toContain(`<title>${PAGE_TITLE}</title>`);
    expect(head).toContain(`<meta property="og:url" content="${SITE_URL}" />`);
    expect(head).toContain("application/ld+json");
    expect(head).not.toContain(PHONE_URL);
  });
});

describe("the prerender's check of /phone", (): void => {
  it("passes a sound page", (): void => {
    expect(phonePageProblems(sound)).toEqual([]);
  });

  it("names what is wrong: the home's head, a list that has the page, a second h1, no frame, noindex", (): void => {
    expect(phonePageProblems({ ...sound, html: page(renderHead()) })).toHaveLength(3);
    expect(phonePageProblems({ ...sound, sitemap: `<loc>${PHONE_URL}</loc>` })).toEqual(["sitemap.xml lists it"]);
    expect(phonePageProblems({ ...sound, llms: `[Phone view](${PHONE_URL})` })).toEqual(["llms.txt lists it"]);
    expect(phonePageProblems({ ...sound, html: page(renderPhoneHead(), `${body}<h1>x</h1>`) })).toEqual(["it has not exactly one <h1>"]);
    for (const unframed of ["", '<div data-phone-sim="inactive"></div>']) {
      expect(phonePageProblems({ ...sound, html: page(renderPhoneHead(), joinPrerenderedHomeCopies(copy(""), copy(""), copy(unframed))) })).toEqual([
        "its wide copy has no phone frame",
      ]);
    }
    expect(phonePageProblems({ ...sound, html: page(renderPhoneHead().replace("index,follow", "noindex")) })).toEqual(["it is noindex"]);
    expect(phonePageProblems({ ...sound, html: page(renderPhoneHead().replace(`canonical" href="${SITE_URL}`, `canonical" href="${PHONE_URL}`)) })).toEqual([
      "its canonical is not the home's",
    ]);
  });
});

describe("the first paint of /phone", (): void => {
  it("the framed copy comes first, with the one h1", (): void => {
    expect([...body.matchAll(/data-home-first-paint="(\w+)"/g)].map((match) => match[1])).toEqual(["phone", "desktop", "mobile"]);
    expect(body.match(/<h1\b/g)).toHaveLength(1);
    expect(body.indexOf("<h1")).toBeLessThan(body.indexOf('data-home-first-paint="desktop"'));
  });

  it("only its style hides the desktop copy on a wide window", (): void => {
    expect(homeFirstPaintCss()).not.toContain('"phone"');
    expect(homeFirstPaintCss({ phone: true })).toContain('@media (min-width: 1280px){[data-home-first-paint="desktop"]{display:none!important}}');
    expect(homeFirstPaintCss({ phone: true })).toContain('@media not all and (min-width: 1280px){[data-home-first-paint="phone"]{display:none!important}}');
  });
});
