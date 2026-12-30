import "reflect-metadata";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { assertDeviceRoute } from "../../../src/shared/remote/device-routes";
import type { RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { postJson, request } from "./server-support";
import {
  bearer,
  bootGitServer,
  createWorkspace,
  gitCommand,
} from "./git-server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "git-commit-push-token";
const rootDir = mkdtempSync(join(tmpdir(), "harness-git-commit-push-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-git-commit-push-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function seed(dir: string, files: Record<string, string>, branch = "main"): string {
  mkdirSync(dir, { recursive: true });
  gitCommand(dir, "init", "-q", "-b", branch);
  gitCommand(dir, "config", "user.name", "Test User");
  gitCommand(dir, "config", "user.email", "test@example.com");
  for (const [path, content] of Object.entries(files)) {
    const target = join(dir, path);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, content);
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

describe("harness server integration: git commit selection and push", () => {
  let baseUrl = "";
  let server: Awaited<ReturnType<typeof bootGitServer>["server"]> | undefined;

  beforeAll(async () => {
    const booted = await bootGitServer("git-commit-push");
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

  const headers = () => bearer(TOKEN);
  const urlOf = async (repo: string): Promise<((suffix: string) => string)> => {
    const workspaceId = await createWorkspace(baseUrl, repo, TOKEN);
    return (suffix: string) => `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;
  };
  const headFiles = (repo: string): string[] =>
    gitCommand(repo, "show", "--name-only", "--pretty=", "HEAD")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  const statusMap = async (url: (suffix: string) => string): Promise<Map<string, string>> => {
    const status = await request<Record<string, any>>(url("status"), { headers: headers() });
    return new Map(
      (status.body.entries as Array<Record<string, any>>).map((entry) => [entry.path, entry.xy])
    );
  };

  test("[GP-C3] C3 commit with includeUnstaged commits untracked too; with paths commits exactly those (rename sources included) and keeps other staged files staged; a set equal to the staged set and a message-only body commit the index", async () => {
    const repo = join(rootDir, "commit-selection");
    seed(repo, {
      "a.txt": "a\n",
      "b.txt": "b\n",
      "c.txt": "c\n",
      "old.txt": "keep this line\nkeep this line two\nkeep this line three\nkeep this line four\n",
    });
    const url = await urlOf(repo);

    // Message only commits the index.
    writeFileSync(join(repo, "a.txt"), "a index\n");
    writeFileSync(join(repo, "b.txt"), "b unstaged\n");
    gitCommand(repo, "add", "a.txt");
    const indexOnly = await postJson(url("commit"), { message: "index only" }, headers());
    expect(indexOnly.status).toBe(201);
    expect(headFiles(repo).sort()).toEqual(["a.txt"]);
    expect((await statusMap(url)).get("b.txt")).toBe(" M");

    // includeUnstaged commits every change, untracked included.
    writeFileSync(join(repo, "b.txt"), "b all\n");
    writeFileSync(join(repo, "untracked.txt"), "new file\n");
    const all = await postJson(
      url("commit"),
      { message: "everything", includeUnstaged: true },
      headers()
    );
    expect(all.status).toBe(201);
    expect(headFiles(repo).sort()).toEqual(["b.txt", "untracked.txt"]);
    expect(gitCommand(repo, "status", "--porcelain").trim()).toBe("");

    // paths commits exactly those, leaves other staged files staged.
    writeFileSync(join(repo, "a.txt"), "a second\n");
    writeFileSync(join(repo, "b.txt"), "b second\n");
    writeFileSync(join(repo, "c.txt"), "c second\n");
    gitCommand(repo, "add", "a.txt", "b.txt");
    const chosen = await postJson(
      url("commit"),
      { message: "chosen files", paths: ["a.txt", "c.txt"] },
      headers()
    );
    expect(chosen.status).toBe(201);
    expect(headFiles(repo).sort()).toEqual(["a.txt", "c.txt"]);
    expect(await statusMap(url)).toEqual(new Map([["b.txt", "M "]]));
    expect(gitCommand(repo, "show", "HEAD:a.txt").trim()).toBe("a second");
    expect(gitCommand(repo, "show", "HEAD:c.txt").trim()).toBe("c second");

    // A chosen set equal to the staged set commits the index (as today).
    gitCommand(repo, "reset", "-q", "HEAD");
    writeFileSync(join(repo, "a.txt"), "a third\n");
    writeFileSync(join(repo, "b.txt"), "b third\n");
    gitCommand(repo, "add", "a.txt", "b.txt");
    writeFileSync(join(repo, "a.txt"), "a third worktree\n");
    const equal = await postJson(
      url("commit"),
      { message: "staged set", paths: ["a.txt", "b.txt"] },
      headers()
    );
    expect(equal.status).toBe(201);
    expect(headFiles(repo).sort()).toEqual(["a.txt", "b.txt"]);
    // The index was committed: the worktree edit of a.txt is not in the commit.
    expect(gitCommand(repo, "show", "HEAD:a.txt").trim()).toBe("a third");
    expect(await statusMap(url)).toEqual(new Map([["a.txt", " M"]]));

    // A renamed file commits both sides.
    gitCommand(repo, "checkout", "--", "a.txt");
    gitCommand(repo, "mv", "old.txt", "new.txt");
    writeFileSync(join(repo, "new.txt"), "keep this line\nkeep this line two\nkeep this line three\nkeep this line four\nchanged\n");
    gitCommand(repo, "add", "new.txt");
    const renamed = await postJson(
      url("commit"),
      { message: "rename", paths: ["new.txt"] },
      headers()
    );
    expect(renamed.status).toBe(201);
    const nameStatus = gitCommand(repo, "show", "--name-status", "--pretty=", "HEAD", "-M").trim();
    expect(nameStatus).toMatch(/^R\d+\told\.txt\tnew\.txt$/m);
    expect(gitCommand(repo, "status", "--porcelain").trim()).toBe("");
    expect(gitCommand(repo, "log", "-1", "--pretty=%s").trim()).toBe("rename");
  });

  test("[GP-C4] C4 commit answers 400 and changes nothing for empty, over 2000, over 131072 bytes, unchanged, unsafe or contradictory paths", async () => {
    const repo = join(rootDir, "commit-invalid");
    const first = seed(repo, { "a.txt": "a\n", "clean.txt": "clean\n" });
    const url = await urlOf(repo);
    writeFileSync(join(repo, "a.txt"), "a changed\n");
    writeFileSync(join(repo, "b.txt"), "b changed\n");

    const bigPaths = Array.from({ length: 70 }, (_v, index) =>
      `${String(index).padStart(3, "0")}/${"x".repeat(1990)}.txt`
    );
    const tooMany = Array.from({ length: 2001 }, (_v, index) => `p/${index}.txt`);
    const cases: Array<[string, Record<string, unknown>]> = [
      ["empty paths", { message: "m", paths: [] }],
      ["over 2000 paths", { message: "m", paths: tooMany }],
      ["over 131072 bytes", { message: "m", paths: bigPaths }],
      ["unchanged path", { message: "m", paths: ["clean.txt"] }],
      ["unsafe path", { message: "m", paths: ["../escape.txt"] }],
      ["absolute path", { message: "m", paths: ["/etc/passwd"] }],
      ["contradictory", { message: "m", paths: ["a.txt"], includeUnstaged: true }],
      ["empty message", { message: "  ", paths: ["a.txt"] }],
      ["paths not a list", { message: "m", paths: "a.txt" }],
      ["includeUnstaged wrong type", { message: "m", includeUnstaged: "yes" }],
    ];
    for (const [label, body] of cases) {
      const response = await postJson(url("commit"), body, headers());
      expect(response.status, label).toBe(400);
    }
    expect(gitCommand(repo, "rev-parse", "HEAD").trim()).toBe(first);
    expect(await statusMap(url)).toEqual(
      new Map([
        ["a.txt", " M"],
        ["b.txt", "??"],
      ])
    );
  });

  test("[GP-C5] C5 push to a bare remote sets the upstream and never forces; detached, no-remote and a remote ahead answer ok false with their codes; GET push reports branch, remote, upstream, ahead and blocked", async () => {
    const bare = join(rootDir, "remote.git");
    mkdirSync(bare, { recursive: true });
    gitCommand(bare, "init", "-q", "--bare");
    const repo = join(rootDir, "push-repo");
    seed(repo, { "a.txt": "a\n" });
    gitCommand(repo, "remote", "add", "origin", bare);
    const url = await urlOf(repo);

    writeFileSync(join(repo, "a.txt"), "a pushed\n");
    gitCommand(repo, "add", "a.txt");
    gitCommand(repo, "commit", "-q", "-m", "local commit");

    const state = await request<Record<string, any>>(url("push"), { headers: headers() });
    expect(state.status).toBe(200);
    expect(state.body).toMatchObject({ branch: "main", remote: "origin", ahead: 2 });
    expect(state.body.blocked).toBeUndefined();

    const pushed = await postJson<Record<string, any>>(url("push"), {}, headers());
    expect(pushed.status).toBe(201);
    expect(pushed.body).toEqual({ ok: true });
    const localHead = gitCommand(repo, "rev-parse", "HEAD").trim();
    expect(gitCommand(bare, "rev-parse", "refs/heads/main").trim()).toBe(localHead);
    expect(gitCommand(repo, "rev-parse", "--abbrev-ref", "main@{upstream}").trim()).toBe(
      "origin/main"
    );
    const after = await request<Record<string, any>>(url("push"), { headers: headers() });
    expect(after.body).toMatchObject({
      branch: "main",
      remote: "origin",
      upstream: "origin/main",
      ahead: 0,
    });

    // Remote ahead: never forced.
    const other = join(rootDir, "push-other");
    gitCommand(rootDir, "clone", "-q", "-b", "main", bare, other);
    writeFileSync(join(other, "a.txt"), "a remote change\n");
    gitCommand(other, "add", "a.txt");
    gitCommand(other, "-c", "user.name=Other", "-c", "user.email=other@example.com", "commit", "-q", "-m", "remote commit");
    gitCommand(other, "push", "-q", "origin", "main");
    const remoteHead = gitCommand(bare, "rev-parse", "refs/heads/main").trim();
    writeFileSync(join(repo, "a.txt"), "a local change\n");
    gitCommand(repo, "add", "a.txt");
    gitCommand(repo, "commit", "-q", "-m", "local commit");
    const behind = await postJson<Record<string, any>>(url("push"), {}, headers());
    expect(behind.status).toBe(201);
    expect(behind.body).toEqual({ ok: false, code: "behind" });
    expect(gitCommand(bare, "rev-parse", "refs/heads/main").trim()).toBe(remoteHead);

    // Detached HEAD.
    gitCommand(repo, "checkout", "-q", "--detach");
    const detached = await postJson<Record<string, any>>(url("push"), {}, headers());
    expect(detached.body).toEqual({ ok: false, code: "detached" });
    const detachedState = await request<Record<string, any>>(url("push"), { headers: headers() });
    expect(detachedState.body).toEqual({ blocked: "detached" });

    // No remote.
    const local = join(rootDir, "push-local");
    seed(local, { "a.txt": "a\n" });
    const localUrl = await urlOf(local);
    const noRemote = await postJson<Record<string, any>>(localUrl("push"), {}, headers());
    expect(noRemote.body).toEqual({ ok: false, code: "no-remote" });
    const noRemoteState = await request<Record<string, any>>(localUrl("push"), {
      headers: headers(),
    });
    expect(noRemoteState.body).toMatchObject({ branch: "main", blocked: "no-remote" });

    expect((await postJson(url("push"), {})).status).toBe(401);
    expect((await request(url("push"))).status).toBe(401);
    expect(
      (await postJson(`${baseUrl}/workspaces/missing/git/push`, {}, headers())).status
    ).toBe(404);
    expect(
      (await request(`${baseUrl}/workspaces/missing/git/push`, { headers: headers() })).status
    ).toBe(404);
  });

  test("[GP-C6] C6 a non-loopback peer gets 403 from push, commit and view-options POSTs, and the device policy lists GET branch-changes and GET push and none of the new POSTs", async () => {
    const PHONE: RemoteVisitor = { id: "d1", label: "Phone", terminal: false };
    expect(() =>
      assertDeviceRoute(PHONE, "GET", "/workspaces/w1/git/branch-changes")
    ).not.toThrow();
    expect(() => assertDeviceRoute(PHONE, "GET", "/workspaces/w1/git/push")).not.toThrow();
    for (const path of [
      "/workspaces/w1/git/push",
      "/workspaces/w1/git/commit",
      "/workspaces/w1/git/view-options",
    ]) {
      expect(() => assertDeviceRoute(PHONE, "POST", path), path).toThrow(/not open/);
    }

    const address = nonLoopbackIPv4();
    if (address === undefined) {
      throw new Error("no non-loopback IPv4 interface to test a remote peer");
    }
    const repo = join(rootDir, "commit-remote");
    seed(repo, { "a.txt": "a\n" });
    await server?.close();
    server = undefined;
    const booted = await bootGitServer("git-commit-push-remote", { host: address });
    try {
      const remoteBase = `http://${address}:${new URL(booted.baseUrl).port}`;
      const workspaceId = await createWorkspace(remoteBase, repo, TOKEN);
      const remoteUrl = (suffix: string) =>
        `${remoteBase}/workspaces/${workspaceId}/git/${suffix}`;
      for (const [suffix, body] of [
        ["push", {}],
        ["commit", { message: "x" }],
        ["view-options", { fileListOpen: true }],
      ] as const) {
        const unknown = await postJson(
          `${remoteBase}/workspaces/missing/git/${suffix}`,
          body,
          headers()
        );
        expect({ suffix, status: unknown.status }).toEqual({ suffix, status: 403 });
        const known = await postJson(remoteUrl(suffix), body, headers());
        expect({ suffix, status: known.status }).toEqual({ suffix, status: 403 });
      }
      const local = await postJson(remoteUrl("push"), {}, headers());
      expect(local.status).toBe(403);
    } finally {
      await booted.server.close();
    }
  });
});
