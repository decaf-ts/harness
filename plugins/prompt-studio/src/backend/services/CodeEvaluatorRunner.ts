/**
 * @module harness-prompt-studio/backend/services/CodeEvaluatorRunner
 * @description Sandboxed runner of the Prompt Studio code evaluator (door 1 of spec 7)
 * @summary Runs the JavaScript body of `function evaluate({ output, variables, sent })` in a
 * child process confined by Bubblewrap (`--unshare-all`: no network namespace, no host mounts,
 * no environment, read-only mount of the Node binary and its libraries only), with the V8 heap
 * bounded to 64 MB (`--max-old-space-size`) and the process killed after 2 s wall time. Inside
 * the confined child the code runs in a fresh `node:vm` context that receives only a JSON copy
 * of the input; the kernel boundary is the sandbox, the context only keeps `process`, `require`,
 * `import`, `fetch` and the host objects away from the code. Limits of door 1: 2 s wall time,
 * 64 MB heap, 1 MB input, 4 kB reason. A sandbox that cannot start answers `error` and never
 * falls back to running the code in the server process. At most
 * `PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE` (default 4) sandbox processes run at once.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { Script } from "node:vm";
import {
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import {
  promptStudioCodeSandboxAtOnce,
  promptStudioCodeSandboxProgram,
} from "../../shared/config.js";
import { PROMPT_STUDIO_CODE_RUNNER_SERVICE } from "../../shared/constants.js";

/** Wall time a code evaluator may run, in milliseconds (door 1). */
export const PROMPT_STUDIO_CODE_WALL_MS = 2000;
/** V8 heap limit of the sandbox process, in MB (door 1). */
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
 * @param {string} code - the stored code body.
 * @return {string | undefined} the parser message when it does not parse, else `undefined`.
 * @function codeEvaluatorSyntaxError
 */
export function codeEvaluatorSyntaxError(code: string): string | undefined {
  try {
    new Script(`${EVALUATE_PREFIX}${code}${EVALUATE_SUFFIX}`, {
      filename: "evaluate.js",
    });
    return undefined;
  } catch (error: unknown) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** Child bootstrap: reads the payload from stdin, runs the body in a fresh context, prints JSON. */
const CHILD_BOOTSTRAP = `
const vm = require("node:vm");
process.on("unhandledRejection", () => {});
process.on("uncaughtException", () => {});
let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  if (buffer.length > 4194304) process.exit(3);
});
process.stdin.on("end", () => {
  let out;
  try {
    const payload = JSON.parse(buffer);
    const context = vm.createContext(Object.create(null), { codeGeneration: { strings: true, wasm: false } });
    vm.runInContext("globalThis.__input = JSON.parse(" + JSON.stringify(JSON.stringify(payload.input)) + ");", context, { timeout: 500 });
    new vm.Script("globalThis.__evaluate = function evaluate({ output, variables, sent }) {\\n" + payload.code + "\\n};", { filename: "evaluate.js" }).runInContext(context, { timeout: 500 });
    new vm.Script("globalThis.__result = __evaluate(__input);", { filename: "evaluate.js" }).runInContext(context, { timeout: ${PROMPT_STUDIO_CODE_WALL_MS} });
    out = vm.runInContext("JSON.stringify({ ok: true, value: globalThis.__result })", context, { timeout: 500 });
    if (out.length > 16384) {
      const parsed = JSON.parse(out);
      const value = parsed.value;
      if (value && typeof value === "object" && !Array.isArray(value) && typeof value.reason === "string") {
        value.reason = value.reason.slice(0, 8192);
      }
      out = JSON.stringify(parsed);
      if (out.length > 16384) out = JSON.stringify({ ok: false, error: { name: "RangeError", message: "The check result is too large" } });
    }
  } catch (error) {
    let name = "Error";
    let message = "evaluation failed";
    try { name = String((error && error.name) || "Error"); message = String((error && error.message) || error); } catch {}
    out = JSON.stringify({ ok: false, error: { name, message } });
  }
  process.stdout.write(out);
});
`;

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
    const message =
      answer["error"] && typeof answer["error"]["message"] === "string"
        ? answer["error"]["message"]
        : "evaluation failed";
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

/**
 * @description Sandboxed runner of Prompt Studio code evaluators
 * @summary Registered as `harness-code-evaluator-runner`. {@link run} never throws: a check that
 * throws, returns another shape, passes a limit or cannot start its sandbox answers `error` with
 * a reason of at most 4096 bytes. At most `PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE` (default 4)
 * sandbox processes run at once; the rest wait for a slot. `stop()` kills the running sandbox
 * processes when the plugin or the server stops; `activate()` prepares the runner when the
 * plugin registers again.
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

  constructor() {
    super();
  }

  /** Prepare the runner when the plugin registers. */
  activate(): void {
    this.stopped = false;
  }

  /** Kill the running sandbox processes and turn waiting runs away when the plugin stops. */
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
    this.running = 0;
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
    if (this.stopped) {
      this.running = 0;
      return;
    }
    const waiter = this.waiters.shift();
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
   * that cannot start is `error`, with a reason cut to at most 4096 bytes. An input whose JSON
   * text is over 1 MB answers `error` without starting the sandbox.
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

  private execute(payload: string): Promise<CodeEvaluatorOutcome> {
    return new Promise<CodeEvaluatorOutcome>((resolve) => {
      const program = promptStudioCodeSandboxProgram();
      const node = process.execPath;
      const args = [
        "--unshare-all",
        "--die-with-parent",
        "--new-session",
        "--clearenv",
        "--ro-bind", node, "/node",
        "--ro-bind", "/lib", "/lib",
        "--ro-bind", "/lib64", "/lib64",
        "--ro-bind", "/usr/lib", "/usr/lib",
        "--dev", "/dev",
        "--proc", "/proc",
        "/node",
        `--max-old-space-size=${PROMPT_STUDIO_CODE_MEMORY_MB}`,
        "-e", CHILD_BOOTSTRAP,
      ];
      let done = false;
      let stdout = "";
      let stderr = "";
      let child: ChildProcess;
      try {
        child = spawn(program, args, { stdio: ["pipe", "pipe", "pipe"], env: {} });
      } catch (error: unknown) {
        resolve({
          status: "error",
          reason: cutBytes(
            `The code sandbox could not start: ${
              error instanceof Error ? error.message : String(error)
            }`,
            PROMPT_STUDIO_CODE_REASON_BYTES
          ),
        });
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
        finish({
          status: "error",
          reason: cutBytes(
            `The code sandbox could not start: ${error.message}`,
            PROMPT_STUDIO_CODE_REASON_BYTES
          ),
        });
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
            reason: "Code execution exceeded the 64 MB memory limit",
          });
          return;
        }
        if (/heap out of memory|Allocation failed|memory limit/i.test(stderr)) {
          finish({
            status: "error",
            reason: "Code execution exceeded the 64 MB memory limit",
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
