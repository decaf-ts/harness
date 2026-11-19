import { spawn } from "node:child_process";
import { mkdir, realpath } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { HarnessError } from "../../errors.js";
import { isPathInside } from "./fs.tool.js";
import { normalizeStringArray } from "../string-array.js";
import { Tool, type JsonSchema, type ToolExecutionContext, type ToolOutput } from "../Tool.js";

/**
 * @description Configuration for {@link ShellTool}
 * @summary `workspaceRoot` bounds the working directory. `allowedCommands` is
 * the executable allowlist, `timeoutMs` the maximum run time in milliseconds,
 * `maxOutputBytes` the per-stream capture limit in bytes, and `envAllowlist`
 * the environment variables forwarded to the subprocess (runtime essentials
 * only by default).
 * @interface ShellToolConfig
 * @category Tools
 */
export interface ShellToolConfig {
  workspaceRoot: string;
  allowedCommands?: string[];
  timeoutMs?: number;
  maxOutputBytes?: number;
  envAllowlist?: string[];
}

/**
 * @description Default executables accepted by the shell tool
 * @summary Common inspection and build commands only; callers replacing this
 * list own the resulting security posture.
 * @const DEFAULT_SHELL_ALLOWED_COMMANDS
 * @category Tools
 */
export const DEFAULT_SHELL_ALLOWED_COMMANDS = [
  "node",
  "npm",
  "npx",
  "git",
  "ls",
  "cat",
  "pwd",
  "echo",
  "mkdir",
  "grep",
  "find",
  "cp",
  "mv",
  "sed",
  "awk",
];

/**
 * @description Default shell time and output limits
 * @summary 30,000 ms timeout and 1,048,576 bytes (1 MiB) per captured stream.
 * @const DEFAULT_SHELL_CONFIG
 * @category Tools
 */
export const DEFAULT_SHELL_CONFIG = {
  timeoutMs: 30_000,
  maxOutputBytes: 1_048_576,
};

/**
 * @description Default environment variables inherited by shell subprocesses
 * @summary Only runtime essentials are forwarded. Every other variable in the
 * harness process environment, including configured secrets such as
 * `HARNESS__LLM__API_KEY`, is withheld so command output cannot leak it into
 * the session log or SSE frames. Callers that need more may pass
 * `envAllowlist`.
 * @const DEFAULT_SHELL_ENV_ALLOWLIST
 * @category Tools
 */
export const DEFAULT_SHELL_ENV_ALLOWLIST = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "TMP",
  "TEMP",
  "LANG",
  "LANGUAGE",
  "LC_ALL",
  "LC_CTYPE",
  "LC_MESSAGES",
  "TZ",
  "TERM",
  "SystemRoot",
  "WINDIR",
  "COMSPEC",
  "PATHEXT",
  "APPDATA",
  "LOCALAPPDATA",
  "USERPROFILE",
];

function scrubbedEnvironment(allowlist: readonly string[]): NodeJS.ProcessEnv {
  const allowed = new Set(allowlist.map((key) => key.toUpperCase()));
  const result: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (allowed.has(key.toUpperCase())) result[key] = value;
  }
  return result;
}

const SHELL_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["argv"],
  properties: {
    argv: {
      type: "array",
      description:
        "Command and arguments as an argv array. No shell is involved.",
      items: { type: "string" },
    },
    cwd: {
      type: "string",
      description:
        "Optional working directory relative to the workspace root. Defaults to the session working directory.",
    },
    timeoutMs: {
      type: "number",
      description: "Optional per-call timeout in milliseconds.",
    },
  },
};

interface ShellRunResult {
  stdout: string;
  stderr: string;
  code: number | null;
  signal: NodeJS.Signals | null;
  truncated: boolean;
}

