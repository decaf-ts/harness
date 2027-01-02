/**
 * @module harness-prompt-studio/backend/services/CodeEvaluatorChild
 * @description Child process of the Prompt Studio code evaluator: one isolated-vm isolate per run
 * @summary Plain JavaScript in a `.ts` file (no type syntax) so the runner can mount it as
 * `.mjs` inside Bubblewrap and run it under `--jitless`, where Node's TypeScript stripping is
 * unavailable. Reads one JSON line (`{ code, input }`) from standard input, prepares a V8 isolate
 * with a 60 MB heap limit and compiles the check inside it, prints the readiness marker, waits
 * for the go line, then passes only a JSON string into the isolate and runs the body of
 * `function evaluate({ output, variables, sent })` under a 2 s timeout. The answer is a JSON
 * string printed on standard output (`{ ok: true, value }` or `{ ok: false, error }`) carrying
 * the host-side memory measurement (`memory: { baselineBytes, peakBytes }`:
 * `process.resourceUsage().maxRSS` read just before and after the run, measured by host code the
 * isolate cannot reach and without reading `/proc`, which is not mounted inside Bubblewrap; the
 * runner rejects a difference over 64 MB and, on Linux, also reads this process's high-water
 * resident memory (`VmHWM` in `/proc/<pid>/status`) while the process waits for standard input to
 * end after printing its answer). The
 * isolate is the security boundary for user code: it has its own
 * heap, no host objects, no `process`, `require`, `import`, `fetch` or module loader. The isolate
 * heap limit bounds the JavaScript heap and typed-array allocations; resizable `ArrayBuffer` and
 * growable `SharedArrayBuffer` backing stores are not counted by it and are bounded by the memory
 * actually used (resident pages) instead, which is what the host checks measure: reserved
 * untouched pages cost no RAM and are not counted. The runner may wrap this child in Bubblewrap
 * on Linux and under `prlimit`, and watches its resident memory from the parent. Started with an
 * empty environment, `--no-warnings`, `--no-node-snapshot`, `--jitless` and, when Node allows it,
 * the permission model with addons for the native isolated-vm binary.
 */
import { createRequire } from "node:module";
import { join } from "node:path";

const WALL_MS = 2000;
/**
 * V8 isolate heap limit. isolated-vm adds a few MB of V8 bookkeeping to the limit, so 60 MB
 * here makes a check's own JavaScript heap and typed-array allocations stop at the 64 MB door 1
 * allows: a 40 MB typed array fits and a 64 MB one fails. Resizable/growable buffer backing
 * stores are not counted by this isolate limit; WebAssembly memory is removed by `--jitless`.
 * The budget is on memory actually used: after the check the host reads the process peak resident
 * memory (the parent's `VmHWM` from `/proc` on Linux while this process waits for standard input
 * to end, else this process's own `maxRSS` readings before and after) and the runner rejects
 * growth past 64 MB over the pre-run baseline, in addition to `prlimit --data` and the parent's
 * resident-memory watchdog. Reserved untouched pages cost no RAM and are not counted.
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

/** Peak resident memory of this process in bytes (`maxRSS` is kilobytes except on macOS). */
function peakResidentBytes(): number {
  const raw = process.resourceUsage().maxRSS;
  return process.platform === "darwin" ? raw : raw * 1024;
}

/** Adds the host-measured baseline and peak memory to an answer envelope after the run. */
function withMemory(
  text: string,
  memory: { baselineBytes: number; peakBytes: number }
): string {
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      (parsed as Record<string, unknown>)["memory"] = memory;
      return JSON.stringify(parsed);
    }
  } catch {
    // not our JSON envelope; keep the text
  }
  return text;
}

/**
 * Prints the answer line and waits for the runner to close standard input: the runner reads
 * this process's peak resident memory from `/proc` while the isolate and its allocations are
 * still alive, then ends standard input and the child exits.
 */
function emit(text: string): void {
  const leave = () => process.exit(0);
  process.stdout.write(`${text}\n`, () => {
    if (process.stdin.readableEnded) {
      leave();
      return;
    }
    process.stdin.resume();
    process.stdin.once("end", leave);
    process.stdin.once("close", leave);
  });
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
  // The child's own getrusage high-water readings bracket the check; the runner uses this pair
  // where the host cannot read VmHWM from `/proc` (non-Linux).
  const baselineBytes = peakResidentBytes();
  let out: unknown;
  try {
    out = await script.run(context, { timeout: WALL_MS, promise: false });
  } catch (error) {
    out = answer(error, failure(error));
  }
  // Measured in host code after the check; user code inside the isolate cannot reach process or
  // this value. `resourceUsage` uses getrusage, so it works without `/proc`.
  const memory = { baselineBytes, peakBytes: peakResidentBytes() };
  const text = typeof out === "string" ? out : answer(new Error("The check produced no result"));
  // The child ends right after the answer; disposing the isolate after an OOM fill can crash
  // Node 22 with SIGSEGV, so the process exit releases it instead.
  emit(withMemory(text, memory));
}

main().catch((error: unknown) => {
  emit(answer(error));
});
