#!/usr/bin/env node
// Red controls for the fold spine above a divider's touch area (T2, a browser spec:
// apps/web/scripts/fold-spine-touch-spec.mjs). The repo's runner runs jest only, so this file runs its own: it applies
// each mutant (`find` must occur once), runs the spec, puts the file back byte for byte (also on Ctrl-C), and a mutant
// is killed when the spec fails in the branch it names (`overlap`, `gutter`, or `controls`). A control run on the real code first.
//
//   node packages/hypr-tiling/scripts/fold-spine-touch-mutants.mjs [--seeds N]   (from the repo root; LIVE_LIBS as for
//                                                                                the spec)
// Run it alone: it edits a source file while the spec runs (the spec's own vite server reloads it).

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const CHROME_CSS = resolve(root, "packages/hypr-tiling/react/renderer/chrome-interaction-css.ts");
const SPEC = resolve(root, "apps/web/scripts/fold-spine-touch-spec.mjs");
const RAIL = "  .hpt-root [data-hpt-fold-rail] { z-index: 2; }\n";
const TITLE_BAR_CONTROLS =
  '  .hpt-root [data-hpt-leaf] header :is(button, [role="button"], [role="group"]) { position: relative; z-index: 2; }\n';

export const MUTANTS = [
  {
    name: "the rail is not stacked above the divider's touch area",
    find: RAIL,
    replace: "",
    branch: "overlap",
  },
  {
    name: "the rail is stacked over the drawn gutter too",
    find: RAIL,
    // The rail clips its content (`overflow-hidden`), so the reach past it needs the clip lifted too.
    replace:
      '  .hpt-root [data-hpt-fold-rail] { z-index: 2; overflow: visible !important; }\n  .hpt-root [data-hpt-fold-rail]::after { content: ""; position: absolute; inset: -16px; }\n',
    branch: "gutter",
  },
  {
    name: "built-in title-bar controls are not stacked above the divider's touch area",
    find: TITLE_BAR_CONTROLS,
    replace: "",
    branch: "controls",
  },
];

const passthrough = process.argv.slice(2);
function spec() {
  const run = spawnSync(process.execPath, [SPEC, ...passthrough], { cwd: resolve(root, "apps/web"), encoding: "utf8", env: process.env });
  return { ok: run.status === 0, out: `${run.stdout}${run.stderr}` };
}

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const original = readFileSync(CHROME_CSS, "utf8");
  const restore = () => writeFileSync(CHROME_CSS, original);
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      restore();
      process.exit(130);
    });
  }
  const results = [];
  try {
    const control = spec();
    results.push({ name: "control", ok: control.ok });
    console.log(`${control.ok ? "green" : "RED  "}  control`);
    if (!control.ok) console.log(control.out.split("\n").slice(-20).join("\n"));
    for (const m of MUTANTS) {
      const count = original.split(m.find).length - 1;
      if (count !== 1) {
        results.push({ name: m.name, ok: false });
        console.log(`BAD     ${m.name}: find text occurs ${count} times`);
        continue;
      }
      writeFileSync(CHROME_CSS, original.replace(m.find, () => m.replace));
      const run = spec();
      restore();
      const killed = !run.ok && run.out.includes(`FAIL  ${m.branch}:`);
      results.push({ name: m.name, ok: killed });
      console.log(`${killed ? "killed  " : "SURVIVED"}  ${m.name} (${m.branch})`);
      if (!killed) console.log(run.out.split("\n").slice(-12).join("\n"));
    }
  } finally {
    restore();
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} as expected`);
  process.exit(failed.length ? 1 : 0);
}
