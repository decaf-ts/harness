import { HarnessError } from "../../../shared/errors";
import {
  assertSandboxEnforced,
  classifySandboxConfinedRun,
  describeSandboxEnforcement,
  sandboxDenialMarker,
  type SandboxConfinedArgvLike,
  type SandboxEnforcement,
  type SandboxExecutionPolicy,
  type SandboxMode,
  type SandboxModelContext,
  type SandboxPolicyResolver,
} from "./SandboxPolicy";
import { commandMark } from "./processTree";
import type { ToolExecutionContext, ToolOutput } from "./Tool";

export interface SubprocessRunRequest {
  argv: readonly string[];
  owner?: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  graceMs?: number;
  maxOutputBytes?: number;
  signal?: AbortSignal;
  stdin?: string | "ignore";
}

export interface SubprocessRunOutput {
  stdout: string;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
  stdoutTotalBytes: number;
  stderrTotalBytes: number;
}

/**
 * @description Completed run with exit status and sandbox classification
 * @summary Extends the captured output with the exit code/signal, optional
 * ownership and pid metadata, and the resolved sandbox mode, enforcement, and
 * denial flag when a sandbox resolver is wired in.
 * @interface SubprocessRunResult
 * @category Tools
 */
export interface SubprocessRunResult extends SubprocessRunOutput {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  id?: string;
  owner?: string;
  pid?: number;
  durationMs?: number;
  /** Resolved sandbox mode when a sandbox resolver is wired in. */
  sandboxMode?: SandboxMode;
  /** OS enforcement level reported by the runner. */
  sandboxEnforcement?: SandboxEnforcement;
  /** Whether the runner reported an OS denial. */
  sandboxDenied?: boolean;
}

export interface SubprocessRunner {
  run(request: SubprocessRunRequest): Promise<SubprocessRunResult>;
}

/**
 * @description Construction options for {@link SubprocessService}
 * @summary Supplies the runner plus optional owner, timeout/grace, output cap,
 * and the sandbox resolver applied to every argv before it runs.
 * @interface SubprocessServiceOptions
 * @category Tools
 */
export interface SubprocessServiceOptions {
  runner: SubprocessRunner;
  owner?: string;
  timeoutMs?: number;
  graceMs?: number;
  maxOutputBytes?: number;
  /**
   * @description Optional sandbox resolver. When present, every argv is
   * confined through the resolved logical policy before the runner starts and
   * the runner's stderr is classified for OS denials and runner failures.
   */
  sandbox?: SandboxPolicyResolver;
}

/**
 * @description Per-call overrides for {@link SubprocessService.run}
 * @summary Optional owner, working directory, environment, timeout/grace,
 * output cap, stdin input, and the tool name recorded with the confinement.
 * @interface SubprocessExecutionOptions
 * @category Tools
 */
export interface SubprocessExecutionOptions {
  owner?: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  graceMs?: number;
  maxOutputBytes?: number;
  input?: string;
  /** Tool name recorded with the confinement, for policy auditing. */
  toolName?: string;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_OUTPUT_BYTES = 1024 * 1024;

function assertArgv(argv: unknown): string[] {
  if (
    !Array.isArray(argv) ||
    argv.length === 0 ||
    !argv.every((item) => typeof item === "string")
  ) {
    throw new HarnessError(
      "subprocess requires a non-empty argv array of strings"
    );
  }
  return [...(argv as string[])];
}

function positiveInteger(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || (value as number) <= 0) {
    throw new HarnessError(
      `subprocess ${name} must be a positive integer, got ${String(value)}`
    );
  }
  return value as number;
}

function limit(
  perCall: number | undefined,
  fallback: number | undefined,
  name: string
): number | undefined {
  const requested = positiveInteger(perCall, name);
  const maximum = positiveInteger(fallback, `default ${name}`);
  if (requested === undefined) return maximum;
  if (maximum === undefined) return requested;
  return Math.min(requested, maximum);
}

function isStructuredFailure(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { code?: unknown; name?: unknown };
  return (
    typeof candidate.code === "number" &&
    typeof candidate.name === "string" &&
    candidate.name !== "Error"
  );
}

/**
 * @description Run subprocesses through a pluggable runner with sandboxing
 * @summary Applies timeout, grace, and output caps, confines argv through the
 * optional sandbox resolver before starting, and classifies the runner's stderr
 * into denial/runner-failure verdicts on non-zero exits.
 * @class SubprocessService
 * @category Tools
 */
export class SubprocessService {
  private readonly runner: SubprocessRunner;
  private readonly owner?: string;
  private readonly timeoutMs?: number;
  private readonly graceMs?: number;
  private readonly maxOutputBytes?: number;
  private readonly sandbox?: SandboxPolicyResolver;

  constructor(options: SubprocessServiceOptions) {
    if (!options || typeof options.runner?.run !== "function") {
      throw new HarnessError(
        "SubprocessService requires a runner exposing run(request)"
      );
    }
    this.runner = options.runner;
    this.owner = options.owner;
    this.timeoutMs = positiveInteger(options.timeoutMs, "timeoutMs");
    this.graceMs = positiveInteger(options.graceMs, "graceMs");
    this.maxOutputBytes = positiveInteger(
      options.maxOutputBytes,
      "maxOutputBytes"
    );
    this.sandbox = options.sandbox;
  }

