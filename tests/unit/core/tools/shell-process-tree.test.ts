import "reflect-metadata";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import { ShellTool } from "../../../../src/backend/core/tools/builtin/shell.tool";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import type {
  SandboxExecutionPolicy,
  SandboxPolicyResolver,
} from "../../../../src/backend/core/tools/SandboxPolicy";
import { BwrapSandboxProvider } from "../../../../plugins/sandbox-bwrap/src/backend/BwrapSandboxProvider";
import { removeDir, tempDir, waitFor } from "./support";

const tracked: string[] = [];
const roots: string[] = [];

async function workspace(): Promise<{ root: string; context: ToolExecutionContext; cwd: string }> {
  const root = await tempDir("harness-shell-tree-");
  roots.push(root);
  const cwd = join(root, ".harness", "sessions", "tree-session");
  return {
    root,
    cwd,
    context: { sessionId: "tree-session", workspaceRoot: root, workingDirectory: cwd },
  };
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error: unknown) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

async function dead(pid: number): Promise<void> {
  await waitFor(() => alive(pid), (running) => !running, 4000, 25).catch((error) => {
    throw new Error(`process ${pid} was still alive: ${String(error)}`);
  });
}

afterEach(async () => {
  for (const pid of tracked.splice(0)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
  for (const root of roots.splice(0)) await removeDir(root);
});

const spawner = [
  "const {spawn}=require('node:child_process');"
  + "const fs=require('node:fs');"
  + "fs.writeFileSync('parent.pid',String(process.pid));"
  + "const kids=[spawn(process.execPath,['-e','setInterval(()=>{},1000);'],{stdio:'ignore'}),"
  + "spawn(process.execPath,['-e','setInterval(()=>{},1000);'],{stdio:'ignore'})];"
  + "fs.writeFileSync('kids.json',JSON.stringify(kids.map(k=>k.pid)));"
  + "setInterval(()=>{},1000);",
];

function pidsIn(cwd: string): number[] {
  const parent = Number(readFileSync(join(cwd, "parent.pid"), "utf8"));
  const kids = JSON.parse(readFileSync(join(cwd, "kids.json"), "utf8")) as number[];
  tracked.push(parent, ...kids);
  return [parent, ...kids];
}

describe("shell tool ends the whole process tree", () => {
  it("on Stop, ending the first command and the children it started", async () => {
    const { root, context, cwd } = await workspace();
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], graceMs: 300 });
    const controller = new AbortController();
    const running = tool.execute({ argv: ["node", "-e", spawner.join("")] }, { ...context, signal: controller.signal }).catch((error: unknown) => error);
    await waitFor(() => existsSync(join(cwd, "kids.json")), Boolean, 5000, 25);
    const pids = pidsIn(cwd);
    expect(pids.every(alive)).toBe(true);
    controller.abort();
    const outcome = await running;
    expect(outcome).toMatchObject({ code: 499 });
    for (const pid of pids) await dead(pid);
  });

  it("at the time limit, ending the children too", async () => {
    const { root, context, cwd } = await workspace();
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], timeoutMs: 500, graceMs: 200 });
    const running = tool.execute({ argv: ["node", "-e", spawner.join("")] }, context).catch((error: unknown) => error);
    await waitFor(() => existsSync(join(cwd, "kids.json")), Boolean, 5000, 25);
    const pids = pidsIn(cwd);
    const outcome = await running;
    expect(outcome).toMatchObject({ code: 504 });
    for (const pid of pids) await dead(pid);
  });

  it("gives the group SIGTERM first, so a command that ends well can write before it exits", async () => {
    const { root, context, cwd } = await workspace();
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], graceMs: 3000 });
    const script = [
      "const fs=require('node:fs');",
      "process.on('SIGTERM',()=>{fs.writeFileSync('term.txt','ended well');process.exit(0);});",
      "fs.writeFileSync('pid.txt',String(process.pid));",
      "fs.writeFileSync('ready.txt','ready');",
      "setInterval(()=>{},1000);",
    ].join("");
    const controller = new AbortController();
    const running = tool.execute({ argv: ["node", "-e", script] }, { ...context, signal: controller.signal }).catch((error: unknown) => error);
    await waitFor(() => existsSync(join(cwd, "ready.txt")), Boolean, 5000, 25);
    const parent = Number(readFileSync(join(cwd, "pid.txt"), "utf8"));
    tracked.push(parent);
    const started = Date.now();
    controller.abort();
    const outcome = await running;
    expect(outcome).toMatchObject({ code: 499 });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(readFileSync(join(cwd, "term.txt"), "utf8")).toBe("ended well");
    await dead(parent);
  });

  it("kills after the grace period a group member that traps SIGTERM", async () => {
    const { root, context, cwd } = await workspace();
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], graceMs: 150 });
    const script = [
      "const fs=require('node:fs');",
      "process.on('SIGTERM',()=>{});",
      "fs.writeFileSync('parent.pid',String(process.pid));",
      "setInterval(()=>{},1000);",
    ].join("");
    const controller = new AbortController();
    const running = tool.execute({ argv: ["node", "-e", script] }, { ...context, signal: controller.signal }).catch((error: unknown) => error);
    await waitFor(() => existsSync(join(cwd, "parent.pid")), Boolean, 5000, 25);
    const parent = Number(readFileSync(join(cwd, "parent.pid"), "utf8"));
    tracked.push(parent);
    const started = Date.now();
    controller.abort();
    const outcome = await running;
    const elapsed = Date.now() - started;
    expect(outcome).toMatchObject({ code: 499 });
    expect(elapsed).toBeGreaterThanOrEqual(120);
    await dead(parent);
  });

  /** A command whose child ignores SIGTERM and holds no pipe; `detached` gives the child its own group. */
  const stubborn = (detached: boolean): string =>
    [
      "const {spawn}=require('node:child_process');",
      "const fs=require('node:fs');",
      "fs.writeFileSync('parent.pid',String(process.pid));",
      "const code=\"process.on('SIGTERM',()=>{});require('node:fs').writeFileSync('ready.txt','x');setInterval(()=>{},1000);\";",
      `const kid=spawn(process.execPath,['-e',code],{stdio:'ignore',detached:${detached}});`,
      "fs.writeFileSync('kids.json',JSON.stringify([kid.pid]));",
      "setInterval(()=>{},1000);",
    ].join("");

  for (const detached of [false, true]) {
    const which = detached ? "detached itself" : "holds no pipe";
    it(`on Stop, ending a child that ignores SIGTERM and ${which}, before it answers`, async () => {
      const { root, context, cwd } = await workspace();
      const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], graceMs: 300 });
      const controller = new AbortController();
      const running = tool.execute({ argv: ["node", "-e", stubborn(detached)] }, { ...context, signal: controller.signal }).catch((error: unknown) => error);
      await waitFor(() => existsSync(join(cwd, "ready.txt")), Boolean, 5000, 25);
      const pids = pidsIn(cwd);
      controller.abort();
      expect(await running).toMatchObject({ code: 499 });
      expect(pids.filter(alive)).toEqual([]);
    });

    it(`at the time limit, ending a child that ignores SIGTERM and ${which}`, async () => {
      const { root, context, cwd } = await workspace();
      const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], timeoutMs: 1000, graceMs: 200 });
      const running = tool.execute({ argv: ["node", "-e", stubborn(detached)] }, context).catch((error: unknown) => error);
      await waitFor(() => existsSync(join(cwd, "ready.txt")), Boolean, 5000, 25);
      const pids = pidsIn(cwd);
      expect(await running).toMatchObject({ code: 504 });
      expect(pids.filter(alive)).toEqual([]);
    });
  }

  it("on Stop, ending a detached grandchild whose parent is already gone", async () => {
    const { root, context, cwd } = await workspace();
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], graceMs: 300 });
    const inner = "const k=require('node:child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore',detached:true});require('node:fs').writeFileSync('kids.json',JSON.stringify([k.pid]));k.unref();";
    const script = [
      "require('node:fs').writeFileSync('parent.pid',String(process.pid));",
      `require('node:child_process').spawnSync(process.execPath,['-e',${JSON.stringify(inner)}]);`,
      "require('node:fs').writeFileSync('ready.txt','x');",
      "setInterval(()=>{},1000);",
    ].join("");
    const controller = new AbortController();
    const running = tool.execute({ argv: ["node", "-e", script] }, { ...context, signal: controller.signal }).catch((error: unknown) => error);
    await waitFor(() => existsSync(join(cwd, "ready.txt")), Boolean, 5000, 25);
    const pids = pidsIn(cwd);
    controller.abort();
    expect(await running).toMatchObject({ code: 499 });
    expect(pids.filter(alive)).toEqual([]);
  });

  it("leaves a background child of a command that ended well alone", async () => {
    const { root, context, cwd } = await workspace();
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], graceMs: 100 });
    const script = [
      "const fs=require('node:fs');",
      "const kid=require('node:child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});",
      "fs.writeFileSync('parent.pid',String(process.pid));",
      "fs.writeFileSync('kids.json',JSON.stringify([kid.pid]));",
      "kid.unref();",
    ].join("");
    const controller = new AbortController();
    const output = await tool.execute({ argv: ["node", "-e", script] }, { ...context, signal: controller.signal });
    expect(output.meta).toMatchObject({ code: 0 });
    const [, kid] = pidsIn(cwd);
    controller.abort();
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(alive(kid)).toBe(true);
  });

  it("keeps a child that lost its mark and its parent after the command's main process exited", async () => {
    const { root, context, cwd } = await workspace();
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], graceMs: 300 });
    const grandchild = [
      "const fs=require('node:fs');",
      "process.on('SIGTERM',()=>{});",
      "fs.writeFileSync('grand.pid',String(process.pid));",
      "setInterval(()=>{},1000);",
    ].join("");
    const middle = [
      "const {spawn}=require('node:child_process');",
      "const fs=require('node:fs');",
      `const kid=spawn(process.execPath,['-e',${JSON.stringify(grandchild)}],{env:{PATH:process.env.PATH},stdio:'inherit'});`,
      "kid.unref();",
      "fs.writeFileSync('middle.pid',String(process.pid));",
      "setTimeout(()=>process.exit(0),450);",
    ].join("");
    const script = [
      "const {spawn}=require('node:child_process');",
      `const kid=spawn(process.execPath,['-e',${JSON.stringify(middle)}],{stdio:'inherit'});`,
      "kid.unref();",
    ].join("");
    const controller = new AbortController();
    const running = tool
      .execute({ argv: ["node", "-e", script] }, { ...context, signal: controller.signal })
      .catch((error: unknown) => error);
    await waitFor(
      () => existsSync(join(cwd, "grand.pid")) && existsSync(join(cwd, "middle.pid")),
      Boolean,
      5000,
      25
    );
    const middlePid = Number(readFileSync(join(cwd, "middle.pid"), "utf8"));
    const grandPid = Number(readFileSync(join(cwd, "grand.pid"), "utf8"));
    tracked.push(middlePid, grandPid);
    // The middle process ends; the child it started holds the output, so the command has not closed.
    await waitFor(() => alive(middlePid), (running) => !running, 4000, 25);
    expect(alive(grandPid)).toBe(true);
    controller.abort();
    expect(await running).toMatchObject({ code: 499 });
    await dead(grandPid);
  });

  it("does not start a command that was stopped before", async () => {
    const { root, context, cwd } = await workspace();
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], graceMs: 100 });
    const outcome = await tool
      .execute({ argv: ["node", "-e", "require('node:fs').writeFileSync('ran.txt','x')"] }, { ...context, signal: AbortSignal.abort() })
      .catch((error: unknown) => error);
    expect(outcome).toMatchObject({ code: 499, message: expect.stringContaining("was aborted") });
    expect(existsSync(join(cwd, "ran.txt"))).toBe(false);
  });

  it("answers after the grace when a child that ignores SIGTERM holds the output", async () => {
    const { root, context, cwd } = await workspace();
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], graceMs: 300 });
    const script = stubborn(false).replace("stdio:'ignore'", "stdio:'inherit'").replace(/setInterval\(\(\)=>\{\},1000\);$/, "process.exit(0);");
    const controller = new AbortController();
    const running = tool.execute({ argv: ["node", "-e", script] }, { ...context, signal: controller.signal }).catch((error: unknown) => error);
    await waitFor(() => existsSync(join(cwd, "ready.txt")), Boolean, 5000, 25);
    const pids = pidsIn(cwd);
    const started = Date.now();
    controller.abort();
    expect(await running).toMatchObject({ code: 499 });
    expect(Date.now() - started).toBeGreaterThanOrEqual(280);
    expect(pids.filter(alive)).toEqual([]);
  });

  it.skipIf(process.platform !== "linux")("ends the tree inside the bwrap sandbox runner too", async () => {
    const probe = spawnSync("bwrap", ["--ro-bind", "/", "/", "--unshare-pid", "--proc", "/proc", "--die-with-parent", "--", "true"], { stdio: "ignore" });
    if (probe.status !== 0) return;
    const { root, context, cwd } = await workspace();
    const provider = new BwrapSandboxProvider({ platform: "linux" });
    const policy: SandboxExecutionPolicy = { mode: "workspace-write", workspaceRoot: root };
    const sandbox: SandboxPolicyResolver = {
      resolve: () => policy,
      confine: (argv) => provider.confine(argv, { mode: "workspace-write", workspaceRoot: root }),
    };
    const tool = new ShellTool({ workspaceRoot: root, allowedCommands: ["node"], graceMs: 300, sandbox });
    const script = [
      "const {spawn}=require('node:child_process');",
      "const fs=require('node:fs');",
      "const kid=spawn(process.execPath,['-e',\"const fs=require('node:fs');setInterval(()=>fs.appendFileSync('alive.txt','x'),40);\"],{stdio:'ignore'});",
      "fs.writeFileSync('alive.txt','start');",
      "setInterval(()=>{},1000);",
    ].join("");
    const controller = new AbortController();
    const running = tool.execute({ argv: ["node", "-e", script] }, { ...context, signal: controller.signal }).catch((error: unknown) => error);
    const beat = join(cwd, "alive.txt");
    await waitFor(() => existsSync(beat) && statSync(beat).size > 4, Boolean, 5000, 25);
    controller.abort();
    const outcome = await running;
    expect(outcome).toMatchObject({ code: 499 });
    await new Promise((resolve) => setTimeout(resolve, 250));
    const size = statSync(beat).size;
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(statSync(beat).size).toBe(size);
  });
});
