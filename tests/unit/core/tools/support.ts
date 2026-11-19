import "reflect-metadata";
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
} from "../../../../src/core/tools/Tool";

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
export function removeDir(directory: string): Promise<void> {
  return rm(directory, { recursive: true, force: true });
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
  calls = 0;

  constructor(
    readonly name: string,
    private readonly body: (
      args: Record<string, any>,
      context: ToolExecutionContext
    ) => ToolOutput | string | Promise<ToolOutput | string>,
    options: { requiresApproval?: boolean } = {}
  ) {
    super();
    this.requiresApproval = options.requiresApproval ?? false;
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
