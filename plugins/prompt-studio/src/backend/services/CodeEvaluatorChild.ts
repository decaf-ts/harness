/**
 * @module harness-prompt-studio/backend/services/CodeEvaluatorChild
 * @description Child process of the Prompt Studio code evaluator: one isolated-vm isolate per run
 * @summary Reads `{ code, input }` as JSON from standard input, creates a V8 isolate bounded to
 * 64 MB, passes only a JSON string into it and runs the body of `function evaluate({ output,
 * variables, sent })` under a 2 s timeout. The answer is a JSON string printed on standard
 * output (`{ ok: true, value }` or `{ ok: false, error }`). The isolate is the security boundary:
 * it has its own heap, no host objects, no `process`, `require`, `import`, `fetch` or module
 * loader. Started by `CodeEvaluatorRunner` with an empty environment, `--no-node-snapshot` and,
 * when Node allows it, the permission model with addons for the native isolated-vm binary.
 */
import { createRequire } from "node:module";
import { join } from "node:path";

const WALL_MS = 2000;
/**
 * V8 isolate heap limit. isolated-vm adds a few MB of V8 bookkeeping to the limit, so 60 MB
 * here makes a check's own allocations stop at the 64 MB door 1 allows: a 40 MB typed array
 * fits and a 64 MB one fails.
 */
const MEMORY_MB = 60;
const LIMIT_MB = 64;

/** Script compiled once inside the isolate; it receives the payload only as a JSON string. */
const ISOLATE_SCRIPT = `
(function () {
  var out;
  try {
    var payload = JSON.parse(globalThis.__payload__);
    var evaluate = new Function("__ctx", "const { output, variables, sent } = __ctx;\\n" + payload.code);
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

async function main(): Promise<void> {
  const sandboxDir = process.argv[2];
  if (!sandboxDir) {
    process.stdout.write(answer(new Error("The code sandbox packages are not installed")));
    return;
  }
  const require = createRequire(join(sandboxDir, "package.json"));
  const ivm = require("isolated-vm") as {
    Isolate: new (options: { memoryLimit: number }) => {
      createContext(): Promise<{ global: { set(name: string, value: unknown): Promise<void> } }>;
      compileScript(source: string, options: { filename: string }): Promise<{
        run(context: unknown, options: { timeout: number; promise: boolean }): Promise<unknown>;
      }>;
      dispose(): void;
    };
    ExternalCopy: new (value: unknown) => { copyInto(): unknown };
  };
  let raw = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk: string) => {
    raw += chunk;
    if (raw.length > 4194304) process.exit(3);
  });
  await new Promise<void>((resolve) => process.stdin.on("end", () => resolve()));
  let payload: { code?: unknown; input?: unknown };
  try {
    payload = JSON.parse(raw) as { code?: unknown; input?: unknown };
  } catch {
    process.stdout.write(answer(new Error("The check payload could not be read")));
    return;
  }
  const isolate = new ivm.Isolate({ memoryLimit: MEMORY_MB });
  try {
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
    let out: unknown;
    try {
      out = await script.run(context, { timeout: WALL_MS, promise: false });
    } catch (error) {
      out = answer(error, failure(error));
    }
    process.stdout.write(typeof out === "string" ? out : answer(new Error("The check produced no result")));
  } finally {
    try {
      isolate.dispose();
    } catch {
      // the isolate was already disposed
    }
  }
}

main().catch((error: unknown) => {
  process.stdout.write(answer(error));
});
