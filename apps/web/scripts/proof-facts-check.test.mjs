// The CI check of the committed proof facts: everything exact, the gzip sizes within 0.5%.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { staleFacts } from "../../../scripts/proof-facts-check.mjs";

const FACTS = readFileSync(new URL("../src/proof-facts.generated.ts", import.meta.url), "utf8");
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
  const added = FACTS.replace('    "clsx",\n', '    "clsx",\n    "left-pad",\n');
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

test("a file with no sizes it can read fails", () => {
  const other = FACTS.replaceAll(/Bytes: (\d+),/g, "Bytes: $1 + 0,");
  assert.match(staleFacts(other, other)[0], /no gzip sizes/);
});