function assertArgv(
  argv: unknown,
  allowedCommands: ReadonlySet<string>
): string[] {
  if (
    !Array.isArray(argv) ||
    argv.length === 0 ||
    !argv.every((item) => typeof item === "string")
  ) {
    throw new HarnessError("shell requires a non-empty argv array of strings");
  }
  const [command, ...rest] = argv as string[];
  if (!command || command.includes("/")) {
    throw new HarnessError(
      `shell command "${command}" must be a bare executable name`
    );
  }
  if (!allowedCommands.has(basename(command))) {
    throw new HarnessError(
      `shell command "${command}" is not in the configured argv allowlist`
    );
  }
  for (const arg of rest) {
    if (arg.includes("\0")) {
      throw new HarnessError("shell arguments cannot contain NUL bytes");
    }
    const assignment = arg.includes("=")
      ? arg.slice(arg.indexOf("=") + 1)
      : arg;
    if (
      assignment.startsWith("/") ||
      /(^|[\\/])\.\.([\\/]|$)/.test(assignment)
    ) {
      throw new HarnessError(
        `shell argument "${arg}" must stay inside the workspace root`
      );
    }
  }
  return [command, ...rest];
}

async function resolveWorkingDirectory(
  workspaceRoot: string,
  sessionDirectory: string,
  requested: unknown
): Promise<string> {
  const root = resolve(workspaceRoot);
  const target =
    typeof requested === "string" && requested.length > 0
      ? resolve(root, requested)
      : resolve(sessionDirectory);
  if (!isPathInside(root, target)) {
    throw new HarnessError(
      `shell working directory "${target}" escapes the workspace root`
    );
  }
  await mkdir(target, { recursive: true });
  const real = await realpath(target);
  if (!isPathInside(root, real)) {
    throw new HarnessError(
      `shell working directory "${target}" resolves outside the workspace root`
    );
  }
  return real;
}

