import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ShellService } from "../../../../src/backend/core/tools/shell.service";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { PersistentBashTool } from "../../../../src/backend/core/tools/builtin/bash.tool";
import { JobCreateTool } from "../../../../src/backend/core/tools/builtin/job.tool";
import { PatchTool } from "../../../../src/backend/core/tools/builtin/patch.tool";
import { HarnessPtyService } from "../../../../src/backend/core/tools/builtin/pty.service";
import type {
  PtyReadViewLike,
  PtyRuntimeLike,
  PtyScreenViewLike,
  PtySessionViewLike,
  PtySpawnRequestLike,
} from "../../../../src/backend/core/tools/builtin/pty.service";
import { PtyTool } from "../../../../src/backend/core/tools/builtin/pty.tool";
import { ShellTool } from "../../../../src/backend/core/tools/builtin/shell.tool";
import { StrReplaceTool } from "../../../../src/backend/core/tools/builtin/str-replace.tool";
import "../../../../src/backend/core/workspace/WorkspaceRegistry";
import type { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import {
  ProbeTool,
  removeDir,
  tempDir,
  toolCall,
} from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function resetService(key: string): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  const entry = cache[Symbol.for(key)];
  if (entry) entry.instance = undefined;
}

interface SpawnCall {
  owner: string;
  request: PtySpawnRequestLike;
}

function harnessPtyWithRuntime(
  spawnCalls: SpawnCall[]
): HarnessPtyService {
  let counter = 0;
  const sessions: PtySessionViewLike[] = [];
  const runtime: PtyRuntimeLike = {
    async spawn(owner, request) {
      spawnCalls.push({ owner, request });
      const view: PtySessionViewLike = {
        sessionId: `pty-${++counter}`,
        type: request.type ?? "shell",
        status: { kind: "running" },
      };
      sessions.push(view);
      return view;
    },
    write: async () => undefined,
    read: (): PtyReadViewLike => ({
      text: "",
      totalLines: 0,
      lineBegin: 0,
      lineEnd: 0,
      truncated: false,
    }),
    screen: (): PtyScreenViewLike => ({
      lines: [],
      screen: "",
      totalLines: 0,
      sequence: 0,
      status: { kind: "running" },
    }),
    signal: async () => ({ delivered: true }),
    kill: async () => true,
    resize: () => undefined,
    list: () =>
      sessions.map((session) => ({
        ...session,
        status: { kind: "exited" as const, exitCode: 0, signal: null },
      })),
  };
  const service = new HarnessPtyService();
  const seam = service as unknown as {
    loader: () => Promise<PtyRuntimeLike>;
    runtimePromise: unknown;
  };
  seam.loader = async () => runtime;
  seam.runtimePromise = undefined;
  return service;
}

function fakeJobService() {
  const calls: Array<Record<string, any>> = [];
  const service = {
    createCommandJob: vi.fn(async (input: Record<string, any>, caller?: string) => {
      calls.push({ ...input, owner: caller });
      return {
        id: `job-${calls.length}`,
        kind: input.kind ?? "command",
        label: input.label ?? input.argv.join(" "),
        owner: caller,
        status: "running" as const,
        startedAt: Date.now(),
        output: { total: 0, earliest: 0 },
      };
    }),
  };
  return { service, calls };
}

function isInside(root: string, candidate: string): boolean {
  return candidate === root || candidate.startsWith(`${root}/`);
}

