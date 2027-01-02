/**
 * @module harness-prompt-studio/backend/services/CodeEvaluatorRunner
 * @description Sandboxed runner of the Prompt Studio code evaluator (door 1 of spec 7)
 * @summary Runs the JavaScript body of `function evaluate({ output, variables, sent })` in a
 * separate `node` child process with an empty environment, `--no-node-snapshot` and, on Node
 * versions that have it, `--permission --allow-addons` (the child may only read the sandbox
 * package folder). The child holds one `isolated-vm` V8 isolate per run: the isolate is the
 * security boundary, with its own heap and no host objects, no `process`, `require`, `import`,
 * `fetch`, module loader or file system. Only a JSON string is passed into the isolate (never an
 * ivm Reference or other host object) and the answer comes back as a JSON string. The isolate
 * is bounded to 64 MB, which also counts oversized `ArrayBuffer`s and typed arrays, and each
 * script runs with a 2 s timeout; the parent kills the child after 2 s wall time. Limits of
 * door 1: 2 s wall time, 64 MB of memory a check may allocate, 1 MB input, 4 kB reason. The
 * `isolated-vm@6.2.0` and `node-gyp-build@4.8.4` tarballs are installed into `externals` by the
 * host installer when the plugin is turned on and never while it is off. While the install is
 * not ready or after it failed, `run` answers `error` with a clear reason and never falls back
 * to running the code in the server process or in `node:vm`. At most
 * `PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE` (default 4) sandbox processes run at once, also across
 * `stop()` and `activate()`.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { promptStudioCodeSandboxAtOnce } from "../../shared/config.js";
import { PROMPT_STUDIO_CODE_RUNNER_SERVICE } from "../../shared/constants.js";
import type { PromptStudioInstaller, PromptStudioInstallState } from "../install/installer.js";
import { CODE_SANDBOX_FOLDER, CODE_SANDBOX_PLAN_ID, codeSandboxPlan } from "../install/plans.js";

/** Wall time a code evaluator may run, in milliseconds (door 1). */
export const PROMPT_STUDIO_CODE_WALL_MS = 2000;
/** Memory a code evaluator may allocate, in MB (door 1). */
export const PROMPT_STUDIO_CODE_MEMORY_MB = 64;
/** Largest input JSON text accepted, in bytes (door 1). */
export const PROMPT_STUDIO_CODE_INPUT_BYTES = 1024 * 1024;
/** Longest reason stored on a result, in bytes (door 1). */
export const PROMPT_STUDIO_CODE_REASON_BYTES = 4096;

/** The values a code evaluator receives as `{ output, variables, sent }`. */
export interface CodeEvaluatorInput {
  output?: string;
  variables?: unknown;
  sent?: unknown;
}

/** Result of one code evaluation (door 1). */
export interface CodeEvaluatorOutcome {
  status: "passed" | "failed" | "error";
  score?: number;
  reason?: string;
}

const EVALUATE_PREFIX = "(function evaluate({ output, variables, sent }) {\n";
const EVALUATE_SUFFIX = "\n})";

/**
 * @description Whether a code body parses as the body of the evaluate function
 * @summary Parses the wrapped function without running it; the sandbox itself is the isolate
 * of `CodeEvaluatorChild`.
 * @param {string} code - the stored code body.
 * @return {string | undefined} the parser message when it does not parse, else `undefined`.
 * @function codeEvaluatorSyntaxError
 */
