import { spawn, spawnSync } from "node:child_process";
import { mkdir, realpath } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { HarnessError } from "../../../../shared/errors";
import { sessionSecrets } from "../../interaction/SessionSecretService";
import { scrubStream, type SecretScrubber } from "../../interaction/secretScrubber";
import { isPathInside } from "./fs.tool";
import { normalizeStringArray } from "../string-array";
import {
  assertSandboxEnforced,
  classifySandboxConfinedRun,
  describeSandboxEnforcement,
  resolveConfiguredSandbox,
  sandboxDenialMarker,
  type SandboxConfinedArgvLike,
  type SandboxExecutionPolicy,
  type SandboxPolicyResolver,
} from "../SandboxPolicy";
import { assertSandboxMkdir } from "../sandboxWrite";
import {
  ESCALATION_HINT,
  ESCALATION_PARAMETERS,
  grantedMode,
  withEscalationHint,
} from "../escalation";
import { Tool, type JsonSchema, type ToolExecutionContext, type ToolOutput } from "../Tool";
import { childEnvironment } from "../childEnvironment";

/**
 * @description Configuration for {@link ShellTool}
 * @summary `workspaceRoot` bounds the working directory. `allowedCommands` is
 * the executable allowlist, `timeoutMs` the maximum run time in milliseconds,
 * `maxOutputBytes` the per-stream capture limit in bytes, and `envAllowlist`
 * an optional explicit list of source names allowed into the subprocess, on
 * top of the environment filter.
 * @interface ShellToolConfig
 * @category Tools
 */
export interface ShellToolConfig {
  workspaceRoot: string;
  allowedCommands?: string[];
  timeoutMs?: number;
  /** SIGTERM to SIGKILL grace period in milliseconds; defaults to 3000. */
  graceMs?: number;
  maxOutputBytes?: number;
  envAllowlist?: string[];
  /**
   * @description Optional sandbox resolver; when omitted the tool uses the
   * configured `harness-sandbox-policy` singleton from a booted bundle.
   */
  sandbox?: SandboxPolicyResolver;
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
  graceMs: 3_000,
  maxOutputBytes: 1_048_576,
};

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
    ...ESCALATION_PARAMETERS,
  },
};

interface ShellRunResult {
  stdout: string;
  stderr: string;
  code: number | null;
  signal: NodeJS.Signals | null;
  truncated: boolean;
}

const SANDBOX_SPAWN_CODES = new Set(["EACCES", "ENOENT"]);

function sandboxSpawnFailure(
  error: NodeJS.ErrnoException,
  runner: string | undefined,
  original: string | undefined
): boolean {
  return (
    runner !== undefined &&
    original !== undefined &&
    runner !== original &&
    typeof error.code === "string" &&
    SANDBOX_SPAWN_CODES.has(error.code)
  );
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
  requested: unknown,
  beforeCreate: (target: string) => Promise<void>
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
  if (requested) await beforeCreate(target);
  await mkdir(target, { recursive: true });
  const real = await realpath(target);
  if (!isPathInside(root, real)) {
    throw new HarnessError(
      `shell working directory "${target}" resolves outside the workspace root`
    );
  }
  return real;
}

function signalProcessTree(
  pid: number | undefined,
  signal: NodeJS.Signals,
  child: { kill: (signal?: NodeJS.Signals | number) => boolean }
): void {
  if (pid === undefined || pid <= 0) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
    return;
  }
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // The process group may already be gone.
    }
  }
}

