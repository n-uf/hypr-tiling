# Content layer: use-case and blog pages

Markdown pages for `/use-cases/<slug>` and `/blog/<slug>`, rendered to static HTML
at build time. They ship no tiling app JavaScript and read the same with JS off.

## Adding a page

1. Write `apps/web/content/<section>/<slug>.md` (`<section>` is `use-cases` or `blog`;
   `<slug>` is lower case with hyphens). Only `<slug>.md` files are pages: a
   `.draft.md` or `.review.md` in those folders stops the build.
2. Front matter, all fields required: `title` (at most 60 characters),
   `description` (120 to 155), `h1`, `mainKeyword` (one page each; the home's
   "react tiling window manager" and the docs' "hypr-tiling documentation" are taken),
   `kind` (use-case, how-to, what-is, comparison, best-tools), `published` and
   `updated` (`YYYY-MM-DD`, real, not after today in UTC: a build just before UTC midnight rejects tomorrow's date;
   a scheduled page is the exception, see "Scheduling a page"), `author: n-uf`, `takeaways`
   (3 to 5), `faq` (4 to 5, each `q` and `a`), `sources` (`title`, https `url`,
   `checked` date) and `related` (2 to 4 site paths). One optional field: `draft`
   (`true` or `false`, default `false`).
3. Body: markdown with H2/H3, paragraphs, lists, tables, fenced code, links, inline
   code. No h1 (it comes from the front matter), no raw HTML, no images yet. The first
   paragraph is the lede. Links are relative (`/docs/quickstart`, `/blog/other`), must
   point at a real page (a docs page from `src/docs-pages.ts`, or a use-case or blog
   page) and, with an anchor, at an id on that page, and at most 2 per target (each
   docs page counts as its own target). Link a moved guide by its page
   (`/docs/save-restore-layout`), never `/docs#howto-save-restore`: the validator
   refuses an old single-page anchor and names the new URL. See `docs-ia.md`.
4. Render the share images: `pnpm --filter hypr-tiling-web og` (needs Chrome and
   network for the fonts), then commit `apps/web/public/og/*.png`.
5. Nothing to regenerate: the client index (`src/content-index.generated.ts`) is
   git-ignored and written by `prebuild`, `predev`, `pretypecheck` and `pretest`.
   `pnpm --filter hypr-tiling-web content:check` runs every check and the generator
   without writing anything.

## Scheduling a page

A finished, reviewed page can merge to `main` before its go-live day and appear on
that day with no further edit.

1. Merge the page with `draft: true` and `published: <go-live date>` (UTC,
   `YYYY-MM-DD`; it may be in the future). Set `updated` to the same date. Every other
   rule applies as usual, and a draft is checked on every build, so a mistake in it
   fails now, not on go-live day. A non-draft page's dates still may not be in the future.
2. `.github/workflows/publish.yml` runs daily at 00:10 UTC (and by hand from the
   Actions tab, "Run workflow"). `apps/web/scripts/publish-due.mjs` sets `draft: false`
   on every draft whose `published` date is today or earlier, and nothing else. When
   something changed, the workflow runs two jobs, so the deploy key never meets third-party
   code (steps of one job are not isolated from each other). Both jobs check out `github.sha`
   (the main commit the run started on); only the patch and the page list cross between them,
   never a commit id.
   - Job `build` has no secret. In this order: `publish-due.mjs` (Node standard library only,
     nothing installed yet) flips the pages and writes the page list; `git diff` saves the flip as
     a patch of `apps/web/content`; patch and page list are **uploaded as one artifact (`flip`,
     kept a day) right away, before any install or cache restore**, and checked by its checksum in
     the push job. The step that saves the patch also computes the checksum (sha256 of the sha256
     list of `flip.patch` and `pages.txt`) into the job output `sum`: a post step of an action
     that runs after the build could delete and re-upload the artifact, but it cannot change an
     earlier step's output. Only then: pnpm, the dependency cache, the install, and the
     production build with the content checks. The job output `ready` is set **only after the
     build passed**; a red build fails the run and pushes nothing.
   - The page list (`pages.txt` in the artifact, written by `publish-due.mjs --pages-file`) is one
     repo path per line, `apps/web/content/<section>/<slug>.md`, sorted bytewise (`LC_ALL=C`) and
     unique. The guard refuses any other shape (blank line, other path, unsorted, duplicate).
   - Job `push` runs only when `needs.build.outputs.ready == 'true'` (the `publish` environment,
     which releases the secret to runs on `main` only; `contents: read`; stops at its first step if
     the secret is empty). It runs nothing but git and first-party actions, no node or pnpm, and
     reads the page list from the downloaded artifact (not from a build output), after recomputing
     the checksum of the artifact's two files and refusing a mismatch with the build job's `sum`.
     `apps/web/scripts/check-flip-patch.sh <patch> <page list>`, from its own checkout, first
     judges the patch itself, before anything is written: under 64 KB, no NUL byte, every line
     fits the unified-diff grammar of a `git diff` (file headers, `@@` hunk headers whose line
     counts the hunk must match, ` `/`-`/`+` lines, `\ No newline at end of file`; a stray or blank
     line is refused) with one hunk per file, then `git apply --numstat/--summary/--check`: only
     `apps/web/content/<blog|use-cases>/<slug>.md`, no create, delete, rename or mode change, one
     line per file. Only then does it `git apply --index` and re-check the result: every change is
     the `draft: true` -> `draft: false` line inside the front matter of an existing page whose
     `published` day is today or earlier (UTC), and the changed files are exactly the page list's
     (its tests: `node --test scripts/check-flip-patch.test.mjs`, part of the web `test` script).
     The workflow step then checks once more, itself, that `git diff --cached --name-only`
     (sorted) equals the page list exactly, and only then commits one
     `publish: <section>/<slug>[, ...]` line as github-actions[bot] and pushes to `main`; Vercel
     builds it like any push. Every git command there runs with hooks off, and the key is written
     to a private temp file only around each `git push` / `git fetch` and removed right after (ssh
     with `-F /dev/null`, no agent, no proxy, GitHub's SSH host key pinned).
   - **Explicit remote, never force.** `main` is protected by a ruleset (required checks, no
     force-push, no deletion) that only the repo's write deploy key "publish-bot (scheduled
     publishing)" may bypass (secret `PUBLISH_DEPLOY_KEY`), and the bypass lifts every rule for the
     key, force-push and deletion included. So the push code is the only limit and is
     security-relevant: it pushes to `git@github.com:n-uf/hypr-tiling.git` (never the name
     `origin`) with exactly `HEAD:refs/heads/main` (never `--force`/`-f`, never a `+` or an empty
     source on the push refspec, `--no-follow-tags`, so no tag goes along), and fetches with the
     same URL, `--no-tags` and `+refs/heads/main:refs/remotes/origin/main`. A deploy-key push does trigger CI, unlike a token
     push. A push refused because `main` moved (non-fast-forward) fetches `main`, rebases the flip
     onto it and retries, up to 3 pushes, with no rebuild (the commits pulled in passed `main`'s
     checks, and Vercel's build of the push is the last check). After each rebase the flip must be
     exactly one commit on top of the fetched `main`, and the guard runs again on it
     (`check-flip-patch.sh --rebased` on that commit's `git diff HEAD~1 HEAD`, judged against
     `HEAD~1` on a throwaway index: still due, one draft line, same pages as the page list, tree =
     base + patch), so a page `main` moved to a later `published` day is not published early; if
     that fails nothing is pushed. A rebase conflict or any other refusal fails the run.
   - **Key check (verify-key).** `gh workflow run publish.yml -R n-uf/hypr-tiling --ref main -f
     verify-key=true` runs the workflow with the boolean input `verify-key` (default false). The
     build job then does nothing (no checkout, flip, install or build) and the push job runs only
     the key check and `git ls-remote git@github.com:n-uf/hypr-tiling.git refs/heads/main` over
     the same pinned ssh, which proves the key and the path without a checkout, commit or push. A
     scheduled run has no inputs and can never take this path; every step that commits or pushes
     is skipped in it, and the push step refuses to run there on its own.
   - Nothing due: no build, no commit, no deploy. A red publish run is worth one rerun first: the
     library's `workspace-tab-drop` test can flake under load in the build step. The jobs only run
     in `n-uf/hypr-tiling`, and their actions are pinned by commit SHA. Preview what is due with
     `node apps/web/scripts/publish-due.mjs --dry-run [--today YYYY-MM-DD]`.

   Write the field exactly `draft: true` or `draft: false`: the script edits that line by
   pattern, so the validator refuses other spellings (`draft : true`, `"draft": true`,
   `draft: True`). A draft whose go-live date is already past only warns: it goes live on
   the next publish run, with that past date.
3. One rule decides "live": `draft !== true` (`src/content/live.ts`, `isLive`). In a
   production build (a local `pnpm build`, CI, Vercel production) a draft has no HTML
   (it answers 404), no share image in `dist`, and is absent from the sitemap, the
   section index, "Read next" cards, `llms.txt`, the home page's and the docs pages' links
   (both home copies) and the nav. A section whose pages are all drafts has no index
   page, no nav link and no sitemap entry, as if it were empty.
4. Drafts show only on a Vercel preview (`VERCEL_ENV=preview`) or with `SHOW_DRAFTS=1`
   (`pnpm dev` sets it): they render like any page, with a "Scheduled for <date>" badge
   before the h1 and `<meta name="robots" content="noindex">`, listed in indexes and
   links so a try sees the whole batch. They stay out of the sitemap.
5. A live page must never link to a draft. A production build fails, naming the page
   and the link, when a live page's body links or `related` paths point at a draft (a
   preview build only warns). Draft-to-live links are fine, and so are draft-to-draft
   links when the target goes live the same day or earlier; a draft linking (body or
   `related`) to a draft that goes live later fails in both modes, because the link
   would 404 in between. `related` entries cannot be gated: add a `related` entry to a
   scheduled page in a follow-up after the publish commit lands.
   **Link lines merge with the draft** by wrapping the sentence in a live block:

   ```
   Compare it with {{live:/blog/other-page}}the [other guide](/blog/other-page), which shows
   the same layout in a docking manager.{{/live}}
   ```

   The sentence renders only once `/blog/other-page` is shown: live, or a draft in a
   preview build. A production build removes it (and the space before it) until the
   target's flip, then the daily publish run brings it live along with the target, with
   no second commit. Links inside a block to its own target pass the draft-link rule;
   a bare link outside a block still fails. The build also fails for a target that is not
   a use-case or blog page of this site (no anchor, no trailing slash, not the page itself),
   a nested block, a stray `{{/live}}`, an unclosed `{{live:...}}`, a block across a
   paragraph break, a block in a heading, list item (loose ones too), table, quote or
   code (a code span or fence: markers inside code are refused, not skipped), a block that
   cuts through a link or other formatting (wrap whole sentences of one paragraph), a
   block that is the whole first paragraph (the lede must survive when it is hidden), and a
   marker in the front matter (blocks work in the body only). A later paragraph that holds
   only a hidden block disappears. The keyword and length hints judge the page as
   production renders it, without hidden blocks.
6. Undo: revert the publish commit, or set `draft: true` again (with `published` and
   `updated` set to the new go-live date).
7. Caveats: GitHub can start a scheduled run up to about an hour late, and switches
   schedules off in a repo with no activity for 60 days (re-enable from the Actions
   tab). The publish commit is built before it is pushed, and CI and Vercel build it
   again after; if Vercel's build fails the previous version stays live. `published` ends up as the go-live
   date, so run the workflow by hand early rather than editing dates.

## Where things live

- `src/content/`: types, front-matter reader, markdown renderer, checks
  (`validate.ts`), loader (`site.ts`), sitemap, and the live rule plus build-mode
  switch (`live.ts`), and the `{{live:/path}}` blocks (`live-blocks.ts`). `ContentSite.pages` holds what the build shows; `hidden` holds
  the drafts a production build leaves out. Unit tests sit next to them.
- `src/content-page.tsx`, `src/content-head.ts`: the page components and the head tags
  with JSON-LD. `src/entry-server.tsx` exports them to `prerender.mjs`.
- `scripts/content-index.mjs` and `scripts/render-og.mjs` bundle the same TypeScript
  with Vite (`scripts/lib/site-module.mjs`), so the build runs the checks the tests cover.
- The page bodies never reach the client bundle: only the home page and the docs pages read
  `src/content-index.generated.ts` (section, slug, path, title, h1, description), for
  the pages the build shows.
- The home links every live page by name, one link each under a "Guides" heading (the
  Use cases tile on desktop, the intro tile's footer on the mobile layout, in all three
  skins), plus Docs, Use cases and Blog in the intro tile's row. The links come from
  `src/content-index.generated.ts` (`guideLinks()` in `src/docs.tsx`), so a draft never
  gets one; the anchor is the page title up to its colon. A new page needs no home edit.
- The site icons (`public/favicon.svg`, `icon-192.png`, `apple-touch-icon.png`,
  `favicon.ico`) are committed. After changing `public/favicon.svg`, run
  `pnpm --filter hypr-tiling-web icons` (needs Chrome) to re-render the other three from it.
- `src/home-head.ts`: the home page's head tags and JSON-LD graph (the WebSite node
  with the site name lives here and in `src/content-head.ts`). The docs pages' heads
  are in `src/docs-head.ts`, from the registry `src/docs-pages.ts`.
- Docs pages: `src/docs-pages.ts` lists every prerendered docs URL. The content
  layer reads it for three things: the paths a link may name and the sitemap
  entries; the ids found on each page's prerendered HTML (`docsAnchorIds` in
  `src/content/build.tsx`, which checks `/docs/<page>#id` links and the page
  chrome's own docs links); and the map of old `/docs#id` anchors
  (`movedDocsAnchorTarget`) behind the validator's refusal above. A new docs page
  needs an entry there, nothing in the content layer.
- `apps/web/scripts/publish-due.mjs` and `.github/workflows/publish.yml`: the daily flip.
