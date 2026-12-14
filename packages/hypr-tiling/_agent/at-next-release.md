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
- `assumedSize`
  - `packages/hypr-tiling/README.md`: "The first paint of a server render";
    drop its "Before that release" sentence too.
  - `packages/hypr-tiling/engine/types.ts`: `TilingRendererCommonProps.assumedSize`,
    then `api:docs` as above.
  - `apps/web/src/docs-page.tsx` (Render on the server: drop its "Until then"
    sentence) and `apps/web/src/docs-pages.ts` (the same guide's summary).

## Change what stops being true

A finger held on a title bar moves a pane while the layout folds too. These say
that a touch can't, and carry no mark. Keep each article's word limits.

- `apps/web/src/docs-page.tsx`: "A mouse or a pen can move a pane drawn open
  while the layout folds; a touch there is left to the fold swipe."
- `apps/web/src/docs.tsx`: "Drag in folded layouts" needs a finger's hold, with
  the new version.
- `apps/web/content/blog/react-mosaic-alternatives.md`: the hypr-tiling row of
  the table ("off while the layout folds") and "Touch".
- `apps/web/content/blog/react-layout-library.md`: "Phones".
- `apps/web/content/blog/what-is-a-tiling-window-manager.md`: "Phones".
- `apps/web/content/use-cases/react-dockable-panels.md`: the answer that starts
  "Partly. Alt+M", and "Other gestures work on the same tree". Keyboard moves
  stay off while it folds.
- `apps/web/content/use-cases/react-drag-and-drop-dashboard.md`: the answer that
  starts "Yes, with config.fold", and the table's "Touch" row.
- `apps/web/content/use-cases/react-resizable-split-panes.md`: the answer that
  starts "Partly. On touch screens".

Find others:

```bash
git grep -n -i -E "mouse or (a )?pen" -- apps/web/content apps/web/src packages/hypr-tiling/README.md
```

## Add to the lists of what is off by default

- `folds.wheelSwipe`, `maximize.titleBarDoubleClick` and `grouping.swipeTabs`:
  the README's "Opt-in, off by default" and the two lists in
  `apps/web/src/docs-page.tsx`.