  /**
   * @description Whether a sandbox resolver that confines argv is wired
   * @summary A caller that must not run unconfined reads this before calling
   * {@link SubprocessService.run}; without a resolver that confines, the call
   * would start the process outside any isolation.
   * @return {boolean} `true` when every run is confined by the sandbox.
   * @category Tools
   */
  get sandboxed(): boolean {
    return Boolean(this.sandbox?.confine);
  }

  async run(
    argv: readonly string[],
    context: ToolExecutionContext,
    options: SubprocessExecutionOptions = {}
  ): Promise<SubprocessRunResult> {
    const resolvedArgv = assertArgv(argv);
    const owner = options.owner ?? this.owner ?? context.sessionId;
    if (typeof owner !== "string" || owner.trim().length === 0) {
      throw new HarnessError(
        "subprocess owner must be a non-empty string (sessionId or explicit owner)"
      );
    }
    const sandboxRequest: SandboxModelContext = {
      sessionId: context.sessionId,
      workspaceRoot: context.workspaceRoot,
      workingDirectory: context.workingDirectory,
    };
    let policy: SandboxExecutionPolicy | undefined;
    let confined: SandboxConfinedArgvLike | undefined;
    let spawnArgv = resolvedArgv;
    if (this.sandbox) {
      policy = this.sandbox.resolve(sandboxRequest);
      if (!this.sandbox.confine) {
        throw new HarnessError(
          "sandbox confinement is not wired for the subprocess service; refusing to run unconfined",
          "SANDBOX_UNAVAILABLE",
          503
        );
      }
      confined = await this.sandbox.confine(spawnArgv, sandboxRequest, {
        toolName: options.toolName,
        signal: context.signal,
        record: false,
      });
      assertSandboxEnforced(policy, confined);
      spawnArgv = confined.argv;
    }
    const request: SubprocessRunRequest = {
      argv: spawnArgv,
      owner,
      cwd: options.cwd ?? context.workingDirectory ?? context.workspaceRoot,
      env: { ...options.env, ...commandMark() },
      ...(options.graceMs !== undefined || this.graceMs !== undefined
        ? { graceMs: limit(options.graceMs, this.graceMs, "graceMs") }
        : {}),
      ...(options.input !== undefined ? { stdin: options.input } : {}),
      ...(context.signal ? { signal: context.signal } : {}),
    };
    const timeoutMs = limit(
      options.timeoutMs,
      this.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      "timeoutMs"
    );
    if (timeoutMs !== undefined) request.timeoutMs = timeoutMs;
    const maxOutputBytes = limit(
      options.maxOutputBytes,
      this.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES,
      "maxOutputBytes"
    );
    if (maxOutputBytes !== undefined) request.maxOutputBytes = maxOutputBytes;

    try {
      const result = await this.runner.run(request);
      const verdict = classifySandboxConfinedRun(
        result.exitCode,
        result.stderr,
        confined
      );
      if (verdict.runnerFailure !== undefined) {
        throw new HarnessError(
          `sandbox runner failed before executing "${resolvedArgv[0]}": ${verdict.runnerFailure}`,
          "SANDBOX_RUNNER_FAILED",
          502
        );
      }
      return {
        ...result,
        ...(policy === undefined ? {} : { sandboxMode: policy.mode }),
        ...(confined === undefined
          ? {}
          : { sandboxEnforcement: confined.enforcement }),
        ...(confined === undefined ? {} : { sandboxDenied: verdict.denied }),
      };
    } catch (error) {
      if (isStructuredFailure(error)) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      throw new HarnessError(
        `failed to execute subprocess ${JSON.stringify(resolvedArgv[0])}: ${detail}`,
        "SubprocessError",
        500
      );
    }
  }

  async execute(
    argv: readonly string[],
    context: ToolExecutionContext,
    options: SubprocessExecutionOptions = {}
  ): Promise<ToolOutput> {
    const resolvedArgv = assertArgv(argv);
    const result = await this.run(resolvedArgv, context, options);
    const sections = [
      `$ ${resolvedArgv.join(" ")}`,
      `exit code: ${result.exitCode === null ? "none" : result.exitCode}`,
    ];
    if (result.sandboxMode) {
      sections.push(
        `sandbox: ${result.sandboxMode} (${describeSandboxEnforcement(
          result.sandboxMode,
          result.sandboxEnforcement
        )})`
      );
    }
    if (result.signal) sections.push(`signal: ${result.signal}`);
    if (result.stdout) sections.push(`stdout:\n${result.stdout}`);
    if (result.stderr) sections.push(`stderr:\n${result.stderr}`);
    if (result.sandboxDenied && result.sandboxMode) {
      sections.push(sandboxDenialMarker(result.sandboxMode));
    }
    if (result.stdoutTruncated) {
      sections.push("stdout truncated by the bounded output ring");
    }
    if (result.stderrTruncated) {
      sections.push("stderr truncated by the bounded output ring");
    }
    return {
      content: sections.join("\n"),
      meta: {
        argv: resolvedArgv,
        owner: result.owner,
        pid: result.pid,
        exitCode: result.exitCode,
        signal: result.signal,
        stdoutTruncated: result.stdoutTruncated,
        stderrTruncated: result.stderrTruncated,
        stdoutTotalBytes: result.stdoutTotalBytes,
        stderrTotalBytes: result.stderrTotalBytes,
        ...(result.sandboxMode === undefined
          ? {}
          : { sandbox: result.sandboxMode }),
        ...(result.sandboxEnforcement === undefined
          ? {}
          : { sandboxEnforcement: result.sandboxEnforcement }),
        ...(result.sandboxDenied === undefined
          ? {}
          : { sandboxDenied: result.sandboxDenied }),
      },
    };
  }
}
