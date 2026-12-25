import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { ProcessTree } from "../../../../src/backend/core/tools/processTree";
import { waitFor } from "./support";

const started: number[] = [];
const roots: string[] = [];

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function sleeper(): ChildProcess {
  const child = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], {
    detached: true,
    stdio: "ignore",
  });
  started.push(child.pid as number);
  return child;
}

afterEach(() => {
  for (const pid of started.splice(0)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe.skipIf(process.platform === "win32")("ProcessTree", () => {
  it("never signals a group number that another program uses now", async () => {
    const stranger = sleeper();
    const tree = new ProcessTree({ pid: stranger.pid, exitCode: 0, signalCode: null });
    await tree.end(50);
    expect(alive(stranger.pid as number)).toBe(true);
  });

  it("never signals the group of the server", async () => {
    // A child in the group of this process: its number is ours, its group is not.
    const child = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], { stdio: "ignore" });
    started.push(child.pid as number);
    const neighbour = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], { stdio: "ignore" });
    started.push(neighbour.pid as number);
    await new ProcessTree(child).end(500);
    expect(child.signalCode).toBe("SIGTERM");
    expect(alive(neighbour.pid as number)).toBe(true);
  });
});

/** A host in its own process, as a server is: it starts a marked command and prints its pids. */
async function host(body: string): Promise<{ child: ChildProcess; pids: number[]; root: string }> {
  const root = mkdtempSync(join(tmpdir(), "harness-host-"));
  roots.push(root);
  const out = { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 };
  for (const file of ["backend/core/tools/processTree", "backend/core/tools/childEnvironment", "shared/environment"]) {
    const target = join(root, `${file}.js`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, transpileModule(readFileSync(`src/${file}.ts`, "utf8"), { compilerOptions: out }).outputText);
  }
  const kid = "process.on('SIGTERM',()=>{});process.on('SIGINT',()=>{});require('node:fs').appendFileSync('pids.txt',process.pid+'\\n');setInterval(()=>{},1000)";
  const parent = `require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(kid)}],{stdio:'ignore',detached:true}).unref();`;
  const script = `
    const { commandMark, ProcessTree, endCommands, endCommandsOnSignal } = require('./backend/core/tools/processTree.js');
    const { spawn } = require('node:child_process');
    ${body}
    const env = { ...process.env, ...commandMark() };
    // Left in the background by a command that ended.
    new ProcessTree(spawn(process.execPath, ['-e', ${JSON.stringify(parent)}], { env, detached: true, stdio: 'ignore' }), env).release();
    // Runs.
    new ProcessTree(spawn(process.execPath, ['-e', ${JSON.stringify(kid)}], { env: { ...process.env, ...commandMark() }, detached: true, stdio: 'ignore' }), env);
    setInterval(() => {}, 1000);
  `;
  const child = spawn(process.execPath, ["-e", script], { cwd: root, stdio: "ignore", detached: true });
  started.push(child.pid as number);
  const read = (): number[] => {
    try {
      return readFileSync(join(root, "pids.txt"), "utf8").trim().split("\n").map(Number);
    } catch {
      return [];
    }
  };
  const pids = await waitFor(read, (list) => list.length === 2, 8000, 25);
  started.push(...pids);
  return { child, pids, root };
}

/** Resolves a promise in time; rejects with `message` when it does not. */
function within<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

describe.skipIf(process.platform !== "linux")("the end of the host", () => {
  it.each(["SIGINT", "SIGTERM", "SIGHUP"] as const)(
    "dies of %s when nobody handles the signal",
    async (signal) => {
      const { child } = await host("");
      const ended = once(child, "exit");
      process.kill(child.pid as number, signal);
      expect((await within(ended, 2000, `host ignored ${signal}`))[1]).toBe(signal);
    }
  );

  it("lets a process.once handler close before the process exits", async () => {
    const { child, pids, root } = await host(`
      process.once("SIGTERM", () => {
        require("node:fs").writeFileSync("closing.txt", "x");
        setTimeout(() => {
          require("node:fs").writeFileSync("closed.txt", "x");
          process.exit(0);
        }, 300);
      });
    `);
    const ended = once(child, "exit");
    process.kill(child.pid as number, "SIGTERM");
    await waitFor(() => existsSync(join(root, "closing.txt")), Boolean, 2000, 10);
    await new Promise((resolve) => setTimeout(resolve, 100));
    // The host closes by itself: nothing may kill it in the middle.
    expect(alive(child.pid as number)).toBe(true);
    const [code, signal] = await within(ended, 3000, "host did not finish its close");
    expect({ code, signal }).toEqual({ code: 0, signal: null });
    expect(existsSync(join(root, "closed.txt"))).toBe(true);
    await waitFor(() => pids.filter(alive), (left) => left.length === 0, 1000, 10);
  });

  it("lets a process.on handler close before the process exits and ends the commands with it", async () => {
    const { child, pids } = await host("process.on('SIGINT', () => setTimeout(() => process.exit(7), 300));");
    const ended = once(child, "exit");
    process.kill(child.pid as number, "SIGINT");
    await new Promise((resolve) => setTimeout(resolve, 100));
    // The host closes by itself: nothing is killed before it says so.
    expect(pids.every(alive)).toBe(true);
    expect((await within(ended, 3000, "host did not finish its close"))[0]).toBe(7);
    await waitFor(() => pids.filter(alive), (left) => left.length === 0, 1000, 10);
  });

  it("lets a listener that acts only when it is alone handle the signal", async () => {
    // The same rule as the package signal-exit: a handler steps aside while another listener exists.
    const { child } = await host(`
      const onTerm = () => {
        if (process.listenerCount("SIGTERM") > 1) return;
        process.removeListener("SIGTERM", onTerm);
        process.kill(process.pid, "SIGTERM");
      };
      process.on("SIGTERM", onTerm);
    `);
    const ended = once(child, "exit");
    process.kill(child.pid as number, "SIGTERM");
    expect(
      (await within(ended, 2000, "host still alive: its signal listeners wait for each other"))[1]
    ).toBe("SIGTERM");
  });

  it.each(["SIGINT", "SIGTERM", "SIGHUP"] as const)(
    "endCommandsOnSignal ends the commands on %s and still dies of it",
    async (signal) => {
      const { child, pids } = await host("endCommandsOnSignal();");
      const ended = once(child, "exit");
      process.kill(child.pid as number, signal);
      expect((await within(ended, 3000, `owned host ignored ${signal}`))[1]).toBe(signal);
      await waitFor(() => pids.filter(alive), (left) => left.length === 0, 1000, 10);
    }
  );

  it("endCommands gives the grace and leaves nothing", async () => {
    const { child, pids } = await host("process.on('SIGINT', () => endCommands(200));");
    process.kill(child.pid as number, "SIGINT");
    await waitFor(() => pids.filter(alive), (left) => left.length === 0, 2000, 10);
    expect(alive(child.pid as number)).toBe(true);
  });
});