export function codeEvaluatorSyntaxError(code: string): string | undefined {
  try {
    new Function(`return ${EVALUATE_PREFIX}${code}${EVALUATE_SUFFIX}`);
    return undefined;
  } catch (error: unknown) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** Cut a text to at most `maxBytes` bytes of UTF-8 without splitting a character. */
function cutBytes(text: unknown, maxBytes: number): string {
  const value = String(text ?? "");
  const buffer = Buffer.from(value, "utf8");
  if (buffer.byteLength <= maxBytes) return value;
  let out = buffer.subarray(0, maxBytes).toString("utf8");
  while (Buffer.byteLength(out, "utf8") > maxBytes) out = out.slice(0, -1);
  return out;
}

/** Turn the child's answer into the runner outcome of door 1. */
function classifyResult(parsed: unknown): CodeEvaluatorOutcome {
  if (!parsed || typeof parsed !== "object") {
    return { status: "error", reason: "The check produced no result" };
  }
  const answer = parsed as Record<string, any>;
  if (answer["ok"] !== true) {
    const raw =
      answer["error"] && typeof answer["error"]["message"] === "string"
        ? answer["error"]["message"]
        : "evaluation failed";
    const message = /Array buffer allocation failed|memory limit|out of memory/i.test(raw)
      ? `Code execution exceeded the ${PROMPT_STUDIO_CODE_MEMORY_MB} MB memory limit`
      : raw;
    return {
      status: "error",
      reason: cutBytes(message, PROMPT_STUDIO_CODE_REASON_BYTES),
    };
  }
  const value = answer["value"];
  if (value === true) return { status: "passed" };
  if (value === false) return { status: "failed" };
  if (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    typeof value.passed === "boolean"
  ) {
    const out: CodeEvaluatorOutcome = {
      status: value.passed ? "passed" : "failed",
    };
    if (Object.prototype.hasOwnProperty.call(value, "reason")) {
      if (typeof value.reason !== "string") {
        return {
          status: "error",
          reason: "The check returned a reason that is not a string",
        };
      }
      out.reason = cutBytes(value.reason, PROMPT_STUDIO_CODE_REASON_BYTES);
    }
    if (Object.prototype.hasOwnProperty.call(value, "score")) {
      if (typeof value.score !== "number" || !Number.isFinite(value.score)) {
        return {
          status: "error",
          reason: "The check returned a score that is not a finite number",
        };
      }
      out.score = value.score;
    }
    return out;
  }
  return {
    status: "error",
    reason:
      "The check must return true, false or an object with a boolean passed",
  };
}

/** Absolute path of the child script, compiled beside this file or run from its source. */
function childScriptPath(): string {
  const compiled = fileURLToPath(new URL("./CodeEvaluatorChild.js", import.meta.url));
  return existsSync(compiled)
    ? compiled
    : fileURLToPath(new URL("./CodeEvaluatorChild.ts", import.meta.url));
}

/**
 * @description Sandboxed runner of Prompt Studio code evaluators
 * @summary Registered as `harness-code-evaluator-runner`. {@link run} never throws: a check
 * that throws, returns another shape, passes a limit or cannot start its sandbox answers
 * `error` with a reason of at most 4096 bytes. The sandbox packages are installed by the host
 * installer when {@link attach} registers the pinned plan; while they are not ready or after a
 * failed install, runs answer `error` and never fall back to `node:vm` or the server process.
 * At most `PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE` (default 4) sandbox processes run at once, also
 * across `stop()` and `activate()`: each run releases the slot it acquired when it settles.
 * `stop()` kills the running sandbox processes and aborts waiting runs when the plugin or the
 * server stops; `activate()` prepares the runner when the plugin registers again.
 * @class CodeEvaluatorRunner
 * @extends Service
 * @category Plugins
 */
@service(PROMPT_STUDIO_CODE_RUNNER_SERVICE)
export class CodeEvaluatorRunner extends Service {
  private readonly active = new Set<ChildProcess>();
  private readonly waiters: Array<(started: boolean) => void> = [];
  private running = 0;
  private stopped = false;
  private installer?: PromptStudioInstaller;

  constructor() {
    super();
  }

  /**
   * @description Registers the pinned sandbox install plan and starts the install when needed
   * @param {PromptStudioInstaller | undefined} installer - the host installer; without it
   * evaluations answer `error`.
   * @return {function(): Promise<void>} disposer: stops the job and waits for its cleanup, removes
 * the plan and detaches the installer.
   */
  attach(installer?: PromptStudioInstaller): () => void | Promise<void> {
    this.installer = installer;
    if (!installer) {
      return () => {
        if (this.installer === installer) this.installer = undefined;
      };
    }
    const unregister = installer.register(codeSandboxPlan());
    void this.ensureInstalled(installer);
    return async () => {
      try {
        await installer.cancel(CODE_SANDBOX_PLAN_ID);
      } catch {
        // the plan was already removed
      }
      unregister();
      if (this.installer === installer) this.installer = undefined;
    };
  }

  /**
   * @description State of the sandbox install plan, when an installer is attached
   * @return {Promise<PromptStudioInstallState | undefined>} the install state, or `undefined`.
   */
  async installState(): Promise<PromptStudioInstallState | undefined> {
    if (!this.installer) return undefined;
    try {
      return await this.installer.state(CODE_SANDBOX_PLAN_ID);
    } catch {
      return undefined;
    }
  }

  private async ensureInstalled(installer: PromptStudioInstaller): Promise<void> {
    try {
      const state = await installer.state(CODE_SANDBOX_PLAN_ID);
      if (state.state !== "ready") installer.start(CODE_SANDBOX_PLAN_ID);
    } catch {
      // the plan was removed before its state could be read
    }
  }

  /** Prepare the runner when the plugin registers. */
  activate(): void {
    this.stopped = false;
  }

  /**
   * Kill the running sandbox processes and turn waiting runs away when the plugin stops. The
   * slot counter is not reset: every killed run releases its own slot when it settles, so a
   * burst right after `activate()` never exceeds the bound.
   */
  stop(): void {
    this.stopped = true;
    for (const child of this.active) {
      try {
        child.kill("SIGKILL");
      } catch {
        // the child already ended
      }
    }
    this.active.clear();
    while (this.waiters.length) {
      const waiter = this.waiters.shift()!;
      waiter(false);
    }
  }

  private async acquireSlot(): Promise<boolean> {
    if (this.stopped) return false;
    if (this.running < promptStudioCodeSandboxAtOnce()) {
      this.running += 1;
      return true;
    }
    return new Promise<boolean>((resolve) => {
      this.waiters.push(resolve);
    });
  }

  private releaseSlot(): void {
    const waiter = this.stopped ? undefined : this.waiters.shift();
    if (waiter) {
      waiter(true);
      return;
    }
    this.running = Math.max(0, this.running - 1);
  }

  /**
   * @description Run one code evaluator body in the sandbox
   * @summary The code receives `{ output, variables, sent }` and returns `boolean` or
   * `{ passed, score?, reason? }`. `true` or `{ passed: true }` is `passed`; `false` or
   * `{ passed: false }` is `failed`; a thrown error, another shape, a passed limit or a sandbox
   * that cannot start is `error`, with a reason cut to at most 4096 bytes. Memory is bounded by
   * the isolate (64 MB, typed arrays included). An input whose JSON text is over 1 MB answers
   * `error` without starting the sandbox. While the sandbox is not installed or its install
   * failed the answer is `error` with the reason; the code never runs in the server process.
   * @param {string} code - body of `function evaluate({ output, variables, sent })`.
   * @param {CodeEvaluatorInput} input - the completion values to check.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CodeEvaluatorOutcome>} passed, failed or error with score and reason.
   */
  async run(
    code: string,
    input: CodeEvaluatorInput,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CodeEvaluatorOutcome> {
    await this.logCtx(args, "run", true);
    const values = {
      output: typeof input?.output === "string" ? input.output : String(input?.output ?? ""),
      variables: input?.variables ?? [],
      sent: input?.sent ?? [],
    };
    let inputText: string;
    let payload: string;
    try {
      inputText = JSON.stringify(values);
      payload = JSON.stringify({ code: String(code ?? ""), input: values });
    } catch {
      return { status: "error", reason: "The check input cannot be serialized" };
    }
    if (Buffer.byteLength(inputText ?? "null", "utf8") > PROMPT_STUDIO_CODE_INPUT_BYTES) {
      return { status: "error", reason: "The check input is larger than 1 MB" };
    }
    const unavailable = await this.sandboxPolicy();
    if (unavailable) {
      return { status: "error", reason: unavailable };
    }
    const started = await this.acquireSlot();
    if (!started) {
      return {
        status: "error",
        reason: "The code sandbox is not available",
      };
    }
    try {
      return await this.execute(payload);
    } finally {
      this.releaseSlot();
    }
  }

  /** Reason the sandbox is not usable now, or `undefined` when a run may start. */
  private async sandboxPolicy(): Promise<string | undefined> {
    const installer = this.installer;
    if (!installer) return "The code sandbox installer is not available";
    let state: PromptStudioInstallState;
    try {
      state = await installer.state(CODE_SANDBOX_PLAN_ID);
    } catch {
      return "The code sandbox is not installed";
    }
    if (state.state === "ready") return undefined;
    if (state.state === "failed" || state.state === "absent") {
      try {
        installer.start(CODE_SANDBOX_PLAN_ID);
      } catch {
        // the plan was removed while the run asked for its state
      }
      if (state.state === "failed") {
        return cutBytes(
          `The code sandbox install failed (${state.code ?? "failed"})`,
          PROMPT_STUDIO_CODE_REASON_BYTES
        );
      }
      return "The code sandbox is not installed yet";
    }
    return `The code sandbox is not installed yet (${state.state})`;
  }

  private execute(payload: string): Promise<CodeEvaluatorOutcome> {
    return new Promise<CodeEvaluatorOutcome>((resolve) => {
      const installer = this.installer;
      if (!installer) {
        resolve({
          status: "error",
          reason: "The code sandbox installer is not available",
        });
        return;
      }
      const sandboxDir = installer.path(CODE_SANDBOX_FOLDER);
      const args = [
        "--no-warnings",
        "--no-node-snapshot",
        "--permission",
        "--allow-addons",
        `--allow-fs-read=${sandboxDir}`,
        ...(process.platform === "linux" ? ["--allow-fs-read=/etc/alpine-release"] : []),
        childScriptPath(),
        sandboxDir,
      ];
      let done = false;
      let stdout = "";
      let stderr = "";
      let child: ChildProcess;
      try {
        child = spawn(process.execPath, args, {
          stdio: ["pipe", "pipe", "pipe"],
          env: {},
          cwd: sandboxDir,
        });
      } catch (error: unknown) {
        resolve(sandboxStartError(error));
        return;
      }
      this.active.add(child);
      const finish = (outcome: CodeEvaluatorOutcome): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.active.delete(child);
        resolve(outcome);
      };
      const timer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          // the child already ended
        }
        finish({
          status: "error",
          reason: `Code execution timed out after ${PROMPT_STUDIO_CODE_WALL_MS} ms`,
        });
      }, PROMPT_STUDIO_CODE_WALL_MS);
      child.on("error", (error) => {
        finish(sandboxStartError(error));
      });
      child.stdout?.setEncoding("utf8");
      child.stderr?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => {
        stdout += chunk;
        if (stdout.length > 65536) {
          try {
            child.kill("SIGKILL");
          } catch {
            // the child already ended
          }
          finish({ status: "error", reason: "The check result is too large" });
        }
      });
      child.stderr?.on("data", (chunk: string) => {
        stderr += chunk;
        if (stderr.length > 65536) stderr = stderr.slice(0, 65536);
      });
      child.on("close", (status, signal) => {
        if (done) return;
        const text = stdout.trim();
        if (text) {
          try {
            finish(classifyResult(JSON.parse(text)));
          } catch {
            finish({
              status: "error",
              reason: cutBytes(text, PROMPT_STUDIO_CODE_REASON_BYTES),
            });
          }
          return;
        }
        if (this.stopped) {
          finish({ status: "error", reason: "The code sandbox stopped" });
          return;
        }
        if (signal) {
          finish({
            status: "error",
            reason: `Code execution exceeded the ${PROMPT_STUDIO_CODE_MEMORY_MB} MB memory limit`,
          });
          return;
        }
        if (/heap out of memory|Allocation failed|memory limit|out of memory/i.test(stderr)) {
          finish({
            status: "error",
            reason: `Code execution exceeded the ${PROMPT_STUDIO_CODE_MEMORY_MB} MB memory limit`,
          });
          return;
        }
        finish({
          status: "error",
          reason: cutBytes(
            stderr.trim().split("\n").slice(0, 3).join(" ") ||
              `The code sandbox exited with code ${String(status)}`,
            PROMPT_STUDIO_CODE_REASON_BYTES
          ),
        });
      });
      child.stdin?.on("error", () => undefined);
      child.stdin?.end(payload);
    });
  }
}

/** Error outcome of a sandbox that could not start (door 1: never runs the code in-process). */
function sandboxStartError(error: unknown): CodeEvaluatorOutcome {
  const message = error instanceof Error ? error.message : String(error);
  return {
    status: "error",
    reason: cutBytes(
      `The code sandbox could not start: ${message}`,
      PROMPT_STUDIO_CODE_REASON_BYTES
    ),
  };
}
