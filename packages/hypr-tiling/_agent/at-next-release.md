# At the next release

For whoever cuts the release. These options are documented before they are on
npm, so the docs say "from the next release". Do this in the release commit,
then empty the lists below.

Find every mark:

```bash
git grep -n -i -E "next release|from the next$" -- packages/hypr-tiling/README.md packages/hypr-tiling/engine apps/web/src/docs-page.tsx apps/web/src/llms.ts
```

## Take the mark off

- `interaction.folds.wheelSwipe`
  - `packages/hypr-tiling/README.md`: the swipe rules ("Folded panes open by a
    finger's swipe") and "Folding".
  - `packages/hypr-tiling/engine/types.ts`: `interaction.swipe` and
    `TilingFoldsCapability.wheelSwipe`. Then `pnpm build` and
    `pnpm api:docs` in `packages/hypr-tiling`.
  - `apps/web/src/docs-page.tsx` (two places) and `apps/web/src/llms.ts`.
- `interaction.maximize.titleBarDoubleClick`
  - `packages/hypr-tiling/README.md`: "Maximize".
  - `packages/hypr-tiling/engine/types.ts`: its own comment, then `api:docs` as
    above.
- `interaction.grouping.swipeTabs`
  - `packages/hypr-tiling/README.md`: the table of `grouping` options.
  - `packages/hypr-tiling/engine/types.ts`: its own comment, then `api:docs` as
    above.

## Add to the lists of what is off by default

- `folds.wheelSwipe`, `maximize.titleBarDoubleClick` and `grouping.swipeTabs`:
  the README's "Opt-in, off by default" and the two lists in
  `apps/web/src/docs-page.tsx`.
