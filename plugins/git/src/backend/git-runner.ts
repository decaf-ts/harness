/**
 * @module harness-git/backend/git-runner
 * @description Managed git subprocess runner.
 * @summary Runs one git command per call through `runManagedProcess` with no
 * shell, a 30 s time limit and 8 MiB of output per stream; inherited `GIT_*`
 * variables are removed, `--literal-pathspecs` is always passed, and read
 * commands disable repository hooks, the file-system monitor, signature
 * programs, merge drivers, the pager and every transport. Disposing the runner aborts every command in flight.
 */
import {
  ProcessCancelledError,
  ProcessSpawnError,
  ProcessTimeoutError,
  runManagedProcess,
} from "@decaf-ts/integrations";
import { BaseError } from "@decaf-ts/db-decorators";
import {
  GIT_OUTPUT_MAX_BYTES,
  GIT_TIMEOUT_MS,
} from "../shared/contracts.js";
import { GitUnavailableError, GitUpstreamError } from "../shared/errors.js";

/** One finished git invocation. */
export interface GitRunResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
}

/** Options of one git run. */
export interface GitRunOptions {
  /** Read command: run no program named by the repository's configuration. */
  read?: boolean;
  /** Standard input written to the command before it closes. */
  stdin?: string;
  /** Caller cancellation signal, combined with the runner's own. */
  signal?: AbortSignal;
  /** Time limit in milliseconds; defaults to {@link GIT_TIMEOUT_MS}. */
  timeoutMs?: number;
  /** Output byte cap per stream; defaults to {@link GIT_OUTPUT_MAX_BYTES}. */
  maxOutputBytes?: number;
  /** Extra variables for this call only, applied after inherited `GIT_*` are removed. */
  env?: NodeJS.ProcessEnv;
}

/** Error factories and identity of one managed command. */
export interface ManagedCommandErrors {
  timeout: () => BaseError;
  cancelled: () => BaseError;
  spawn: (detail: string) => BaseError;
  failed: (detail: string) => BaseError;
}

/** One command started in a session of its own, with no shell. */
export interface ManagedCommandSpec {
  argv: readonly string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
  maxOutputBytes?: number;
  signal: AbortSignal;
  stdin?: string;
  errors: ManagedCommandErrors;
}

/**
 * @description Start one managed process and translate its failures
 * @summary The one start path of the git and `gh` runners: the process runs
 * in a session of its own with no shell, its output is capped per stream, and
 * a start failure (`spawn`), a late command (`timeout`) and a stopped one
 * (`cancelled`) are told apart by the factories of the caller.
 * @param {ManagedCommandSpec} spec - program, folder, environment, limits and error factories.
 * @return {Promise<GitRunResult>} exit code and captured output.
 * @throws {BaseError} the error the matching factory builds.
 * @function runManagedCommand
 */
export async function runManagedCommand(
  spec: ManagedCommandSpec
): Promise<GitRunResult> {
  try {
    const result = await runManagedProcess({
      argv: [...spec.argv],
      cwd: spec.cwd,
      env: spec.env,
      timeoutMs: spec.timeoutMs,
      graceMs: 1000,
      maxOutputBytes: spec.maxOutputBytes ?? GIT_OUTPUT_MAX_BYTES,
      signal: spec.signal,
      ...(spec.stdin !== undefined ? { stdin: spec.stdin } : {}),
    });
    return {
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      stdoutTruncated: result.stdoutTruncated,
      stderrTruncated: result.stderrTruncated,
    };
  } catch (error: unknown) {
    if (error instanceof ProcessTimeoutError) throw spec.errors.timeout();
    if (error instanceof ProcessCancelledError) throw spec.errors.cancelled();
    if (error instanceof ProcessSpawnError) throw spec.errors.spawn(error.message);
    if (error instanceof BaseError) throw error;
    throw spec.errors.failed(
      error instanceof Error ? error.message : "the command failed"
    );
  }
}

/** The git runner seam. */
export interface GitRunner {
  run(
    argv: readonly string[],
    cwd: string,
    options?: GitRunOptions
  ): Promise<GitRunResult>;
  /** Abort every command in flight and refuse new ones. */
  dispose(): void;
}

/** Builders of the command environment received from the harness context. */
export interface GitEnvironmentBuilders {
  childEnvironment: (overrides?: NodeJS.ProcessEnv) => NodeJS.ProcessEnv;
  isolatedEnvironment: (overrides?: NodeJS.ProcessEnv) => NodeJS.ProcessEnv;
}

/** Builder used by runners created without an explicit one (plugin activation). */
let defaultEnvironment: GitEnvironmentBuilders | undefined;

/**
 * @description Set the default command environment builders for git runners
 * @param {GitEnvironmentBuilders | undefined} builders - the host builders.
 * @return {void}
 */
export function configureGitEnvironment(builders?: GitEnvironmentBuilders): void {
  defaultEnvironment = builders;
}

/**
 * @description Build the environment for one git command
 * @summary Every inherited `GIT_*` variable is removed, the explicit git
 * overrides are applied, and the result is the command environment of the
 * harness (all server variables except the internal names and the configured
 * filter) wrapped for a runner that spreads its env over `process.env`.
 * @param {NodeJS.ProcessEnv} [overrides={}] - explicit git variables of this call.
 * @param {GitEnvironmentBuilders} [builders] - the command environment builders.
 * @return {NodeJS.ProcessEnv} the complete isolated environment.
 * @function gitEnvironment
 */
