import "reflect-metadata";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  GIT_PLUGIN,
} from "./git-server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "git-pull-request-token";
const rootDir = mkdtempSync(join(tmpdir(), "harness-git-pr-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-git-pr-home-"));
const fakeDir = mkdtempSync(join(tmpdir(), "harness-git-pr-gh-"));
const fakeBin = join(fakeDir, "bin");
const fakeConfig = join(fakeDir, "config");
const planFile = join(fakeDir, "plan.json");
const recordFile = join(fakeDir, "calls.jsonl");
const counterFile = join(fakeDir, "counter");

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface GhAnswer {
  exit?: number;
  stdout?: string;
  stderr?: string;
  delayMs?: number;
}

function installFakeGh(): () => void {
  const savedPath = process.env.PATH;
  const savedConfig = process.env.GH_CONFIG_DIR;
  mkdirSync(fakeBin, { recursive: true });
  mkdirSync(fakeConfig, { recursive: true });
  const script = join(fakeBin, "gh");
  writeFileSync(
    script,
    `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const dir = process.env.FAKE_GH_DIR;
let stdin = "";
try { stdin = fs.readFileSync(0, "utf8"); } catch {}
fs.appendFileSync(path.join(dir, "calls.jsonl"), JSON.stringify({
  argv: process.argv.slice(2),
  stdin,
  env: Object.keys(process.env),
  cwd: process.cwd(),
  pid: process.pid,
}) + "\\n");
let plan = { answers: [{ exit: 0, stdout: "" }] };
try { plan = JSON.parse(fs.readFileSync(path.join(dir, "plan.json"), "utf8")); } catch {}
const counterFile = path.join(dir, "counter");
let index = 0;
try { index = Number(fs.readFileSync(counterFile, "utf8")) || 0; } catch {}
fs.writeFileSync(counterFile, String(index + 1));
const answers = plan.answers && plan.answers.length ? plan.answers : [{ exit: 0, stdout: "" }];
const answer = answers[Math.min(index, answers.length - 1)];
const finish = () => {
  if (answer.stdout) process.stdout.write(answer.stdout);
  if (answer.stderr) process.stderr.write(answer.stderr);
  process.exit(answer.exit ?? 0);
};
if (answer.delayMs) setTimeout(finish, answer.delayMs);
else finish();
`,
    "utf8"
  );
  chmodSync(script, 0o755);
  process.env.PATH = `${fakeBin}:${savedPath ?? ""}`;
  process.env.GH_CONFIG_DIR = fakeConfig;
  process.env.FAKE_GH_DIR = fakeDir;
  return () => {
    if (savedPath === undefined) delete process.env.PATH;
    else process.env.PATH = savedPath;
    if (savedConfig === undefined) delete process.env.GH_CONFIG_DIR;
    else process.env.GH_CONFIG_DIR = savedConfig;
    delete process.env.FAKE_GH_DIR;
  };
}

function setAnswers(answers: GhAnswer[]): void {
  writeFileSync(planFile, JSON.stringify({ answers }), "utf8");
  writeFileSync(counterFile, "0", "utf8");
  try {
    rmSync(recordFile, { force: true });
  } catch {
    // first run
  }
}

function answerGraph(repository: Record<string, unknown>): GhAnswer {
  return {
    exit: 0,
    stdout: JSON.stringify({ data: { repository } }),
  };
}

function graphRepository(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    nameWithOwner: "o/r",
    defaultBranchRef: { name: "main", target: { oid: null } },
    headRef: null,
    typedBaseRef: null,
    pullRequestTemplates: [],
    pullRequests: { nodes: [] },
    parent: null,
    ...overrides,
  };
}

function seedRepo(dir: string): { main: string; head: string; bare: string } {
  const bare = `${dir}.git`;
  gitCommand(rootDir, "init", "-q", "--bare", bare);
  mkdirSync(dir, { recursive: true });
  gitCommand(dir, "init", "-q", "-b", "main");
  gitCommand(dir, "config", "user.name", "Test User");
  gitCommand(dir, "config", "user.email", "test@example.com");
  writeFileSync(join(dir, "a.txt"), "a\n");
  gitCommand(dir, "add", ".");
  gitCommand(dir, "commit", "-q", "-m", "initial");
  const main = gitCommand(dir, "rev-parse", "HEAD").trim();
  gitCommand(dir, "remote", "add", "origin", "https://github.com/o/r.git");
  gitCommand(dir, "checkout", "-q", "-b", "feature/x");
  writeFileSync(join(dir, "b.txt"), "b\n");
  gitCommand(dir, "add", "b.txt");
  gitCommand(dir, "commit", "-q", "-m", "feat: b");
  const head = gitCommand(dir, "rev-parse", "HEAD").trim();
  return { main, head, bare };
}

