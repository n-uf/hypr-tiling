// The prebuild's test run (scripts/proof-jest.mjs in the repo root): what it retries, what it logs, when it fails.
import assert from "node:assert/strict";
import { test } from "node:test";
import { runSuiteForTotals } from "../../../scripts/proof-jest.mjs";

const ROOT = "/repo/packages/hypr-tiling";
const PASS = { status: "passed", fullName: "works" };
const FAIL = { status: "failed", fullName: "settles", failureMessages: ["\u001b[31mexpected < 0.99\u001b[39m\n  at line 240"] };

const suite = (name, assertionResults, extra = {}) => ({
  name: `${ROOT}/__tests__/${name}`,
  status: assertionResults.some((result) => result.status === "failed") ? "failed" : "passed",
  assertionResults,
  ...extra,
});
const reportOf = (...testResults) => ({
  testResults,
  numTotalTestSuites: testResults.length,
  numTotalTests: testResults.reduce((sum, result) => sum + result.assertionResults.length, 0),
});

/** Runs with one answer per jest run; hands back the result, the files of each run and the log. */
function attempt(...answers) {
  const runs = [];
  const log = [];
  let result;
  let error = null;
  try {
    result = runSuiteForTotals({
      run: (files) => {
        runs.push(files);
        return { output: "jest output", ...answers[runs.length - 1] };
      },
      root: ROOT,
      log: (line) => log.push(line),
    });
  } catch (thrown) {
    error = thrown;
  }
  return { result, runs, log: log.join("\n"), error };
}

test("a green suite runs once and says nothing", () => {
  const { result, runs, log, error } = attempt({ status: 0, report: reportOf(suite("a.test.ts", [PASS, PASS]), suite("b.test.ts", [PASS])) });
  assert.equal(error, null);
  assert.deepEqual(result, { testSuites: 2, tests: 3 });
  assert.deepEqual(runs, [null]);
  assert.equal(log, "");
});

test("only the failed file runs again; when it passes the build goes on, and the log names it", () => {
  const { result, runs, log, error } = attempt(
    { status: 1, report: reportOf(suite("a.test.ts", [PASS, PASS]), suite("b.test.ts", [PASS, FAIL])) },
    { status: 0, report: reportOf(suite("b.test.ts", [PASS, PASS])) },
  );
  assert.equal(error, null);
  assert.deepEqual(runs, [null, [`${ROOT}/__tests__/b.test.ts`]]);
  assert.deepEqual(result, { testSuites: 2, tests: 4 });
  assert.match(log, /__tests__\/b\.test\.ts › settles: expected < 0\.99/);
  assert.match(log, /UNSTABLE.*__tests__\/b\.test\.ts/);
  assert.doesNotMatch(log, /a\.test\.ts/);
});

test("a file that fails twice fails the build, and there is no third run", () => {
  const { runs, log, error } = attempt(
    { status: 1, report: reportOf(suite("b.test.ts", [FAIL])) },
    { status: 1, report: reportOf(suite("b.test.ts", [FAIL])) },
    { status: 0, report: reportOf(suite("b.test.ts", [PASS])) },
  );
  assert.match(String(error), /failed twice/);
  assert.equal(runs.length, 2);
  assert.match(log, /failed again/);
  assert.doesNotMatch(log, /UNSTABLE/);
});

test("a file that did not load the first time has its tests counted from the second", () => {
  const { result, error } = attempt(
    { status: 1, report: reportOf(suite("a.test.ts", [PASS]), suite("b.test.ts", [], { status: "failed", message: "Cannot find module" })) },
    { status: 0, report: reportOf(suite("b.test.ts", [PASS, PASS, PASS])) },
  );
  assert.equal(error, null);
  assert.deepEqual(result, { testSuites: 2, tests: 4 });
});

test("jest failing without naming a file is never retried", () => {
  for (const report of [null, reportOf(suite("a.test.ts", [PASS]))]) {
    const { runs, error } = attempt({ status: 1, report });
    assert.match(String(error), /named no failed file/);
    assert.equal(runs.length, 1);
  }
});

test("a second run that covers fewer files than failed fails the build", () => {
  const { error } = attempt(
    { status: 1, report: reportOf(suite("a.test.ts", [FAIL]), suite("b.test.ts", [FAIL])) },
    { status: 0, report: reportOf(suite("a.test.ts", [PASS])) },
  );
  assert.match(String(error), /covered 1 of 2/);
});
