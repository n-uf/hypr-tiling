// Probe for `__tests__/dist-hydration.test.tsx`: a real server render (a plain `node` process, no `window`) of the
// shared hydration scene through the built ESM entry. Prints one JSON line: { html, error }.

import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as React from "react";
import { renderToString } from "react-dom/server";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const report = { html: null, error: null };
try {
  const tiling = await import(pathToFileURL(resolve(here, "..", "..", "dist", "index.mjs")).href);
  const { scene } = require("./hydration-scene.cjs");
  report.html = renderToString(scene(React, tiling));
} catch (error) {
  report.error = String(error && error.stack ? error.stack : error);
}
process.stdout.write(`${JSON.stringify(report)}\n`);
