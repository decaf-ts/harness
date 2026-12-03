import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import type {
  ModlensProviderFailureContext,
  ModlensProviderInvocation,
} from "../../shared/contracts.js";
import { DRAIN_GRACE_MS, SIGKILL_GRACE_MS } from "../../shared/defaults.js";
import { ModlensProviderError } from "../../shared/errors.js";
import { redactSecrets } from "../../shared/redact.js";

const ENV_ALLOWLIST = [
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

function scrubbedEnvironment(): NodeJS.ProcessEnv {
  const allowed = new Set(ENV_ALLOWLIST.map((key) => key.toUpperCase()));
  const result: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (allowed.has(key.toUpperCase())) result[key] = value;
  }
  return result;
}

/**
 * @description Test whether a command can be executed
 * @summary Resolves absolute paths directly and otherwise searches `PATH`
 * with the platform executable extensions. Used to report CLI provider
 * availability without launching the CLI.
 * @param {string} command - command name or absolute path.
 * @returns {boolean} `true` when the command exists.
 * @function commandAvailable
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function commandAvailable(command: string): boolean {
  if (!command) return false;
  if (isAbsolute(command)) {
    try {
      return statSync(command).isFile();
    } catch {
      return false;
    }
  }
  const path = process.env.PATH ?? "";
  const extensions =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM")
          .split(";")
          .filter(Boolean)
      : [""];
  for (const directory of path.split(delimiter)) {
    if (!directory) continue;
    for (const extension of extensions) {
      if (existsSync(join(directory, `${command}${extension}`))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * @description Captured output of a successful fixed-command run
 * @interface FixedCommandResult
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface FixedCommandResult {
  stdout: string;
  stderr: string;
}

/**
 * @description Run an agent CLI with a fixed argv and no shell
 * @summary Spawns the command with a scrubbed environment (runtime essentials
 * only) and `shell: false`, captures stdout/stderr, and settles after the
 * process closes or a short drain window expires. Timeouts and aborts send
 * SIGTERM then escalate to SIGKILL. Non-zero exits are explained by the
 * optional `describeFailure` callback and every message is redacted.
 * @param {string} providerName - provider name used in messages.
 * @param {ModlensProviderInvocation} invocation - command, argv and working directory.
 * @param {number} timeoutMs - timeout in milliseconds.
 * @param {Function} [describeFailure] - failure explainer.
 * @param {AbortSignal} [externalSignal] - caller abort signal.
 * @returns {Promise<FixedCommandResult>} captured stdout and stderr.
 * @throws {ModlensProviderError} on timeout, abort, non-zero exit or spawn failure.
 * @function runFixedCommand
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function runFixedCommand(
  providerName: string,
  invocation: ModlensProviderInvocation,
  timeoutMs: number,
  describeFailure?: (
    context: ModlensProviderFailureContext
  ) => string | Error | null,
  externalSignal?: AbortSignal
): Promise<FixedCommandResult> {
  const startedAt = Date.now();
  return new Promise<FixedCommandResult>((resolve, reject) => {
    if (!Array.isArray(invocation.args)) {
      reject(new ModlensProviderError("Provider argv must be an array."));
      return;
    }
    const child = spawn(invocation.command, invocation.args, {
      cwd: invocation.cwd,
      env: scrubbedEnvironment(),
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const outDecoder = new TextDecoder("utf-8");
    const errDecoder = new TextDecoder("utf-8");
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    let exited = false;
    let exitCode: number | null = null;
    let drainTimer: NodeJS.Timeout | undefined;
    let killTimer: NodeJS.Timeout | undefined;

    const finish = (): void => {
      clearTimeout(timer);
      clearTimeout(drainTimer);
      clearTimeout(killTimer);
      externalSignal?.removeEventListener("abort", onAbort);
    };

    const settle = (code: number | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(drainTimer);
      stdout += outDecoder.decode();
      stderr += errDecoder.decode();
      child.stdout?.destroy();
      child.stderr?.destroy();
      child.unref();
      finish();

      if (timedOut) {
        reject(
          new ModlensProviderError(
            `${providerName} provider timed out after ${timeoutMs} ms.`
          )
        );
        return;
      }
      if (code !== 0) {
        const explained =
          describeFailure?.({ stdout, stderr, code, startedAt }) ?? null;
        const message =
          explained instanceof Error
            ? explained.message
            : explained ??
              `${providerName} provider failed with code ${code}.${stderr ? ` stderr: ${redactSecrets(stderr.trim())}` : ""}`;
        reject(
          new ModlensProviderError(
            redactSecrets(message),
            "ModlensProviderError"
          )
        );
        return;
      }
      resolve({ stdout, stderr });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      settle(null);
      killTimer = setTimeout(() => {
        if (!exited) child.kill("SIGKILL");
      }, SIGKILL_GRACE_MS);
    }, timeoutMs);

    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      finish();
      child.kill("SIGTERM");
      if (!exited) {
        setTimeout(() => {
          if (!exited) child.kill("SIGKILL");
        }, SIGKILL_GRACE_MS).unref();
      }
      reject(new ModlensProviderError(`${providerName} provider was aborted.`));
    };
    externalSignal?.addEventListener("abort", onAbort, { once: true });

    const restartDrain = (): void => {
      if (!exited || settled) return;
      clearTimeout(drainTimer);
      drainTimer = setTimeout(() => settle(exitCode), DRAIN_GRACE_MS);
    };

    child.stdout?.on("data", (chunk: Buffer) => {
      stdout += outDecoder.decode(chunk, { stream: true });
      restartDrain();
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += errDecoder.decode(chunk, { stream: true });
      restartDrain();
    });

    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      finish();
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        const missingCwd = !existsSync(invocation.cwd);
        reject(
          new ModlensProviderError(
            missingCwd
              ? `Working directory does not exist: ${invocation.cwd}`
              : `Provider CLI not found: ${invocation.command} (spawn ENOENT). Install it and sign in first.`
          )
        );
        return;
      }
      reject(
        new ModlensProviderError(
          `${providerName} provider could not start \`${invocation.command}\`: ${error.message}`
        )
      );
    });

    child.on("exit", (code) => {
      exitCode = code;
      exited = true;
      clearTimeout(killTimer);
      restartDrain();
    });

    child.on("close", (code) => settle(code));
  });
}
