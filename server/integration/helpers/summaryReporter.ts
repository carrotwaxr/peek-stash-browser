import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { RunnerTask, RunnerTestFile, RunnerTestSuite } from "vitest";
import type { Reporter, TestModule, Vitest } from "vitest/node";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RESULTS_DIR = path.resolve(__dirname, "../results");

interface FailureDetail {
  file: string;
  test: string;
  error: string;
}

interface TestSummary {
  timestamp: string;
  duration_ms: number;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  success: boolean;
  failures: FailureDetail[];
  /** What each skipped test lacked (requireData), with how many it cost */
  skipReasons: Record<string, number>;
}

/** The errors of a suite's or file's own hooks; its tests then never ran. */
function hookFailures(
  suite: RunnerTestSuite | RunnerTestFile
): FailureDetail[] {
  return (suite.result?.errors ?? []).map((error) => ({
    file: suite.file.name,
    test: `${suite.name} (setup or teardown)`,
    error: error.message.slice(0, 500),
  }));
}

/** The notes of the tests skipped with one, one entry per test. */
function collectSkipNotes(task: RunnerTask): string[] {
  if (task.type === "suite") return task.tasks.flatMap(collectSkipNotes);
  // Vitest stores the note but leaves it out of the type
  const note = (task.result as { note?: string } | undefined)?.note;
  return note ? [note] : [];
}

function collectTests(task: RunnerTask): {
  passed: number;
  failed: number;
  skipped: number;
  failures: FailureDetail[];
} {
  const result = {
    passed: 0,
    failed: 0,
    skipped: 0,
    failures: [] as FailureDetail[],
  };

  if (task.type === "suite") {
    // A failed hook fails the suite and leaves its tests skipped
    result.failures.push(...hookFailures(task));
    for (const child of task.tasks) {
      const childResult = collectTests(child);
      result.passed += childResult.passed;
      result.failed += childResult.failed;
      result.skipped += childResult.skipped;
      result.failures.push(...childResult.failures);
    }
  } else {
    const state = task.result?.state;
    if (state === "pass") {
      result.passed++;
    } else if (state === "fail") {
      result.failed++;
      const errorMessage = task.result?.errors?.[0]?.message ?? "Unknown error";
      result.failures.push({
        file: task.file.name,
        test: task.name,
        error: errorMessage.slice(0, 500),
      });
    } else {
      result.skipped++;
    }
  }

  return result;
}

export default class SummaryReporter implements Reporter {
  private startTime = 0;
  private vitest: Vitest | null = null;

  onInit(vitest: Vitest) {
    this.startTime = Date.now();
    this.vitest = vitest;
  }

  onTestRunEnd(
    _modules: readonly TestModule[],
    errors: readonly unknown[] = []
  ) {
    const files = this.vitest?.state.getFiles() ?? [];
    const duration_ms = Date.now() - this.startTime;
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    const failures: FailureDetail[] = [];

    for (const file of files) {
      failures.push(...hookFailures(file));
      for (const task of file.tasks) {
        const result = collectTests(task);
        passed += result.passed;
        failed += result.failed;
        skipped += result.skipped;
        failures.push(...result.failures);
      }
    }

    const skipReasons: Record<string, number> = {};
    for (const file of files) {
      for (const note of file.tasks.flatMap(collectSkipNotes)) {
        skipReasons[note] = (skipReasons[note] ?? 0) + 1;
      }
    }

    // Errors outside any test, such as a run global setup refused
    for (const error of errors) {
      const message = (error as { message?: unknown } | null)?.message;
      failures.push({
        file: "(run)",
        test: "(outside any test)",
        error: String(message ?? error).slice(0, 500),
      });
    }

    const total = passed + failed + skipped;

    const summary: TestSummary = {
      timestamp: new Date().toISOString(),
      duration_ms,
      total,
      passed,
      failed,
      skipped,
      success: failures.length === 0 && total > 0,
      failures,
      skipReasons,
    };

    fs.mkdirSync(RESULTS_DIR, { recursive: true });

    // Write latest summary (overwritten each run — agent reads this)
    const summaryPath = path.join(RESULTS_DIR, "summary.json");
    fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));

    // Write timestamped copy for history
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    const historyPath = path.join(RESULTS_DIR, `summary-${ts}.json`);
    fs.writeFileSync(historyPath, JSON.stringify(summary, null, 2));

    // Print one-line summary to console for background task output
    const status = summary.success ? "PASS" : "FAIL";
    console.log(
      `\n[Integration Tests] ${status}: ${passed}/${total} passed, ${failed} failed, ${skipped} skipped${failures.length > failed ? `, ${failures.length - failed} errors outside tests` : ""} (${(duration_ms / 1000).toFixed(1)}s)`
    );
    for (const [note, tests] of Object.entries(skipReasons)) {
      console.log(`[Integration Tests] Skipped ${tests}: ${note}`);
    }
    console.log(`[Integration Tests] Summary written to ${summaryPath}`);
  }
}
