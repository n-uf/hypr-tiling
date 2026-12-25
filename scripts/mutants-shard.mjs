#!/usr/bin/env node
// One share of the package's mutant suites (packages/hypr-tiling/scripts/*-mutants.mjs), for a machine that cannot run
// them all within its time limit: every n-th file, in name order, each through scripts/mutants.mjs. A new suite joins a
// share by itself. Every file of the share runs, also after a red one; the exit is non-zero if any was red.
//
//   node scripts/mutants-shard.mjs 2/5          run the second of five shares
//   node scripts/mutants-shard.mjs 2/5 --list   print its files

import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Suites that need a browser: they run a browser spec with a runner of their own, not jest. */
const BROWSER = ["fold-spine-touch-mutants.mjs"];

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const folder = "packages/hypr-tiling/scripts";

const [, index, count] = (/^(\d+)\/(\d+)$/.exec(process.argv[2] ?? "") ?? []).map(Number);
if (!(index >= 1 && index <= count)) {
  console.error("usage: node scripts/mutants-shard.mjs <i>/<n> [--list]   (1 <= i <= n)");
  process.exit(2);
}

const all = readdirSync(join(root, folder)).filter((name) => name.endsWith("-mutants.mjs")).sort();
const gone = BROWSER.filter((name) => !all.includes(name));
if (gone.length > 0) throw new Error(`mutants-shard: BROWSER names a file that is not there: ${gone.join(", ")}`);
const share = all.filter((name) => !BROWSER.includes(name)).filter((_, i) => i % count === index - 1);
if (share.length === 0) throw new Error(`mutants-shard: share ${index}/${count} is empty`);

if (process.argv.includes("--list")) {
  console.log(share.join("\n"));
  process.exit(0);
}

const red = [];
for (const name of share) {
  console.log(`=== ${name} ===`);
  const run = spawnSync(process.execPath, ["scripts/mutants.mjs", "--list-file", `${folder}/${name}`], { cwd: root, stdio: "inherit" });
  if (run.status !== 0) red.push(name);
}
console.log(`\nshare ${index}/${count}: ${share.length - red.length}/${share.length} suites as expected${red.length ? `; not: ${red.join(", ")}` : ""}`);
process.exit(red.length ? 1 : 0);
