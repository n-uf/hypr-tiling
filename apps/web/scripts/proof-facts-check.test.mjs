// The CI check of the committed proof facts: everything exact, the gzip sizes within 0.5%.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { staleFacts } from "../../../scripts/proof-facts-compare.mjs";

const FACTS = readFileSync(new URL("../src/proof-facts.generated.ts", import.meta.url), "utf8");
const SCRIPTS = fileURLToPath(new URL("../../../scripts/", import.meta.url));
/** The real file with one field's value changed. */
const withField = (name, value) => {
  const line = new RegExp(`^(  ${name}: ).+(,)$`, "m");
  assert.match(FACTS, line, `${name} is in the file`);
  return FACTS.replace(line, (_all, head, tail) => `${head}${value}${tail}`);
};

test("the same facts are up to date", () => {
  assert.deepEqual(staleFacts(FACTS, FACTS), []);
});

for (const name of ["gzipIndexBytes", "gzipIndexWithLibrariesBytes", "gzipEngineBytes"]) {
  test(`${name}: up to 0.5% either way passes, one byte more fails with both numbers`, () => {
    const committed = withField(name, 200_000);
    for (const size of [200_000, 201_000, 199_000]) assert.deepEqual(staleFacts(committed, withField(name, size)), []);
    for (const size of [201_001, 198_999]) {
      const problems = staleFacts(committed, withField(name, size));
      assert.equal(problems.length, 1);
      assert.match(problems[0], new RegExp(`^${name}: committed 200000, built ${size} \\(`));
    }
  });
}

for (const [name, value] of [
  ["version", '"99.1.1"'],
  ["testSuites", 1],
  ["tests", 1],
  ["runtimeDependencyCount", 99],
  ["reactPeer", '"^99"'],
  ["reactDomPeer", '"^99"'],
  ["license", '"MIT"'],
]) {
  test(`${name} must be equal`, () => {
    const problems = staleFacts(FACTS, withField(name, value));
    assert.equal(problems.length, 1);
    assert.ok(problems[0].includes(`built "${name}: ${value},"`), problems[0]);
  });
}

test("one test more or less fails, however small the share", () => {
  const tests = Number(/^ {2}tests: (\d+),$/m.exec(FACTS)[1]);
  assert.equal(staleFacts(FACTS, withField("tests", tests + 1)).length, 1);
});

test("a dependency added or removed fails", () => {
  const added = FACTS.replace("  runtimeDependencies: [\n", '  runtimeDependencies: [\n    "left-pad",\n');
  assert.notEqual(added, FACTS);
  assert.notDeepEqual(staleFacts(FACTS, added), []);
  assert.notDeepEqual(staleFacts(added, FACTS), []);
});

test("a size that is missing on either side fails", () => {
  const without = FACTS.replace(/^ {2}gzipEngineBytes: \d+,\n/m, "");
  assert.notEqual(without, FACTS);
  assert.notDeepEqual(staleFacts(FACTS, without), []);
  assert.notDeepEqual(staleFacts(without, FACTS), []);
});

test("a file with no sizes fails", () => {
  const other = FACTS.replaceAll(/^ {2}gzip\w*Bytes: \d+,\n/gm, "");
  assert.match(staleFacts(other, other)[0], /no gzip sizes/);
});

for (const value of ["0", "-5", "NaN", "undefined", "1.5", ""]) {
  test(`a size of "${value}" fails, also when both sides hold it`, () => {
    const broken = withField("gzipEngineBytes", value);
    assert.match(staleFacts(broken, broken).join(), /^gzipEngineBytes: .*a size is a whole number above 0$/);
    assert.notDeepEqual(staleFacts(FACTS, broken), []);
    assert.notDeepEqual(staleFacts(broken, FACTS), []);
  });
}

test("the command checks by its own path and through a symlink: exit 0 when up to date, 1 when not", () => {
  const dir = mkdtempSync(join(tmpdir(), "proof-facts-check-"));
  try {
    const repo = join(dir, "repo");
    const facts = join(repo, "apps/web/src/proof-facts.generated.ts");
    mkdirSync(join(repo, "apps/web/src"), { recursive: true });
    mkdirSync(join(repo, "scripts"));
    for (const name of ["proof-facts-check.mjs", "proof-facts-compare.mjs"]) cpSync(join(SCRIPTS, name), join(repo, "scripts", name));
    writeFileSync(facts, FACTS);
    const git = (...args) => execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: repo, stdio: "pipe" });
    git("init", "-q");
    git("add", ".");
    git("commit", "-qm", "facts");
    symlinkSync(repo, join(dir, "link"));
    symlinkSync(join(repo, "scripts/proof-facts-check.mjs"), join(dir, "check.mjs"));
    const paths = [join(repo, "scripts/proof-facts-check.mjs"), join(dir, "link/scripts/proof-facts-check.mjs"), join(dir, "check.mjs")];
    const run = (path) => spawnSync(process.execPath, [path], { encoding: "utf8", cwd: dir });
    for (const path of paths) assert.equal(run(path).status, 0, run(path).stderr);
    writeFileSync(facts, withField("tests", 1));
    for (const path of paths) {
      const { status, stderr } = run(path);
      assert.equal(status, 1, path);
      assert.match(stderr, /built "tests: 1,"/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
