#!/usr/bin/env node
// Red controls you can run: each property test is shown to fail on the mutants it claims to kill, and to pass on
// the real code (the control run).
//
// A mutant is a one-place change to a source file: `find` must occur exactly once in `file`; the runner writes
// `replace` there, runs each test file that must kill it on its own, and puts the file back byte for byte (also on
// Ctrl-C). A mutant survives when any of its test files still passes: the runner then exits non-zero.
//
// Some mutants live inside a test file as a stand-in reader passed to the property (an "arm"): the property itself
// asserts that every arm entry fails it. They are listed here with `arm: true` so the list is complete; the control run
// runs them.
//
// Usage (from the repo root):
//   node scripts/mutants.mjs                 control run, then every mutant
//   node scripts/mutants.mjs --control       control run only
//   node scripts/mutants.mjs --only <name>   one mutant (no control run)
//   node scripts/mutants.mjs --list          print the list
//   node scripts/mutants.mjs --list-file <path>   use another list (default: scripts/mutants.list.mjs)
//   node scripts/mutants.mjs --jest-config <file> run jest with that config, read from each package's folder (e.g. a
//                                                 local config that maps the libraries to their source)
//
// Run it alone: it edits source files in place while the tests run, so nothing else should run tests in the same
// checkout meanwhile. A lock file (.mutants.lock) refuses a second run.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const listFile = resolve(root, value("--list-file") ?? "scripts/mutants.list.mjs");
const { MUTANTS } = await import(pathToFileURL(listFile).href);

if (flag("--list")) {
  for (const m of MUTANTS) {
    console.log(`${m.arm ? "arm   " : "source"}  ${m.name}\n        kills: ${m.tests.join(", ")}${m.grep ? ` -t "${m.grep}"` : ""}${m.file ? `\n        in: ${m.file}` : ""}`);
  }
  process.exit(0);
}

const lock = resolve(root, ".mutants.lock");
if (existsSync(lock)) {
  console.error(`mutants: ${lock} exists: another run is in progress (delete it if not)`);
  process.exit(2);
}
writeFileSync(lock, String(process.pid));

let pending = null; // { path, original } while a mutant is applied
const restore = () => {
  if (pending != null) {
    writeFileSync(pending.path, pending.original);
    pending = null;
  }
};
const cleanUp = () => {
  restore();
  rmSync(lock, { force: true });
};
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    cleanUp();
    process.exit(130);
  });
}

// One jest for every package: the library's. Run from a package's folder, it reads that folder's jest config (the
// site, apps/web, has no jest of its own).
const jestBin = resolve(root, "packages/hypr-tiling/node_modules/jest/bin/jest.js");
const jestConfig = value("--jest-config");

/** Runs jest on `tests` in `pkg`; true when every test passes. */
function jestPasses(pkg, tests, grep) {
  const jestArgs = [jestBin, ...tests, "--silent"];
  if (jestConfig) jestArgs.push("--config", jestConfig);
  if (grep) jestArgs.push("-t", grep);
  const run = spawnSync(process.execPath, jestArgs, { cwd: resolve(root, pkg), stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
  return run.status === 0;
}

const results = [];
try {
  if (value("--only") == null) {
    // The control run: every test any mutant names, on the real code.
    const byPackage = new Map();
    for (const m of MUTANTS) {
      const set = byPackage.get(m.package) ?? new Set();
      m.tests.forEach((t) => set.add(t));
      byPackage.set(m.package, set);
    }
    for (const [pkg, tests] of byPackage) {
      const ok = jestPasses(pkg, [...tests]);
      results.push({ name: `control: ${pkg} (${tests.size} files)`, ok, verdict: ok ? "green" : "RED" });
      console.log(`${ok ? "green" : "RED  "}  control ${pkg}: ${[...tests].join(" ")}`);
    }
  }
  if (!flag("--control")) {
    const only = value("--only");
    if (only != null && !MUTANTS.some((m) => m.name === only && !m.arm)) {
      results.push({ name: `--only "${only}"`, ok: false, verdict: "no such source mutant" });
      console.log(`BAD    --only "${only}": no source mutant has that name (see --list)`);
    }
    for (const m of MUTANTS) {
      if (m.arm || (value("--only") != null && m.name !== value("--only"))) continue;
      const path = resolve(root, m.file);
      const original = readFileSync(path, "utf8");
      const count = original.split(m.find).length - 1;
      if (count !== 1) {
        results.push({ name: m.name, ok: false, verdict: `find text occurs ${count} times` });
        console.log(`BAD    ${m.name}: find text occurs ${count} times in ${m.file}`);
        continue;
      }
      pending = { path, original };
      writeFileSync(path, original.replace(m.find, () => m.replace));
      // Each test file the mutant names must fail on its own, so none is listed for a kill it does not make.
      const survivedIn = m.tests.filter((test) => jestPasses(m.package, [test], m.grep));
      restore();
      const killed = survivedIn.length === 0;
      results.push({ name: m.name, ok: killed, verdict: killed ? "killed" : "SURVIVED" });
      console.log(`${killed ? "killed  " : "SURVIVED"}  ${m.name}${killed ? "" : ` (passes: ${survivedIn.join(", ")})`}`);
    }
  }
} finally {
  cleanUp();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} as expected${failed.length ? `; not: ${failed.map((r) => r.name).join("; ")}` : ""}`);
process.exit(failed.length ? 1 : 0);
