import "reflect-metadata";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request } from "./server-support";
import { libService } from "./terminal-server-support";
import {
  bearer,
  bootGitServer,
  createWorkspace,
  gitCommand,
} from "./git-server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "git-changes-token";
const rootDir = mkdtempSync(join(tmpdir(), "harness-git-changes-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-git-changes-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function initRepo(dir: string, branch = "main"): void {
  mkdirSync(dir, { recursive: true });
  gitCommand(dir, "init", "-q", "-b", branch);
  gitCommand(dir, "config", "user.name", "Test User");
  gitCommand(dir, "config", "user.email", "test@example.com");
}

function seed(dir: string, files: Record<string, string>, branch = "main"): string {
  initRepo(dir, branch);
  for (const [path, content] of Object.entries(files)) {
    const target = join(dir, path);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, content);
  }
  gitCommand(dir, "add", ".");
  gitCommand(dir, "commit", "-q", "-m", "initial");
  return gitCommand(dir, "rev-parse", "HEAD").trim();
}

function commitAll(dir: string, message: string): string {
  gitCommand(dir, "add", "-A");
  gitCommand(dir, "commit", "-q", "-m", message);
  return gitCommand(dir, "rev-parse", "HEAD").trim();
}

interface CapturedRequest {
  messages?: Array<{ content?: string }>;
}

