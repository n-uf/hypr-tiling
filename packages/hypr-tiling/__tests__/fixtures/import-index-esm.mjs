// Probe for `__tests__/dist-esm-entries.test.ts`: imports the built ESM
// entries directly under Node and server-renders a two-pane layout through
// them. Prints one JSON line: { ok, error, leaves, frames }.

import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as React from "react";
import { renderToString } from "react-dom/server";

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, "..", "..", "dist");

const report = { ok: false, error: null, leaves: 0, frames: 0 };
try {
  const tiling = await import(pathToFileURL(resolve(dist, "index.mjs")).href);
  await import(pathToFileURL(resolve(dist, "devtools.mjs")).href);
  await import(pathToFileURL(resolve(dist, "workspaces.mjs")).href);
  const html = renderToString(
    React.createElement(tiling.TilingRenderer, {
      layout: {
        kind: "split",
        id: "root",
        axis: "horizontal",
        ratio: 0.5,
        first: { kind: "leaf", id: "left", tileId: "a" },
        second: { kind: "leaf", id: "right", tileId: "b" },
      },
      tiles: [
        { id: "a", title: "alpha" },
        { id: "b", title: "bravo" },
      ],
      config: tiling.DEFAULT_TILING_LAYOUT_CONFIG,
      onLayoutChange: () => undefined,
    }),
  );
  report.leaves = (html.match(/data-hpt-leaf="/g) ?? []).length;
  report.frames = (html.match(/data-hpt-leaf-frame=""/g) ?? []).length;
  report.ok = report.leaves === 2 && report.frames === 2;
} catch (error) {
  report.error = String(error && error.stack ? error.stack : error);
}
process.stdout.write(`${JSON.stringify(report)}\n`);
