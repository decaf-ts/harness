/**
 * @module harness-hooks/backend/runner/run-hook
 * @description Run one command hook through the host subprocess service.
 * @summary The command runs as `["/bin/sh", "-c", command]` in the session
 * directory with the event JSON on stdin only (never in the command string).
 * Output is cut to the first 1 MiB before decoding; a timeout and any spawn
 * failure become a non-blocking `none` outcome.
 */
import type { HookOutput } from "../../shared/contracts.js";
import {
  decodeHookOutput,
  truncateHookOutputBytes,
} from "../../shared/protocol/codec.js";

/** Structural tool execution context accepted by the host subprocess service. */
export interface HookRunContext {
  sessionId: string;
  workspaceRoot: string;
  workingDirectory: string;
  signal?: AbortSignal;
}

/** Structural per-call options accepted by the host subprocess service. */
export interface HookSubprocessOptions {
  owner?: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  maxOutputBytes?: number;
  input?: string;
  toolName?: string;
}

/** Structural subprocess result consumed by the runner. */
export interface HookSubprocessResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

/** Structural seam of the host `harness-subprocess` service. */
export interface HookSubprocessLike {
  run(
    argv: readonly string[],
    context: HookRunContext,
    options?: HookSubprocessOptions
  ): Promise<HookSubprocessResult>;
}

/** One hook invocation request. */
export interface RunHookRequest {
  /** Host subprocess service. */
  subprocess: HookSubprocessLike;
  /** Fully substituted command string. */
  command: string;
  /** Event payload serialized to stdin JSON. */
  payload: unknown;
  /** Door 5 environment for the child. */
  env: NodeJS.ProcessEnv;
  /** Session directory used as the child cwd. */
  cwd: string;
  /** Owning session id. */
  sessionId: string;
  /** Timeout in milliseconds. */
  timeoutMs: number;
  /** Cancellation signal owned by the bridge. */
  signal: AbortSignal;
  /** Firing event name used to guard `hookSpecificOutput`. */
  expectedEventName?: string;
  /** Append a trailing newline to the stdin JSON (Claude Code) or not (Codex). */
  trailingNewline?: boolean;
  /** Wall clock used for duration accounting. */
  now?: () => number;
}

/** Decoded outcome plus the wall-clock run duration. */
export interface RunHookResult {
  output: HookOutput;
  durationMs: number;
}

const HOOK_ARGV = ["/bin/sh", "-c"];

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  try {
    return String(error);
  } catch {
    return "hook failed";
  }
}

/**
 * @description Whether a rejection is a subprocess timeout
 * @summary Walks the error and its `cause` chain and matches
 * `ProcessTimeoutError` or a "timed out" message, since the host service may
 * wrap the original error.
 * @param {unknown} error - rejection value.
 * @return {boolean} true for a timeout rejection.
 * @function isTimeoutError
 * @category Hooks
 */
export function isTimeoutError(error: unknown): boolean {
  let current: unknown = error;
  const seen = new Set<unknown>();
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const record = current as {
      name?: unknown;
      message?: unknown;
      cause?: unknown;
    };
    if (record.name === "ProcessTimeoutError") return true;
    if (
      typeof record.message === "string" &&
      /timed out(?: after \d+ms)?\b/i.test(record.message)
    ) {
      return true;
    }
    current = record.cause;
  }
  return false;
}

/**
 * @description Run one command hook and decode its outcome
 * @summary Spawns `["/bin/sh", "-c", command]` with the event JSON as stdin
 * and the supplied environment and cwd. Captured stdout and stderr are cut to
 * the first 1 MiB before decoding. A timeout decodes to `none` with
 * `timedOut: true`; any other rejection decodes to a non-blocking `none` with a
 * warning. This function never throws.
 * @param {RunHookRequest} request - the hook run request.
 * @return {Promise<RunHookResult>} decoded output plus duration in milliseconds.
 * @function runHook
 * @category Hooks
 */
export async function runHook(request: RunHookRequest): Promise<RunHookResult> {
  const now = request.now ?? (() => performance.now());
  const started = now();
  const stdin =
    JSON.stringify(request.payload ?? {}) +
    (request.trailingNewline === false ? "" : "\n");
  const exitCodeOf = (result: HookSubprocessResult): number | null =>
    typeof result?.exitCode === "number" ? result.exitCode : null;
  try {
    const result = await request.subprocess.run(
      [...HOOK_ARGV, request.command],
      {
        sessionId: request.sessionId || "hooks",
        workspaceRoot: request.cwd,
        workingDirectory: request.cwd,
        signal: request.signal,
      },
      {
        owner: request.sessionId || "hooks",
        cwd: request.cwd,
        env: request.env,
        timeoutMs: request.timeoutMs,
        input: stdin,
        toolName: "hook",
      }
    );
    const stdout = truncateHookOutputBytes(String(result?.stdout ?? ""));
    const stderr = truncateHookOutputBytes(String(result?.stderr ?? ""));
    return {
      output: decodeHookOutput(exitCodeOf(result), stdout, stderr, {
        ...(request.expectedEventName !== undefined
          ? { expectedEventName: request.expectedEventName }
          : {}),
      }),
      durationMs: now() - started,
    };
  } catch (error: unknown) {
    const message = errorMessage(error);
    if (isTimeoutError(error)) {
      return {
        output: decodeHookOutput(null, "", message, {
          timedOut: true,
          ...(request.expectedEventName !== undefined
            ? { expectedEventName: request.expectedEventName }
            : {}),
        }),
        durationMs: now() - started,
      };
    }
    return {
      output: decodeHookOutput(null, "", message, {
        ...(request.expectedEventName !== undefined
          ? { expectedEventName: request.expectedEventName }
          : {}),
      }),
      durationMs: now() - started,
    };
  }
}
