import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

// Hand-rolled static prerender for this Vite SPA: the lightest mechanism that
// puts the homepage's semantic content into the initial HTML (no SSG framework).
// Order: `vite build` (client) -> `vite build --ssr` (server bundle) -> this
// script injects the rendered head + body into dist/index.html and writes
// dist/llms.txt.

const here = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(here, "dist");
const workspaceAssetsDir = resolve(here, "..", "..", "assets");
const serverEntry = resolve(here, "dist-server/entry-server.mjs");
const templatePath = resolve(distDir, "index.html");

const {
  render,
  renderPhone,
  renderHead,
  renderPhoneHead,
  renderHomeFirstPaintStyle,
  phoneCopyProblems,
  phonePageProblems,
  PHONE_PATH,
  renderDocs,
  renderDocsHead,
  docsPagePaths,
  llmsTxt,
  sitemapXml,
  loadSite,
  hiddenPublicFiles,
  renderContentPage,
  renderContentPageHead,
  renderSectionIndex,
  renderSectionIndexHead,
  renderNotFound,
  renderNotFoundHead,
} = await import(serverEntry);

// The home ships both layouts (desktop, then mobile); the inline style shows
// the one that fits the viewport before any script runs.
const appHtml = render();
// The home HTML carries one <h1> (the mobile copy's is a placeholder the first-paint
// script turns into the heading) and the phone layout's words, each home copy checked on
// its own: the desktop copy has the Phone view's two columns and the section at the end of
// the Features pane; the mobile copy has no columns (so not their click line) and the
// section at the end of the Intro pane, the one pane a phone's first paint carries.
if ((appHtml.match(/<h1\b/g) ?? []).length !== 1) {
  throw new Error("prerender: the home HTML must carry exactly one <h1>");
}
const phoneCopyIssues = phoneCopyProblems(appHtml);
if (phoneCopyIssues.length > 0) {
  throw new Error(`prerender: the phone layout's words are not in the home HTML: ${phoneCopyIssues.join(" | ")}`);
}
const headHtml = `${renderHead()}\n    ${renderHomeFirstPaintStyle()}`;
// Every docs page (the hub at /docs, one page per topic below it), by path.
const docsHtmlByPath = new Map(docsPagePaths().map((path) => [path, renderDocs(path)]));

// The use-case and blog pages (apps/web/content). Every content check runs
// again here, so a bad page stops the build with the full list of problems.
let site;
try {
  site = loadSite(here, docsHtmlByPath);
} catch (error) {
  if (error?.name === "ContentProblemsError") {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
for (const warning of site.warnings) {
  console.warn(`content: warning: ${warning}`);
}

const template = readFileSync(templatePath, "utf8");

if (!template.includes("<!--app-html-->")) {
  throw new Error("prerender: <!--app-html--> marker missing from dist/index.html");
}
if (!template.includes("<!--app-head-->")) {
  throw new Error("prerender: <!--app-head--> marker missing from dist/index.html");
}

// Replacer functions insert the rendered HTML literally: a string replacement
// would expand `$&`, `$'`, `` $` `` and `$$` inside it (the home HTML carries an
// inline script).
const finalHtml = template
  .replace("<!--app-head-->", () => headHtml)
  .replace("<!--app-html-->", () => appHtml);

// /phone is the home with the Phone view on (src/phone-route.ts): the same page under its own title, with the home's
// canonical. It is the one built page the sitemap and llms.txt leave out, so its own check says so here.
const phoneHtml = template
  .replace("<!--app-head-->", () => `${renderPhoneHead()}\n    ${renderHomeFirstPaintStyle({ phone: true })}`)
  .replace("<!--app-html-->", () => renderPhone());
const sitemap = sitemapXml(site);
const llms = llmsTxt(site);
const phoneIssues = [...phoneCopyProblems(phoneHtml), ...phonePageProblems({ html: phoneHtml, sitemap, llms })];
if (phoneIssues.length > 0) {
  throw new Error(`prerender: ${PHONE_PATH}: ${phoneIssues.join(" | ")}`);
}

// The docs pages reuse the same built client template (hashed asset paths are
// absolute, so they resolve from /docs/<page> too) with each page's head + body.
const docsFinalHtmlByPath = new Map(
  [...docsHtmlByPath].map(([path, html]) => [
    path,
    template
      .replace("<!--app-head-->", () => renderDocsHead(path))
      .replace("<!--app-html-->", () => html),
  ]),
);

const robotsTxt = `User-agent: *
Allow: /

Sitemap: https://hypr-tiling.n-uf.com/sitemap.xml
`;

const distSocialDir = resolve(distDir, "social");
mkdirSync(distSocialDir, { recursive: true });

const socialImageSource = resolve(
  workspaceAssetsDir,
  "hypr-tiling-social-preview.png",
);
const socialImageDestination = resolve(
  distSocialDir,
  "hypr-tiling-social-preview.png",
);

if (!existsSync(socialImageSource)) {
  throw new Error(`prerender: missing social image at ${socialImageSource}`);
}

copyFileSync(socialImageSource, socialImageDestination);

// The site icons (favicon.svg, icon-192.png, apple-touch-icon.png, favicon.ico)
// live in public/ and vite copies them into dist; a missing one fails the build
// here instead of shipping a 404 for the icon Google reads.
for (const icon of ["favicon.svg", "icon-192.png", "apple-touch-icon.png", "favicon.ico"]) {
  if (!existsSync(resolve(distDir, icon))) {
    throw new Error(`prerender: dist/${icon} is missing (it belongs in apps/web/public/)`);
  }
}

writeFileSync(templatePath, finalHtml, "utf8");
for (const [path, html] of [[PHONE_PATH, phoneHtml], ...docsFinalHtmlByPath]) {
  const dir = resolve(distDir, ...path.split("/").filter(Boolean));
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, "index.html"), html, "utf8");
}
writeFileSync(resolve(distDir, "llms.txt"), llms, "utf8");
writeFileSync(resolve(distDir, "robots.txt"), robotsTxt, "utf8");
writeFileSync(resolve(distDir, "sitemap.xml"), sitemap, "utf8");

