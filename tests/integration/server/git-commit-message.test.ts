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
  GIT_PLUGIN,
} from "./git-server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "git-message-token";
const rootDir = mkdtempSync(join(tmpdir(), "harness-git-message-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-git-message-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function seed(dir: string, files: Record<string, string>): void {
  mkdirSync(dir, { recursive: true });
  gitCommand(dir, "init", "-q", "-b", "main");
  gitCommand(dir, "config", "user.name", "Test User");
  gitCommand(dir, "config", "user.email", "test@example.com");
  for (const [path, content] of Object.entries(files)) writeFileSync(join(dir, path), content);
  gitCommand(dir, "add", ".");
  gitCommand(dir, "commit", "-q", "-m", "initial");
}

interface CapturedRequest {
  provider?: string;
  model?: string;
  signal?: AbortSignal;
  messages?: Array<{ role?: string; content?: string }>;
}

describe("harness server integration: git commit message", () => {
  let baseUrl = "";
  let server: Awaited<ReturnType<typeof bootGitServer>["server"]>;
  let credentials: Record<string, string>;
  const requests: CapturedRequest[] = [];
  let nextText = "feat: message";

  const fakeLlm = {
    resolveSelection: () => ({ provider: "mock", model: "mock-model" }),
    async stream(
      request: CapturedRequest,
      onChunk: (chunk: Record<string, unknown>) => void
    ): Promise<{ message: { content: string }; finishReason: string }> {
      requests.push(request);
      if (nextText !== "") {
        onChunk({ type: "text-delta", text: nextText });
      }
      onChunk({ type: "finish", reason: "stop" });
      return { message: { content: nextText }, finishReason: "stop" };
    },
  };

  beforeAll(async () => {
    const booted = await bootGitServer("git-message");
    server = booted.server;
    baseUrl = booted.baseUrl;
    credentials = bearer(TOKEN);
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

  async function configure(body: Record<string, unknown>): Promise<void> {
    const response = await postJson(
      `${baseUrl}/plugins/${encodeURIComponent(GIT_PLUGIN)}/config`,
      body,
      credentials
    );
    expect(response.status).toBe(201);
  }

  test("C19 the message comes from the pending changes", async () => {
    const messageService = await libService<any>("harness-git-message");
    messageService.useLlm(fakeLlm);
    const headers = credentials;
    const repo = join(rootDir, "message");
    seed(repo, { "a.txt": "a\n", "b.txt": "b\n", "clean.txt": "clean\n" });
    const workspaceId = await createWorkspace(baseUrl, repo, TOKEN);
    const url = (suffix: string) =>
      `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;

    const info = await request<Record<string, any>>(url("suggest"), { headers });
    expect(info.status).toBe(200);
    expect(info.body).toEqual({ enabled: true, available: true });

    writeFileSync(join(repo, "a.txt"), "a staged\n");
    gitCommand(repo, "add", "a.txt");
    writeFileSync(join(repo, "b.txt"), "b unstaged\n");
    nextText = "feat(git): staged message";
    requests.length = 0;
    const staged = await postJson<Record<string, any>>(url("suggest"), {}, headers);
    expect(staged.status).toBe(201);
    expect(staged.body).toEqual({
      message: "feat(git): staged message",
      provider: "mock",
      model: "mock-model",
    });
    expect(requests).toHaveLength(1);
    const stagedPrompt = String(requests[0].messages?.[0]?.content);
    expect(stagedPrompt).toContain("- a.txt");
    expect(stagedPrompt).toContain("+a staged");
    expect(stagedPrompt).not.toContain("+b unstaged");
    expect(requests[0].provider).toBe("mock");
    expect(requests[0].model).toBe("mock-model");

    gitCommand(repo, "reset", "-q", "--hard", "HEAD");
    writeFileSync(join(repo, "b.txt"), "b unstaged only\n");
    nextText = "fix: unstaged message";
    requests.length = 0;
    const unstaged = await postJson<Record<string, any>>(url("suggest"), {}, headers);
    expect(unstaged.status).toBe(201);
    const unstagedPrompt = String(requests[0].messages?.[0]?.content);
    expect(unstagedPrompt).toContain("- b.txt");
    expect(unstagedPrompt).toContain("+b unstaged only");

    gitCommand(repo, "reset", "-q", "--hard", "HEAD");
    gitCommand(repo, "clean", "-q", "-fd");
    writeFileSync(join(repo, "new.txt"), "new file\n");
    nextText = "chore: untracked message";
    requests.length = 0;
    const untracked = await postJson<Record<string, any>>(url("suggest"), {}, headers);
    expect(untracked.status).toBe(201);
    const untrackedPrompt = String(requests[0].messages?.[0]?.content);
    expect(untrackedPrompt).toContain("- new.txt");
    expect(untrackedPrompt).toContain(
      "(no textual diff: new or binary files only)"
    );

    writeFileSync(join(repo, "big.txt"), `${"x".repeat(13000)}\n`);
    gitCommand(repo, "add", "big.txt");
    writeFileSync(join(repo, "new.txt"), "changed untracked\n");
    gitCommand(repo, "add", "big.txt");
    nextText = "feat: big message";
    requests.length = 0;
    const big = await postJson<Record<string, any>>(url("suggest"), {}, headers);
    expect(big.status).toBe(201);
    const bigPrompt = String(requests[0].messages?.[0]?.content);
    expect(bigPrompt).toContain("...(diff truncated)");
    expect(bigPrompt).not.toContain("x".repeat(12500));
    expect(bigPrompt).toContain("- big.txt");

    await configure({ commitModel: "prov/vendor/model-x" });
    requests.length = 0;
    const chosen = await postJson<Record<string, any>>(url("suggest"), {}, headers);
    expect(chosen.status).toBe(201);
    expect(chosen.body).toEqual({
      message: "feat: big message",
      provider: "prov",
      model: "vendor/model-x",
    });
    expect(requests[0].provider).toBe("prov");
    expect(requests[0].model).toBe("vendor/model-x");
    // An old configuration holds "": it and "default" use the default model of the harness.
    for (const commitModel of ["", "default"]) {
      await configure({ commitModel });
      const fallback = await postJson<Record<string, any>>(url("suggest"), {}, headers);
      expect(fallback.body).toMatchObject({ provider: "mock", model: "mock-model" });
    }

    nextText = "";
    const empty = await postJson<Record<string, any>>(url("suggest"), {}, headers);
    expect(empty.status).toBe(502);

    messageService.useLlm(undefined);
    const unavailableInfo = await request<Record<string, any>>(url("suggest"), {
      headers,
    });
    expect(unavailableInfo.body).toEqual({ enabled: true, available: false });
    const unavailable = await postJson<Record<string, any>>(url("suggest"), {}, headers);
    expect(unavailable.status).toBe(503);

    messageService.useLlm({
      stream: async () => ({
        message: { content: "unused" },
        finishReason: "stop",
      }),
    });
    const noRoute = await postJson<Record<string, any>>(url("suggest"), {}, headers);
    expect(noRoute.status).toBe(503);
    messageService.useLlm(fakeLlm);

    await configure({ commitAiEnabled: false });
    requests.length = 0;
    const off = await postJson<Record<string, any>>(
      `${baseUrl}/workspaces/missing/git/suggest`,
      {},
      headers
    );
    expect(off.status).toBe(403);
    expect(requests).toHaveLength(0);
    await configure({ commitAiEnabled: true });

    gitCommand(repo, "reset", "-q", "--hard", "HEAD");
    gitCommand(repo, "clean", "-q", "-fd");
    const clean = await postJson<Record<string, any>>(url("suggest"), {}, headers);
    expect(clean.status).toBe(400);
  });
});
