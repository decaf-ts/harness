import "reflect-metadata";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ExternalInstallerService } from "../../../../src/backend/core/externals";
import {
  CODE_SANDBOX_FOLDER,
  CODE_SANDBOX_PLAN_ID,
} from "../../src/backend/install/plans.js";
import type {
  PromptStudioInstaller,
  PromptStudioInstallState,
} from "../../src/backend/install/installer.js";
import {
  CodeEvaluatorRunner,
  codeEvaluatorSyntaxError,
  PROMPT_STUDIO_CODE_INPUT_BYTES,
  PROMPT_STUDIO_CODE_REASON_BYTES,
  type CodeEvaluatorOutcome,
} from "../../src/backend/services/CodeEvaluatorRunner.js";

const INPUT = {
  output: "hello world",
  variables: [{ name: "a", scope: "project", value: "1" }],
  sent: [{ role: "user", text: "hi" }],
};

const home = mkdtempSync(join(tmpdir(), "ps-code-home-"));
const installer = new ExternalInstallerService();
let shared: CodeEvaluatorRunner;
let detach: () => void | Promise<void> = () => undefined;

function runner(): CodeEvaluatorRunner {
  return shared;
}

function tempDir(label: string): string {
  return mkdtempSync(join(tmpdir(), `ps-code-${label}-`));
}

/** Bubblewrap binary on this machine (tests for both sandbox paths). */
const BWRAP_BINARY = ["/usr/bin/bwrap", "/bin/bwrap"].find((path) => existsSync(path));

/**
 * Code that escapes a `node:vm` context through the dynamic `import()` rejection (the rejection
 * error comes from the child's host realm) and runs `action` with the child's host `process`.
 * Under isolated-vm the rejection exposes no host object, so nothing runs.
 */
function escaped(action: string): string {
  return [
    "import('x').catch(function (e) {",
    "  try {",
    "    var hostProcess = e.constructor.constructor('return process')();",
    action,
    "  } catch (error) {}",
    "});",
    "return true;",
  ].join("\n");
}

/** Installer wrapper delegating to the real installer, with optional overrides. */
function wrappingInstaller(
  base: PromptStudioInstaller,
  overrides: Partial<PromptStudioInstaller> = {}
): PromptStudioInstaller {
  return {
    register: () => () => undefined,
    start: (id) => base.start(id),
    cancel: async (id) => base.state(id),
    state: (id) => base.state(id),
    path: (...segments) => base.path(...segments),
    ...overrides,
  };
}


/** Parent pid of a host process, from `/proc/<pid>/status` (`undefined` when it ended). */
function parentPid(pid: string): string | undefined {
  try {
    const status = readFileSync(`/proc/${pid}/status`, "utf8");
    const match = /^PPid:\s+(\d+)/m.exec(status);
    return match ? match[1] : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Live sandbox child processes this test process started: the node child runs
 * `CodeEvaluatorChild` and descends from this process.
 */
function liveSandboxChildren(): number {
  let count = 0;
  let entries: string[];
  try {
    entries = readdirSync("/proc");
  } catch {
    return 0;
  }
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const cmdline = readFileSync(`/proc/${entry}/cmdline`, "utf8");
      const argv = cmdline.split("\0");
      if (
        !argv[0].endsWith("node") ||
        !argv.some(
          (arg) =>
            /CodeEvaluatorChild\.(?:js|ts|mjs)$/.test(arg) ||
            arg.includes("__PS_CODE_READY__")
        )
      ) {
        continue;
      }
      let ancestor = parentPid(entry);
      let owned = false;
      for (let depth = 0; depth < 4 && ancestor; depth += 1) {
        if (ancestor === String(process.pid)) {
          owned = true;
          break;
        }
        if (ancestor === "1" || ancestor === "0") break;
        ancestor = parentPid(ancestor);
      }
      if (owned) count += 1;
    } catch {
      // the process ended while reading
    }
  }
  return count;
}

/**
 * Code snippets from the review report that allocate a resizable `ArrayBuffer` or growable
 * `SharedArrayBuffer` and fill the memory at 100 MB and just over the 64 MB budget, through the
 * constructor shapes the removed isolate guard could not intercept.
 */
