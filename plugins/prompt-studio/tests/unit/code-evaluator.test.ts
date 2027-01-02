import "reflect-metadata";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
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

function runner(): CodeEvaluatorRunner {
  return new CodeEvaluatorRunner();
}

function tempDir(label: string): string {
  return mkdtempSync(join(tmpdir(), `ps-code-${label}-`));
}

/**
 * Code that first escapes the `node:vm` context through the dynamic `import()` rejection
 * (the rejection error comes from the child's host realm, its constructor is the host
 * `Function`) and then runs `action` with the child's host `process` as `hostProcess`.
 * The action runs in the rejection microtask, after the check result was computed.
 */
function escaped(action: string): string {
  return [
    "import('x').catch(function (e) {",
    "  try {",
    "    const hostProcess = e.constructor.constructor('return process')();",
    action,
    "  } catch (error) {}",
    "});",
    "return true;",
  ].join("\n");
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
 * Live host sandbox node processes (argv[0] is the mounted `/node` binary) that this test
 * process started: the sandbox node's parent is its Bubblewrap process, whose parent is this
 * process. Processes of other test workers are not counted.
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
        argv[0] !== "/node" ||
        !cmdline.includes("globalThis.__evaluate = function evaluate")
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

describe("Prompt Studio code evaluator runner", () => {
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
  });

  it("gives the check its output, frozen variables and sent messages and sees no host capability", async () => {
    const outcome = await runner().run(
      [
        "if (typeof process !== 'undefined') return false;",
        "if (typeof require !== 'undefined') return false;",
        "if (typeof fetch !== 'undefined') return false;",
        "return output === 'hello world' && variables[0].value === '1' && sent[0].role === 'user' && sent[0].text === 'hi';",
      ].join("\n"),
      INPUT
    );
    expect(outcome).toEqual({ status: "passed" });
  });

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
  });

  it("[C18] answers error and never runs the code in the server process when the sandbox fails to start", async () => {
    const previous = process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
    const flag = "__prompt_studio_code_ran_in_server__";
    delete (globalThis as Record<string, unknown>)[flag];
    process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = "/nonexistent/bwrap";
    try {
      const outcome = await runner().run(
        `globalThis.${flag} = true; return true;`,
        INPUT
      );
      expect(outcome.status).toBe("error");
      expect(outcome.reason).toMatch(/sandbox could not start/);
      expect((globalThis as Record<string, unknown>)[flag]).toBeUndefined();
    } finally {
      if (previous === undefined) delete process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
      else process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = previous;
    }
  });

  it("hostile code: constructor escapes stay inside the sandbox, prototype pollution does not leak between runs and never-resolving promises answer error", async () => {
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
  }, 20000);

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
  });

  it("a crashed sandbox process leaves the runner working", async () => {
    const service = runner();
    const crashed = await service.run(
      "const rows = []; for (let i = 0; i < 20000000; i += 1) rows.push({ i }); return true;",
      INPUT
    );
    expect(crashed.status).toBe("error");
    expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
  }, 15000);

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
  }, 20000);

  it("parses code as the body of the evaluate function", () => {
    expect(codeEvaluatorSyntaxError("return output.length > 0;")).toBeUndefined();
    expect(codeEvaluatorSyntaxError("return (;")).toBeTruthy();
    expect(codeEvaluatorSyntaxError("function evaluate() {}")).toBeUndefined();
  });

  it("[C31] bounds the whole child memory, not only the V8 heap: typed arrays past 64 MB fail and a 40 MB one fits", async () => {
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
  }, 30000);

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
  }, 30000);

  it("the dynamic import rejection reaches the child's host process, which the sandbox contains", async () => {
    const outcome = await runner().run(
      escaped('hostProcess.stdout.write("ESCAPED");'),
      INPUT
    );
    expect(outcome.status).toBe("error");
    expect(outcome.reason).toContain("ESCAPED");
  });

  it("[C32] an escaped process has no host environment, cwd / and no host path or /proc", async () => {
    const outcome = await runner().run(
      escaped(
        [
          'hostProcess.stdout.write("CWD=" + hostProcess.cwd() + ";ENV=" + JSON.stringify(hostProcess.env) + ";PROC=" + (function () { try { hostProcess.getBuiltinModule("fs").readFileSync("/proc/self/mountinfo", "utf8"); return "read"; } catch (error) { return "denied:" + error.code; } })());',
        ].join("")
      ),
      INPUT
    );
    expect(outcome.status).toBe("error");
    const reason = outcome.reason ?? "";
    expect(reason).toContain("CWD=/;");
    expect(reason).toContain('ENV={"PWD":"/"}');
    expect(reason).toContain("PROC=denied:ERR_ACCESS_DENIED");
    expect(reason).not.toMatch(/\/home\/|harness-prompt-studio|\/proc\/|\/usr\/bin/);
    const home = await runner().run(
      escaped(
        'try { hostProcess.stdout.write("HOME=" + hostProcess.getBuiltinModule("os").homedir()); } catch (error) { hostProcess.stdout.write("HOME=denied:" + error.code); }'
      ),
      INPUT
    );
    expect(home.status).toBe("error");
    expect(home.reason ?? "").toContain("HOME=denied:ERR_SYSTEM_ERROR");
    expect(home.reason ?? "").not.toMatch(/\/home\/|harness-prompt-studio/);
  });

  it("[C32] an escaped process finds no writable mount", async () => {
    const dir = tempDir("readonly");
    const marker = join(dir, "escaped-marker");
    try {
      const outcome = await runner().run(
        escaped(
          [
            `const fs = hostProcess.getBuiltinModule("fs");`,
            `const targets = [${JSON.stringify(marker)}, "/escape.txt", "/tmp/escape.txt", "/dev/shm/escape.txt", "/dev/escape.txt"];`,
            "for (const target of targets) { try { fs.writeFileSync(target, 'escaped'); } catch (error) {} }",
          ].join("\n")
        ),
        INPUT
      );
      expect(outcome).toEqual({ status: "passed" });
      expect(existsSync(marker)).toBe(false);
      expect(readdirSync(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("[C33] process creation is refused after the escape: no child process, no worker, no fork bomb", async () => {
    const service = runner();
    const attempts = [
      'try { const cp = hostProcess.getBuiltinModule("child_process"); const done = cp.spawnSync(hostProcess.execPath, ["-e", "process.exit(0)"]); hostProcess.stdout.write("SPAWNED=" + done.status); } catch (error) {}',
      'try { const wt = hostProcess.getBuiltinModule("worker_threads"); const worker = new wt.Worker("0", { eval: true }); hostProcess.stdout.write("WORKER"); worker.terminate(); } catch (error) {}',
      'try { const cp = hostProcess.getBuiltinModule("child_process"); for (let i = 0; i < 50; i += 1) { cp.spawnSync(hostProcess.execPath, ["-e", "process.exit(0)"]); hostProcess.stdout.write("FORKBOMB"); } } catch (error) {}',
    ];
    for (const action of attempts) {
      const outcome = await service.run(escaped(action), INPUT);
      expect(outcome, action).toEqual({ status: "passed" });
    }
    expect(await service.run("return true;", INPUT)).toEqual({ status: "passed" });
  }, 30000);

  it("[C39] the sandboxed node may hold at most 64 descriptors, so socket buffers stay bounded", async () => {
    const service = runner();
    const running = service.run("while (true) {}", INPUT);
    const descendsFromHere = (pid: string): boolean => {
      for (let at: string | undefined = pid; at && at !== "0"; at = parentPid(at)) {
        if (at === String(process.pid)) return true;
      }
      return false;
    };
    let limit: string | undefined;
    for (let tries = 0; tries < 100 && limit !== "64"; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      for (const pid of readdirSync("/proc").filter((name) => /^\d+$/.test(name))) {
        try {
          if (!readFileSync(`/proc/${pid}/cmdline`, "utf8").startsWith("/node\0")) continue;
          if (!descendsFromHere(pid)) continue;
          limit = /^Max open files\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/limits`, "utf8"))?.[1];
        } catch {
          // the process ended while it was read
        }
      }
    }
    await running;
    expect(limit).toBe("64");
  }, 30000);

  it("[C34] the escape attack writes the host marker when the sandbox program is plain node, so the sandbox tests hold the boundary", async () => {
    const dir = tempDir("plain");
    const marker = join(dir, "plain-node-marker");
    const wrapper = join(dir, "plain-node.sh");
    writeFileSync(
      wrapper,
      [
        "#!/bin/sh",
        "for arg in \"$@\"; do last=\"$arg\"; done",
        `exec ${JSON.stringify(process.execPath)} -e "$last"`,
        "",
      ].join("\n")
    );
    chmodSync(wrapper, 0o755);
    const previous = process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
    process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = wrapper;
    try {
      const attack = escaped(
        `hostProcess.getBuiltinModule("fs").writeFileSync(${JSON.stringify(marker)}, "escaped");`
      );
      const unsandboxed = await runner().run(attack, INPUT);
      expect(unsandboxed).toEqual({ status: "passed" });
      expect(existsSync(marker)).toBe(true);
      rmSync(marker, { force: true });
      delete process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
      const sandboxed = await runner().run(attack, INPUT);
      expect(sandboxed).toEqual({ status: "passed" });
      expect(existsSync(marker)).toBe(false);
    } finally {
      if (previous === undefined) delete process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
      else process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = previous;
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20000);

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
  }, 30000);
});
