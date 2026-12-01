// Probe for `__tests__/dist-hydration.test.tsx`: a real server render (a plain `node` process, no `window`) of the
// shared hydration scene through the built CommonJS entry. Prints one JSON line: { html, error }.
"use strict";

const { resolve } = require("node:path");

const report = { html: null, error: null };
try {
  const tiling = require(resolve(__dirname, "..", "..", "dist", "index.cjs"));
  const React = require("react");
  const { renderToString } = require("react-dom/server");
  const { scene } = require("./hydration-scene.cjs");
  report.html = renderToString(scene(React, tiling));
} catch (error) {
  report.error = String(error && error.stack ? error.stack : error);
}
process.stdout.write(`${JSON.stringify(report)}\n`);