function filledBufferAttacks(): Array<[string, string]> {
  const attacks: Array<[string, string]> = [];
  for (const mb of [100, 65]) {
    const max = `${mb} * 1024 * 1024`;
    attacks.push(
      [
        `${mb} MB resize`,
        `const b = new ArrayBuffer(1024, { maxByteLength: ${max} }); b.resize(${max}); new Uint8Array(b).fill(1); return true;`,
      ],
      [
        `${mb} MB resize via ArrayBuffer.prototype.constructor`,
        `const C = ArrayBuffer.prototype.constructor; const b = new C(1024, { maxByteLength: ${max} }); b.resize(${max}); new Uint8Array(b).fill(1); return true;`,
      ],
      [
        `${mb} MB resize via typed array buffer constructor`,
        `const C = new Uint8Array(1).buffer.constructor; const b = new C(1024, { maxByteLength: ${max} }); b.resize(${max}); new Uint8Array(b).fill(1); return true;`,
      ],
      [
        `${mb} MB grow`,
        `const b = new SharedArrayBuffer(1024, { maxByteLength: ${max} }); b.grow(${max}); new Uint8Array(b).fill(1); return true;`,
      ],
      [
        `${mb} MB grow via SharedArrayBuffer.prototype.constructor`,
        `const C = SharedArrayBuffer.prototype.constructor; const b = new C(1024, { maxByteLength: ${max} }); b.grow(${max}); new Uint8Array(b).fill(1); return true;`,
      ],
      [
        `${mb} MB transfer`,
        `const b = new ArrayBuffer(1024, { maxByteLength: ${max} }); b.resize(${max}); new Uint8Array(b).fill(1); const t = b.transfer(); new Uint8Array(t).fill(1); return true;`,
      ],
      [
        `${mb} MB transferToFixedLength`,
        `const b = new ArrayBuffer(1024, { maxByteLength: ${max} }); b.resize(${max}); new Uint8Array(b).fill(1); const t = b.transferToFixedLength(); new Uint8Array(t).fill(1); return true;`,
      ],
      [
        `${mb} MB maxByteLength accessor options`,
        `const options = { get maxByteLength() { return ${max}; } }; const b = new ArrayBuffer(1024, options); b.resize(${max}); new Uint8Array(b).fill(1); return true;`,
      ],
      [
        `${mb} MB Proxy options hiding maxByteLength`,
        `const options = new Proxy({ maxByteLength: ${max} }, { has: function () { return false; } }); const b = new ArrayBuffer(1024, options); b.resize(${max}); new Uint8Array(b).fill(1); return true;`,
      ]
    );
  }
  return attacks;
}

/**
 * Runs code with the parent watchdog blind (every tick reads the baseline again), so only the
 * host post-run peak check and `prlimit` can stop the allocation.
 */
async function runWithoutWatchdog(
  service: CodeEvaluatorRunner,
  code: string
): Promise<CodeEvaluatorOutcome> {
  const seams = service as unknown as {
    residentBytes?: (pid: number) => Promise<number | undefined>;
  };
  const real = (
    Object.getPrototypeOf(service) as {
      residentBytes(pid: number): Promise<number | undefined>;
    }
  ).residentBytes;
  let baseline: Promise<number | undefined> | undefined;
  seams.residentBytes = (pid: number) => {
    if (!baseline) baseline = real.call(service, pid);
    return baseline;
  };
  try {
    return await service.run(code, INPUT);
  } finally {
    delete seams.residentBytes;
  }
}

