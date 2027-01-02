/**
 * @module harness-prompt-studio/backend/services/CodeEvaluatorChild
 * @description Child process of the Prompt Studio code evaluator: one isolated-vm isolate per run
 * @summary Plain JavaScript in a `.ts` file (no type syntax) so the runner can mount it as
 * `.mjs` inside Bubblewrap and run it under `--jitless`, where Node's TypeScript stripping is
 * unavailable. Reads one JSON line (`{ code, input }`) from standard input, prints the readiness
 * marker, waits for the go line, then creates a V8 isolate bounded to 64 MB, passes only a JSON
 * string into it and runs the body of `function evaluate({ output, variables, sent })` under a
 * 2 s timeout. The answer is a JSON string printed on standard output (`{ ok: true, value }` or
 * `{ ok: false, error }`). The isolate is the security boundary for user code: it has its own
 * heap, no host objects, no `process`, `require`, `import`, `fetch` or module loader. The runner
 * may wrap this child in Bubblewrap on Linux and under `prlimit`, and watches its resident
 * memory from the parent. Started with an empty environment, `--no-warnings`,
 * `--no-node-snapshot`, `--jitless` and, when Node allows it, the permission model with addons
 * for the native isolated-vm binary.
 */
import { createRequire } from "node:module";
import { join } from "node:path";

const WALL_MS = 2000;
/**
 * V8 isolate heap limit. isolated-vm adds a few MB of V8 bookkeeping to the limit, so 60 MB
 * here makes a check's own allocations stop at the 64 MB door 1 allows: a 40 MB typed array
 * fits and a 64 MB one fails. Resizable/growable buffers and WebAssembly memory are not counted by
 * this isolate limit; `--jitless` removes WebAssembly and `prlimit --data` plus the runner's RSS
 * watchdog bound the whole process.
 */
const MEMORY_MB = 60;
const LIMIT_MB = 64;

/** Line printed once the isolate is prepared; the runner answers with the go line. */
const CODE_EVALUATOR_READY = "__PS_CODE_READY__";

/** Script compiled once inside the isolate; it receives the payload only as a JSON string. */
const ISOLATE_SCRIPT = `
(function () {
  var out;
  try {
    var payload = JSON.parse(globalThis.__payload__);
    var evaluate = eval("(function evaluate({ output, variables, sent }) {\\n" + payload.code + "\\n})");
    var value = evaluate(payload.input);
    out = JSON.stringify({ ok: true, value: value });
    if (out.length > 16384) {
      var parsed = JSON.parse(out);
      if (parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value) && typeof parsed.value.reason === "string") {
        parsed.value.reason = parsed.value.reason.slice(0, 8192);
      }
      out = JSON.stringify(parsed);
      if (out.length > 16384) out = JSON.stringify({ ok: false, error: { name: "RangeError", message: "The check result is too large" } });
    }
  } catch (error) {
    var name = "Error";
    var message = "evaluation failed";
    try { name = String((error && error.name) || "Error"); message = String((error && error.message) || error); } catch (e) {}
    out = JSON.stringify({ ok: false, error: { name: name, message: message } });
  }
  return out;
})()
`;

function answer(error: unknown, message?: string): string {
  const name = error instanceof Error ? error.name : "Error";
  const text = message ?? (error instanceof Error ? error.message : String(error));
  return JSON.stringify({ ok: false, error: { name, message: text } });
}

function failure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/timed out|timeout/i.test(message)) {
    return `Code execution timed out after ${WALL_MS} ms`;
  }
  if (/memory limit|out of memory|heap/i.test(message)) {
    return `Code execution exceeded the ${LIMIT_MB} MB memory limit`;
  }
  return message || "evaluation failed";
}

/** Prints the answer and ends the child once the output is flushed. */
function emit(text: string): void {
  try {
    process.stdin.destroy();
  } catch {
    // stdin was already closed
  }
  process.stdout.write(text, () => process.exit(0));
}

/** Reads the first JSON line from standard input. */
function readPayloadLine(): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let raw = "";
    const onData = (chunk: string) => {
      const newline = chunk.indexOf("\n");
      if (newline >= 0) {
        raw += chunk.slice(0, newline);
        process.stdin.off("data", onData);
        process.stdin.off("end", onEnd);
        resolve(raw);
        return;
      }
      raw += chunk;
      if (raw.length > 4194304) reject(new Error("The check payload is too large"));
    };
    const onEnd = () => reject(new Error("The check payload could not be read"));
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", onData);
    process.stdin.on("end", onEnd);
  });
}

/** Waits for the go line from the runner, sent only after it measured the baseline memory. */
function waitGo(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const onData = () => {
      process.stdin.off("data", onData);
      process.stdin.off("end", onGoEnd);
      resolve();
    };
    const onGoEnd = () => reject(new Error("The code sandbox stopped before the run started"));
    process.stdin.on("data", onData);
    process.stdin.on("end", onGoEnd);
  });
}

async function main(): Promise<void> {
  const sandboxDir = process.argv[2];
  let raw: string;
  try {
    raw = await readPayloadLine();
  } catch {
    process.stdout.write(answer(new Error("The check payload could not be read")));
    return;
  }
  if (!sandboxDir) {
    emit(answer(new Error("The code sandbox packages are not installed")));
    return;
  }
  const load = createRequire(join(sandboxDir, "package.json"));
  // isolated-vm is installed by the plugin into the harness home, not a dependency of the
  // packed server: loaded through createRequire so it is not a static import of the pack.
  const ivm = load("isolated-vm") as {
    Isolate: new (options: { memoryLimit: number }) => {
      createContext(): Promise<{ global: { set(name: string, value: unknown): Promise<void> } }>;
      compileScript(source: string, options: { filename: string }): Promise<{
        run(context: unknown, options: { timeout: number; promise: boolean }): Promise<unknown>;
      }>;
    };
    ExternalCopy: new (value: unknown) => { copyInto(): unknown };
  };
  let payload: { code?: unknown; input?: unknown };
  try {
    payload = JSON.parse(raw);
  } catch {
    emit(answer(new Error("The check payload could not be read")));
    return;
  }
  const isolate = new ivm.Isolate({ memoryLimit: MEMORY_MB });
  const context = await isolate.createContext();
  const payloadJson = JSON.stringify({
    code: String(payload.code ?? ""),
    input: payload.input ?? {},
  });
  await context.global.set(
    "__payload__",
    new ivm.ExternalCopy(payloadJson).copyInto()
  );
  const script = await isolate.compileScript(ISOLATE_SCRIPT, { filename: "evaluate.js" });
  process.stdout.write(`${CODE_EVALUATOR_READY}\n`);
  await waitGo();
  let out: unknown;
  try {
    out = await script.run(context, { timeout: WALL_MS, promise: false });
  } catch (error) {
    out = answer(error, failure(error));
  }
  // The child ends right after the answer; disposing the isolate after an OOM fill can crash
  // Node 22 with SIGSEGV, so the process exit releases it instead.
  emit(typeof out === "string" ? out : answer(new Error("The check produced no result")));
}

main().catch((error: unknown) => {
  emit(answer(error));
});
