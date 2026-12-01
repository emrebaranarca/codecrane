// Reads a failing-test count out of a test runner's console output.
//
// Nothing here runs tests. The agent already does; a hook hands us the
// command and what it printed.

const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

const RUNNER =
  /\b(test|tests|jest|vitest|pytest|mocha|rspec|phpunit|playwright|cypress|tox|unittest|ctest|ava|spec)\b/i;

/** True when a shell command looks like a test run. */
export function isTestCommand(command: string): boolean {
  return RUNNER.test(command);
}

const num = (s: string | undefined): number => (s === undefined ? 0 : Number(s));

/** Each detector knows one family of runners and returns null when the output is not theirs. */
const DETECTORS: ((out: string) => number | null)[] = [
  // cargo: one "test result:" line per target, so add them up.
  (out) => {
    const all = [...out.matchAll(/^test result: \w+\. \d+ passed; (\d+) failed/gm)];
    return all.length === 0 ? null : all.reduce((n, m) => n + num(m[1]), 0);
  },
  // node:test, in TAP ("# fail 1") or spec ("ℹ fail 1") form.
  (out) => {
    const m = /^(?:# |ℹ )fail (\d+)\s*$/m.exec(out);
    return m === null ? null : num(m[1]);
  },
  // jest ("Tests: 2 failed, 5 passed, 7 total"), vitest ("Tests  2 failed | 5 passed (7)"),
  // phpunit ("Tests: 7, Assertions: 10, Failures: 2."). Not maven's "Tests run:", handled below.
  (out) => {
    const m = /^\s*Tests:?\s+(?!run:)(.+)$/m.exec(out);
    if (m === null) return null;
    const rest = m[1];
    const failed = /(\d+) failed/.exec(rest);
    if (failed !== null) return num(failed[1]);
    const failures = /Failures: (\d+)/.exec(rest);
    const errors = /Errors: (\d+)/.exec(rest);
    if (failures !== null || errors !== null) return num(failures?.[1]) + num(errors?.[1]);
    return /\d+ passed/.test(rest) ? 0 : null;
  },
  // pytest: "== 2 failed, 5 passed in 0.12s ==", or the same without the rule in quiet mode.
  (out) => {
    const m = /^(?:=+ )?((?:\d+ [a-z]+(?:, )?)+) in [\d.]+s/m.exec(out);
    if (m === null) return null;
    return num(/(\d+) failed/.exec(m[1])?.[1]) + num(/(\d+) errors?/.exec(m[1])?.[1]);
  },
  // go test: one "--- FAIL:" per failing top-level test.
  (out) => {
    const failed = out.match(/^--- FAIL:/gm);
    if (failed !== null) return failed.length;
    if (/^FAIL(\s|$)/m.test(out)) return 1;
    return /^ok\s+\S+\s+(\(cached\)|[\d.]+s)/m.test(out) ? 0 : null;
  },
  // mocha.
  (out) => {
    const failing = /^\s*(\d+) failing\b/m.exec(out);
    if (failing !== null) return num(failing[1]);
    return /^\s*\d+ passing\b/m.test(out) ? 0 : null;
  },
  // rspec.
  (out) => {
    const m = /^\d+ examples?, (\d+) failures?/m.exec(out);
    return m === null ? null : num(m[1]);
  },
  // maven and junit print a line per class and then the total; the last one is the total.
  (out) => {
    const all = [...out.matchAll(/Tests run: \d+, Failures: (\d+), Errors: (\d+)/g)];
    const last = all[all.length - 1];
    return last === undefined ? null : num(last[1]) + num(last[2]);
  },
  // dotnet test.
  (out) => {
    const m = /Failed:\s+(\d+), Passed:\s+\d+/.exec(out);
    return m === null ? null : num(m[1]);
  },
  // python unittest.
  (out) => {
    const failed = /^FAILED \(([^)]*)\)/m.exec(out);
    if (failed !== null) {
      return num(/failures=(\d+)/.exec(failed[1])?.[1]) + num(/errors=(\d+)/.exec(failed[1])?.[1]);
    }
    return /^Ran \d+ tests? in /m.test(out) && /^OK\b/m.test(out) ? 0 : null;
  },
  // deno ("ok | 5 passed | 0 failed"), then playwright and bun ("2 failed", "2 fail").
  (out) => {
    const deno = /\d+ passed.*\| (\d+) failed/.exec(out);
    if (deno !== null) return num(deno[1]);
    const failed = /^\s*(\d+) (?:failed|fail)\s*$/m.exec(out);
    if (failed !== null) return num(failed[1]);
    return /^\s*\d+ (?:passed|pass)\b/m.test(out) ? 0 : null;
  },
];

/**
 * How many tests failed, according to a test runner's output.
 * Returns null when no known summary is found.
 */
export function parseFailures(output: string): number | null {
  const clean = output.replace(ANSI, '');
  for (const detect of DETECTORS) {
    const n = detect(clean);
    if (n !== null) return n;
  }
  return null;
}
