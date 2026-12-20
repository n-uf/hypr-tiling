# At the next release

For whoever cuts the release. These options are documented before they are on
npm, so the docs say "from the next release". Do this in the release commit,
then empty the lists below.

Find every mark:

```bash
git grep -n -i -E "next release|from the next$" -- packages/hypr-tiling/README.md packages/hypr-tiling/engine apps/web/src/docs-page.tsx apps/web/src/llms.ts
```

## Take the mark off

(none)

## Change what stops being true

A finger held on a title bar moves a pane while the layout folds too. These say
that a touch can't, and carry no mark. Keep each article's word limits.

(none)

Find others:

```bash
git grep -n -i -E "mouse or (a )?pen" -- apps/web/content apps/web/src packages/hypr-tiling/README.md
```

## Add to the lists of what is off by default

(none)
