import "reflect-metadata";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ExternalInstallerService } from "../../../../src/backend/core/externals";
import { CODE_SANDBOX_PLAN_ID } from "../../src/backend/install/plans.js";
import type {
  PromptStudioInstaller,
  PromptStudioInstallState,
} from "../../src/backend/install/installer.js";
import {
  CodeEvaluatorRunner,
  codeEvaluatorSyntaxError,
  PROMPT_STUDIO_CODE_INPUT_BYTES,
  PROMPT_STUDIO_CODE_REASON_BYTES,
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
        !argv.some((arg) => /CodeEvaluatorChild\.(?:js|ts)$/.test(arg))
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
});
