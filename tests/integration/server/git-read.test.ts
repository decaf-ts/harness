import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { request } from "./server-support";
import {
  bearer,
  bootGitServer,
  createWorkspace,
  cleanGitEnv,
  gitCommand,
} from "./git-server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "git-read-token";
const rootDir = mkdtempSync(join(tmpdir(), "harness-git-read-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-git-read-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function seed(
  dir: string,
  files: Record<string, string | Buffer>,
  message = "initial"
): string {
  mkdirSync(dir, { recursive: true });
  gitCommand(dir, "init", "-q", "-b", "main");
  gitCommand(dir, "config", "user.name", "Test User");
  gitCommand(dir, "config", "user.email", "test@example.com");
  for (const [path, content] of Object.entries(files)) {
    const target = join(dir, path);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, content);
  }
  gitCommand(dir, "add", ".");
  gitCommand(dir, "commit", "-q", "-m", message);
  return gitCommand(dir, "rev-parse", "HEAD").trim();
}

describe("harness server integration: git plugin reads", () => {
  let baseUrl = "";
  let server: Awaited<ReturnType<typeof bootGitServer>["server"]>;

  beforeAll(async () => {
    const booted = await bootGitServer("git-read");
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

  test("C6 an unlisted repository or checkout is refused", async () => {
    const container = join(rootDir, "container");
    mkdirSync(container, { recursive: true });
    seed(join(container, "alpha"), { "README.md": "alpha\n" });
    seed(join(container, "beta"), { "README.md": "beta\n" });
    const workspaceId = await createWorkspace(baseUrl, container, TOKEN);
    const headers = bearer(TOKEN);
    const url = (suffix: string) =>
      `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;

    const first = await request<Record<string, any>>(
      `${url("status")}`
    , { headers });
    expect(first.status).toBe(200);
    expect(first.body.isRepo).toBe(true);
    expect(first.body.repositories).toHaveLength(2);
    expect(first.body.root).toContain("alpha");
    expect(first.body.branch).toBe("main");

    const selected = await request<Record<string, any>>(
      `${url("status")}?repo=${encodeURIComponent(join(container, "beta"))}`,
      { headers }
    );
    expect(selected.status).toBe(200);
    expect(selected.body.root).toContain("beta");

    const badRepo = await request<Record<string, any>>(
      `${url("status")}?repo=${encodeURIComponent(join(rootDir, "outside"))}`,
      { headers }
    );
    expect(badRepo.status).toBe(400);

    const badWorktree = await request<Record<string, any>>(
      `${url("status")}?worktree=${encodeURIComponent(join(rootDir, "nope"))}`,
      { headers }
    );
    expect(badWorktree.status).toBe(400);

    const badWorktreeGraph = await request<Record<string, any>>(
      `${url("graph")}?worktree=${encodeURIComponent(join(rootDir, "nope"))}`,
      { headers }
    );
    expect(badWorktreeGraph.status).toBe(400);
  });

  test("C9 read routes answer their contract", async () => {
    const repo = join(rootDir, "contract");
    const head = seed(repo, {
      "plain.txt": "one\ntwo\nthree\n",
      "remove.txt": "remove\n",
      "old.txt": "old\n",
      "binary.dat": Buffer.from([0, 1, 2, 0, 3]),
    });
    writeFileSync(join(repo, "plain.txt"), "one\nTWO\nthree\n");
    writeFileSync(join(repo, "new.txt"), "new\n");
    mkdirSync(join(repo, "folder"));
    writeFileSync(join(repo, "folder", "child.txt"), "child\n");
    gitCommand(repo, "mv", "old.txt", "renamed.txt");
    const workspaceId = await createWorkspace(baseUrl, repo, TOKEN);
    const headers = bearer(TOKEN);
    const url = (suffix: string) =>
      `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;

    const status = await request<Record<string, any>>(url("status"), { headers });
    expect(status.status).toBe(200);
    expect(status.body.isRepo).toBe(true);
    expect(status.body.root).toBe(repo);
    expect(Array.isArray(status.body.repositories)).toBe(true);
    expect(Array.isArray(status.body.entries)).toBe(true);
    expect(status.body.truncated).toBe(false);

    const marks = await request<Record<string, any>>(url("marks"), { headers });
    expect(marks.status).toBe(200);
    expect(marks.body.repository).toBe(true);
    expect(marks.body.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: "plain.txt", code: "modified" }),
        expect.objectContaining({ path: "new.txt", code: "untracked" }),
        expect.objectContaining({ path: "renamed.txt", code: "renamed" }),
      ])
    );

    const lines = await request<Record<string, any>>(
      `${url("lines")}?path=plain.txt`,
      { headers }
    );
    expect(lines.status).toBe(200);
    expect(lines.body.lines).toEqual(
      expect.arrayContaining([expect.objectContaining({ line: 2, kind: "changed" })])
    );

    const blame = await request<Record<string, any>>(
      `${url("blame")}?path=plain.txt&line=1`,
      { headers }
    );
    expect(blame.status).toBe(200);
    expect(blame.body).toEqual({
      author: "Test User",
      date: expect.any(String),
      summary: "initial",
      commit: head,
    });

    const diff = await request<Record<string, any>>(
      `${url("diff")}?path=plain.txt`,
      { headers }
    );
    expect(diff.status).toBe(200);
    expect(diff.body.diff).toContain("+TWO");

    const commitDiff = await request<Record<string, any>>(
      `${url("commit-diff")}?hash=${head}`,
      { headers }
    );
    expect(commitDiff.status).toBe(200);
    expect(commitDiff.body.diff).toContain("diff --git");

    const show = await request<Record<string, any>>(
      `${url("show")}?rev=HEAD&path=plain.txt`,
      { headers }
    );
    expect(show.status).toBe(200);
    expect(show.body.content).toBe("one\ntwo\nthree\n");

    const missing = await request<Record<string, any>>(
      `${url("show")}?rev=HEAD&path=absent.txt`,
      { headers }
    );
    expect(missing.status).toBe(200);
    expect(missing.body).toEqual({ content: null });

    const file = await request<Record<string, any>>(
      `${url("file")}?path=plain.txt`,
      { headers }
    );
    expect(file.status).toBe(200);
    expect(file.body.kind).toBe("text");
    expect(file.body.content).toBe("one\nTWO\nthree\n");

    const binary = await request<Record<string, any>>(
      `${url("file")}?path=binary.dat`,
      { headers }
    );
    expect(binary.status).toBe(200);
    expect(binary.body.kind).toBe("binary");

    const branches = await request<Record<string, any>>(url("branches"), {
      headers,
    });
    expect(branches.status).toBe(200);
    expect(branches.body).toMatchObject({
      root: repo,
      branch: "main",
      dirtyFiles: expect.any(Number),
      untrackedFiles: expect.any(Number),
      conflicts: 0,
      operationInProgress: false,
    });
    expect(branches.body.branches).toEqual([
      expect.objectContaining({ name: "main", current: true }),
    ]);

    const log = await request<Array<Record<string, any>>>(
      `${url("log")}?count=10&skip=0`,
      { headers }
    );
    expect(log.status).toBe(200);
    expect(log.body[0]).toMatchObject({
      hash: head.slice(0, 7),
      hashFull: head,
      subject: "initial",
      author: "Test User",
    });

    const graph = await request<Record<string, any>>(url("graph"), { headers });
    expect(graph.status).toBe(200);
    expect(graph.body.root).toBe(repo);
    expect(graph.body.branch).toBe("main");
    expect(graph.body.entries[0].hashFull).toBe(head);
    expect(graph.body.hasMore).toBe(false);

    const badGraphBranch = await request<Record<string, any>>(
      `${url("graph")}?branch=nope`,
      { headers }
    );
    expect(badGraphBranch.status).toBe(400);

    const worktrees = await request<Record<string, any>>(url("worktrees"), {
      headers,
    });
    expect(worktrees.status).toBe(200);
    expect(worktrees.body.root).toBe(repo);
    expect(worktrees.body.worktrees).toEqual([
      expect.objectContaining({
        path: repo,
        branch: "main",
        head,
        main: true,
        current: true,
      }),
    ]);

    const config = await request<Record<string, any>>(url("config"), { headers });
    expect(config.status).toBe(200);
    expect(config.body).toEqual({
      autoIsolate: false,
      autoBaseline: "current",
      worktreesHome: join(repo, ".harness", "worktrees"),
      redactDiff: true,
      diffSideBySide: false,
      diffWrap: true,
      diffHideWhitespace: false,
      fileListOpen: false,
      fileListPosition: "left",
      fileTree: false,
    });

    const noToken = await request<Record<string, any>>(url("status"));
    expect(noToken.status).toBe(401);

    const unknownWorkspace = await request<Record<string, any>>(
      `${baseUrl}/workspaces/missing/git/status`,
      { headers }
    );
    expect(unknownWorkspace.status).toBe(404);

    const badWorkspaceId = await request<Record<string, any>>(
      `${url("status")}?repo=relative/path`,
      { headers }
    );
    expect(badWorkspaceId.status).toBe(400);
  });

  test("C9 a git failure answers 502 and an escape answers 403", async () => {
    const repo = join(rootDir, "broken");
    seed(repo, { "a.txt": "a\n" });
    writeFileSync(join(repo, ".git", "index"), Buffer.from([1, 2, 3, 4]));
    const workspaceId = await createWorkspace(baseUrl, repo, TOKEN);
    const headers = bearer(TOKEN);
    const url = (suffix: string) =>
      `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;
    const broken = await request<Record<string, any>>(url("status"), { headers });
    expect(broken.status).toBe(502);

    const linked = join(rootDir, "linked");
    seed(linked, { "a.txt": "a\n" });
    const outside = join(rootDir, "outside-secret.txt");
    writeFileSync(outside, "secret\n");
    const { symlinkSync, rmSync } = await import("node:fs");
    rmSync(join(linked, "a.txt"));
    symlinkSync(outside, join(linked, "a.txt"));
    const linkedId = await createWorkspace(baseUrl, linked, TOKEN);
    const escape = await request<Record<string, any>>(
      `${baseUrl}/workspaces/${linkedId}/git/file?path=a.txt`,
      { headers }
    );
    expect(escape.status).toBe(403);
  });

  test("C10 marks lines and blame are relative to the workspace", async () => {
    const repo = join(rootDir, "nested");
    seed(repo, {
      "root.txt": "root\n",
      "sub/keep.txt": "keep\n",
      "sub/modified.txt": "one\ntwo\nthree\n",
      "sub/old-name.txt": "rename me\n",
      "sub/deleted.txt": "bye\n",
      "sub/copy-source.txt": "copy me\n",
      "sub/lines.txt": "a\nb\nc\nd\ne\n",
    });
    gitCommand(repo, "config", "status.renames", "copies");
    gitCommand(repo, "config", "diff.renames", "copies");
    const sub = join(repo, "sub");
    const workspaceId = await createWorkspace(baseUrl, sub, TOKEN);
    const headers = bearer(TOKEN);
    const url = (suffix: string) =>
      `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;

    writeFileSync(join(repo, "root.txt"), "root changed\n");
    writeFileSync(join(sub, "modified.txt"), "one\nTWO\nthree\n");
    writeFileSync(join(sub, "untracked.txt"), "new\n");
    writeFileSync(join(sub, "added.txt"), "added\n");
    gitCommand(repo, "add", "sub/added.txt");
    gitCommand(repo, "mv", "sub/old-name.txt", "sub/renamed.txt");
    writeFileSync(join(sub, "copy-target.txt"), "copy me\n");
    gitCommand(repo, "add", "sub/copy-target.txt");
    gitCommand(repo, "rm", "-q", "sub/deleted.txt");
    writeFileSync(join(sub, "lines.txt"), "A\nb\nc\nd\ne\n");
    gitCommand(repo, "add", "sub/lines.txt");
    writeFileSync(join(sub, "lines.txt"), "A\nb\nc\nd\nE\n");
    writeFileSync(join(sub, "conflict.txt"), "conflict\n");
    const blob = gitCommand(repo, "hash-object", "-w", "sub/conflict.txt").trim();
    const input = [
      `0 0000000000000000000000000000000000000000\tsub/conflict.txt`,
      `100644 ${blob} 1\tsub/conflict.txt`,
      `100644 ${blob} 2\tsub/conflict.txt`,
      `100644 ${blob} 3\tsub/conflict.txt`,
      "",
    ].join("\n");
    execFileSync(
      "git",
      ["update-index", "--index-info"],
      { cwd: repo, input, encoding: "utf8", env: cleanGitEnv() }
    );

    const marks = await request<Record<string, any>>(url("marks"), { headers });
    expect(marks.status).toBe(200);
    expect(marks.body.repository).toBe(true);
    const byPath = new Map<string, string>(
      marks.body.entries.map((entry: Record<string, string>) => [
        entry.path,
        entry.code,
      ])
    );
    expect(byPath.has("root.txt")).toBe(false);
    expect(byPath.get("untracked.txt")).toBe("untracked");
    expect(byPath.get("added.txt")).toBe("added");
    expect(byPath.get("modified.txt")).toBe("modified");
    expect(byPath.get("renamed.txt")).toBe("renamed");
    expect(byPath.get("copy-target.txt")).toBe("copied");
    expect(byPath.get("deleted.txt")).toBe("deleted");
    expect(byPath.get("conflict.txt")).toBe("conflict");

    const lines = await request<Record<string, any>>(
      `${url("lines")}?path=lines.txt`,
      { headers }
    );
    expect(lines.status).toBe(200);
    const kinds = new Map<number, string>(
      lines.body.lines.map((entry: Record<string, any>) => [entry.line, entry.kind])
    );
    expect(kinds.get(1)).toBe("changed");
    expect(kinds.get(5)).toBe("changed");

    const blame = await request<Record<string, any>>(
      `${url("blame")}?path=keep.txt&line=1`,
      { headers }
    );
    expect(blame.status).toBe(200);
    expect(blame.body).toMatchObject({
      author: "Test User",
      summary: "initial",
    });

    const badLine = await request<Record<string, any>>(
      `${url("blame")}?path=keep.txt&line=0`,
      { headers }
    );
    expect(badLine.status).toBe(400);
  });
});