async function settled(): Promise<PromptStudioInstallState> {
  for (let tick = 0; tick < 12_000; tick += 1) {
    const state = await installer.state(CODE_SANDBOX_PLAN_ID);
    if (["ready", "failed"].includes(state.state)) return state;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("the code sandbox install did not end");
}

describe("Prompt Studio code evaluator runner", () => {
  beforeAll(async () => {
    process.env.HARNESS__HOME = home;
    shared = new CodeEvaluatorRunner();
    detach = shared.attach(installer);
    shared.activate();
    const state = await settled();
    if (state.state !== "ready") {
      throw new Error(`the code sandbox install failed: ${state.code ?? state.state}`);
    }
  }, 600_000);

  afterAll(async () => {
    await detach();
    shared?.stop();
    rmSync(home, { recursive: true, force: true });
  });

  it("[C23] run answers passed, failed or error with score and reason of door 1", async () => {
    const service = runner();
    expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
    expect(await service.run("return false;", INPUT)).toEqual({ status: "failed" });
    expect(
      await service.run("return { passed: true, score: 0.75, reason: 'ok' };", INPUT)
    ).toEqual({ status: "passed", score: 0.75, reason: "ok" });
    expect(
      await service.run("return { passed: false, reason: 'nope' };", INPUT)
    ).toEqual({ status: "failed", reason: "nope" });
    expect(await service.run("throw new Error('boom');", INPUT)).toEqual({
      status: "error",
      reason: "boom",
    });
    for (const shape of [
      "return undefined;",
      "return null;",
      "return 42;",
      "return 'yes';",
      "return {};",
      "return { passed: 'yes' };",
      "return [true];",
    ]) {
      const outcome = await service.run(shape, INPUT);
      expect(outcome.status, shape).toBe("error");
      expect(outcome.reason, shape).toBeTruthy();
    }
  }, 30000);

  it("gives the check its output, frozen variables and sent messages and sees no host capability", async () => {
    const outcome = await runner().run(
      [
        "if (typeof process !== 'undefined') return false;",
        "if (typeof require !== 'undefined') return false;",
        "if (typeof fetch !== 'undefined') return false;",
        "if (typeof Buffer !== 'undefined') return false;",
        "return output === 'hello world' && variables[0].value === '1' && sent[0].role === 'user' && sent[0].text === 'hi';",
      ].join("\n"),
      INPUT
    );
    expect(outcome).toEqual({ status: "passed" });
  }, 15000);

  it("[C14] stops an endless loop at 2 s wall time and answers error", async () => {
    const started = Date.now();
    const outcome = await runner().run("while (true) {}", INPUT);
    const elapsed = Date.now() - started;
    expect(outcome.status).toBe("error");
    expect(outcome.reason).toMatch(/timed out after 2000 ms/);
    expect(elapsed).toBeGreaterThanOrEqual(1900);
    expect(elapsed).toBeLessThan(6000);
  }, 15000);

  it("[C15] stops code that allocates past 64 MB and answers error", async () => {
    const outcome = await runner().run(
      "const rows = []; for (let i = 0; i < 20000000; i += 1) rows.push({ i, pad: 'xxxxxxxxxxxxxxxxxxxx' }); return true;",
      INPUT
    );
    expect(outcome.status).toBe("error");
    expect(outcome.reason).toMatch(/64 MB/);
  }, 15000);

  it("[C16] refuses an input whose JSON text is over 1 MB without running the code", async () => {
    const outcome = await runner().run("return true;", {
      output: "y".repeat(PROMPT_STUDIO_CODE_INPUT_BYTES + 1024),
      variables: [],
      sent: [],
    });
    expect(outcome.status).toBe("error");
    expect(outcome.reason).toMatch(/larger than 1 MB/);
  });

  it("[C17] cuts the reason to at most 4096 bytes", async () => {
    const outcome = await runner().run(
      "return { passed: true, reason: 'x'.repeat(200000) };",
      INPUT
    );
    expect(outcome.status).toBe("passed");
    expect(Buffer.byteLength(outcome.reason ?? "", "utf8")).toBeLessThanOrEqual(
      PROMPT_STUDIO_CODE_REASON_BYTES
    );
    expect(Buffer.byteLength(outcome.reason ?? "", "utf8")).toBeGreaterThan(4000);
  }, 15000);

  it("[C18] answers error and never runs the code in the server process when the sandbox is unavailable", async () => {
    const flag = "__prompt_studio_code_ran_in_server__";
    delete (globalThis as Record<string, unknown>)[flag];
    await detach();
    try {
      const outcome = await runner().run(`globalThis.${flag} = true; return true;`, INPUT);
      expect(outcome.status).toBe("error");
      expect(outcome.reason).toMatch(/code sandbox.*not available/i);
      expect((globalThis as Record<string, unknown>)[flag]).toBeUndefined();
    } finally {
      detach = shared.attach(installer);
      shared.activate();
      expect((await settled()).state).toBe("ready");
    }
  });

  it("hostile code: constructor escapes stay inside the isolate, prototype pollution does not leak between runs and never-resolving promises answer error", async () => {
    for (const code of [
      "return output.constructor.constructor('return process')() !== undefined;",
      "return output.constructor.constructor('return this.process')() !== undefined;",
      "return variables.constructor.constructor('return process.env')() !== undefined;",
      "return sent.constructor.constructor('return require')() !== undefined;",
      "return fetch('http://127.0.0.1:1/').then(function () { return true; });",
      "return new Promise(function () {});",
      "return (async function () { await new Promise(function () {}); return true; })();",
    ]) {
      const outcome = await runner().run(code, INPUT);
      expect(outcome.status, code).not.toBe("passed");
    }
    const started = Date.now();
    expect(
      await runner().run(
        "(async function () { await new Promise(function () {}); return true; })(); return true;",
        INPUT
      )
    ).toEqual({ status: "passed" });
    expect(Date.now() - started).toBeLessThan(1500);
    const polluter = runner();
    expect(
      await polluter.run(
        "Object.prototype.polluted = true; return { passed: true, reason: 'polluted' };",
        INPUT
      )
    ).toEqual({ status: "passed", reason: "polluted" });
    expect(
      await polluter.run(
        "return Object.prototype.polluted === undefined && ({}).polluted === undefined;",
        INPUT
      )
    ).toEqual({ status: "passed" });
  }, 30000);

  it("hostile code: a non-finite score and a huge score answer error or a finite result", async () => {
    const service = runner();
    for (const code of [
      "return { passed: true, score: Infinity };",
      "return { passed: true, score: 0 / 0 };",
      "return { passed: true, score: null };",
      "return { passed: true, reason: 42 };",
    ]) {
      const outcome = await service.run(code, INPUT);
      expect(outcome.status, code).toBe("error");
    }
    expect(
      await service.run("return { passed: true, score: 1e300 };", INPUT)
    ).toEqual({ status: "passed", score: 1e300 });
  }, 30000);

  it("a memory-exhausted isolate leaves the runner working", async () => {
    const service = runner();
    const crashed = await service.run(
      "const rows = []; for (let i = 0; i < 20000000; i += 1) rows.push({ i }); return true;",
      INPUT
    );
    expect(crashed.status).toBe("error");
    expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
  }, 20000);

  it("bounds the sandbox processes and stops them on stop()", async () => {
    const previous = process.env.PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE;
    process.env.PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE = "2";
    const service = runner();
    try {
      let max = 0;
      const probe = setInterval(() => {
        const running = (service as unknown as { running: number }).running;
        if (running > max) max = running;
      }, 10);
      const results = await Promise.all(
        Array.from({ length: 6 }, () =>
          service.run("const end = Date.now() + 120; while (Date.now() < end) {} return true;", INPUT)
        )
      );
      clearInterval(probe);
      expect(results.every((entry) => entry.status === "passed")).toBe(true);
      expect(max).toBeLessThanOrEqual(2);
      expect(max).toBeGreaterThanOrEqual(1);

      const looping = service.run("while (true) {}", INPUT);
      await new Promise((resolve) => setTimeout(resolve, 200));
      service.stop();
      const stopped = await looping;
      expect(stopped.status).toBe("error");
      service.activate();
      expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
    } finally {
      if (previous === undefined) delete process.env.PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE;
      else process.env.PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE = previous;
    }
  }, 30000);

  it("parses code as the body of the evaluate function", () => {
    expect(codeEvaluatorSyntaxError("return output.length > 0;")).toBeUndefined();
    expect(codeEvaluatorSyntaxError("return (;")).toBeTruthy();
    expect(codeEvaluatorSyntaxError("function evaluate() {}")).toBeUndefined();
  });

  it("[C31] bounds the isolate memory, not only the V8 heap: typed arrays past 64 MB fail and a 40 MB one fits", async () => {
    const service = runner();
    expect(
      await service.run(
        "const u = new Uint8Array(40 * 1024 * 1024); u.fill(1); return true;",
        INPUT
      )
    ).toEqual({ status: "passed" });
    for (const code of [
      "const a = []; for (let i = 0; i < 10; i += 1) { const u = new Uint8Array(100 * 1024 * 1024); u.fill(1); a.push(u); } return true;",
      "const u = new Uint8Array(64 * 1024 * 1024); u.fill(1); return true;",
      "const u = new Uint8Array(80 * 1024 * 1024); u.fill(1); return true;",
    ]) {
      const started = Date.now();
      const outcome = await service.run(code, INPUT);
      expect(outcome.status, code).toBe("error");
      expect(Date.now() - started, code).toBeLessThan(5000);
    }
  }, 40000);

  it("[C31] four parallel memory fills each fail and leave the runner working", async () => {
    const service = runner();
    const fill =
      "const a = []; for (let i = 0; i < 10; i += 1) { const u = new Uint8Array(100 * 1024 * 1024); u.fill(1); a.push(u); } return true;";
    const outcomes = await Promise.all(
      Array.from({ length: 4 }, () => service.run(fill, INPUT))
    );
    expect(outcomes.map((entry) => entry.status)).toEqual([
      "error",
      "error",
      "error",
      "error",
    ]);
    expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
  }, 40000);

  it("[C32] the isolate exposes no host process, environment, file or harness path", async () => {
    const outcome = await runner().run(
      [
        "const F = output.constructor.constructor;",
        "let processType = 'missing';",
        "try { processType = F('return typeof process')(); } catch (error) { processType = 'denied'; }",
        "let env = 'access';",
        "try { env = typeof F('return process.env')(); } catch (error) { env = 'denied'; }",
        "let fs = 'access';",
        "try { F('return process.getBuiltinModule(\"fs\").readFileSync(\"/etc/hostname\", \"utf8\")')(); } catch (error) { fs = 'denied'; }",
        "return { passed: processType === 'undefined' && env === 'denied' && fs === 'denied', reason: JSON.stringify({ processType, env, fs }) };",
      ].join("\n"),
      INPUT
    );
    expect(outcome.status).toBe("passed");
    expect(outcome.reason).toContain('"processType":"undefined"');
    expect(outcome.reason).toContain('"env":"denied"');
    expect(outcome.reason).toContain('"fs":"denied"');
    expect(JSON.stringify(outcome)).not.toMatch(/\/home\/|harness-prompt-studio|\/proc\/|\/usr\/bin/);
    // A `node:vm` context leaks its host process through the `import()` rejection; the isolate
    // does not, so this fails if the isolate is ever replaced by `node:vm`.
    const dir = tempDir("escape32");
    const marker = join(dir, "escape-marker");
    try {
      const escape = await runner().run(
        escaped(
          [
            'hostProcess.stdout.write("ESCAPED_IMPORT");',
            `hostProcess.getBuiltinModule("fs").writeFileSync(${JSON.stringify(marker)}, "escaped");`,
          ].join(" ")
        ),
        INPUT
      );
      expect(escape).toEqual({ status: "passed" });
      expect(JSON.stringify(escape)).not.toContain("ESCAPED_IMPORT");
      expect(existsSync(marker)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15000);

  it("[C33] the isolate cannot start processes or workers", async () => {
    const service = runner();
    const attempts = [
      "const cp = require('child_process'); return cp.spawnSync('true') !== undefined;",
      "const F = output.constructor.constructor; const cp = F('return process.getBuiltinModule(\"child_process\")')(); return cp.spawnSync('true').status === 0;",
      "const F = output.constructor.constructor; const wt = F('return require(\"node:worker_threads\")')(); const worker = new wt.Worker('0', { eval: true }); worker.terminate(); return true;",
      "const F = output.constructor.constructor; for (let i = 0; i < 50; i += 1) F('return process.getBuiltinModule(\"child_process\").spawnSync(\"true\")')(); return true;",
    ];
    for (const code of attempts) {
      const outcome = await service.run(code, INPUT);
      expect(outcome.status, code).toBe("error");
    }
    const escapedSpawn = await service.run(
      escaped('hostProcess.stdout.write("ESCAPED_SPAWN");'),
      INPUT
    );
    expect(escapedSpawn).toEqual({ status: "passed" });
    expect(JSON.stringify(escapedSpawn)).not.toContain("ESCAPED_SPAWN");
    expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
  }, 30000);

  it("[C34] a failed or missing sandbox install never falls back to the server process", async () => {
    const dir = tempDir("failed");
    const marker = join(dir, "failed-install-marker");
    const failedState: PromptStudioInstallState = {
      id: CODE_SANDBOX_PLAN_ID,
      state: "failed",
      code: "network",
    };
    const failed: PromptStudioInstaller = {
      register: () => () => undefined,
      start: () => failedState,
      cancel: async () => failedState,
      state: async () => failedState,
      path: (...segments: string[]) => join(home, "externals", ...segments),
    };
    await detach();
    const dispose = runner().attach(failed);
    try {
      runner().activate();
      const attack = [
        "const F = output.constructor.constructor;",
        `F('return process.getBuiltinModule("fs").writeFileSync(${JSON.stringify(marker)}, "escaped")')();`,
        "return true;",
      ].join("\n");
      const outcome = await runner().run(attack, INPUT);
      expect(outcome.status).toBe("error");
      expect(outcome.reason).toMatch(/install failed \(network\)/);
      expect(existsSync(marker)).toBe(false);
      rmSync(dir, { recursive: true, force: true });
    } finally {
      await dispose();
      detach = shared.attach(installer);
      shared.activate();
      expect((await settled()).state).toBe("ready");
    }
  });

  it("[C35] keeps the concurrency bound across stop() and activate()", async () => {
    const previous = process.env.PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE;
    process.env.PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE = "2";
    const service = runner();
    try {
      const slow =
        "const end = Date.now() + 800; while (Date.now() < end) {} return true;";
      const first = [
        service.run(slow, INPUT),
        service.run(slow, INPUT),
      ];
      await new Promise((resolve) => setTimeout(resolve, 200));
      service.stop();
      service.activate();
      const burst = Array.from({ length: 12 }, () =>
        service.run(
          "const end = Date.now() + 150; while (Date.now() < end) {} return true;",
          INPUT
        )
      );
      let max = 0;
      const probe = setInterval(() => {
        const live = liveSandboxChildren();
        if (live > max) max = live;
      }, 5);
      try {
        await Promise.allSettled([...first, ...burst]);
      } finally {
        clearInterval(probe);
      }
      expect(max).toBeLessThanOrEqual(2);
      service.activate();
      expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
    } finally {
      if (previous === undefined) delete process.env.PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE;
      else process.env.PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE = previous;
    }
  }, 40000);

  it("keeps the evaluate parameter bindings mutable and scoped like the function signature", async () => {
    const service = runner();
    expect(
      await service.run("output = output.trim(); return output === 'hi';", {
        output: "  hi  ",
        variables: [],
        sent: [],
      })
    ).toEqual({ status: "passed" });
    expect(
      await service.run("var output = String(output).trim(); return output === 'hi';", {
        output: " hi ",
        variables: [],
        sent: [],
      })
    ).toEqual({ status: "passed" });
    expect(
      await service.run(
        "variables = []; sent = []; return variables.length === 0 && sent.length === 0;",
        INPUT
      )
    ).toEqual({ status: "passed" });
  }, 15000);

  it("[C31] stops WebAssembly.Memory, resizable and growable SharedArrayBuffer allocations past 64 MB", async () => {
    const service = runner();
    const attacks: Array<[string, string]> = [
      [
        "wasm",
        "const m = new WebAssembly.Memory({initial: 1, maximum: 65536}); const grows = []; for (let i = 0; i < 20; i += 1) { try { m.grow(2048); new Uint8Array(m.buffer).fill(1); grows.push(m.buffer.byteLength); } catch (e) { return { passed: true, reason: 'grow error' }; } } return { passed: true, reason: 'grew ' + JSON.stringify(grows) };",
      ],
      [
        "resizable ArrayBuffer",
        "const b = new ArrayBuffer(1024, { maxByteLength: 1024 * 1024 * 1024 }); for (let i = 0; i < 20; i += 1) { b.resize(200 * 1024 * 1024); new Uint8Array(b).fill(1); } return { passed: true, reason: 'resized ' + b.byteLength };",
      ],
      [
        "growable SharedArrayBuffer",
        "const b = new SharedArrayBuffer(1024, { maxByteLength: 1024 * 1024 * 1024 }); for (let i = 0; i < 20; i += 1) { b.grow(200 * 1024 * 1024); new Uint8Array(b).fill(1); } return { passed: true, reason: 'grown ' + b.byteLength };",
      ],
    ];
    for (const [label, code] of attacks) {
      const started = Date.now();
      const outcome = await service.run(code, INPUT);
      expect(outcome.status, label).toBe("error");
      expect(Date.now() - started, label).toBeLessThan(5000);
    }
    expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
  }, 40000);

  it("[C31] stops resizable and growable buffers past 64 MB without relying on watchdog timing", async () => {
    const service = runner();
    const attacks: Array<[string, string]> = [
      [
        "review snippet",
        "const b = new ArrayBuffer(1024, { maxByteLength: 100 * 1024 * 1024 }); b.resize(100 * 1024 * 1024); new Uint8Array(b).fill(1); return true;",
      ],
      [
        "65 MB resize",
        "const b = new ArrayBuffer(1024, { maxByteLength: 65 * 1024 * 1024 }); b.resize(65 * 1024 * 1024); new Uint8Array(b).fill(1); return true;",
      ],
      [
        "65 MB grow",
        "const b = new SharedArrayBuffer(1024, { maxByteLength: 65 * 1024 * 1024 }); b.grow(65 * 1024 * 1024); new Uint8Array(b).fill(1); return true;",
      ],
    ];
    for (const [label, code] of attacks) {
      const started = Date.now();
      const outcome = await service.run(code, INPUT);
      expect(outcome.status, label).toBe("error");
      expect(outcome.reason, label).toMatch(/64 MB/);
      expect(Date.now() - started, label).toBeLessThan(5000);
    }
    expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
  }, 40000);

  it("[C31] every filled resizable/growable bypass fails by the host check on the Bubblewrap+prlimit path", async () => {
    if (process.platform !== "linux" || !BWRAP_BINARY) return;
    const service = runner();
    expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
    expect(service.isolation().bwrap).toBe(true);
    for (const [label, code] of filledBufferAttacks()) {
      const started = Date.now();
      const outcome = await runWithoutWatchdog(service, code);
      expect(outcome.status, label).toBe("error");
      expect(outcome.reason, label).toMatch(/64 MB/);
      expect(Date.now() - started, label).toBeLessThan(5000);
    }
    expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
  }, 120000);

  it("[C31] every filled resizable/growable bypass fails by the host peak check on the watchdog-only path", async () => {
    const service = runner();
    const seams = service as unknown as {
      prlimitPath?: () => string | undefined;
      sandboxProgram?: () => string;
    };
    seams.prlimitPath = () => undefined;
    seams.sandboxProgram = () => "/nonexistent/watchdog-bwrap";
    try {
      expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
      expect(service.isolation()).toEqual({ bwrap: false, networkIsolated: false });
      for (const [label, code] of filledBufferAttacks()) {
        const started = Date.now();
        const outcome = await runWithoutWatchdog(service, code);
        expect(outcome.status, label).toBe("error");
        expect(outcome.reason, label).toMatch(/64 MB/);
        expect(Date.now() - started, label).toBeLessThan(5000);
      }
      expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
    } finally {
      delete seams.prlimitPath;
      delete seams.sandboxProgram;
    }
  }, 120000);

  it("answers error instead of running when the parent memory probe fails", async () => {
    const service = runner();
    const seams = service as unknown as {
      sandboxPid?: (rootPid: number | undefined) => number | undefined;
      residentBytes?: (pid: number) => Promise<number | undefined>;
    };
    try {
      seams.sandboxPid = () => undefined;
      const noPid = await service.run("return true;", INPUT);
      expect(noPid.status).toBe("error");
      expect(noPid.reason).toMatch(/could not measure its memory/);
      delete seams.sandboxPid;

      seams.residentBytes = async () => undefined;
      const noBaseline = await service.run("return true;", INPUT);
      expect(noBaseline.status).toBe("error");
      expect(noBaseline.reason).toMatch(/could not measure its memory/);
      delete seams.residentBytes;

      const real = Object.getPrototypeOf(service).residentBytes as (
        pid: number
      ) => Promise<number | undefined>;
      let calls = 0;
      seams.residentBytes = async (pid: number) => {
        calls += 1;
        return calls === 1 ? real.call(service, pid) : undefined;
      };
      const midRun = await service.run(
        "const end = Date.now() + 300; while (Date.now() < end) {} return true;",
        INPUT
      );
      expect(midRun.status).toBe("error");
      expect(midRun.reason).toMatch(/could not measure its memory/);
      delete seams.residentBytes;

      if (process.platform === "linux") {
        const peakSeams = service as unknown as {
          peakResidentBytes?: (pid: number) => Promise<number | undefined>;
        };
        peakSeams.peakResidentBytes = async () => undefined;
        const noPeak = await service.run("return true;", INPUT);
        expect(noPeak.status).toBe("error");
        expect(noPeak.reason).toMatch(/could not measure its memory/);
        delete peakSeams.peakResidentBytes;
      }

      expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
    } finally {
      delete seams.sandboxPid;
      delete seams.residentBytes;
    }
  }, 30000);

  it("reports no proven isolation before the first run", () => {
    if (process.platform !== "linux" || !BWRAP_BINARY) return;
    const previous = process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
    const seams = runner() as unknown as { lastIsolation?: unknown };
    const previousIsolation = seams.lastIsolation;
    try {
      delete seams.lastIsolation;
      process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = BWRAP_BINARY;
      expect(runner().isolation()).toEqual({
        bwrap: false,
        networkIsolated: false,
      });
    } finally {
      if (previousIsolation === undefined) delete seams.lastIsolation;
      else seams.lastIsolation = previousIsolation;
      if (previous === undefined) delete process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
      else process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = previous;
    }
  });

  it("retries the network namespace cut after activate()", async () => {
    if (process.platform !== "linux" || !BWRAP_BINARY) return;
    const dir = tempDir("bwrap-retry");
    const marker = join(dir, "reject-network");
    const wrapper = join(dir, "bwrap-flaky.sh");
    writeFileSync(marker, "1");
    writeFileSync(
      wrapper,
      [
        "#!/bin/sh",
        'for arg in "$@"; do',
        `  if [ "$arg" = "--unshare-net" ] && [ -f ${JSON.stringify(marker)} ]; then`,
        '    echo "bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted" >&2',
        "    exit 1",
        "  fi",
        "done",
        `exec ${JSON.stringify(BWRAP_BINARY)} "$@"`,
        "",
      ].join("\n"),
      { mode: 0o755 }
    );
    const service = runner();
    const previous = process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
    process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = wrapper;
    try {
      expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
      expect(service.isolation()).toEqual({ bwrap: true, networkIsolated: false });
      rmSync(marker, { force: true });
      service.activate();
      expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
      expect(service.isolation()).toEqual({ bwrap: true, networkIsolated: true });
    } finally {
      if (previous === undefined) delete process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
      else process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = previous;
      service.activate();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);

  it("the resident-memory watchdog bounds a child without prlimit or Bubblewrap", async () => {
    const service = runner();
    const seams = service as unknown as {
      prlimitPath?: () => string | undefined;
      sandboxProgram?: () => string;
    };
    seams.prlimitPath = () => undefined;
    seams.sandboxProgram = () => "/nonexistent/watchdog-bwrap";
    try {
      expect(
        await service.run(
          "const u = new Uint8Array(40 * 1024 * 1024); u.fill(1); return true;",
          INPUT
        )
      ).toEqual({ status: "passed" });
      for (const code of [
        "const b = new ArrayBuffer(1024, { maxByteLength: 1024 * 1024 * 1024 }); for (let i = 0; i < 20; i += 1) { b.resize(200 * 1024 * 1024); new Uint8Array(b).fill(1); } return true;",
        "const b = new SharedArrayBuffer(1024, { maxByteLength: 1024 * 1024 * 1024 }); for (let i = 0; i < 20; i += 1) { b.grow(200 * 1024 * 1024); new Uint8Array(b).fill(1); } return true;",
      ]) {
        const outcome = await service.run(code, INPUT);
        expect(outcome.status).toBe("error");
        expect(outcome.reason).toMatch(/64 MB/);
      }
      expect(service.isolation()).toEqual({ bwrap: false, networkIsolated: false });
      expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
    } finally {
      delete seams.prlimitPath;
      delete seams.sandboxProgram;
    }
  }, 40000);

  it("uses Bubblewrap on Linux when available and falls back to isolated-vm alone when it cannot start", async () => {
    const service = runner();
    const previous = process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
    try {
      if (process.platform === "linux" && BWRAP_BINARY) {
        expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
        expect(service.isolation().bwrap).toBe(true);
      }
      process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = "/nonexistent/bwrap-program";
      expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
      expect(service.isolation()).toEqual({ bwrap: false, networkIsolated: false });
      const denied = await service.run(
        "const F = output.constructor.constructor; let type = 'missing'; try { type = F('return typeof process')(); } catch (e) { type = 'denied'; } return { passed: type === 'undefined', reason: type };",
        INPUT
      );
      expect(denied).toEqual({ status: "passed", reason: "undefined" });
    } finally {
      if (previous === undefined) delete process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
      else process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = previous;
    }
  }, 30000);

  it("retries Bubblewrap without the network namespace when the network cut fails and reports it", async () => {
    if (process.platform !== "linux" || !BWRAP_BINARY) return;
    const dir = tempDir("bwrap-nonet");
    const wrapper = join(dir, "bwrap-no-net.sh");
    writeFileSync(
      wrapper,
      [
        "#!/bin/sh",
        'for arg in "$@"; do',
        '  if [ "$arg" = "--unshare-net" ]; then',
        '    echo "bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted" >&2',
        "    exit 1",
        "  fi",
        "done",
        `exec ${JSON.stringify(BWRAP_BINARY)} "$@"`,
        "",
      ].join("\n"),
      { mode: 0o755 }
    );
    const service = runner();
    const previous = process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
    process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = wrapper;
    try {
      expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
      expect(service.isolation()).toEqual({ bwrap: true, networkIsolated: false });
    } finally {
      if (previous === undefined) delete process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
      else process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = previous;
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);

  it("runs the child with the real sandbox folder path when the configured folder is a symlink", async () => {
    const dir = tempDir("symlink");
    const real = installer.path(CODE_SANDBOX_FOLDER);
    const link = join(dir, "sandbox-link");
    symlinkSync(real, link, "dir");
    await detach();
    const dispose = shared.attach(
      wrappingInstaller(installer, {
        state: async () => ({ id: CODE_SANDBOX_PLAN_ID, state: "ready" }),
        path: (...segments: string[]) =>
          segments.length === 1 && segments[0] === CODE_SANDBOX_FOLDER
            ? link
            : installer.path(...segments),
      })
    );
    try {
      shared.activate();
      expect(await shared.run("return true;", INPUT)).toEqual({ status: "passed" });
    } finally {
      await dispose();
      detach = shared.attach(installer);
      shared.activate();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);

  it("does not retry a failed install on every run", async () => {
    const failedState: PromptStudioInstallState = {
      id: CODE_SANDBOX_PLAN_ID,
      state: "failed",
      code: "network",
    };
    let starts = 0;
    const failed: PromptStudioInstaller = {
      register: () => () => undefined,
      start: () => {
        starts += 1;
        return failedState;
      },
      cancel: async () => failedState,
      state: async () => failedState,
      path: (...segments: string[]) => join(home, "externals", ...segments),
    };
    await detach();
    const dispose = shared.attach(failed);
    try {
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(starts).toBe(1);
      const first = await shared.run("return true;", INPUT);
      expect(first.status).toBe("error");
      expect(first.reason).toMatch(/install failed \(network\)/);
      expect(starts).toBe(1);
      const second = await shared.run("return true;", INPUT);
      expect(second.status).toBe("error");
      expect(starts).toBe(1);
      shared.activate();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(starts).toBe(2);
    } finally {
      await dispose();
      detach = shared.attach(installer);
      shared.activate();
    }
  });

  it("never starts or retries an install on a platform without a prebuilt binary", async () => {
    const service = runner();
    const seams = service as unknown as { platformSupported?: () => boolean };
    const installerSeams = installer as unknown as {
      start: (id: string) => PromptStudioInstallState;
    };
    const originalStart = installerSeams.start;
    let starts = 0;
    seams.platformSupported = () => false;
    installerSeams.start = (id: string) => {
      starts += 1;
      return originalStart.call(installer, id);
    };
    try {
      service.activate();
      const outcome = await service.run("return true;", INPUT);
      expect(outcome.status).toBe("error");
      expect(outcome.reason).toMatch(/not available on this platform/);
      expect(starts).toBe(0);
      expect(service.isolation()).toEqual({ bwrap: false, networkIsolated: false });
    } finally {
      delete seams.platformSupported;
      installerSeams.start = originalStart;
    }
  });
});