// Use-case and blog pages ship no tiling app JavaScript: the template's module
// script and its modulepreload links are dropped (the stylesheet and fonts
// stay), so they read fully with JavaScript off.
// Vercel Web Analytics is the one script they get: the React root mounts
// <Analytics /> (src/app.tsx) for / and /docs, which these pages never load, so
// the same two tags go in by hand (what @vercel/analytics injects: the queue
// stub with the query-stripping `beforeSend`, then the deferred script).
const analyticsVersion = JSON.parse(
  readFileSync(resolve(here, "node_modules/@vercel/analytics/package.json"), "utf8"),
).version;
const analyticsTags =
  `<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};` +
  `window.va("beforeSend",function(e){var u=new URL(e.url);u.search="";return Object.assign({},e,{url:u.toString()})})</script>` +
  `<script defer src="/_vercel/insights/script.js" data-sdkn="@vercel/analytics/react" data-sdkv="${analyticsVersion}"></script>`;
const staticTemplate = template
  .replace(/<script\b[^>]*\btype="module"[^>]*>\s*<\/script>\s*/g, "")
  .replace(/<link\b[^>]*\brel="modulepreload"[^>]*>\s*/g, "")
  .replace("</head>", () => `${analyticsTags}</head>`);
if (/type="module"|modulepreload/.test(staticTemplate) || !staticTemplate.includes('rel="stylesheet"')) {
  throw new Error("prerender: could not strip the module script from the template for the content pages");
}
if (!staticTemplate.includes("/_vercel/insights/script.js")) {
  throw new Error("prerender: the analytics tags did not land in the content pages' template");
}

function writeStaticPage(pathname, headHtml, bodyHtml) {
  const dir = resolve(distDir, ...pathname.split("/").filter(Boolean));
  mkdirSync(dir, { recursive: true });
  const html = staticTemplate
    .replace("<!--app-head-->", () => headHtml)
    .replace("<!--app-html-->", () => bodyHtml);
  writeFileSync(resolve(dir, "index.html"), html, "utf8");
}

// A draft the build leaves out (production mode) writes no page above and no
// share image here: vite copied public/ wholesale, so its image is removed.
for (const file of hiddenPublicFiles(site)) {
  rmSync(resolve(distDir, `.${file}`), { force: true });
}

// site.pages holds the pages this build shows: the live ones, plus the drafts
// in preview mode (SHOW_DRAFTS=1 or VERCEL_ENV=preview). A hidden draft gets no
// directory at all, so it answers 404.
const sections = [...new Set(site.pages.map((page) => page.section))];
for (const section of sections) {
  writeStaticPage(`/${section}`, renderSectionIndexHead(section, site), renderSectionIndex(section, site));
}
for (const page of site.pages) {
  writeStaticPage(page.path, renderContentPageHead(page), renderContentPage(page, site));
}

// dist/404.html: Vercel serves a top-level 404.html, with a 404 status, for any
// path that has no file (vercel.json has no rewrite that would catch them). The
// page is noindex, has no canonical and uses the same template as the guides.
writeFileSync(
  resolve(distDir, "404.html"),
  staticTemplate
    .replace("<!--app-head-->", () => renderNotFoundHead())
    .replace("<!--app-html-->", () => renderNotFound(site)),
  "utf8",
);

console.log(
  `prerender: wrote dist/index.html (${finalHtml.length} bytes), dist${PHONE_PATH}/index.html (${phoneHtml.length} bytes), ${docsFinalHtmlByPath.size} docs page(s) (largest ${Math.max(...[...docsFinalHtmlByPath.values()].map((html) => html.length))} bytes), ${site.pages.length} content page(s) (${site.hidden.length} draft(s) left out) and ${sections.length} section index(es), llms.txt, robots.txt, sitemap.xml, social image, and the site icons`,
);
