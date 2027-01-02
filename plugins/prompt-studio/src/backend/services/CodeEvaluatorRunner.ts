/**
 * @module harness-prompt-studio/backend/services/CodeEvaluatorRunner
 * @description Sandboxed runner of the Prompt Studio code evaluator (door 1 of spec 7)
 * @summary Runs the JavaScript body of `function evaluate({ output, variables, sent })` in a
 * separate child process that calls `isolated-vm` directly. The child has an empty environment,
 * `--no-warnings`, `--no-node-snapshot`, `--jitless` and, on Node versions that have it,
 * `--permission --allow-addons --allow-fs-read=<real sandbox folder>` (plus
 * `--allow-fs-read=/etc/alpine-release` on Linux, the probe of `node-gyp-build`). The child holds
 * one V8 isolate per run: the isolate is the security boundary for user code, with its own heap
 * and no host objects, no `process`, `require`, `import`, `fetch`, module loader or file system.
 * Only a JSON string is passed into the isolate (never an ivm Reference or other host object) and
 * the answer comes back as a JSON string. The isolate heap limit (60 MB) bounds the JavaScript
 * heap and typed-array allocations so user allocations stop at 64 MB; resizable `ArrayBuffer`
 * and growable `SharedArrayBuffer` backing stores are not counted by it and are bounded by the
 * memory actually used (resident), enforced by the host checks below. Each script runs with a
 * 2 s timeout; the parent kills the child after 2 s wall time. On Linux the child runs inside Bubblewrap when the program is
 * available: read-only mounts of Node, its libraries and the sandbox package folder, a
 * PID/IPC/UTS/cgroup/user namespace view and a network namespace (`--unshare-net`),
 * with `prlimit --data=120 MB --nofile=64` and an unprivileged user namespace. When the network
 * namespace set-up fails (the packaged deb rule needs `capability net_admin` for it), the runner
 * retries Bubblewrap without the network namespace and reports `networkIsolated: false`; a
 * failed network cut is tried again after `activate()`. Where
 * Bubblewrap is not available or cannot start (other platforms, or a failed start), the child
 * runs as isolated-vm alone through `prlimit` on Linux. In every path the parent watches the
 * child's resident memory (baseline captured after readiness, before the code starts) and kills
 * it past the 64 MB budget a check may allocate; when that probe fails the run answers `error`
 * instead of running without the parent's bound. After printing its answer the child waits for
 * standard input to end, so on Linux the parent reads its high-water resident memory (`VmHWM` in
 * `/proc/<pid>/status`) before letting it exit and answers `error` when that peak exceeds the
 * pre-run baseline by more than the 64 MB budget, independent of watchdog sampling; where the
 * host cannot read `VmHWM` the child's own `process.resourceUsage().maxRSS` readings before and
 * after the check are compared the same way. Resizable `ArrayBuffer` and growable
 * `SharedArrayBuffer` pages the isolate limit does not count are caught this way; reserved
 * untouched pages cost no RAM and are not counted.
 * `isolation()` reports only what a run proved: before the first run it answers
 * `{ bwrap: false, networkIsolated: false }`. Limits of door 1: 2 s wall time, 64 MB of memory
 * a check may allocate, 1 MB input, 4 kB reason. The `isolated-vm@6.2.0` and
 * `node-gyp-build@4.8.4` tarballs are installed into `externals` by the host installer when the
 * plugin is turned on and never while it is off. While the install is not ready or after it
 * failed, `run` answers `error` with a clear reason and never falls back to running the code in
 * the server process or in `node:vm`. Platforms without a prebuilt binary never start an install
 * and never retry one on every run; a failed install retries only on plugin activation. At most
 * `PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE` (default 4) sandbox processes run at once, also across
 * `stop()` and `activate()`.
 */
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { basename, delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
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
import type { PromptStudioCodeSandboxView } from "../../shared/contracts.js";
import type { PromptStudioInstaller, PromptStudioInstallState } from "../install/installer.js";
import {
  CODE_SANDBOX_FOLDER,
  CODE_SANDBOX_PLAN_ID,
  codeSandboxPlan,
  codeSandboxPlatformSupported,
} from "../install/plans.js";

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
 * and Node 24; a 40 MB one still fits.
 */
const SANDBOX_DATA_LIMIT_MB = 120;
/** Host paths of util-linux `prlimit`. */
const SANDBOX_RLIMIT_CANDIDATES = ["/usr/bin/prlimit", "/bin/prlimit"];
/** Inside Bubblewrap, the path the `prlimit` binary is mounted at. */
const SANDBOX_RLIMIT_PATH = "/usr/bin/prlimit";
/** Bubblewrap namespaces, network included (attempt 1). */
const BWRAP_NETWORK_FLAGS = [
  "--unshare-net",
  "--unshare-user",
  "--unshare-pid",
  "--unshare-ipc",
  "--unshare-uts",
  "--unshare-cgroup",
];
/** Bubblewrap namespaces without the network namespace (fallback when the cut fails). */
const BWRAP_NO_NETWORK_FLAGS = [
  "--unshare-user",
  "--unshare-pid",
  "--unshare-ipc",
  "--unshare-uts",
  "--unshare-cgroup",
];
/** Libraries the Node child needs mounted read-only inside Bubblewrap. */
const BWRAP_LIBRARY_PATHS = ["/lib", "/lib64", "/usr/lib"];
/** stdout line the child prints once the isolate is prepared; the go line starts the check. */
const CODE_EVALUATOR_READY = "__PS_CODE_READY__\n";
/** How often the parent checks the child's resident memory while the check runs. */
const WATCHDOG_INTERVAL_MS = 20;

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

type SandboxAttempt =
  | { kind: "bwrap"; network: boolean; program: string }
  | { kind: "direct" };

type AttemptResult =
  | { outcome: CodeEvaluatorOutcome }
  | { startFailure: string };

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

/**
 * Turn the child's answer into the runner outcome of door 1. `host` carries the parent's
 * reading of the child's high-water resident memory (`VmHWM`) and the pre-run baseline, when the
 * host can read it.
 */
function classifyResult(
  parsed: unknown,
  host: { baselineBytes?: number; peakBytes?: number } = {}
): CodeEvaluatorOutcome {
  if (!parsed || typeof parsed !== "object") {
    return { status: "error", reason: "The check produced no result" };
  }
  const answer = parsed as Record<string, any>;
  const memory = answer["memory"];
  const childMeasured =
    !!memory &&
    typeof memory === "object" &&
    typeof memory["baselineBytes"] === "number" &&
    typeof memory["peakBytes"] === "number";
  const hostMeasured =
    typeof host.baselineBytes === "number" && typeof host.peakBytes === "number";
  const budget = PROMPT_STUDIO_CODE_MEMORY_MB * 1024 * 1024;
  const growth = hostMeasured
    ? host.peakBytes! - host.baselineBytes!
    : childMeasured
      ? memory["peakBytes"] - memory["baselineBytes"]
      : undefined;
  if (growth !== undefined && growth > budget) {
    return {
      status: "error",
      reason: `Code execution exceeded the ${PROMPT_STUDIO_CODE_MEMORY_MB} MB memory limit`,
    };
  }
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
  if (growth === undefined) {
    return {
      status: "error",
      reason: "The code sandbox could not measure its memory",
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

/** Cached source of the child; a `.ts` source is stripped of types once in the parent. */
let cachedChildSource: string | undefined;
function childScriptSource(): string {
  if (cachedChildSource !== undefined) return cachedChildSource;
  const path = childScriptPath();
  const raw = readFileSync(path, "utf8");
  cachedChildSource = path.endsWith(".ts")
    ? stripTypeScriptTypes(raw, { mode: "strip", sourceUrl: basename(path) })
    : raw;
  return cachedChildSource;
}

/** Real path of a filesystem entry, or the text itself when it cannot be resolved. */
function realPath(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/** Whether an executable name or absolute path resolves to an existing file. */
function programAvailable(program: string): boolean {
  const value = program.trim();
  if (!value) return false;
  if (value.includes("/") || value.includes("\\")) return existsSync(value);
  const path = process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin";
  for (const entry of path.split(delimiter)) {
    if (entry && existsSync(join(entry, value))) return true;
  }
  return false;
}

/** Child pids of one Linux process, an empty list when it cannot be read. */
function linuxChildren(pid: number): number[] {
  try {
    const raw = readFileSync(`/proc/${pid}/task/${pid}/children`, "utf8").trim();
    return raw
      .split(/\s+/)
      .filter((entry) => /^\d+$/.test(entry))
      .map(Number);
  } catch {
    return [];
  }
}

/** Arguments of a Linux process (`/proc/<pid>/cmdline`), `undefined` when it is gone. */
function linuxCmdline(pid: number): string[] | undefined {
  try {
    return readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").filter(Boolean);
  } catch {
    return undefined;
  }
}

/** Whether an argv belongs to the Node sandbox child (directly or mounted as `/node`). */
function isSandboxNode(argv: string[] | undefined): boolean {
  if (!argv || !argv.length) return false;
  const first = argv[0];
  return first === "/node" || /(^|[\\/])node(\.exe)?$/i.test(basename(first));
}

/**
 * Host pid of the Node process under `rootPid`: the pid itself when spawned directly, or the
 * descendant running the child script inside Bubblewrap.
 */
function sandboxProcessPid(rootPid: number | undefined): number | undefined {
  if (!rootPid) return undefined;
  if (process.platform !== "linux") return rootPid;
  const queue: number[] = [rootPid];
  const seen = new Set<number>();
  while (queue.length) {
    const pid = queue.shift()!;
    if (seen.has(pid)) continue;
    seen.add(pid);
    if (isSandboxNode(linuxCmdline(pid))) return pid;
    for (const child of linuxChildren(pid)) queue.push(child);
  }
  return undefined;
}

/** Whether a process ended (gone or zombie), used to tell an ended child from a probe failure. */
function processEnded(pid: number): boolean {
  if (!pid) return true;
  if (process.platform === "linux") {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
      const close = stat.lastIndexOf(")");
      const state = close >= 0 ? stat.slice(close + 2, close + 3) : "";
      return state === "Z" || state === "X";
    } catch (error: unknown) {
      return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
    }
  }
  try {
    process.kill(pid, 0);
    return false;
  } catch (error: unknown) {
    return (error as NodeJS.ErrnoException | undefined)?.code === "ESRCH";
  }
}

/** Resident memory (RSS) of one process in bytes, `undefined` when it cannot be read. */
function readResidentBytes(pid: number): Promise<number | undefined> {
  if (process.platform === "linux") {
    try {
      const status = readFileSync(`/proc/${pid}/status`, "utf8");
      const match = /^VmRSS:\s+(\d+)/m.exec(status);
      return Promise.resolve(match ? Number(match[1]) * 1024 : undefined);
    } catch {
      return Promise.resolve(undefined);
    }
  }
  const command = process.platform === "win32" ? "powershell" : "ps";
  const args =
    process.platform === "win32"
      ? ["-NoProfile", "-Command", `(Get-Process -Id ${pid}).WorkingSet64`]
      : ["-o", "rss=", "-p", String(pid)];
  return new Promise((resolve) => {
    execFile(command, args, { timeout: 1000, env: {} }, (error, stdout) => {
      if (error) {
        resolve(undefined);
        return;
      }
      const value = Number(String(stdout).trim());
      if (!Number.isFinite(value) || value <= 0) {
        resolve(undefined);
        return;
      }
      resolve(process.platform === "win32" ? value : value * 1024);
    });
  });
}

/** High-water resident memory (VmHWM) of one Linux process in bytes, `undefined` elsewhere. */
function readPeakResidentBytes(pid: number): Promise<number | undefined> {
  if (process.platform !== "linux") return Promise.resolve(undefined);
  try {
    const status = readFileSync(`/proc/${pid}/status`, "utf8");
    const match = /^VmHWM:\s+(\d+)/m.exec(status);
    return Promise.resolve(match ? Number(match[1]) * 1024 : undefined);
  } catch {
    return Promise.resolve(undefined);
  }
}

/**
 * @description Sandboxed runner of Prompt Studio code evaluators
 * @summary Registered as `harness-code-evaluator-runner`. {@link run} never throws: a check
 * that throws, returns another shape, passes a limit or cannot start its sandbox answers
 * `error` with a reason of at most 4096 bytes. The sandbox packages are installed by the host
 * installer when {@link attach} registers the pinned plan; while they are not ready or after a
 * failed install, runs answer `error` and never fall back to `node:vm` or the server process.
 * A failed install is not retried by a run; `activate()` (the plugin turning on) is the one retry.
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
  private readonly childNodePids = new Map<ChildProcess, number>();
  private readonly waiters: Array<(started: boolean) => void> = [];
  /** Bubblewrap programs observed failing the network namespace set-up. */
  private readonly networkCutUnsupported = new Set<string>();
  private running = 0;
  private stopped = false;
  private installer?: PromptStudioInstaller;
  private lastIsolation?: PromptStudioCodeSandboxView;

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

  /**
   * @description How the runner confines a code check on this server
   * @return {PromptStudioCodeSandboxView} whether Bubblewrap ran the child and whether the child
   * had its own network namespace, as proven by the last run; before the first run nothing is
   * proven yet and it answers `{ bwrap: false, networkIsolated: false }`.
   */
  isolation(): PromptStudioCodeSandboxView {
    if (!this.platformSupported()) return { bwrap: false, networkIsolated: false };
    if (this.lastIsolation) return { ...this.lastIsolation };
    return { bwrap: false, networkIsolated: false };
  }

  /** Whether this platform has a prebuilt isolated-vm binary. */
  protected platformSupported(): boolean {
    return codeSandboxPlatformSupported();
  }

  /** Sandbox program (Bubblewrap) configured for this server. */
  protected sandboxProgram(): string {
    return promptStudioCodeSandboxProgram();
  }

  /** Host `prlimit` binary, when present on Linux. */
  protected prlimitPath(): string | undefined {
    if (process.platform !== "linux") return undefined;
    return SANDBOX_RLIMIT_CANDIDATES.find((path) => existsSync(path));
  }

  /** Host pid of the Node sandbox process under `rootPid` (test seam). */
  protected sandboxPid(rootPid: number | undefined): number | undefined {
    return sandboxProcessPid(rootPid);
  }

  /** Resident memory (RSS) of one process in bytes (test seam). */
  protected residentBytes(pid: number): Promise<number | undefined> {
    return readResidentBytes(pid);
  }

  /** Peak resident memory (VmHWM) of one Linux process in bytes (test seam). */
  protected peakResidentBytes(pid: number): Promise<number | undefined> {
    return readPeakResidentBytes(pid);
  }

  private isLinux(): boolean {
    return process.platform === "linux";
  }

  private async ensureInstalled(installer: PromptStudioInstaller): Promise<void> {
    if (!this.platformSupported()) return;
    try {
      const state = await installer.state(CODE_SANDBOX_PLAN_ID);
      if (
        state.state === "ready" ||
        ["downloading", "verifying", "extracting", "authorizing", "installing"].includes(
          state.state
        )
      ) {
        return;
      }
      installer.start(CODE_SANDBOX_PLAN_ID);
    } catch {
      // the plan was removed before its state could be read
    }
  }

  /** Prepare the runner when the plugin registers; retries a failed install once. */
  activate(): void {
    this.stopped = false;
    // A failed network cut is retried after the plugin is re-activated, so a transient start
    // failure or a host fix does not leave every later run without the network namespace.
    this.networkCutUnsupported.clear();
    if (this.installer) void this.ensureInstalled(this.installer);
  }

  /**
   * Kill the running sandbox processes and turn waiting runs away when the plugin stops. The
   * slot counter is not reset: every killed run releases its own slot when it settles, so a
   * burst right after `activate()` never exceeds the bound.
   */
  stop(): void {
    this.stopped = true;
    for (const child of this.active) {
      this.killChild(child);
    }
    this.active.clear();
    this.childNodePids.clear();
    while (this.waiters.length) {
      const waiter = this.waiters.shift()!;
      waiter(false);
    }
  }

  private killChild(child: ChildProcess): void {
    const nodePid = this.childNodePids.get(child);
    if (nodePid !== undefined) {
      try {
        process.kill(nodePid, "SIGKILL");
      } catch {
        // the child already ended
      }
    }
    try {
      child.kill("SIGKILL");
    } catch {
      // the child already ended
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
   * the whole child process (`prlimit --data` on Linux, the resident-memory watchdog and the
   * child's host-measured peak growth after the run), not only in the isolate. An input whose
   * JSON text is over 1 MB answers `error` without starting
   * the sandbox. While the sandbox is not installed or its install failed the answer is `error`
   * with the reason; the code never runs in the server process.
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
    if (!this.platformSupported()) {
      return cutBytes(
        `The code sandbox is not available on this platform (${process.platform}-${process.arch})`,
        PROMPT_STUDIO_CODE_REASON_BYTES
      );
    }
    const installer = this.installer;
    if (!installer) return "The code sandbox installer is not available";
    let state: PromptStudioInstallState;
    try {
      state = await installer.state(CODE_SANDBOX_PLAN_ID);
    } catch {
      return "The code sandbox is not installed";
    }
    if (state.state === "ready") return undefined;
    if (state.state === "failed") {
      return cutBytes(
        `The code sandbox install failed (${state.code ?? "failed"})`,
        PROMPT_STUDIO_CODE_REASON_BYTES
      );
    }
    if (state.state === "absent") return "The code sandbox is not installed yet";
    return `The code sandbox is not installed yet (${state.state})`;
  }

  /** Attempt sequence for one run: Bubblewrap with network cut, without it, then isolated-vm alone. */
  private attempts(): SandboxAttempt[] {
    const list: SandboxAttempt[] = [];
    if (this.isLinux()) {
      const program = this.sandboxProgram();
      if (programAvailable(program)) {
        if (!this.networkCutUnsupported.has(program)) {
          list.push({ kind: "bwrap", network: true, program });
        }
        list.push({ kind: "bwrap", network: false, program });
      }
    }
    list.push({ kind: "direct" });
    return list;
  }

  private async execute(payload: string): Promise<CodeEvaluatorOutcome> {
    const installer = this.installer;
    if (!installer) {
      return {
        status: "error",
        reason: "The code sandbox installer is not available",
      };
    }
    const sandboxDir = realPath(installer.path(CODE_SANDBOX_FOLDER));
    const attempts = this.attempts();
    let networkCutFailed = false;
    let lastStartFailure = "";
    for (const attempt of attempts) {
      const result = await this.runAttempt(attempt, payload, sandboxDir);
      if ("startFailure" in result) {
        lastStartFailure = result.startFailure;
        if (attempt.kind === "bwrap" && attempt.network) networkCutFailed = true;
        continue;
      }
      if (attempt.kind === "bwrap") {
        this.lastIsolation = { bwrap: true, networkIsolated: attempt.network };
        if (!attempt.network && networkCutFailed) {
          this.networkCutUnsupported.add(attempt.program);
        }
      } else {
        this.lastIsolation = { bwrap: false, networkIsolated: false };
      }
      return result.outcome;
    }
    return {
      status: "error",
      reason: cutBytes(
        `The code sandbox could not start: ${lastStartFailure || "no sandbox attempt started"}`,
        PROMPT_STUDIO_CODE_REASON_BYTES
      ),
    };
  }

  /** Node flags and script arguments of the isolated-vm child; the sandbox folder is real. */
  private nodeArgs(sandboxDir: string, scriptArgs: string[]): string[] {
    return [
      "--no-warnings",
      "--no-node-snapshot",
      "--jitless",
      "--permission",
      "--allow-addons",
      `--allow-fs-read=${sandboxDir}`,
      ...(this.isLinux() ? ["--allow-fs-read=/etc/alpine-release"] : []),
      ...scriptArgs,
    ];
  }

  /**
   * Script arguments of the child: the child source runs inline (`--input-type=module -e`), so
   * no script file needs a mount; a `.ts` source is stripped of types in the parent before spawn
   * because the child runs under `--jitless`, where Node's TypeScript stripping has no WebAssembly.
   */
  private childScriptArgs(sandboxDir: string): string[] {
    return [
      "--input-type=module",
      "-e",
      childScriptSource(),
      "--",
      "child",
      sandboxDir,
    ];
  }

  /** Command, arguments and working folder of one sandbox attempt. */
  private attemptCommand(
    attempt: SandboxAttempt,
    sandboxDir: string
  ): { command: string; args: string[]; cwd?: string; program?: string } {
    const rlimit = this.prlimitPath();
    if (attempt.kind === "direct") {
      const nodeArgs = this.nodeArgs(sandboxDir, this.childScriptArgs(sandboxDir));
      return rlimit
        ? {
            command: rlimit,
            args: [
              `--data=${SANDBOX_DATA_LIMIT_MB * 1024 * 1024}`,
              "--nofile=64",
              "--",
              process.execPath,
              ...nodeArgs,
            ],
            cwd: sandboxDir,
          }
        : { command: process.execPath, args: nodeArgs, cwd: sandboxDir };
    }
    const node = realPath(process.execPath);
    const args = [
      ...(attempt.network ? BWRAP_NETWORK_FLAGS : BWRAP_NO_NETWORK_FLAGS),
      "--die-with-parent",
      "--new-session",
      "--clearenv",
      "--chdir",
      "/",
      "--ro-bind",
      node,
      "/node",
      ...BWRAP_LIBRARY_PATHS.filter((path) => existsSync(path)).flatMap((path) => [
        "--ro-bind",
        path,
        path,
      ]),
      "--ro-bind",
      sandboxDir,
      sandboxDir,
      ...(existsSync("/etc/alpine-release")
        ? ["--ro-bind", "/etc/alpine-release", "/etc/alpine-release"]
        : []),
      ...(rlimit ? ["--ro-bind", rlimit, SANDBOX_RLIMIT_PATH] : []),
      "--remount-ro",
      "/",
      ...(rlimit
        ? [
            SANDBOX_RLIMIT_PATH,
            `--data=${SANDBOX_DATA_LIMIT_MB * 1024 * 1024}`,
            "--nofile=64",
            "--",
          ]
        : []),
      "/node",
      ...this.nodeArgs(sandboxDir, this.childScriptArgs(sandboxDir)),
    ];
    return { command: attempt.program, args, program: attempt.program };
  }

  private runAttempt(
    attempt: SandboxAttempt,
    payload: string,
    sandboxDir: string
  ): Promise<AttemptResult> {
    return new Promise<AttemptResult>((resolve) => {
      let command: string;
      let args: string[];
      let cwd: string | undefined;
      try {
        const built = this.attemptCommand(attempt, sandboxDir);
        command = built.command;
        args = built.args;
        cwd = built.cwd;
      } catch (error: unknown) {
        resolve({
          startFailure: error instanceof Error ? error.message : String(error),
        });
        return;
      }
      let done = false;
      let stdout = "";
      let stderr = "";
      let ready = false;
      let baseline: number | undefined;
      let nodePid: number | undefined;
      let answerText: string | undefined;
      let hostPeakBytes: number | undefined;
      let answerHandled = false;
      let watchdog: ReturnType<typeof setInterval> | undefined;
      let polling = false;
      let probeFailures = 0;
      let child: ChildProcess;
      try {
        child = spawn(command, args, {
          stdio: ["pipe", "pipe", "pipe"],
          env: {},
          ...(cwd ? { cwd } : {}),
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        if (attempt.kind === "bwrap") resolve({ startFailure: message });
        else resolve({ outcome: sandboxStartError(error) });
        return;
      }
      this.active.add(child);
      const clearWatchdog = () => {
        if (watchdog) clearInterval(watchdog);
        watchdog = undefined;
      };
      const finish = (result: AttemptResult): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        clearWatchdog();
        this.active.delete(child);
        this.childNodePids.delete(child);
        try {
          child.stdin?.end();
        } catch {
          // stdin was already closed
        }
        resolve(result);
      };
      const finishOutcome = (outcome: CodeEvaluatorOutcome): void => {
        finish({ outcome });
      };
      const failStart = (message: string): void => {
        if (attempt.kind === "bwrap") finish({ startFailure: message });
        else {
          finishOutcome({
            status: "error",
            reason: cutBytes(
              `The code sandbox could not start: ${message}`,
              PROMPT_STUDIO_CODE_REASON_BYTES
            ),
          });
        }
      };
      const timer = setTimeout(() => {
        this.killChild(child);
        finishOutcome({
          status: "error",
          reason: `Code execution timed out after ${PROMPT_STUDIO_CODE_WALL_MS} ms`,
        });
      }, PROMPT_STUDIO_CODE_WALL_MS);

      const failProbe = (): void => {
        if (done) return;
        this.killChild(child);
        finishOutcome({
          status: "error",
          reason: "The code sandbox could not measure its memory",
        });
      };

      const tick = async (): Promise<void> => {
        if (done || polling) return;
        polling = true;
        try {
          nodePid = nodePid ?? this.sandboxPid(child.pid);
          if (nodePid !== undefined) this.childNodePids.set(child, nodePid);
          if (nodePid === undefined) {
            if (
              child.exitCode !== null ||
              child.signalCode !== null ||
              (child.pid !== undefined && processEnded(child.pid))
            ) {
              return;
            }
            probeFailures += 1;
            if (probeFailures >= 3) failProbe();
            return;
          }
          const rss = await this.residentBytes(nodePid);
          if (done) return;
          if (rss === undefined) {
            // An ended child answers through its close event; a live child whose RSS cannot be
            // read is retried for a few ticks (a process leaving its mm during exit briefly has
            // no VmRSS) and then stops the run instead of losing its parent bound.
            if (processEnded(nodePid)) return;
            probeFailures += 1;
            if (probeFailures >= 3) failProbe();
            return;
          }
          probeFailures = 0;
          if (
            baseline !== undefined &&
            rss - baseline > PROMPT_STUDIO_CODE_MEMORY_MB * 1024 * 1024
          ) {
            this.killChild(child);
            finishOutcome({
              status: "error",
              reason: `Code execution exceeded the ${PROMPT_STUDIO_CODE_MEMORY_MB} MB memory limit`,
            });
          }
        } finally {
          polling = false;
        }
      };

      const beginRun = async (): Promise<void> => {
        const pid = this.sandboxPid(child.pid);
        if (pid !== undefined) this.childNodePids.set(child, pid);
        const rss = pid === undefined ? undefined : await this.residentBytes(pid);
        if (done) return;
        if (pid === undefined || rss === undefined) {
          // Never send the go line without a parent memory bound.
          failProbe();
          return;
        }
        nodePid = pid;
        baseline = rss;
        try {
          child.stdin?.write("\n");
        } catch {
          // the child already ended
        }
        watchdog = setInterval(() => {
          void tick();
        }, WATCHDOG_INTERVAL_MS);
      };

      /**
       * The child prints its answer line and waits for standard input to end, so this process
       * can read its high-water resident memory from `/proc` (`/proc/<pid>/status` `VmHWM`)
       * before it exits and releases the isolate.
       */
      const finishAnswer = async (): Promise<void> => {
        if (done) return;
        if (this.isLinux()) {
          const pid = nodePid;
          const peak = pid === undefined ? undefined : await this.peakResidentBytes(pid);
          if (done) return;
          if (peak === undefined) {
            if (pid !== undefined && !processEnded(pid)) {
              this.killChild(child);
              finishOutcome({
                status: "error",
                reason: "The code sandbox could not measure its memory",
              });
              return;
            }
          } else {
            hostPeakBytes = peak;
          }
        }
        try {
          child.stdin?.end();
        } catch {
          // stdin was already closed
        }
      };

      child.on("error", (error) => {
        failStart(error.message);
      });
      child.stdout?.setEncoding("utf8");
      child.stderr?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => {
        if (done) return;
        stdout += chunk;
        if (!ready && stdout.startsWith(CODE_EVALUATOR_READY)) {
          stdout = stdout.slice(CODE_EVALUATOR_READY.length);
          ready = true;
          void beginRun();
        }
        if (stdout.length > 65536) {
          this.killChild(child);
          finishOutcome({ status: "error", reason: "The check result is too large" });
          return;
        }
        const newline = stdout.indexOf("\n");
        if (!answerHandled && newline >= 0) {
          answerHandled = true;
          answerText = stdout.slice(0, newline);
          void finishAnswer();
        }
      });
      child.stderr?.on("data", (chunk: string) => {
        stderr += chunk;
        if (stderr.length > 65536) stderr = stderr.slice(0, 65536);
      });
      child.on("close", (status, signal) => {
        if (done) return;
        if (!ready && stdout.startsWith(CODE_EVALUATOR_READY)) {
          stdout = stdout.slice(CODE_EVALUATOR_READY.length);
          ready = true;
        }
        const text = (answerText ?? stdout).trim();
        if (text) {
          try {
            finishOutcome(
              classifyResult(JSON.parse(text), {
                baselineBytes: baseline,
                peakBytes: hostPeakBytes,
              })
            );
          } catch {
            finishOutcome({
              status: "error",
              reason: cutBytes(text, PROMPT_STUDIO_CODE_REASON_BYTES),
            });
          }
          return;
        }
        if (!ready && attempt.kind === "bwrap") {
          if (status === 126 || status === 127 || /^bwrap:/m.test(stderr)) {
            finish({
              startFailure: stderr.trim().split("\n")[0] || `exit code ${String(status)}`,
            });
            return;
          }
        }
        if (this.stopped) {
          finishOutcome({ status: "error", reason: "The code sandbox stopped" });
          return;
        }
        if (
          signal ||
          status === 133 ||
          status === 134 ||
          /heap out of memory|Allocation failed|allocation failure|memory limit|out of memory|Last few GCs|Fatal error|V8_Fatal|Check failed|Fatal process out of memory/i.test(
            stderr
          )
        ) {
          finishOutcome({
            status: "error",
            reason: `Code execution exceeded the ${PROMPT_STUDIO_CODE_MEMORY_MB} MB memory limit`,
          });
          return;
        }
        finishOutcome({
          status: "error",
          reason: cutBytes(
            stderr.trim().split("\n").slice(0, 3).join(" ") ||
              `The code sandbox exited with code ${String(status)}`,
            PROMPT_STUDIO_CODE_REASON_BYTES
          ),
        });
      });
      child.stdin?.on("error", () => undefined);
      try {
        child.stdin?.write(`${payload}\n`);
      } catch {
        // the child already ended; the close handler answers
      }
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
