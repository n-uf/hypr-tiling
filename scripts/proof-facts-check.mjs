// CI: fails when the committed apps/web/src/proof-facts.generated.ts isn't what this build wrote (what counts as the
// same: proof-facts-compare.mjs). Run it after the build, which rewrites the file: the committed one is read from git.
// This file is the command only, so it checks whenever it is run, by whatever path.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SIZE_TOLERANCE, staleFacts } from "./proof-facts-compare.mjs";

const FACTS_PATH = "apps/web/src/proof-facts.generated.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const committed = execFileSync("git", ["show", `HEAD:${FACTS_PATH}`], { cwd: root, encoding: "utf8" });
const problems = staleFacts(committed, readFileSync(resolve(root, FACTS_PATH), "utf8"));
if (problems.length > 0) {
  for (const problem of problems) console.error(`  ${problem}`);
  console.error(`::error file=${FACTS_PATH}::Stale proof facts (${problems.join("; ")}). Rebase on main, run 'pnpm build' and commit this file.`);
  process.exit(1);
}
console.log(`proof facts up to date (gzip sizes within ${SIZE_TOLERANCE * 100}%)`);