function runProcess(
  argv: string[],
  cwd: string,
  timeoutMs: number,
  graceMs: number,
  maxOutputBytes: number,
  environment: NodeJS.ProcessEnv,
  scrubbers: { stdout: SecretScrubber; stderr: SecretScrubber },
  signal?: AbortSignal,
  original?: string
): Promise<ShellRunResult> {
  return new Promise<ShellRunResult>((resolvePromise, rejectPromise) => {
    const [command, ...args] = argv;
    const child = spawn(command, args, {
      cwd,
      env: environment,
      shell: false,
      detached: process.platform !== "win32",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    scrubStream(child.stdout, scrubbers.stdout);
    scrubStream(child.stderr, scrubbers.stderr);

    let stdout = "";
    let stderr = "";
    let truncated = false;
    let settled = false;
    let termination: HarnessError | undefined;
    let graceTimer: ReturnType<typeof setTimeout> | undefined;
    let safetyTimer: ReturnType<typeof setTimeout> | undefined;
    const clearTerminationTimers = (): void => {
      if (graceTimer) clearTimeout(graceTimer);
      if (safetyTimer) clearTimeout(safetyTimer);
    };
    const settleTerminating = (error: HarnessError): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (safetyTimer) clearTimeout(safetyTimer);
      signal?.removeEventListener("abort", onAbort);
      rejectPromise(error);
    };
    const terminate = (error: HarnessError): void => {
      if (settled || termination) return;
      termination = error;
      signalProcessTree(child.pid, "SIGTERM", child);
      if (process.platform === "win32") {
        // taskkill /T /F ends the whole tree at once.
        safetyTimer = setTimeout(() => settleTerminating(error), graceMs + 500);
        return;
      }
      // Keep escalating even when the direct child exits first: a group member
      // that trapped SIGTERM must still receive SIGKILL after the grace period.
      graceTimer = setTimeout(() => {
        graceTimer = undefined;
        signalProcessTree(child.pid, "SIGKILL", child);
      }, graceMs);
      safetyTimer = setTimeout(() => settleTerminating(error), graceMs + 500);
    };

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

    const timer = setTimeout(() => {
      terminate(
        new HarnessError(
          `shell command "${argv[0]}" timed out after ${timeoutMs}ms`,
          "ToolTimeoutError",
          504
        )
      );
    }, timeoutMs);

    const onAbort = (): void => {
      terminate(
        new HarnessError(
          `shell command "${argv[0]}" was aborted`,
          "ToolAbortedError",
          499
        )
      );
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    child.once("error", (error: Error) => {
      if (settled) return;
      if (termination) {
        settleTerminating(termination);
        return;
      }
      settled = true;
      clearTimeout(timer);
      clearTerminationTimers();
      signal?.removeEventListener("abort", onAbort);
      if (sandboxSpawnFailure(error as NodeJS.ErrnoException, command, original)) {
        rejectPromise(
          new HarnessError(
            `sandbox runner "${command}" could not start, refusing to run the command unconfined: ${error.message}`,
            "SANDBOX_UNAVAILABLE",
            503
          )
        );
        return;
      }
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
      clearTimeout(timer);
      clearTerminationTimers();
      if (termination) {
        settleTerminating(termination);
        return;
      }
      settled = true;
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
 * receives every server variable that does not match the editable environment
 * filter and is not internal to the harness, or only the `envAllowlist` names
 * when the caller gives one; the secret answers of the session survive the
 * filter so configured secrets in the parent environment never reach command
 * output by accident.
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

  private readonly config: Omit<Required<ShellToolConfig>, "sandbox" | "envAllowlist"> & {
    envAllowlist?: string[];
  };
  private readonly sandbox: SandboxPolicyResolver | undefined;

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
      graceMs: config.graceMs ?? DEFAULT_SHELL_CONFIG.graceMs,
      maxOutputBytes:
        config.maxOutputBytes ?? DEFAULT_SHELL_CONFIG.maxOutputBytes,
      envAllowlist: config.envAllowlist,
    };
    this.sandbox = config.sandbox;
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
    const workspaceRoot = context.workspaceRoot || this.config.workspaceRoot;
    const cwd = await resolveWorkingDirectory(
      workspaceRoot,
      context.workingDirectory,
      args.cwd,
      (target) =>
        assertSandboxMkdir(
          this.sandbox,
          { sessionId: context.sessionId, workspaceRoot },
          target
        )
    );
    const timeoutMs =
      Number.isInteger(args.timeoutMs) && args.timeoutMs > 0
        ? Math.min(args.timeoutMs, this.config.timeoutMs)
        : this.config.timeoutMs;
    const sandbox = resolveConfiguredSandbox(this.sandbox);
    let policy: SandboxExecutionPolicy | undefined;
    let confined: SandboxConfinedArgvLike | undefined;
    let spawnArgv = argv;
    if (sandbox) {
      const request = { sessionId: context.sessionId, workspaceRoot };
      const mode = grantedMode(args, context, sandbox, request);
      const wanted = { ...request, ...(mode ? { mode } : {}) };
      policy = sandbox.resolve(wanted);
      if (!sandbox.confine) {
        throw new HarnessError(
          "sandbox confinement is not wired for the shell tool; refusing to run unconfined",
          "SANDBOX_UNAVAILABLE",
          503
        );
      }
      try {
        confined = await sandbox.confine(argv, wanted, {
          toolName: this.name,
          signal: context.signal,
          record: false,
        });
        assertSandboxEnforced(policy, confined);
      } catch (error: unknown) {
        throw withEscalationHint(error);
      }
      spawnArgv = confined.argv;
    }
    const run = await runProcess(
      spawnArgv,
      cwd,
      timeoutMs,
      this.config.graceMs,
      this.config.maxOutputBytes,
      childEnvironment(sessionSecrets().environment(context.sessionId), {
        ...(this.config.envAllowlist === undefined
          ? {}
          : { allowlist: this.config.envAllowlist }),
      }),
      {
        stdout: await sessionSecrets().scrubber(context.sessionId),
        stderr: await sessionSecrets().scrubber(context.sessionId),
      },
      context.signal,
      confined ? argv[0] : undefined
    );
    const verdict = classifySandboxConfinedRun(run.code, run.stderr, confined);
    if (verdict.runnerFailure !== undefined) {
      throw new HarnessError(
        `sandbox runner failed before executing "${argv[0]}": ${verdict.runnerFailure}`,
        "SANDBOX_RUNNER_FAILED",
        502
      );
    }
    const sections = [
      `$ ${argv.join(" ")}`,
      `exit code: ${run.code === null ? "none" : run.code}`,
    ];
    if (policy) {
      sections.push(
        `sandbox: ${policy.mode} (${describeSandboxEnforcement(
          policy.mode,
          confined?.enforcement
        )})`
      );
    }
    if (run.signal) sections.push(`signal: ${run.signal}`);
    if (run.stdout) sections.push(`stdout:\n${run.stdout}`);
    if (run.stderr) sections.push(`stderr:\n${run.stderr}`);
    if (verdict.denied && policy) {
      sections.push(sandboxDenialMarker(policy.mode), ESCALATION_HINT);
    }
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
        ...(policy === undefined ? {} : { sandbox: policy.mode }),
        ...(confined === undefined
          ? {}
          : { sandboxEnforcement: confined.enforcement }),
        sandboxDenied: verdict.denied,
      },
    };
  }
}
