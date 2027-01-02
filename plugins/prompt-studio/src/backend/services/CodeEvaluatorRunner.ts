/**
 * @module harness-prompt-studio/backend/services/CodeEvaluatorRunner
 * @description Sandboxed runner of the Prompt Studio code evaluator (door 1 of spec 7)
 * @summary Runs the JavaScript body of `function evaluate({ output, variables, sent })` in a
 * child process confined by Bubblewrap and killed after 2 s wall time. Bubblewrap is the only
 * security boundary: `--unshare-all` gives no network, `--die-with-parent --new-session` kills
 * the child with its parent, `--clearenv` leaves an empty environment, `--chdir /` hides the
 * host working folder, only the Node binary and its libraries are mounted read-only, the root
 * is remounted read-only and /proc and /dev are not mounted, so nothing is writable and no host
 * path is visible. The whole child process is bounded in memory: `prlimit --data` (120 MB,
 * ~50 MB of Node baseline plus the 64 MB a check may allocate) caps all anonymous memory, V8
 * buffers included (the V8 heap is kept at 32 MB with `--max-old-space-size` so a fill aborts
 * quickly); `--jitless` keeps Node's memory map small (about 50 MB instead of 575 MB on Node
 * 24) and `--permission` (no fs read or write, no child process, no worker, no addon) stops a
 * check that escaped the context from touching files or spawning processes. Inside the child the code runs
 * in a fresh `node:vm` context that receives only a JSON copy of the input: the context is NOT a security boundary (code can reach the child's host `process` through a dynamic `import()`
 * rejection) and only keeps `process`, `require`, `import`, `fetch` and host objects out of
 * reach of ordinary code; the Bubblewrap namespaces, the read-only mounts and the Node
 * permission model are the boundary. Limits of door 1: 2 s wall time, 64 MB of memory a check
 * may allocate, 1 MB input, 4 kB reason. A sandbox that cannot start answers `error` and never
 * falls back to running the code in the server process. At most
 * `PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE` (default 4) sandbox processes run at once, also across
 * `stop()` and `activate()`.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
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
/** Memory a code evaluator may allocate, in MB (door 1). */
export const PROMPT_STUDIO_CODE_MEMORY_MB = 64;
/** Largest input JSON text accepted, in bytes (door 1). */
export const PROMPT_STUDIO_CODE_INPUT_BYTES = 1024 * 1024;
/** Longest reason stored on a result, in bytes (door 1). */
export const PROMPT_STUDIO_CODE_REASON_BYTES = 4096;

/**
 * RLIMIT_DATA of the sandbox process, in MB: about the 50 MB Node baseline of a `--jitless`
 * child plus the 64 MB a check may allocate. A 64 MB typed array fails to allocate on Node 22
 * and Node 24; a 60 MB one still fits.
 */
const SANDBOX_DATA_LIMIT_MB = 120;
/** V8 old-space limit of the sandbox child, in MB; keeps an OOM fill aborting in well under 2 s. */
const SANDBOX_HEAP_MB = 32;
/** Host paths of util-linux `prlimit`, mounted read-only into the sandbox. */
const SANDBOX_RLIMIT_CANDIDATES = ["/usr/bin/prlimit", "/bin/prlimit"];
/** Inside the sandbox, the path the `prlimit` binary is mounted at. */
const SANDBOX_RLIMIT_PATH = "/usr/bin/prlimit";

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
 * a reason of at most 4096 bytes. The child runs under `prlimit --data` (120 MB) around
 * Bubblewrap with no writable mount, no network, no environment and the Node permission model;
 * see the module header. At most `PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE` (default 4) sandbox
 * processes run at once, also across `stop()` and `activate()`: each run releases the slot it
 * acquired when it settles. `stop()` kills the running sandbox processes when the plugin or the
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

  constructor() {
    super();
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
   * that cannot start is `error`, with a reason cut to at most 4096 bytes. Memory is bounded in
   * the whole child process (`prlimit --data`), not only in the V8 heap. An input whose JSON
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
      const dataBytes = SANDBOX_DATA_LIMIT_MB * 1024 * 1024;
      const rlimit = SANDBOX_RLIMIT_CANDIDATES.find((path) => existsSync(path));
      if (!rlimit) {
        resolve(
          sandboxStartError(
            `prlimit was not found (${SANDBOX_RLIMIT_CANDIDATES.join(", ")})`
          )
        );
        return;
      }
      const args = [
        "--unshare-all",
        "--die-with-parent",
        "--new-session",
        "--clearenv",
        "--chdir",
        "/",
        "--ro-bind",
        node,
        "/node",
        "--ro-bind",
        "/lib",
        "/lib",
        "--ro-bind",
        "/lib64",
        "/lib64",
        "--ro-bind",
        "/usr/lib",
        "/usr/lib",
        "--ro-bind",
        rlimit,
        SANDBOX_RLIMIT_PATH,
        "--remount-ro",
        "/",
        SANDBOX_RLIMIT_PATH,
        `--data=${dataBytes}`,
        // `--data` does not count kernel socket buffers; few descriptors keep them small.
        "--nofile=64",
        "--",
        "/node",
        "--no-warnings",
        "--jitless",
        "--permission",
        `--max-old-space-size=${SANDBOX_HEAP_MB}`,
        "-e",
        CHILD_BOOTSTRAP,
      ];
      let done = false;
      let stdout = "";
      let stderr = "";
      let child: ChildProcess;
      try {
        child = spawn(program, args, {
          stdio: ["pipe", "pipe", "pipe"],
          env: {},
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
        if (
          (status === 126 || status === 127) &&
          /failed to execute|cannot execute|no such file/i.test(stderr)
        ) {
          finish(
            sandboxStartError(
              `${stderr.trim().split("\n")[0] || `exit code ${String(status)}`}`
            )
          );
          return;
        }
        if (signal) {
          finish({
            status: "error",
            reason: "Code execution exceeded the 64 MB memory limit",
          });
          return;
        }
        if (/heap out of memory|Allocation failed|memory limit|out of memory/i.test(stderr)) {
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