export function gitEnvironment(
  overrides: NodeJS.ProcessEnv = {},
  builders?: GitEnvironmentBuilders
): NodeJS.ProcessEnv {
  if (!builders) {
    throw new GitUpstreamError("the git environment builder is not configured");
  }
  const explicit: NodeJS.ProcessEnv = {};
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("GIT_")) explicit[key] = undefined;
  }
  Object.assign(explicit, overrides);
  return builders.isolatedEnvironment(builders.childEnvironment(explicit));
}

/**
 * Settings forced on every read so that nothing named by the repository's
 * configuration runs: fsmonitor, hooks, signature programs, merge drivers
 * (`log.diffMerges=remerge`) and diffs inside submodules. External diff and
 * textconv are refused per command; `filter.*` stays (see the plugin README).
 */
const READ_OVERRIDES = [
  "core.fsmonitor=false",
  "core.hooksPath=/dev/null",
  "log.showSignature=false",
  "log.diffMerges=separate",
  "diff.submodule=short",
];

/**
 * @description Default runner over `runManagedProcess`
 * @class ManagedGitRunner
 */
export class ManagedGitRunner implements GitRunner {
  private readonly controller = new AbortController();
  private disposed = false;

  constructor(private readonly environment?: GitEnvironmentBuilders) {}

  /**
   * @description Run one git command
   * @param {readonly string[]} argv - git arguments after the program name.
   * @param {string} cwd - working directory.
   * @param {GitRunOptions} [options] - read flag, stdin, signal and limits.
   * @return {Promise<GitRunResult>} exit code and captured output.
   * @throws {GitUnavailableError} (503) on timeout, cancellation or disposal.
   * @throws {GitUpstreamError} (502) when the process cannot start.
   * @method
   */
  async run(
    argv: readonly string[],
    cwd: string,
    options: GitRunOptions = {}
  ): Promise<GitRunResult> {
    if (this.disposed) {
      throw new GitUnavailableError("the git plugin is stopping");
    }
    const globalArgs = ["--literal-pathspecs"];
    const environment = this.environment ?? defaultEnvironment;
    if (!environment) {
      throw new GitUpstreamError("the git environment builder is not configured");
    }
    const explicit: NodeJS.ProcessEnv = {};
    for (const key of Object.keys(process.env)) {
      if (key.startsWith("GIT_")) explicit[key] = undefined;
    }
    explicit.GIT_OPTIONAL_LOCKS = "0";
    if (options.env !== undefined) Object.assign(explicit, options.env);
    const env = environment.isolatedEnvironment(
      environment.childEnvironment(explicit)
    );
    if (options.read === true) {
      globalArgs.push("--no-pager");
      for (const setting of READ_OVERRIDES) globalArgs.push("-c", setting);
      // No transport at all: a partial clone must not fetch during a read,
      // which would run the configured ssh command or credential helper.
      env.GIT_ALLOW_PROTOCOL = "";
      env.GIT_NO_LAZY_FETCH = "1";
    }
    const fullArgv = [
      process.platform === "win32" ? "git.exe" : "git",
      ...globalArgs,
      ...argv,
    ];
    const signal = options.signal
      ? AbortSignal.any([this.controller.signal, options.signal])
      : this.controller.signal;
    return runManagedCommand({
      argv: fullArgv,
      cwd,
      env,
      timeoutMs: options.timeoutMs ?? GIT_TIMEOUT_MS,
      maxOutputBytes: options.maxOutputBytes ?? GIT_OUTPUT_MAX_BYTES,
      signal,
      ...(options.stdin !== undefined ? { stdin: options.stdin } : {}),
      errors: {
        timeout: () => new GitUnavailableError("the git command timed out"),
        cancelled: () => new GitUnavailableError("the git command was stopped"),
        spawn: (detail) => new GitUpstreamError(`git could not start: ${detail}`),
        failed: (detail) => new GitUpstreamError(detail),
      },
    });
  }

  /**
   * @description Abort every command in flight and refuse new commands
   * @return {void}
   * @method
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.controller.abort(new Error("the git plugin stopped"));
  }
}

/** Marker the managed output buffer writes between the kept head and tail. */
export const OUTPUT_TRUNCATED_MARKER = "\n…[output truncated]…\n";

/**
 * @description Keep only the complete prefix before the truncation marker
 * @param {string} output - buffered stdout that may carry the marker.
 * @return {string} the text before the marker.
 * @function completeOutputPrefix
 */
export function completeOutputPrefix(output: string): string {
  const index = output.indexOf(OUTPUT_TRUNCATED_MARKER);
  return index === -1 ? output : output.slice(0, index);
}

/**
 * @description Drop an incomplete trailing record after a cut
 * @param {string} text - truncated output prefix.
 * @param {string} separator - record separator (`\0` or `\n`).
 * @return {string} text ending at the last complete separator.
 * @function dropPartialRecord
 */
export function dropPartialRecord(text: string, separator: string): string {
  const index = text.lastIndexOf(separator);
  return index === -1 ? "" : text.slice(0, index + 1);
}
