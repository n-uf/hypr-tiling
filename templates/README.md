# hypr-tiling templates

Copyable starting points built on [`@n-uf/hypr-tiling`](https://github.com/n-uf/hypr-tiling/tree/main/packages/hypr-tiling):
each folder is a standalone Vite + React 19 + Tailwind v4 project with
simulated data, no chart or UI library, and a layout users can drag, resize,
group and save.

> [!CAUTION]
> ## Not yet stable
>
> **hypr-tiling is young and still changing. Its API, theming and saved
> layout format are not final.** Each template pins one exact version of
> `@n-uf/hypr-tiling`. Version numbers are dates (`YY.M.R`), so a newer release
> may break a template; read the
> [CHANGELOG](https://github.com/n-uf/hypr-tiling/blob/main/packages/hypr-tiling/CHANGELOG.md)
> before you upgrade the pinned version.

## Licence

**The template code in this folder is MIT** ([`LICENSE`](./LICENSE),
copyright n-uf, 2026): copy it, change it, ship it.

The templates depend on `@n-uf/hypr-tiling`, installed from npm. That package
is **source-available under the PolyForm Perimeter License 1.0.1, not open
source**, and that licence, not the MIT licence, governs hypr-tiling itself.
It is in the repository's root [`LICENSE`](../LICENSE) and ships inside the npm
package. Read it before you use hypr-tiling in a product.

The repository's root licence is not changed by anything in this folder, and
nothing here is hypr-tiling's source.

## Templates

| Folder | What it is | Pane library |
|---|---|---|
| [`react-dashboard-template`](./react-dashboard-template) | An analytics dashboard: KPI cards, area, bar and donut charts, a sortable table, a live log and alerts, in three workspaces. | none: charts are small inline-SVG components |

More templates (an admin shell, a trading terminal, an IDE workbench) are
planned and will be added here.

## Copy a template

[`degit`](https://github.com/Rich-Harris/degit) copies a folder of a Git
repository without its history. Its README says `degit user/repo/subdirectory`
copies a subdirectory, that the destination must be empty (or you pass
`--force`) and that it needs Node.js 20 or later (checked against degit 3.10.1,
2026-11-30). For a template here:

```bash
npx degit n-uf/hypr-tiling/templates/react-dashboard-template my-app
cd my-app
npm install
npm run dev
```

Each template folder is self-contained: it imports nothing from outside its own
folder, so the copy runs on its own.

You can also download the repository and take the folder by hand.

## For maintainers: the shared helpers

Small helpers that every template needs (a seeded random generator, number
formatting, SVG charts, a data table, saved-layout wiring, the light and dark
tiling theme) are written once in [`_shared`](./_shared) and **committed as a
copy** into each template's `src/lib/`, so a `degit` of one folder works alone.

```bash
node templates/check-shared.mjs          # fails when a copy differs from _shared
node templates/check-shared.mjs --sync   # rewrites the copies from _shared
```

A template carries only the shared files it uses. Edit `_shared`, run
`--sync`, and commit the copies with it.
