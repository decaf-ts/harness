import "reflect-metadata";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { postJson, request } from "./server-support";
import { libService } from "./terminal-server-support";
import {
  bearer,
  bootGitServer,
  createWorkspace,
  gitCommand,
  GIT_PLUGIN,
} from "./git-server-support";
import { PollGuard } from "../../../plugins/git/src/backend/poll-guard";
import { GIT_WORKSPACE_UPDATES } from "../../../plugins/git/src/shared/contracts";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { CONNECTION_TYPE, updateTopic, type ConnectionType } from "../../../src/shared/updates";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "git-branches-token";
const rootDir = mkdtempSync(join(tmpdir(), "harness-git-branches-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-git-branches-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__SANDBOX__MODE = "workspace-write";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface LibTool {
  name: string;
  requiresApproval: boolean;
  execute(
    args: Record<string, any>,
    context: Record<string, any>
  ): Promise<{ content: string } | string>;
}

interface LibToolRegistryLike {
  get(name: string): LibTool | undefined;
  list(): Array<{ name: string }>;
}

function seed(dir: string, files: Record<string, string> = { "a.txt": "a\n" }): string {
  mkdirSync(dir, { recursive: true });
  gitCommand(dir, "init", "-q", "-b", "main");
  gitCommand(dir, "config", "user.name", "Test User");
  gitCommand(dir, "config", "user.email", "test@example.com");
  for (const [path, content] of Object.entries(files)) writeFileSync(join(dir, path), content);
  gitCommand(dir, "add", ".");
  gitCommand(dir, "commit", "-q", "-m", "initial");
  return gitCommand(dir, "rev-parse", "HEAD").trim();
}

describe("harness server integration: git branches, worktrees, events and tool", () => {
  let baseUrl = "";
  let server: Awaited<ReturnType<typeof bootGitServer>["server"]>;

  beforeAll(async () => {
    const booted = await bootGitServer("git-branches", { profile: "web" });
    server = booted.server;
    baseUrl = booted.baseUrl;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(rootDir);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__SANDBOX__MODE;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    delete process.env.HARNESS__GIT__POLL_MS;
  });

  async function workspaceFor(dir: string): Promise<string> {
    return createWorkspace(baseUrl, dir, TOKEN);
  }

  function endpoints(workspaceId: string) {
    const headers = bearer(TOKEN);
    const url = (suffix: string) =>
      `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;
    return {
      headers,
      url,
      get: (suffix: string) => request<Record<string, any>>(url(suffix), { headers }),
      post: (suffix: string, body: unknown) =>
        postJson<Record<string, any>>(url(suffix), body, headers),
    };
  }

  test("C13 a guarded switch refuses with stable codes", async () => {
    const conflictsRepo = join(rootDir, "c13-conflicts");
    seed(conflictsRepo);
    gitCommand(conflictsRepo, "checkout", "-q", "-b", "other");
    writeFileSync(join(conflictsRepo, "a.txt"), "other\n");
    gitCommand(conflictsRepo, "commit", "-qam", "other");
    gitCommand(conflictsRepo, "checkout", "-q", "main");
    writeFileSync(join(conflictsRepo, "a.txt"), "main\n");
    gitCommand(conflictsRepo, "commit", "-qam", "main");
    try {
      gitCommand(conflictsRepo, "merge", "other");
    } catch {
      // expected conflict
    }
    const conflictsId = await workspaceFor(conflictsRepo);
    const conflictsApi = endpoints(conflictsId);
    const before = gitCommand(conflictsRepo, "rev-parse", "HEAD").trim();
    const conflictResult = await conflictsApi.post("switch", { branch: "other" });
    expect(conflictResult.status).toBe(201);
    expect(conflictResult.body).toMatchObject({
      ok: false,
      error: { code: "conflicts-present" },
    });
    expect(gitCommand(conflictsRepo, "rev-parse", "HEAD").trim()).toBe(before);

    const operationRepo = join(rootDir, "c13-operation");
    seed(operationRepo);
    gitCommand(operationRepo, "branch", "other");
    writeFileSync(join(operationRepo, ".git", "MERGE_HEAD"), "deadbeef\n");
    const operationApi = endpoints(await workspaceFor(operationRepo));
    expect((await operationApi.post("switch", { branch: "other" })).body).toMatchObject({
      ok: false,
      error: { code: "operation-in-progress" },
    });

    const otherWorktreeRepo = join(rootDir, "c13-other-wt");
    seed(otherWorktreeRepo);
    gitCommand(otherWorktreeRepo, "branch", "elsewhere");
    gitCommand(
      otherWorktreeRepo,
      "worktree",
      "add",
      join(rootDir, "c13-linked"),
      "elsewhere"
    );
    const otherWorktreeApi = endpoints(await workspaceFor(otherWorktreeRepo));
    expect((await otherWorktreeApi.post("switch", { branch: "elsewhere" })).body).toMatchObject({
      ok: false,
      error: { code: "branch-in-other-worktree" },
    });

    const trackedRepo = join(rootDir, "c13-tracked");
    seed(trackedRepo, { "a.txt": "base\n" });
    gitCommand(trackedRepo, "checkout", "-q", "-b", "target");
    writeFileSync(join(trackedRepo, "a.txt"), "target\n");
    writeFileSync(join(trackedRepo, "second.txt"), "target2\n");
    gitCommand(trackedRepo, "add", ".");
    gitCommand(trackedRepo, "commit", "-qm", "target");
    gitCommand(trackedRepo, "checkout", "-q", "main");
    writeFileSync(join(trackedRepo, "a.txt"), "local change\n");
    writeFileSync(join(trackedRepo, "second.txt"), "local2\n");
    const trackedApi = endpoints(await workspaceFor(trackedRepo));
    const trackedBefore = gitCommand(trackedRepo, "rev-parse", "HEAD").trim();
    const tracked = await trackedApi.post("switch", { branch: "target" });
    expect(tracked.body).toMatchObject({
      ok: false,
      error: {
        code: "tracked-changes-would-be-overwritten",
        paths: expect.arrayContaining(["a.txt"]),
      },
    });
    expect(gitCommand(trackedRepo, "rev-parse", "HEAD").trim()).toBe(trackedBefore);

    const untrackedRepo = join(rootDir, "c13-untracked");
    seed(untrackedRepo);
    gitCommand(untrackedRepo, "checkout", "-q", "-b", "target");
    writeFileSync(join(untrackedRepo, "untracked.txt"), "from target\n");
    gitCommand(untrackedRepo, "add", ".");
    gitCommand(untrackedRepo, "commit", "-qm", "target adds untracked");
    gitCommand(untrackedRepo, "checkout", "-q", "main");
    writeFileSync(join(untrackedRepo, "untracked.txt"), "local untracked\n");
    const untrackedApi = endpoints(await workspaceFor(untrackedRepo));
    const untrackedBefore = gitCommand(untrackedRepo, "rev-parse", "HEAD").trim();
    const untracked = await untrackedApi.post("switch", { branch: "target" });
    expect(untracked.body).toMatchObject({
      ok: false,
      error: {
        code: "untracked-changes-would-be-overwritten",
        paths: ["untracked.txt"],
      },
    });
    expect(gitCommand(untrackedRepo, "rev-parse", "HEAD").trim()).toBe(untrackedBefore);

    const simpleRepo = join(rootDir, "c13-simple");
    seed(simpleRepo);
    gitCommand(simpleRepo, "branch", "valid");
    const simpleApi = endpoints(await workspaceFor(simpleRepo));
    expect((await simpleApi.post("switch", { branch: "nope" })).body).toMatchObject({
      ok: false,
      error: { code: "target-branch-not-found" },
    });
    expect((await simpleApi.post("switch", { branch: "bad name" })).body).toMatchObject({
      ok: false,
      error: { code: "invalid-branch-name" },
    });
  });

  test("C14 a branch is created from the current commit", async () => {
    const repo = join(rootDir, "c14");
    const head = seed(repo);
    const api = endpoints(await workspaceFor(repo));
    const created = await api.post("create-branch", { name: "feature/new" });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ ok: true, branch: "feature/new" });
    expect(gitCommand(repo, "rev-parse", "--abbrev-ref", "HEAD").trim()).toBe(
      "feature/new"
    );
    expect(gitCommand(repo, "rev-parse", "HEAD").trim()).toBe(head);
    expect((await api.post("create-branch", { name: "feature/new" })).body).toMatchObject({
      ok: false,
      error: { code: "branch-already-exists" },
    });
    expect((await api.post("create-branch", { name: "bad..name" })).body).toMatchObject({
      ok: false,
      error: { code: "invalid-branch-name" },
    });
  });

  test("C15 worktrees are created in the configured folder", async () => {
    const repo = join(rootDir, "c15");
    seed(repo);
    const workspaceId = await workspaceFor(repo);
    const api = endpoints(workspaceId);
    const added = await api.post("worktree-add", { name: "alpha" });
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({
      ok: true,
      name: "alpha",
      branch: "wt/alpha",
      path: join(repo, ".harness", "worktrees", "alpha"),
    });
    expect(added.body.warning).toBeUndefined();
    const second = await api.post("worktree-add", { name: "beta" });
    expect(second.status).toBe(201);
    const ignore = readFileSync(join(repo, ".gitignore"), "utf8");
    expect(ignore.split(/\r?\n/).filter((line) => line === "/.harness/worktrees/")).toHaveLength(1);
    expect(existsSync(added.body.path)).toBe(true);

    const originFallback = await api.post("worktree-add", {
      name: "gamma",
      baseRef: "origin/HEAD",
    });
    expect(originFallback.status).toBe(201);
    expect(originFallback.body.ok).toBe(true);

    const badBase = await api.post("worktree-add", {
      name: "delta",
      baseRef: "no-such-ref",
    });
    expect(badBase.body).toMatchObject({
      ok: false,
      error: { code: "base-ref-not-found" },
    });
    expect((await api.post("worktree-add", { name: "!!!" })).body).toMatchObject({
      ok: false,
      error: { code: "invalid-worktree-name" },
    });
    expect((await api.post("worktree-add", { name: "alpha" })).body).toMatchObject({
      ok: false,
      error: { code: "worktree-already-exists" },
    });

    const absoluteRepo = join(rootDir, "c15-absolute");
    seed(absoluteRepo);
    const absoluteBase = join(rootDir, "absolute-worktrees");
    const absoluteApi = endpoints(await workspaceFor(absoluteRepo));
    const configured = await postJson<Record<string, any>>(
      `${baseUrl}/plugins/${encodeURIComponent(GIT_PLUGIN)}/config`,
      { worktreesPath: absoluteBase },
      bearer(TOKEN)
    );
    expect(configured.status).toBe(201);
    const absoluteAdded = await absoluteApi.post("worktree-add", { name: "epsilon" });
    expect(absoluteAdded.status).toBe(201);
    expect(absoluteAdded.body.ok).toBe(true);
    expect(absoluteAdded.body.path.startsWith(absoluteBase)).toBe(true);
    expect(absoluteAdded.body.path.endsWith("epsilon")).toBe(true);
    expect(existsSync(join(absoluteRepo, ".gitignore"))).toBe(false);
    const config = await absoluteApi.get("config");
    expect(config.body.worktreesHome).toBe(absoluteAdded.body.path.slice(0, -"/epsilon".length));
    await postJson(
      `${baseUrl}/plugins/${encodeURIComponent(GIT_PLUGIN)}/config`,
      { worktreesPath: ".harness/worktrees" },
      bearer(TOKEN)
    );
  });

  test("C16 only managed worktrees are removed", async () => {
    const repo = join(rootDir, "c16");
    seed(repo);
    const workspaceId = await workspaceFor(repo);
    const api = endpoints(workspaceId);
    const created = await api.post("worktree-add", { name: "kept" });
    expect(created.body.ok).toBe(true);
    const worktreePath = created.body.path;

    expect((await api.post("worktree-remove", { worktreePath: repo })).body).toMatchObject({
      ok: false,
      error: { code: "worktree-is-main" },
    });
    execFileSync("git", ["-C", repo, "worktree", "add", join(rootDir, "c16-by-hand"), "-b", "by-hand"]);
    const listed = (await api.get("worktrees")).body.worktrees as Array<{ branch: string; managed: boolean }>;
    expect(listed.map((row) => `${row.branch}:${row.managed}`).sort()).toEqual(
      expect.arrayContaining(["by-hand:false", "wt/kept:true"])
    );
    const unmanaged = join(rootDir, "unmanaged-dir");
    mkdirSync(unmanaged);
    expect((await api.post("worktree-remove", { worktreePath: unmanaged })).body).toMatchObject({
      ok: false,
      error: { code: "worktree-not-found" },
    });
    const linked = join(rootDir, "c16-link");
    symlinkSync(worktreePath, linked);
    expect((await api.post("worktree-remove", { worktreePath: linked })).body).toMatchObject({
      ok: false,
      error: { code: "worktree-not-found" },
    });

    writeFileSync(join(worktreePath, "dirty.txt"), "dirty\n");
    expect((await api.post("worktree-remove", { worktreePath })).body).toMatchObject({
      ok: false,
      error: { code: "worktree-dirty" },
    });
    // A bare force accepts nothing.
    expect((await api.post("worktree-remove", { worktreePath, force: true })).body).toMatchObject({
      ok: false,
      error: { code: "worktree-dirty", losses: ["uncommitted-files"] },
    });
    const forced = await api.post("worktree-remove", {
      worktreePath,
      acceptLosses: ["uncommitted-files"],
      deleteBranch: false,
    });
    expect(forced.status).toBe(201);
    expect(forced.body).toEqual({ ok: true });
    expect(existsSync(worktreePath)).toBe(false);
    expect(
      gitCommand(repo, "rev-parse", "--verify", "--quiet", "refs/heads/wt/kept")
        .length
    ).toBeGreaterThan(0);

    const branchDeleted = await api.post("worktree-add", { name: "gone" });
    const gonePath = branchDeleted.body.path;
    const purged = await api.post("worktree-remove", {
      worktreePath: gonePath,
      deleteBranch: true,
    });
    expect(purged.body).toEqual({ ok: true });
    let branchExists = true;
    try {
      gitCommand(repo, "rev-parse", "--verify", "--quiet", "refs/heads/wt/gone");
    } catch {
      branchExists = false;
    }
    expect(branchExists).toBe(false);

    gitCommand(repo, "branch", "feature");
    mkdirSync(join(repo, ".harness", "worktrees"), { recursive: true });
    const manualPath = join(repo, ".harness", "worktrees", "manual");
    gitCommand(repo, "worktree", "add", manualPath, "feature");
    const manual = await api.post("worktree-remove", {
      worktreePath: manualPath,
      deleteBranch: true,
    });
    expect(manual.body).toEqual({ ok: true });
    expect(
      gitCommand(repo, "rev-parse", "--verify", "--quiet", "refs/heads/feature")
        .length
    ).toBeGreaterThan(0);
  });

  const follow = (type: ConnectionType) =>
    new ConnectionAdapter(type, { baseUrl, token: () => TOKEN });

  describe.each([CONNECTION_TYPE.SSE, CONNECTION_TYPE.WEBSOCKET])("%s", (type) => {
    test("C17 outside changes reach the page", async () => {
      const repo = join(rootDir, `c17-${type}`);
      seed(repo);
      const workspaceId = await workspaceFor(repo);
      process.env.HARNESS__GIT__POLL_MS = "60";
      const adapter = follow(type);
      let times = 0;
      const stop = adapter.item(GIT_WORKSPACE_UPDATES, workspaceId, () => times++);
      const branchService = await libService<any>("harness-git-branch");
      try {
        await waitFor(async () => times, (count) => count >= 1, 4000, 10);
        // Let the first run of the poll tell too, so the counts below are the changes of the shell.
        await new Promise((resolve) => setTimeout(resolve, 300));
        expect(branchService.events.size).toBe(1);
        const before = times;
        gitCommand(repo, "checkout", "-q", "-b", "shell-branch");
        await waitFor(async () => times, (count) => count > before, 4000, 10);
        expect((await endpoints(workspaceId).get("status")).body.branch).toBe("shell-branch");
        const afterSwitch = times;
        gitCommand(repo, "commit", "-q", "--allow-empty", "-m", "shell commit");
        await waitFor(async () => times, (count) => count > afterSwitch, 4000, 10);
        const afterCommit = times;
        gitCommand(repo, "worktree", "add", "-b", "shell-wt", join(rootDir, `c17-${type}-shell-wt`));
        await waitFor(async () => times, (count) => count > afterCommit, 4000, 10);
      } finally {
        stop();
        await waitFor(async () => branchService.events.size, (size) => size === 0, 4000, 10);
        expect(branchService.events.size).toBe(0);
      }
    });
  });

  test("C17 two pages share one poll", async () => {
    const repo = join(rootDir, "c17-shared");
    seed(repo);
    const workspaceId = await workspaceFor(repo);
    process.env.HARNESS__GIT__POLL_MS = "60";
    const one = follow(CONNECTION_TYPE.SSE);
    const two = follow(CONNECTION_TYPE.WEBSOCKET);
    let first = 0;
    let second = 0;
    const stopOne = one.item(GIT_WORKSPACE_UPDATES, workspaceId, () => first++);
    const stopTwo = two.item(GIT_WORKSPACE_UPDATES, workspaceId, () => second++);
    const branchService = await libService<any>("harness-git-branch");
    try {
      await waitFor(async () => [first, second], ([a, b]) => a >= 1 && b >= 1, 4000, 10);
      expect(branchService.events.size).toBe(1);
    } finally {
      stopOne();
      stopTwo();
      await waitFor(async () => branchService.events.size, (size) => size === 0, 4000, 10);
      expect(branchService.events.size).toBe(0);
    }
  });

  test("C17 an unknown workspace is refused", async () => {
    const topic = `${updateTopic(GIT_WORKSPACE_UPDATES, "missing-workspace")}.*`;
    const answer = await postJson<Record<string, any>>(
      `${baseUrl}/updates/subscribe`,
      { topics: [topic] },
      bearer(TOKEN)
    );
    expect([answer.status, answer.body.topics]).toEqual([201, []]);
    await new Promise((resolve) => setTimeout(resolve, 200));
    const branchService = await libService<any>("harness-git-branch");
    expect(branchService.events.size).toBe(0);
    await postJson(`${baseUrl}/updates/unsubscribe`, {}, bearer(TOKEN));
  });

  test("C17 the old stream is gone", async () => {
    const repo = join(rootDir, "c17-gone");
    seed(repo);
    const workspaceId = await workspaceFor(repo);
    const response = await request(
      `${baseUrl}/workspaces/${workspaceId}/git/events`,
      { headers: bearer(TOKEN) }
    );
    expect(response.status).toBe(404);
  });

  test("C17 polls never overlap", async () => {
    let active = 0;
    let maxActive = 0;
    let runs = 0;
    const guard = new PollGuard({
      intervalMs: 5,
      deadlineMs: Number.MAX_SAFE_INTEGER,
      maxBackoffMs: 5,
      onRun: async () => {
        runs += 1;
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 25));
        active -= 1;
      },
    });
    guard.start();
    await new Promise((resolve) => setTimeout(resolve, 80));
    guard.stop();
    const snapshot = runs;
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(maxActive).toBe(1);
    expect(runs).toBe(snapshot);
    expect(snapshot).toBeGreaterThan(0);
  });

  test("C18 the worktree tool follows its setting and the sandbox", async () => {
    const repo = join(rootDir, "c18");
    seed(repo);
    await workspaceFor(repo);
    const tools = await libService<LibToolRegistryLike>("harness-tools");
    const headers = bearer(TOKEN);
    expect(tools.get("git_worktree")).toBeUndefined();

    const enabled = await postJson<Record<string, any>>(
      `${baseUrl}/plugins/${encodeURIComponent(GIT_PLUGIN)}/config`,
      { agentTool: true },
      headers
    );
    expect(enabled.status).toBe(201);
    const tool = await waitFor(
      async () => tools.get("git_worktree"),
      (found) => found !== undefined,
      4000
    );
    expect(tool?.requiresApproval).toBe(true);
    const context = {
      sessionId: "session-c18",
      workspaceRoot: repo,
      workingDirectory: repo,
    };
    const createdRaw = await tool!.execute(
      { action: "create", name: "agent-wt" },
      context
    );
    const created = JSON.parse(
      typeof createdRaw === "string" ? createdRaw : createdRaw.content
    );
    expect(created.ok).toBe(true);
    expect(created.name).toBe("agent-wt");
    expect(created.branch).toBe("wt/agent-wt");
    expect(existsSync(created.path)).toBe(true);
    const registry = await libService<any>("harness-workspace-registry");
    const listedWorkspaces = await registry.list();
    expect(
      listedWorkspaces.some(
        (view: Record<string, any>) =>
          String(view.path) === realpathSync(created.path)
      )
    ).toBe(true);

    const sandbox = await libService<any>("harness-sandbox-policy");
    sandbox.configure({ defaultMode: "read-only", workspaceRoot: repo });
    await expect(
      tool!.execute({ action: "create", name: "blocked" }, context)
    ).rejects.toThrow(/sandbox: file access denied under read-only mode/);
    await expect(
      tool!.execute({ action: "remove", worktreePath: created.path }, context)
    ).rejects.toThrow(/sandbox: file access denied under read-only mode/);
    expect(existsSync(created.path)).toBe(true);

    sandbox.configure({ defaultMode: "workspace-write", workspaceRoot: repo });
    writeFileSync(join(created.path, "dirty.txt"), "dirty\n");
    const refusedRaw = await tool!.execute(
      { action: "remove", worktreePath: created.path, force: true },
      context
    );
    expect(
      JSON.parse(typeof refusedRaw === "string" ? refusedRaw : refusedRaw.content)
    ).toMatchObject({ ok: false, losses: ["uncommitted-files"] });
    const removedRaw = await tool!.execute(
      {
        action: "remove",
        worktreePath: created.path,
        deleteBranch: true,
        acceptLosses: ["uncommitted-files"],
      },
      context
    );
    const removed = JSON.parse(
      typeof removedRaw === "string" ? removedRaw : removedRaw.content
    );
    expect(removed).toEqual({ ok: true, removed: created.path });
    expect(existsSync(created.path)).toBe(false);
    const after = await registry.list();
    expect(
      after.some(
        (view: Record<string, any>) =>
          String(view.path) === realpathSync(repo) &&
          String(view.title).includes("agent")
      )
    ).toBe(false);
    expect(
      after.some(
        (view: Record<string, any>) =>
          String(view.path).endsWith("agent-wt")
      )
    ).toBe(false);

    const disabled = await postJson<Record<string, any>>(
      `${baseUrl}/plugins/${encodeURIComponent(GIT_PLUGIN)}/config`,
      { agentTool: false },
      headers
    );
    expect(disabled.status).toBe(201);
    await waitFor(
      async () => tools.get("git_worktree"),
      (found) => found === undefined,
      4000
    );
    expect(tools.get("git_worktree")).toBeUndefined();
  });
});