function runProcess(
  argv: string[],
  cwd: string,
  timeoutMs: number,
  maxOutputBytes: number,
  environment: NodeJS.ProcessEnv,
  signal?: AbortSignal
): Promise<ShellRunResult> {
  return new Promise<ShellRunResult>((resolvePromise, rejectPromise) => {
    const [command, ...args] = argv;
    const child = spawn(command, args, {
      cwd,
      env: environment,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let truncated = false;
    let settled = false;

    const collect = (chunk: Buffer, target: "stdout" | "stderr"): void => {
      const current = target === "stdout" ? stdout : stderr;
      const remaining = maxOutputBytes - Buffer.byteLength(current, "utf8");
      if (remaining <= 0) {
        truncated = true;
        return;
      }
      const text = chunk.toString("utf8");
      if (Buffer.byteLength(text, "utf8") > remaining) {
        truncated = true;
      }
      const next = current + text.slice(0, remaining);
      if (target === "stdout") stdout = next;
      else stderr = next;
    };

    child.stdout?.on("data", (chunk: Buffer) => collect(chunk, "stdout"));
    child.stderr?.on("data", (chunk: Buffer) => collect(chunk, "stderr"));

    const kill = (): void => {
      if (!settled) child.kill("SIGKILL");
    };

    const timer = setTimeout(() => {
      kill();
      if (!settled) {
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        rejectPromise(
          new HarnessError(
            `shell command "${argv[0]}" timed out after ${timeoutMs}ms`,
            "ToolTimeoutError",
            504
          )
        );
      }
    }, timeoutMs);

    const onAbort = (): void => {
      kill();
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        rejectPromise(
          new HarnessError(
            `shell command "${argv[0]}" was aborted`,
            "ToolAbortedError",
            499
          )
        );
      }
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    child.once("error", (error: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      rejectPromise(
        new HarnessError(
          `Failed to start shell command "${argv[0]}": ${error.message}`,
          "ToolExecutionError",
          500
        )
      );
    });

    child.once("close", (code, closedSignal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolvePromise({ stdout, stderr, code, signal: closedSignal, truncated });
    });
  });
}

/**
 * @description Built-in `shell` tool that runs argv without a shell
 * @summary Spawns `argv[0]` directly (`shell: false`, stdin ignored) after
 * requiring a bare executable name on the allowlist. Arguments may not contain
 * NUL bytes, and absolute paths or `..` segments are rejected. The subprocess
 * receives only the `envAllowlist` variables (runtime essentials by default),
 * so configured secrets in the parent environment never reach command output.
 * The working directory defaults to the session directory, is created if
 * missing, and must stay inside the workspace after `realpath`. Non-zero exit
 * codes are reported in the content, not thrown. The tool requires guard
 * approval.
 * @class ShellTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new ShellTool({ workspaceRoot: "/repo", allowedCommands: ["git"] });
 * const output = await tool.execute({ argv: ["git", "status"] }, context);
 * ```
 */
export class ShellTool extends Tool {
  /**
   * @description Tool name, `shell`
   */
  readonly name = "shell";

  /**
   * @description Model-facing description of the shell tool
   */
  readonly description =
    "Run an allowlisted executable with an argv array in the session working directory. No shell expansion is used, absolute and parent-escaping path arguments are rejected, and non-zero exits are reported without being treated as harness failures.";

  /**
   * @description JSON schema accepting required `argv` plus optional `cwd` and
   * `timeoutMs`
   */
  readonly parameters = SHELL_PARAMETERS;

  /**
   * @description Command execution always requires guard approval
   */
  override readonly requiresApproval = true;

  private readonly config: Required<ShellToolConfig>;

  /**
   * @description Create a shell tool bound to a workspace
   * @param {ShellToolConfig} config - workspace root, command/environment
   * allowlists, timeout, and output limit.
   */
  constructor(config: ShellToolConfig) {
    super();
    this.config = {
      workspaceRoot: config.workspaceRoot,
      allowedCommands: normalizeStringArray(
        config.allowedCommands ?? DEFAULT_SHELL_ALLOWED_COMMANDS
      ),
      timeoutMs: config.timeoutMs ?? DEFAULT_SHELL_CONFIG.timeoutMs,
      maxOutputBytes:
        config.maxOutputBytes ?? DEFAULT_SHELL_CONFIG.maxOutputBytes,
      envAllowlist: config.envAllowlist ?? DEFAULT_SHELL_ENV_ALLOWLIST,
    };
  }

  /**
   * @description Validate, spawn, and report one allowlisted command
   * @summary A per-call `timeoutMs` is clamped to the configured maximum.
   * Output is captured per stream up to `maxOutputBytes` and marked truncated
   * when the limit is reached. The resolved working directory, argv, exit code,
   * signal, and truncation flag are returned in `meta`.
   * @param {Record<string, any>} args - required `argv` array; optional `cwd` and
   * `timeoutMs`.
   * @param {ToolExecutionContext} context - session working directory and abort
   * signal.
   * @returns {Promise<ToolOutput>} a formatted report plus execution metadata.
   * @throws {HarnessError} when argv is invalid or not allowlisted, an argument
   * escapes the workspace, the working directory escapes the workspace, the
   * command fails to start, times out (`ToolTimeoutError`, 504), or is aborted
   * (`ToolAbortedError`, 499).
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const allowed = new Set(this.config.allowedCommands);
    const argv = assertArgv(args.argv, allowed);
    const cwd = await resolveWorkingDirectory(
      this.config.workspaceRoot,
      context.workingDirectory,
      args.cwd
    );
    const timeoutMs =
      Number.isInteger(args.timeoutMs) && args.timeoutMs > 0
        ? Math.min(args.timeoutMs, this.config.timeoutMs)
        : this.config.timeoutMs;
    const run = await runProcess(
      argv,
      cwd,
      timeoutMs,
      this.config.maxOutputBytes,
      scrubbedEnvironment(this.config.envAllowlist),
      context.signal
    );
    const sections = [
      `$ ${argv.join(" ")}`,
      `exit code: ${run.code === null ? "none" : run.code}`,
    ];
    if (run.signal) sections.push(`signal: ${run.signal}`);
    if (run.stdout) sections.push(`stdout:\n${run.stdout}`);
    if (run.stderr) sections.push(`stderr:\n${run.stderr}`);
    if (run.truncated) {
      sections.push(
        `output truncated at ${this.config.maxOutputBytes} byte(s)`
      );
    }
    return {
      content: sections.join("\n"),
      meta: {
        argv,
        cwd,
        code: run.code,
        signal: run.signal,
        truncated: run.truncated,
      },
    };
  }
}
