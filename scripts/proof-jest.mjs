// The library's test run for scripts/proof-facts.mjs, which needs its totals. One unstable test must not stop a site
// build, so the files that failed run once more, alone, and the log names them. A file that fails twice fails the build.
// CI's own test step runs jest directly and never retries.

/** A terminal colour code: ESC, then `[`, digits and `;`, then `m`. */
const COLOUR_CODE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");

/** The first non-empty line of a jest message, without colour codes. */
function firstLine(message) {
  const plain = String(message ?? "").replace(COLOUR_CODE, "");
  return (plain.split("\n").find((line) => line.trim() !== "") ?? "").trim().slice(0, 300);
}

/** A jest JSON report's failed files. */
function failedSuites(report) {
  return (report?.testResults ?? []).filter((suite) => suite.status === "failed");
}

/** The failed tests of a report, one line each: the file, the test's name and its error's first line. */
function describeFailures(report, root) {
  return failedSuites(report).flatMap((suite) => {
    const file = String(suite.name ?? "?").replace(`${root}/`, "");
    const failed = (suite.assertionResults ?? []).filter((test) => test.status === "failed");
    // A file can fail with no failed test (it did not load): its own message says why.
    if (failed.length === 0) return [`${file}: ${firstLine(suite.message)}`];
    return failed.map((test) => `${file} › ${test.fullName}: ${firstLine(test.failureMessages?.[0])}`);
  });
}

/**
 * Runs the suite with `run(files)` (`null`: every file), then the failed files once more. Returns the totals of the
 * whole suite, or throws when a file fails twice, or when the first run failed without naming a file (jest itself
 * broke: running it again would hide that).
 *
 * @param {object} options
 * @param {(files: string[] | null) => { status: number | null, report: any, output: string }} options.run
 * @param {string} options.root The package folder, cut from the names in the log.
 * @param {(line: string) => void} options.log
 * @returns {{ testSuites: number, tests: number }}
 */
export function runSuiteForTotals({ run, root, log }) {
  const first = run(null);
  const totals = { testSuites: first.report?.numTotalTestSuites, tests: first.report?.numTotalTests };
  if (first.status !== 0) {
    const failed = failedSuites(first.report);
    const lines = describeFailures(first.report, root);
    // A build log may keep only the start of jest's output, so name the failed tests first.
    if (lines.length > 0) log(`proof-facts: ${lines.length} failed test(s):\n  ${lines.join("\n  ")}`);
    if (failed.length === 0) throw new Error(`proof-facts: jest exited ${first.status ?? "null"} and named no failed file\n${first.output}`);
    const files = failed.map((suite) => String(suite.name));
    log(`proof-facts: running ${files.length} failed file(s) once more:\n  ${files.map((file) => file.replace(`${root}/`, "")).join("\n  ")}`);
    const again = run(files);
    if (again.status !== 0) {
      const twice = describeFailures(again.report, root);
      if (twice.length > 0) log(`proof-facts: failed again:\n  ${twice.join("\n  ")}`);
      throw new Error(`proof-facts: jest failed twice (exit ${again.status ?? "null"})\n${again.output}`);
    }
    if (again.report?.numTotalTestSuites !== files.length) {
      throw new Error(`proof-facts: the second run covered ${again.report?.numTotalTestSuites ?? 0} of ${files.length} failed files\n${again.output}`);
    }
    log(`proof-facts: UNSTABLE: passed the second time, so the build goes on. Fix: ${files.map((file) => file.replace(`${root}/`, "")).join(", ")}`);
    // A file that did not load counted none of its tests the first time.
    const counted = failed.reduce((sum, suite) => sum + (suite.assertionResults ?? []).length, 0);
    totals.tests += again.report.numTotalTests - counted;
  }
  if (typeof totals.testSuites !== "number" || typeof totals.tests !== "number") {
    throw new Error("proof-facts: jest json missing numTotalTestSuites / numTotalTests");
  }
  return totals;
}