describe("session-bound workspace root enforcement (B1/B2)", () => {
  const roots: string[] = [];
  let configuredRoot: string;
  let workspaceA: string;
  let workspaceB: string;
  let externalRoot: string;
  let outsidePolicy: string;
  let registry: WorkspaceRegistry;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let spawnCalls: SpawnCall[];
  let pty: HarnessPtyService;
  let shellService: ShellService;
  let jobHarness: ReturnType<typeof fakeJobService>;
  let disposers: Array<() => void>;
  let workspaceAId: string;
  let externalWorkspaceId: string;

  async function makeDir(prefix: string): Promise<string> {
    const dir = await tempDir(prefix);
    roots.push(dir);
    return dir;
  }

  beforeEach(async () => {
    configuredRoot = await makeDir("harness-session-root-config-");
    workspaceA = join(configuredRoot, "a");
    workspaceB = join(configuredRoot, "b");
    externalRoot = await makeDir("harness-session-root-external-");
    outsidePolicy = await makeDir("harness-session-root-outside-");
    await mkdir(workspaceA, { recursive: true });
    await mkdir(workspaceB, { recursive: true });

    resetService("harness-workspace-registry");
    resetService("harness-sessions");
    resetService("harness-tools");
    registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
    await registry.initialize(
      {},
      {
        adapter: "ram",
        alias: `harness-session-root-${randomUUID()}`,
        watch: false,
        allowedRoots: [configuredRoot, externalRoot],
      },
    );

    const createdA = await registry.create({ path: workspaceA, title: "A" });
    const createdB = await registry.create({ path: workspaceB, title: "B" });
    const createdExternal = await registry.create({
      path: externalRoot,
      title: "External",
    });
    workspaceA = createdA.workspace.path;
    workspaceB = createdB.workspace.path;
    externalRoot = createdExternal.workspace.path;
    workspaceAId = createdA.workspace.workspaceId;
    externalWorkspaceId = createdExternal.workspace.workspaceId;

    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-session-root-sessions-${randomUUID()}`,
    });

    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: configuredRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });

    spawnCalls = [];
    pty = harnessPtyWithRuntime(spawnCalls);
    shellService = new ShellService();
    jobHarness = fakeJobService();
    disposers = [
      tools.register(new ShellTool({ workspaceRoot: configuredRoot, allowedCommands: ["node"] })),
      tools.register(new StrReplaceTool({ workspaceRoot: configuredRoot })),
      tools.register(new PatchTool({ workspaceRoot: configuredRoot })),
      tools.register(
        new PersistentBashTool(
          pty,
          { workspaceRoot: configuredRoot, pollIntervalMs: 1 },
          shellService,
        ),
      ),
      tools.register(new PtyTool(pty, { workspaceRoot: configuredRoot })),
      tools.register(
        new JobCreateTool(jobHarness.service as any, {
          workspaceRoot: configuredRoot,
          allowedCommands: [process.execPath],
        }),
      ),
    ];
  });

  afterEach(async () => {
    while (disposers.length) disposers.pop()!();
    await pty.dispose();
    await registry.dispose();
    resetService("harness-workspace-registry");
    resetService("harness-sessions");
    resetService("harness-tools");
    while (roots.length) await removeDir(roots.pop()!);
  });

  async function execute(
    sessionId: string,
    name: string,
    args: Record<string, any> = {},
  ) {
    const [result] = await tools.execute(sessionId, [
      toolCall(`call-${name}-${randomUUID()}`, name, args),
    ]);
    return result;
  }

  it("rejects cwd, str_replace, and patch targets in another workspace under the configured root", async () => {
    const session = await sessions.createSession({
      title: "bound-a",
      workspaceId: workspaceAId,
    });

    const shellEscape = await execute(session.sessionId, "shell", {
      argv: ["node", "-e", "process.stdout.write(process.cwd())"],
      cwd: workspaceB,
    });
    expect(shellEscape.isError).toBe(true);
    expect(shellEscape.content).toMatch(/escapes the workspace root/i);

    const shellInside = await execute(session.sessionId, "shell", {
      argv: ["node", "-e", "process.stdout.write(process.cwd())"],
    });
    expect(shellInside.isError).toBe(false);
    expect(isInside(workspaceA, String(shellInside.meta?.cwd))).toBe(true);
    expect(isInside(workspaceB, String(shellInside.meta?.cwd))).toBe(false);

    const targetFile = join(workspaceB, "target.txt");
    await writeFile(targetFile, "unchanged", "utf8");
    const strReplaceEscape = await execute(session.sessionId, "str_replace", {
      path: "../b/target.txt",
      old_str: "unchanged",
      new_str: "mutated",
    });
    expect(strReplaceEscape.isError).toBe(true);
    expect(await readFile(targetFile, "utf8")).toBe("unchanged");

    const patchEscape = await execute(session.sessionId, "apply_patch", {
      input: [
        "*** Begin Patch",
        "*** Add File: ../b/patched.txt",
        "+should not be written",
        "*** End Patch",
        "",
      ].join("\n"),
    });
    expect(patchEscape.isError).toBe(true);
    expect(existsSync(join(workspaceB, "patched.txt"))).toBe(false);

    const spawnBaseline = spawnCalls.length;
    const bashEscape = await execute(session.sessionId, "bash_persistent", {
      action: "reset",
      cwd: workspaceB,
    });
    expect(bashEscape.isError).toBe(true);
    expect(bashEscape.content).toMatch(/escapes the workspace root/i);
    expect(spawnCalls).toHaveLength(spawnBaseline);

    const bashInside = await execute(session.sessionId, "bash_persistent", {
      action: "reset",
    });
    expect(bashInside.isError).toBe(false);
    expect(isInside(workspaceA, String(bashInside.meta?.cwd))).toBe(true);
    expect(spawnCalls).toHaveLength(spawnBaseline + 1);
    expect(isInside(workspaceA, String(spawnCalls.at(-1)?.request.cwd))).toBe(true);

    const ptyEscape = await execute(session.sessionId, "pty", {
      action: "open",
      argv: ["/bin/sh", "-i"],
      cwd: workspaceB,
    });
    expect(ptyEscape.isError).toBe(true);
    expect(ptyEscape.content).toMatch(/escapes the workspace root/i);

    const ptyBaseline = spawnCalls.length;
    const ptyInside = await execute(session.sessionId, "pty", {
      action: "open",
      argv: ["/bin/sh", "-i"],
    });
    expect(ptyInside.isError).toBe(false);
    expect(spawnCalls).toHaveLength(ptyBaseline + 1);
    expect(isInside(workspaceA, String(spawnCalls.at(-1)?.request.cwd))).toBe(true);

    const jobEscape = await execute(session.sessionId, "job_create", {
      argv: [process.execPath, "-e", "process.exit(0)"],
      cwd: workspaceB,
    });
    expect(jobEscape.isError).toBe(true);
    expect(jobHarness.calls).toHaveLength(0);

    const jobInside = await execute(session.sessionId, "job_create", {
      argv: [process.execPath, "-e", "process.exit(0)"],
    });
    expect(jobInside.isError).toBe(false);
    expect(jobHarness.calls).toHaveLength(1);
    expect(isInside(workspaceA, String(jobHarness.calls[0].cwd))).toBe(true);
  });

  it("runs all tools inside an allowed workspace root outside the configured root", async () => {
    const session = await sessions.createSession({
      title: "bound-external",
      workspaceId: externalWorkspaceId,
    });

    const shellResult = await execute(session.sessionId, "shell", {
      argv: ["node", "-e", "process.stdout.write(process.cwd())"],
    });
    expect(shellResult.isError).toBe(false);
    expect(isInside(externalRoot, String(shellResult.meta?.cwd))).toBe(true);
    expect(isInside(configuredRoot, String(shellResult.meta?.cwd))).toBe(false);
    expect(shellResult.content).toContain(externalRoot);

    const replaceTarget = join(externalRoot, "replace.txt");
    await writeFile(replaceTarget, "before", "utf8");
    const replaceResult = await execute(session.sessionId, "str_replace", {
      path: "replace.txt",
      old_str: "before",
      new_str: "after",
    });
    expect(replaceResult.isError).toBe(false);
    expect(replaceResult.meta?.workspace).toBe(externalRoot);
    expect(await readFile(replaceTarget, "utf8")).toBe("after");
    expect(existsSync(join(configuredRoot, "replace.txt"))).toBe(false);

    const patchResult = await execute(session.sessionId, "apply_patch", {
      input: [
        "*** Begin Patch",
        "*** Add File: patched.txt",
        "+external patch",
        "*** End Patch",
        "",
      ].join("\n"),
    });
    expect(patchResult.isError).toBe(false);
    expect(patchResult.meta?.workspace).toBe(externalRoot);
    expect(await readFile(join(externalRoot, "patched.txt"), "utf8")).toContain(
      "external patch",
    );
    expect(existsSync(join(configuredRoot, "patched.txt"))).toBe(false);

    const bashResult = await execute(session.sessionId, "bash_persistent", {
      action: "reset",
    });
    expect(bashResult.isError).toBe(false);
    expect(isInside(externalRoot, String(bashResult.meta?.cwd))).toBe(true);
    expect(isInside(externalRoot, String(spawnCalls.at(-1)?.request.cwd))).toBe(true);

    const ptyResult = await execute(session.sessionId, "pty", {
      action: "open",
      argv: ["/bin/sh", "-i"],
    });
    expect(ptyResult.isError).toBe(false);
    expect(isInside(externalRoot, String(spawnCalls.at(-1)?.request.cwd))).toBe(true);

    const jobResult = await execute(session.sessionId, "job_create", {
      argv: [process.execPath, "-e", "process.exit(0)"],
    });
    expect(jobResult.isError).toBe(false);
    expect(jobHarness.calls).toHaveLength(1);
    expect(isInside(externalRoot, String(jobHarness.calls[0].cwd))).toBe(true);
    expect(isInside(configuredRoot, String(jobHarness.calls[0].cwd))).toBe(false);
  });

  it("fails closed for unknown, deleted, and symlink-swapped workspace bindings and falls back only when unscoped", async () => {
    const contexts: Array<Record<string, any>> = [];
    disposers.push(
      tools.register(
        new ProbeTool("probe", (_args, context) => {
          contexts.push(context as unknown as Record<string, any>);
          return { content: "probe-ok" };
        }),
      ),
    );

    const unknownSession = await sessions.createSession({
      title: "unknown-workspace",
      workspaceId: "workspace-missing",
    });
    const unknownResult = await execute(unknownSession.sessionId, "probe");
    expect(unknownResult.isError).toBe(true);
    expect(unknownResult.content).toMatch(/workspace-missing|not found/i);
    expect(contexts).toHaveLength(0);

    const deletedRoot = join(configuredRoot, "deleted-workspace");
    await mkdir(deletedRoot);
    const deleted = await registry.create({
      path: deletedRoot,
      title: "Deleted",
    });
    const deletedSession = await sessions.createSession({
      title: "deleted-workspace",
      workspaceId: deleted.workspace.workspaceId,
    });
    await registry.delete(deleted.workspace.workspaceId);
    const deletedResult = await execute(deletedSession.sessionId, "probe");
    expect(deletedResult.isError).toBe(true);
    expect(contexts).toHaveLength(0);

    const swapRoot = join(configuredRoot, "swap-workspace");
    await mkdir(swapRoot);
    const swapped = await registry.create({ path: swapRoot, title: "Swap" });
    const swappedSession = await sessions.createSession({
      title: "swapped-workspace",
      workspaceId: swapped.workspace.workspaceId,
    });
    const moved = join(outsidePolicy, "moved-workspace");
    await rename(swapRoot, moved);
    await symlink(moved, swapRoot, "dir");
    const swapResult = await execute(swappedSession.sessionId, "probe");
    expect(swapResult.isError).toBe(true);
    expect(swapResult.content).toMatch(/outside the configured allowed roots/i);
    expect(contexts).toHaveLength(0);

    const unscoped = await sessions.createSession({ title: "unscoped" });
    const unscopedResult = await execute(unscoped.sessionId, "probe");
    expect(unscopedResult.isError).toBe(false);
    expect(contexts).toHaveLength(1);
    expect(contexts[0].workspaceRoot).toBe(configuredRoot);
    expect(
      isInside(
        join(configuredRoot, ".harness", "sessions"),
        String(contexts[0].workingDirectory),
      ),
    ).toBe(true);
  });

  it("does not resolve a workspace directory removed from disk and falls back nowhere", async () => {
    const removedRoot = join(configuredRoot, "removed-workspace");
    await mkdir(removedRoot);
    const removed = await registry.create({
      path: removedRoot,
      title: "Removed",
    });
    const session = await sessions.createSession({
      title: "removed-workspace",
      workspaceId: removed.workspace.workspaceId,
    });
    await rm(removedRoot, { recursive: true, force: true });

    const probe = new ProbeTool("probe-removed", () => ({ content: "unexpected" }));
    disposers.push(tools.register(probe));
    const result = await execute(session.sessionId, "probe-removed");
    expect(result.isError).toBe(true);
    expect(probe.calls).toBe(0);
  });
});
