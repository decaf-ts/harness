/**
 * @module harness-git/backend/gh-runner
 * @description Managed GitHub CLI (`gh`) subprocess runner.
 * @summary Runs one `gh` command per call through the same managed start as
 * git, from the home of the person (never the repository: on Windows the
 * working folder comes before `PATH`). The environment is the command
 * environment of the harness with the builders of the plugin, plus
 * `GH_PROMPT_DISABLED=1`, `GH_NO_UPDATE_NOTIFIER=1` and `NO_COLOR=1`, with
 * `GH_REPO`, `GH_HOST`, `GH_DEBUG` and `DEBUG` removed; no token is added,
 * asked or removed by name. `gh` keeps its own sign-in. Disposing the runner
 * aborts every command in flight.
 */
import { homedir } from "node:os";
import { GIT_TIMEOUT_MS } from "../shared/contracts.js";
import { GitPluginError } from "../shared/errors.js";
import {
  runManagedCommand,
  type GitEnvironmentBuilders,
  type GitRunResult,
} from "./git-runner.js";

/** Longest one `gh` command may run. */
export const GH_TIMEOUT_MS = GIT_TIMEOUT_MS;

/** Options of one `gh` run. */
export interface GhRunOptions {
  /** Standard input written to the command before it closes. */
  stdin?: string;
  /** Caller cancellation signal, combined with the runner's own. */
  signal?: AbortSignal;
  /** Time limit in milliseconds; defaults to {@link GH_TIMEOUT_MS}. */
  timeoutMs?: number;
}

/** The `gh` runner seam. */
export interface GhRunner {
  run(argv: readonly string[], options?: GhRunOptions): Promise<GitRunResult>;
  /** Abort every command in flight and refuse new ones. */
  dispose(): void;
}

/** Raised (502) when the `gh` command cannot start: the program is absent. */
export class GhMissingError extends GitPluginError {
  constructor(detail: string) {
    super(`gh could not start: ${detail}`, "GhMissingError", 502);
  }
}

/** Raised (504) when a `gh` command passes its time limit. */
export class GhTimeoutError extends GitPluginError {
  constructor() {
    super("the gh command timed out", "GhTimeoutError", 504);
  }
}

/** Raised (502) when a `gh` command stops or fails before it answers. */
export class GhFailedError extends GitPluginError {
  constructor(detail: string) {
    super(detail, "GhFailedError", 502);
  }
}

/**
 * @description Build the environment of one `gh` command
 * @summary The builders of the plugin filter the server environment as they
 * do for git; `GH_PROMPT_DISABLED`, `GH_NO_UPDATE_NOTIFIER` and `NO_COLOR`
 * are set, and `GH_REPO`, `GH_HOST`, `GH_DEBUG` and `DEBUG` are removed so
 * the repository folder and the server's debug choices never steer the CLI.
 * @param {GitEnvironmentBuilders | undefined} builders - the command environment builders.
 * @return {NodeJS.ProcessEnv} the complete isolated environment.
 * @throws {GhFailedError} when no builder is configured.
 * @function ghEnvironment
 */
export function ghEnvironment(
  builders: GitEnvironmentBuilders | undefined
): NodeJS.ProcessEnv {
  if (!builders) {
    throw new GhFailedError("the gh environment builder is not configured");
  }
  const explicit: NodeJS.ProcessEnv = {
    GH_REPO: undefined,
    GH_HOST: undefined,
    GH_DEBUG: undefined,
    DEBUG: undefined,
    GH_PROMPT_DISABLED: "1",
    GH_NO_UPDATE_NOTIFIER: "1",
    NO_COLOR: "1",
  };
  return builders.isolatedEnvironment(builders.childEnvironment(explicit));
}

/** Options of a managed `gh` runner. */
export interface ManagedGhRunnerOptions {
  /** Time limit in milliseconds; defaults to {@link GH_TIMEOUT_MS}. */
  timeoutMs?: number;
  /** Working folder; defaults to the home of the person. */
  home?: string;
}

/**
 * @description Default `gh` runner over the managed process start
 * @class ManagedGhRunner
 */
export class ManagedGhRunner implements GhRunner {
  private readonly controller = new AbortController();
  private disposed = false;

  constructor(
    private readonly environment?: GitEnvironmentBuilders,
    private readonly options: ManagedGhRunnerOptions = {}
  ) {}

  /**
   * @description Run one `gh` command from the home of the person
   * @param {readonly string[]} argv - `gh` arguments after the program name.
   * @param {GhRunOptions} [options] - stdin, signal and time limit.
   * @return {Promise<GitRunResult>} exit code and captured output.
   * @throws {GhMissingError} when `gh` cannot start.
   * @throws {GhTimeoutError} when the command passes its time limit.
   * @throws {GhFailedError} when the command is stopped or cannot run.
   * @method
   */
  run(
    argv: readonly string[],
    options: GhRunOptions = {}
  ): Promise<GitRunResult> {
    if (this.disposed) {
      return Promise.reject(new GhFailedError("the git plugin is stopping"));
    }
    const env = ghEnvironment(this.environment);
    const signal = options.signal
      ? AbortSignal.any([this.controller.signal, options.signal])
      : this.controller.signal;
    const fullArgv = [
      process.platform === "win32" ? "gh.exe" : "gh",
      ...argv,
    ];
    return runManagedCommand({
      argv: fullArgv,
      cwd: this.options.home ?? homedir(),
      env,
      timeoutMs: options.timeoutMs ?? this.options.timeoutMs ?? GH_TIMEOUT_MS,
      signal,
      ...(options.stdin !== undefined ? { stdin: options.stdin } : {}),
      errors: {
        timeout: () => new GhTimeoutError(),
        cancelled: () => new GhFailedError("the gh command was stopped"),
        spawn: (detail) => new GhMissingError(detail),
        failed: (detail) => new GhFailedError(detail),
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
