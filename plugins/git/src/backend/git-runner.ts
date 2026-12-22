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

/**
 * @description Build the environment for one git command
 * @summary Every inherited `GIT_*` variable from `source` is mapped to
 * `undefined` so `runManagedProcess` removes it from the child environment;
 * `GIT_OPTIONAL_LOCKS=0` is added last.
 * @param {NodeJS.ProcessEnv} source - the inherited environment.
 * @return {NodeJS.ProcessEnv} the override object.
 * @function gitEnvironment
 */
export function gitEnvironment(
  source: NodeJS.ProcessEnv = process.env
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of Object.keys(source)) {
    if (key.startsWith("GIT_")) env[key] = undefined;
  }
  env.GIT_OPTIONAL_LOCKS = "0";
  return env;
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
    const env = gitEnvironment(process.env);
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
    try {
      const result = await runManagedProcess({
        argv: fullArgv,
        cwd,
        env,
        timeoutMs: options.timeoutMs ?? GIT_TIMEOUT_MS,
        graceMs: 1000,
        maxOutputBytes: options.maxOutputBytes ?? GIT_OUTPUT_MAX_BYTES,
        signal,
        ...(options.stdin !== undefined ? { stdin: options.stdin } : {}),
      });
      return {
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
        stdoutTruncated: result.stdoutTruncated,
        stderrTruncated: result.stderrTruncated,
      };
    } catch (error: unknown) {
      if (error instanceof ProcessTimeoutError) {
        throw new GitUnavailableError("the git command timed out");
      }
      if (error instanceof ProcessCancelledError) {
        throw new GitUnavailableError("the git command was stopped");
      }
      if (error instanceof ProcessSpawnError) {
        throw new GitUpstreamError(`git could not start: ${error.message}`);
      }
      if (error instanceof GitUnavailableError || error instanceof GitUpstreamError) {
        throw error;
      }
      throw new GitUpstreamError(
        error instanceof Error ? error.message : "the git command failed"
      );
    }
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