describe("harness server integration: git pull request", () => {
  let baseUrl = "";
  let server: Awaited<ReturnType<typeof bootGitServer>["server"]> | undefined;
  let restorePath: (() => void) | undefined;

  beforeAll(async () => {
    restorePath = installFakeGh();
    const booted = await bootGitServer("git-pull-request");
    server = booted.server;
    baseUrl = booted.baseUrl;
  });

  afterAll(async () => {
    await server?.close();
    restorePath?.();
    await removeDir(rootDir);
    await removeDir(harnessHome);
    rmSync(fakeDir, { recursive: true, force: true });
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  test("PR19 creates a pull request by the routes", async () => {
    const repo = join(rootDir, "pull-request");
    const { main, head, bare } = seedRepo(repo);
    const workspaceId = await createWorkspace(baseUrl, repo, TOKEN);
    const headers = bearer(TOKEN);
    const url = (suffix: string) =>
      `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;

    setAnswers([
      answerGraph(
        graphRepository({
          defaultBranchRef: { name: "main", target: { oid: main } },
          headRef: { target: { oid: null } },
        })
      ),
    ]);
    expect(
      (await request<Record<string, any>>(url("pull-request"))).status
    ).toBe(401);
    expect(
      (
        await request<Record<string, any>>(
          `${baseUrl}/workspaces/missing/git/pull-request`,
          { headers }
        )
      ).status
    ).toBe(404);
    expect(
      (
        await request<Record<string, any>>(url("pull-request?base=-x"), {
          headers,
        })
      ).status
    ).toBe(400);

    const view = await request<Record<string, any>>(url("pull-request"), {
      headers,
    });
    expect(view.status).toBe(200);
    expect(view.body.branch).toBe("feature/x");
    expect(view.body.repository).toBe("o/r");
    expect(view.body.base).toBe("main");
    expect(view.body.head).toBe(head);
    expect(view.body.blocked).toBeUndefined();

    const confirm = {
      host: "github.com",
      remote: "origin",
      repository: "o/r",
      baseRepository: "o/r",
      branch: "feature/x",
      base: "main",
      head,
      remoteHead: null,
      title: "feat: b",
      description: "the description",
      draft: false,
    };
    expect(
      (
        await postJson<Record<string, any>>(
          url("pull-request"),
          { ...confirm, title: "" },
          headers
        )
      ).status
    ).toBe(400);
    expect(
      (
        await postJson<Record<string, any>>(
          url("pull-request"),
          { ...confirm, base: "-x" },
          headers
        )
      ).status
    ).toBe(400);
    const repoService = await libService<any>("harness-git-repository");
    const original = repoService.gitRunner;
    const pushes: string[][] = [];
    repoService.useRunner({
      async run(argv: readonly string[], cwd: string, options?: Record<string, unknown>) {
        const program = argv[0] ?? "";
        if (program === "fetch" || program === "pull" || program === "ls-remote") {
          throw new Error(`the test runner refuses ${program}`);
        }
        if (program === "push") {
          pushes.push([...argv]);
          return original.run(
            [
              "-c",
              `url.${bare}.pushInsteadOf=https://github.com/o/r.git`,
              "-c",
              "protocol.allow=never",
              "-c",
              "protocol.file.allow=always",
              ...argv,
            ],
            cwd,
            options
          );
        }
        return original.run(argv, cwd, options);
      },
      dispose(): void {
        original.dispose();
      },
    });
    try {
      setAnswers([
        answerGraph(
          graphRepository({
            defaultBranchRef: { name: "main", target: { oid: main } },
            typedBaseRef: { target: { oid: main } },
            headRef: { target: { oid: null } },
          })
        ),
        {
          exit: 0,
          stdout: JSON.stringify({
            number: 5,
            html_url: "https://github.com/o/r/pull/5",
          }),
        },
      ]);
      const created = await postJson<Record<string, any>>(
        url("pull-request"),
        confirm,
        headers
      );
      expect(created.status).toBe(201);
      expect(created.body).toEqual({
        ok: true,
        number: 5,
        url: "https://github.com/o/r/pull/5",
        created: true,
      });
      expect(pushes).toHaveLength(1);
      expect(pushes[0]).toEqual([
        "push",
        "--porcelain",
        "--no-follow-tags",
        "--recurse-submodules=no",
        "https://github.com/o/r.git",
        `${head}:refs/heads/feature/x`,
      ]);
      expect(gitCommand(bare, "rev-parse", "refs/heads/feature/x").trim()).toBe(
        head
      );
    } finally {
      repoService.useRunner(original);
    }
  });

  test("PR22 suggests the texts of a pull request", async () => {
    interface CapturedRequest {
      provider?: string;
      model?: string;
      messages?: Array<{ role?: string; content?: string }>;
    }
    const requests: CapturedRequest[] = [];
    let nextText = "";
    const fakeLlm = {
      resolveSelection: () => ({ provider: "mock", model: "mock-model" }),
      async stream(
        captured: CapturedRequest,
        onChunk: (chunk: Record<string, unknown>) => void
      ): Promise<{ message: { content: string }; finishReason: string }> {
        requests.push(captured);
        if (nextText !== "") onChunk({ type: "text-delta", text: nextText });
        onChunk({ type: "finish", reason: "stop" });
        return { message: { content: nextText }, finishReason: "stop" };
      },
    };
    const messageService = await libService<any>("harness-git-message");
    messageService.useLlm(fakeLlm);
    const headers = bearer(TOKEN);
    const repo = join(rootDir, "suggest");
    const { main } = seedRepo(repo);
    writeFileSync(join(repo, "big.txt"), `${"x".repeat(13000)}\n`);
    gitCommand(repo, "add", "big.txt");
    gitCommand(repo, "commit", "-q", "-m", "second commit");
    const head = gitCommand(repo, "rev-parse", "HEAD").trim();
    const workspaceId = await createWorkspace(baseUrl, repo, TOKEN);
    const url = (suffix: string) =>
      `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;
    const body = {
      from: main,
      head,
      description: "Some given description",
    };

    nextText = "feat: two commits\n\nBody of the PR";
    requests.length = 0;
    const suggested = await postJson<Record<string, any>>(
      url("pull-request/suggest"),
      body,
      headers
    );
    expect(suggested.status).toBe(201);
    expect(suggested.body).toEqual({
      title: "feat: two commits",
      description: "Body of the PR",
      provider: "mock",
      model: "mock-model",
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]!.provider).toBe("mock");
    expect(requests[0]!.model).toBe("mock-model");
    const prompt = String(requests[0]!.messages?.[0]?.content);
    expect(prompt).toContain("- feat: b");
    expect(prompt).toContain("- second commit");
    expect(prompt).toContain("+b");
    expect(prompt).toContain("Some given description");
    expect(prompt).toContain("...(diff truncated)");
    expect(prompt).not.toContain("x".repeat(12500));

    expect(
      (
        await postJson<Record<string, any>>(
          url("pull-request/suggest"),
          { ...body, from: "abcdef1234567" },
          headers
        )
      ).status
    ).toBe(400);
    expect(
      (
        await postJson<Record<string, any>>(
          url("pull-request/suggest"),
          { ...body, from: "--all" },
          headers
        )
      ).status
    ).toBe(400);
    expect(
      (
        await postJson<Record<string, any>>(
          url("pull-request/suggest"),
          body
        )
      ).status
    ).toBe(401);
    expect(
      (
        await postJson<Record<string, any>>(
          `${baseUrl}/workspaces/missing/git/pull-request/suggest`,
          body,
          headers
        )
      ).status
    ).toBe(404);

    nextText = "";
    const empty = await postJson<Record<string, any>>(
      url("pull-request/suggest"),
      body,
      headers
    );
    expect(empty.status).toBe(502);

    messageService.useLlm(undefined);
    const noModel = await postJson<Record<string, any>>(
      url("pull-request/suggest"),
      body,
      headers
    );
    expect(noModel.status).toBe(503);
    messageService.useLlm(fakeLlm);

    const off = await postJson<Record<string, any>>(
      `${baseUrl}/plugins/${encodeURIComponent(GIT_PLUGIN)}/config`,
      { commitAiEnabled: false },
      headers
    );
    expect(off.status).toBe(201);
    requests.length = 0;
    const disabled = await postJson<Record<string, any>>(
      url("pull-request/suggest"),
      body,
      headers
    );
    expect(disabled.status).toBe(403);
    expect(requests).toHaveLength(0);
    await postJson<Record<string, any>>(
      `${baseUrl}/plugins/${encodeURIComponent(GIT_PLUGIN)}/config`,
      { commitAiEnabled: true },
      headers
    );
  });
});
