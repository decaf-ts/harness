import "reflect-metadata";
import { watch, type FSWatcher } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ReportExpect,
  TestReporter,
  reportObjects,
  setReporter,
} from "@decaf-ts/for-testing";
import {
  Tool,
  type JsonSchema,
  type ToolCall,
  type ToolExecutionContext,
  type ToolOutput,
} from "../../../../src/backend/core/tools/Tool";

/**
 * Installs a suite-scoped reported-test reporter. Every test in the suite
 * reports its assertions through it so failures persist evidence instead of
 * only a stack trace.
 */
export function installReporter(suite: string): TestReporter {
  const reporter = new TestReporter(suite);
  setReporter(reporter);
  return reporter;
}

/** Creates a fresh assertion accumulator for one reported test. */
export function newReport(): ReportExpect {
  return new ReportExpect();
}

/**
 * Persists one reported test's accumulated assertion report and throws when any
 * assertion failed. `response` is included in the report object so evidence
 * carries the values under test.
 */
export async function submitReport(
  reporter: TestReporter,
  report: ReportExpect,
  response: Record<string, any> = { status: 200, data: {} },
  extra?: Record<string, any>
): Promise<void> {
  const rendered = report.getReport();
  try {
    await reportObjects(reporter, report, response, extra);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${message}\n${rendered}`, { cause: error });
  }
}

/** Creates an isolated temp directory and returns its absolute path. */
export function tempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

/** Removes a temp directory tree created by {@link tempDir}. */
export async function removeDir(directory: string): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rm(directory, { recursive: true, force: true });
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if ((code === "ENOTEMPTY" || code === "EBUSY") && attempt < 20) {
        await new Promise((resolve) => setTimeout(resolve, 25));
        continue;
      }
      throw error;
    }
  }
}

/** Builds a well-formed tool call for a batch. */
export function toolCall(
  id: string,
  name: string,
  args: Record<string, any> = {}
): ToolCall {
  return { id, name, args };
}

/**
 * A real, non-mocked {@link Tool} implementation whose body is supplied by the
 * test. Used to exercise the registry pipeline without stubbing harness units.
 */
export class ProbeTool extends Tool {
  readonly description = "Test probe tool";
  readonly parameters: JsonSchema = {
    type: "object",
    additionalProperties: true,
  };
  override readonly requiresApproval: boolean;
  override readonly runsAlongside: boolean;
  calls = 0;

  constructor(
    readonly name: string,
    private readonly body: (
      args: Record<string, any>,
      context: ToolExecutionContext
    ) => ToolOutput | string | Promise<ToolOutput | string>,
    options: { requiresApproval?: boolean; runsAlongside?: boolean } = {}
  ) {
    super();
    this.requiresApproval = options.requiresApproval ?? false;
    this.runsAlongside = options.runsAlongside ?? false;
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput | string> {
    this.calls += 1;
    return this.body(args, context);
  }
}

/** Awaits `probe()` until `predicate` passes or the timeout elapses. */
export async function waitFor<T>(
  probe: () => Promise<T>,
  predicate: (value: T) => boolean,
  timeoutMs = 4000,
  intervalMs = 25
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (predicate(value)) return value;
    if (Date.now() > deadline) {
      throw new Error(`waitFor timed out after ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/** Resolves after a real timer delay (used to expose concurrent scheduling). */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function canCreateWatcher(directory: string): Promise<boolean> {
  let watcher: FSWatcher | undefined;
  try {
    watcher = watch(directory);
    return true;
  } catch {
    return false;
  } finally {
    watcher?.close();
  }
}

/**
 * Waits until the kernel accepts a real `fs.watch` on every directory.
 *
 * The skill provider silently degrades when `fs.watch` cannot be created (for
 * example a shared host has exhausted the per-user inotify instance limit), so
 * a registration that hits that condition produces a watcher that never fires
 * and an opaque `waitFor` timeout. This probe guarantees the same kernel
 * resource the provider needs is available first, and fails with an explicit
 * environment message instead of a misleading catalog timeout.
 */
export async function waitForFsWatch(
  directories: readonly string[],
  timeoutMs = 15000,
  intervalMs = 50
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const unavailable: string[] = [];
    for (const directory of directories) {
      if (!(await canCreateWatcher(directory))) unavailable.push(directory);
    }
    if (unavailable.length === 0) return;
    if (Date.now() > deadline) {
      throw new Error(
        `fs.watch is unavailable for ${unavailable.join(", ")} after ${timeoutMs}ms. ` +
          "The OS refused an inotify instance (EMFILE/ENOSPC); this is an " +
          "exhausted per-user watch limit, not a slow catalog refresh."
      );
    }
    await sleep(intervalMs);
  }
}

/**
 * Awaits `probe()` until `predicate` passes, re-running `retrigger` on a fixed
 * cadence while waiting. `fs.watch` registration is asynchronous, so a write
 * issued right after provider registration can race the watcher's setup and be
 * lost for good (the test then waits out its whole budget). Retriggering mutates
 * the watched path again so the real watch callback must fire within the bounded
 * budget; the assertion still proves a genuine watch reload because nothing but
 * `fs.watch` invalidates the catalog here.
 */
export async function waitForWatchedChange<T>(
  probe: () => Promise<T>,
  predicate: (value: T) => boolean,
  retrigger: () => Promise<void>,
  timeoutMs = 10000,
  intervalMs = 25,
  retriggerMs = 250
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let nextRetrigger = Date.now() + retriggerMs;
  let attempts = 0;
  for (;;) {
    const value = await probe();
    if (predicate(value)) return value;
    const now = Date.now();
    if (now > deadline) {
      throw new Error(
        `waitForWatchedChange timed out after ${timeoutMs}ms despite ${attempts} ` +
          "retriggered filesystem mutations; fs.watch never reported the change"
      );
    }
    if (now >= nextRetrigger) {
      await retrigger();
      attempts += 1;
      nextRetrigger = Date.now() + retriggerMs;
    }
    await sleep(intervalMs);
  }
}
