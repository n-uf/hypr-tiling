// CI: is the committed apps/web/src/proof-facts.generated.ts what this build wrote?
//
// Everything must be equal (version, suites, tests, dependencies, peer ranges, licence, the file's shape) except the
// gzip sizes, which may differ by `SIZE_TOLERANCE`. The same bytes compress to slightly different sizes with another
// zlib (Homebrew's Node uses macOS's own, an official Node carries its own: 0.05% apart here), so an exact check
// failed for every library change whose facts were generated on a Mac.
//
// Run after the build, which rewrites the file: the committed one is read from git.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** How far a built size may be from the committed one, as a share of the committed one. */
export const SIZE_TOLERANCE = 0.005;

const FACTS_PATH = "apps/web/src/proof-facts.generated.ts";
/** A size's line in the facts object: `  gzipIndexBytes: 188491,`. */
const SIZE_LINE = /^( {2}(gzip\w*Bytes): )(\d+)(,)$/gm;

/** @param {string} source @returns {{ sizes: Map<string, number>, rest: string[] }} the sizes, and every line with the sizes blanked out */
function read(source) {
  const sizes = new Map();
  const rest = source.replace(SIZE_LINE, (_line, head, name, size, tail) => {
    sizes.set(name, Number(size));
    return `${head}<size>${tail}`;
  });
  return { sizes, rest: rest.split("\n") };
}

/**
 * What is wrong with the committed facts, one line each; empty when they are up to date.
 * @param {string} committed
 * @param {string} built
 * @returns {string[]}
 */
export function staleFacts(committed, built) {
  const was = read(committed);
  const is = read(built);
  const problems = [];
  if (is.sizes.size === 0) problems.push("the built facts hold no gzip sizes: has the file's format changed?");
  for (let line = 0; line < Math.max(was.rest.length, is.rest.length); line += 1) {
    if (was.rest[line] !== is.rest[line]) {
      problems.push(`line ${line + 1}: committed "${(was.rest[line] ?? "").trim()}", built "${(is.rest[line] ?? "").trim()}"`);
    }
  }
  for (const [name, size] of is.sizes) {
    const before = was.sizes.get(name);
    // A size only one of them has is a line that differs, reported above.
    if (before === undefined || Math.abs(size - before) <= before * SIZE_TOLERANCE) continue;
    const share = (((size - before) / before) * 100).toFixed(2);
    problems.push(`${name}: committed ${before}, built ${size} (${size > before ? "+" : ""}${share}%, more than ${SIZE_TOLERANCE * 100}% apart)`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const committed = execFileSync("git", ["show", `HEAD:${FACTS_PATH}`], { cwd: root, encoding: "utf8" });
  const problems = staleFacts(committed, readFileSync(resolve(root, FACTS_PATH), "utf8"));
  if (problems.length > 0) {
    for (const problem of problems) console.error(`  ${problem}`);
    console.error(`::error file=${FACTS_PATH}::Stale proof facts (${problems.join("; ")}). Rebase on main, run 'pnpm build' and commit this file.`);
    process.exit(1);
  }
  console.log(`proof facts up to date (gzip sizes within ${SIZE_TOLERANCE * 100}%)`);
}