describe("harness server integration: git changes, diffs, view options and suggest", () => {
  let baseUrl = "";
  let server: Awaited<ReturnType<typeof bootGitServer>["server"]>;
  const requests: CapturedRequest[] = [];
  const fakeLlm = {
    resolveSelection: () => ({ provider: "mock", model: "mock-model" }),
    async stream(
      req: CapturedRequest,
      onChunk: (chunk: Record<string, unknown>) => void
    ): Promise<{ message: { content: string }; finishReason: string }> {
      requests.push(req);
      onChunk({ type: "text-delta", text: "feat: suggested" });
      onChunk({ type: "finish", reason: "stop" });
      return { message: { content: "feat: suggested" }, finishReason: "stop" };
    },
  };

  beforeAll(async () => {
    const booted = await bootGitServer("git-changes");
    server = booted.server;
    baseUrl = booted.baseUrl;
    const messageService = await libService<any>("harness-git-message");
    messageService.useLlm(fakeLlm);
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
  const urlOf = async (repo: string): Promise<(suffix: string) => string> => {
    const workspaceId = await createWorkspace(baseUrl, repo, TOKEN);
    return (suffix: string) => `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;
  };

  test("[GP-C1] C1 branch-changes lists merge-base files with letters, counts and commitCount, base order origin/HEAD, main, master, and no base or unborn answers base null", async () => {
    // origin/HEAD comes first.
    const originRepo = join(rootDir, "branch-origin");
    const mainHash = seed(originRepo, { "base.txt": "one\ntwo\n" });
    gitCommand(originRepo, "update-ref", "refs/remotes/origin/main", mainHash);
    gitCommand(
      originRepo,
      "symbolic-ref",
      "refs/remotes/origin/HEAD",
      "refs/remotes/origin/main"
    );
    gitCommand(originRepo, "switch", "-q", "-c", "feature");
    writeFileSync(join(originRepo, "base.txt"), "one\ntwo\nthree\n");
    commitAll(originRepo, "feature change");
    writeFileSync(join(originRepo, "staged.txt"), "staged\n");
    gitCommand(originRepo, "add", "staged.txt");
    writeFileSync(join(originRepo, "base.txt"), "one\ntwo\nthree\nfour\n");
    writeFileSync(join(originRepo, "new.txt"), "untracked\nline two\n");
    const originUrl = await urlOf(originRepo);
    const view = await request<Record<string, any>>(originUrl("branch-changes"), {
      headers: headers(),
    });
    expect(view.status).toBe(200);
    expect(view.body.base).toEqual({ name: "origin/main", hash: mainHash });
    expect(view.body.commitCount).toBe(1);
    expect(view.body.truncated).toBe(false);
    const byPath = new Map<string, Record<string, any>>(
      (view.body.entries as Record<string, any>[]).map((entry) => [entry.path, entry])
    );
    expect(byPath.get("base.txt")).toMatchObject({
      letter: "M",
      counts: { additions: 2, deletions: 0 },
    });
    expect(byPath.get("staged.txt")).toMatchObject({
      letter: "A",
      counts: { additions: 1, deletions: 0 },
    });
    expect(byPath.get("new.txt")).toMatchObject({ letter: "U" });

    // No origin/HEAD: local main.
    const mainRepo = join(rootDir, "branch-main");
    seed(mainRepo, { "a.txt": "a\n" });
    gitCommand(mainRepo, "switch", "-q", "-c", "feature");
    writeFileSync(join(mainRepo, "a.txt"), "a changed\n");
    const mainView = await request<Record<string, any>>(
      (await urlOf(mainRepo))("branch-changes"),
      { headers: headers() }
    );
    expect(mainView.status).toBe(200);
    expect(mainView.body.base?.name).toBe("main");
    expect(mainView.body.entries).toEqual([
      { path: "a.txt", letter: "M", counts: { additions: 1, deletions: 1 } },
    ]);

    // Neither main nor master: no base.
    const noBaseRepo = join(rootDir, "branch-nobase");
    seed(noBaseRepo, { "a.txt": "a\n" }, "trunk");
    gitCommand(noBaseRepo, "switch", "-q", "-c", "work");
    writeFileSync(join(noBaseRepo, "a.txt"), "b\n");
    const noBase = await request<Record<string, any>>(
      (await urlOf(noBaseRepo))("branch-changes"),
      { headers: headers() }
    );
    expect(noBase.status).toBe(200);
    expect(noBase.body).toEqual({ base: null, entries: [], truncated: false, commitCount: 0 });

    // master fallback.
    const masterRepo = join(rootDir, "branch-master");
    seed(masterRepo, { "a.txt": "a\n" }, "master");
    gitCommand(masterRepo, "switch", "-q", "-c", "work");
    writeFileSync(join(masterRepo, "a.txt"), "b\n");
    const masterView = await request<Record<string, any>>(
      (await urlOf(masterRepo))("branch-changes"),
      { headers: headers() }
    );
    expect(masterView.body.base?.name).toBe("master");

    // Unborn repository: 200, base null, 0 commits.
    const unbornRepo = join(rootDir, "branch-unborn");
    initRepo(unbornRepo);
    const unborn = await request<Record<string, any>>(
      (await urlOf(unbornRepo))("branch-changes"),
      { headers: headers() }
    );
    expect(unborn.status).toBe(200);
    expect(unborn.body).toEqual({ base: null, entries: [], truncated: false, commitCount: 0 });
  });

  test("[GP-C2] C2 diff honours base, from and whitespace=ignore, commit-diff honours whitespace=ignore and base=--output=x answers 400", async () => {
    const repo = join(rootDir, "diffs");
    seed(repo, {
      "a.txt": "one\n",
      "rename.txt": "line 1\nline 2\nline 3\nline 4\nline 5\n",
      "space.txt": "x  y\n",
    });
    const url = await urlOf(repo);
    writeFileSync(join(repo, "a.txt"), "one changed\n");

    const fromBase = await request<Record<string, any>>(
      `${url("diff")}?path=a.txt&base=HEAD`,
      { headers: headers() }
    );
    expect(fromBase.status).toBe(200);
    expect(fromBase.body.diff).toContain("+one changed");

    gitCommand(repo, "mv", "rename.txt", "renamed.txt");
    writeFileSync(join(repo, "renamed.txt"), "line 1\nline 2\nline 3\nline 4\nline 5 changed\n");
    const renamed = await request<Record<string, any>>(
      `${url("diff")}?path=renamed.txt&base=HEAD&from=rename.txt`,
      { headers: headers() }
    );
    expect(renamed.status).toBe(200);
    expect(renamed.body.diff).toContain("rename.txt");
    expect(renamed.body.diff).toContain("renamed.txt");
    expect(renamed.body.diff).toContain("rename from rename.txt");

    writeFileSync(join(repo, "space.txt"), "x y\n");
    const spaced = await request<Record<string, any>>(
      `${url("diff")}?path=space.txt&base=HEAD`,
      { headers: headers() }
    );
    expect(spaced.body.diff).toContain("-x  y");
    const ignored = await request<Record<string, any>>(
      `${url("diff")}?path=space.txt&base=HEAD&whitespace=ignore`,
      { headers: headers() }
    );
    expect(ignored.status).toBe(200);
    expect(ignored.body.diff).toBe("");

    const hash = commitAll(repo, "whitespace change");
    const commitDiff = await request<Record<string, any>>(
      `${url("commit-diff")}?hash=${hash}`,
      { headers: headers() }
    );
    expect(commitDiff.status).toBe(200);
    expect(commitDiff.body.diff).toContain("-x  y");
    const commitIgnored = await request<Record<string, any>>(
      `${url("commit-diff")}?hash=${hash}&whitespace=ignore`,
      { headers: headers() }
    );
    expect(commitIgnored.status).toBe(200);
    expect(commitIgnored.body.diff).not.toContain("-x  y");

    const bad = await request<Record<string, any>>(
      `${url("diff")}?path=a.txt&base=${encodeURIComponent("--output=x")}`,
      { headers: headers() }
    );
    expect(bad.status).toBe(400);
    expect((await request(url("branch-changes"))).status).toBe(401);
    expect(
      (
        await request(
          `${baseUrl}/workspaces/missing/git/branch-changes`,
          { headers: headers() }
        )
      ).status
    ).toBe(404);
  });

  test("[GP-C7] C7 suggest with includeUnstaged or paths builds the prompt from exactly those changes", async () => {
    const repo = join(rootDir, "suggest");
    seed(repo, { "a.txt": "a\n", "b.txt": "b\n", "clean.txt": "clean\n" });
    const url = await urlOf(repo);
    writeFileSync(join(repo, "a.txt"), "a staged\n");
    gitCommand(repo, "add", "a.txt");
    writeFileSync(join(repo, "b.txt"), "b unstaged\n");
    writeFileSync(join(repo, "c.txt"), "c untracked\n");

    requests.length = 0;
    const all = await postJson<Record<string, any>>(
      url("suggest"),
      { includeUnstaged: true },
      headers()
    );
    expect(all.status).toBe(201);
    expect(requests).toHaveLength(1);
    const allPrompt = String(requests[0].messages?.[0]?.content);
    expect(allPrompt).toContain("- a.txt");
    expect(allPrompt).toContain("- b.txt");
    expect(allPrompt).toContain("- c.txt");
    expect(allPrompt).not.toContain("- clean.txt");
    expect(allPrompt).toContain("+a staged");
    expect(allPrompt).toContain("+b unstaged");

    requests.length = 0;
    const chosen = await postJson<Record<string, any>>(
      url("suggest"),
      { paths: ["b.txt"] },
      headers()
    );
    expect(chosen.status).toBe(201);
    const chosenPrompt = String(requests[0].messages?.[0]?.content);
    expect(chosenPrompt).toContain("- b.txt");
    expect(chosenPrompt).not.toContain("- a.txt");
    expect(chosenPrompt).not.toContain("- c.txt");
    expect(chosenPrompt).toContain("+b unstaged");
    expect(chosenPrompt).not.toContain("+a staged");

    const bad = await postJson<Record<string, any>>(
      url("suggest"),
      { paths: ["clean.txt"] },
      headers()
    );
    expect(bad.status).toBe(400);
    const empty = await postJson<Record<string, any>>(url("suggest"), { paths: [] }, headers());
    expect(empty.status).toBe(400);
    const both = await postJson<Record<string, any>>(
      url("suggest"),
      { paths: ["b.txt"], includeUnstaged: true },
      headers()
    );
    expect(both.status).toBe(400);
    expect((await postJson(url("suggest"), { includeUnstaged: true })).status).toBe(401);
    expect(
      (await postJson(`${baseUrl}/workspaces/missing/git/suggest`, {}, headers())).status
    ).toBe(404);
  });

  test("[GP-C8] C8 view options persist with defaults false, true, false, false, left, false, appear in GET config, survive PUT /git/settings, and an unknown field or value answers 400", async () => {
    const repo = join(rootDir, "view-options");
    seed(repo, { "a.txt": "a\n" });
    const url = await urlOf(repo);
    const config = await request<Record<string, any>>(url("config"), { headers: headers() });
    expect(config.status).toBe(200);
    expect(config.body).toMatchObject({
      diffSideBySide: false,
      diffWrap: true,
      diffHideWhitespace: false,
      fileListOpen: false,
      fileListPosition: "left",
      fileTree: false,
    });

    const saved = await postJson<Record<string, any>>(
      url("view-options"),
      { diffSideBySide: true, fileListPosition: "right", fileTree: true },
      headers()
    );
    expect(saved.status).toBe(201);
    expect(saved.body).toEqual({
      diffSideBySide: true,
      diffWrap: true,
      diffHideWhitespace: false,
      fileListOpen: false,
      fileListPosition: "right",
      fileTree: true,
    });
    const again = await request<Record<string, any>>(url("config"), { headers: headers() });
    expect(again.body).toMatchObject(saved.body);

    const put = await request<Record<string, any>>(`${baseUrl}/git/settings`, {
      method: "PUT",
      headers: { ...headers(), "content-type": "application/json" },
      body: JSON.stringify({ commitAiEnabled: false, commitModel: "mock/mock-model" }),
    });
    expect(put.status).toBe(200);
    const afterPut = await request<Record<string, any>>(url("config"), { headers: headers() });
    expect(afterPut.body).toMatchObject(saved.body);
    for (const [body, label] of [
      [{ unknownField: true }, "unknown field"],
      [{ fileListPosition: "top" }, "unknown value"],
      [{ diffWrap: "yes" }, "wrong type"],
      [{}, "accepted partial"],
    ] as const) {
      const response = await postJson(url("view-options"), body, headers());
      if (label === "accepted partial") expect(response.status).toBe(201);
      else expect(response.status, label).toBe(400);
    }
    const partial = await postJson(url("view-options"), { diffWrap: false }, headers());
    expect(partial.status).toBe(201);
    expect((await postJson(url("view-options"), { diffWrap: false })).status).toBe(401);
    expect(
      (await postJson(`${baseUrl}/workspaces/missing/git/view-options`, {}, headers())).status
    ).toBe(404);
  });

  test("[GP-C8] C8 an unknown view option field or value leaves the stored options unchanged", async () => {
    const repo = join(rootDir, "view-options-unchanged");
    seed(repo, { "a.txt": "a\n" });
    const url = await urlOf(repo);
    const before = await request<Record<string, any>>(url("config"), { headers: headers() });
    const badField = await postJson(
      url("view-options"),
      { fileListOpen: true, notAnOption: 1 },
      headers()
    );
    expect(badField.status).toBe(400);
    const badValue = await postJson(
      url("view-options"),
      { fileListOpen: true, fileListPosition: "middle" },
      headers()
    );
    expect(badValue.status).toBe(400);
    const after = await request<Record<string, any>>(url("config"), { headers: headers() });
    expect(after.body).toMatchObject({
      diffSideBySide: before.body.diffSideBySide,
      diffWrap: before.body.diffWrap,
      diffHideWhitespace: before.body.diffHideWhitespace,
      fileListOpen: before.body.fileListOpen,
      fileListPosition: before.body.fileListPosition,
      fileTree: before.body.fileTree,
    });
  });
});
