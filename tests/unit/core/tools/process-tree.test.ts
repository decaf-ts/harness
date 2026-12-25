import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
async function host(body: string): Promise<{ child: ChildProcess; pids: number[] }> {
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
    const { commandMark, ProcessTree, endCommands } = require('./backend/core/tools/processTree.js');
    const { spawn } = require('node:child_process');
    const env = { ...process.env, ...commandMark() };
    // Left in the background by a command that ended.
    new ProcessTree(spawn(process.execPath, ['-e', ${JSON.stringify(parent)}], { env, detached: true, stdio: 'ignore' }), env).release();
    // Runs.
    new ProcessTree(spawn(process.execPath, ['-e', ${JSON.stringify(kid)}], { env: { ...process.env, ...commandMark() }, detached: true, stdio: 'ignore' }), env);
    setInterval(() => {}, 1000);
    ${body}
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
  return { child, pids };
}

describe.skipIf(process.platform !== "linux")("the end of the host", () => {
  it.each(["SIGINT", "SIGTERM", "SIGHUP"] as const)(
    "ends its commands on %s and dies of it when nobody handles the signal",
    async (signal) => {
      const { child, pids } = await host("");
      const ended = once(child, "exit");
      process.kill(child.pid as number, signal);
      expect((await ended)[1]).toBe(signal);
      await waitFor(() => pids.filter(alive), (left) => left.length === 0, 1000, 10);
    }
  );

  it("ends its commands on process.exit, also after a signal it handles", async () => {
    const { child, pids } = await host("process.on('SIGINT', () => setTimeout(() => process.exit(7), 300));");
    const ended = once(child, "exit");
    process.kill(child.pid as number, "SIGINT");
    await new Promise((resolve) => setTimeout(resolve, 100));
    // The host closes by itself: nothing is killed before it says so.
    expect(pids.every(alive)).toBe(true);
    expect((await ended)[0]).toBe(7);
    await waitFor(() => pids.filter(alive), (left) => left.length === 0, 1000, 10);
  });

  it("endCommands gives the grace and leaves nothing", async () => {
    const { child, pids } = await host("process.on('SIGINT', () => endCommands(200));");
    process.kill(child.pid as number, "SIGINT");
    await waitFor(() => pids.filter(alive), (left) => left.length === 0, 2000, 10);
    expect(alive(child.pid as number)).toBe(true);
  });
});
