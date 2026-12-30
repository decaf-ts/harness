import "reflect-metadata";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request } from "./server-support";
import {
  bearer,
  bootGitServer,
  createWorkspace,
  gitCommand,
} from "./git-server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "git-write-token";
const rootDir = mkdtempSync(join(tmpdir(), "harness-git-write-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-git-write-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function seed(dir: string, files: Record<string, string>): string {
  mkdirSync(dir, { recursive: true });
  gitCommand(dir, "init", "-q", "-b", "main");
  gitCommand(dir, "config", "user.name", "Test User");
  gitCommand(dir, "config", "user.email", "test@example.com");
  for (const [path, content] of Object.entries(files)) {
    writeFileSync(join(dir, path), content);
  }
  gitCommand(dir, "add", ".");
  gitCommand(dir, "commit", "-q", "-m", "initial");
  return gitCommand(dir, "rev-parse", "HEAD").trim();
}

function nonLoopbackIPv4(): string | undefined {
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) return entry.address;
    }
  }
  return undefined;
}

describe("harness server integration: git plugin writes", () => {
  let baseUrl = "";
  let server: Awaited<ReturnType<typeof bootGitServer>["server"]> | undefined;

  beforeAll(async () => {
    const booted = await bootGitServer("git-write");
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
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  test("C7 paths hashes and revisions are validated and a literal pathspec stages that file", async () => {
    const repo = join(rootDir, "validation");
    seed(repo, { "a.txt": "a\n" });
    writeFileSync(join(repo, ":(top)x"), "weird\n");
    const workspaceId = await createWorkspace(baseUrl, repo, TOKEN);
    const headers = bearer(TOKEN);
    const url = (suffix: string) =>
      `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;
    const get = (suffix: string) => request<Record<string, any>>(url(suffix), { headers });
    const post = (suffix: string, body: unknown) =>
      postJson<Record<string, any>>(url(suffix), body, headers);

    for (const invalid of ["/etc/passwd", "../x", "a\0b", "a".repeat(4097)]) {
      expect((await get(`file?path=${encodeURIComponent(invalid)}`)).status).toBe(400);
      expect((await get(`diff?path=${encodeURIComponent(invalid)}`)).status).toBe(400);
      expect((await get(`show?rev=HEAD&path=${encodeURIComponent(invalid)}`)).status).toBe(400);
      expect((await get(`lines?path=${encodeURIComponent(invalid)}`)).status).toBe(400);
      expect((await get(`blame?path=${encodeURIComponent(invalid)}&line=1`)).status).toBe(400);
      expect((await post("discard", { path: invalid })).status).toBe(400);
      expect((await post("stage", { path: invalid })).status).toBe(400);
    }
    expect((await get("commit-diff?hash=--output=x")).status).toBe(400);
    expect((await post("revert", { hash: "--output=x" })).status).toBe(400);
    expect((await post("cherry-pick", { hash: "--output=x" })).status).toBe(400);
    expect((await get("show?rev=HEAD~1&path=a.txt")).status).toBe(400);
    expect((await get("show?rev=main:x&path=a.txt")).status).toBe(400);

    const staged = await post("stage", { path: ":(top)x" });
    expect(staged.status).toBe(201);
    expect(staged.body).toEqual({ ok: true });
    const status = await get("status");
    expect(
      status.body.entries.find((entry: Record<string, any>) => entry.path === ":(top)x")
    ).toMatchObject({ xy: "A " });
    expect(
      status.body.entries.some((entry: Record<string, any>) => entry.path === "x")
    ).toBe(false);
  });

  test("C6 an unlisted repository is refused on discard without touching the file", async () => {
    const repo = join(rootDir, "discard-guard");
    seed(repo, { "a.txt": "clean\n" });
    writeFileSync(join(repo, "a.txt"), "dirty\n");
    const workspaceId = await createWorkspace(baseUrl, repo, TOKEN);
    const headers = bearer(TOKEN);
    const refused = await postJson<Record<string, any>>(
      `${baseUrl}/workspaces/${workspaceId}/git/discard`,
      { path: "a.txt", repo: join(rootDir, "outside") },
      headers
    );
    expect(refused.status).toBe(400);
    expect(readFileSync(join(repo, "a.txt"), "utf8")).toBe("dirty\n");
    const refusedWorktree = await postJson<Record<string, any>>(
      `${baseUrl}/workspaces/${workspaceId}/git/discard`,
      { path: "a.txt", worktree: join(rootDir, "outside") },
      headers
    );
    expect(refusedWorktree.status).toBe(400);
    expect(readFileSync(join(repo, "a.txt"), "utf8")).toBe("dirty\n");
  });

  test("C11 writes change the repository and commits run hooks", async () => {
    const repo = join(rootDir, "writes");
    const first = seed(repo, {
      "a.txt": "a\n",
      "b.txt": "b\n",
      "c.txt": "c\n",
      "revert.txt": "revert me\n",
    });
    const workspaceId = await createWorkspace(baseUrl, repo, TOKEN);
    const headers = bearer(TOKEN);
    const url = (suffix: string) =>
      `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;
    const post = (suffix: string, body: unknown) =>
      postJson<Record<string, any>>(url(suffix), body, headers);

    writeFileSync(join(repo, "a.txt"), "a changed\n");
    writeFileSync(join(repo, "b.txt"), "b changed\n");

    expect((await post("stage", { path: "a.txt" })).status).toBe(201);
    let status = await request<Record<string, any>>(url("status"), { headers });
    const byPath = (entries: Array<Record<string, any>>) =>
      new Map(entries.map((entry) => [entry.path, entry.xy]));
    expect(byPath(status.body.entries).get("a.txt")).toBe("M ");
    expect(byPath(status.body.entries).get("b.txt")).toBe(" M");

    expect((await post("unstage", { path: "a.txt" })).status).toBe(201);
    status = await request<Record<string, any>>(url("status"), { headers });
    expect(byPath(status.body.entries).get("a.txt")).toBe(" M");

    expect((await post("stage", {})).status).toBe(201);
    status = await request<Record<string, any>>(url("status"), { headers });
    expect(byPath(status.body.entries).get("a.txt")).toBe("M ");
    expect(byPath(status.body.entries).get("b.txt")).toBe("M ");

    expect((await post("unstage", {})).status).toBe(201);
    status = await request<Record<string, any>>(url("status"), { headers });
    expect(byPath(status.body.entries).get("a.txt")).toBe(" M");
    expect(byPath(status.body.entries).get("b.txt")).toBe(" M");

    const hookMarker = join(rootDir, "hook-marker");
    const hooks = join(repo, ".git", "hooks");
    mkdirSync(hooks, { recursive: true });
    const hook = join(hooks, "pre-commit");
    writeFileSync(hook, `#!/bin/sh\ntouch "${hookMarker}"\nexit 0\n`);
    chmodSync(hook, 0o755);
    await post("stage", {});
    const committed = await post("commit", { message: "first change" });
    expect(committed.status).toBe(201);
    expect(existsSync(hookMarker)).toBe(true);
    expect(gitCommand(repo, "log", "-1", "--pretty=%s").trim()).toBe("first change");
    expect(
      gitCommand(repo, "log", "-1", "--pretty=%an <%ae>").trim()
    ).toBe("Test User <test@example.com>");

    writeFileSync(join(repo, "a.txt"), "a dash\n");
    await post("stage", {});
    const dash = await post("commit", { message: "-leading message" });
    expect(dash.status).toBe(201);
    expect(gitCommand(repo, "log", "-1", "--pretty=%s").trim()).toBe(
      "-leading message"
    );
    const beforeFailure = gitCommand(repo, "rev-parse", "HEAD").trim();

    writeFileSync(hook, `#!/bin/sh\necho "hook refused" >&2\nexit 1\n`);
    chmodSync(hook, 0o755);
    writeFileSync(join(repo, "a.txt"), "a refused\n");
    await post("stage", {});
    const refused = await post("commit", { message: "should fail" });
    expect(refused.status).toBe(502);
    expect(refused.text).toContain("hook refused");
    expect(gitCommand(repo, "rev-parse", "HEAD").trim()).toBe(beforeFailure);
    status = await request<Record<string, any>>(url("status"), { headers });
    expect(byPath(status.body.entries).get("a.txt")).toBe("M ");

    writeFileSync(hook, `#!/bin/sh\nexit 0\n`);
    chmodSync(hook, 0o755);

    writeFileSync(join(repo, "b.txt"), "b discarded\n");
    expect((await post("discard", { path: "b.txt" })).status).toBe(201);
    expect(readFileSync(join(repo, "b.txt"), "utf8")).toBe("b changed\n");

    writeFileSync(join(repo, "revert.txt"), "reverted\n");
    await post("stage", { path: "revert.txt" });
    expect((await post("commit", { message: "revert target" })).status).toBe(201);
    const revertTarget = gitCommand(repo, "rev-parse", "HEAD").trim();
    expect((await post("revert", { hash: revertTarget })).status).toBe(201);
    expect(readFileSync(join(repo, "revert.txt"), "utf8")).toBe("revert me\n");

    gitCommand(repo, "checkout", "-q", "-b", "feature");
    writeFileSync(join(repo, "picked.txt"), "picked\n");
    gitCommand(repo, "add", "picked.txt");
    gitCommand(repo, "commit", "-q", "-m", "feature commit");
    const featureHash = gitCommand(repo, "rev-parse", "HEAD").trim();
    gitCommand(repo, "checkout", "-q", "main");
    expect((await post("cherry-pick", { hash: featureHash })).status).toBe(201);
    expect(readFileSync(join(repo, "picked.txt"), "utf8")).toBe("picked\n");
    expect(first).toMatch(/^[0-9a-f]{40}$/);
  });

  test("C12 changes are local only", async () => {
    const headers = bearer(TOKEN);
    const repo = join(rootDir, "local-only");
    seed(repo, { "a.txt": "a\n" });
    const workspaceId = await createWorkspace(baseUrl, repo, TOKEN);
    const url = (suffix: string) =>
      `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;
    expect((await postJson(url("stage"), { path: "a.txt" })).status).toBe(401);
    expect((await postJson(url("commit"), { message: "" }, headers)).status).toBe(400);
    expect((await postJson(url("revert"), { hash: "zz" }, headers)).status).toBe(400);
    expect((await postJson(url("suggest"), {}, headers)).status).toBe(400);
    expect(
      (await postJson(`${baseUrl}/workspaces/missing/git/stage`, {}, headers)).status
    ).toBe(404);
    const address = nonLoopbackIPv4();
    if (address === undefined) {
      throw new Error("no non-loopback IPv4 interface to test a remote peer");
    }
    await server?.close();
    server = undefined;
    const booted = await bootGitServer("git-write-remote", { host: address });
    try {
      const remoteBase = `http://${address}:${new URL(booted.baseUrl).port}`;
      const remoteWorkspaceId = await createWorkspace(remoteBase, repo, TOKEN);
      const remoteUrl = (suffix: string) =>
        `${remoteBase}/workspaces/${remoteWorkspaceId}/git/${suffix}`;
      for (const [suffix, body] of [
        ["stage", { path: "a.txt" }],
        ["unstage", { path: "a.txt" }],
        ["commit", { message: "x" }],
        ["discard", { path: "a.txt" }],
        ["revert", { hash: "abcdef1" }],
        ["cherry-pick", { hash: "abcdef1" }],
        ["switch", { branch: "main" }],
        ["create-branch", { name: "x" }],
        ["worktree-add", { name: "y" }],
        ["worktree-remove", { worktreePath: "/tmp/x" }],
        ["suggest", {}],
        ["pull-request", { remote: "origin" }],
        ["pull-request/suggest", { from: "abcdef1", head: "abcdef1" }],
      ] as const) {
        const unknown = await postJson(
          `${remoteBase}/workspaces/missing/git/${suffix}`,
          body,
          headers
        );
        expect({ suffix, status: unknown.status }).toEqual({ suffix, status: 403 });
        const known = await postJson(remoteUrl(suffix), body, headers);
        expect({ suffix, status: known.status }).toEqual({ suffix, status: 403 });
      }
      const local = await postJson(remoteUrl("stage"), { path: "a.txt" }, headers);
      expect(local.status).toBe(403);
      for (const [target, init] of [
        [`${remoteBase}/workspaces/missing/git/pull-request`, { headers }],
        [remoteUrl("pull-request"), { headers }],
      ] as const) {
        const pull = await request<Record<string, any>>(target, init);
        expect({ target: target.endsWith("missing/git/pull-request") ? "unknown" : "known", status: pull.status }).toEqual({
          target: target.endsWith("missing/git/pull-request") ? "unknown" : "known",
          status: 403,
        });
      }
    } finally {
      await booted.server.close();
    }
  });
});
